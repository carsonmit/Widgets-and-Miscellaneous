/*
 Automatic tests for the Chomp Solver.

 Run them from this folder with:
     node --test test_solver.js

 Each test sets up a situation and checks that the app's code gives the right
 answer. `assert` stops a test with an error if something isn't as expected.
*/
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { fullBoard, bite, flip, squareName, columnName, countPositions, solve, winningMoves } = require('./solver.js');
const { namedRule, isWinning, analyze, bestDelay, evidence } = require('./rules.js');

/* ---------------- Helpers ---------------- */
const names = moves => moves.map(([r, c]) => squareName(r, c)).sort();
/** "C2" -> [1, 2] (single letters only, which is all the tests need) */
const at = name => [Number(name.slice(1)) - 1, name.charCodeAt(0) - 65];
const play = (rows, ...moves) => moves.reduce((left, name) => bite(left, ...at(name)), rows);
const firstMoves = (r, c) => names(winningMoves(fullBoard(r, c), solve(fullBoard(r, c))));

/** Every position that fits on an r by c board, except the empty one. */
function* allPositions(r, c, rows = []) {
  if (rows.length) yield rows;
  if (rows.length === r) return;
  for (let length = 1; length <= (rows.length ? rows.at(-1) : c); length++) yield* allPositions(r, c, [...rows, length]);
}

/** A second, deliberately simple solver that shares no solving code with solver.js: just try every move. */
const memory = new Map([['', false]]);   // the empty board is not losing: the opponent just took the poison
function slowIsLosing(rows) {
  const key = rows.join();
  if (!memory.has(key)) {
    const losing = !rows.some((length, r) => Array.from({ length }, (_, c) => c).some(c =>
      slowIsLosing(rows.map((x, i) => i < r ? x : Math.min(x, c)).filter(x => x > 0))));
    memory.set(key, losing);
  }
  return memory.get(key);
}

/* ---------------- The answers we expect ---------------- */
const EXPECTED = { '3x3': 'B2', '4x4': 'B2', '5x5': 'B2', '3x4': 'C2', '3x5': 'D3', '4x5': 'C3', '4x6': 'C2', '5x6': 'D3',
  '8x10': 'I4 F5', '8x12': 'C2', '12x8': 'B3' };
for (const [board, answer] of Object.entries(EXPECTED)) {
  test(`${board}: the winning first moves are exactly ${answer}`, () => {
    assert.deepStrictEqual(firstMoves(...board.split('x').map(Number)), answer.split(' ').sort());
  });
}

test('8x12: after C2 and B3, the only winning move is J1', () => {
  const board = fullBoard(8, 12), table = solve(board);
  assert.deepStrictEqual(names(winningMoves(play(board, 'C2', 'B3'), table)), ['J1']);
});

test('8x12: after C2, B3, J1 and I1, B2 wins', () => {
  const board = fullBoard(8, 12), table = solve(board);
  assert.ok(names(winningMoves(play(board, 'C2', 'B3', 'J1', 'I1'), table)).includes('B2'));
});

test('3x3: the losing positions are exactly (1), (2,1), (3,2), (2,2,1), (3,1,1)', () => {
  const table = solve(fullBoard(3, 3));
  const losing = [...allPositions(3, 3)].filter(rows => table.isLosing(rows)).map(String).sort();
  assert.deepStrictEqual(losing, ['1', '2,1', '3,2', '2,2,1', '3,1,1'].sort());
});

/* ---------------- The solver ---------------- */
test('the solver agrees with a separate, simple solver on every position up to 7x7', () => {
  const table = solve(fullBoard(7, 7));
  for (const rows of allPositions(7, 7)) assert.strictEqual(table.isLosing(rows), slowIsLosing(rows), String(rows));
});

test('swapping rows and columns mirrors every answer', () => {
  const mirrored = moves => names(moves.map(([r, c]) => [c, r]));
  for (let r = 1; r <= 9; r++) for (let c = 1; c <= 9; c++) {   // first moves on every board up to 9x9
    const tall = winningMoves(fullBoard(c, r), solve(fullBoard(c, r)));
    assert.deepStrictEqual(firstMoves(r, c), mirrored(tall), `${r}x${c}`);
  }
  const wide = solve(fullBoard(5, 8)), tall = solve(fullBoard(8, 5));   // every position inside one oblong board
  for (const rows of allPositions(5, 8)) {
    assert.deepStrictEqual(names(winningMoves(rows, wide)), mirrored(winningMoves(flip(rows), tall)), String(rows));
  }
});

test('positions are counted correctly', () => {
  assert.strictEqual(countPositions(fullBoard(8, 12)), 125970);
  assert.strictEqual(countPositions(fullBoard(12, 12)), 2704156);
  assert.strictEqual(countPositions(fullBoard(15, 15)), 155117520);
  assert.strictEqual(countPositions([5, 3, 3, 1]), [...allPositions(4, 5)].filter(p => p.every((x, i) => x <= [5, 3, 3, 1][i])).length + 1);
  assert.strictEqual(countPositions([]), 1);
});

test('solving from the middle of a game gives the same answers as solving from the start', () => {
  const whole = solve(fullBoard(6, 6));
  for (const start of [[6, 5, 5, 2, 1], [6, 2, 2, 2, 2, 2], [4, 4, 4], [6, 1, 1, 1, 1, 1], [1]]) {
    const part = solve(start);
    for (const rows of allPositions(6, 6)) if (part.covers(rows)) assert.strictEqual(part.isLosing(rows), whole.isLosing(rows), `${start}: ${rows}`);
  }
});

