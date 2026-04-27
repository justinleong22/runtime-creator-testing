import { describe, it, expect, beforeEach, afterEach } from "vitest";
import {
  effectiveGitBootstrap,
  readDefaultGitBootstrapFromEnv,
} from "../src/runtimes/default-git-env.js";

const KEYS = [
  "DEFAULT_GIT_URL",
  "DEFAULT_GITHUB_REPOSITORY",
  "DEFAULT_GITHUB_ISSUE_URL",
  "DEFAULT_GITHUB_REF",
  "DEFAULT_GITHUB_PULL_REQUEST",
  "DEFAULT_GIT_DEPTH",
] as const;

let snapshot: Record<string, string | undefined>;

beforeEach(() => {
  snapshot = {};
  for (const k of KEYS) {
    snapshot[k] = process.env[k];
    delete process.env[k];
  }
});

afterEach(() => {
  for (const k of KEYS) {
    if (snapshot[k] === undefined) delete process.env[k];
    else process.env[k] = snapshot[k];
  }
});

describe("readDefaultGitBootstrapFromEnv", () => {
  it("returns undefined when unset", () => {
    expect(readDefaultGitBootstrapFromEnv()).toBeUndefined();
  });

  it("reads DEFAULT_GITHUB_REPOSITORY and optional ref / PR / depth", () => {
    process.env.DEFAULT_GITHUB_REPOSITORY = "octocat/Hello-World";
    process.env.DEFAULT_GITHUB_REF = "master";
    process.env.DEFAULT_GITHUB_PULL_REQUEST = "3";
    process.env.DEFAULT_GIT_DEPTH = "2";
    expect(readDefaultGitBootstrapFromEnv()).toEqual({
      repository: "octocat/Hello-World",
      ref: "master",
      pullRequest: 3,
      depth: 2,
    });
  });

  it("prefers issue URL when multiple clone sources are set", () => {
    process.env.DEFAULT_GITHUB_REPOSITORY = "a/b";
    process.env.DEFAULT_GIT_URL = "https://github.com/c/d.git";
    process.env.DEFAULT_GITHUB_ISSUE_URL =
      "https://github.com/octocat/Hello-World/issues/1";
    expect(readDefaultGitBootstrapFromEnv()).toEqual({
      issueUrl: "https://github.com/octocat/Hello-World/issues/1",
    });
  });

  it("prefers repository over URL when both set (no issue)", () => {
    process.env.DEFAULT_GITHUB_REPOSITORY = "a/b";
    process.env.DEFAULT_GIT_URL = "https://github.com/c/d.git";
    expect(readDefaultGitBootstrapFromEnv()).toEqual({
      repository: "a/b",
    });
  });

  it("throws on invalid DEFAULT_GITHUB_PULL_REQUEST", () => {
    process.env.DEFAULT_GITHUB_REPOSITORY = "a/b";
    process.env.DEFAULT_GITHUB_PULL_REQUEST = "0";
    expect(() => readDefaultGitBootstrapFromEnv()).toThrow(
      "invalid_default_github_pull_request_env",
    );
  });
});

describe("effectiveGitBootstrap", () => {
  it("uses env when body omits sources", () => {
    const env = { repository: "o/r" as const };
    expect(effectiveGitBootstrap(undefined, env)).toEqual(env);
    expect(effectiveGitBootstrap({}, env)).toEqual(env);
  });

  it("merges ref / pullRequest / depth from body onto env default", () => {
    const env = { repository: "o/r" as const };
    expect(
      effectiveGitBootstrap({ ref: "dev", depth: 5 }, env),
    ).toEqual({
      repository: "o/r",
      ref: "dev",
      depth: 5,
    });
  });

  it("prefers explicit repository in body", () => {
    const env = { repository: "env/env" as const };
    expect(
      effectiveGitBootstrap({ repository: "body/body" }, env),
    ).toEqual({ repository: "body/body" });
  });
});
