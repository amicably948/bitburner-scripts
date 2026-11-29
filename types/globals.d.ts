// Lets JSDoc in our .js files write {NS} (and other game types) the way the in-game editor does.
import type * as Defs from "./NetscriptDefinitions";

declare global {
  type NS = Defs.NS;
  type ScriptArg = Defs.ScriptArg;
}
export {};
