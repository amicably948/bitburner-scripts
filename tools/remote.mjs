// Bitburner Remote API bridge. Run on the same computer as the game.
//
//   node tools/remote.mjs serve [--port 12525] [--watch]
//       WebSocket server the game connects to (Options → Remote API: hostname localhost, port 12525,
//       then Connect). Also listens on 127.0.0.1:<port+1> for the commands below.
//       --watch pushes any changed in-game file automatically.
//   node tools/remote.mjs push            push every file in manifest.txt (plus manifest.txt) to home
//   node tools/remote.mjs defs            save the game's NetscriptDefinitions.d.ts into types/
//   node tools/remote.mjs ram             the game's calculateRam for every script
//   node tools/remote.mjs ls              list files on home
//   node tools/remote.mjs get <file>      print a file from home (e.g. data/status.json)
//   node tools/remote.mjs call <method> '<json params>'   any other Remote API method
//
// Protocol: JSON-RPC 2.0 over WebSocket; the game is the client. Methods (v3.0.1): pushFile, getFile,
// getFileMetadata, deleteFile, getFileNames, getAllFiles, getAllFileMetadata, calculateRam,
// getDefinitionFile, getSaveFile, getAllServers.
import http from "node:http";
import { readFileSync, writeFileSync, watch } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const opt = (name, def) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : def;
};
const PORT = Number(opt("port", process.env.BB_REMOTE_PORT ?? 12525));
const CONTROL = PORT + 1;

const manifestFiles = () =>
  readFileSync(path.join(repo, "manifest.txt"), "utf8")
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith("#"));

// ------------------------------------------------------------------ server side
async function serve() {
  const { WebSocketServer } = await import("ws");
  const wss = new WebSocketServer({ port: PORT });
  let game = null;
  let nextId = 1;
  const pending = new Map();

  wss.on("connection", (ws) => {
    if (game) game.close();
    game = ws;
    console.log(`Game connected.`);
    ws.on("message", (raw) => {
      let msg;
      try {
        msg = JSON.parse(String(raw));
      } catch {
        return;
      }
      const p = pending.get(msg.id);
      if (!p) return;
      pending.delete(msg.id);
      if (msg.error) p.reject(new Error(msg.error));
      else p.resolve(msg.result);
    });
    ws.on("close", () => {
      if (game === ws) game = null;
      console.log("Game disconnected.");
    });
  });

  const rpc = (method, params) =>
    new Promise((resolve, reject) => {
      if (!game) return reject(new Error("game not connected: in Bitburner, Options → Remote API → Connect"));
      const id = nextId++;
      pending.set(id, { resolve, reject });
      game.send(JSON.stringify({ jsonrpc: "2.0", id, method, params }));
      setTimeout(() => pending.has(id) && (pending.delete(id), reject(new Error(`${method} timed out`))), 30_000);
    });

  const pushFile = (file) => rpc("pushFile", { filename: file, content: readFileSync(path.join(repo, file), "utf8"), server: "home" });

  // Local control endpoint, so the commands below can reuse the open game connection.
  http
    .createServer(async (req, res) => {
      let body = "";
      for await (const chunk of req) body += chunk;
      try {
        const { method, params } = JSON.parse(body || "{}");
        let result;
        if (method === "pushAll") {
          const files = ["manifest.txt", ...manifestFiles()];
          for (const f of files) await pushFile(f);
          result = `pushed ${files.length} files`;
        } else result = await rpc(method, params);
        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify({ result }));
      } catch (e) {
        res.writeHead(500, { "content-type": "application/json" });
        res.end(JSON.stringify({ error: String(e.message ?? e) }));
      }
    })
    .listen(CONTROL, "127.0.0.1");

  if (args.includes("--watch")) {
    const timers = new Map();
    watch(repo, { recursive: true }, (_ev, name) => {
      if (!name) return;
      const file = name.split(path.sep).join("/");
      if (file !== "manifest.txt" && !manifestFiles().includes(file)) return;
      clearTimeout(timers.get(file));
      timers.set(
        file,
        setTimeout(() => pushFile(file).then(() => console.log(`pushed ${file}`), (e) => console.log(`push ${file} failed: ${e.message}`)), 200),
      );
    });
  }
  console.log(`Waiting for the game on ws://localhost:${PORT} (Options → Remote API: hostname localhost, port ${PORT}, Connect).`);
  console.log(`Commands: node tools/remote.mjs push | defs | ram | ls | get <file>`);
}

// ------------------------------------------------------------------ client side
async function call(method, params) {
  const res = await fetch(`http://127.0.0.1:${CONTROL}/`, { method: "POST", body: JSON.stringify({ method, params }) }).catch(() => {
    throw new Error(`no bridge running on port ${CONTROL}: start it with  node tools/remote.mjs serve`);
  });
  const out = await res.json();
  if (out.error) throw new Error(out.error);
  return out.result;
}

const commands = {
  serve,
  push: async () => console.log(await call("pushAll")),
  defs: async () => {
    const text = await call("getDefinitionFile");
    const file = path.join(repo, "types/NetscriptDefinitions.d.ts");
    const before = readFileSync(file, "utf8");
    writeFileSync(file, text);
    console.log(before === text ? "types/NetscriptDefinitions.d.ts: identical to the game's." : "types/NetscriptDefinitions.d.ts updated from the game. Review the diff, then run npm run typecheck.");
  },
  ram: async () => {
    for (const f of manifestFiles().filter((f) => !f.startsWith("lib/"))) {
      const r = await call("calculateRam", { filename: f, server: "home" }).catch((e) => `ERROR ${e.message}`);
      console.log(`${typeof r === "number" ? r.toFixed(2).padStart(6) + " GB" : r}  ${f}`);
    }
  },
  ls: async () => console.log((await call("getFileNames", { server: "home" })).sort().join("\n")),
  get: async () => console.log(await call("getFile", { filename: args[1], server: "home" })),
  call: async () => console.log(JSON.stringify(await call(args[1], JSON.parse(args[2] ?? "{}")), null, 1)),
};

const cmd = commands[args[0]];
if (!cmd) {
  console.log(readFileSync(fileURLToPath(import.meta.url), "utf8").split("\n").filter((l) => l.startsWith("//")).join("\n"));
  process.exit(1);
}
cmd().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
