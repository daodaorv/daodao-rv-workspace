import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";

let app: Awaited<ReturnType<typeof createApp>>;

beforeAll(async () => {
  process.env.DATABASE_URL ??= "postgresql://daodao:daodao_dev_password@127.0.0.1:5432/daodao_dev?schema=public";
  process.env.JWT_SECRET ??= "test-jwt-secret-123456";
  process.env.REFRESH_TOKEN_SECRET ??= "test-refresh-secret-123456";
  app = await createApp();
});

afterAll(async () => {
  await app.close();
});

describe("auth and stores contract", () => {
  it("returns wrapped cities response", async () => {
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/stores/cities"
    });

    expect(response.statusCode).toBe(200);
    const payload = response.json();
    expect(payload.code).toBe(0);
    expect(Array.isArray(payload.data)).toBe(true);
  });
});
