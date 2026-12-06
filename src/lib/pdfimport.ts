/**
 * Bringing a PDF (or slides, once converted to a PDF) into a note as one picture per page. The pure parts are here; the
 * pages are drawn with pdf.js, loaded only when something is imported.
 */

/** "1-3, 5, 8-" → [1,2,3,5,8,9,…] within 1..max. Empty means every page. Null if the text is not a page list. */
export function parseRange(text: string, max: number): number[] | null {
  const t = text.trim();
  if (!t) return Array.from({ length: max }, (_, i) => i + 1);
  const pages = new Set<number>();
  for (const part of t.split(/[,;\s]+/).filter(Boolean)) {
    const m = /^(\d*)\s*(?:[-–]\s*(\d*))?$/.exec(part);
    if (!m || (m[1] === '' && (m[2] === undefined || m[2] === ''))) return null;
    const dash = part.includes('-') || part.includes('–');
    const a = m[1] === '' ? 1 : Number(m[1]);
    const b = dash ? (m[2] === '' || m[2] === undefined ? max : Number(m[2])) : a;
    if (a < 1 || b < a || a > max) return null;
    for (let p = a; p <= Math.min(b, max); p++) pages.add(p);
  }
  return [...pages].sort((x, y) => x - y);
}

const ALT_CHARS = 160;
/** The words on a page, flattened to one line that is safe inside `![ ]`: what the picture says, so a search can find it. */
export function pageAlt(page: number, text: string): string {
  const flat = text.replace(/[\][\\`<>]/g, ' ').replace(/\s+/g, ' ').trim();
  const clipped = flat.length > ALT_CHARS ? `${flat.slice(0, ALT_CHARS).replace(/\s+\S*$/, '')}…` : flat;
  return clipped ? `Page ${page}: ${clipped}` : `Page ${page}`;
}

/** The note text for the imported pages: each picture, then an empty line to write under it. */
export function pagesMarkdown(pages: { alt: string; src: string }[]): string {
  return pages.map((p) => `![${p.alt}](${p.src})\n\n`).join('');
}

export type PdfFile = {
  pages: number;
  /** The text of a page, and its picture. */
  render: (page: number, width: number) => Promise<{ blob: Blob; text: string }>;
  close: () => void;
};

/** Opens a PDF's bytes. Throws a readable message if it is not a PDF or needs a password. */
export async function openPdf(bytes: Uint8Array): Promise<PdfFile> {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const worker = (await import('pdfjs-dist/legacy/build/pdf.worker.mjs?url')).default;
  pdfjs.GlobalWorkerOptions.workerSrc = worker;
  const task = pdfjs.getDocument({ data: bytes.slice() });
  let doc;
  try {
    doc = await task.promise;
  } catch (e) {
    const name = (e as { name?: string })?.name;
    throw new Error(name === 'PasswordException' ? 'That PDF needs a password, which Vega cannot ask for yet.' : 'That file could not be read as a PDF.');
  }
  return {
    pages: doc.numPages,
    async render(n, width) {
      const page = await doc.getPage(n);
      const base = page.getViewport({ scale: 1 });
      const viewport = page.getViewport({ scale: width / base.width });
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(viewport.width);
      canvas.height = Math.round(viewport.height);
      const ctx = canvas.getContext('2d')!;
      ctx.fillStyle = '#fff'; // pages have no background of their own
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvasContext: ctx, canvas, viewport }).promise;
      const text = (await page.getTextContent()).items.map((i) => ('str' in i ? i.str : '')).join(' ');
      const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/jpeg', 0.88));
      canvas.width = canvas.height = 0; // let go of the memory
      page.cleanup();
      if (!blob) throw new Error(`Page ${n} could not be turned into a picture.`);
      return { blob, text };
    },
    close: () => void task.destroy()
  };
}
