<script lang="ts">
  /** Settings block: bring dates and tasks in from an .ics file, or write them out to one. */
  import { invoke } from '@tauri-apps/api/core';
  import { open, save } from '@tauri-apps/plugin-dialog';
  import { store } from './store.svelte';
  import Select from './Select.svelte';
  import { parseIcs, planImport, toIcs } from './ics';
  import { ymd } from './model';

  let into = $state<string | null>(null); // null: a new subject named after the file
  let from = $state<string | null>(null); // null: every subject
  const subjects = $derived(store.subjects.map((s) => ({ value: s.id, label: s.name, color: s.color })));

  async function importFile() {
    try {
      const path = await open({ title: 'Choose a calendar file', multiple: false, filters: [{ name: 'Calendar', extensions: ['ics'] }] });
      if (!path) return;
      const parsed = parseIcs(await invoke<string>('read_backup', { path }));
      const plan = planImport(parsed, store.importedUids);
      if (!plan.events.length && !plan.tasks.length) {
        store.showToast(plan.skipped ? `Nothing new: all ${plan.skipped} items are already here` : 'No dates or tasks found in that file', undefined, 6000);
        return;
      }
      const target = into && store.subject(into) ? into : store.addSubject(String(path).split(/[\\/]/).pop()!.replace(/\.ics$/i, '') || 'Calendar');
      store.addImported(target, plan.events, plan.tasks);
      const notes = [plan.skipped && `${plan.skipped} already there`, ...parsed.warnings].filter(Boolean);
      if (notes.length) setTimeout(() => store.showToast(notes.join('. '), undefined, 12000), 300);
    } catch (e) {
      store.showToast(`Could not import: ${e}`, undefined, 10000);
    }
  }

  async function exportFile() {
    try {
      const keep = (id: string | null) => from === null || id === from;
      const events = store.events.filter((e) => keep(e.subjectId));
      const tasks = store.tasks.filter((t) => keep(t.subjectId));
      const name = from ? store.subject(from)?.name : 'vega';
      const path = await save({ title: 'Save a calendar file', defaultPath: `${name}-calendar-${ymd(new Date())}.ics`, filters: [{ name: 'Calendar', extensions: ['ics'] }] });
      if (!path) return;
      await invoke('write_text_file', { path, text: toIcs(events, tasks, (id) => store.subject(id)?.name) });
      store.showToast('Calendar saved');
    } catch (e) {
      store.showToast(`Could not export: ${e}`, undefined, 10000);
    }
  }
</script>

<div class="set-block">
  <h3>Calendar files</h3>
  <p class="muted set-note">Bring in a timetable or calendar from another app (an .ics file), or save yours to use elsewhere. Dates and tasks with a due date are included; project steps are not. Importing the same file again skips what is already here.</p>
  <div class="io-row">
    <span class="muted">Import into</span>
    <div class="io-pick"><Select value={into} options={[{ value: null, label: 'A new subject' }, ...subjects]} onchange={(v) => (into = v)} label="Subject to import into" /></div>
    <button onclick={importFile}>Import…</button>
  </div>
  <div class="io-row">
    <span class="muted">Export</span>
    <div class="io-pick"><Select value={from} options={[{ value: null, label: 'All subjects' }, ...subjects]} onchange={(v) => (from = v)} label="Subject to export" /></div>
    <button onclick={exportFile}>Export…</button>
  </div>
</div>

<style>
  .io-row { display: flex; align-items: center; gap: 0.6rem; margin-top: 0.5rem; }
  .io-row > span { width: 5.5rem; }
  .io-pick { flex: 1; max-width: 16rem; }
</style>
