import { tick } from 'svelte';
import { store, type Step, type Task } from './store.svelte';

const STRIKE_MS = 420; // time for the strike-through to draw (and a short pause)
const LEAVE_MS = 460; // slide-out and collapse

const reduceMotion = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * Ticking a task off: the title is struck through, then the row slides away. The task is only really
 * completed when the animation ends, so ticking again mid-way cancels it. Each list that shows tasks
 * makes its own, with a `scope` selector, so the same task appearing in two lists is only animated in the one used.
 */
export class Completion {
  phase = $state<Record<string, 'strike' | 'leave' | 'arrive'>>({});
  #timers = new Map<string, ReturnType<typeof setTimeout>[]>();
  #scope: string;
  #isOpen: (id: string) => boolean;
  #focusRow: (id: string | null) => void;

  /**
   * @param scope CSS selector of the element holding the list
   * @param isOpen a task being edited is completed at once
   * @param focusRow called to put keyboard focus on a row once the ticked one is gone
   */
  constructor(scope: string, isOpen: (id: string) => boolean, focusRow: (id: string | null) => void) {
    this.#scope = scope;
    this.#isOpen = isOpen;
    this.#focusRow = focusRow;
  }

  animating = (id: string) => this.phase[id] === 'strike' || this.phase[id] === 'leave';
  leaving = (id: string) => this.phase[id] === 'leave';
  arriving = (id: string) => this.phase[id] === 'arrive';

  #rowEl = (id: string) => document.querySelector<HTMLElement>(`${this.#scope} li.task[data-id="${CSS.escape(id)}"]`);

  cancel(id: string) {
    this.#timers.get(id)?.forEach(clearTimeout);
    this.#timers.delete(id);
    delete this.phase[id];
    const el = this.#rowEl(id);
    if (el) el.style.height = '';
  }

  /** `neighbor`: the row to focus afterwards when this one leaves the list. */
  check(t: Task, neighbor: string | null = null) { this.#run(t, () => store.toggleTask(t), neighbor); }
  /** A project's step ticked off (its row has the step's id as its `data-id`). */
  checkStep(task: Task, step: Step) { this.#run(step, () => store.toggleStep(task, step), null); }

  #run(t: { id: string; done: boolean }, commit: () => void, neighbor: string | null) {
    if (this.animating(t.id)) return this.cancel(t.id); // ticked again mid-animation: change of mind
    // Unticking, or a row being edited: the strike-through simply animates by itself.
    if (t.done || this.#isOpen(t.id) || reduceMotion()) return commit();

    const hadFocus = !!this.#rowEl(t.id)?.contains(document.activeElement);
    this.phase[t.id] = 'strike';
    const first = setTimeout(() => {
      const row = this.#rowEl(t.id);
      if (row) { row.style.height = `${row.offsetHeight}px`; void row.offsetHeight; } // fix the height so it can animate to 0
      this.phase[t.id] = 'leave';
      const second = setTimeout(async () => {
        commit();
        this.#timers.delete(t.id);
        delete this.phase[t.id];
        await tick();
        const back = this.#rowEl(t.id); // still listed (e.g. the "All" view): bring it back in at its new place
        if (back) {
          back.style.height = '';
          this.phase[t.id] = 'arrive';
          this.#timers.set(t.id, [setTimeout(() => { delete this.phase[t.id]; this.#timers.delete(t.id); }, 450)]);
        }
        if (hadFocus) this.#focusRow(back ? t.id : neighbor);
      }, LEAVE_MS);
      this.#timers.set(t.id, [second]);
    }, STRIKE_MS);
    this.#timers.set(t.id, [first]);
  }
}
