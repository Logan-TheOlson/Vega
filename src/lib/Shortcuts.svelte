<script lang="ts">
  const sections: { title: string; rows: [string[], string][] }[] = [
    {
      title: 'Anywhere',
      rows: [
        [['1'], 'Go to Today'],
        [['2'], 'Go to Calendar'],
        [['Ctrl', 'Shift', 'F'], 'Search everything'],
        [['Ctrl', 'Z'], 'Undo the last delete'],
        [['?'], 'Open Settings (this list)'],
        [['Esc'], 'Close a menu or card']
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
    { title: 'Subject page', rows: [[['A'], 'Add anything (task, date, link or note)']] }
  ];
</script>

<div class="kb-body">
  {#each sections as sec}
    <section>
      <h4>{sec.title}</h4>
      <dl>
        {#each sec.rows as [keys, what]}
          <dt>{#each keys as k, i}{#if i}<span class="plus">+</span>{/if}<kbd>{k}</kbd>{/each}</dt>
          <dd>{what}</dd>
        {/each}
      </dl>
    </section>
  {/each}
</div>
<p class="muted kb-foot">Shortcuts pause while you're typing in a field.</p>
