<script lang="ts">
  import { onMount } from 'svelte';
  import { inir } from './inir.svelte';
  import { DATES_WINDOW_DAYS } from './inir';

  onMount(() => inir.refreshStatus());
</script>

<div class="set-block">
  <h3>iNiR</h3>
  <p class="muted set-note">Show your tasks and dates on the iNiR desktop, and tick a task there to complete it here. Nothing is written while this is off.</p>
  <label class="lrow" title="This setting is for this computer only."><input type="checkbox" checked={inir.on} onchange={(e) => inir.setOn(e.currentTarget.checked)} />Share tasks and dates with iNiR</label>
  {#if !inir.status.found}<p class="muted set-note">iNiR was not found on this computer (no <code>~/.config/inir</code> folder).</p>{/if}
  {#if inir.error}<p class="set-note" role="alert">{inir.error}</p>{/if}
</div>

<div class="set-block">
  <h3>Desktop widgets</h3>
  <p class="muted set-note">Two widgets for the iNiR desktop: <b>Vega tasks</b> and <b>Vega dates</b>. After installing, add them from iNiR's widget editor.</p>
  <div class="set-actions">
    <button onclick={() => inir.install()} disabled={!inir.status.found}>{inir.status.installed ? 'Update widgets' : 'Install widgets'}</button>
    <button onclick={() => inir.remove()} disabled={!inir.status.installed}>Remove widgets</button>
  </div>
  <label class="lrow">Dates shown: the next
    <select value={inir.days} onchange={(e) => inir.setDays(Number(e.currentTarget.value))}>
      {#each DATES_WINDOW_DAYS as d (d)}<option value={d}>{d} days</option>{/each}
    </select>
  </label>
</div>
