import fs from "node:fs/promises";
import path from "node:path";
import AdmZip from "adm-zip";

export async function writeInlineFiles(
  root: string,
  files: Record<string, string>,
): Promise<void> {
  const resolvedRoot = path.resolve(root);
  for (const [rel, content] of Object.entries(files)) {
    if (rel.includes("\0")) throw new Error("invalid_file_path");
    const dest = path.resolve(resolvedRoot, rel);
    const relToRoot = path.relative(resolvedRoot, dest);
    if (relToRoot.startsWith("..") || path.isAbsolute(relToRoot)) {
      throw new Error("invalid_file_path");
    }
    await fs.mkdir(path.dirname(dest), { recursive: true });
    await fs.writeFile(dest, content, "utf8");
  }
}

function assertZipEntrySafe(root: string, entryName: string): void {
  const normalized = entryName.replace(/\\/g, "/");
  if (normalized.includes("\0")) throw new Error("invalid_zip_entry");
  if (normalized.startsWith("/") || /^[a-zA-Z]:\//.test(normalized)) {
    throw new Error("invalid_zip_entry");
  }
  if (normalized.split("/").some((p) => p === "..")) {
    throw new Error("invalid_zip_entry");
  }
  const dest = path.resolve(root, normalized);
  const rel = path.relative(path.resolve(root), dest);
  if (rel.startsWith("..") || path.isAbsolute(rel)) {
    throw new Error("invalid_zip_entry");
  }
}

export async function extractZipToRuntime(
  root: string,
  zipBuffer: Buffer,
): Promise<void> {
  const resolvedRoot = path.resolve(root);
  const zip = new AdmZip(zipBuffer);
  for (const entry of zip.getEntries()) {
    assertZipEntrySafe(resolvedRoot, entry.entryName);
  }
  zip.extractAllTo(resolvedRoot, true);
}
