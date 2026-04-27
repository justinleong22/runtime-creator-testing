import { describe, it, expect } from "vitest";
import { normalizePlaygroundFilename } from "../src/runtimes/playground-filename.js";

describe("normalizePlaygroundFilename", () => {
  it("defaults to playground.mjs", () => {
    expect(normalizePlaygroundFilename()).toBe("playground.mjs");
    expect(normalizePlaygroundFilename("  ")).toBe("playground.mjs");
  });

  it("allows nested .mjs paths", () => {
    expect(normalizePlaygroundFilename("src/index.mjs")).toBe("src/index.mjs");
  });

  it("rejects bad segments or extensions", () => {
    expect(() => normalizePlaygroundFilename("../x.mjs")).toThrow(
      "invalid_playground_filename",
    );
    expect(() => normalizePlaygroundFilename("src/../x.mjs")).toThrow(
      "invalid_playground_filename",
    );
    expect(() => normalizePlaygroundFilename("x.ts")).toThrow(
      "invalid_playground_filename",
    );
  });
});
