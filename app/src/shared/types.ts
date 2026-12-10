// Types shared by the main process, preload bridge and UI.

export type DeviceCodePrompt = {
  userCode: string;
  verificationUri: string;
  expiresAt: number; // epoch ms
};

export type AuthState =
  | { status: "not-configured"; message: string }
  | { status: "signed-out"; message?: string }
  | { status: "waiting-for-approval"; prompt: DeviceCodePrompt }
  | { status: "signed-in"; user: { login: string; name: string | null; avatarUrl: string } };

export type BranchInfo = {
  name: string;
  isDefault: boolean;
  headSha: string;
  lastCommit?: { message: string; author: string; date: string };
};

export type PullRequestInfo = {
  number: number;
  title: string;
  state: "open" | "closed" | "merged";
  draft: boolean;
  author: string;
  sourceBranch: string;
  targetBranch: string;
  updatedAt: string;
  url: string;
};

export type CommitInfo = {
  sha: string;
  shortSha: string;
  message: string;
  author: string;
  date: string;
  url: string;
};

export type ProjectState =
  | { status: "idle" }
  | { status: "cloning" | "fetching"; message: string }
  | { status: "ready"; localPath: string; lastFetchedAt: string }
  | { status: "error"; message: string };

export type ProjectSnapshot = {
  repo: { owner: string; name: string; defaultBranch: string; private: boolean };
  branches: BranchInfo[];
  pullRequests: PullRequestInfo[];
  commits: CommitInfo[]; // recent commits on the default branch
  fetchedAt: string;
};

export type Result<T> = { ok: true; value: T } | { ok: false; error: string };
