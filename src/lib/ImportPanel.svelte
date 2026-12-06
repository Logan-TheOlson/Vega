<script lang="ts">
  import { invoke } from '@tauri-apps/api/core';
  import { onDestroy, onMount } from 'svelte';
  import { openPdf, pageAlt, pagesMarkdown, parseRange, type PdfFile } from './pdfimport';

  /**
   * Bringing a PDF or slides into the note as a picture per page. Opened with the file already chosen; it reads the file
   * (slides are converted first), asks which pages, then draws and stores each one.
   */
  let { path, save, attach, oninsert, onclose }: {
    path: string;
    /** Stores a picture and returns the link the note keeps for it. */
    save: (file: File) => Promise<string>;
    /** Keeps a copy of the original among the subject's files; absent when the note has no subject. */
    attach?: (path: string) => Promise<void>;
    oninsert: (markdown: string) => void;
    onclose: () => void;
  } = $props();

  const WIDTH = 1400;
  const name = $derived(path.split(/[\\/]/).pop() ?? path);
  // svelte-ignore state_referenced_locally
  const slides = /\.(pptx?|ppsx?|odp)$/i.test(path);
  let pdf = $state<PdfFile>();
  let status = $state(slides ? 'Converting the slides…' : 'Opening…');
  let failure = $state('');
  let range = $state('');
  let keep = $state(true);
  let busy = $state(false);
  let done = $state(0);
  let cancelled = false;

  const pages = $derived(pdf ? parseRange(range, pdf.pages) : null);

  onMount(async () => {
    try {
      const raw = await invoke<ArrayBuffer>(slides ? 'slides_to_pdf' : 'read_pdf_file', { path });
      status = 'Opening…';
      pdf = await openPdf(new Uint8Array(raw));
      status = '';
    } catch (e) {
      failure = e instanceof Error ? e.message : String(e);
    }
  });
  onDestroy(() => { cancelled = true; pdf?.close(); });

  async function run() {
    if (!pdf || !pages?.length) return;
    busy = true;
    done = 0;
    const out: { alt: string; src: string }[] = [];
    try {
      for (const n of pages) {
        if (cancelled) return;
        const { blob, text } = await pdf.render(n, WIDTH);
        const src = await save(new File([blob], `page-${n}.jpg`, { type: 'image/jpeg' }));
        out.push({ alt: pageAlt(n, text), src });
        done++;
      }
      if (cancelled) return;
      oninsert(pagesMarkdown(out));
      if (keep && attach) await attach(path).catch(() => {}); // the pictures are in; a failed copy of the original is not worth stopping for
      onclose();
    } catch (e) {
      failure = e instanceof Error ? e.message : String(e);
      busy = false;
    }
  }
</script>

<div class="imp">
  <div class="imp-head"><strong title={path}>{name}</strong><button class="x" onclick={onclose} aria-label="Close">✕</button></div>
  {#if failure}
    <p class="imp-err" role="alert">{failure}</p>
  {:else if !pdf}
    <p class="imp-note">{status}</p>
  {:else}
    <p class="imp-note">{pdf.pages} {pdf.pages === 1 ? 'page' : 'pages'}, one picture each with room to write under it.</p>
    <label class="imp-range">Pages
      <input bind:value={range} placeholder="All  (or 1-5, 8)" spellcheck="false" disabled={busy} aria-invalid={pages === null}
        onkeydown={(e) => e.key === 'Enter' && !busy && run()} />
    </label>
    {#if pages === null}<p class="imp-err">That is not a page list for {pdf.pages} pages.</p>{/if}
    {#if attach}<label class="imp-keep"><input type="checkbox" bind:checked={keep} disabled={busy} /> Keep the original in this subject's files</label>{/if}
    <div class="imp-foot">
      {#if busy}<span class="imp-note">Page {Math.min(done + 1, pages?.length ?? 0)} of {pages?.length}…</span>{/if}
      <button onclick={onclose}>Cancel</button>
      <button class="primary" disabled={busy || !pages?.length} onclick={run}>Import {pages?.length ?? 0} {pages?.length === 1 ? 'page' : 'pages'}</button>
    </div>
  {/if}
</div>
