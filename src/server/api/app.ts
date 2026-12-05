import { OpenAPIHono } from "@hono/zod-openapi";
import { apiReference } from "@scalar/hono-api-reference";
import { registerAuthDocs } from "./routes/auth-docs";
import { healthRoutes } from "./routes/health";

export const app = new OpenAPIHono().basePath("/api");

app.route("/", healthRoutes);
registerAuthDocs(app.openAPIRegistry);
app.doc31("/doc", {
  openapi: "3.1.0",
  info: { title: "API Documentation", version: "1.0.0" },
});
app.get("/docs", apiReference({ url: "/api/doc" }));
