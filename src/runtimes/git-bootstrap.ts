import { Buffer } from "node:buffer";
import { spawn } from "node:child_process";

export type GitBootstrapInput = {
  /** Full HTTPS clone URL (github.com only). */
  url?: string;
  /** Shorthand `owner/repo` → `https://github.com/owner/repo.git` */
  repository?: string;
  /** `https://github.com/owner/repo/issues/42` — clones repo; issue # echoed in response. */
  issueUrl?: string;
  /** Remote branch or tag (not used together with pullRequest for clone; PR wins). */
  ref?: string;
  /** GitHub pull request number; fetches `pull/N/head` after shallow clone. */
  pullRequest?: number;
  /** Shallow clone depth (default 1). */
  depth?: number;
};

export type ResolvedGithubClone = {
  cloneUrl: string;
  issue?: { owner: string; repo: string; number: number };
  ref?: string;
  pullRequest?: number;
};

const REPO_SHORTHAND = /^[\w.-]+\/[\w.-]+$/;
const ISSUE_URL =
  /^https:\/\/github\.com\/([\w.-]+)\/([\w.-]+)\/issues\/(\d+)\/?$/i;

/** Count of clone sources set among `url`, `repository`, `issueUrl` (trimmed). */
export function gitBootstrapSourceCount(input: GitBootstrapInput): number {
  const u = input.url?.trim();
  const r = input.repository?.trim();
  const i = input.issueUrl?.trim();
  return (u ? 1 : 0) + (r ? 1 : 0) + (i ? 1 : 0);
}

function assertSafeRef(ref: string): void {
  if (!/^[\w./-]+$/.test(ref) || ref.includes("..")) {
    throw new Error("invalid_git_ref");
  }
}

/** Allow only github.com HTTPS URLs for cloning. */
export function assertGithubHttpsCloneUrl(raw: string): string {
  let u: URL;
  try {
    u = new URL(raw.trim());
  } catch {
    throw new Error("invalid_git_url");
  }
  if (u.protocol !== "https:") {
    throw new Error("invalid_git_url");
  }
  const host = u.hostname.toLowerCase();
  if (host !== "github.com" && host !== "www.github.com") {
    throw new Error("git_url_host_not_allowed");
  }
  if (u.username || u.password) {
    throw new Error("git_url_must_not_embed_credentials");
  }
  const segments = u.pathname.replace(/\/$/, "").split("/").filter(Boolean);
  if (segments.length !== 2 || !segments[1].toLowerCase().endsWith(".git")) {
    throw new Error("invalid_git_url");
  }
  const org = segments[0];
  const repoDotGit = segments[1];
  if (org === ".." || repoDotGit.includes("..")) {
    throw new Error("invalid_git_url");
  }
  if (!/^[\w.-]+$/i.test(org) || !/^[\w.-]+\.git$/i.test(repoDotGit)) {
    throw new Error("invalid_git_url");
  }
  u.hostname = host === "www.github.com" ? "github.com" : host;
  return u.toString();
}

export function resolveGithubCloneInput(
  input: GitBootstrapInput,
): ResolvedGithubClone {
  const n = [
    input.url ? 1 : 0,
    input.repository ? 1 : 0,
    input.issueUrl ? 1 : 0,
  ].reduce((a, b) => a + b, 0);
  if (n !== 1) {
    throw new Error("git_spec_requires_exactly_one_of_url_repository_issueUrl");
  }

  let cloneUrl: string;
  let issue: ResolvedGithubClone["issue"];

  if (input.issueUrl) {
    const m = input.issueUrl.trim().match(ISSUE_URL);
    if (!m) {
      throw new Error("invalid_github_issue_url");
    }
    const owner = m[1];
    const repo = m[2];
    const num = Number(m[3]);
    cloneUrl = `https://github.com/${owner}/${repo}.git`;
    assertGithubHttpsCloneUrl(cloneUrl);
    issue = { owner, repo, number: num };
  } else if (input.repository) {
    const r = input.repository.trim();
    if (!REPO_SHORTHAND.test(r)) {
      throw new Error("invalid_github_repository_shorthand");
    }
    cloneUrl = `https://github.com/${r}.git`;
    assertGithubHttpsCloneUrl(cloneUrl);
  } else if (input.url) {
    cloneUrl = assertGithubHttpsCloneUrl(input.url.trim());
  } else {
    throw new Error("invalid_git_spec");
  }

  if (input.ref !== undefined && input.ref !== "") {
    assertSafeRef(input.ref.trim());
  }
  if (
    input.pullRequest !== undefined &&
    (!Number.isInteger(input.pullRequest) || input.pullRequest < 1)
  ) {
    throw new Error("invalid_pull_request_number");
  }

  return {
    cloneUrl,
    issue,
    ref: input.ref?.trim() || undefined,
    pullRequest: input.pullRequest,
  };
}

