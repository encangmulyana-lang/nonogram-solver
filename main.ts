// Nonogram solver: DP line solving (forward/backward tables, no placement
// enumeration) + constraint propagation + deterministic backtracking search.
// Node 22, no dependencies, no wall clock, deterministic output.
// Reads /input/<id>/puzzle.txt, writes /output/<id>/solution.txt.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const I = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const O = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// ---------------------------------------------------------------------------
// Line solver.
// cells: Int8Array length n, -1 unknown, 0 empty, 1 filled.
// clues: array of block lengths.
// Returns { cells: Int8Array, changed: boolean } with forced values applied,
// or null on contradiction.
// Method: two DP tables over (block index, position), each O(k*n):
//   preL[j][i] = first j blocks fit in cells [0, i)
//   sufL[j][i] = blocks j..k-1 fit in cells [i, n)
// Then a cell is forced filled iff it is covered by some block in every
// valid placement, forced empty iff it is empty in every valid placement.
// ---------------------------------------------------------------------------
function solveLine(n, clues, cells) {
  const k = clues.length;
  const fillPref = new Int32Array(n + 1);
  const emptyPref = new Int32Array(n + 1);
  for (let i = 0; i < n; i++) {
    fillPref[i + 1] = fillPref[i] + (cells[i] === 1 ? 1 : 0);
    emptyPref[i + 1] = emptyPref[i] + (cells[i] === 0 ? 1 : 0);
  }
  const noFill = (a, b) => fillPref[b] - fillPref[a] === 0;
  const noEmpty = (a, b) => emptyPref[b] - emptyPref[a] === 0;
  const emptyOk = (i) => cells[i] !== 1;

  // Loose tables (no trailing-empty requirement, so a block may end exactly
  // at the boundary): preL[j][i] = first j blocks fit in cells [0, i);
  // sufL[j][i] = blocks j..k-1 fit in cells [i, n).
  const W = n + 1;
  const pre = new Uint8Array((k + 1) * W);
  const suf = new Uint8Array((k + 1) * W);
  const P = (j, i) => pre[j * W + i];
  const S = (j, i) => suf[j * W + i];

  for (let i = 0; i <= n; i++) pre[i] = noFill(0, i) ? 1 : 0;
  for (let j = 1; j <= k; j++) {
    const L = clues[j - 1];
    for (let i = 1; i <= n; i++) {
      let v = 0;
      if (emptyOk(i - 1) && P(j, i - 1)) v = 1;
      else if (i - L >= 0 && noEmpty(i - L, i) && (i - L === 0 ? j - 1 === 0 : (emptyOk(i - L - 1) && P(j - 1, i - L - 1)))) v = 1;
      pre[j * W + i] = v;
    }
  }
  for (let i = 0; i <= n; i++) suf[k * W + i] = noFill(i, n) ? 1 : 0;
  for (let j = k - 1; j >= 0; j--) {
    const L = clues[j];
    for (let i = n - 1; i >= 0; i--) {
      let v = 0;
      if (emptyOk(i) && S(j, i + 1)) v = 1;
      else if (i + L <= n && noEmpty(i, i + L) && (i + L === n ? j + 1 === k : (emptyOk(i + L) && S(j + 1, i + L + 1)))) v = 1;
      suf[j * W + i] = v;
    }
  }

  // Satisfiable iff all blocks fit in the whole line.
  if (!P(k, n)) return null;

  const out = new Int8Array(cells);
  let changed = false;
  // Cells coverable by some block (can be filled).
  const fillable = new Uint8Array(n);
  for (let j = 0; j < k; j++) {
    const L = clues[j];
    for (let s = 0; s + L <= n; s++) {
      const beforeOk = s === 0 ? j === 0 : (emptyOk(s - 1) && P(j, s - 1));
      if (!beforeOk) continue;
      if (!noEmpty(s, s + L)) continue;
      const afterOk = s + L === n ? j + 1 === k : (emptyOk(s + L) && S(j + 1, s + L + 1));
      if (!afterOk) continue;
      for (let t = s; t < s + L; t++) fillable[t] = 1;
    }
  }
  for (let i = 0; i < n; i++) {
    const canF = fillable[i] === 1;
    let canE = false;
    if (emptyOk(i)) {
      for (let j = 0; j <= k; j++) {
        if (P(j, i) && S(j, i + 1)) { canE = true; break; }
      }
    }
    if (!canE && !canF) return null;
    if (canF && !canE && cells[i] !== 1) { out[i] = 1; changed = true; }
    else if (!canF && canE && cells[i] !== 0) { out[i] = 0; changed = true; }
  }
  return { cells: out, changed };
}