test('squares are named like a spreadsheet', () => {
  assert.strictEqual(squareName(0, 0), 'A1');
  assert.strictEqual(squareName(11, 25), 'Z12');
  assert.deepStrictEqual([26, 51, 52, 701, 702].map(columnName), ['AA', 'AZ', 'BA', 'ZZ', 'AAA']);
});

/* ---------------- The explanations ---------------- */
function checkRule(rows, table) {
  const rule = namedRule(rows);
  if (!rule) return null;
  assert.strictEqual(rule.winning, !table.isLosing(rows), `${rule.name}: ${rows}`);
  if (rule.winning) {
    const [r, c] = rule.move;
    assert.ok(r < rows.length && c < rows[r], `${rule.name} suggests a missing square on ${rows}`);
    assert.ok(table.isLosing(bite(rows, r, c)), `${rule.name}'s move doesn't win on ${rows}`);
  }
  return rule.name;
}

test('every named rule agrees with the solver on every position up to 8x8', () => {
  const table = solve(fullBoard(8, 8)), seen = new Set();
  for (const rows of allPositions(8, 8)) seen.add(checkRule(rows, table));
  for (const name of ['Only the Poison', 'One Row', 'One Column', 'Two Arms', 'Two Equal Arms', 'Square Board',
    'Equal Top Row and Left Column', 'Two Rows', 'Two Columns', 'Two Arms plus B2 (Checked Pattern)', null]) assert.ok(seen.has(name), `never tested: ${name}`);
});

test('the two-row and two-column rules hold up to length 40', () => {
  const wide = solve(fullBoard(2, 40)), tall = solve(fullBoard(40, 2));
  for (const rows of allPositions(2, 40)) { checkRule(rows, wide); checkRule(flip(rows), tall); }
});

test('the checked pattern (top row, left column and B2) holds up to 16x16', () => {
  for (let T = 2; T <= 16; T++) for (let L = 2; L <= 16; L++) {
    const rows = [T, 2, ...new Array(L - 2).fill(1)], table = solve(rows);
    const small = Math.min(T, L), big = Math.max(T, L);
    assert.strictEqual(table.isLosing(rows), small % 2 === 0 && big === small + 1, `T=${T}, L=${L}`);
    checkRule(rows, table);
  }
});

test('the evidence table answers every reply with a move that really wins', () => {
  const table = solve(fullBoard(5, 6));
  for (const rows of allPositions(5, 6)) {
    if (!table.isLosing(rows)) continue;
    const lines = [...evidence(rows, table)];
    assert.strictEqual(lines.length, rows.reduce((a, b) => a + b));   // one line per remaining square
    for (const { move, answer } of lines) {
      const left = bite(rows, ...move);
      if (left.length) assert.ok(table.isLosing(bite(left, ...answer))); else assert.strictEqual(answer, null);
    }
  }
});

test('in a losing position the suggested bite takes one square, and never the poison', () => {
  const table = solve(fullBoard(6, 6));
  for (const rows of allPositions(6, 6)) {
    if (!table.isLosing(rows)) continue;
    const delay = bestDelay(rows, table);
    if (String(rows) === '1') { assert.strictEqual(delay, null); continue; }
    const left = bite(rows, ...delay.move), count = list => list.reduce((a, b) => a + b, 0);
    assert.strictEqual(count(left), count(rows) - 1);
    assert.strictEqual(delay.winningReplies, winningMoves(left, table).length);
  }
});

test('boards too big to search: proved rules still work, and nothing is guessed', () => {
  assert.deepStrictEqual(analyze(fullBoard(50, 50)).move, [1, 1]);          // the square rule needs no search
  assert.strictEqual(analyze(fullBoard(50, 60)), null);                    // no rule, no table: no answer
  assert.strictEqual(isWinning([30, 2, 1, 1]), null);                      // the unproved pattern is never used on its own
  assert.strictEqual(countPositions(fullBoard(1000, 1000)), Infinity);
});

/* ---------------- Playing whole games ---------------- */
test('from a winning position, the app beats every possible opponent on all boards up to 5x5', () => {
  let linesPlayed = 0;
  for (let r = 1; r <= 5; r++) for (let c = 1; c <= 5; c++) {
    const table = solve(fullBoard(r, c));
    /** The app moves from `rows`, then we try EVERY reply. No shortcuts: every line is played to the end. */
    const appMoves = rows => {
      const { winning, move } = analyze(rows, table);
      assert.ok(winning, `lost its win at ${rows}`);
      const left = bite(rows, ...move);
      assert.ok(left.length, `took the poison at ${rows}`);
      for (let i = 0; i < left.length; i++) for (let j = 0; j < left[i]; j++) {
        const next = bite(left, i, j);
        if (next.length) appMoves(next); else linesPlayed++;   // the opponent took the poison: we won
      }
    };
    const board = fullBoard(r, c);
    if (!table.isLosing(board)) appMoves(board);                                      // the app goes first
    for (let i = 0; i < r; i++) for (let j = 0; j < c; j++) {                         // the opponent goes first
      const left = bite(board, i, j);
      if (left.length && !table.isLosing(left)) appMoves(left);
    }
  }
  assert.ok(linesPlayed > 1000);
  console.log(`    (${linesPlayed.toLocaleString('en-US')} complete games played, all won)`);
});
