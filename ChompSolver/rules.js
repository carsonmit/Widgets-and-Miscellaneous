/*
================================================================================
 CHOMP RULES  -  the "teacher": turns the solver's answers into reasons
================================================================================
solver.js knows WHO is winning. This file knows WHY, when there is a short
reason. Each named rule recognizes one kind of position. If none fits, we say
honestly that the answer came from a full search.

Every rule here is a real strategy, and test_solver.js compares all of them
with the solver. One of them (Two Arms plus B2) is only a checked pattern, so
it is labeled that way and is used only where the solver has confirmed it.
================================================================================
*/
'use strict';

// In Node.js (the tests), fetch the helpers from solver.js. In the browser the page has already loaded them.
const chomp = typeof module !== 'undefined' ? require('./solver.js')
  : { bite, biteSize, flip, squareName, winningMoves };

function squares(n) { return n === 1 ? '1 square' : `${n} squares`; }

/**
 * The named rule for this position, or null if none applies:
 *   name     what the rule is called
 *   winning  true if the player to move wins
 *   move     the winning move, as [row, column] (only when winning)
 *   text     the reason. Winning reasons speak to the player about to move ("you").
 *   pattern  true if the rule was checked by computer but is not treated as proved
 */
function namedRule(rows) {
  if (!rows.length) return null;
  const top = rows[0], left = rows.length;       // lengths of the top row and left column, both counting A1
  const second = left > 1 ? rows[1] : 0;         // length of row 2
  const third = left > 2 ? rows[2] : 0;          // length of row 3

  if (top === 1 && left === 1) {
    return { name: 'Only the Poison', winning: false, text: 'Only the poison is left, so the player to move has to take it.' };
  }
  if (left === 1 || top === 1) {
    return { name: left === 1 ? 'One Row' : 'One Column', winning: true, move: left === 1 ? [0, 1] : [1, 0],
      text: `Only one ${left === 1 ? 'row' : 'column'} is left, so take everything except the poison. Your opponent has to eat it.` };
  }

  // Only the top row and left column: two "arms" meeting at the poison.
  if (second === 1) {
    if (top === left) {
      return { name: 'Two Equal Arms', winning: false,
        text: `Only the top row and left column remain, and the two arms are equal (${squares(top - 1)} each, not counting the poison). Whatever is bitten off one arm can be copied on the other, so the player to move ends up with the poison.` };
    }
    const shorter = Math.min(top, left);
    return { name: 'Two Arms', winning: true, move: top > left ? [0, shorter] : [shorter, 0],
      text: `Only the top row and left column remain. Trim the longer arm so both have ${squares(shorter - 1)} (not counting the poison), then copy every bite on the other arm.` };
  }

  // Top row and left column equally long, with B2 still there: B2 leaves two equal arms. A square board is the best-known case.
  if (top === left) {
    const isSquare = rows[left - 1] === top;
    return { name: isSquare ? 'Square Board' : 'Equal Top Row and Left Column', winning: true, move: [1, 1],
      text: `${isSquare ? 'The board is square' : `The top row and left column are equally long (${top} each)`}, so B2 leaves just two equal arms. From then on, copy every bite on the other arm.` };
  }

  if (left === 2) return twoRowRule(top, second, false);
  if (top === 2) { const [first, next] = chomp.flip(rows); return twoRowRule(first, next, true); }

  // Two arms plus B2.
  if (second === 2 && third === 1) {
    const small = Math.min(top, left), big = Math.max(top, left);
    const pairs = 'The losing pairs of top-row and left-column lengths are {2, 3}, {4, 5}, {6, 7} and so on';
    const checked = 'This pattern was checked by computer up to 16 by 16, not proved';
    if (small % 2 === 0 && big === small + 1) {
      return { name: 'Two Arms plus B2 (Checked Pattern)', winning: false, pattern: true,
        text: `Only the top row, the left column and B2 remain. ${pairs}, and here they are ${top} and ${left}. ${checked}, but the full search confirms it here.` };
    }
    const target = small % 2 === 0 ? small + 1 : small - 1;   // the length that pairs up with the shorter arm
    return { name: 'Two Arms plus B2 (Checked Pattern)', winning: true, pattern: true, move: top > left ? [0, target] : [target, 0],
      text: `Only the top row, the left column and B2 remain. ${pairs}, so trim the longer one to ${target} to leave {${Math.min(small, target)}, ${Math.max(small, target)}}. ${checked}, but the full search confirms it here.` };
  }
  return null;
}

