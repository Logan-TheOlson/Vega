<script lang="ts">
  let { onclose }: { onclose: () => void } = $props();

  const sections: { title: string; rows: [string[], string][] }[] = [
    {
      title: 'Anywhere',
      rows: [
        [['1'], 'Go to Today'],
        [['2'], 'Go to Tasks'],
        [['3'], 'Go to Calendar'],
        [['4'], 'Go to Notes'],
        [['Ctrl', 'Shift', 'F'], 'Search everything'],
        [['Ctrl', 'Z'], 'Undo the last delete'],
        [['?'], 'Show this list'],
        [['Esc'], 'Close a menu, card or this list']
      ]
    },
    {
      title: 'Tasks',
      rows: [
        [['N'], 'New task'],
        [['/'], 'Search tasks'],
        [['F'], 'Open the filter menu'],
        [['J'], 'Next task (also ↓)'],
        [['K'], 'Previous task (also ↑)'],
        [['Enter'], 'Open the selected task (or E)'],
        [['X'], 'Mark the selected task complete'],
        [['Delete'], 'Delete the selected task']
      ]
    },
    { title: 'Subject page', rows: [[['A'], 'Add anything (task, date, link or note)']] },
    { title: 'Notes', rows: [[['N'], 'New note']] }
  ];

  let closeBtn: HTMLButtonElement | undefined = $state();
  $effect(() => closeBtn?.focus());
</script>

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
<div class="overlay" onmousedown={(e) => e.target === e.currentTarget && onclose()}>
  <div class="help" role="dialog" aria-modal="true" aria-label="Keyboard shortcuts" tabindex="-1"
    onkeydown={(e) => e.key === 'Escape' && (e.stopPropagation(), onclose())}>
    <header>
      <h2>Keyboard shortcuts</h2>
      <button class="x" bind:this={closeBtn} onclick={onclose} aria-label="Close">✕</button>
    </header>
    <div class="help-body">
      {#each sections as sec}
        <section>
          <h3>{sec.title}</h3>
          <dl>
            {#each sec.rows as [keys, what]}
              <dt>{#each keys as k, i}{#if i}<span class="plus">+</span>{/if}<kbd>{k}</kbd>{/each}</dt>
              <dd>{what}</dd>
            {/each}
          </dl>
        </section>
      {/each}
    </div>
    <p class="help-foot">Shortcuts pause while you're typing in a field.</p>
  </div>
</div>
