// Registers sim-loader.mjs (maps "/lib/..." style in-game imports to this repo). Used by sim.mjs.
import { register } from "node:module";
register("./sim-loader.mjs", import.meta.url);
