const test = require("node:test");
const assert = require("node:assert/strict");

const { normalizeServerUrl, resolveServerUrl } = require("../dist/serverConfig.js");

test("accepts HTTPS and normalizes the URL", () => {
  assert.equal(
    normalizeServerUrl("https://teamsync.dawnzxx.icu", true),
    "https://teamsync.dawnzxx.icu/",
  );
});

test("rejects HTTP in a packaged build", () => {
  assert.throws(
    () => normalizeServerUrl("http://teamsync.dawnzxx.icu", true),
    /HTTPS/,
  );
});

test("allows HTTP in development", () => {
  assert.equal(
    normalizeServerUrl("http://127.0.0.1:5173", false),
    "http://127.0.0.1:5173/",
  );
});

test("prefers argument over environment and config", () => {
  assert.equal(
    resolveServerUrl({
      argument: "https://arg.example.com",
      env: "https://env.example.com",
      config: "https://config.example.com",
      packaged: true,
    }),
    "https://arg.example.com/",
  );
});

test("falls back to desktop.config.json", () => {
  assert.equal(
    resolveServerUrl({
      config: "https://teamsync.dawnzxx.icu",
      packaged: true,
    }),
    "https://teamsync.dawnzxx.icu/",
  );
});

test("returns null when no source is configured", () => {
  assert.equal(resolveServerUrl({ packaged: true }), null);
});

test("ignores empty sources and falls back", () => {
  assert.equal(
    resolveServerUrl({
      argument: "  ",
      env: "",
      config: "https://teamsync.dawnzxx.icu",
      packaged: true,
    }),
    "https://teamsync.dawnzxx.icu/",
  );
});

test("rejects credentials in the URL", () => {
  assert.throws(
    () => normalizeServerUrl("https://user:pass@teamsync.dawnzxx.icu", true),
    /账号或密码/,
  );
});

test("rejects a server URL with a path", () => {
  assert.throws(
    () => normalizeServerUrl("https://teamsync.dawnzxx.icu/app", true),
    /站点根地址/,
  );
});
