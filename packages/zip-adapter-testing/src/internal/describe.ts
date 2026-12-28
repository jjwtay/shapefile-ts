import type { ZipAdapter, ZipEntry } from "@shapefile-ts/parser";
import { describe, expect, it } from "vitest";

import { describeLimits } from "./describe-limits.js";
import { SAMPLE_FILES, sampleArchive } from "./sample.js";

const paths = (entries: readonly ZipEntry[]): string[] => entries.map((entry) => entry.path);

/**
 * Declares the tests every zip adapter must pass, as a Vitest suite.
 *
 * @param name - What the suite is called, usually the name of the adapter.
 * @param adapter - The adapter to test.
 */
export function describeZipAdapter(name: string, adapter: ZipAdapter): void {
  describe(`${name} reading an archive`, () => {
    it("lists every file in archive order, without the folders", async () => {
      const entries = await adapter.read(sampleArchive());
      expect(paths(entries)).toEqual(SAMPLE_FILES.map(([path]) => path));
    });

    it("reads each file exactly: stored, compressed and empty", async () => {
      const entries = await adapter.read(sampleArchive());
      for (const [index, [path, content]] of SAMPLE_FILES.entries()) {
        const bytes = await entries[index]?.bytes();
        expect(bytes, path).toBeInstanceOf(Uint8Array);
        expect([...(bytes ?? [])], path).toEqual([...content]);
      }
    });

    it("reads files in any order, and one file more than once", async () => {
      const entries = await adapter.read(sampleArchive());
      const last = entries.at(-1);
      const first = entries[0];
      expect((await last?.bytes())?.length).toBe(SAMPLE_FILES.at(-1)?.[1].length);
      expect((await first?.bytes())?.length).toBe(SAMPLE_FILES[0]?.[1].length);
      expect(await last?.bytes()).toEqual(await last?.bytes());
    });

    it("reads an archive that sits in the middle of a larger buffer", async () => {
      const archive = sampleArchive();
      const larger = new Uint8Array(archive.length + 64).fill(0x41);
      larger.set(archive, 24);
      const entries = await adapter.read(larger.subarray(24, 24 + archive.length));
      expect(paths(entries)).toEqual(SAMPLE_FILES.map(([path]) => path));
      expect([...((await entries[1]?.bytes()) ?? [])]).toEqual([...(SAMPLE_FILES[1]?.[1] ?? [])]);
    });

    it("rejects data that is not a zip archive", async () => {
      const text = new TextEncoder().encode("This is not an archive, however long it may be");
      await expect(adapter.read(text)).rejects.toThrow();
      await expect(adapter.read(new Uint8Array(0))).rejects.toThrow();
    });
  });

  describeLimits(name, adapter);
}
