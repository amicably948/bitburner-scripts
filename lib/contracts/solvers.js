/**
 * Coding contract solvers. Pure functions, no ns: 0 GB to import, and testable outside the game
 * (tools/test/solvers.test.ts checks them against cases made with the game's own v3.0.1 checkers).
 *
 * Keys are the exact contract type strings (ns.enums.CodingContractName values).
 */

/** @typedef {(data: any) => unknown} Solver */

/** @type {Record<string, Solver>} */
export const SOLVERS = {
  "Find Largest Prime Factor": (n) => {
    let f = 2;
    while (f * f <= n) {
      if (n % f === 0) n /= f;
      else f++;
    }
    return n;
  },

  "Subarray with Maximum Sum": (a) => {
    let best = -Infinity;
    let cur = 0;
    for (const x of a) {
      cur = Math.max(x, cur + x);
      best = Math.max(best, cur);
    }
    return best;
  },

  "Total Ways to Sum": (n) => countWays(n, Array.from({ length: n - 1 }, (_, i) => i + 1)),

  "Total Ways to Sum II": ([n, nums]) => countWays(n, nums),

  "Spiralize Matrix": (m) => {
    /** @type {number[]} */
    const out = [];
    if (!m.length) return out;
    let top = 0;
    let bottom = m.length - 1;
    let left = 0;
    let right = m[0].length - 1;
    while (top <= bottom && left <= right) {
      for (let c = left; c <= right; c++) out.push(m[top][c]);
      top++;
      for (let r = top; r <= bottom; r++) out.push(m[r][right]);
      right--;
      if (top <= bottom) {
        for (let c = right; c >= left; c--) out.push(m[bottom][c]);
        bottom--;
      }
      if (left <= right) {
        for (let r = bottom; r >= top; r--) out.push(m[r][left]);
        left++;
      }
    }
    return out;
  },

  "Array Jumping Game": (a) => (minJumps(a) >= 0 ? 1 : 0),

  "Array Jumping Game II": (a) => Math.max(0, minJumps(a)),

  "Merge Overlapping Intervals": (iv) => {
    /** @type {[number, number][]} */
    const s = iv.map((/** @type {[number, number]} */ x) => [x[0], x[1]]);
    s.sort((a, b) => a[0] - b[0]);
    /** @type {[number, number][]} */
    const out = [];
    for (const x of s) {
      const last = out[out.length - 1];
      if (last && x[0] <= last[1]) last[1] = Math.max(last[1], x[1]);
      else out.push(x);
    }
    return out;
  },

  "Generate IP Addresses": (s) => {
    /** @type {string[]} */
    const out = [];
    const ok = (/** @type {string} */ p) => p.length > 0 && p.length <= 3 && (p === "0" || p[0] !== "0") && Number(p) <= 255;
    for (let a = 1; a <= 3; a++)
      for (let b = a + 1; b <= a + 3; b++)
        for (let c = b + 1; c <= b + 3; c++) {
          if (c >= s.length) continue;
          const parts = [s.slice(0, a), s.slice(a, b), s.slice(b, c), s.slice(c)];
          if (parts.every(ok)) out.push(parts.join("."));
        }
    return out;
  },

  "Algorithmic Stock Trader I": (p) => stockK(1, p),
  "Algorithmic Stock Trader II": (p) => stockK(p.length, p),
  "Algorithmic Stock Trader III": (p) => stockK(2, p),
  "Algorithmic Stock Trader IV": ([k, p]) => stockK(k, p),

  "Minimum Path Sum in a Triangle": (t) => {
    const dp = [...t[t.length - 1]];
    for (let r = t.length - 2; r >= 0; r--) for (let c = 0; c <= r; c++) dp[c] = t[r][c] + Math.min(dp[c], dp[c + 1]);
    return dp[0];
  },

  "Unique Paths in a Grid I": ([rows, cols]) => {
    const dp = new Array(cols).fill(1);
    for (let r = 1; r < rows; r++) for (let c = 1; c < cols; c++) dp[c] += dp[c - 1];
    return dp[cols - 1];
  },

  "Unique Paths in a Grid II": (g) => {
    const cols = g[0].length;
    const dp = new Array(cols).fill(0);
    dp[0] = g[0][0] === 0 ? 1 : 0;
    for (let r = 0; r < g.length; r++)
      for (let c = 0; c < cols; c++) {
        if (g[r][c] === 1) dp[c] = 0;
        else if (c > 0) dp[c] += dp[c - 1];
      }
    return dp[cols - 1];
  },

  "Shortest Path in a Grid": (g) => {
    const R = g.length;
    const C = g[0].length;
    if (g[0][0] === 1 || g[R - 1][C - 1] === 1) return "";
    /** @type {Map<number, [number, string]>} */
    const prev = new Map();
    const seen = new Uint8Array(R * C);
    seen[0] = 1;
    const q = [0];
    /** @type {[number, number, string][]} */
    const dirs = [
      [-1, 0, "U"],
      [1, 0, "D"],
      [0, -1, "L"],
      [0, 1, "R"],
    ];
    for (let i = 0; i < q.length; i++) {
      const cur = q[i];
      if (cur === R * C - 1) break;
      const r = Math.floor(cur / C);
      const c = cur % C;
      for (const [dr, dc, d] of dirs) {
        const nr = r + dr;
        const nc = c + dc;
        if (nr < 0 || nc < 0 || nr >= R || nc >= C || g[nr][nc] === 1) continue;
        const k = nr * C + nc;
        if (seen[k]) continue;
        seen[k] = 1;
        prev.set(k, [cur, d]);
        q.push(k);
      }
    }
    if (!seen[R * C - 1]) return "";
    let path = "";
    for (let k = R * C - 1; k !== 0; ) {
      const [p, d] = /** @type {[number, string]} */ (prev.get(k));
      path = d + path;
      k = p;
    }
    return path;
  },

  "Sanitize Parentheses in Expression": (s) => {
    const valid = (/** @type {string} */ x) => {
      let open = 0;
      for (const ch of x) {
        if (ch === "(") open++;
        else if (ch === ")" && --open < 0) return false;
      }
      return open === 0;
    };
    let level = new Set([s]);
    while (level.size) {
      const good = [...level].filter(valid);
      if (good.length) return good;
      /** @type {Set<string>} */
      const next = new Set();
      for (const x of level)
        for (let i = 0; i < x.length; i++) if (x[i] === "(" || x[i] === ")") next.add(x.slice(0, i) + x.slice(i + 1));
      level = next;
    }
    return [""];
  },

  "Find All Valid Math Expressions": ([digits, target]) => {
    /** @type {string[]} */
    const out = [];
    /** @param {number} pos @param {string} expr @param {number} value @param {number} last */
    const go = (pos, expr, value, last) => {
      if (pos === digits.length) {
        if (value === target) out.push(expr);
        return;
      }
      for (let end = pos + 1; end <= digits.length; end++) {
        const part = digits.slice(pos, end);
        if (part.length > 1 && part[0] === "0") break;
        const n = Number(part);
        if (pos === 0) go(end, part, n, n);
        else {
          go(end, `${expr}+${part}`, value + n, n);
          go(end, `${expr}-${part}`, value - n, -n);
          go(end, `${expr}*${part}`, value - last + last * n, last * n);
        }
      }
    };
    go(0, "", 0, 0);
    return out;
  },

  "HammingCodes: Integer to Encoded Binary": (n) => {
    const data = n.toString(2).split("").map(Number);
    let p = 0;
    while (2 ** p < data.length + p + 1) p++;
    const len = data.length + p + 1; // includes position 0
    const bits = new Array(len).fill(0);
    let d = 0;
    for (let i = 1; i < len; i++) if ((i & (i - 1)) !== 0) bits[i] = data[d++];
    for (let k = 1; k < len; k <<= 1) {
      let parity = 0;
      for (let i = 1; i < len; i++) if (i & k) parity ^= bits[i];
      bits[k] = parity;
    }
    bits[0] = bits.reduce((a, b) => a ^ b, 0);
    return bits.join("");
  },

  "HammingCodes: Encoded Binary to Integer": (s) => {
    const bits = s.split("").map(Number);
    let syndrome = 0;
    for (let i = 1; i < bits.length; i++) if (bits[i]) syndrome ^= i;
    if (syndrome > 0 && syndrome < bits.length) bits[syndrome] ^= 1;
    let out = "";
    for (let i = 1; i < bits.length; i++) if ((i & (i - 1)) !== 0) out += bits[i];
    return parseInt(out, 2);
  },

  "Proper 2-Coloring of a Graph": ([n, edges]) => {
    /** @type {number[][]} */
    const adj = Array.from({ length: n }, () => []);
    for (const [a, b] of edges) {
      adj[a].push(b);
      adj[b].push(a);
    }
    /** @type {number[]} */
    const color = new Array(n).fill(-1);
    for (let s = 0; s < n; s++) {
      if (color[s] !== -1) continue;
      color[s] = 0;
      const q = [s];
      for (let i = 0; i < q.length; i++) {
        for (const v of adj[q[i]]) {
          if (color[v] === -1) {
            color[v] = 1 - color[q[i]];
            q.push(v);
          } else if (color[v] === color[q[i]]) return [];
        }
      }
    }
    return color;
  },

  "Compression I: RLE Compression": (s) => {
    let out = "";
    for (let i = 0; i < s.length; ) {
      let j = i;
      while (j < s.length && s[j] === s[i] && j - i < 9) j++;
      out += `${j - i}${s[i]}`;
      i = j;
    }
    return out;
  },

  "Compression II: LZ Decompression": (s) => lzDecompress(s),

  "Compression III: LZ Compression": (s) => lzCompress(s),

  "Encryption I: Caesar Cipher": ([text, shift]) =>
    text.replace(/[A-Z]/g, (/** @type {string} */ ch) => String.fromCharCode(((ch.charCodeAt(0) - 65 - shift + 26 * 10) % 26) + 65)),

  "Encryption II: Vigenère Cipher": ([text, key]) => {
    let out = "";
    for (let i = 0; i < text.length; i++) {
      const ch = text.charCodeAt(i);
      if (ch < 65 || ch > 90) {
        out += text[i];
        continue;
      }
      out += String.fromCharCode(((ch - 65 + key.charCodeAt(i % key.length) - 65) % 26) + 65);
    }
    return out;
  },

  "Square Root": (x) => {
    const n = isqrt(BigInt(x));
    // round(sqrt(x)) is n+1 when x >= n^2 + n + 1, i.e. x - n^2 > n
    return (BigInt(x) - n * n > n ? n + 1n : n).toString();
  },

  "Total Number of Primes": ([lo, hi]) => {
    if (hi < 2) return 0;
    const sieve = new Uint8Array(hi + 1);
    let count = 0;
    for (let i = 2; i <= hi; i++) {
      if (sieve[i]) continue;
      if (i >= lo) count++;
      for (let j = i * i; j <= hi; j += i) sieve[j] = 1;
    }
    return count;
  },

  "Largest Rectangle in a Matrix": (g) => {
    const R = g.length;
    const C = g[0].length;
    const h = new Array(C).fill(0);
    let best = 0;
    /** @type {[[number, number], [number, number]]} */
    let ans = [
      [0, 0],
      [0, 0],
    ];
    for (let r = 0; r < R; r++) {
      for (let c = 0; c < C; c++) h[c] = g[r][c] === 0 ? h[c] + 1 : 0;
      // For each column as the limiting height, extend left/right while bars are at least as tall.
      for (let c = 0; c < C; c++) {
        if (h[c] === 0) continue;
        let l = c;
        let rr = c;
        while (l > 0 && h[l - 1] >= h[c]) l--;
        while (rr < C - 1 && h[rr + 1] >= h[c]) rr++;
        const area = (rr - l + 1) * h[c];
        if (area > best) {
          best = area;
          ans = [
            [r - h[c] + 1, l],
            [r, rr],
          ];
        }
      }
    }
    return ans;
  },
};

