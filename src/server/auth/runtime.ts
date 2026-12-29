import { randomUUID } from "node:crypto";
import { after } from "next/server";
import { connectDatabase } from "../db";
import { readAuthConfig } from "./config";
import { createPasswordResetSender, createVerificationResultSender, createVerificationSender } from "./email-delivery";
import { createGoogleProvider } from "./google-provider";
import { errorResponse } from "./http";
import {
  createAuthMetaRoutes,
  createAuthRoutes,
  type AuthMetaRoutes,
  type AuthRoutes,
} from "./routes";

let routes: AuthRoutes | undefined;
let metaRoutes: AuthMetaRoutes | undefined;
const processState = globalThis as typeof globalThis & {
  siyudisiumAuthDatabase?: ReturnType<typeof connectDatabase>;
};

function ensureServices() {
  if (!routes || !metaRoutes) {
    const config = readAuthConfig(process.env);
    const connectionString = process.env.DATABASE_URL;
    if (!connectionString) throw new Error("DATABASE_URL is required");
    const provider = config.google ? createGoogleProvider(config.google) : undefined;
    const { db } = processState.siyudisiumAuthDatabase ??= connectDatabase(connectionString);
    const resetSender = createPasswordResetSender(process.env);
    routes = createAuthRoutes(db, config, provider, createVerificationSender(process.env),
      resetSender && { sender: resetSender, schedule: after });
    const resultSender = createVerificationResultSender(process.env);
    metaRoutes = createAuthMetaRoutes(db, config, resultSender && { sender: resultSender, schedule: after });
  }
  return { routes, metaRoutes };
}

export async function runAuthRoute(route: keyof AuthRoutes, request: Request): Promise<Response> {
  try {
    const services = ensureServices();
    return await services.routes[route](request);
  } catch (error) {
    return errorResponse(error, randomUUID(), route === "googleCallback");
  }
}

export async function runAuthMetaRoute(
  route: keyof AuthMetaRoutes,
  request: Request,
  fieldErrorMap = false,
): Promise<Response> {
  try {
    const services = ensureServices();
    return await services.metaRoutes[route](request);
  } catch (error) {
    return errorResponse(error, randomUUID(), false, undefined, fieldErrorMap);
  }
}
