import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import { buildServer } from "./app.js";
import { readDefaultGitBootstrapFromEnv } from "./runtimes/default-git-env.js";

/** Repo-root `.env` — not `process.cwd()` (breaks when started from another directory). */
const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
dotenv.config({ path: path.join(repoRoot, ".env") });

let defaultGitEnvLabel: string | undefined;
try {
  const g = readDefaultGitBootstrapFromEnv();
  if (g) {
    defaultGitEnvLabel =
      g.issueUrl ?? g.repository ?? g.url ?? "(default git)";
  }
} catch (err: unknown) {
  const msg = err instanceof Error ? err.message : String(err);
  console.error("Invalid DEFAULT_GITHUB_* / DEFAULT_GIT_* environment:", msg);
  process.exit(1);
}

const port = Number(process.env.PORT) || 3000;
const { app } = await buildServer();
try {
  await app.listen({ port, host: "0.0.0.0" });
} catch (err: unknown) {
  const e = err as { code?: string };
  if (e.code === "EADDRINUSE") {
    console.error(
      `Port ${port} is already in use. Another process is answering HTTP requests there,`,
      `so you may see generic 404s instead of this app.`,
      `Free the port (e.g. lsof -ti :${port} | xargs kill) or start with PORT=3001 npx tsx src/index.ts`,
    );
    process.exit(1);
  }
  throw err;
}
const addr = app.server.address();
console.log(
  "runtime-creator listening",
  typeof addr === "object" && addr
    ? `http://127.0.0.1:${addr.port} (bound ${addr.address}:${addr.port})`
    : addr,
);
console.log("Open http://127.0.0.1:%s/playground", port);
if (defaultGitEnvLabel) {
  console.log(
    "Default clone: POST /runtimes (JSON) clones",
    defaultGitEnvLabel,
    "when body.git omits url/repository/issueUrl (playground New session uses this).",
  );
}
console.log(
  `Smoke test: curl -sS http://127.0.0.1:${port}/ | jq .   (should show "runtime-creator")`,
);
