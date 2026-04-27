import type { GitBootstrapInput } from "./git-bootstrap.js";
import { gitBootstrapSourceCount } from "./git-bootstrap.js";

/**
 * Reads optional default GitHub clone spec from env. Used when POST /runtimes JSON
 * omits `body.git` or only passes modifiers (`ref`, `pullRequest`, `depth`).
 *
 * Use any of: DEFAULT_GITHUB_ISSUE_URL, DEFAULT_GITHUB_REPOSITORY, DEFAULT_GIT_URL.
 * If more than one is set, priority is: **issue URL → repository → URL** (others ignored).
 * Optional: DEFAULT_GITHUB_REF, DEFAULT_GITHUB_PULL_REQUEST, DEFAULT_GIT_DEPTH.
 */
export function readDefaultGitBootstrapFromEnv(): GitBootstrapInput | undefined {
  const url = process.env.DEFAULT_GIT_URL?.trim();
  const repository = process.env.DEFAULT_GITHUB_REPOSITORY?.trim();
  const issueUrl = process.env.DEFAULT_GITHUB_ISSUE_URL?.trim();
  const n = (url ? 1 : 0) + (repository ? 1 : 0) + (issueUrl ? 1 : 0);
  if (n === 0) return undefined;
  if (n > 1) {
    console.warn(
      "[runtime-creator] More than one of DEFAULT_GITHUB_ISSUE_URL, DEFAULT_GITHUB_REPOSITORY, DEFAULT_GIT_URL is set; using precedence: issue URL → repository → full URL.",
    );
  }

  let base: GitBootstrapInput;
  if (issueUrl) {
    base = { issueUrl };
  } else if (repository) {
    base = { repository };
  } else if (url) {
    base = { url };
  } else {
    return undefined;
  }

  const ref = process.env.DEFAULT_GITHUB_REF?.trim();
  if (ref) base.ref = ref;

  const prRaw = process.env.DEFAULT_GITHUB_PULL_REQUEST?.trim();
  if (prRaw !== undefined && prRaw !== "") {
    const pr = parseInt(prRaw, 10);
    if (!Number.isInteger(pr) || pr < 1) {
      throw new Error("invalid_default_github_pull_request_env");
    }
    base.pullRequest = pr;
  }

  const depthRaw = process.env.DEFAULT_GIT_DEPTH?.trim();
  if (depthRaw !== undefined && depthRaw !== "") {
    const d = parseInt(depthRaw, 10);
    if (!Number.isInteger(d) || d < 1) {
      throw new Error("invalid_default_git_depth_env");
    }
    base.depth = d;
  }

  return base;
}

/**
 * Resolves git bootstrap: explicit `url` / `repository` / `issueUrl` in body wins;
 * otherwise env default is used. Body may still supply `ref` / `pullRequest` / `depth`
 * on top of the env default.
 */
export function effectiveGitBootstrap(
  bodyGit: GitBootstrapInput | undefined,
  envDefault: GitBootstrapInput | undefined,
): GitBootstrapInput | undefined {
  if (!bodyGit || typeof bodyGit !== "object") {
    return envDefault;
  }
  const c = gitBootstrapSourceCount(bodyGit);
  if (c > 1) {
    return bodyGit;
  }
  if (c === 1) {
    return bodyGit;
  }
  if (!envDefault) {
    return undefined;
  }
  const merged: GitBootstrapInput = { ...envDefault };
  if (bodyGit.ref !== undefined && bodyGit.ref.trim() !== "") {
    merged.ref = bodyGit.ref.trim();
  }
  if (bodyGit.pullRequest !== undefined) {
    merged.pullRequest = bodyGit.pullRequest;
  }
  if (bodyGit.depth !== undefined) {
    merged.depth = bodyGit.depth;
  }
  return merged;
}
