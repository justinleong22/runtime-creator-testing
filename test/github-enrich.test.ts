import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import {
  ownerRepoFromResolved,
  enrichGithubCloneMeta,
} from "../src/github/enrich-clone.js";
import type { ResolvedGithubClone } from "../src/runtimes/git-bootstrap.js";

function urlKey(input: RequestInfo | URL): string {
  if (typeof input === "string") return input;
  if (input instanceof URL) return input.href;
  return input.url;
}

describe("github enrich-clone", () => {
  it("ownerRepoFromResolved uses issue or parses cloneUrl", () => {
    expect(
      ownerRepoFromResolved({
        cloneUrl: "https://github.com/foo/bar.git",
        issue: { owner: "a", repo: "b", number: 1 },
      }),
    ).toEqual({ owner: "a", repo: "b" });
    expect(
      ownerRepoFromResolved({
        cloneUrl: "https://github.com/octocat/Hello-World.git",
      }),
    ).toEqual({ owner: "octocat", repo: "Hello-World" });
  });

  describe("enrichGithubCloneMeta with mocked fetch", () => {
    beforeEach(() => {
      vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
        const u = urlKey(input);
        if (u.includes("/repos/o/r") && !u.includes("/issues/") && !u.includes("/pulls/")) {
          return new Response(
            JSON.stringify({
              name: "r",
              full_name: "o/r",
              description: "d",
              default_branch: "develop",
            }),
            { status: 200, headers: { "content-type": "application/json" } },
          );
        }
        if (u.includes("/repos/o/r/issues/5")) {
          return new Response(
            JSON.stringify({
              title: "Bug",
              state: "open",
              html_url: "https://github.com/o/r/issues/5",
              body: "steps to repro",
            }),
            { status: 200, headers: { "content-type": "application/json" } },
          );
        }
        if (u.includes("/repos/o/r/pulls/9")) {
          return new Response(
            JSON.stringify({
              title: "Fix",
              state: "open",
              html_url: "https://github.com/o/r/pull/9",
              draft: false,
              merged_at: null,
            }),
            { status: 200, headers: { "content-type": "application/json" } },
          );
        }
        return new Response("not found", { status: 404 });
      });
    });
    afterEach(() => {
      vi.restoreAllMocks();
    });

    it("fetches repo + issue when issue is present", async () => {
      const resolved: ResolvedGithubClone = {
        cloneUrl: "https://github.com/o/r.git",
        issue: { owner: "o", repo: "r", number: 5 },
      };
      const out = await enrichGithubCloneMeta(resolved);
      expect(out.defaultBranch).toBe("develop");
      expect(out.repo?.full_name).toBe("o/r");
      expect(out.issueDetail?.title).toBe("Bug");
      expect(out.issueDetail?.bodyPreview).toContain("repro");
    });

    it("fetches repo + PR when pullRequest is set", async () => {
      const resolved: ResolvedGithubClone = {
        cloneUrl: "https://github.com/o/r.git",
        pullRequest: 9,
      };
      const out = await enrichGithubCloneMeta(resolved);
      expect(out.defaultBranch).toBe("develop");
      expect(out.pullRequestDetail?.title).toBe("Fix");
      expect(out.pullRequestDetail?.merged).toBe(false);
    });
  });
});
