import { CodingContractTypes as T } from "./game-contracts.mjs";
const { SOLVERS } = await import(process.argv[2]);
const N = Number(process.argv[3] ?? 500);
const fixtures = [];
let bad = 0;
for (const [type, def] of Object.entries(T)) {
  if (!SOLVERS[type]) { console.log("MISSING", type); bad++; continue; }
  let fail = 0, t0 = Date.now(), firstFail = null;
  for (let i = 0; i < N; i++) {
    const state = def.generate();
    const data = def.getData ? def.getData(state) : state;
    const copy = typeof data === "bigint" ? data : structuredClone(data);
    let ans = SOLVERS[type](copy);
    let ok;
    try {
      let a = ans;
      if (typeof a === "string") a = def.convertAnswer(a);
      ok = def.validateAnswer(a) && def.solver(state, a);
    } catch (e) { ok = false; }
    if (!ok) { fail++; firstFail ??= { data: typeof data === "bigint" ? String(data) : data, ans: String(ans), expected: String(def.getAnswer(state)) }; }
    else if (i < 4) fixtures.push({ type, data: typeof data === "bigint" ? { bigint: String(data) } : data, answer: typeof ans === "bigint" ? String(ans) : ans });
  }
  const ms = Date.now() - t0;
  console.log(`${fail ? "FAIL" : "ok  "} ${type.padEnd(42)} ${N - fail}/${N} ${ms}ms`);
  if (firstFail) { bad++; console.log("   ", JSON.stringify(firstFail).slice(0, 400)); }
}
if (process.argv[4]) (await import("node:fs")).writeFileSync(process.argv[4], JSON.stringify(fixtures));
process.exit(bad ? 1 : 0);
