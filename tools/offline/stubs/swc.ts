// RAM calculation only parses (with Babel); the SWC transformer is never called.
export function transformSync(): never { throw new Error("not used"); }
export type ParserConfig = any;