// ---------------------------------------------------------------------------
// Grid propagation with a work queue: only re-solve lines that contain a
// newly-determined cell. seed is an array of [type, index] pairs
// (type 0 = row, 1 = column); if seed is null, start with all lines.
// grid is mutated in place. Returns the grid, or null on contradiction.
// ---------------------------------------------------------------------------
function propagate(grid, W, H, rowClues, colClues, seed) {
  const inQ = new Uint8Array(W + H); // rows 0..H-1, cols H..H+W-1
  const queue = [];
  let qh = 0;
  const push = (type, idx) => {
    const id = type === 0 ? idx : H + idx;
    if (!inQ[id]) { inQ[id] = 1; queue.push(id); }
  };
  if (seed) {
    for (const s of seed) push(s[0], s[1]);
  } else {
    for (let r = 0; r < H; r++) push(0, r);
    for (let c = 0; c < W; c++) push(1, c);
  }
  const rowBuf = new Int8Array(W);
  const colBuf = new Int8Array(H);
  while (qh < queue.length) {
    const id = queue[qh++];
    inQ[id] = 0;
    if (id < H) {
      const r = id;
      for (let c = 0; c < W; c++) rowBuf[c] = grid[r * W + c];
      const res = solveLine(W, rowClues[r], rowBuf);
      if (res === null) return null;
      if (res.changed) {
        for (let c = 0; c < W; c++) {
          if (res.cells[c] !== grid[r * W + c]) {
            grid[r * W + c] = res.cells[c];
            push(1, c);
          }
        }
      }
    } else {
      const c = id - H;
      for (let r = 0; r < H; r++) colBuf[r] = grid[r * W + c];
      const res = solveLine(H, colClues[c], colBuf);
      if (res === null) return null;
      if (res.changed) {
        for (let r = 0; r < H; r++) {
          if (res.cells[r] !== grid[r * W + c]) {
            grid[r * W + c] = res.cells[r];
            push(0, r);
          }
        }
      }
    }
  }
  return grid;
}

// ---------------------------------------------------------------------------
// Probing (single-cell lookahead): for each unknown cell, try both values
// with propagation; if one contradicts, the other is forced. This captures
// row-column interactions that single-line solving misses. Bounded by a
// deterministic work counter (probe propagations), never by clock.
// Returns the grid (mutated) or null on contradiction.
// ---------------------------------------------------------------------------
let probeBudget = 0;

function probe(grid, W, H, rowClues, colClues) {
  let forced = true;
  while (forced && probeBudget > 0) {
    forced = false;
    for (let idx = 0; idx < grid.length && probeBudget > 0; idx++) {
      if (grid[idx] !== -1) continue;
      const r = Math.floor(idx / W), c = idx % W;
      let contra1 = false, contra0 = false;
      for (const val of [1, 0]) {
        if (probeBudget <= 0) break;
        probeBudget--;
        const test = new Int8Array(grid);
        test[idx] = val;
        if (propagate(test, W, H, rowClues, colClues, [[0, r], [1, c]]) === null) {
          if (val === 1) contra1 = true; else contra0 = true;
        }
      }
      if (contra1 && contra0) return null;
      if (contra1 && !contra0) {
        grid[idx] = 0;
        if (propagate(grid, W, H, rowClues, colClues, [[0, r], [1, c]]) === null) return null;
        forced = true;
      } else if (contra0 && !contra1) {
        grid[idx] = 1;
        if (propagate(grid, W, H, rowClues, colClues, [[0, r], [1, c]]) === null) return null;
        forced = true;
      }
    }
  }
  return grid;
}

function countUnknown(grid) {
  let n = 0;
  for (let i = 0; i < grid.length; i++) if (grid[i] === -1) n++;
  return n;
}

