// Project photo and paper uploads (admin only). Files go to Firebase Storage under
// site-photos/ and site-papers/, which storage.rules makes publicly readable and admin-only to change. Only the admin
// imports this module (dynamically), so the public pages never download the Storage SDK.
import { getStorage, ref, uploadBytes, getDownloadURL, deleteObject } from 'firebase/storage';
import { app } from './firebase';
import type { Paper, Photo } from './entries';

const MAX_BYTES = 10 * 1024 * 1024;
const MAX_EDGE = 2000;
const TYPES = /^image\/(png|jpeg|gif|webp|avif)$/;

const storage = () => {
  if (!app) throw new Error('This build has no database connection, so photos cannot be uploaded.');
  return getStorage(app);
};

const loadImage = (file: File) =>
  new Promise<HTMLImageElement>((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error(`"${file.name}" isn't an image this browser can read.`)); };
    img.src = url;
  });

const toBlob = (canvas: HTMLCanvasElement, type: string, quality: number) =>
  new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, quality));

/**
 * Shrink a photo to at most 2000px on its long edge and re-encode it (WebP, or JPEG where
 * the browser can't write WebP). GIFs are kept as they are so animations survive.
 */
const prepare = async (file: File): Promise<{ blob: Blob; type: string; ext: string; w: number; h: number }> => {
  if (!TYPES.test(file.type)) throw new Error(`"${file.name}" isn't a PNG, JPEG, GIF, WebP or AVIF image.`);
  const img = await loadImage(file);
  const w0 = img.naturalWidth, h0 = img.naturalHeight;
  if (file.type === 'image/gif') {
    if (file.size >= MAX_BYTES) throw new Error(`"${file.name}" is over 10 MB.`);
    return { blob: file, type: 'image/gif', ext: 'gif', w: w0, h: h0 };
  }
  const scale = Math.min(1, MAX_EDGE / Math.max(w0, h0));
  const w = Math.round(w0 * scale), h = Math.round(h0 * scale);
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Image resizing is not supported in this browser.');
  ctx.drawImage(img, 0, 0, w, h);
  let blob = await toBlob(canvas, 'image/webp', 0.85);
  let type = 'image/webp', ext = 'webp';
  if (!blob || blob.type !== 'image/webp') {
    blob = await toBlob(canvas, 'image/jpeg', 0.86);
    type = 'image/jpeg'; ext = 'jpg';
  }
  if (!blob) throw new Error(`Couldn't process "${file.name}".`);
  if (blob.size >= MAX_BYTES) throw new Error(`"${file.name}" is still over 10 MB after resizing.`);
  return { blob, type, ext, w, h };
};

/** Upload one photo for an entry and return what to store on it. */
export const uploadSitePhoto = async (file: File, entryKey: string): Promise<Photo> => {
  const { blob, type, ext, w, h } = await prepare(file);
  const folder = (entryKey || 'entry').replace(/[^\w-]+/g, '-').slice(0, 60) || 'entry';
  const path = `site-photos/${folder}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
  const fileRef = ref(storage(), path);
  await uploadBytes(fileRef, blob, { contentType: type, cacheControl: 'public, max-age=31536000, immutable' });
  return { url: await getDownloadURL(fileRef), path, w, h };
};

const MAX_PAPER = 20 * 1024 * 1024;

/** Upload one PDF for an entry, as it is, and return what to store on it. */
export const uploadSitePaper = async (file: File, entryKey: string): Promise<Paper> => {
  if (new TextDecoder().decode(await file.slice(0, 1024).arrayBuffer()).indexOf('%PDF-') < 0) throw new Error(`"${file.name}" isn't a PDF. Export it as a PDF and try again.`);
  if (file.size >= MAX_PAPER) throw new Error(`"${file.name}" is over 20 MB.`);
  const clean = (s: string) => s.replace(/[^\w-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);
  const name = `${clean(file.name.replace(/\.pdf$/i, '')) || 'paper'}.pdf`;
  const path = `site-papers/${clean(entryKey) || 'entry'}/${Date.now()}-${name}`;
  const fileRef = ref(storage(), path);
  await uploadBytes(fileRef, file, { contentType: 'application/pdf', contentDisposition: `inline; filename="${name}"`, cacheControl: 'public, max-age=31536000, immutable' });
  return { label: '', url: await getDownloadURL(fileRef), path };
};

/** Delete uploaded photo and paper files (best effort: a file that's already gone is fine). */
export const deleteSitePhotos = async (paths: string[]): Promise<void> => {
  await Promise.all(paths.filter((p) => /^site-(photos|papers)\//.test(p)).map(async (p) => {
    try {
      await deleteObject(ref(storage(), p));
    } catch (e) {
      if ((e as { code?: string })?.code !== 'storage/object-not-found') console.warn('Could not delete file', p, e);
    }
  }));
};