/** Two rows of lengths `first` and `next`; `sideways` means they are really two columns. */
function twoRowRule(first, next, sideways) {
  const name = sideways ? 'Two Columns' : 'Two Rows';
  const long = sideways ? 'left column' : 'top row', short = sideways ? 'right column' : 'bottom row';
  if (first === next + 1) {
    return { name, winning: false,
      text: `The ${long} is exactly one square longer than the ${short}. Every bite spoils that, and the other player can always restore it, all the way down to the poison.` };
  }
  // Equal rows: take the last square of the second one. Otherwise: trim the first one.
  const move = first === next ? [1, next - 1] : [0, next + 1];
  return { name, winning: true, move: sideways ? [move[1], move[0]] : move,
    text: `This leaves the ${long} exactly one square longer than the ${short}. Whatever your opponent takes, you can restore that, all the way down to the poison.` };
}

/** Is the player to move winning? true, false, or null when we can't be sure. `table` may be missing. */
function isWinning(rows, table) {
  if (table) return !table.isLosing(rows);
  const rule = namedRule(rows);
  return rule && !rule.pattern ? rule.winning : null;
}

/**
 * Everything we can say for certain about a position, or null if that is nothing.
 *   winning  true or false
 *   moves    every winning move (without a table: just the rule's own)
 *   move     the one to recommend: the named rule's, otherwise the one that removes the most squares
 *   rule     the named rule, or null
 *   exact    true if the full search covers this position
 */
function analyze(rows, table) {
  const winning = isWinning(rows, table);
  if (winning === null) return null;
  const rule = namedRule(rows);
  if (!winning) return { winning, moves: [], move: null, rule, exact: !!table };
  if (!table) return { winning, moves: [rule.move], move: rule.move, rule, exact: false };
  const moves = chomp.winningMoves(rows, table);
  const size = ([r, c]) => chomp.biteSize(rows, r, c);
  const move = rule ? rule.move : moves.reduce((best, m) => size(m) > size(best) ? m : best, moves[0]);
  return { winning, moves, move, rule, exact: true };
}

/**
 * What to play from a losing position. Nothing wins, so nibble a single square
 * (a corner), choosing the one that leaves the opponent the fewest winning
 * replies. Ties go to a position with no simple rule to follow.
 * Returns null when only the poison is left.
 */
function bestDelay(rows, table) {
  let best = null;
  rows.forEach((length, r) => {
    const isCorner = length > (rows[r + 1] || 0);
    if (!isCorner || (r === 0 && length === 1)) return;
    const move = [r, length - 1], left = chomp.bite(rows, r, length - 1);
    const traps = table ? chomp.winningMoves(left, table).length : null;
    const score = (traps || 0) * 2 + (namedRule(left) ? 1 : 0);
    if (!best || score < best.score) best = { move, score, winningReplies: traps, replies: left.reduce((a, b) => a + b, 0) };
  });
  return best;
}

/** For a LOSING position: every move there, and the other player's winning answer. Pauses between rows of the table. */
function* evidence(rows, table) {
  for (let r = 0; r < rows.length; r++) {
    for (let c = 0; c < rows[r]; c++) {
      const left = chomp.bite(rows, r, c);
      if (!left.length) { yield { move: [r, c], answer: null, rule: null }; continue; }   // took the poison
      // A named rule gives the answer at once; otherwise look through the winning moves.
      const rule = namedRule(left);
      yield { move: [r, c], answer: rule ? rule.move : analyze(left, table).move, rule };
    }
  }
}

if (typeof module !== 'undefined') module.exports = { namedRule, isWinning, analyze, bestDelay, evidence };
