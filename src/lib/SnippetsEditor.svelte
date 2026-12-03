<script lang="ts">
  import { tick } from 'svelte';
  import { snippetStore } from './latex/snippetStore.svelte';
  import { snippetProblem, type SnippetMode } from './latex/snippets';
  import Select from './Select.svelte';

  let { onclose }: { onclose: () => void } = $props();

  const MODES: { value: SnippetMode; label: string }[] = [
    { value: 'math', label: 'In math' },
    { value: 'inline', label: 'Inline math' },
    { value: 'display', label: 'Display math' },
    { value: 'text', label: 'In text' },
    { value: 'any', label: 'Anywhere' }
  ];

  let query = $state('');
  let confirmReset = $state(false);
  let showSyntax = $state(false);
  let showOptions = $state(false);
  let closeBtn = $state<HTMLButtonElement>();
  $effect(() => closeBtn?.focus());

  const shown = $derived.by(() => {
    const q = query.trim().toLowerCase();
    return q ? snippetStore.snippets.filter((s) => s.trigger.toLowerCase().includes(q) || s.replacement.toLowerCase().includes(q)) : snippetStore.snippets;
  });
  const enabledCount = $derived(snippetStore.snippets.filter((s) => s.enabled).length);

  async function add() {
    query = '';
    const s = snippetStore.add();
    await tick();
    document.querySelector<HTMLInputElement>(`[data-snip="${s.id}"] .snip-trigger`)?.focus();
  }
  function reset() {
    if (!confirmReset) { confirmReset = true; return; }
    snippetStore.reset();
    confirmReset = false;
  }
</script>

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
<div class="overlay" onmousedown={(e) => e.target === e.currentTarget && onclose()}>
  <div class="snippets-dlg" role="dialog" aria-modal="true" aria-label="Math snippets" tabindex="-1"
    onkeydown={(e) => e.key === 'Escape' && (e.stopPropagation(), onclose())}>
    <header>
      <h2>Math snippets</h2>
      <button class="x" bind:this={closeBtn} onclick={onclose} aria-label="Close">✕</button>
    </header>

    <p class="snip-help">
      Type a <b>trigger</b> inside math and it turns into the <b>replacement</b>: <code>sq</code> becomes <code>\sqrt&#123;&#125;</code>.
      <button class="link" onclick={() => (showSyntax = !showSyntax)}>{showSyntax ? 'Hide syntax' : 'Syntax help'}</button>
    </p>
    {#if showSyntax}
      <p class="snip-help">
        <code>$0</code> <code>$1</code> … are blanks that <kbd>Tab</kbd> jumps between; <code>$&#123;0:text&#125;</code> is a blank with text in it;
        <code>[[0]]</code> is the first group of a regex trigger; <code>$&#123;VISUAL&#125;</code> is the selected text.
        <code>$&#123;GREEK&#125;</code>, <code>$&#123;SYMBOL&#125;</code> and <code>$&#123;ACCENT&#125;</code> stand for lists of names in a regex trigger.
        Higher <b>priority</b> wins when several snippets match.
        Built-ins adapted from <a href="https://github.com/artisticat1/obsidian-latex-suite" target="_blank" rel="noreferrer">Obsidian Latex Suite</a> by artisticat1 (MIT).
      </p>
    {/if}

    <div class="snip-bar">
      <input type="search" placeholder="Search snippets" aria-label="Search snippets" bind:value={query} />
      <span class="muted">{enabledCount} of {snippetStore.snippets.length} on</span>
      <label class="opt-toggle"><input type="checkbox" bind:checked={showOptions} />Options</label>
      <button onclick={add}>＋ Add snippet</button>
      <button class="danger" onclick={reset} onblur={() => (confirmReset = false)}>{confirmReset ? 'Click again to reset all' : 'Reset to defaults'}</button>
    </div>

    <div class="snip-head" class:simple={!showOptions} aria-hidden="true">
      <span></span><span>Trigger</span><span>Replacement</span>{#if showOptions}<span>Works</span><span>Options</span>{/if}<span></span>
    </div>
    <ul class="snip-list">
      {#each shown as s (s.id)}
        {@const problem = snippetProblem(s)}
        <li class="snip" class:simple={!showOptions} class:off={!s.enabled} data-snip={s.id}>
          <input type="checkbox" bind:checked={s.enabled} onchange={() => snippetStore.touch()} aria-label="Use this snippet" />
          <input class="snip-trigger" class:bad={!!problem && !!s.trigger} placeholder="trigger" bind:value={s.trigger}
            oninput={() => snippetStore.touch()} aria-label="Trigger" spellcheck="false" title={s.description} />
          <input class="snip-repl" placeholder="replacement" bind:value={s.replacement} oninput={() => snippetStore.touch()}
            aria-label="Replacement" spellcheck="false" />
          {#if showOptions}
          <div class="snip-mode">
            <Select label="Where it works" value={s.mode} options={MODES} onchange={(v) => { s.mode = (v ?? 'math') as SnippetMode; snippetStore.touch(); }} />
          </div>
          <span class="snip-flags">
            <label title="Expands as soon as you type it. Off: expands when you press Tab."><input type="checkbox" bind:checked={s.auto} onchange={() => snippetStore.touch()} />Auto</label>
            <label title="Only when it is not glued to the end of a word"><input type="checkbox" bind:checked={s.word} onchange={() => snippetStore.touch()} />Word</label>
            <label title="The trigger is a regular expression"><input type="checkbox" bind:checked={s.regex} onchange={() => snippetStore.touch()} />Regex</label>
            <label title="Wraps selected text (use $&#123;VISUAL&#125; in the replacement)"><input type="checkbox" bind:checked={s.visual} onchange={() => snippetStore.touch()} />Selection</label>
            <label class="snip-prio" title="When several snippets match, the higher number wins. Normally 0."><input type="number" step="1" value={s.priority ?? 0}
              oninput={(e) => { const n = Math.trunc(Number(e.currentTarget.value)); if (Number.isFinite(n) && n !== 0) s.priority = n; else delete s.priority; snippetStore.touch(); }} />Priority</label>
          </span>
          {/if}
          <button class="x" onclick={() => snippetStore.remove(s.id)} aria-label="Delete this snippet">✕</button>
          {#if problem && s.trigger}<span class="snip-problem" role="alert">{problem}</span>{:else if s.description}<span class="snip-desc">{s.description}</span>{/if}
        </li>
      {:else}
        <li class="empty">No snippets match.</li>
      {/each}
    </ul>
  </div>
</div>
