import type { IncomingMessage } from "node:http";

export function getRequestIp(req: IncomingMessage): string {
  if (process.env.TRUST_PROXY_HEADERS === "true") {
    const forwarded = (req.headers["x-forwarded-for"] as string | undefined)?.split(",")[0]?.trim();
    if (forwarded) {
      return forwarded;
    }
  }

  return req.socket.remoteAddress ?? "unknown";
}