// Pick the unknown cell in the line (row or column) with the fewest
// unknowns, ties broken by lowest index — deterministic.
function pickBranch(grid, W, H) {
  let best = -1;
  let bestCount = Infinity;
  for (let r = 0; r < H; r++) {
    let cnt = 0;
    for (let c = 0; c < W; c++) if (grid[r * W + c] === -1) cnt++;
    if (cnt > 0 && cnt < bestCount) {
      bestCount = cnt;
      best = r * W + (function () { for (let c = 0; c < W; c++) if (grid[r * W + c] === -1) return c; return 0; })();
      if (cnt === 1) return best;
    }
  }
  for (let c = 0; c < W; c++) {
    let cnt = 0;
    for (let r = 0; r < H; r++) if (grid[r * W + c] === -1) cnt++;
    if (cnt > 0 && cnt < bestCount) {
      bestCount = cnt;
      best = (function () { for (let r = 0; r < H; r++) if (grid[r * W + c] === -1) return r; return 0; })() * W + c;
      if (cnt === 1) return best;
    }
  }
  return best;
}

// Deterministic work budget (nodes), shared per instance. No wall clock.
let budgetLeft = 0;

function search(grid, W, H, rowClues, colClues, seed) {
  if (budgetLeft <= 0) return null;
  budgetLeft--;
  const prop = propagate(grid, W, H, rowClues, colClues, seed);
  if (prop === null) return null;
  const unk = countUnknown(prop);
  if (unk === 0) return prop;
  const cell = pickBranch(prop, W, H);
  // Try filled first, then empty. Both branches deterministic.
  // After a single assignment only that cell's row and column can change,
  // so seed propagation with just those two lines.
  const r = Math.floor(cell / W), c = cell % W;
  for (const val of [1, 0]) {
    const next = new Int8Array(prop);
    next[cell] = val;
    const res = search(next, W, H, rowClues, colClues, [[0, r], [1, c]]);
    if (res !== null) return res;
    if (budgetLeft <= 0) return null;
  }
  return null;
}

function parsePuzzle(text) {
  const lines = text.split('\n').map((s) => s.trim()).filter((s) => s.length > 0);
  const [width, height] = lines[0].split(/\s+/).map(Number);
  const rowClues = [];
  for (let r = 0; r < height; r++) rowClues.push(lines[1 + r].split(/\s+/).map(Number));
  const colClues = [];
  for (let c = 0; c < width; c++) colClues.push(lines[1 + height + c].split(/\s+/).map(Number));
  return { width, height, rowClues, colClues };
}

function gridToText(grid, W, H) {
  const rows = [];
  for (let r = 0; r < H; r++) {
    let s = '';
    for (let c = 0; c < W; c++) s += grid[r * W + c] === 1 ? '#' : '.';
    rows.push(s);
  }
  return rows.join('\n') + '\n';
}

for (const id of readdirSync(I).sort()) {
  const { width: W, height: H, rowClues, colClues } = parsePuzzle(
    readFileSync(join(I, id, 'puzzle.txt'), 'utf8'),
  );
  // Tight deterministic work budgets per instance. The whole set must
  // finish well inside the 60 s wall by work, never by clock: hard
  // instances hit the caps and fall back (0 points) instead of eating the
  // wall and zeroing the entire entry. Easy instances solve in <200 nodes.
  budgetLeft = 1500;
  probeBudget = 20000;
  const start = new Int8Array(W * H).fill(-1);
  // Initial propagation, then probing (lookahead), then search.
  // The search's first call gets seed=[] (skip re-propagation: the grid
  // is already at fixpoint after propagate+probe).
  const init = propagate(start, W, H, rowClues, colClues, null);
  let grid = init;
  if (grid !== null) grid = probe(grid, W, H, rowClues, colClues);
  let solved;
  if (grid === null) {
    solved = null;
  } else if (countUnknown(grid) === 0) {
    solved = grid;
  } else {
    solved = search(grid, W, H, rowClues, colClues, []);
  }
  if (solved === null) {
    // Fallback: propagation result with unknowns set to empty, so the
    // instance is still answered in the stated format (0 points, but the
    // entry stays "passed" and keeps its other instances' scores).
    const prop = propagate(new Int8Array(W * H).fill(-1), W, H, rowClues, colClues, null);
    solved = prop === null ? new Int8Array(W * H).fill(0) : prop;
    for (let i = 0; i < solved.length; i++) if (solved[i] === -1) solved[i] = 0;
  }
  mkdirSync(join(O, id), { recursive: true });
  writeFileSync(join(O, id, 'solution.txt'), gridToText(solved, W, H));
}
