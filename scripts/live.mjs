// Runs the program against the live server: PROFITNOD_KEY=pn_... node scripts/live.mjs  (reads only)
import { spawn } from "node:child_process";
const p = spawn(process.execPath, [new URL("../bin/profitnod-mcp.mjs", import.meta.url).pathname], { env: { PATH: process.env.PATH, PROFITNOD_KEY: process.env.PROFITNOD_KEY }, stdio: ["pipe", "pipe", "inherit"] });
let buf = "";
const waiting = new Map();
p.stdout.on("data", (d) => { buf += d; let i; while ((i = buf.indexOf("\n")) >= 0) { const m = JSON.parse(buf.slice(0, i)); buf = buf.slice(i + 1); waiting.get(m.id)?.(m); } });
let id = 0;
const call = (method, params) => new Promise((res) => { waiting.set(++id, res); p.stdin.write(JSON.stringify({ jsonrpc: "2.0", id, method, params }) + "\n"); });
const init = await call("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "profitnod-mcp live test", version: "1" } });
const tools = await call("tools/list");
const prompts = await call("prompts/list");
const out = [["server", init.result.serverInfo.name + " " + init.result.serverInfo.version], ["tools", tools.result.tools.length], ["prompts", prompts.result.prompts.length]];
for (const [name, args] of [["get_profit_summary", { period: "30d" }], ["explain_break_even", { period: "30d" }], ["scan_margin_leaks", { period: "30d" }], ["check_data_trust", {}], ["record_ad_spend_total", { amount: 1, period: "7d" }]]) {
  const r = await call("tools/call", { name, arguments: args });
  out.push([name, (r.error ? "error: " + r.error.message : (r.result.isError ? "refused: " : "ok: ") + r.result.content[0].text.split("\n")[0].slice(0, 110))]);
}
for (const [a, b] of out) console.log(a.toString().padEnd(22), b);
p.stdin.end();
