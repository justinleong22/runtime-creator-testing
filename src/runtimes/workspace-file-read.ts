import fs from "node:fs/promises";
import path from "node:path";
import { resolvePathUnderRuntimeRoot } from "./workspace-listing.js";

const MAX_READ = 512 * 1024;
/** Basename must match (editable text in playground). */
const READABLE_BASENAME =
  /\.(mjs|js|cjs|json|md|mdx|txt|ts|tsx|jsx|html|htm|css|scss|less|yaml|yml|toml|xml|svg|sh|bash|env|gitignore|dockerignore)$/i;

function isReadableBasename(rel: string): boolean {
  const base = path.basename(rel.trim().replace(/\\/g, "/"));
  return READABLE_BASENAME.test(base);
}

export async function readWorkspaceTextFile(
  runtimeRoot: string,
  rel: string,
): Promise<{ rel: string; content: string }> {
  const norm = rel.trim().replace(/\\/g, "/");
  if (!isReadableBasename(norm)) {
    throw new Error("file_type_not_editable");
  }
  const abs = resolvePathUnderRuntimeRoot(runtimeRoot, norm);
  const st = await fs.stat(abs);
  if (!st.isFile()) {
    throw new Error("not_a_file");
  }
  if (st.size > MAX_READ) {
    throw new Error("file_too_large");
  }
  const content = await fs.readFile(abs, "utf8");
  return { rel: norm, content };
}
