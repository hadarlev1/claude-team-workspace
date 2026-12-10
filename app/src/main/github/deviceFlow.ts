// GitHub App sign-in with the OAuth device flow.
// The user sees a short code in the app, approves it on github.com, and the app receives a
// user access token. No client secret is involved, so nothing secret ships with the app.
// Docs: https://docs.github.com/en/apps/creating-github-apps/authenticating-with-a-github-app/generating-a-user-access-token-for-a-github-app

export type FetchLike = (url: string, init?: RequestInit) => Promise<Response>;

export type DeviceCode = {
  deviceCode: string;
  userCode: string;
  verificationUri: string;
  expiresIn: number; // seconds
  interval: number; // seconds
};

export type TokenSet = {
  accessToken: string;
  refreshToken?: string;
  expiresAt?: number; // epoch ms
  refreshExpiresAt?: number; // epoch ms
};

export class DeviceFlowError extends Error {
  constructor(
    message: string,
    readonly code: "denied" | "expired" | "cancelled" | "config" | "network" | "unknown",
  ) {
    super(message);
  }
}

const post = async (fetchImpl: FetchLike, url: string, body: Record<string, string>) => {
  let res: Response;
  try {
    res = await fetchImpl(url, {
      method: "POST",
      headers: { Accept: "application/json", "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  } catch (e) {
    throw new DeviceFlowError(`Can't reach GitHub: ${(e as Error).message}`, "network");
  }
  const text = await res.text();
  let json: Record<string, unknown>;
  try {
    json = JSON.parse(text);
  } catch {
    throw new DeviceFlowError(`Unexpected answer from GitHub (HTTP ${res.status})`, "unknown");
  }
  return { status: res.status, json };
};

export async function requestDeviceCode(clientId: string, fetchImpl: FetchLike = fetch): Promise<DeviceCode> {
  if (!clientId) throw new DeviceFlowError("No GitHub App client ID is configured", "config");
  const { status, json } = await post(fetchImpl, "https://github.com/login/device/code", { client_id: clientId });
  if (status !== 200 || typeof json.device_code !== "string") {
    const reason = (json.error_description as string) || (json.error as string) || `HTTP ${status}`;
    const config = json.error === "device_flow_disabled" || json.error === "incorrect_client_credentials";
    throw new DeviceFlowError(`GitHub refused the sign-in request: ${reason}`, config ? "config" : "unknown");
  }
  return {
    deviceCode: json.device_code,
    userCode: json.user_code as string,
    verificationUri: json.verification_uri as string,
    expiresIn: Number(json.expires_in),
    interval: Number(json.interval) || 5,
  };
}

const toTokenSet = (json: Record<string, unknown>, now: number): TokenSet => ({
  accessToken: json.access_token as string,
  refreshToken: (json.refresh_token as string) || undefined,
  expiresAt: json.expires_in ? now + Number(json.expires_in) * 1000 : undefined,
  refreshExpiresAt: json.refresh_token_expires_in ? now + Number(json.refresh_token_expires_in) * 1000 : undefined,
});

export type PollOptions = {
  fetchImpl?: FetchLike;
  sleep?: (ms: number) => Promise<void>;
  now?: () => number;
  signal?: AbortSignal;
};

/** Polls until the user approves, denies, or the code expires. */
export async function pollForToken(clientId: string, code: DeviceCode, opts: PollOptions = {}): Promise<TokenSet> {
  const fetchImpl = opts.fetchImpl ?? fetch;
  const sleep = opts.sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms)));
  const now = opts.now ?? Date.now;
  const deadline = now() + code.expiresIn * 1000;
  let interval = code.interval;

  while (now() < deadline) {
    await sleep(interval * 1000);
    if (opts.signal?.aborted) throw new DeviceFlowError("Sign-in cancelled", "cancelled");
    const { json } = await post(fetchImpl, "https://github.com/login/oauth/access_token", {
      client_id: clientId,
      device_code: code.deviceCode,
      grant_type: "urn:ietf:params:oauth:grant-type:device_code",
    });
    if (typeof json.access_token === "string") return toTokenSet(json, now());
    switch (json.error) {
      case "authorization_pending":
        continue;
      case "slow_down":
        interval = Number(json.interval) || interval + 5;
        continue;
      case "expired_token":
        throw new DeviceFlowError("The sign-in code expired. Start again.", "expired");
      case "access_denied":
        throw new DeviceFlowError("Sign-in was cancelled on GitHub.", "denied");
      default:
        throw new DeviceFlowError(
          `GitHub sign-in failed: ${(json.error_description as string) || (json.error as string) || "unknown error"}`,
          json.error === "incorrect_client_credentials" || json.error === "device_flow_disabled" ? "config" : "unknown",
        );
    }
  }
  throw new DeviceFlowError("The sign-in code expired. Start again.", "expired");
}

/** Exchanges a refresh token for a new token set. Throws if GitHub refuses (sign in again). */
export async function refreshTokenSet(clientId: string, refreshToken: string, fetchImpl: FetchLike = fetch, now = Date.now): Promise<TokenSet> {
  const { json } = await post(fetchImpl, "https://github.com/login/oauth/access_token", {
    client_id: clientId,
    grant_type: "refresh_token",
    refresh_token: refreshToken,
  });
  if (typeof json.access_token !== "string") {
    throw new DeviceFlowError(`GitHub didn't renew the sign-in: ${(json.error_description as string) || (json.error as string) || "unknown"}`, "expired");
  }
  return toTokenSet(json, now());
}

/** True when the access token is missing or expires within the next five minutes. */
export const needsRefresh = (t: TokenSet, now = Date.now()) => t.expiresAt !== undefined && t.expiresAt - now < 5 * 60_000;
