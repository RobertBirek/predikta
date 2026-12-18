import { createServer } from "node:http";
import { once } from "node:events";
import { expect, it } from "vitest";

import { handleHealthApiRequest } from "../../../server/health/router";

it("HEAD identyfikuje proces API, a GET zachowuje dotychczasowe dane stanu", async () => {
  const server = createServer(handleHealthApiRequest);
  server.listen(0, "127.0.0.1");
  try {
    await once(server, "listening");
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("Brak lokalnego portu testowego");
    const url = `http://127.0.0.1:${address.port}/api/health`;
    const head = await fetch(url, { method: "HEAD" });
    const instance = head.headers.get("x-predikta-instance");
    expect(head.status).toBe(200);
    expect(head.headers.get("x-predikta-api-contracts")).toBe("1");
    expect(head.headers.get("cache-control")).toBe("no-store");
    expect(instance).toMatch(/^[a-f0-9-]{36}$/);
    expect(await head.text()).toBe("");
    expect((await fetch(url, { method: "HEAD" })).headers.get("x-predikta-instance")).toBe(instance);
    const get = await fetch(url);
    expect(get.headers.has("x-predikta-instance")).toBe(false);
    expect(await get.json()).toMatchObject({
      status: "ok",
      service: "admincore-api",
      commit: process.env.GIT_COMMIT_SHA ?? "local",
    });
  } finally {
    server.close();
  }
});
