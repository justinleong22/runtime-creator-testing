/**
 * Relative path under the runtime root for `node <path>`.
 * Each segment must be safe; avoids `..` and shell injection.
 */
const SEG = /^[a-zA-Z0-9][a-zA-Z0-9_.-]*$/;
const RUN_EXT = /\.(mjs|js|cjs)$/i;

export function normalizePlaygroundFilename(input?: string): string {
  const raw = (input?.trim() || "playground.mjs").replace(/\\/g, "/");
  if (!RUN_EXT.test(raw)) {
    throw new Error("invalid_playground_filename");
  }
  const parts = raw.split("/").filter(Boolean);
  if (parts.length === 0 || parts.length > 48) {
    throw new Error("invalid_playground_filename");
  }
  for (const p of parts) {
    if (p === "." || p === "..") throw new Error("invalid_playground_filename");
    if (!SEG.test(p)) throw new Error("invalid_playground_filename");
  }
  return parts.join("/");
}
