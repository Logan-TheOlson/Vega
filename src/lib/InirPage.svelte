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
  <p class="muted set-note">Three widgets for the iNiR desktop: <b>Vega tasks</b>, <b>Vega dates</b> and <b>Vega day</b>. After installing, add them from iNiR's widget editor. Vega tasks also appears as a card in iNiR's sidebars (the right one is turned on in iNiR's settings).</p>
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

<div class="set-block">
  <h3>iNiR calendar</h3>
  <p class="muted set-note">Show your dates in iNiR's own calendar. This adds Vega as a calendar source in iNiR's config (<code>~/.config/inir/config.json</code>); taking it out removes only that source.</p>
  <div class="set-actions">
    <button onclick={() => inir.setCalendar(true)} disabled={!inir.status.found || !inir.on || inir.status.calendar}>{inir.status.calendar ? 'Added to iNiR' : 'Add to iNiR calendar'}</button>
    <button onclick={() => inir.setCalendar(false)} disabled={!inir.status.calendar}>Remove</button>
  </div>
</div>
