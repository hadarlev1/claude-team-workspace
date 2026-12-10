// The only bridge between the UI and the main process. Exposes named actions, never
// Node APIs, tokens or arbitrary IPC.
import { contextBridge, ipcRenderer } from "electron";
import type { AuthState, ProjectSnapshot, ProjectState, Result } from "../shared/types";

const call = <T>(channel: string, ...args: unknown[]) => ipcRenderer.invoke(channel, ...args) as Promise<Result<T>>;
const on = <T>(channel: string, cb: (v: T) => void) => {
  const listener = (_: unknown, v: T) => cb(v);
  ipcRenderer.on(channel, listener);
  return () => {
    ipcRenderer.removeListener(channel, listener);
  };
};

const api = {
  appInfo: () => call<{ project: { name: string; owner: string; repo: string }; git: string }>("app:info"),
  auth: {
    get: () => call<AuthState>("auth:get"),
    start: () => call<void>("auth:start"),
    cancel: () => call<void>("auth:cancel"),
    signOut: () => call<void>("auth:signOut"),
    onChange: (cb: (s: AuthState) => void) => on("auth:changed", cb),
  },
  project: {
    get: () => call<ProjectState>("project:get"),
    sync: () => call<void>("project:sync"),
    snapshot: () => call<ProjectSnapshot>("project:snapshot"),
    onChange: (cb: (s: ProjectState) => void) => on("project:changed", cb),
  },
  openGitHub: (url: string) => call<void>("shell:openGitHub", url),
};

contextBridge.exposeInMainWorld("workspace", api);
export type WorkspaceApi = typeof api;
