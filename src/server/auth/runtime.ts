import { randomUUID } from "node:crypto";
import { connectDatabase } from "../db";
import { readAuthConfig } from "./config";
import { createGoogleProvider } from "./google-provider";
import { errorResponse } from "./http";
import { createAuthRoutes, type AuthRoutes } from "./routes";

let routes: AuthRoutes | undefined;

export async function runAuthRoute(route: keyof AuthRoutes, request: Request): Promise<Response> {
  try {
    if (!routes) {
      const config = readAuthConfig(process.env);
      const connectionString = process.env.DATABASE_URL;
      if (!connectionString) throw new Error("DATABASE_URL is required");
      const provider = config.google ? createGoogleProvider(config.google) : undefined;
      const { db } = connectDatabase(connectionString);
      routes = createAuthRoutes(db, config, provider);
    }
    return await routes[route](request);
  } catch (error) {
    return errorResponse(error, randomUUID(), route === "googleCallback");
  }
}
