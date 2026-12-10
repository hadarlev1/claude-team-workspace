// Sign-in state machine for the main process.
import type { AuthState } from "../shared/types";
import { DeviceFlowError, needsRefresh, pollForToken, refreshTokenSet, requestDeviceCode, type TokenSet } from "./github/deviceFlow";
import { GitHubClient } from "./github/client";

type Store = { load(): TokenSet | null; save(t: TokenSet): void; clear(): void };

export class Auth {
  private tokens: TokenSet | null;
  private state: AuthState;
  private abort?: AbortController;
  readonly github: GitHubClient;

  constructor(
    private readonly clientId: string,
    private readonly store: Store,
    private readonly onChange: (s: AuthState) => void,
  ) {
    this.tokens = clientId ? store.load() : null;
    this.state = clientId
      ? { status: "signed-out" }
      : { status: "not-configured", message: "This copy of the app has no GitHub App client ID yet. See docs/github-app-setup.md." };
    this.github = new GitHubClient(() => this.accessToken());
  }

  get current() {
    return this.state;
  }

  private set(s: AuthState) {
    this.state = s;
    this.onChange(s);
  }

  /** Restores a saved sign-in, if any. */
  async restore() {
    if (!this.tokens) return this.state;
    try {
      const user = await this.github.getUser();
      this.set({ status: "signed-in", user });
    } catch (e) {
      this.signOut((e as Error).message);
    }
    return this.state;
  }

  async start() {
    if (this.state.status === "not-configured") return;
    this.abort?.abort();
    const abort = (this.abort = new AbortController());
    try {
      const code = await requestDeviceCode(this.clientId);
      this.set({
        status: "waiting-for-approval",
        prompt: { userCode: code.userCode, verificationUri: code.verificationUri, expiresAt: Date.now() + code.expiresIn * 1000 },
      });
      const tokens = await pollForToken(this.clientId, code, { signal: abort.signal });
      this.tokens = tokens;
      this.store.save(tokens);
      this.set({ status: "signed-in", user: await this.github.getUser() });
    } catch (e) {
      if (e instanceof DeviceFlowError && e.code === "cancelled") return;
      this.set({ status: "signed-out", message: (e as Error).message });
    }
  }

  cancel() {
    this.abort?.abort();
    this.set({ status: "signed-out" });
  }

  signOut(message?: string) {
    this.abort?.abort();
    this.tokens = null;
    this.store.clear();
    this.set({ status: "signed-out", message });
  }

  async accessToken(): Promise<string> {
    if (!this.tokens) throw new Error("Not signed in to GitHub");
    if (needsRefresh(this.tokens) && this.tokens.refreshToken) {
      this.tokens = await refreshTokenSet(this.clientId, this.tokens.refreshToken);
      this.store.save(this.tokens);
    }
    return this.tokens.accessToken;
  }

  async gitAuth() {
    const login = this.state.status === "signed-in" ? this.state.user.login : "x-access-token";
    return { username: login, token: await this.accessToken() };
  }
}
