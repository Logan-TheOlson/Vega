<script lang="ts">
  /** The mark of a cloud provider, drawn small. WebDAV has no brand: it gets a plain server. */
  let { provider }: { provider: string } = $props();
</script>

<svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true" class="picon">
  {#if provider === 'google'}
    <path d="M8.5 3h7L22 14.5H9z" fill="#FFBA00" />
    <path d="M8.5 3L2 14.5l3.5 6L12 9.2z" fill="#0F9D58" />
    <path d="M5.5 20.5L9 14.5h13l-3.5 6z" fill="#4285F4" />
  {:else if provider === 'microsoft'}
    <path d="M7 19a5 5 0 0 1-.6-9.96A6 6 0 0 1 18 9.5a4.5 4.5 0 0 1-.5 9.5z" fill="#0078D4" />
  {:else if provider === 'dropbox'}
    <g fill="#0061FF" transform="translate(1.5 2.5) scale(.69)">
      <path d="M8 2l8 5.2-8 5.2-8-5.2zM24 2l8 5.2-8 5.2-8-5.2zM0 17.6l8-5.2 8 5.2-8 5.2zM16 17.6l8-5.2 8 5.2-8 5.2zM8 24.4l8-5.2 8 5.2-8 5.2z" />
    </g>
  {:else}
    <g fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round">
      <rect x="3" y="4" width="18" height="6.5" rx="1.8" /><rect x="3" y="13.5" width="18" height="6.5" rx="1.8" />
    </g>
    <circle cx="7" cy="7.25" r="1" fill="currentColor" /><circle cx="7" cy="16.75" r="1" fill="currentColor" />
  {/if}
</svg>

<style>
  .picon { flex: none; }
</style>
