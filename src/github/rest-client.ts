const API = "https://api.github.com";
const API_VERSION = "2022-11-28";

export type GithubJson = Record<string, unknown>;

export async function githubGetJson<T extends GithubJson>(
  path: string,
  token: string | undefined,
  timeoutMs = 15_000,
): Promise<T> {
  const url = path.startsWith("http") ? path : `${API}${path.startsWith("/") ? path : `/${path}`}`;
  const headers: Record<string, string> = {
    Accept: "application/vnd.github+json",
    "X-GitHub-Api-Version": API_VERSION,
    "User-Agent": "runtime-creator/0.1",
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  const ac = new AbortController();
  const t = setTimeout(() => ac.abort(), timeoutMs);
  try {
    const res = await fetch(url, { headers, signal: ac.signal });
    if (!res.ok) {
      const text = await res.text().catch(() => "");
      throw new Error(
        `github_api_${res.status}:${text.slice(0, 200) || res.statusText}`,
      );
    }
    return (await res.json()) as T;
  } finally {
    clearTimeout(t);
  }
}
