import { describe, expect, it } from "vitest";

import { dockerArguments } from "../test-browser-docker.ts";

describe("dockerArguments", () => {
  it("takes the image of the installed Playwright, and passes arguments on to Vitest", () => {
    const more = ["--project", "webkit"];
    const all = dockerArguments("1.2.3", { root: "/repo", user: "1000:1000", more });
    expect(all).toContain("mcr.microsoft.com/playwright:v1.2.3-noble");
    expect(all).toContain("/repo:/work");
    expect(all.slice(-2)).toEqual(more);
  });
});
