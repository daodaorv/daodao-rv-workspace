import { FastifyInstance } from "fastify";

export async function healthRoutes(app: FastifyInstance) {
  app.get("/health", async () => {
    return { status: "ok", service: "backend" };
  });

  app.get("/ready", async () => {
    await app.prisma.$queryRaw`SELECT 1`;
    return { status: "ready" };
  });
}
