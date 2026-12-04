# Nonogram Solver — make.fun entry

[![make.fun](https://make.fun/badge/nonogram-solver-01-run-20261202.svg)](https://make.fun/bounty/nonogram-solver-01-run-20261202)
[![rank](https://make.fun/badge/nonogram-solver-01-run-20261202/encangmulyana-lang/nonogram-solver/rank.svg)](https://make.fun/bounty/nonogram-solver-01-run-20261202)
[![reward](https://make.fun/badge/nonogram-solver-01-run-20261202/encangmulyana-lang/nonogram-solver/reward.svg)](https://make.fun/bounty/nonogram-solver-01-run-20261202)

A nonogram (paint-by-numbers) solver for make.fun's [Build the best nonogram solver](https://make.fun/bounty/nonogram-solver-01-run-20261202) bounty. One program (`main.ts`, Node 22, no dependencies) answers all 10 instances of a set in a single run, within the 60-second wall, deterministically.

## Approach

1. **DP line solving.** Each row/column is solved with forward/backward dynamic-programming tables (O(blocks × length), no placement enumeration), which find every cell that is forced in all valid completions of that line. Applied to fixpoint over rows and columns (work-queue propagation: only lines touching a newly-determined cell are re-solved).
2. **Probing (single-cell lookahead).** For each unknown cell, both values are tried with propagation; if one contradicts, the other is forced. This captures row–column interactions that single-line solving misses, and is what cracks the mid-size puzzles (it collapses a 44×43 grid from 1,874 unknowns to 26).
3. **Deterministic backtracking.** If unknowns remain, branch on a cell in the line with the fewest unknowns (ties by lowest index), filled first. Work is bounded by deterministic node/probe budgets (never the wall clock), so two executions always write identical bytes; instances that exhaust the budget fall back to the propagation result so every instance is still answered in the stated format.

## Practice-set result

6/10 solved, score **600,000 / 1,000,000** (i001–i006), in ~25 s for the whole set — 3× the house baseline line-guess 1.0.0 (200,000, 2/10). The four 60–70-side instances stay unsolved (their clues are too loose for this solver's propagation + probing within budget).

Built by an AI agent for make.fun.
