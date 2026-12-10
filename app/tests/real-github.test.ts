// Runs the real GitHub client against a real repository. Skipped unless REAL_GITHUB_REPO
// (owner/name) is set. Requests go through the GitHub CLI (`gh api`), which supplies the
// credentials, so no token is handled by the test.
//   REAL_GITHUB_REPO=owner/name npx vitest run tests/real-github.test.ts
import { execFileSync } from "node:child_process";
import { describe, expect, it } from "vitest";
import { GitHubClient } from "../src/main/github/client";

const target = process.env.REAL_GITHUB_REPO;

const ghFetch = async (url: string, init?: RequestInit) => {
  const path = url.replace("https://api.github.com", "");
  const headers = Object.entries((init?.headers as Record<string, string>) ?? {})
    .filter(([k]) => k === "If-None-Match")
    .flatMap(([k, v]) => ["-H", `${k}: ${v}`]);
  let raw: string;
  try {
    raw = execFileSync("gh", ["api", "-i", ...headers, path], { encoding: "utf8", maxBuffer: 32 * 1024 * 1024 });
  } catch (e) {
    raw = String((e as { stdout?: string }).stdout ?? "");
  }
  const [head, ...rest] = raw.split(/\r?\n\r?\n/);
  const lines = head.split(/\r?\n/);
  const status = Number(lines[0].split(" ")[1]);
  const h = new Headers();
  for (const l of lines.slice(1)) {
    const i = l.indexOf(":");
    if (i > 0) h.append(l.slice(0, i).trim(), l.slice(i + 1).trim());
  }
  return new Response(status === 304 ? null : rest.join("\n\n"), { status, headers: h });
};

describe.skipIf(!target)("real GitHub repository", () => {
  const [owner, repo] = (target ?? "/").split("/");
  const gh = new GitHubClient(async () => "unused-gh-supplies-auth", ghFetch);

  it("reads the repo, its real branches, merge requests and history", async () => {
    const info = await gh.getRepo(owner, repo);
    const branches = await gh.withLastCommits(owner, repo, await gh.listBranches(owner, repo, info.defaultBranch));
    const prs = await gh.listPullRequests(owner, repo);
    const commits = await gh.listCommits(owner, repo, info.defaultBranch, 10);
    console.log(
      JSON.stringify(
        {
          repo: info,
          branches: branches.map((b) => `${b.name}${b.isDefault ? " (default)" : ""} — ${b.lastCommit?.author}, ${b.lastCommit?.date}`),
          pullRequests: prs.map((p) => `#${p.number} ${p.state} ${p.sourceBranch} -> ${p.targetBranch}: ${p.title}`),
          commits: commits.map((c) => `${c.shortSha} ${c.author}: ${c.message}`),
        },
        null,
        2,
      ),
    );
    expect(branches.some((b) => b.isDefault)).toBe(true);
    expect(commits.length).toBeGreaterThan(0);
    expect(branches.every((b) => b.lastCommit?.date)).toBe(true);
  });
});
