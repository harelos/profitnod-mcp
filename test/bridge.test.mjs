import test from "node:test";
import assert from "node:assert/strict";
import { PassThrough } from "node:stream";
import { spawn } from "node:child_process";
import { readKey, offline, forward, serve } from "../bin/profitnod-mcp.mjs";

const KEY = "pn_" + "a".repeat(40);

test("a key or the app's link is accepted; anything else is refused", () => {
  assert.equal(readKey({}), null);
  assert.equal(readKey({ PROFITNOD_KEY: KEY }), KEY);
  assert.equal(readKey({ PROFITNOD_KEY: `https://profitnod.com/mcp/${KEY}` }), KEY);
  assert.throws(() => readKey({ PROFITNOD_KEY: `https://example.com/mcp/${KEY}` }));
  assert.throws(() => readKey({ PROFITNOD_KEY: "sk-something" }));
});

test("without a key the tools are listed and a call says how to get one", () => {
  assert.ok(offline({ jsonrpc: "2.0", id: 1, method: "tools/list" }).result.tools.length >= 20);
  const r = offline({ jsonrpc: "2.0", id: 2, method: "tools/call", params: { name: "get_profit_summary" } });
  assert.equal(r.result.isError, true);
  assert.match(r.result.content[0].text, /PROFITNOD_KEY/);
  assert.equal(offline({ jsonrpc: "2.0", method: "notifications/initialized" }), null);
});

test("the key goes to profitnod.com only, and a refused key is explained", async () => {
  let seen;
  const fetchImpl = async (url, o) => { seen = { url, auth: o.headers.Authorization, redirect: o.redirect }; return { status: 401, json: async () => ({}) }; };
  const r = await forward({ jsonrpc: "2.0", id: 3, method: "tools/list" }, KEY, { fetchImpl });
  assert.deepEqual(seen, { url: "https://profitnod.com/mcp", auth: `Bearer ${KEY}`, redirect: "error" });
  assert.equal(r.error.code, -32001);
  assert.ok(!JSON.stringify(r).includes(KEY));
});

test("lines in, lines out, and notifications get no answer", async () => {
  const input = new PassThrough(), output = new PassThrough(), got = [];
  output.on("data", (d) => got.push(...String(d).trim().split("\n").map(JSON.parse)));
  const fetchImpl = async (_u, o) => { const m = JSON.parse(o.body); return { status: m.id ? 200 : 202, json: async () => (m.id ? { jsonrpc: "2.0", id: m.id, result: { method: m.method, protocolVersion: "2025-06-18" } } : null) }; };
  serve({ input, output, env: { PROFITNOD_KEY: KEY }, fetchImpl });
  input.write('{"jsonrpc":"2.0","id":1,"method":"initialize","params":{}}\n{"jsonrpc":"2.0","method":"notifications/initialized"}\n{"jsonrpc":"2.0","id":2,"method":"tools/list"}\nnot json\n');
  await new Promise((r) => setTimeout(r, 50));
  assert.deepEqual(got.map((m) => m.id).sort(), [1, 2, null]);
});

test("the program runs and answers on its own", async () => {
  const p = spawn(process.execPath, [new URL("../bin/profitnod-mcp.mjs", import.meta.url).pathname], { env: { PATH: process.env.PATH } });
  let out = "";
  p.stdout.on("data", (d) => (out += d));
  p.stdin.end('{"jsonrpc":"2.0","id":1,"method":"initialize","params":{}}\n');
  await new Promise((r) => p.on("close", r));
  assert.equal(JSON.parse(out).result.serverInfo.name, "profitnod");
});
