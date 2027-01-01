#!/usr/bin/env node
// profitnod-mcp: a local (stdio) door to the ProfitNod MCP server, for AI apps that start a program
// instead of connecting to a web address. Apps that accept a web address can use https://profitnod.com/mcp directly.
import fs from "node:fs";
import readline from "node:readline";

const ENDPOINT = "https://profitnod.com/mcp";
const GET_KEY = "https://profitnod.com/go/mcp?s=bridge";
const VERSION = JSON.parse(fs.readFileSync(new URL("../package.json", import.meta.url), "utf8")).version;
const SNAPSHOT = JSON.parse(fs.readFileSync(new URL("../snapshot.json", import.meta.url), "utf8"));
const NO_KEY = `No ProfitNod connection key yet. Install ProfitNod on your Shopify store (${GET_KEY}), open it, go to "Connect AI", copy the key (or the link) and set it as PROFITNOD_KEY in this server's settings, then restart your AI app.`;

// The key may be given alone (pn_...) or as the whole link the app shows (https://profitnod.com/mcp/pn_...).
// It is only ever sent to profitnod.com.
export function readKey(env) {
  const raw = String(env.PROFITNOD_KEY || env.PROFITNOD_URL || "").trim();
  if (!raw) return null;
  if (/^pn_[A-Za-z0-9_-]{16,80}$/.test(raw)) return raw;
  try {
    const u = new URL(raw);
    const m = /^\/mcp\/(pn_[A-Za-z0-9_-]{16,80})\/?$/.exec(u.pathname);
    if (u.protocol === "https:" && (u.hostname === "profitnod.com" || u.hostname === "app.profitnod.com") && m) return m[1];
  } catch { /* not a link */ }
  throw new Error("PROFITNOD_KEY is not a ProfitNod connection key. It starts with pn_ (copy it from Connect AI in the app).");
}

const ok = (id, result) => ({ jsonrpc: "2.0", id, result });
const fail = (id, code, message) => ({ jsonrpc: "2.0", id: id ?? null, error: { code, message } });

// Without a key the server still starts and lists what it can do, so an AI app (or a directory) can look first.
export function offline(msg) {
  if (msg.id === undefined || msg.id === null) return null;
  switch (msg.method) {
    case "initialize":
      return ok(msg.id, { protocolVersion: msg.params?.protocolVersion || "2025-06-18", capabilities: { tools: { listChanged: false }, prompts: { listChanged: false } }, serverInfo: { name: "profitnod", title: "ProfitNod", version: VERSION }, instructions: `${NO_KEY}\n\n${SNAPSHOT.instructions}` });
    case "ping": return ok(msg.id, {});
    case "tools/list": return ok(msg.id, { tools: SNAPSHOT.tools });
    case "prompts/list": return ok(msg.id, { prompts: SNAPSHOT.prompts });
    case "resources/list": return ok(msg.id, { resources: [] });
    case "resources/templates/list": return ok(msg.id, { resourceTemplates: [] });
    case "tools/call": return ok(msg.id, { content: [{ type: "text", text: NO_KEY }], isError: true });
    case "prompts/get": return fail(msg.id, -32000, NO_KEY);
    default: return fail(msg.id, -32601, `Method not found: ${msg.method}`);
  }
}

export async function forward(msg, key, { fetchImpl = fetch, protocolVersion, timeoutMs = 60000 } = {}) {
  const wantsReply = msg.id !== undefined && msg.id !== null;
  const headers = { Authorization: `Bearer ${key}`, "Content-Type": "application/json", Accept: "application/json, text/event-stream", "User-Agent": `profitnod-mcp/${VERSION}` };
  if (protocolVersion) headers["MCP-Protocol-Version"] = protocolVersion;
  try {
    const res = await fetchImpl(ENDPOINT, { method: "POST", headers, body: JSON.stringify(msg), redirect: "error", signal: AbortSignal.timeout(timeoutMs) });
    if (!wantsReply) return null;
    if (res.status === 401) return fail(msg.id, -32001, "ProfitNod did not accept this connection key. It may have been removed: create a new one under Connect AI.");
    if (res.status === 429) return fail(msg.id, -32002, "Too many requests to ProfitNod. Wait a minute and try again.");
    const body = await res.json().catch(() => null);
    if (body && body.jsonrpc === "2.0") return body;
    return fail(msg.id, -32000, `ProfitNod answered ${res.status}${body?.message ? `: ${body.message}` : ""}`);
  } catch (err) {
    return wantsReply ? fail(msg.id, -32000, `Could not reach ProfitNod (${err.name === "TimeoutError" ? "timed out" : "network error"}).`) : null;
  }
}

export function serve({ input = process.stdin, output = process.stdout, env = process.env, fetchImpl } = {}) {
  const key = readKey(env);
  let protocolVersion;
  let chain = Promise.resolve();
  const send = (m) => { if (m) output.write(JSON.stringify(m) + "\n"); };
  const one = async (msg) => {
    if (!msg || typeof msg !== "object" || msg.jsonrpc !== "2.0") return fail(msg?.id, -32600, "Invalid request");
    if (typeof msg.method !== "string") return null; // an answer from the AI app: nothing to send back
    if (!key) return offline(msg);
    const reply = await forward(msg, key, { fetchImpl, protocolVersion });
    if (msg.method === "initialize" && reply?.result) protocolVersion = reply.result.protocolVersion;
    return reply;
  };
  const rl = readline.createInterface({ input, crlfDelay: Infinity });
  rl.on("line", (line) => {
    if (!line.trim()) return;
    let msg;
    try { msg = JSON.parse(line); } catch { return send(fail(null, -32700, "Parse error")); }
    // initialize goes first and alone; everything after it may run side by side
    const run = () => (Array.isArray(msg) ? Promise.all(msg.map(one)).then((r) => { const a = r.filter(Boolean); if (a.length) send(a); }) : one(msg).then(send));
    if (msg?.method === "initialize") chain = chain.then(run);
    else chain.then(run);
  });
  return rl;
}

// Started as a program (also through npx, where the file is reached by a link), not when a test imports it.
const started = process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(new URL(import.meta.url).pathname);
if (started) {
  try {
    serve();
    if (!readKey(process.env)) process.stderr.write(NO_KEY + "\n");
  } catch (err) {
    process.stderr.write(err.message + "\n");
    process.exit(1);
  }
}
