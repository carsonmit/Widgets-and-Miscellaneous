/*
 The app's helper that works in the background (a "Web Worker"), so the page
 never freezes while a board is being solved. The page sends it a position; it
 sends back its progress and then the finished table. If the page no longer
 needs the answer, it simply stops this worker.
*/
'use strict';
importScripts('solver.js');

self.onmessage = ({ data: start }) => {
  try {
    const steps = solveSteps(start);
    let step = steps.next();
    while (!step.done) {
      self.postMessage({ type: 'progress', fraction: step.value });
      step = steps.next();
    }
    const bits = step.value.bits;
    self.postMessage({ type: 'solved', bits }, [bits.buffer]);   // the second part hands the memory over instead of copying it
  } catch (err) {
    self.postMessage({ type: 'error', message: err.message });   // most likely: not enough memory
  }
};
