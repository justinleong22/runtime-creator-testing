import type { FastifyInstance, FastifyRequest } from "fastify";
import type { RuntimeManager } from "../runtimes/manager.js";
import type { GithubIssueContext } from "../runtimes/manager.js";
import { writeInlineFiles, extractZipToRuntime } from "../runtimes/bootstrap.js";
import { resolveInstall } from "../runtimes/install.js";
import {
  runShellCommand,
  runBinary,
  verifyExec,
} from "../runtimes/exec.js";
import type { ExpectSpec } from "../runtimes/verify.js";
import { initSse, sseEvent, sseEnd } from "../sse.js";
import type { ChildProcess } from "node:child_process";
import path from "node:path";
import { readdir, stat } from "node:fs/promises";
import { normalizePlaygroundFilename } from "../runtimes/playground-filename.js";
import {
  cloneGithubIntoRuntime,
  type GitBootstrapInput,
  type ResolvedGithubClone,
} from "../runtimes/git-bootstrap.js";
import {
  enrichGithubCloneMeta,
  type GithubApiEnrichment,
} from "../github/enrich-clone.js";
import {
  runInstallInWorkspace,
  summarizeInstallForJson,
} from "../runtimes/install-runner.js";
import {
  effectiveGitBootstrap,
  readDefaultGitBootstrapFromEnv,
} from "../runtimes/default-git-env.js";
import {
  listDirectoryEntries,
  resolvePathUnderRuntimeRoot,
} from "../runtimes/workspace-listing.js";
import { readWorkspaceTextFile } from "../runtimes/workspace-file-read.js";

export type RuntimeRoutesOpts = {
  manager: RuntimeManager;
};

function persistGithubIssueFromClone(
  manager: RuntimeManager,
  runtimeId: string,
  github: ResolvedGithubClone | undefined,
  githubApi: GithubApiEnrichment | undefined,
): void {
  if (!github?.issue) return;
  const detail = githubApi?.issueDetail;
  const ctx: GithubIssueContext = {
    owner: github.issue.owner,
    repo: github.issue.repo,
    number: github.issue.number,
    ...(detail?.title ? { title: detail.title } : {}),
    ...(detail?.html_url ? { html_url: detail.html_url } : {}),
  };
  manager.setGithubIssue(runtimeId, ctx);
}

function publicOrigin(req: FastifyRequest): string {
  const xfProto = req.headers["x-forwarded-proto"];
  const xfHost = req.headers["x-forwarded-host"];
  if (typeof xfProto === "string" && typeof xfHost === "string") {
    return `${xfProto}://${xfHost}`;
  }
  const host = req.headers.host ?? "127.0.0.1:3000";
  return `${req.protocol}://${host}`;
}

function errReply(
  reply: import("fastify").FastifyReply,
  err: unknown,
): void {
  if (!(err instanceof Error)) {
    reply.code(500).send({ error: "internal_error" });
    return;
  }
  switch (err.message) {
    case "runtime_not_found":
      reply.code(404).send({ error: err.message });
      return;
    case "runtime_busy":
      reply.code(409).send({ error: err.message });
      return;
    case "invalid_runtime_id":
    case "cwd_outside_runtime":
    case "invalid_file_path":
    case "invalid_zip_entry":
    case "invalid_playground_filename":
    case "not_a_file":
    case "file_too_large":
    case "file_type_not_editable":
    case "git_spec_requires_exactly_one_of_url_repository_issueUrl":
    case "invalid_github_issue_url":
    case "invalid_github_repository_shorthand":
    case "invalid_git_url":
    case "git_url_host_not_allowed":
    case "git_url_must_not_embed_credentials":
    case "invalid_git_spec":
    case "invalid_default_github_pull_request_env":
    case "invalid_default_git_depth_env":
    case "invalid_git_ref":
    case "invalid_pull_request_number":
    case "invalid_github_token":
      reply.code(400).send({ error: err.message });
      return;
    case "git_not_found":
      reply.code(503).send({ error: err.message });
      return;
    default:
      if (
        err.message.startsWith("git_clone_failed") ||
        err.message.startsWith("git_fetch_pr_failed") ||
        err.message.startsWith("git_checkout_pr_failed")
      ) {
        reply
          .code(502)
          .send({ error: "git_command_failed", detail: err.message });
        return;
      }
      reply.code(500).send({ error: "internal_error", detail: err.message });
  }
}

type ExecBody = {
  command: string;
  cwd?: string;
  env?: Record<string, string>;
  timeoutMs?: number;
  maxOutputBytes?: number;
  expect?: ExpectSpec;
};

