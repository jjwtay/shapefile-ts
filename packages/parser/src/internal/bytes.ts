/**
 * The bytes of a file, without a copy. Always a plain `Uint8Array`: the `slice`
 * of a `Buffer` of Node.js gives the same memory and not a copy.
 */
export function bytesOf(data: Uint8Array | ArrayBufferLike): Uint8Array {
  return data instanceof Uint8Array
    ? new Uint8Array(data.buffer, data.byteOffset, data.byteLength)
    : new Uint8Array(data);
}

/** A view of the same bytes. */
export function viewOf(bytes: Uint8Array): DataView {
  return new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
}