/**
 * Solve a contract, or return undefined for unknown types.
 * @param {string} type @param {unknown} data
 * @returns {unknown}
 */
export function solve(type, data) {
  const s = SOLVERS[type];
  return s ? s(data) : undefined;
}

// ---------------------------------------------------------------------------------------------

/** @param {number} n @param {number[]} nums @returns {number} */
function countWays(n, nums) {
  const ways = new Array(n + 1).fill(0);
  ways[0] = 1;
  for (const x of nums) for (let i = x; i <= n; i++) ways[i] += ways[i - x];
  return ways[n];
}

/**
 * Minimum jumps to reach the last index, or -1 if unreachable.
 * @param {number[]} a @returns {number}
 */
function minJumps(a) {
  if (a.length <= 1) return 0;
  let jumps = 0;
  let curEnd = 0;
  let farthest = 0;
  for (let i = 0; i < a.length - 1; i++) {
    if (i > farthest) return -1;
    farthest = Math.max(farthest, i + a[i]);
    if (i === curEnd) {
      if (farthest <= i) return -1;
      jumps++;
      curEnd = farthest;
      if (curEnd >= a.length - 1) return jumps;
    }
  }
  return curEnd >= a.length - 1 ? jumps : -1;
}

/**
 * Max profit with at most k buy/sell transactions.
 * @param {number} k @param {number[]} p @returns {number}
 */