/** Registers routes on the root server (avoids nested-plugin routing issues). */
export async function registerRuntimeRoutes(
  app: FastifyInstance,
  opts: RuntimeRoutesOpts,
): Promise<void> {
  const { manager } = opts;

  app.get("/runtimes", async (_request, _reply) => {
    const runtimes = manager.list().map((r) => ({
      id: r.id,
      path: r.root,
      createdAt: r.createdAt,
    }));
    return { runtimes };
  });

  app.get("/runtimes/:id", async (request, reply) => {
    const { id } = request.params as { id: string };
    try {
      const rec = manager.require(id);
      return {
        id: rec.id,
        path: rec.root,
        createdAt: rec.createdAt,
        ...(rec.githubIssue && { githubIssue: rec.githubIssue }),
      };
    } catch (e) {
      errReply(reply, e);
      return;
    }
  });

  app.get("/runtimes/:id/file", async (request, reply) => {
    const { id } = request.params as { id: string };
    const q = request.query as { rel?: string };
    const relRaw = typeof q.rel === "string" ? q.rel : "";
    if (!relRaw.trim()) {
      return reply.code(400).send({ error: "rel_required" });
    }
    try {
      const rec = manager.require(id);
      const out = await readWorkspaceTextFile(rec.root, relRaw);
      return out;
    } catch (e) {
      const err = e as NodeJS.ErrnoException;
      if (err.code === "ENOENT") {
        return reply.code(404).send({ error: "listing_path_not_found" });
      }
      errReply(reply, e);
      return;
    }
  });

  app.get("/runtimes/:id/listing", async (request, reply) => {
    const { id } = request.params as { id: string };
    const q = request.query as { rel?: string };
    const relRaw = typeof q.rel === "string" ? q.rel : "";
    try {
      const rec = manager.require(id);
      const dir = resolvePathUnderRuntimeRoot(rec.root, relRaw);
      const st = await stat(dir);
      if (!st.isDirectory()) {
        return reply.code(400).send({ error: "not_a_directory" });
      }
      const entries = await listDirectoryEntries(dir, 400);
      return { rel: relRaw.trim(), entries };
    } catch (e) {
      const err = e as NodeJS.ErrnoException;
      if (err.code === "ENOENT") {
        return reply.code(404).send({ error: "listing_path_not_found" });
      }
      errReply(reply, e);
      return;
    }
  });

  app.post("/runtimes", async (request, reply) => {
    const ct = request.headers["content-type"] ?? "";
    const rec = await manager.create();
    let github: ResolvedGithubClone | undefined;
    let githubApi: Awaited<ReturnType<typeof enrichGithubCloneMeta>> | undefined;
    let jsonBody:
      | {
          files?: Record<string, string>;
          git?: GitBootstrapInput;
          autoInstall?: boolean;
        }
      | undefined;
    try {
      if (ct.includes("application/json")) {
        jsonBody = request.body as typeof jsonBody;
        const defaultGit = readDefaultGitBootstrapFromEnv();
        const effectiveGit = effectiveGitBootstrap(jsonBody?.git, defaultGit);
        if (effectiveGit) {
          github = await cloneGithubIntoRuntime(rec.root, effectiveGit);
          githubApi = await enrichGithubCloneMeta(github);
          persistGithubIssueFromClone(manager, rec.id, github, githubApi);
        }
        if (jsonBody?.files && typeof jsonBody.files === "object") {
          await writeInlineFiles(rec.root, jsonBody.files);
        }
      } else if (ct.includes("multipart/form-data")) {
        let zipBuf: Buffer | null = null;
        let filesField: string | undefined;
        for await (const part of request.parts()) {
          if (part.type === "file" && part.fieldname === "zip") {
            zipBuf = await part.toBuffer();
          } else if (part.type === "field" && part.fieldname === "files") {
            filesField =
              typeof part.value === "string"
                ? part.value
                : String(part.value);
          }
        }
        if (zipBuf?.length) {
          await extractZipToRuntime(rec.root, zipBuf);
        }
        if (filesField !== undefined && filesField !== "") {
          const parsed = JSON.parse(filesField) as Record<string, string>;
          if (parsed && typeof parsed === "object") {
            await writeInlineFiles(rec.root, parsed);
          }
        }
        const dirents = await readdir(rec.root);
        if (dirents.length === 0) {
          const defaultGit = readDefaultGitBootstrapFromEnv();
          const effectiveGit = effectiveGitBootstrap(undefined, defaultGit);
          if (effectiveGit) {
            github = await cloneGithubIntoRuntime(rec.root, effectiveGit);
            githubApi = await enrichGithubCloneMeta(github);
            persistGithubIssueFromClone(manager, rec.id, github, githubApi);
          }
        }
      } else if (ct === "" || !ct) {
        // empty body
      } else {
        await manager.delete(rec.id).catch(() => {});
        return reply.code(415).send({ error: "unsupported_content_type" });
      }
    } catch (e) {
      await manager.delete(rec.id).catch(() => {});
      errReply(reply, e);
      return;
    }

    const wantAutoInstall = jsonBody?.autoInstall !== false;
    let installSummary: Record<string, unknown> | undefined;
    if (wantAutoInstall) {
      try {
        manager.beginOp(rec.id);
        try {
          const inst = await runInstallInWorkspace(rec.root);
          installSummary = summarizeInstallForJson(inst);
        } finally {
          manager.endOp(rec.id);
        }
      } catch (e) {
        await manager.delete(rec.id).catch(() => {});
        errReply(reply, e);
        return;
      }
    } else {
      installSummary = { ran: false, skipped: true, reason: "autoInstall_disabled" };
    }

    const origin = publicOrigin(request);
    return {
      id: rec.id,
      path: rec.root,
      ...(installSummary && { install: installSummary }),
      links: {
        playground: `${origin}/playground?runtime=${encodeURIComponent(rec.id)}`,
        openFolderDarwin: `open ${JSON.stringify(rec.root)}`,
        openInCursor: `cursor ${JSON.stringify(rec.root)}`,
      },
      ...(github && {
        github: {
          cloneUrl: github.cloneUrl,
          ...(github.issue && { issue: github.issue }),
          ...(github.ref && { ref: github.ref }),
          ...(github.pullRequest != null && {
            pullRequest: github.pullRequest,
          }),
          ...(githubApi?.defaultBranch && {
            defaultBranch: githubApi.defaultBranch,
          }),
          ...(githubApi?.repo && { repo: githubApi.repo }),
          ...(githubApi?.issueDetail && {
            issueDetail: githubApi.issueDetail,
          }),
          ...(githubApi?.pullRequestDetail && {
            pullRequestDetail: githubApi.pullRequestDetail,
          }),
        },
      }),
    };
  });

  app.delete("/runtimes/:id", async (request, reply) => {
    const { id } = request.params as { id: string };
    try {
      await manager.delete(id);
    } catch (e) {
      errReply(reply, e);
      return;
    }
    return reply.code(204).send();
  });

  app.put("/runtimes/:id/files", async (request, reply) => {
    const { id } = request.params as { id: string };
    let rec;
    try {
      rec = manager.require(id);
    } catch (e) {
      errReply(reply, e);
      return;
    }
    const body = request.body as { files?: Record<string, string> } | undefined;
    if (
      !body?.files ||
      typeof body.files !== "object" ||
      !Object.keys(body.files).length
    ) {
      return reply.code(400).send({ error: "files_required" });
    }
    try {
      await writeInlineFiles(rec.root, body.files);
    } catch (e) {
      errReply(reply, e);
      return;
    }
    return { ok: true };
  });

  app.post("/runtimes/:id/run-code", async (request, reply) => {
    const { id } = request.params as { id: string };
    let rec;
    try {
      rec = manager.require(id);
    } catch (e) {
      errReply(reply, e);
      return;
    }

    try {
      manager.beginOp(id);
    } catch (e) {
      if ((e as Error).message === "runtime_busy") {
        return reply.code(409).send({ error: "runtime_busy" });
      }
      throw e;
    }

    const body = request.body as { code?: unknown; filename?: string } | undefined;
    if (typeof body?.code !== "string") {
      manager.endOp(id);
      return reply.code(400).send({ error: "code_required" });
    }

    let filename: string;
    try {
      filename = normalizePlaygroundFilename(body.filename);
    } catch (e) {
      manager.endOp(id);
      errReply(reply, e);
      return;
    }

    try {
      await writeInlineFiles(rec.root, { [filename]: body.code });
    } catch (e) {
      manager.endOp(id);
      errReply(reply, e);
      return;
    }

    initSse(reply);
    let proc: ChildProcess | null = null;
    try {
      const result = await runShellCommand({
        cwd: rec.root,
        command: `node ${JSON.stringify(filename)}`,
        timeoutMs: 60_000,
        onStdoutChunk: (chunk) => {
          sseEvent(reply, "stdout", { data: chunk });
        },
        onStderrChunk: (chunk) => {
          sseEvent(reply, "stderr", { data: chunk });
        },
        onChild: (c) => {
          proc = c;
          manager.registerActiveProcess(id, c);
        },
      });

      const { verified, failures } = verifyExec({
        exitCode: result.exitCode,
        stdout: result.stdout,
        stderr: result.stderr,
        expect: undefined,
      });

      sseEvent(reply, "result", {
        exitCode: result.exitCode,
        verified,
        failures,
        timedOut: result.timedOut,
        truncated: result.truncated,
      });
    } catch (e) {
      sseEvent(reply, "error", { message: String(e) });
    } finally {
      if (proc) manager.clearActiveProcess(id, proc);
      manager.endOp(id);
      sseEnd(reply);
    }
  });

  app.post("/runtimes/:id/install", async (request, reply) => {
    const { id } = request.params as { id: string };
    let rec;
    try {
      rec = manager.require(id);
    } catch (e) {
      errReply(reply, e);
      return;
    }

    try {
      manager.beginOp(id);
    } catch (e) {
      if ((e as Error).message === "runtime_busy") {
        return reply.code(409).send({ error: "runtime_busy" });
      }
      throw e;
    }

    const inv = await resolveInstall(rec.root);
    if (!inv) {
      manager.endOp(id);
      return reply
        .code(400)
        .send({ error: "no_package_json", path: rec.root });
    }

    initSse(reply);
    let proc: ChildProcess | null = null;
    try {
      const result = await runBinary({
        cwd: rec.root,
        command: inv.command,
        args: inv.args,
        onStdoutChunk: (chunk) => {
          sseEvent(reply, "stdout", { data: chunk });
        },
        onStderrChunk: (chunk) => {
          sseEvent(reply, "stderr", { data: chunk });
        },
        onChild: (c) => {
          proc = c;
          manager.registerActiveProcess(id, c);
        },
      });
      sseEvent(reply, "result", {
        exitCode: result.exitCode,
        timedOut: result.timedOut,
        truncated: result.truncated,
      });
    } catch (e) {
      sseEvent(reply, "error", { message: String(e) });
    } finally {
      if (proc) manager.clearActiveProcess(id, proc);
      manager.endOp(id);
      sseEnd(reply);
    }
  });

  app.post("/runtimes/:id/exec", async (request, reply) => {
    const { id } = request.params as { id: string };
    let rec;
    try {
      rec = manager.require(id);
    } catch (e) {
      errReply(reply, e);
      return;
    }

    try {
      manager.beginOp(id);
    } catch (e) {
      if ((e as Error).message === "runtime_busy") {
        return reply.code(409).send({ error: "runtime_busy" });
      }
      throw e;
    }

    const body = request.body as ExecBody;
    if (!body || typeof body.command !== "string" || !body.command.trim()) {
      manager.endOp(id);
      return reply.code(400).send({ error: "command_required" });
    }

    let cwd: string;
    try {
      cwd = body.cwd?.trim()
        ? manager.assertPathUnderRuntime(
            id,
            path.resolve(rec.root, body.cwd),
          )
        : rec.root;
    } catch (e) {
      manager.endOp(id);
      errReply(reply, e);
      return;
    }

    initSse(reply);
    let proc: ChildProcess | null = null;
    try {
      const result = await runShellCommand({
        cwd,
        command: body.command,
        env: body.env,
        timeoutMs: body.timeoutMs,
        maxOutputBytes: body.maxOutputBytes,
        onStdoutChunk: (chunk) => {
          sseEvent(reply, "stdout", { data: chunk });
        },
        onStderrChunk: (chunk) => {
          sseEvent(reply, "stderr", { data: chunk });
        },
        onChild: (c) => {
          proc = c;
          manager.registerActiveProcess(id, c);
        },
      });

      const { verified, failures } = verifyExec({
        exitCode: result.exitCode,
        stdout: result.stdout,
        stderr: result.stderr,
        expect: body.expect,
      });

      sseEvent(reply, "result", {
        exitCode: result.exitCode,
        verified,
        failures,
        timedOut: result.timedOut,
        truncated: result.truncated,
      });
    } catch (e) {
      sseEvent(reply, "error", { message: String(e) });
    } finally {
      if (proc) manager.clearActiveProcess(id, proc);
      manager.endOp(id);
      sseEnd(reply);
    }
  });
}
