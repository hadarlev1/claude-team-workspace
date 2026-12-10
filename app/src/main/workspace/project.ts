// The local copy of the team's repo. Layout on each Mac:
//   ~/ClaudeTeamWorkspace/<repo>/main      the main checkout (worktrees for other branches
//                                          are added beside it in Stage 2)
import { existsSync, mkdirSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { clone, fetchAll, isGitRepo, type GitAuth } from "../git/git";

export type ProjectConfig = { name: string; owner: string; repo: string; prototypeDir: string };

export const workspaceRoot = (cfg: ProjectConfig, base = join(homedir(), "ClaudeTeamWorkspace")) => join(base, cfg.repo);
export const mainCheckout = (cfg: ProjectConfig, base?: string) => join(workspaceRoot(cfg, base), "main");

/** Clones the repo on first use, otherwise fetches. Never touches local changes. */
export async function syncLocalCopy(
  cfg: ProjectConfig,
  auth: GitAuth,
  opts: { base?: string; remoteUrl?: string; onStatus?: (s: "cloning" | "fetching") => void } = {},
) {
  const dir = mainCheckout(cfg, opts.base);
  const url = opts.remoteUrl ?? `https://github.com/${cfg.owner}/${cfg.repo}.git`;
  if (!existsSync(dir)) {
    mkdirSync(workspaceRoot(cfg, opts.base), { recursive: true });
    opts.onStatus?.("cloning");
    await clone(url, dir, auth);
  } else {
    if (!(await isGitRepo(dir))) throw new Error(`${dir} exists but isn't a git checkout. Move it away and try again.`);
    opts.onStatus?.("fetching");
    await fetchAll(dir, auth);
  }
  return dir;
}
