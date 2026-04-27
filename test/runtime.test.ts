import { mkdtempSync, rmSync } from "node:fs";
import { readdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { buildServer } from "../src/app.js";
import { parseSseEvents } from "./parse-sse.js";

describe("runtime API", () => {
  let base: string;
  let app: Awaited<ReturnType<typeof buildServer>>["app"];
  let manager: Awaited<ReturnType<typeof buildServer>>["manager"];

  beforeAll(async () => {
    base = mkdtempSync(join(tmpdir(), "rtc-test-"));
    process.env.RUNTIME_BASE = base;
    const built = await buildServer();
    app = built.app;
    manager = built.manager;
    await app.ready();
  });

  afterAll(async () => {
    await app.close();
    rmSync(base, { recursive: true, force: true });
  });

  it("creates a runtime, installs, execs, and verifies stdout", async () => {
    const pkg = {
      name: "fixture",
      version: "1.0.0",
      private: true,
    };
    const create = await app.inject({
      method: "POST",
      url: "/runtimes",
      headers: { "content-type": "application/json" },
      payload: {
        autoInstall: false,
        files: {
          "package.json": JSON.stringify(pkg),
        },
      },
    });
    expect(create.statusCode).toBe(200);
    const { id } = create.json() as { id: string };

    const install = await app.inject({
      method: "POST",
      url: `/runtimes/${id}/install`,
    });
    expect(install.statusCode).toBe(200);
    const installEvents = parseSseEvents(install.body);
    const installResult = installEvents.find((e) => e.event === "result")?.data as
      | { exitCode: number | null }
      | undefined;
    expect(installResult?.exitCode).toBe(0);

    const exec = await app.inject({
      method: "POST",
      url: `/runtimes/${id}/exec`,
      headers: { "content-type": "application/json" },
      payload: {
        command: `node -e "console.log('hi')"`,
        expect: { stdoutIncludes: ["hi"], exitCode: 0 },
      },
    });
    expect(exec.statusCode).toBe(200);
    const execEvents = parseSseEvents(exec.body);
    const stdoutChunks = execEvents
      .filter((e) => e.event === "stdout")
      .map((e) => (e.data as { data?: string })?.data ?? "")
      .join("");
    expect(stdoutChunks).toContain("hi");
    const result = execEvents.find((e) => e.event === "result")?.data as
      | { verified?: boolean; exitCode?: number | null; failures?: string[] }
      | undefined;
    expect(result?.exitCode).toBe(0);
    expect(result?.verified).toBe(true);
    expect(result?.failures).toEqual([]);

    const del = await app.inject({ method: "DELETE", url: `/runtimes/${id}` });
    expect(del.statusCode).toBe(204);
  });

  it("GET /runtimes/:id returns metadata", async () => {
    const create = await app.inject({
      method: "POST",
      url: "/runtimes",
      headers: { "content-type": "application/json" },
      payload: { autoInstall: false },
    });
    const { id } = create.json() as { id: string };
    const get = await app.inject({ method: "GET", url: `/runtimes/${id}` });
    expect(get.statusCode).toBe(200);
    const meta = get.json() as { id: string; path: string; createdAt: string };
    expect(meta.id).toBe(id);
    expect(meta.path).toContain(id);
    expect("githubIssue" in meta ? meta.githubIssue : undefined).toBeUndefined();
    await app.inject({ method: "DELETE", url: `/runtimes/${id}` });
  });

  it("GET /runtimes/:id includes githubIssue when stored on runtime", async () => {
    const create = await app.inject({
      method: "POST",
      url: "/runtimes",
      headers: { "content-type": "application/json" },
      payload: { autoInstall: false },
    });
    const { id } = create.json() as { id: string };
    manager.setGithubIssue(id, {
      owner: "o",
      repo: "r",
      number: 99,
      title: "Test issue",
      html_url: "https://github.com/o/r/issues/99",
    });
    const get = await app.inject({ method: "GET", url: `/runtimes/${id}` });
    expect(get.statusCode).toBe(200);
    const meta = get.json() as {
      githubIssue?: { owner: string; repo: string; number: number; title?: string };
    };
    expect(meta.githubIssue).toEqual({
      owner: "o",
      repo: "r",
      number: 99,
      title: "Test issue",
      html_url: "https://github.com/o/r/issues/99",
    });
    await app.inject({ method: "DELETE", url: `/runtimes/${id}` });
  });

  it("GET /runtimes/:id/file reads a text file", async () => {
    const create = await app.inject({
      method: "POST",
      url: "/runtimes",
      headers: { "content-type": "application/json" },
      payload: {
        autoInstall: false,
        files: { "note.md": "# hi" },
      },
    });
    const { id } = create.json() as { id: string };
    const file = await app.inject({
      method: "GET",
      url: `/runtimes/${id}/file?rel=${encodeURIComponent("note.md")}`,
    });
    expect(file.statusCode).toBe(200);
    const body = file.json() as { rel: string; content: string };
    expect(body.rel).toBe("note.md");
    expect(body.content).toBe("# hi");
    await app.inject({ method: "DELETE", url: `/runtimes/${id}` });
  });

  it("GET /runtimes/:id/listing returns workspace entries", async () => {
    const create = await app.inject({
      method: "POST",
      url: "/runtimes",
      headers: { "content-type": "application/json" },
      payload: {
        autoInstall: false,
        files: { "README.md": "x", "src/a.txt": "y" },
      },
    });
    const { id } = create.json() as { id: string };
    const list = await app.inject({
      method: "GET",
      url: `/runtimes/${id}/listing`,
    });
    expect(list.statusCode).toBe(200);
    const body = list.json() as {
      rel: string;
      entries: { name: string; type: string }[];
    };
    expect(body.rel).toBe("");
    const names = body.entries.map((e) => e.name).sort();
    expect(names).toContain("README.md");
    expect(names).toContain("src");
    const src = body.entries.find((e) => e.name === "src");
    expect(src?.type).toBe("dir");
    await app.inject({ method: "DELETE", url: `/runtimes/${id}` });
  });

  it("returns 409 when exec is concurrent on the same runtime", async () => {
    const create = await app.inject({
      method: "POST",
      url: "/runtimes",
      headers: { "content-type": "application/json" },
      payload: { files: {}, autoInstall: false },
    });
    const { id } = create.json() as { id: string };

    const slow = app.inject({
      method: "POST",
      url: `/runtimes/${id}/exec`,
      headers: { "content-type": "application/json" },
      payload: {
        command: process.platform === "win32" ? "ping -n 30 127.0.0.1" : "sleep 30",
        timeoutMs: 60_000,
      },
    });

    await new Promise((r) => setTimeout(r, 150));

    const second = await app.inject({
      method: "POST",
      url: `/runtimes/${id}/exec`,
      headers: { "content-type": "application/json" },
      payload: { command: "echo x" },
    });
    expect(second.statusCode).toBe(409);

    await app.inject({
      method: "DELETE",
      url: `/runtimes/${id}`,
    });
    await slow;
  });

  it("PUT /runtimes/:id/files updates sources and GET /playground serves HTML", async () => {
    const create = await app.inject({
      method: "POST",
      url: "/runtimes",
      headers: { "content-type": "application/json" },
      payload: { autoInstall: false },
    });
    expect(create.statusCode).toBe(200);
    const { id } = create.json() as { id: string };

    const put = await app.inject({
      method: "PUT",
      url: `/runtimes/${id}/files`,
      headers: { "content-type": "application/json" },
      payload: { files: { "note.txt": "hello" } },
    });
    expect(put.statusCode).toBe(200);
    expect((put.json() as { ok: boolean }).ok).toBe(true);

    const pg = await app.inject({ method: "GET", url: "/playground" });
    expect(pg.statusCode).toBe(200);
    expect(pg.headers["content-type"]).toMatch(/text\/html/);
    expect(pg.body).toContain("textarea");

    await app.inject({ method: "DELETE", url: `/runtimes/${id}` });
  });

  it("POST /runtimes/:id/run-code writes and executes with SSE", async () => {
    const create = await app.inject({
      method: "POST",
      url: "/runtimes",
      headers: { "content-type": "application/json" },
      payload: { autoInstall: false },
    });
    const { id } = create.json() as { id: string };

    const run = await app.inject({
      method: "POST",
      url: `/runtimes/${id}/run-code`,
      headers: { "content-type": "application/json" },
      payload: {
        code: "console.log('from-run-code');",
        filename: "playground.mjs",
      },
    });
    expect(run.statusCode).toBe(200);
    const events = parseSseEvents(run.body);
    const out = events
      .filter((e) => e.event === "stdout")
      .map((e) => (e.data as { data?: string })?.data ?? "")
      .join("");
    expect(out).toContain("from-run-code");
    const result = events.find((e) => e.event === "result")?.data as
      | { exitCode?: number | null }
      | undefined;
    expect(result?.exitCode).toBe(0);

    await app.inject({ method: "DELETE", url: `/runtimes/${id}` });
  });

  it(
    "POST /runtimes clones a public GitHub repo (needs git + network)",
    async () => {
      const create = await app.inject({
        method: "POST",
        url: "/runtimes",
        headers: { "content-type": "application/json" },
        payload: {
          git: { repository: "octocat/Hello-World" },
        },
      });
      expect(create.statusCode).toBe(200);
      const body = create.json() as {
        id: string;
        path: string;
        github?: { cloneUrl: string };
      };
      expect(body.github?.cloneUrl).toContain("Hello-World.git");
      const entries = await readdir(body.path);
      expect(entries.length).toBeGreaterThan(0);
      await app.inject({ method: "DELETE", url: `/runtimes/${body.id}` });
    },
    120_000,
  );

  it(
    "POST /runtimes with empty JSON clones DEFAULT_GITHUB_REPOSITORY (needs git + network)",
    async () => {
      const prev = process.env.DEFAULT_GITHUB_REPOSITORY;
      process.env.DEFAULT_GITHUB_REPOSITORY = "octocat/Hello-World";
      try {
        const create = await app.inject({
          method: "POST",
          url: "/runtimes",
          headers: { "content-type": "application/json" },
          payload: { autoInstall: false },
        });
        expect(create.statusCode).toBe(200);
        const body = create.json() as {
          id: string;
          path: string;
          github?: { cloneUrl: string };
        };
        expect(body.github?.cloneUrl).toContain("Hello-World.git");
        const entries = await readdir(body.path);
        expect(entries.length).toBeGreaterThan(0);
        await app.inject({ method: "DELETE", url: `/runtimes/${body.id}` });
      } finally {
        if (prev === undefined) delete process.env.DEFAULT_GITHUB_REPOSITORY;
        else process.env.DEFAULT_GITHUB_REPOSITORY = prev;
      }
    },
    120_000,
  );
});
