// Node module hook for sim.mjs: maps in-game absolute imports ("/lib/bus.js") to files in this repo.
import path from "node:path";
import { pathToFileURL, fileURLToPath } from "node:url";

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const GAME_DIRS = ["/lib/", "/modules/", "/workers/", "/tasks/"];

export async function resolve(specifier, context, next) {
  if (GAME_DIRS.some((d) => specifier.startsWith(d))) {
    return next(pathToFileURL(path.join(repo, specifier)).href, context);
  }
  return next(specifier, context);
}
