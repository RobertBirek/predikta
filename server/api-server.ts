import { startDrawMaintenance } from "./domains/draws/maintenance";
import { createServer } from "node:http";

import { handleApiRequest } from "./api/router";

const port = Number(process.env.API_PORT ?? 8787);

const server = createServer(async (req, res) => {
  const handled = await handleApiRequest(req, res);
  if (!handled) {
    res.statusCode = 404;
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify({ error: "Not found" }));
  }
});

server.listen(port, () => {
  if (process.env.PREDIKTA_DISABLE_DRAW_MAINTENANCE !== "1") startDrawMaintenance();
  console.log(`Bootstrap API listening on port ${port}`);
});

// Compose daje serwerowi czas na dokończenie rozpoczętych żądań.
process.once("SIGTERM", () => {
  server.close(() => {
    process.exitCode = 0;
  });
});
