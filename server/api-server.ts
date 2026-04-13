import { createServer } from "node:http";

import { handleBootstrapApiRequest } from "./bootstrap/router";

const port = Number(process.env.API_PORT ?? 8787);

const server = createServer(async (req, res) => {
  const handled = await handleBootstrapApiRequest(req, res);
  if (!handled) {
    res.statusCode = 404;
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify({ error: "Not found" }));
  }
});

server.listen(port, () => {
  // eslint-disable-next-line no-console
  console.log(`Bootstrap API listening on port ${port}`);
});
