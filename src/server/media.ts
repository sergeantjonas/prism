export type Size = { width: number; height: number };
export type NoPicture = { wrong: string; should: string };

// Prism never opens a picture. It reads the parts that a file says it has, and no pixels.

const NOTES = {
  wrong: 'has notes in it, such as where or with what it was made',
  should: 'a picture without EXIF, XMP and comments, because everyone can read those',
};
const broken = (kind: string) => ({
  wrong: `is not a whole ${kind} picture`,
  should: `a still ${kind} picture`,
});

export function readWebp(bytes: Uint8Array): Size | NoPicture {
  const file = view(bytes);
  const wrong = broken('WebP');
  if (bytes.length < 12 || word(bytes, 0) !== 'RIFF' || word(bytes, 8) !== 'WEBP') return wrong;
  // The file says how long it is. More than that is something behind the picture.
  if (file.getUint32(4, true) + 8 !== bytes.length) return wrong;

  let whole: Size | undefined;
  let picture: Size | undefined;
  let at = 12;
  while (at + 8 <= bytes.length) {
    const kind = word(bytes, at);
    const length = file.getUint32(at + 4, true);
    const from = at + 8;
    at = from + length + (length % 2);
    if (at > bytes.length) return wrong;
    if (kind === 'VP8X' && length === 10 && !whole) {
      const moves = (file.getUint8(from) & 0b10) !== 0;
      if (moves) return wrong;
      const threeBytes = (at: number) => file.getUint16(at, true) + (file.getUint8(at + 2) << 16);
      whole = { width: threeBytes(from + 4) + 1, height: threeBytes(from + 7) + 1 };
    } else if ((kind === 'VP8 ' || kind === 'VP8L') && !picture) {
      picture = kind === 'VP8 ' ? lossy(file, from, length) : lossless(file, from, length);
      if (!picture) return wrong;
    } else if (kind === 'EXIF' || kind === 'XMP ') {
      return NOTES;
    } else if (kind !== 'ICCP' && kind !== 'ALPH') {
      // Also ANIM and ANMF, of a picture that moves.
      return wrong;
    }
  }
  if (at !== bytes.length || !picture) return wrong;
  const same = !whole || (whole.width === picture.width && whole.height === picture.height);
  return same ? picture : wrong;
}

function lossy(file: DataView, from: number, length: number): Size | undefined {
  if (length < 10 || file.getUint8(from + 3) !== 0x9d || file.getUint16(from + 4) !== 0x012a) {
    return undefined;
  }
  return {
    width: file.getUint16(from + 6, true) & 0x3fff,
    height: file.getUint16(from + 8, true) & 0x3fff,
  };
}

function lossless(file: DataView, from: number, length: number): Size | undefined {
  if (length < 5 || file.getUint8(from) !== 0x2f) return undefined;
  const bits = file.getUint32(from + 1, true);
  return { width: (bits & 0x3fff) + 1, height: ((bits >>> 14) & 0x3fff) + 1 };
}

export function readJpeg(bytes: Uint8Array): Size | NoPicture {
  const file = view(bytes);
  const wrong = broken('JPEG');
  const end = bytes.length - 2;
  if (end < 2 || file.getUint16(0) !== 0xffd8 || file.getUint16(end) !== 0xffd9) return wrong;
  let size: Size | undefined;
  let hasPixels = false;
  let at = 2;
  while (at + 2 <= end && file.getUint8(at) === 0xff) {
    const kind = file.getUint8(at + 1);
    // An end before the end of the file: something is behind the picture.
    if (kind === 0xd9) return wrong;
    // Of the parts for programs, only the plain header and the colours may stay.
    const isForPrograms = kind >= 0xe0 && kind <= 0xef;
    if (kind === 0xfe || (isForPrograms && kind !== 0xe0 && kind !== 0xe2)) return NOTES;
    if (kind >= 0xc0 && kind <= 0xc2 && at + 9 <= end) {
      size = { width: file.getUint16(at + 7), height: file.getUint16(at + 5) };
    }
    at += 2 + file.getUint16(at + 2);
    // Pixels follow this part, and they do not say how long they are. In them, FF comes
    // only before 00 and before the marks D0 to D7.
    if (kind === 0xda) {
      hasPixels = size !== undefined;
      while (at < end && !isPart(bytes, at)) at += 1;
    }
  }
  return at === end && size && hasPixels ? size : wrong;
}

function isPart(bytes: Uint8Array, at: number): boolean {
  const next = bytes[at + 1] ?? 0;
  return bytes[at] === 0xff && next !== 0 && (next < 0xd0 || next > 0xd7);
}

export function isWoff2(bytes: Uint8Array): boolean {
  return (
    bytes.length >= 48 && word(bytes, 0) === 'wOF2' && view(bytes).getUint32(8) === bytes.length
  );
}

const view = (bytes: Uint8Array) => new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

const word = (bytes: Uint8Array, at: number) => String.fromCharCode(...bytes.subarray(at, at + 4));
