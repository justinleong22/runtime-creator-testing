import fs from "node:fs/promises";
import path from "node:path";

/** Resolve `rel` (relative path segments) under `runtimeRoot`; empty `rel` → root. */
export function resolvePathUnderRuntimeRoot(
  runtimeRoot: string,
  rel: string,
): string {
  const root = path.resolve(runtimeRoot);
  const t = rel.trim();
  if (!t) return root;
  const dest = path.resolve(root, t);
  const relTo = path.relative(root, dest);
  if (relTo.startsWith("..") || path.isAbsolute(relTo)) {
    throw new Error("invalid_file_path");
  }
  return dest;
}

export type ListingEntry = { name: string; type: "file" | "dir" };

export async function listDirectoryEntries(
  absDir: string,
  maxEntries: number,
): Promise<ListingEntry[]> {
  const dirents = await fs.readdir(absDir, { withFileTypes: true });
  const entries: ListingEntry[] = [];
  for (const d of dirents) {
    if (d.name === "." || d.name === "..") continue;
    entries.push({
      name: d.name,
      type: d.isDirectory() ? "dir" : "file",
    });
  }
  entries.sort((a, b) => {
    if (a.type !== b.type) return a.type === "dir" ? -1 : 1;
    return a.name.localeCompare(b.name);
  });
  return entries.slice(0, maxEntries);
}
