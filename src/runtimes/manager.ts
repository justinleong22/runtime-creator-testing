import fs from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import type { ChildProcess } from "node:child_process";

/** When the runtime was created from a GitHub issue URL (or default env issue). */
export type GithubIssueContext = {
  owner: string;
  repo: string;
  number: number;
  title?: string;
  html_url?: string;
};

export type RuntimeRecord = {
  id: string;
  root: string;
  createdAt: string;
  githubIssue?: GithubIssueContext;
};

const DEFAULT_BASE = path.join(process.cwd(), "data", "runtimes");

export class RuntimeManager {
  private readonly baseDir: string;
  private readonly runtimes = new Map<string, RuntimeRecord>();
  private readonly activeProcesses = new Map<string, ChildProcess>();
  /** Synchronous slot so two exec/install handlers cannot interleave before spawn. */
  private readonly execHeld = new Set<string>();

  constructor(baseDir = process.env.RUNTIME_BASE ?? DEFAULT_BASE) {
    this.baseDir = path.resolve(baseDir);
  }

  getBaseDir(): string {
    return this.baseDir;
  }

  async ensureBase(): Promise<void> {
    await fs.mkdir(this.baseDir, { recursive: true });
  }

  private resolveRuntimeRoot(id: string): string {
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) {
      throw new Error("invalid_runtime_id");
    }
    const root = path.resolve(this.baseDir, id);
    const rel = path.relative(this.baseDir, root);
    if (rel.startsWith("..") || path.isAbsolute(rel)) {
      throw new Error("invalid_runtime_path");
    }
    return root;
  }

  async create(): Promise<RuntimeRecord> {
    await this.ensureBase();
    const id = randomUUID();
    const root = this.resolveRuntimeRoot(id);
    await fs.mkdir(root, { recursive: true });
    const rec: RuntimeRecord = {
      id,
      root,
      createdAt: new Date().toISOString(),
    };
    this.runtimes.set(id, rec);
    return rec;
  }

  get(id: string): RuntimeRecord | undefined {
    return this.runtimes.get(id);
  }

  require(id: string): RuntimeRecord {
    const r = this.runtimes.get(id);
    if (!r) throw new Error("runtime_not_found");
    return r;
  }

  setGithubIssue(id: string, issue: GithubIssueContext): void {
    const r = this.runtimes.get(id);
    if (!r) return;
    r.githubIssue = issue;
  }

  list(): RuntimeRecord[] {
    return [...this.runtimes.values()].sort(
      (a, b) => a.createdAt.localeCompare(b.createdAt),
    );
  }

  beginOp(id: string): void {
    if (this.execHeld.has(id) || this.activeProcesses.has(id)) {
      throw new Error("runtime_busy");
    }
    this.execHeld.add(id);
  }

  endOp(id: string): void {
    this.execHeld.delete(id);
  }

  registerActiveProcess(id: string, proc: ChildProcess): void {
    if (this.activeProcesses.has(id)) {
      throw new Error("runtime_busy");
    }
    this.activeProcesses.set(id, proc);
    proc.once("exit", () => {
      const current = this.activeProcesses.get(id);
      if (current === proc) this.activeProcesses.delete(id);
    });
    proc.once("error", () => {
      const current = this.activeProcesses.get(id);
      if (current === proc) this.activeProcesses.delete(id);
    });
  }

  clearActiveProcess(id: string, proc: ChildProcess): void {
    if (this.activeProcesses.get(id) === proc) {
      this.activeProcesses.delete(id);
    }
  }

  killActive(id: string): void {
    const proc = this.activeProcesses.get(id);
    if (proc) {
      proc.kill("SIGTERM");
      this.activeProcesses.delete(id);
    }
  }

  async delete(id: string): Promise<void> {
    this.execHeld.delete(id);
    this.killActive(id);
    const rec = this.runtimes.get(id);
    if (!rec) throw new Error("runtime_not_found");
    await fs.rm(rec.root, { recursive: true, force: true });
    this.runtimes.delete(id);
  }

  assertPathUnderRuntime(runtimeId: string, candidatePath: string): string {
    const rec = this.require(runtimeId);
    const resolved = path.resolve(candidatePath);
    const rel = path.relative(rec.root, resolved);
    if (rel.startsWith("..") || path.isAbsolute(rel)) {
      throw new Error("cwd_outside_runtime");
    }
    return resolved;
  }
}
