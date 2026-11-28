/**
 * parsers/sniff.js
 * Decide what an uploaded file is from its first bytes, not its name. iOS can
 * hand over a file without its extension (Share sheet, AirDrop, some cloud
 * apps), and choosing the code path by name alone then quietly found nothing.
 */

/** @returns {Promise<Uint8Array>} the first n bytes of a File/Blob, Buffer or Uint8Array */
export async function headBytes(file, n = 512) {
  if (file instanceof Uint8Array) return file.subarray(0, n);   // Node Buffer too
  if (typeof file?.slice === 'function') {
    const part = file.slice(0, n);
    if (typeof part.arrayBuffer === 'function') return new Uint8Array(await part.arrayBuffer());
  }
  return new Uint8Array(0);
}

/**
 * @returns {Promise<'zip'|'xml'|'csv'|'gpx'|'unknown'>}
 * Content wins; the extension is only a fallback for content we can't place.
 */
export async function sniffKind(file) {
  const b = await headBytes(file);
  if (b.length >= 4 && b[0] === 0x50 && b[1] === 0x4b && (b[2] === 0x03 || b[2] === 0x05 || b[2] === 0x07)) return 'zip';
  const text = new TextDecoder('utf-8').decode(b).replace(/^﻿/, '').trimStart();
  if (text.startsWith('<')) return /<gpx[\s>]/i.test(text) ? 'gpx' : 'xml';
  const name = String(file?.name || '').toLowerCase();
  for (const ext of ['zip', 'xml', 'csv', 'gpx']) if (name.endsWith(`.${ext}`)) return ext;
  if (/^[^\n]*,[^\n]*\n/.test(text) || /^"?Activity ID/i.test(text)) return 'csv';
  return 'unknown';
}

/** One line describing a file, for error messages the user can copy back. */
export function describeFile(file, kind) {
  const size = file?.size ?? file?.length ?? 0;
  const mb = size ? `${(size / 1048576).toFixed(1)} MB` : 'size unknown';
  return `"${file?.name || '(no name)'}", ${mb}, type ${file?.type || 'none'}, detected ${kind || '?'}`;
}
