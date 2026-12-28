# Chomp Solver

A web app that plays Chomp beside you: it **shows the winning move, answers whatever your opponent does, and explains
why**. Every answer is exact. When the app doesn't know, it says so instead of guessing.

![The Chomp Solver in the middle of an 8 by 12 game](screenshot.png)

It is a sibling of the [Star Battle Solver](../StarBattleSolver/) and shares its look, its Night/Day switch and its
tools: plain HTML, CSS and JavaScript, with nothing to install.

---

## Contents

1. [What is Chomp?](#what-is-chomp)
2. [Running the app](#running-the-app)
3. [Using the app](#using-the-app)
4. [The named rules](#the-named-rules)
5. [How the solver works](#how-the-solver-works)
6. [Files in this folder](#files-in-this-folder)
7. [Running the tests](#running-the-tests)
8. [Troubleshooting](#troubleshooting)
9. [Known limits](#known-limits)

---

## What is Chomp?

The board is a grid. Columns are letters from the left (A, B, C…, then AA, AB… after Z) and rows are numbers from the
top (1, 2, 3…). **A1**, the top-left square, is poison.

- A move picks a remaining square. It removes that square and every remaining square that is both **at or below** it
  and **at or to the right** of it.
- Players take turns. Whoever takes A1 **loses**.

A position is **winning** if the player about to move can force a win, and **losing** if not. The goal is always to
hand your opponent a losing position.

## Running the app

Double-click `index.html`. It opens in your browser and works.

For offline use and the home-screen icon, the page has to come from a web address. To serve it from your own computer
(this uses Python's small built-in web server):

```bash
cd ChompSolver
python3 -m http.server 8000
```

Then open `http://localhost:8000`. Press `Ctrl+C` in the terminal to stop the server.

## Using the app

1. **Set up a game.** Enter the rows (down) and columns (across), choose who moves first, and press **New Game**.
   Order matters: 8 rows by 12 columns starts with C2, but 12 rows by 8 columns starts with B3.
2. **On your turn**, the recommended move has a solid plum box, and other winning moves have a light dashed one. Click
   any square to play it; you don't have to follow the advice.
3. **On your opponent's turn**, click the square they took. Your next move appears right away.
4. Repeat until someone takes the poison.

| What you see or want | What it means or how to do it |
|---|---|
| Preview a move | Point at a square (on a touch screen, hold your finger down). Everything it would remove turns red. |
| Gold box | You're in a losing position. This one-square bite leaves your opponent the fewest winning replies, so it's the likeliest to draw a mistake. |
| "Move 3 (L1) threw away the win" | That move turned a win into a loss. The message also names the right move. |
| **Undo** / **Redo** | Step back and forward (or press `←` / `→`). |
| The **Moves** list | Click a line to go back to that point. Playing a different move there replaces what came after. |
| **Show the Evidence** | Lists every possible reply and the winning answer to each, so you can check the claim yourself. |

With the board selected (press `Tab`), the arrow keys move around it and `Enter` plays a square. The app remembers your
game when you close the page.

## The named rules

If one of these fits, the app gives it as the reason. Otherwise it says the move came from a full search.

| Rule | What it says |
|---|---|
| **One Row / One Column** | Take everything except the poison. |
| **Two Arms** | Only the top row and left column remain. Leave the two arms equal, then copy every bite on the other arm. |
| **Square Board** | Take B2, which leaves two equal arms. |
| **Equal Top Row and Left Column** | The same idea on any shape: if the two are equally long and B2 is still there, B2 leaves two equal arms. |
| **Two Rows / Two Columns** | Leave the top row exactly one square longer than the bottom row (for columns, the left one longer than the right). |
| **Two Arms plus B2** *(checked pattern)* | Only the top row, left column and B2 remain, with lengths $T$ and $L$ (both counting A1). The position is losing exactly when $\{T, L\}$ is $\{2,3\}$, $\{4,5\}$, $\{6,7\}$ and so on. Checked by computer up to 16 by 16, not proved, so the app uses it only where the full search confirms it. |

## How the solver works

### Storing a position

A position is a list of row lengths from top to bottom. A full 3 by 4 board is `[4, 4, 4]`, and after C2 it's
`[4, 2, 2]`. The lengths never increase as you go down. An $R$ by $C$ board has $\binom{R+C}{R}$ positions, counting
the empty one: 125,970 for 8 by 12.

### Numbering positions

Every position gets its own number: 0, 1, 2 and so on, in dictionary order. A position's number is how many positions
come before it, and that can be found by adding one small table entry per row. So the solver needs just **one bit** (a
single 0 or 1, for losing or winning) per position, and no list of the positions themselves.

### Solving from small to large

A bite only shortens rows, so it always leads to a **smaller** number. The solver goes through the numbers in order:

1. Take the next position. Has it been marked as winning? Then move on.
2. If not, it's **losing**: everything it could move to has already been handled, and none of that was losing.
3. Mark every bigger position that could move to this one as **winning**.

Losing positions are rare (about 1 in 50 on an 8 by 12 board), so this is much less work than trying every move from
every position. Only positions that can still come up from the current board are counted.

### Staying responsive

The solving happens in a **Web Worker**, a helper that runs in the background, so the page never freezes. It sends back
its progress and then the finished table. That table covers every later position too, so most moves need no new work.

### Choosing a move

If several moves win, the app recommends the named rule's. If no rule fits, it picks the one that removes the most
squares, which makes for a shorter game.

## Files in this folder

```
ChompSolver/
├── index.html            ← the web app: the page, its look, the board and the panels
├── solver.js             ← the exact solver
├── rules.js              ← the named rules, explanations, evidence and losing-position advice
├── worker.js             ← runs the solver in the background
├── test_solver.js        ← automatic tests
├── manifest.webmanifest  ← name and icon for "Add to Home Screen"
├── sw.js                 ← lets the app open offline once visited
├── icon.svg              ← browser-tab icon
├── icon-180.png, icon-512.png, icon-maskable-512.png   ← home-screen icons
├── screenshot.png
└── README.md
```

## Running the tests

The tests need [Node.js](https://nodejs.org) 18 or newer (a free program that runs JavaScript outside a browser).
The app itself doesn't.

```bash
cd ChompSolver
node --test test_solver.js
```

They take about a second and check that:

- the winning first moves are right on 11 boards, from 3x3 to 8x12 and 12x8, along with two later positions on 8x12;
- the losing positions within 3x3 are exactly the five known ones;
- the solver agrees with a second, much simpler solver on every position up to 7x7;
- swapping rows and columns mirrors every answer;
- every named rule agrees with the solver on every position up to 8x8, two rows or columns up to length 40, and the
  checked pattern up to 16 by 16;
- every answer in the evidence table really wins;
- boards that are too big get a proved rule or no answer, never a guess; and
- the app's recommended moves beat every possible line of play by the opponent on all boards up to 5x5.

## Troubleshooting

| Problem | Fix |
|---|---|
| "Too Big" | The board has too many positions to search. Keep playing: exact answers start once few enough can still come up. |
| Solving takes a while | Boards near 16x16 take around 20 seconds or more. You can play without waiting. |
| The answer isn't what you expected | Check that rows and columns aren't swapped. |
| You chose who moves first and nothing happened | Once a game has started, press **New Game** to apply the change. |

## Known limits

**Full search goes up to 610 million positions**, just enough for 16x16. Longer, thinner boards of similar size, such
as 13x20, fit as well. The limit comes from these measurements, made in Chromium on a 4-core cloud computer:

| Board | Positions | Time | Memory for results |
|---|---|---|---|
| 14x14 | 40,116,600 | 1.4 s | 5 MB |
| 15x15 | 155,117,520 | 5.5 s | 19 MB |
| 16x16 | 601,080,390 | 22 s | 75 MB |
| 17x17 | 2,333,606,220 | 104 s | 292 MB |

- Speeds on phones, Safari and Firefox haven't been measured. If a device runs out of memory, the app lowers the limit
  for that visit.
- Past the limit, only the proved named rules are used, so other winning moves may exist that aren't shown.
- **The page draws at most 1,000 rows or columns.** Big boards scroll.
- When `index.html` is opened by double-clicking, some browsers don't allow Web Workers. The app then solves in short
  bursts on the page itself, with pauses of up to about a quarter of a second in a 14x14 test.
- "Fewest winning replies" is a sensible way to choose a move in a losing position, not a prediction of what a
  particular opponent will do.
