import type { ReadRange } from "../../src/index.js";

/** A function that reads ranges of `bytes`, and what was asked of it. */
export function counted(bytes: Uint8Array): {
  readonly read: ReadRange;
  readonly asked: { requests: number; bytes: number };
} {
  const asked = { requests: 0, bytes: 0 };
  return {
    asked,
    read: async (offset, length) => {
      const part = bytes.slice(offset, offset + length);
      asked.requests += 1;
      asked.bytes += part.length;
      return part;
    },
  };
}

/** All that an iterable gives. */
export async function all<T>(iterable: AsyncIterable<T>): Promise<T[]> {
  const items: T[] = [];
  for await (const item of iterable) {
    items.push(item);
  }
  return items;
}
