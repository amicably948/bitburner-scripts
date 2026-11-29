// Every in-game file must be plain JavaScript: the game runs .js files exactly as written, so any
// TypeScript-only syntax (type annotations, `import type`, `as`) is a syntax error in the game.
// Types belong in JSDoc comments. Parses every file in manifest.txt with a plain JS parser.
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parse } from "acorn";

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const files = readFileSync(path.join(repo, "manifest.txt"), "utf8").split("\n").filter((l) => l && !l.startsWith("#"));
let bad = 0;
for (const f of files) {
  try {
    parse(readFileSync(path.join(repo, f), "utf8"), { sourceType: "module", ecmaVersion: "latest" });
  } catch (e) {
    bad++;
    console.error(`${f}: not plain JavaScript (${e.message}). Move types into JSDoc comments.`);
  }
}
if (bad) process.exit(1);
console.log(`All ${files.length} in-game files are plain JavaScript`);
