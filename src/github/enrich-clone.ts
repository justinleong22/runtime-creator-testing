import type { ResolvedGithubClone } from "../runtimes/git-bootstrap.js";
import { githubGetJson } from "./rest-client.js";

export type GithubRepoApiSummary = {
  name: string;
  full_name: string;
  description: string | null;
};

export type GithubIssueApiSummary = {
  number: number;
  title: string;
  state: string;
  html_url: string;
  /** First ~800 chars of body (for repro context). */
  bodyPreview?: string;
};

export type GithubPullApiSummary = {
  number: number;
  title: string;
  state: string;
  html_url: string;
  draft: boolean;
  merged: boolean;
};

export type GithubApiEnrichment = {
  defaultBranch?: string;
  repo?: GithubRepoApiSummary;
  issueDetail?: GithubIssueApiSummary;
  pullRequestDetail?: GithubPullApiSummary;
};

type RepoResponse = {
  name: string;
  full_name: string;
  description: string | null;
  default_branch: string;
};

type IssueResponse = {
  title: string;
  state: string;
  html_url: string;
  body: string | null;
};

type PullResponse = {
  title: string;
  state: string;
  html_url: string;
  draft: boolean;
  merged_at: string | null;
};

export function ownerRepoFromResolved(
  resolved: ResolvedGithubClone,
): { owner: string; repo: string } | null {
  if (resolved.issue) {
    return { owner: resolved.issue.owner, repo: resolved.issue.repo };
  }
  try {
    const u = new URL(resolved.cloneUrl);
    const parts = u.pathname.replace(/\/$/, "").split("/").filter(Boolean);
    if (parts.length !== 2 || !parts[1].toLowerCase().endsWith(".git")) {
      return null;
    }
    return { owner: parts[0], repo: parts[1].replace(/\.git$/i, "") };
  } catch {
    return null;
  }
}

/**
 * Best-effort GitHub REST metadata (does not throw). Uses GITHUB_TOKEN / GH_TOKEN when set.
 */
export async function enrichGithubCloneMeta(
  resolved: ResolvedGithubClone,
): Promise<GithubApiEnrichment> {
  const token = process.env.GITHUB_TOKEN ?? process.env.GH_TOKEN;
  const pair = ownerRepoFromResolved(resolved);
  if (!pair) return {};

  const { owner, repo } = pair;
  const enc = (s: string) => encodeURIComponent(s);
  const out: GithubApiEnrichment = {};

  try {
    const r = await githubGetJson<RepoResponse>(
      `/repos/${enc(owner)}/${enc(repo)}`,
      token,
    );
    out.defaultBranch = r.default_branch;
    out.repo = {
      name: r.name,
      full_name: r.full_name,
      description: r.description,
    };
  } catch {
    /* public rate limit or network — clone still succeeded */
  }

  if (resolved.issue) {
    try {
      const i = await githubGetJson<IssueResponse>(
        `/repos/${enc(owner)}/${enc(repo)}/issues/${resolved.issue.number}`,
        token,
      );
      out.issueDetail = {
        number: resolved.issue.number,
        title: i.title,
        state: i.state,
        html_url: i.html_url,
        bodyPreview:
          typeof i.body === "string" && i.body.length > 0
            ? i.body.slice(0, 800)
            : undefined,
      };
    } catch {
      /* missing scope, private issue, etc. */
    }
  }

  if (resolved.pullRequest != null) {
    try {
      const p = await githubGetJson<PullResponse>(
        `/repos/${enc(owner)}/${enc(repo)}/pulls/${resolved.pullRequest}`,
        token,
      );
      out.pullRequestDetail = {
        number: resolved.pullRequest,
        title: p.title,
        state: p.state,
        html_url: p.html_url,
        draft: Boolean(p.draft),
        merged: p.merged_at != null,
      };
    } catch {
      /* same */
    }
  }

  return out;
}
