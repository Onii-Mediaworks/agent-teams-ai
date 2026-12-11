/**
 * Electron IPC passes values by structured clone; JSON would silently lose
 * `undefined`, binary data, dates, maps and sets. These two functions carry them
 * across HTTP. Used by both the server and the browser bridge.
 */
const TAG = '$wire';
const BASE64_CHUNK = 0x8000;

function toBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let offset = 0; offset < bytes.length; offset += BASE64_CHUNK) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + BASE64_CHUNK));
  }
  return btoa(binary);
}

function fromBase64(text: string): Uint8Array {
  return Uint8Array.from(atob(text), (char) => char.charCodeAt(0));
}

export function encodeWire(value: unknown): unknown {
  if (value === undefined) return { [TAG]: 'undefined' };
  if (value === null || typeof value !== 'object') return value;
  if (value instanceof ArrayBuffer) {
    return { [TAG]: 'buffer', data: toBase64(new Uint8Array(value)) };
  }
  if (ArrayBuffer.isView(value)) {
    const view = new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
    return { [TAG]: 'bytes', data: toBase64(view) };
  }
  if (value instanceof Date) return { [TAG]: 'date', data: value.getTime() };
  if (value instanceof Map) return { [TAG]: 'map', data: [...value].map(encodeWire) };
  if (value instanceof Set) return { [TAG]: 'set', data: [...value].map(encodeWire) };
  if (Array.isArray(value)) return value.map(encodeWire);
  const entries = Object.entries(value).map(([key, item]) => [key, encodeWire(item)]);
  // An ordinary object that happens to use the tag key is wrapped, not mistaken for one.
  return Object.hasOwn(value, TAG)
    ? { [TAG]: 'object', data: entries }
    : Object.fromEntries(entries);
}

export function decodeWire(value: unknown): unknown {
  if (value === null || typeof value !== 'object') return value;
  if (Array.isArray(value)) return value.map(decodeWire);
  const record = value as Record<string, unknown>;
  const data = record.data;
  switch (Object.hasOwn(record, TAG) ? record[TAG] : null) {
    case 'undefined':
      return undefined;
    case 'buffer':
      return fromBase64(data as string).buffer;
    case 'bytes':
      return fromBase64(data as string);
    case 'date':
      return new Date(data as number);
    case 'map':
      return new Map((data as unknown[]).map((entry) => decodeWire(entry) as [unknown, unknown]));
    case 'set':
      return new Set((data as unknown[]).map(decodeWire));
    case 'object':
      return Object.fromEntries(
        (data as [string, unknown][]).map(([key, item]) => [key, decodeWire(item)])
      );
    default:
      return Object.fromEntries(
        Object.entries(record).map(([key, item]) => [key, decodeWire(item)])
      );
  }
}
