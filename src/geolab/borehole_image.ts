/**
 * Reads a borehole image file part by part. `borehole_image.py` writes the file and is the
 * reference; both read `tests/fixtures/borehole_image.geolab-image`.
 * The file is an ordinary ZIP archive, so only its list of parts is read when it is opened.
 */
export type ImageValues = Int8Array | Uint8Array | Int16Array | Uint16Array | Int32Array | Float32Array | Float64Array;
const arrays = {
  int8: Int8Array, uint8: Uint8Array, int16: Int16Array, uint16: Uint16Array,
  int32: Int32Array, float32: Float32Array, float64: Float64Array,
};
/** `plus` and `minus` were turned by the bearing before averaging. */
export type ImageVariant = 'recorded' | 'plus' | 'minus';
export type ImageLevel = { step: number; rows: number; variants: ImageVariant[]; type: keyof typeof arrays; missing: number | null };
export type ImageManifest = {
  format: string; version: number; well: string; unit: string;
  source: { name?: string; sha256?: string; frame?: string; channel?: string; description?: string; headerDepthsM?: number[] | null };
  points: number; partRows: number; missing: number | null; recordedUpwards: boolean;
  bearing: { channel?: string; unit?: string; description?: string; rowsWithout: number } | null;
  statistics: { min: number; max: number; percentile2: number; percentile98: number; missingValues: number; emptyRows: number };
  levels: ImageLevel[];
};

const messages = {
  format: 'This is not a borehole image file.',
  version: 'This version of the image file is not supported. Prepare it again.',
  damaged: 'A part of the image file is damaged.',
  gone: 'The image file was moved or changed.',
};
export type ImageProblem = keyof typeof messages;
export class ImageError extends Error {
  readonly code: ImageProblem;
  constructor(code: ImageProblem) {
    super(messages[code]);
    this.code = code;
  }
}

type Entry = { offset: number; packed: number; size: number; crc: number; method: number };
const table = Uint32Array.from({ length: 256 }, (_, value) => {
  for (let bit = 0; bit < 8; bit++) value = value & 1 ? (value >>> 1) ^ 0xedb88320 : value >>> 1;
  return value;
});
function checksum(bytes: Uint8Array) {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) crc = table[(crc ^ bytes[i]) & 255] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

/** Whole points to turn a row by. Halves go up in both implementations. */
export const shift = (bearingDeg: number, points: number, sign: 1 | -1) =>
  ((Math.floor(sign * bearingDeg * points / 360 + 0.5) % points) + points) % points;

export class BoreholeImage {
  readonly manifest: ImageManifest;
  private readonly file: Blob;
  private readonly entries: Map<string, Entry>;
  private constructor(file: Blob, entries: Map<string, Entry>, manifest: ImageManifest) {
    this.file = file;
    this.entries = entries;
    this.manifest = manifest;
  }

  static async open(file: Blob): Promise<BoreholeImage> {
    const entries = await listEntries(file);
    if (!entries.has('manifest.json')) throw new ImageError('format');
    let manifest: ImageManifest;
    try {
      manifest = JSON.parse(new TextDecoder().decode(await readEntry(file, entries.get('manifest.json'))));
    } catch (error) {
      throw error instanceof ImageError ? error : new ImageError('format');
    }
    if (manifest?.format !== 'geolab-borehole-image') throw new ImageError('format');
    if (manifest.version !== 1) throw new ImageError('version');
    return new BoreholeImage(file, entries, manifest);
  }

  async depthsM(level: number): Promise<Float64Array> {
    const depths = await this.numbers('depths/' + level, 'float64') as Float64Array;
    if (depths.length !== this.manifest.levels[level].rows) throw new ImageError('damaged');
    return depths;
  }

  async bearingDeg(): Promise<Float64Array | null> {
    return this.manifest.bearing ? await this.numbers('bearing', 'float64') as Float64Array : null;
  }

  /** Rows of one part, one after another. */
  async part(level: number, variant: ImageVariant, index: number): Promise<ImageValues> {
    const { type, rows } = this.manifest.levels[level], { partRows, points } = this.manifest;
    const values = await this.numbers(`rows/${level}/${variant}/${index}`, type);
    if (values.length !== Math.min(partRows, rows - index * partRows) * points) throw new ImageError('damaged');
    return values;
  }

  private async numbers(name: string, type: keyof typeof arrays): Promise<ImageValues> {
    const bytes = await readEntry(this.file, this.entries.get(name)), kind = arrays[type];
    if (bytes.byteLength % kind.BYTES_PER_ELEMENT) throw new ImageError('damaged');
    return new kind(bytes.buffer as ArrayBuffer, bytes.byteOffset, bytes.byteLength / kind.BYTES_PER_ELEMENT);
  }
}

/** The browser refuses to read a file that was moved or changed after it was chosen. */
async function slice(file: Blob, from: number, to: number) {
  try {
    return new Uint8Array(await file.slice(from, to).arrayBuffer());
  } catch {
    throw new ImageError('gone');
  }
}

async function listEntries(file: Blob) {
  const tail = await slice(file, Math.max(0, file.size - 65557), file.size), view = new DataView(tail.buffer);
  let end = tail.length - 22;
  while (end >= 0 && view.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0) throw new ImageError('format');
  const count = view.getUint16(end + 10, true), size = view.getUint32(end + 12, true), offset = view.getUint32(end + 16, true);
  if (offset + size > file.size) throw new ImageError('format');
  const bytes = await slice(file, offset, offset + size), list = new DataView(bytes.buffer), entries = new Map<string, Entry>();
  for (let index = 0, at = 0; index < count; index++) {
    if (at + 46 > size || list.getUint32(at, true) !== 0x02014b50) throw new ImageError('format');
    const name = list.getUint16(at + 28, true);
    entries.set(new TextDecoder().decode(bytes.subarray(at + 46, at + 46 + name)), {
      method: list.getUint16(at + 10, true), crc: list.getUint32(at + 16, true),
      packed: list.getUint32(at + 20, true), size: list.getUint32(at + 24, true), offset: list.getUint32(at + 42, true),
    });
    at += 46 + name + list.getUint16(at + 30, true) + list.getUint16(at + 32, true);
  }
  return entries;
}

async function readEntry(file: Blob, entry: Entry | undefined): Promise<Uint8Array> {
  if (!entry) throw new ImageError('damaged');
  const head = await slice(file, entry.offset, entry.offset + 30);
  if (head.length < 30) throw new ImageError('damaged');
  const view = new DataView(head.buffer);
  if (view.getUint32(0, true) !== 0x04034b50) throw new ImageError('damaged');
  const start = entry.offset + 30 + view.getUint16(26, true) + view.getUint16(28, true);
  const packed = await slice(file, start, start + entry.packed);
  let bytes = packed;
  if (entry.method === 8) {
    try {
      const stream = new Blob([packed]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
      bytes = new Uint8Array(await new Response(stream).arrayBuffer());
    } catch {
      throw new ImageError('damaged');
    }
  } else if (entry.method) throw new ImageError('damaged');
  if (bytes.length !== entry.size || checksum(bytes) !== entry.crc) throw new ImageError('damaged');
  return bytes;
}
