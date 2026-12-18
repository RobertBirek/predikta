import { randomUUID } from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";

import { applyCorsHeaders } from "../bootstrap/cors";

// Rozróżnia procesy tej samej wersji podczas przełączania ruchu. Bez adresów ani nazw hostów.
const instance = randomUUID();

function normalizePath(req: IncomingMessage): string {
  const url = req.url ?? "/";
  return new URL(url, "http://localhost").pathname;
}

function writeJson(res: ServerResponse, status: number, payload: unknown): void {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json");
  res.end(JSON.stringify(payload));
}

export async function handleHealthApiRequest(req: IncomingMessage, res: ServerResponse): Promise<boolean> {
  const path = normalizePath(req);

  if (path !== "/api/health") {
    return false;
  }

  applyCorsHeaders(req, res);

  if (req.method === "OPTIONS") {
    writeJson(res, 200, { ok: true });
    return true;
  }

  if (req.method !== "GET" && req.method !== "HEAD") {
    res.setHeader("Allow", "GET, HEAD, OPTIONS");
    writeJson(res, 405, { error: "Method not allowed" });
    return true;
  }

  res.statusCode = 200;
  res.setHeader("Content-Type", "application/json");

  res.setHeader("Cache-Control", "no-store");
  if (req.method === "HEAD") {
    res.setHeader("X-Predikta-Instance", instance);
    res.setHeader("X-Predikta-Api-Contracts", "1");
    res.end();
    return true;
  }

  res.end(JSON.stringify({
    status: "ok",
    service: "admincore-api",
    uptime_seconds: Math.round(process.uptime()),
    timestamp: new Date().toISOString(),
    commit: process.env.GIT_COMMIT_SHA ?? "local",
  }));
  return true;
}
