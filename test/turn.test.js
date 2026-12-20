/*
  Tests for the relay (TURN) password: turn.js on the server, and
  G.turnServerFrom, which decides what of the server's reply reaches WebRTC.

  The password must be exactly what coturn's `use-auth-secret` computes —
  base64(HMAC-SHA1(secret, "<expiry unix seconds>")) — or every relayed
  connection fails, silently, only on the networks that need the relay.
*/

"use strict";

const test   = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs     = require("node:fs");
const path   = require("node:path");
const { TURN_TTL_S, turnSettings, turnCredentials } = require("../turn.js");
const G = require("../guards.js");

const SECRET = "x".repeat(40);
const URL1   = "turns:raspberrypi.vulture-manta.ts.net:10000?transport=tcp";

/* ── turnSettings ── */

test("no relay without a secret or an address", () => {
  assert.equal(turnSettings({}), null);
  assert.equal(turnSettings({ TURN_SECRET: SECRET }), null);
  assert.equal(turnSettings({ TURN_URLS: URL1 }), null);
});

test("a short secret is refused", () => {
  assert.equal(turnSettings({ TURN_SECRET: "short", TURN_URLS: URL1 }), null);
});

test("an address that is not a TURN address is refused", () => {
  assert.equal(turnSettings({ TURN_SECRET: SECRET, TURN_URLS: "https://example.com" }), null);
  assert.equal(turnSettings({ TURN_SECRET: SECRET, TURN_URLS: `${URL1},stun:x.y:3478` }), null);
});

test("several addresses, comma separated", () => {
  const s = turnSettings({ TURN_SECRET: SECRET, TURN_URLS: ` ${URL1} , turn:relay.example:3478?transport=udp ` });
  assert.deepEqual(s.urls, [URL1, "turn:relay.example:3478?transport=udp"]);
});

/* ── turnCredentials ── */

test("the password is what coturn computes, for a name that is the expiry time", () => {
  const s = turnSettings({ TURN_SECRET: SECRET, TURN_URLS: URL1 });
  const c = turnCredentials(s, 1_700_000_000_000);
  assert.equal(c.username, String(1_700_000_000 + TURN_TTL_S));
  assert.equal(c.credential, crypto.createHmac("sha1", SECRET).update(c.username).digest("base64"));
  assert.deepEqual(c.urls, [URL1]);
  assert.equal(c.ttl, TURN_TTL_S);
});

test("the server's answer passes the app's own check", () => {
  const s = turnSettings({ TURN_SECRET: SECRET, TURN_URLS: URL1 });
  const c = turnCredentials(s);
  assert.deepEqual(G.turnServerFrom(c), { urls: [URL1], username: c.username, credential: c.credential });
});

/* ── G.turnServerFrom ── */

test("nothing usable, no relay", () => {
  for (const j of [null, undefined, "x", 1, {}, { urls: [] }]) assert.equal(G.turnServerFrom(j), null);
});

test("only turn: and turns: addresses reach WebRTC", () => {
  const ok = { username: "1700086400", credential: "abc+/=" };
  assert.equal(G.turnServerFrom({ ...ok, urls: ["stun:a.b:1"] }), null);
  assert.equal(G.turnServerFrom({ ...ok, urls: ["turn:a b:1"] }), null);
  assert.equal(G.turnServerFrom({ ...ok, urls: [URL1, 5] }), null);
  assert.equal(G.turnServerFrom({ ...ok, urls: [URL1, URL1, URL1, URL1, URL1] }), null);
  assert.ok(G.turnServerFrom({ ...ok, urls: [URL1] }));
});

test("a strange name or password is refused", () => {
  assert.equal(G.turnServerFrom({ urls: [URL1], username: "admin", credential: "abc" }), null);
  assert.equal(G.turnServerFrom({ urls: [URL1], username: "1700086400", credential: "" }), null);
  assert.equal(G.turnServerFrom({ urls: [URL1], username: "1700086400", credential: "a\nb" }), null);
});

test("extra fields from the server are left behind", () => {
  const r = G.turnServerFrom({ urls: [URL1], username: "1", credential: "a", credentialType: "oauth", x: 1 });
  assert.deepEqual(Object.keys(r).sort(), ["credential", "urls", "username"]);
});

/* ── app.js asks ── */

test("app.js takes the relay only through G.turnServerFrom, and keeps trying direct first", () => {
  const src = fs.readFileSync(path.join(__dirname, "..", "app.js"), "utf8");
  assert.match(src, /const relay = G\.turnServerFrom\(j\);\s*if \(!relay\) return;/);
  assert.match(src, /iceTransportPolicy: "all"/);
  assert.doesNotMatch(src, /iceTransportPolicy: "relay"/);
});
