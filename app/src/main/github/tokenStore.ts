// Stores the GitHub token encrypted with Electron safeStorage, which on macOS uses a key
// kept in the user's Keychain. The token never leaves this Mac and is never shown in the UI.
import { safeStorage, app } from "electron";
import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { TokenSet } from "./deviceFlow";

const file = () => join(app.getPath("userData"), "github-token.bin");

export const tokenStore = {
  load(): TokenSet | null {
    if (!existsSync(file()) || !safeStorage.isEncryptionAvailable()) return null;
    try {
      return JSON.parse(safeStorage.decryptString(readFileSync(file())));
    } catch {
      return null;
    }
  },
  save(t: TokenSet) {
    if (!safeStorage.isEncryptionAvailable()) throw new Error("Secure storage (Keychain) isn't available on this Mac.");
    writeFileSync(file(), safeStorage.encryptString(JSON.stringify(t)), { mode: 0o600 });
  },
  clear() {
    rmSync(file(), { force: true });
  },
};
