import { resolveInstall } from "./install.js";
import { runBinary, type RunBinaryResult } from "./exec.js";

export type InstallRunResult =
  | { ran: false; reason: "no_package_json" }
  | ({ ran: true; command: string; args: string[] } & RunBinaryResult);

/**
 * Run npm/pnpm install in a workspace (blocking). No SSE; use from POST /runtimes auto-install or tests.
 */
export async function runInstallInWorkspace(
  root: string,
  opts?: { timeoutMs?: number; maxOutputBytes?: number },
): Promise<InstallRunResult> {
  const inv = await resolveInstall(root);
  if (!inv) {
    return { ran: false, reason: "no_package_json" };
  }
  const result = await runBinary({
    cwd: root,
    command: inv.command,
    args: inv.args,
    timeoutMs: opts?.timeoutMs ?? 600_000,
    maxOutputBytes: opts?.maxOutputBytes ?? 5 * 1024 * 1024,
  });
  return {
    ran: true,
    command: inv.command,
    args: inv.args,
    ...result,
  };
}

export function summarizeInstallForJson(
  r: InstallRunResult,
  tailChars = 12_000,
): Record<string, unknown> {
  if (!r.ran) {
    return { ran: false, reason: r.reason };
  }
  const tail = (s: string) =>
    s.length <= tailChars ? s : s.slice(-tailChars);
  return {
    ran: true,
    command: r.command,
    args: r.args,
    exitCode: r.exitCode,
    timedOut: r.timedOut,
    truncated: r.truncated,
    stdoutTail: tail(r.stdout),
    stderrTail: tail(r.stderr),
  };
}
