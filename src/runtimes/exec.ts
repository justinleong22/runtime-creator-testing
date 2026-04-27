import { spawn, type ChildProcess } from "node:child_process";
import { verifyOutput, type ExpectSpec } from "./verify.js";

const DEFAULT_MAX_OUTPUT_BYTES = 5 * 1024 * 1024;

function appendCapped(
  buf: string,
  chunk: string,
  maxBytes: number,
): { next: string; truncated: boolean } {
  const enc = new TextEncoder();
  const current = enc.encode(buf).byteLength;
  const add = enc.encode(chunk).byteLength;
  if (current + add <= maxBytes) {
    return { next: buf + chunk, truncated: false };
  }
  const remain = maxBytes - current;
  if (remain <= 0) return { next: buf, truncated: true };
  let cut = chunk;
  while (enc.encode(cut).byteLength > remain && cut.length > 0) {
    cut = cut.slice(0, -1);
  }
  return { next: buf + cut, truncated: true };
}

export type RunShellResult = {
  stdout: string;
  stderr: string;
  exitCode: number | null;
  timedOut: boolean;
  truncated: boolean;
};

export async function runShellCommand(opts: {
  cwd: string;
  command: string;
  env?: Record<string, string>;
  timeoutMs?: number;
  maxOutputBytes?: number;
  onStdoutChunk?: (chunk: string) => void;
  onStderrChunk?: (chunk: string) => void;
  onChild?: (child: ChildProcess) => void;
}): Promise<RunShellResult> {
  const {
    cwd,
    command,
    env,
    timeoutMs = 300_000,
    maxOutputBytes = DEFAULT_MAX_OUTPUT_BYTES,
    onStdoutChunk,
    onStderrChunk,
    onChild,
  } = opts;

  const isWin = process.platform === "win32";
  const child = isWin
    ? spawn("cmd.exe", ["/d", "/s", "/c", command], {
        cwd,
        env: { ...process.env, ...env, PWD: cwd } as NodeJS.ProcessEnv,
        stdio: ["ignore", "pipe", "pipe"],
      })
    : spawn("sh", ["-c", command], {
        cwd,
        env: { ...process.env, ...env } as NodeJS.ProcessEnv,
        stdio: ["ignore", "pipe", "pipe"],
      });

  onChild?.(child);

  let stdout = "";
  let stderr = "";
  let stdoutTrunc = false;
  let stderrTrunc = false;

  const capStdout = (prev: string, add: string) =>
    appendCapped(prev, add, maxOutputBytes);
  const capStderr = (prev: string, add: string) =>
    appendCapped(prev, add, maxOutputBytes);

  let timedOut = false;
  const timer =
    timeoutMs > 0
      ? setTimeout(() => {
          timedOut = true;
          child.kill("SIGTERM");
        }, timeoutMs)
      : null;

  const onOut = (chunk: string) => {
    onStdoutChunk?.(chunk);
    const r = capStdout(stdout, chunk);
    stdout = r.next;
    if (r.truncated) stdoutTrunc = true;
  };
  const onErr = (chunk: string) => {
    onStderrChunk?.(chunk);
    const r = capStderr(stderr, chunk);
    stderr = r.next;
    if (r.truncated) stderrTrunc = true;
  };

  child.stdout?.setEncoding("utf8");
  child.stderr?.setEncoding("utf8");

  const end = new Promise<number | null>((resolve) => {
    child.once("exit", (code) => resolve(code));
    child.once("error", () => resolve(null));
  });

  const drainOut = (async () => {
    if (!child.stdout) return;
    for await (const chunk of child.stdout) {
      const s = typeof chunk === "string" ? chunk : chunk.toString("utf8");
      onOut(s);
    }
  })();

  const drainErr = (async () => {
    if (!child.stderr) return;
    for await (const chunk of child.stderr) {
      const s = typeof chunk === "string" ? chunk : chunk.toString("utf8");
      onErr(s);
    }
  })();

  await Promise.all([drainOut, drainErr]);
  const exitCode = await end;
  if (timer) clearTimeout(timer);

  return {
    stdout,
    stderr,
    exitCode,
    timedOut,
    truncated: stdoutTrunc || stderrTrunc,
  };
}

export type RunBinaryResult = RunShellResult;

export async function runBinary(opts: {
  cwd: string;
  command: string;
  args: string[];
  env?: Record<string, string>;
  timeoutMs?: number;
  maxOutputBytes?: number;
  onStdoutChunk?: (chunk: string) => void;
  onStderrChunk?: (chunk: string) => void;
  onChild?: (child: ChildProcess) => void;
}): Promise<RunBinaryResult> {
  const {
    cwd,
    command,
    args,
    env,
    timeoutMs = 600_000,
    maxOutputBytes = DEFAULT_MAX_OUTPUT_BYTES,
    onStdoutChunk,
    onStderrChunk,
    onChild,
  } = opts;

  const child = spawn(command, args, {
    cwd,
    env: { ...process.env, ...env } as NodeJS.ProcessEnv,
    stdio: ["ignore", "pipe", "pipe"],
  });

  onChild?.(child);

  let stdout = "";
  let stderr = "";
  let stdoutTrunc = false;
  let stderrTrunc = false;

  const capStdout = (prev: string, add: string) =>
    appendCapped(prev, add, maxOutputBytes);
  const capStderr = (prev: string, add: string) =>
    appendCapped(prev, add, maxOutputBytes);

  let timedOut = false;
  const timer =
    timeoutMs > 0
      ? setTimeout(() => {
          timedOut = true;
          child.kill("SIGTERM");
        }, timeoutMs)
      : null;

  const onOut = (chunk: string) => {
    onStdoutChunk?.(chunk);
    const r = capStdout(stdout, chunk);
    stdout = r.next;
    if (r.truncated) stdoutTrunc = true;
  };
  const onErr = (chunk: string) => {
    onStderrChunk?.(chunk);
    const r = capStderr(stderr, chunk);
    stderr = r.next;
    if (r.truncated) stderrTrunc = true;
  };

  child.stdout?.setEncoding("utf8");
  child.stderr?.setEncoding("utf8");

  const end = new Promise<number | null>((resolve) => {
    child.once("exit", (code) => resolve(code));
    child.once("error", () => resolve(null));
  });

  const drainOut = (async () => {
    if (!child.stdout) return;
    for await (const chunk of child.stdout) {
      const s = typeof chunk === "string" ? chunk : chunk.toString("utf8");
      onOut(s);
    }
  })();

  const drainErr = (async () => {
    if (!child.stderr) return;
    for await (const chunk of child.stderr) {
      const s = typeof chunk === "string" ? chunk : chunk.toString("utf8");
      onErr(s);
    }
  })();

  await Promise.all([drainOut, drainErr]);
  const exitCode = await end;
  if (timer) clearTimeout(timer);

  return {
    stdout,
    stderr,
    exitCode,
    timedOut,
    truncated: stdoutTrunc || stderrTrunc,
  };
}

export function verifyExec(opts: {
  exitCode: number | null;
  stdout: string;
  stderr: string;
  expect?: ExpectSpec;
}): { verified: boolean; failures: string[] } {
  return verifyOutput(opts);
}
