/*
================================================================================
 CHOMP SOLVER  -  the "brain": works out exactly who is winning
================================================================================
THE RULES OF CHOMP
    The board is a grid of squares. Columns are letters (A, B, C...), rows are
    numbers from the top (1, 2, 3...). A1, the top-left square, is poison.
    A move picks a square and removes it, plus everything at or below it AND
    at or to the right of it. Whoever takes A1 loses.

HOW A POSITION IS STORED
    As a list of row lengths from top to bottom. A full 3 x 4 board (3 rows,
    4 columns) is [4, 4, 4]. After a bite at C2 it is [4, 2, 2]. The lengths can
    never increase as you go down, because every bite also removes what is
    below it. Rows that are completely gone are left off the end of the list.

    In the code, rows and columns are counted from 0 (as JavaScript does), so
    C2 is row 1, column 2.

WINNING AND LOSING
    WINNING = the player about to move can force a win.
    LOSING  = they can't, if the other player plays well.
    So a position is WINNING exactly when at least one move leads to a LOSING
    one, and LOSING when no move does.

HOW TO USE IT
    const table = solve(fullBoard(8, 12));
    table.isLosing([12, 2, 2]);              // true or false
    winningMoves(fullBoard(8, 12), table);   // [[1, 2]], which is C2
================================================================================
*/
'use strict';

/* ---------------- Boards, bites and names ---------------- */

/** A full board: `rowCount` rows, each `columnCount` squares long. */
function fullBoard(rowCount, columnCount) {
  return new Array(rowCount).fill(columnCount);
}

/** The position left after a bite at row r, column c. The original list is not changed. */
function bite(rows, r, c) {
  const left = [];
  for (let i = 0; i < rows.length; i++) {
    const length = i < r ? rows[i] : Math.min(rows[i], c);   // rows from r down keep only what is left of c
    if (length === 0) break;                                 // this row, and so every row below it, is gone
    left.push(length);
  }
  return left;
}

/** How many squares that bite removes. */
function biteSize(rows, r, c) {
  let count = 0;
  for (let i = r; i < rows.length && rows[i] > c; i++) count += rows[i] - c;
  return count;
}

/** The position with rows and columns swapped (a mirror image along the diagonal through A1). */
function flip(rows) {
  const columns = [];
  let height = rows.length;
  for (let c = 0; c < (rows[0] || 0); c++) {
    while (rows[height - 1] <= c) height--;
    columns.push(height);
  }
  return columns;
}

/** 0 -> A, 25 -> Z, 26 -> AA, like the columns of a spreadsheet. */
function columnName(c) {
  let name = '';
  for (let n = c + 1; n > 0; n = Math.floor((n - 1) / 26)) name = String.fromCharCode(65 + (n - 1) % 26) + name;
  return name;
}

/** Row 1, column 2 -> "C2". */
function squareName(r, c) { return columnName(c) + (r + 1); }

/* ---------------- Giving every position its own number ---------------- */
/*
 To store results compactly, every position that can still come up gets a
 number: 0, 1, 2, and so on, with no gaps. The numbering is dictionary order: compare the top rows
 first, then the second rows, and so on. A position's number is therefore how
 many positions come before it.

 That count splits neatly into one part per row. weights[i][v] is how many ways
 there are to fill in rows i, i+1, i+2... if row i is SHORTER than v. Adding up
 weights[i][length of row i] over all the rows gives the position's number.

 A bite only ever shortens rows, so it always leads to a smaller number. That
 is what lets the solver go from small to large.
*/

/** Counts the positions reachable from `start` (including the empty board), and the weights if wanted. */
function numberPositions(start, keepWeights) {
  if (!start.length) return { total: 1, weights: [] };
  const size = start[0] + 2, weights = [];
  let below = new Float64Array(size).fill(1);   // below[v]: ways to fill in the rows further down, under a row of length v
  for (let i = start.length - 1; i >= 0; i--) {
    const shorter = new Float64Array(size);
    for (let v = 1; v < size; v++) shorter[v] = shorter[v - 1] + (v - 1 <= start[i] ? below[v - 1] : 0);
    if (keepWeights) weights[i] = shorter;
    const next = new Float64Array(size);
    for (let v = 0; v < size; v++) next[v] = shorter[Math.min(v, start[i]) + 1];
    below = next;
  }
  return { total: below[start[0]], weights };
}

/** How many positions can still come up, counting this one and the empty board. (Infinity if astronomically many.) */
function countPositions(start) { return numberPositions(start, false).total; }

/* ---------------- The table of results ---------------- */

