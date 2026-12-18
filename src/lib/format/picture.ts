/** Pictures for notes: preparing them for storage, and picking them out of a paste or drop. */

const KEEP_AS_IS = 400 * 1024;
const MAX_SIDE = 1600;
export const MAX_PICTURE_BYTES = 3 * 1024 * 1024;

/** What the editor needs to put pictures in a note: store one (returning the link to write), and find one to show. */
export type NotePictures = {
  save: (file: File) => Promise<string>;
  url: (src: string) => Promise<string | null>;
};

/** A picked or pasted picture as bytes ready to store, shrinking big pictures first. */
export async function preparePicture(file: Blob): Promise<{ bytes: Uint8Array; mime: string }> {
  if (!/^image\/(png|jpeg|gif|webp)$/.test(file.type)) throw new Error('That kind of picture is not supported (use PNG, JPEG, GIF or WebP).');
  const keep = async () => {
    if (file.size > MAX_PICTURE_BYTES) throw new Error('That picture is too large.');
    return { bytes: new Uint8Array(await file.arrayBuffer()), mime: file.type };
  };
  if (file.size <= KEEP_AS_IS || file.type === 'image/gif') return keep();
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  const mime = file.type === 'image/png' ? 'image/png' : 'image/jpeg';
  const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, mime, 0.85));
  if (!blob || blob.size > MAX_PICTURE_BYTES) throw new Error('That picture is too large, even after shrinking it.');
  return { bytes: new Uint8Array(await blob.arrayBuffer()), mime };
}

/** The images in a paste or drop. */
export const pictureFiles = (items: DataTransfer | null): File[] => [...(items?.files ?? [])].filter((f) => f.type.startsWith('image/'));
