import { viewOf } from "./bytes.js";
import type { Read } from "./range.js";
import type { Signal } from "../open-types.js";

/** Which file the memos are in: that of dBase, or that of FoxPro. */
export type MemoFormat = "dbt" | "fpt";

/** What is at the place of a memo: its text, or why there is none. */
export type Memo = Uint8Array | "notThere" | "notText";

/** The version of a `.dbf` whose memos are those of dBase III. */
const DBASE_3 = 0x83;
const BLOCK_BYTES = 512;
const MEMO_HEADER_BYTES = 8;
/** Read at once: most memos are shorter, and need no second request. */
const FIRST_BYTES = 4096;
const END_OF_MEMO = 0x1a;
/** What a memo of dBase IV begins with. */
const DBASE_4 = 0xffff_0800;
const TEXT = 1;

/** Asks for a part of the file, and gets it. So the same steps work with and without waiting. */
type Steps<T> = Generator<readonly [offset: number, length: number], T, Uint8Array>;

function* blockBytes(format: MemoFormat, version: number): Steps<number> {
  if (format === "dbt" && version === DBASE_3) {
    return BLOCK_BYTES;
  }
  const header = viewOf(yield [0, 24]);
  if (header.byteLength < 24) {
    return BLOCK_BYTES;
  }
  return (format === "fpt" ? header.getUint16(6) : header.getUint16(20, true)) || BLOCK_BYTES;
}

/** The memo with a header, which has its length. */
function* withLength(first: Uint8Array, at: number, length: number): Steps<Memo> {
  const end = MEMO_HEADER_BYTES + length;
  if (end <= first.length) {
    return first.subarray(MEMO_HEADER_BYTES, end);
  }
  const bytes = yield [at + MEMO_HEADER_BYTES, length];
  return bytes.length < length ? "notThere" : bytes;
}

/** The memo of dBase III, which goes on until a mark. */
function* untilMark(first: Uint8Array, at: number): Steps<Memo> {
  let bytes = first;
  let end = bytes.indexOf(END_OF_MEMO);
  for (let length = FIRST_BYTES * 4; end === -1 && bytes.length * 4 >= length; length *= 4) {
    bytes = yield [at, length];
    end = bytes.indexOf(END_OF_MEMO);
  }
  return end === -1 ? bytes : bytes.subarray(0, end);
}

function* memoAt(format: MemoFormat, at: number): Steps<Memo> {
  const first = yield [at, FIRST_BYTES];
  if (first.length === 0) {
    return "notThere";
  }
  const view = viewOf(first);
  const hasHeader = first.length >= MEMO_HEADER_BYTES;
  if (format === "fpt") {
    if (!hasHeader) {
      return "notThere";
    }
    return view.getUint32(0) === TEXT ? yield* withLength(first, at, view.getUint32(4)) : "notText";
  }
  if (hasHeader && view.getUint32(0) === DBASE_4) {
    const length = view.getUint32(4, true);
    return length < MEMO_HEADER_BYTES
      ? "notThere"
      : yield* withLength(first, at, length - MEMO_HEADER_BYTES);
  }
  return yield* untilMark(first, at);
}

function runNow<T>(steps: Steps<T>, bytes: Uint8Array): T {
  let step = steps.next();
  while (step.done !== true) {
    const [offset, length] = step.value;
    step = steps.next(bytes.subarray(offset, offset + length));
  }
  return step.value;
}

async function run<T>(steps: Steps<T>, read: Read, signal: Signal | null): Promise<T> {
  let step = steps.next();
  while (step.done !== true) {
    const [offset, length] = step.value;
    step = steps.next(await read(offset, length, signal));
  }
  return step.value;
}

/** Gives the memo in a block. */
export type FindMemo = (block: number) => Memo;

/** Finds memos in the bytes of their file. `version` is the first byte of the `.dbf`. */
export function memosIn(bytes: Uint8Array, format: MemoFormat, version: number): FindMemo {
  const size = runNow(blockBytes(format, version), bytes);
  return (block) => runNow(memoAt(format, block * size), bytes);
}

/** Reads memos from a file that is not in memory. */
export function memoReader(read: Read, format: MemoFormat, version: number) {
  let size: number | undefined;
  return async (blocks: readonly number[], signal: Signal | null): Promise<FindMemo> => {
    const found = new Map<number, Memo>();
    if (blocks.length > 0) {
      size ??= await run(blockBytes(format, version), read, signal);
    }
    const unread = [...new Set(blocks)].toReversed();
    const readNext = async (): Promise<void> => {
      for (let block = unread.pop(); block !== undefined; block = unread.pop()) {
        const at = block * (size ?? BLOCK_BYTES);
        found.set(block, await run(memoAt(format, at), read, signal));
      }
    };
    // Four at a time.
    await Promise.all([readNext(), readNext(), readNext(), readNext()]);
    return (block) => found.get(block) ?? "notThere";
  };
}