/** Who is winning, for every position that can be reached from `start`. */
class SolvedTable {
  constructor(start, bits) {
    const { total, weights } = numberPositions(start, true);
    this.start = start;
    this.total = total;
    this.weights = weights;
    // One bit (a single 0 or 1) per position: 1 = winning, 0 = losing. A byte holds 8 bits.
    this.bits = bits || new Uint8Array(Math.ceil(total / 8));
  }
  /** Is this position inside the part of the game that was solved? */
  covers(rows) {
    return rows.length <= this.start.length && rows.every((length, i) => length <= this.start[i]);
  }
  isLosing(rows) {
    let number = 0;
    for (let i = 0; i < rows.length; i++) number += this.weights[i][rows[i]];
    // number >>> 3 is number / 8 rounded down (which byte); number & 7 is the remainder (which bit in it).
    return (this.bits[number >>> 3] & (1 << (number & 7))) === 0;
  }
}

/* ---------------- Solving ---------------- */

const POSITIONS_PER_REPORT = 1 << 20;   // about a million positions between progress reports

/**
 * Solves every position reachable from `start`, from small to large.
 *
 * The slow way would be to try every move from every position. This does the
 * same job backwards. Losing positions are rare (about 1 in 50 on an 8 x 12
 * board), so each time we meet one, we mark every bigger position that could
 * move to it as winning. When we reach a position that nobody has marked,
 * all its moves have already been checked, none leads to a losing position,
 * and so it is losing.
 *
 * `function*` makes this a "generator": a function that can pause. It hands
 * back its progress (0 to 1) now and then, and its final value is the table.
 */
function* solveSteps(start) {
  const table = new SolvedTable(start);
  const { bits, weights, total } = table;
  const rowCount = start.length;
  const rows = new Int32Array(rowCount);   // the position we are looking at, starting with the empty board
  let used = 0;                            // how many of its rows are not empty

  // On the empty board the opponent has just taken the poison, so the player to move has won.
  bits[0] |= 1;

  /**
   * Marks the positions that can move to the losing position `rows` with a
   * bite in row r. That bite cut row r down to its present length, `cut`, and
   * may have done the same to the rows just under it, down to row `last`. So we
   * try every length those rows could have had before. `number` is the number of
   * the position built so far, and `longest` is the length of the row above.
   */
  function markWinning(i, last, longest, cut, number, isFirst) {
    if (i > last || longest === cut) { bits[number >>> 3] |= 1 << (number & 7); return; }
    const w = weights[i], most = Math.min(longest, start[i]);
    for (let length = isFirst ? cut + 1 : cut; length <= most; length++) {
      markWinning(i + 1, last, length, cut, number - w[cut] + w[length], false);
    }
  }

  for (let number = 0; number < total; number++) {
    if ((bits[number >>> 3] & (1 << (number & 7))) === 0) {
      // Nobody marked it, so it is losing. Mark everything that can move here.
      for (let r = 0; r <= used && r < rowCount; r++) {
        const cut = rows[r], above = r ? rows[r - 1] : start[0];
        if (above === cut) continue;       // row r can't have been any longer than the row above it
        let last = r;
        while (last + 1 < rowCount && rows[last + 1] === cut) last++;
        markWinning(r, last, above, cut, number, true);
      }
    }
    // Step to the next position in the numbering, like an odometer: lengthen the lowest row that has
    // room, and set the rows under it back to zero.
    let i = Math.min(used, rowCount - 1);
    while (i >= 0 && rows[i] === Math.min(start[i], i ? rows[i - 1] : start[0])) rows[i--] = 0;
    if (i >= 0) { rows[i]++; used = i + 1; }

    if (number % POSITIONS_PER_REPORT === POSITIONS_PER_REPORT - 1) yield number / total;
  }
  return table;
}

/** Solves in one go, without progress reports. */
function solve(start) {
  const steps = solveSteps(start);
  for (;;) {
    const { done, value } = steps.next();
    if (done) return value;
  }
}

/** Every winning move as [row, column] pairs: the moves that hand over a losing position. */
function winningMoves(rows, table) {
  const moves = [];
  for (let r = 0; r < rows.length; r++) {
    for (let c = 0; c < rows[r]; c++) if (table.isLosing(bite(rows, r, c))) moves.push([r, c]);
  }
  return moves;
}

// Node.js (used by the tests) shares code through `module`; browsers don't have it and skip this.
if (typeof module !== 'undefined') {
  module.exports = { fullBoard, bite, biteSize, flip, columnName, squareName, countPositions, SolvedTable, solveSteps, solve, winningMoves };
}
