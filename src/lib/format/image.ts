/** Turns a picked or pasted image into a data address that can live inside the note, shrinking big pictures first. */

const KEEP_AS_IS = 400 * 1024;
const MAX_SIDE = 1600;
export const MAX_IMAGE_BYTES = 3 * 1024 * 1024;

const readAsDataUrl = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });

export async function imageToDataUri(file: Blob): Promise<string> {
  if (!/^image\/(png|jpeg|gif|webp)$/.test(file.type)) throw new Error('That kind of image is not supported (use PNG, JPEG, GIF or WebP).');
  if (file.size <= KEEP_AS_IS || file.type === 'image/gif') {
    if (file.size > MAX_IMAGE_BYTES) throw new Error('That image is too large.');
    return readAsDataUrl(file);
  }
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  const url = canvas.toDataURL(file.type === 'image/png' ? 'image/png' : 'image/jpeg', 0.85);
  if (url.length > MAX_IMAGE_BYTES * 1.37) throw new Error('That image is too large, even after shrinking it.');
  return url;
}

/** The images in a paste or drop. */
export const imageFiles = (items: DataTransfer | null): File[] => [...(items?.files ?? [])].filter((f) => f.type.startsWith('image/'));
