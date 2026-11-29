// git-pull.ts is the one file players create by hand, so it must parse as plain JavaScript too:
// if it is saved as git-pull.js, the game parses it as JS. Fails if TypeScript-only syntax is used.
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parse } from "acorn";

const file = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../git-pull.ts");
try {
  parse(readFileSync(file, "utf8"), { sourceType: "module", ecmaVersion: "latest" });
  console.log("git-pull.ts parses as plain JavaScript");
} catch (e) {
  console.error(`git-pull.ts is not valid JavaScript (${e.message}). Keep it free of TypeScript-only syntax.`);
  process.exit(1);
}
