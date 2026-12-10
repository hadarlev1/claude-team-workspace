// Small GitHub REST client. Uses conditional requests (ETag) so frequent polling for team
// activity costs almost nothing against the rate limit: a 304 answer doesn't count.
import type { BranchInfo, CommitInfo, PullRequestInfo } from "../../shared/types";
import type { FetchLike } from "./deviceFlow";

export class GitHubError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

type Cached = { etag: string; body: unknown };

export class GitHubClient {
  private cache = new Map<string, Cached>();

  constructor(
    private readonly getToken: () => Promise<string>,
    private readonly fetchImpl: FetchLike = fetch,
    private readonly baseUrl = "https://api.github.com",
  ) {}

  async request<T>(path: string): Promise<{ body: T; changed: boolean; next?: string }> {
    const url = path.startsWith("http") ? path : `${this.baseUrl}${path}`;
    const cached = this.cache.get(url);
    const headers: Record<string, string> = {
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
      Authorization: `Bearer ${await this.getToken()}`,
    };
    if (cached) headers["If-None-Match"] = cached.etag;

    let res: Response;
    try {
      res = await this.fetchImpl(url, { headers });
    } catch (e) {
      throw new GitHubError(`Can't reach GitHub: ${(e as Error).message}`, 0);
    }
    const next = parseNextLink(res.headers.get("link"));
    if (res.status === 304 && cached) return { body: cached.body as T, changed: false, next };
    if (!res.ok) throw await toError(res);
    const body = (await res.json()) as T;
    const etag = res.headers.get("etag");
    if (etag) this.cache.set(url, { etag, body });
    return { body, changed: true, next };
  }

  /** Follows pagination up to maxPages (100 items per page). */
  async list<T>(path: string, maxPages = 5): Promise<T[]> {
    const sep = path.includes("?") ? "&" : "?";
    let url: string | undefined = `${path}${sep}per_page=100`;
    const out: T[] = [];
    for (let page = 0; url && page < maxPages; page++) {
      const res: { body: T[]; next?: string } = await this.request<T[]>(url);
      const { body, next } = res;
      out.push(...body);
      url = next;
    }
    return out;
  }

  async getUser() {
    const { body } = await this.request<{ login: string; name: string | null; avatar_url: string }>("/user");
    return { login: body.login, name: body.name, avatarUrl: body.avatar_url };
  }

  async getRepo(owner: string, repo: string) {
    const { body } = await this.request<{ name: string; owner: { login: string }; default_branch: string; private: boolean }>(
      `/repos/${owner}/${repo}`,
    );
    return { owner: body.owner.login, name: body.name, defaultBranch: body.default_branch, private: body.private };
  }

  async listBranches(owner: string, repo: string, defaultBranch: string): Promise<BranchInfo[]> {
    const raw = await this.list<{ name: string; commit: { sha: string } }>(`/repos/${owner}/${repo}/branches`);
    return raw.map((b) => ({ name: b.name, headSha: b.commit.sha, isDefault: b.name === defaultBranch }));
  }

  /** Adds last-commit details to branches (one request per branch, cached by ETag). */
  async withLastCommits(owner: string, repo: string, branches: BranchInfo[]): Promise<BranchInfo[]> {
    return Promise.all(
      branches.map(async (b) => {
        const { body } = await this.request<RawCommit>(`/repos/${owner}/${repo}/commits/${b.headSha}`);
        const c = toCommit(body);
        return { ...b, lastCommit: { message: c.message, author: c.author, date: c.date } };
      }),
    );
  }

  async listPullRequests(owner: string, repo: string): Promise<PullRequestInfo[]> {
    const raw = await this.list<RawPull>(`/repos/${owner}/${repo}/pulls?state=all&sort=updated&direction=desc`, 1);
    return raw.map((p) => ({
      number: p.number,
      title: p.title,
      state: p.merged_at ? "merged" : p.state,
      draft: p.draft,
      author: p.user?.login ?? "unknown",
      sourceBranch: p.head.ref,
      targetBranch: p.base.ref,
      updatedAt: p.updated_at,
      url: p.html_url,
    }));
  }

  async listCommits(owner: string, repo: string, branch: string, count = 30): Promise<CommitInfo[]> {
    const { body } = await this.request<RawCommit[]>(
      `/repos/${owner}/${repo}/commits?sha=${encodeURIComponent(branch)}&per_page=${count}`,
    );
    return body.map(toCommit);
  }
}

type RawPull = {
  number: number;
  title: string;
  state: "open" | "closed";
  draft: boolean;
  merged_at: string | null;
  user: { login: string } | null;
  head: { ref: string };
  base: { ref: string };
  updated_at: string;
  html_url: string;
};

type RawCommit = {
  sha: string;
  html_url: string;
  commit: { message: string; author: { name: string; date: string } | null };
  author: { login: string } | null;
};

const toCommit = (c: RawCommit): CommitInfo => ({
  sha: c.sha,
  shortSha: c.sha.slice(0, 7),
  message: c.commit.message.split("\n")[0],
  author: c.author?.login ?? c.commit.author?.name ?? "unknown",
  date: c.commit.author?.date ?? "",
  url: c.html_url,
});

export function parseNextLink(link: string | null): string | undefined {
  if (!link) return undefined;
  return link.split(",").map((p) => p.match(/<([^>]+)>;\s*rel="next"/)?.[1]).find(Boolean);
}

async function toError(res: Response): Promise<GitHubError> {
  let detail = "";
  try {
    detail = ((await res.json()) as { message?: string }).message ?? "";
  } catch {
    /* ignore */
  }
  if (res.status === 401) return new GitHubError("Your GitHub sign-in expired. Sign in again.", 401);
  if (res.status === 403 && res.headers.get("x-ratelimit-remaining") === "0") {
    const reset = Number(res.headers.get("x-ratelimit-reset")) * 1000;
    return new GitHubError(`GitHub rate limit reached. It resets at ${new Date(reset).toLocaleTimeString()}.`, 403);
  }
  if (res.status === 404)
    return new GitHubError("Repository not found, or the workspace's GitHub App isn't installed on it.", 404);
  return new GitHubError(`GitHub error ${res.status}${detail ? `: ${detail}` : ""}`, res.status);
}
