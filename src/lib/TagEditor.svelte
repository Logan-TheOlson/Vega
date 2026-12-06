<script lang="ts">
  import { cleanTag, suggestTags, tagKey } from './tags';

  /** A note's tags: click one to find notes with it, × to remove it, and type in the box to add one. Tab cycles through suggestions. */
  let { tags, known, onchange, onopen }: {
    tags: string[];
    known: () => { tag: string; count: number }[];
    onchange: (tags: string[]) => void;
    onopen: (tag: string) => void;
  } = $props();

  let text = $state('');
  /** What was typed before Tab started cycling, so suggestions stay the same while cycling. */
  let typed = $state('');
  let at = $state(-1);
  const suggestions = $derived(text.trim() ? suggestTags(typed || text, known().filter((k) => !tags.some((t) => tagKey(t) === tagKey(k.tag)))) : []);

  function add() {
    const t = cleanTag(text);
    text = ''; typed = ''; at = -1;
    if (t && !tags.some((x) => tagKey(x) === tagKey(t))) onchange([...tags, t]);
  }
  function remove(tag: string) { onchange(tags.filter((t) => t !== tag)); }
  function onKey(e: KeyboardEvent) {
    if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); add(); }
    else if (e.key === 'Tab' && suggestions.length) {
      e.preventDefault();
      if (at < 0) typed = text;
      at = (at + (e.shiftKey ? -1 : 1) + suggestions.length) % suggestions.length;
      text = suggestions[at];
    } else if (e.key === 'Escape') { text = ''; typed = ''; at = -1; }
    else if (e.key === 'Backspace' && !text && tags.length) remove(tags[tags.length - 1]);
    else if (e.key !== 'Shift') { /* typing again ends cycling (handled in oninput) */ }
  }
</script>

<div class="ntags">
  {#each tags as t (tagKey(t))}
    <span class="tagchip">
      <button class="tagname" title="Find notes with {t}" onclick={() => onopen(t)}>#{t}</button>
      <button class="tagx" aria-label="Remove tag {t}" title="Remove tag" onclick={() => remove(t)}>×</button>
    </span>
  {/each}
  <input class="taginput" bind:value={text} placeholder={tags.length ? '+ tag' : '+ Add a tag'} aria-label="Add a tag"
    oninput={() => { typed = ''; at = -1; }} onkeydown={onKey} onblur={add} />
  {#if suggestions.length}
    <span class="tagsug">{#each suggestions as s, i (s)}<span class:on={i === at}>#{s}</span>{/each}<kbd>Tab</kbd></span>
  {/if}
</div>
