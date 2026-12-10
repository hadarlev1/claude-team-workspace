import { describe, expect, it } from "vitest";
import { DeviceFlowError, needsRefresh, pollForToken, requestDeviceCode } from "../src/main/github/deviceFlow";

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const scripted = (answers: unknown[]) => {
  const calls: { url: string; body: unknown }[] = [];
  const fetchImpl = async (url: string, init?: RequestInit) => {
    calls.push({ url, body: JSON.parse(String(init?.body)) });
    return json(answers.shift());
  };
  return { fetchImpl, calls };
};
const code = { deviceCode: "dc", userCode: "ABCD-1234", verificationUri: "https://github.com/login/device", expiresIn: 900, interval: 5 };
const noSleep = { sleep: async () => {} };

describe("device flow", () => {
  it("requests a device code with only the client id", async () => {
    const { fetchImpl, calls } = scripted([{ device_code: "dc", user_code: "ABCD-1234", verification_uri: "https://github.com/login/device", expires_in: 900, interval: 5 }]);
    const c = await requestDeviceCode("Iv1.abc", fetchImpl);
    expect(c.userCode).toBe("ABCD-1234");
    expect(calls[0]).toEqual({ url: "https://github.com/login/device/code", body: { client_id: "Iv1.abc" } });
  });

  it("explains a missing or disabled configuration", async () => {
    await expect(requestDeviceCode("")).rejects.toMatchObject({ code: "config" });
    const { fetchImpl } = scripted([{ error: "device_flow_disabled", error_description: "Device Flow must be explicitly enabled" }]);
    await expect(requestDeviceCode("Iv1.abc", fetchImpl)).rejects.toMatchObject({ code: "config" });
  });

  it("waits while pending, slows down when asked, then returns tokens", async () => {
    const waits: number[] = [];
    const { fetchImpl } = scripted([
      { error: "authorization_pending" },
      { error: "slow_down", interval: 10 },
      { access_token: "ghu_x", refresh_token: "ghr_y", expires_in: 28800, refresh_token_expires_in: 15897600 },
    ]);
    const t = await pollForToken("Iv1.abc", code, { fetchImpl, sleep: async (ms) => void waits.push(ms), now: () => 1_000 });
    expect(waits).toEqual([5000, 5000, 10000]);
    expect(t).toEqual({ accessToken: "ghu_x", refreshToken: "ghr_y", expiresAt: 1_000 + 28800_000, refreshExpiresAt: 1_000 + 15897600_000 });
  });

  it("stops on denial and on expiry", async () => {
    await expect(pollForToken("c", code, { ...noSleep, ...scripted([{ error: "access_denied" }]) })).rejects.toMatchObject({ code: "denied" });
    await expect(pollForToken("c", code, { ...noSleep, ...scripted([{ error: "expired_token" }]) })).rejects.toMatchObject({ code: "expired" });
  });

  it("can be cancelled", async () => {
    const ac = new AbortController();
    ac.abort();
    await expect(pollForToken("c", code, { ...noSleep, signal: ac.signal, ...scripted([]) })).rejects.toBeInstanceOf(DeviceFlowError);
  });

  it("refreshes tokens close to expiry only", () => {
    expect(needsRefresh({ accessToken: "a", expiresAt: 10 * 60_000 }, 0)).toBe(false);
    expect(needsRefresh({ accessToken: "a", expiresAt: 4 * 60_000 }, 0)).toBe(true);
    expect(needsRefresh({ accessToken: "a" }, 0)).toBe(false);
  });
});
