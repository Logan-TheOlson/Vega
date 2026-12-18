import { LanguageDescription } from '@codemirror/language';

/** The table of code languages, fetched on its own (a separate chunk) instead of with the editor. Each language's parser
 *  is a further chunk, loaded when a block first uses it. */
let languages: readonly LanguageDescription[] = [];
/** Resolves once the table is there. It starts loading when this file is first imported, well before a note is open. */
export const languagesReady: Promise<void> = import('@codemirror/language-data').then((m) => { languages = m.languages; }, () => { /* code stays plain */ });

/** The parser for the language named on a code block's fence. A block with no name, an unknown one, or one met before
 *  the table has loaded, stays plain. */
export const codeLanguage = (info: string) => {
  const first = info.trim().split(/\s+/)[0].toLowerCase();
  const name = ({ matlab: 'octave' } as Record<string, string>)[first] ?? first; // (MATLAB code reads as Octave)
  return name ? LanguageDescription.matchLanguageName(languages, name, true) : null;
};
