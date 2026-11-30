// Stand-in for https://api.ilert.com used by the self-test job in
// .github/workflows/ci.yml. It answers POST /api/deployment-events with 202,
// or with 500 when the integration key is "self-test-fail", and appends each
// request to STUB_LOG as one JSON line.
//
// Environment: STUB_CERT, STUB_KEY (PEM files), STUB_LOG, STUB_READY (file
// created once the server listens), STUB_PORT (default 443).
import { appendFileSync, readFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:https";

const { STUB_CERT, STUB_KEY, STUB_LOG, STUB_READY, STUB_PORT = "443" } = process.env;

const server = createServer({ cert: readFileSync(STUB_CERT), key: readFileSync(STUB_KEY) }, (req, res) => {
  const chunks = [];
  req.on("data", (chunk) => chunks.push(chunk));
  req.on("end", () => {
    const raw = Buffer.concat(chunks).toString("utf8");
    let body = null;
    try {
      body = JSON.parse(raw);
    } catch {
      // logged as null
    }
    appendFileSync(STUB_LOG, `${JSON.stringify({ method: req.method, url: req.url, headers: req.headers, body })}\n`);

    if (req.method !== "POST" || req.url !== "/api/deployment-events") {
      res.writeHead(404).end();
    } else if (body?.apiKey === "self-test-fail") {
      res.writeHead(500, { "Content-Type": "application/json" }).end('{"message":"stub failure"}');
    } else {
      res.writeHead(202).end();
    }
  });
});

server.listen(Number(STUB_PORT), "127.0.0.1", () => {
  writeFileSync(STUB_READY, "");
  console.log(`ilert API stub listening on 127.0.0.1:${STUB_PORT}`);
});
