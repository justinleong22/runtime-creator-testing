import { describe, it, expect } from "vitest";
import {
  assertGithubHttpsCloneUrl,
  gitBootstrapSourceCount,
  resolveGithubCloneInput,
} from "../src/runtimes/git-bootstrap.js";

describe("git-bootstrap", () => {
  it("normalizes github clone URLs", () => {
    expect(assertGithubHttpsCloneUrl("https://github.com/octocat/Hello-World.git")).toBe(
      "https://github.com/octocat/Hello-World.git",
    );
    expect(
      assertGithubHttpsCloneUrl("https://www.github.com/octocat/Hello-World.git"),
    ).toBe("https://github.com/octocat/Hello-World.git");
  });

  it("rejects non-github and bad URLs", () => {
    expect(() => assertGithubHttpsCloneUrl("https://evil.com/x/y.git")).toThrow(
      "git_url_host_not_allowed",
    );
    expect(() =>
      assertGithubHttpsCloneUrl("https://github.com/a/b"),
    ).toThrow("invalid_git_url");
    expect(() =>
      assertGithubHttpsCloneUrl("https://user:pass@github.com/a/b.git"),
    ).toThrow("git_url_must_not_embed_credentials");
  });

  it("resolves repository shorthand and issue URLs", () => {
    expect(resolveGithubCloneInput({ repository: "octocat/Hello-World" })).toEqual({
      cloneUrl: "https://github.com/octocat/Hello-World.git",
      issue: undefined,
      ref: undefined,
      pullRequest: undefined,
    });
    expect(
      resolveGithubCloneInput({
        issueUrl: "https://github.com/octocat/Hello-World/issues/99",
      }),
    ).toEqual({
      cloneUrl: "https://github.com/octocat/Hello-World.git",
      issue: { owner: "octocat", repo: "Hello-World", number: 99 },
      ref: undefined,
      pullRequest: undefined,
    });
  });

  it("gitBootstrapSourceCount counts trimmed sources", () => {
    expect(gitBootstrapSourceCount({})).toBe(0);
    expect(gitBootstrapSourceCount({ repository: "a/b" })).toBe(1);
    expect(gitBootstrapSourceCount({ repository: "  ", url: "   " })).toBe(0);
    expect(
      gitBootstrapSourceCount({
        url: "https://github.com/a/b.git",
        repository: "a/b",
      }),
    ).toBe(2);
  });

  it("requires exactly one of url, repository, issueUrl", () => {
    expect(() => resolveGithubCloneInput({})).toThrow(
      "git_spec_requires_exactly_one_of_url_repository_issueUrl",
    );
    expect(() =>
      resolveGithubCloneInput({
        repository: "a/b",
        url: "https://github.com/a/b.git",
      }),
    ).toThrow("git_spec_requires_exactly_one_of_url_repository_issueUrl");
  });
});
