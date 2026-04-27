import fs from "node:fs/promises";
import path from "node:path";

async function fileExists(p: string): Promise<boolean> {
  try {
    await fs.access(p);
    return true;
  } catch {
    return false;
  }
}

export type InstallInvocation = {
  command: string;
  args: string[];
};

/**
 * Resolve install command for a Node workspace.
 * pnpm-lock.yaml → pnpm install --frozen-lockfile
 * package-lock.json → npm ci
 * else with package.json → npm install
 */
export async function resolveInstall(
  root: string,
): Promise<InstallInvocation | null> {
  const pkg = path.join(root, "package.json");
  if (!(await fileExists(pkg))) return null;
  const pnpmLock = path.join(root, "pnpm-lock.yaml");
  const npmLock = path.join(root, "package-lock.json");
  if (await fileExists(pnpmLock)) {
    return { command: "pnpm", args: ["install", "--frozen-lockfile"] };
  }
  if (await fileExists(npmLock)) {
    return { command: "npm", args: ["ci"] };
  }
  return { command: "npm", args: ["install"] };
}
