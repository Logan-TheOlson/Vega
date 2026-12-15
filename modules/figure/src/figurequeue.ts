/**
 * Drawing a board is one block of work (15 to 50 ms, and the library's first load more) that cannot be split, and a note
 * that is being scrolled stalls for as long as it lasts. So boards are drawn one at a time, and only while the note is not
 * being scrolled: a figure that comes into view while scrolling pops in when the scrolling pauses.
 */
const QUIET = 140; // ms without scrolling before drawing may begin
const queue: (() => void)[] = [];
let lastScroll = -Infinity, timer: ReturnType<typeof setTimeout> | undefined;

/** The note is being scrolled (or pinched, or touched): drawing waits. */
export const scrolling = () => { lastScroll = performance.now(); };
if (typeof document !== 'undefined') {
  for (const e of ['scroll', 'wheel', 'touchmove']) document.addEventListener(e, scrolling, { capture: true, passive: true });
}

function pump() {
  if (timer !== undefined || !queue.length) return;
  timer = setTimeout(() => {
    timer = undefined;
    if (performance.now() - lastScroll < QUIET) return pump(); // (scrolled again meanwhile)
    queue.shift()!();
    pump(); // (the next one gets its own turn, so a scroll that begins now is not made to wait for all of them)
  }, Math.max(0, lastScroll + QUIET - performance.now()));
}

/** Runs `job` once the note has been still for a moment, after the jobs asked for before it, one at a time. */
export function drawWhenQuiet(job: () => void) {
  queue.push(job);
  pump();
}
