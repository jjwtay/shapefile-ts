/** How many bytes the character that begins with `lead` has, or 0 when none can. */
function lengthOf(lead: number): number {
  if (lead < 0x80) {
    return 1;
  }
  if (lead >= 0xc2 && lead <= 0xdf) {
    return 2;
  }
  if (lead >= 0xe0 && lead <= 0xef) {
    return 3;
  }
  return lead >= 0xf0 && lead <= 0xf4 ? 4 : 0;
}

/**
 * Where the last whole character of UTF-8 ends, when a program cut the text in
 * the middle of one. -1 when the text is not UTF-8.
 */
export function utf8End(bytes: Uint8Array, start: number, end: number): number {
  let at = start;
  while (at < end) {
    const length = lengthOf(bytes[at] ?? 0);
    if (length === 0) {
      return -1;
    }
    for (let i = 1; i < length; i += 1) {
      if (at + i === end) {
        return at;
      }
      if (((bytes[at + i] ?? 0) & 0xc0) !== 0x80) {
        return -1;
      }
    }
    at += length;
  }
  return end;
}
