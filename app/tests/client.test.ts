import { describe, expect, it } from "vitest";
import { GitHubClient, parseNextLink } from "../src/main/github/client";

describe("GitHub client", () => {
  it("parses pagination links", () => {
    expect(parseNextLink('<https://api.github.com/x?page=2>; rel="next", <https://api.github.com/x?page=5>; rel="last"')).toBe("https://api.github.com/x?page=2");
    expect(parseNextLink(null)).toBeUndefined();
  });

  it("sends the token, reuses ETags and serves 304s from cache", async () => {
    const seen: Record<string, string>[] = [];
    let n = 0;
    const fetchImpl = async (_url: string, init?: RequestInit) => {
      seen.push(init?.headers as Record<string, string>);
      return n++ === 0
        ? new Response(JSON.stringify({ login: "hadar", name: "Hadar", avatar_url: "a" }), { status: 200, headers: { etag: '"v1"' } })
        : new Response(null, { status: 304 });
    };
    const gh = new GitHubClient(async () => "ghu_token", fetchImpl);
    expect(await gh.getUser()).toEqual({ login: "hadar", name: "Hadar", avatarUrl: "a" });
    expect(await gh.getUser()).toEqual({ login: "hadar", name: "Hadar", avatarUrl: "a" });
    expect(seen[0].Authorization).toBe("Bearer ghu_token");
    expect(seen[1]["If-None-Match"]).toBe('"v1"');
  });

  it("turns errors into plain explanations", async () => {
    const gh = (status: number) => new GitHubClient(async () => "t", async () => new Response("{}", { status }));
    await expect(gh(401).getUser()).rejects.toThrow(/sign-in expired/);
    await expect(gh(404).getRepo("a", "b")).rejects.toThrow(/not found/);
  });

  it("marks merged pull requests as merged", async () => {
    const pulls = [
      { number: 1, title: "A", state: "closed", draft: false, merged_at: "2026-01-01", user: { login: "x" }, head: { ref: "f" }, base: { ref: "main" }, updated_at: "u", html_url: "h" },
      { number: 2, title: "B", state: "open", draft: true, merged_at: null, user: null, head: { ref: "g" }, base: { ref: "main" }, updated_at: "u", html_url: "h" },
    ];
    const gh = new GitHubClient(async () => "t", async () => new Response(JSON.stringify(pulls)));
    const prs = await gh.listPullRequests("o", "r");
    expect(prs.map((p) => [p.state, p.draft, p.author])).toEqual([["merged", false, "x"], ["open", true, "unknown"]]);
  });
});
