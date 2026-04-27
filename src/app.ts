import Fastify, { type FastifyInstance } from "fastify";
import multipart from "@fastify/multipart";
import { registerRuntimeRoutes } from "./routes/runtimes.js";
import { RuntimeManager } from "./runtimes/manager.js";
import { getPlaygroundHtml } from "./playground-page.js";
import { readDefaultGitBootstrapFromEnv } from "./runtimes/default-git-env.js";

export async function buildServer(): Promise<{
  app: FastifyInstance;
  manager: RuntimeManager;
}> {
  const manager = new RuntimeManager();
  await manager.ensureBase();
  const app = Fastify({ logger: false });
  await app.register(multipart, {
    limits: { fileSize: 100 * 1024 * 1024 },
  });
  await registerRuntimeRoutes(app, { manager });
  app.get("/playground", async (_request, reply) => {
    return reply.type("text/html; charset=utf-8").send(getPlaygroundHtml());
  });
  app.get("/", async () => {
    const g = readDefaultGitBootstrapFromEnv();
    const defaultGitFromEnv = g
      ? {
          configured: true as const,
          source: (g.issueUrl
            ? "issueUrl"
            : g.repository
              ? "repository"
              : "url") as "issueUrl" | "repository" | "url",
          value: (g.issueUrl ?? g.repository ?? g.url) as string,
        }
      : { configured: false as const };
    return {
      service: "runtime-creator",
      ok: true,
      playground: "/playground",
      runtimes: "/runtimes",
      defaultGitFromEnv,
      github: {
        hint: "POST /runtimes: set DEFAULT_GITHUB_ISSUE_URL (or DEFAULT_GITHUB_REPOSITORY / DEFAULT_GIT_URL) to clone when body.git is omitted. If several are set, issue URL wins. Or pass body.git. GITHUB_TOKEN for private repos. npm run demo:github",
        examples: {
          repository: { git: { repository: "owner/repo" } },
          issueUrl: { git: { issueUrl: "https://github.com/owner/repo/issues/42" } },
          pullRequest: { git: { repository: "owner/repo", pullRequest: 123 } },
          branch: { git: { repository: "owner/repo", ref: "main" } },
        },
      },
    };
  });
  app.setNotFoundHandler((request, reply) => {
    return reply.code(404).send({
      service: "runtime-creator",
      message: "Route not found",
      method: request.method,
      url: request.url,
    });
  });
  return { app, manager };
}
