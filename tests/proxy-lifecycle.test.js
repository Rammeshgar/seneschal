"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { EventEmitter } = require("node:events");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

// Test only the request-local lifecycle with synthetic streams. Do not start
// Seneschal, OpenCode, a real HTTP listener, or a provider connection.
const source = fs.readFileSync(path.join(__dirname, "../server.js"), "utf8");
const start = source.indexOf("function proxyRequest(");
const end = source.indexOf("\nfunction proxyUpgrade(", start);

function stream() {
  return Object.assign(new EventEmitter(), {
    destroyed: false, destroyCount: 0, destination: null,
    pipe(destination) { this.destination = destination; return destination; },
    destroy() {
      if (this.destroyed) return;
      this.destroyed = true;
      this.destroyCount++;
      this.emit("close");
    }
  });
}

function fixture(method = "GET") {
  const exchanges = [];
  const context = vm.createContext({
    host: "127.0.0.1", upstreamPort: 4097, securityHeaders: { "x-frame-options": "DENY" },
    upstreamPath: (value, strip) => strip ? value.slice(4) : value,
    upstreamHeaders: () => ({ authorization: "fixture-only" }),
    http: { request(options, onResponse) {
      const request = stream();
      exchanges.push({ options, onResponse, request });
      return request;
    } }
  });
  vm.runInContext(source.slice(start, end), context);
  function open(requestMethod = method) {
    const request = Object.assign(stream(), { method: requestMethod, url: "/api/event" });
    const response = Object.assign(stream(), {
      headersSent: false, writableEnded: false, writableFinished: false, writes: [],
      writeHead(status, headers) { assert.equal(this.destroyed, false); this.headersSent = true; this.writes.push({ status, headers }); },
      end(body) { this.body = body; this.writableEnded = this.writableFinished = true; this.emit("close"); }
    });
    context.proxyRequest(request, response);
    const exchange = exchanges.at(-1);
    function upstream() {
      const incoming = Object.assign(stream(), { statusCode: 200, headers: { "content-type": "text/event-stream", "www-authenticate": "fixture", "content-security-policy": "fixture" } });
      exchange.onResponse(incoming);
      return incoming;
    }
    return { request, response, exchange, upstream };
  }
  return { exchanges, open };
}

test("ordinary forwarding is unchanged and successful completion is not cancelled", () => {
  const f = fixture();
  const { request, response, exchange, upstream } = f.open();
  assert.equal(exchange.options.path, "/event");
  assert.equal(exchange.options.method, "GET");
  assert.equal(exchange.options.headers.authorization, "fixture-only");
  assert.equal(request.destination, exchange.request);
  const incoming = upstream();
  assert.equal(incoming.destination, response);
  assert.equal(response.writes[0].status, 200);
  assert.equal(response.writes[0].headers["content-type"], "text/event-stream");
  assert.equal(response.writes[0].headers["cache-control"], "no-store");
  assert.equal(response.writes[0].headers["www-authenticate"], undefined);
  assert.equal(response.writes[0].headers["content-security-policy"], undefined);
  response.end("complete");
  assert.equal(exchange.request.destroyCount, 0);
  assert.equal(incoming.destroyCount, 0);
});

test("closing an event stream for reload releases both streams and contains late stream errors", () => {
  const f = fixture();
  const { response, exchange, upstream } = f.open();
  const incoming = upstream();
  response.destroy();
  assert.equal(exchange.request.destroyCount, 1);
  assert.equal(incoming.destroyCount, 1);
  incoming.emit("error", new Error("connection ended"));
  exchange.request.emit("error", new Error("connection ended"));
  assert.equal(response.writes.length, 1, "no reply is attempted on the closed browser response");
  const newPage = f.open();
  assert.equal(f.exchanges.length, 2, "the next page obtains its own independent request");
  assert.equal(newPage.upstream().destination, newPage.response);
  assert.equal(newPage.response.writes[0].status, 200);
});

test("an interrupted upstream response ends only the current response", () => {
  const f = fixture();
  const { response, exchange, upstream } = f.open();
  const incoming = upstream();
  incoming.emit("error", new Error("response interrupted"));
  assert.equal(response.destroyCount, 1);
  assert.equal(exchange.request.destroyCount, 1);
  assert.equal(incoming.destroyCount, 1);
  assert.equal(response.writes.length, 1, "no second response headers after streaming started");
  assert.equal(f.open().upstream().destination.destroyed, false);
});

test("a connection failure before headers returns one 502 without retrying", () => {
  const f = fixture("POST");
  const { response, exchange } = f.open();
  exchange.request.emit("error", new Error("connection unavailable"));
  assert.equal(response.writes[0].status, 502);
  assert.match(response.body, /connection unavailable/);
  exchange.request.emit("error", new Error("connection ended"));
  assert.equal(response.writes.length, 1);
  assert.equal(f.exchanges.length, 1);
});

test("abort during a pending request cancels transport once and does not replay submitted work", () => {
  const f = fixture("POST");
  const { request, response, exchange, upstream } = f.open();
  request.emit("aborted");
  response.destroy();
  const incoming = upstream(); // A response may race the cancellation.
  assert.equal(exchange.request.destroyCount, 1);
  assert.equal(incoming.destroyCount, 1);
  assert.equal(incoming.destination, null);
  incoming.emit("error", new Error("response interrupted"));
  assert.equal(response.writes.length, 0);
  assert.equal(f.exchanges.length, 1);
});
