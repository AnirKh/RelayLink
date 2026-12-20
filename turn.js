/*
  ─────────────────────────────────────────────
  RelayLink — turn.js
  ─────────────────────────────────────────────

  Short-lived passwords for the relay (TURN) server on the Pi.

  Two devices try to reach each other directly first. Some networks block
  that, or slow it to a crawl; then the relay carries the traffic instead.
  It only ever sees sealed bytes: the chat and calls are end-to-end encrypted
  above it. It can see who talks to whom, and when.

  The relay (coturn, `use-auth-secret`) and this server share one secret. A
  password is the HMAC of a name that carries its own expiry time — the
  "TURN REST API" scheme coturn checks without asking anyone. So a password
  that leaks stops working on its own, and nothing is stored here.

  Pure, so the tests can check the exact answer coturn expects.
*/

"use strict";

const crypto = require("crypto");

const TURN_TTL_S = 24 * 60 * 60;          // one day: long enough for a long call
const MIN_SECRET_LENGTH = 32;

/** The relay's settings from the environment, or null when there is none. */
function turnSettings(env) {
  const secret = env.TURN_SECRET || "";
  const urls = (env.TURN_URLS || "").split(",").map(s => s.trim()).filter(Boolean);
  if (secret.length < MIN_SECRET_LENGTH) return null;
  if (!urls.length || !urls.every(u => /^turns?:[A-Za-z0-9.-]+(:\d{1,5})?(\?transport=(udp|tcp))?$/.test(u))) return null;
  return { secret, urls };
}

/** One password, good until nowMs + ttl seconds. */
function turnCredentials(settings, nowMs = Date.now(), ttl = TURN_TTL_S) {
  const username = String(Math.floor(nowMs / 1000) + ttl);
  const credential = crypto.createHmac("sha1", settings.secret).update(username).digest("base64");
  return { urls: settings.urls.slice(), username, credential, ttl };
}

module.exports = { TURN_TTL_S, MIN_SECRET_LENGTH, turnSettings, turnCredentials };
