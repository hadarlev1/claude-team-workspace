// Runs the system git. Credentials are passed per command as an HTTP header, so the token is
// never written to .git/config, remote URLs, or the shell history.
import { execFile } from "node:child_process";

export class GitError extends Error {
  constructor(message: string, readonly stderr: string) {
    super(message);
  }
}

export type GitAuth = { username: string; token: string };

const redact = (s: string, auth?: GitAuth) => (auth ? s.split(auth.token).join("***") : s);

export function runGit(args: string[], opts: { cwd?: string; auth?: GitAuth; timeoutMs?: number } = {}): Promise<string> {
  const authArgs = opts.auth
    ? ["-c", `http.extraHeader=Authorization: Basic ${Buffer.from(`${opts.auth.username}:${opts.auth.token}`).toString("base64")}`]
    : [];
  return new Promise((resolve, reject) => {
    execFile(
      "git",
      [...authArgs, ...args],
      {
        cwd: opts.cwd,
        timeout: opts.timeoutMs ?? 10 * 60_000,
        maxBuffer: 64 * 1024 * 1024,
        env: { ...process.env, GIT_TERMINAL_PROMPT: "0", LC_ALL: "C" },
      },
      (err, stdout, stderr) => {
        if (!err) return resolve(stdout.trimEnd());
        const clean = redact(String(stderr || err.message), opts.auth).trim();
        const isMissing = (err as NodeJS.ErrnoException).code === "ENOENT";
        reject(
          new GitError(
            isMissing ? "Git isn't installed. Install Apple's command line tools: run `xcode-select --install`." : `git ${args[0]} failed: ${clean.split("\n").pop()}`,
            clean,
          ),
        );
      },
    );
  });
}

export const gitVersion = () => runGit(["--version"]);

export async function clone(url: string, dir: string, auth?: GitAuth) {
  await runGit(["clone", "--no-tags", url, dir], { auth });
}

export async function fetchAll(dir: string, auth?: GitAuth) {
  await runGit(["fetch", "--prune", "origin"], { cwd: dir, auth });
}

export async function currentBranch(dir: string) {
  return runGit(["rev-parse", "--abbrev-ref", "HEAD"], { cwd: dir });
}

export async function isGitRepo(dir: string) {
  try {
    return (await runGit(["rev-parse", "--is-inside-work-tree"], { cwd: dir })) === "true";
  } catch {
    return false;
  }
}

/** Remote branches as seen after the last fetch: name -> head sha. */
export async function remoteBranches(dir: string): Promise<Map<string, string>> {
  const out = await runGit(["for-each-ref", "--format=%(refname:strip=3) %(objectname)", "refs/remotes/origin"], { cwd: dir });
  const map = new Map<string, string>();
  for (const line of out.split("\n").filter(Boolean)) {
    const [name, sha] = line.split(" ");
    if (name !== "HEAD") map.set(name, sha);
  }
  return map;
}
