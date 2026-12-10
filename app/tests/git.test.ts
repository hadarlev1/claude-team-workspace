import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { remoteBranches, runGit } from "../src/main/git/git";
import { mainCheckout, syncLocalCopy } from "../src/main/workspace/project";

const sh = (cwd: string, ...args: string[]) => execFileSync("git", args, { cwd, encoding: "utf8" });

describe("local copy (real git, local remote)", () => {
  it("clones once, then fetches new branches without touching local work", async () => {
    const tmp = mkdtempSync(join(tmpdir(), "ctw-"));
    const remote = join(tmp, "remote.git");
    const seed = join(tmp, "seed");
    sh(tmp, "init", "-q", "--bare", "-b", "main", remote);
    sh(tmp, "clone", "-q", remote, seed);
    sh(seed, "-c", "user.name=T", "-c", "user.email=t@t", "commit", "-q", "--allow-empty", "-m", "first");
    sh(seed, "push", "-q", "origin", "main");

    const cfg = { name: "Test", owner: "o", repo: "proj", prototypeDir: "prototype" };
    const statuses: string[] = [];
    const dir = await syncLocalCopy(cfg, { username: "u", token: "secret-token" }, { base: tmp, remoteUrl: remote, onStatus: (s) => statuses.push(s) });
    expect(dir).toBe(mainCheckout(cfg, tmp));
    expect(existsSync(join(dir, ".git"))).toBe(true);

    writeFileSync(join(dir, "draft.txt"), "unpublished");
    sh(seed, "checkout", "-q", "-b", "onboarding");
    sh(seed, "-c", "user.name=T", "-c", "user.email=t@t", "commit", "-q", "--allow-empty", "-m", "onboarding");
    sh(seed, "push", "-q", "origin", "onboarding");

    await syncLocalCopy(cfg, { username: "u", token: "secret-token" }, { base: tmp, remoteUrl: remote, onStatus: (s) => statuses.push(s) });
    expect(statuses).toEqual(["cloning", "fetching"]);
    expect([...(await remoteBranches(dir)).keys()].sort()).toEqual(["main", "onboarding"]);
    expect(readFileSync(join(dir, "draft.txt"), "utf8")).toBe("unpublished");
    expect(sh(dir, "config", "--list")).not.toContain("secret-token");
  });

  it("hides the token in error messages", async () => {
    const err = await runGit(["clone", "https://127.0.0.1:9/nothing.git", "/nonexistent/x"], { auth: { username: "u", token: "SECRET123" }, timeoutMs: 20_000 }).catch((e) => e);
    expect(String(err.message) + err.stderr).not.toContain("SECRET123");
  });
});