function gitPrefixArgs(token: string | undefined): string[] {
  if (!token) return [];
  if (token.includes("\r") || token.includes("\n")) {
    throw new Error("invalid_github_token");
  }
  const basic = Buffer.from(`x-access-token:${token}`, "utf8").toString(
    "base64",
  );
  return ["-c", `http.extraheader=AUTHORIZATION: basic ${basic}`];
}

async function runGit(
  cwd: string,
  token: string | undefined,
  args: string[],
  timeoutMs = 300_000,
): Promise<{ code: number | null; stderr: string }> {
  const prefix = gitPrefixArgs(token);
  return new Promise((resolve, reject) => {
    const child = spawn("git", [...prefix, ...args], {
      cwd,
      env: {
        ...process.env,
        GIT_TERMINAL_PROMPT: "0",
      },
      stdio: ["ignore", "ignore", "pipe"],
    });
    let stderr = "";
    let settled = false;
    const t = setTimeout(() => {
      child.kill("SIGTERM");
    }, timeoutMs);
    const finish = (fn: () => void) => {
      if (settled) return;
      settled = true;
      clearTimeout(t);
      fn();
    };
    child.stderr?.setEncoding("utf8");
    child.stderr?.on("data", (c: string) => {
      stderr += c;
    });
    child.once("error", (e: NodeJS.ErrnoException) => {
      finish(() => {
        if (e.code === "ENOENT") {
          reject(new Error("git_not_found"));
          return;
        }
        reject(e);
      });
    });
    child.once("exit", (code) => {
      finish(() => resolve({ code, stderr }));
    });
  });
}

function requireGitOk(
  label: string,
  res: { code: number | null; stderr: string },
): void {
  if (res.code !== 0) {
    const tail = res.stderr.trim().slice(-2000);
    throw new Error(`git_${label}_failed:${tail || "exit " + String(res.code)}`);
  }
}

/**
 * Shallow clone into an empty directory (`cwd` should be the runtime root).
 * Uses `GITHUB_TOKEN` or `GH_TOKEN` when set (HTTPS Bearer to github.com).
 */
export async function cloneGithubIntoRuntime(
  cwd: string,
  input: GitBootstrapInput,
): Promise<ResolvedGithubClone> {
  const resolved = resolveGithubCloneInput(input);
  const depth = input.depth && input.depth > 0 ? Math.min(input.depth, 100) : 1;
  const token = process.env.GITHUB_TOKEN ?? process.env.GH_TOKEN;

  if (resolved.pullRequest !== undefined) {
    const r = await runGit(cwd, token, [
      "clone",
      "--depth",
      String(depth),
      resolved.cloneUrl,
      ".",
    ]);
    requireGitOk("clone", r);
    const prBranch = "__rtc_pr_head";
    const fetchRes = await runGit(cwd, token, [
      "fetch",
      "origin",
      `pull/${resolved.pullRequest}/head:${prBranch}`,
      "--depth",
      String(depth),
    ]);
    requireGitOk("fetch_pr", fetchRes);
    const co = await runGit(cwd, token, ["checkout", prBranch]);
    requireGitOk("checkout_pr", co);
    return resolved;
  }

  const args = ["clone", "--depth", String(depth)];
  if (resolved.ref) {
    args.push("--branch", resolved.ref);
  }
  args.push(resolved.cloneUrl, ".");
  const r = await runGit(cwd, token, args);
  requireGitOk("clone", r);
  return resolved;
}
