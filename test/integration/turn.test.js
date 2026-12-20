/*
  /api/turn against a running server: a password coturn accepts when the
  relay is set up, a plain "no relay" when it is not, and nothing without the
  app's header.
*/

"use strict";

const test   = require("node:test");
const assert = require("node:assert/strict");
const http   = require("node:http");
const crypto = require("node:crypto");
const { startServer, waitForServer, stopServer } = require("./serve.js");

const PORT_ON  = 3191;
const PORT_OFF = 3192;
const SECRET   = crypto.randomBytes(32).toString("hex");
const URL1     = "turns:relay.example:10000?transport=tcp";

function get(port, headers = {}) {
  return new Promise((resolve, reject) => {
    http.get({ host: "127.0.0.1", port, path: "/api/turn", headers }, res => {
      let d = ""; res.on("data", c => d += c);
      res.on("end", () => resolve({ status: res.statusCode, body: d ? JSON.parse(d) : null, cache: res.headers["cache-control"] }));
    }).on("error", reject);
  });
}

let server, off;   // `server` has the relay, `off` has none

test.before(async () => {
  server = startServer({ PORT: String(PORT_ON),  TURN_SECRET: SECRET, TURN_URLS: URL1, MAILBOX_DIR: "" });
  off = startServer({ PORT: String(PORT_OFF), TURN_SECRET: "",     TURN_URLS: "",   MAILBOX_DIR: "" });
  await waitForServer(server, async () => (await get(PORT_ON)).status > 0);
  await waitForServer(off, async () => (await get(PORT_OFF)).status > 0);
});

test.after(async () => {
  await stopServer(server);
  await stopServer(off);
});

test("with a relay: a password coturn will accept, never cached", async () => {
  const r = await get(PORT_ON, { "x-dc-client": "1" });
  assert.equal(r.status, 200);
  assert.equal(r.cache, "no-store");
  assert.deepEqual(r.body.urls, [URL1]);
  assert.ok(Number(r.body.username) > Date.now() / 1000);
  assert.equal(r.body.credential, crypto.createHmac("sha1", SECRET).update(r.body.username).digest("base64"));
});

test("without the app's header: refused", async () => {
  assert.equal((await get(PORT_ON)).status, 403);
});

test("no relay set up: a plain no", async () => {
  const r = await get(PORT_OFF, { "x-dc-client": "1" });
  assert.equal(r.status, 404);
  assert.equal(r.body.code, "no-relay");
});
