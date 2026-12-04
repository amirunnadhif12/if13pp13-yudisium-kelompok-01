import { createRoute, OpenAPIHono } from "@hono/zod-openapi";
import { healthResponse } from "../schemas/health";

const route = createRoute({
  method: "get",
  path: "/health",
  operationId: "getHealth",
  summary: "Check API health",
  responses: {
    200: {
      description: "API is responding",
      content: { "application/json": { schema: healthResponse } },
    },
  },
});

export const healthRoutes = new OpenAPIHono().openapi(route, (c) =>
  c.json({ status: "ok" }, 200)
);
