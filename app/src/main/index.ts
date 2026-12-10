import { app, BrowserWindow, ipcMain, shell } from "electron";
import { join } from "node:path";
import config from "../../workspace.config.json";
import type { ProjectSnapshot, ProjectState, Result } from "../shared/types";
import { Auth } from "./auth";
import { tokenStore } from "./github/tokenStore";
import { gitVersion } from "./git/git";
import { syncLocalCopy } from "./workspace/project";

let win: BrowserWindow | null = null;
const send = (channel: string, payload: unknown) => win?.webContents.send(channel, payload);

const auth = new Auth(config.githubAppClientId, tokenStore, (s) => send("auth:changed", s));
let projectState: ProjectState = { status: "idle" };
const setProject = (s: ProjectState) => {
  projectState = s;
  send("project:changed", s);
};

const wrap =
  <A extends unknown[], T>(fn: (...a: A) => Promise<T>) =>
  async (_e: unknown, ...a: A): Promise<Result<T>> => {
    try {
      return { ok: true, value: await fn(...a) };
    } catch (e) {
      return { ok: false, error: (e as Error).message };
    }
  };

const { owner, repo } = config.project;

async function snapshot(): Promise<ProjectSnapshot> {
  const gh = auth.github;
  const info = await gh.getRepo(owner, repo);
  const [branches, pullRequests, commits] = await Promise.all([
    gh.listBranches(owner, repo, info.defaultBranch).then((b) => gh.withLastCommits(owner, repo, b)),
    gh.listPullRequests(owner, repo),
    gh.listCommits(owner, repo, info.defaultBranch),
  ]);
  return { repo: info, branches, pullRequests, commits, fetchedAt: new Date().toISOString() };
}

function registerIpc() {
  ipcMain.handle("app:info", wrap(async () => ({ project: config.project, git: await gitVersion().catch((e: Error) => `missing: ${e.message}`) })));
  ipcMain.handle("auth:get", wrap(async () => auth.current));
  ipcMain.handle("auth:start", wrap(async () => void auth.start()));
  ipcMain.handle("auth:cancel", wrap(async () => auth.cancel()));
  ipcMain.handle("auth:signOut", wrap(async () => auth.signOut()));
  ipcMain.handle("project:get", wrap(async () => projectState));
  ipcMain.handle("project:snapshot", wrap(snapshot));
  ipcMain.handle(
    "project:sync",
    wrap(async () => {
      try {
        const dir = await syncLocalCopy(config.project, await auth.gitAuth(), {
          onStatus: (s) => setProject({ status: s, message: s === "cloning" ? "Downloading the project for the first time…" : "Checking for updates…" }),
        });
        setProject({ status: "ready", localPath: dir, lastFetchedAt: new Date().toISOString() });
      } catch (e) {
        setProject({ status: "error", message: (e as Error).message });
        throw e;
      }
    }),
  );
  // Only GitHub pages are opened in the browser from the UI.
  ipcMain.handle(
    "shell:openGitHub",
    wrap(async (url: string) => {
      if (!/^https:\/\/github\.com\//.test(url)) throw new Error("Only github.com links can be opened");
      await shell.openExternal(url);
    }),
  );
}

function createWindow() {
  win = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1024,
    minHeight: 640,
    title: "Claude Team Workspace",
    webPreferences: { preload: join(__dirname, "../preload/index.mjs"), sandbox: false, contextIsolation: true, nodeIntegration: false },
  });
  if (process.env.ELECTRON_RENDERER_URL) win.loadURL(process.env.ELECTRON_RENDERER_URL);
  else win.loadFile(join(__dirname, "../renderer/index.html"));
}

app.whenReady().then(async () => {
  registerIpc();
  createWindow();
  await auth.restore();
});
app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
app.on("activate", () => {
  if (BrowserWindow.getAllWindows().length === 0) createWindow();
});
