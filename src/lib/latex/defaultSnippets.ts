/**
 * The built-in snippets. The set is based on the default snippets of Obsidian Latex Suite
 * (MIT, Copyright (c) 2022 artisticat1; see THIRD_PARTY_NOTICES.md) with additions of the owner's own.
 * Snippets the original writes as JavaScript functions are written here as patterns or spelled out.
 */
import { RAW_ROWS, type RawRow } from './defaultRows';
import type { Snippet, SnippetMode } from './snippets';

const MODES: Record<string, SnippetMode> = { m: 'math', n: 'inline', M: 'display', t: 'text' };

function toSnippet(row: RawRow, index: number): Snippet {
  const mode = [...row.o].map((c) => MODES[c]).find(Boolean) ?? 'any';
  return {
    id: `d${index + 1}`, trigger: row.t, replacement: row.r, mode,
    auto: row.o.includes('A'), word: row.o.includes('w'), regex: row.o.includes('r'), visual: row.o.includes('v'), enabled: true,
    ...(row.p ? { priority: row.p } : {}),
    ...(row.d ? { description: row.d } : {})
  };
}

/** Identity matrices: iden2 .. iden9, written out because a snippet cannot compute. */
const identity: RawRow[] = Array.from({ length: 8 }, (_, k) => {
  const n = k + 2;
  const body = Array.from({ length: n }, (_, j) => Array.from({ length: n }, (_, i) => (i === j ? 1 : 0)).join(' & ')).join(' \\\\\n');
  return { t: `iden${n}`, r: `\\begin{pmatrix}\n${body}\n\\end{pmatrix}`, o: 'mA', d: `${n} x ${n} identity matrix` };
});

export const DEFAULT_SNIPPETS: Snippet[] = [...RAW_ROWS, ...identity].map(toSnippet);