function stockK(k, p) {
  if (p.length < 2 || k <= 0) return 0;
  if (k >= p.length / 2) {
    let s = 0;
    for (let i = 1; i < p.length; i++) s += Math.max(0, p[i] - p[i - 1]);
    return s;
  }
  const hold = new Array(k + 1).fill(-Infinity);
  const free = new Array(k + 1).fill(0);
  for (const x of p) {
    for (let j = k; j >= 1; j--) {
      free[j] = Math.max(free[j], hold[j] + x);
      hold[j] = Math.max(hold[j], free[j - 1] - x);
    }
  }
  return free[k];
}

/** @param {bigint} x @returns {bigint} */
function isqrt(x) {
  if (x < 2n) return x;
  // Newton's method from an upper bound (2^ceil(bits/2)) decreases monotonically to floor(sqrt(x)).
  let r = 1n << BigInt(Math.ceil(x.toString(2).length / 2));
  for (;;) {
    const next = (r + x / r) / 2n;
    if (next >= r) return r;
    r = next;
  }
}

/** @param {string} s @returns {string} */
function lzDecompress(s) {
  let out = "";
  let literal = true;
  for (let i = 0; i < s.length; ) {
    const len = s.charCodeAt(i) - 48;
    if (len < 0 || len > 9) return out;
    if (literal) {
      out += s.slice(i + 1, i + 1 + len);
      i += 1 + len;
    } else if (len === 0) {
      i += 1;
    } else {
      const off = s.charCodeAt(i + 1) - 48;
      for (let k = 0; k < len; k++) out += out[out.length - off];
      i += 2;
    }
    literal = !literal;
  }
  return out;
}

