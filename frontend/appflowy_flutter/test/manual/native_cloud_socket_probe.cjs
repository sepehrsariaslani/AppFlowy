#!/usr/bin/env node

// Test-only, loopback-only reverse proxy. It reports the number of open v1
// sockets without logging requests, headers, tokens or response bodies.
const http = require("node:http");
const net = require("node:net");
const fs = require("node:fs");

const [listenArg, targetArg] = process.argv.slice(2);
if (
  process.env.APPFLOWY_ALLOW_LOCAL_PROXY_TEST !== "yes" ||
  !listenArg ||
  !targetArg
) {
  console.error(
    "Usage: APPFLOWY_ALLOW_LOCAL_PROXY_TEST=yes node native_cloud_socket_probe.cjs <listen-port> <loopback-server-url>"
  );
  process.exit(2);
}
const port = Number(listenArg);
const target = new URL(targetArg);
if (
  !Number.isInteger(port) ||
  port < 1024 ||
  port > 65535 ||
  target.protocol !== "http:" ||
  target.hostname !== "127.0.0.1" ||
  !target.port ||
  target.username ||
  target.password ||
  target.pathname !== "/" ||
  target.search ||
  target.hash ||
  port === Number(target.port)
) {
  throw new Error(
    "The proxy requires distinct loopback ports and an HTTP loopback target."
  );
}

let open = 0;
let blocked = false;
let controlToken = null;
const sockets = new Set();
const controlFile = process.env.APPFLOWY_LOCAL_PROXY_TEST_CONTROL_FILE;
if (controlFile) {
  if (
    process.env.APPFLOWY_ALLOW_LOCAL_PROXY_TEST_CONTROL !== "yes" ||
    !fs.existsSync(controlFile) ||
    !fs.statSync(controlFile).isFile()
  ) {
    throw new Error("Offline test control requires an explicit private token file.");
  }
  controlToken = fs.readFileSync(controlFile, "utf8").trim();
  if (!/^[0-9a-f]{64}$/.test(controlToken)) {
    throw new Error("Offline test control token must be 32 random bytes in hex.");
  }
}

const server = http.createServer((req, res) => {
  if (req.url === "/__test_socket_count" && req.method === "GET") {
    res.writeHead(200, {
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
    });
    res.end(
      JSON.stringify({ kind: "appflowy-local-socket-probe-v1", open, blocked })
    );
    return;
  }
  if (req.url === "/__test_set_websocket_block" && req.method === "POST") {
    if (
      !controlToken ||
      req.headers["x-appflowy-test-token"] !== controlToken
    ) {
      res.writeHead(403, { "Cache-Control": "no-store" });
      res.end();
      return;
    }
    let body = "";
    req.on("data", (chunk) => {
      body += chunk;
      if (body.length > 1024) req.destroy();
    });
    req.on("end", () => {
      let payload;
      try {
        payload = JSON.parse(body);
      } catch {
        res.writeHead(400, { "Cache-Control": "no-store" });
        res.end();
        return;
      }
      if (
        !payload ||
        Object.keys(payload).length !== 1 ||
        typeof payload.blocked !== "boolean"
      ) {
        res.writeHead(400, { "Cache-Control": "no-store" });
        res.end();
        return;
      }
      blocked = payload.blocked;
      if (blocked) {
        for (const socket of sockets) {
          socket.downstream.destroy();
          socket.upstream.destroy();
        }
      }
      res.writeHead(200, {
        "Content-Type": "application/json",
        "Cache-Control": "no-store",
      });
      res.end(JSON.stringify({ blocked, open }));
    });
    return;
  }
  const upstream = http.request(
    {
      host: "127.0.0.1",
      port: Number(target.port),
      path: req.url,
      method: req.method,
      headers: req.headers,
    },
    (response) => {
      res.writeHead(response.statusCode, response.headers);
      response.pipe(res);
    }
  );
  upstream.on("error", () => {
    if (!res.headersSent) res.writeHead(502);
    res.end();
  });
  req.pipe(upstream);
});

server.on("upgrade", (req, downstream, head) => {
  if (req.url !== "/ws/v1" || blocked) {
    downstream.destroy();
    return;
  }
  const upstream = net.connect(Number(target.port), "127.0.0.1");
  let tracked = false;
  let closed = false;
  const socket = { downstream, upstream };
  const end = () => {
    if (closed) return;
    closed = true;
    sockets.delete(socket);
    if (tracked) open--;
  };
  upstream.on("connect", () => {
    let headers = `${req.method} ${req.url} HTTP/${req.httpVersion}\r\n`;
    for (let i = 0; i < req.rawHeaders.length; i += 2)
      headers += `${req.rawHeaders[i]}: ${req.rawHeaders[i + 1]}\r\n`;
    upstream.write(`${headers}\r\n`);
    if (head.length) upstream.write(head);
    tracked = true;
    open++;
    sockets.add(socket);
    downstream.pipe(upstream);
    upstream.pipe(downstream);
  });
  upstream.on("error", () => downstream.destroy());
  downstream.on("error", () => upstream.destroy());
  upstream.on("close", () => {
    end();
    downstream.destroy();
  });
  downstream.on("close", () => {
    end();
    upstream.destroy();
  });
});
server.listen(port, "127.0.0.1", () =>
  console.log(`Local socket probe listening on 127.0.0.1:${port}`)
);
