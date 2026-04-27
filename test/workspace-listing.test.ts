import { describe, it, expect } from "vitest";
import {
  resolvePathUnderRuntimeRoot,
} from "../src/runtimes/workspace-listing.js";

describe("resolvePathUnderRuntimeRoot", () => {
  const root = "/data/runtimes/abc";

  it("returns root for empty rel", () => {
    expect(resolvePathUnderRuntimeRoot(root, "")).toBe("/data/runtimes/abc");
    expect(resolvePathUnderRuntimeRoot(root, "  ")).toBe("/data/runtimes/abc");
  });

  it("joins safe relative paths", () => {
    expect(resolvePathUnderRuntimeRoot(root, "src")).toBe(
      "/data/runtimes/abc/src",
    );
  });

  it("rejects escape", () => {
    expect(() => resolvePathUnderRuntimeRoot(root, "../etc/passwd")).toThrow(
      "invalid_file_path",
    );
  });
});