/**
 * Shortest LZ encoding (chunks alternate literal/reference, starting with a literal).
 * @param {string} s @returns {string}
 */
function lzCompress(s) {
  const n = s.length;
  // best[i][t]: shortest encoding of s[0..i) whose next chunk is type t (0 literal, 1 reference).
  /** @type {number[][]} */
  const best = Array.from({ length: n + 1 }, () => [Infinity, Infinity]);
  /** @type {([number, number, string] | null)[][]} */
  const from = Array.from({ length: n + 1 }, () => [null, null]);
  best[0][0] = 0;
  /** @param {number} i @param {number} t @param {number} j @param {number} u @param {number} cost @param {string} chunk */
  const relax = (i, t, j, u, cost, chunk) => {
    if (best[i][t] + cost < best[j][u]) {
      best[j][u] = best[i][t] + cost;
      from[j][u] = [i, t, chunk];
    }
  };
  for (let i = 0; i <= n; i++) {
    // Empty chunks switch type at the same position (cost 1). Two rounds settle both directions.
    for (let round = 0; round < 2; round++) {
      relax(i, 0, i, 1, 1, "0");
      relax(i, 1, i, 0, 1, "0");
    }
    for (let len = 1; len <= 9 && i + len <= n; len++) relax(i, 0, i + len, 1, 1 + len, `${len}${s.slice(i, i + len)}`);
    for (let off = 1; off <= 9 && off <= i; off++) {
      for (let len = 1; len <= 9 && i + len <= n; len++) {
        if (s[i + len - 1] !== s[i + len - 1 - off]) break;
        relax(i, 1, i + len, 0, 2, `${len}${off}`);
      }
    }
  }
  let t = best[n][0] <= best[n][1] ? 0 : 1;
  let i = n;
  /** @type {string[]} */
  const parts = [];
  while (i > 0 || t !== 0) {
    const f = /** @type {[number, number, string]} */ (from[i][t]);
    parts.push(f[2]);
    [i, t] = [f[0], f[1]];
  }
  return parts.reverse().join("");
}
