/**
 * Fail-closed AES-256-GCM secret box for OAuth tokens and BYO client secrets.
 * Requires STORAGE_ENCRYPTION_KEY (min 32 chars). Supports key rotation via version prefix.
 *
 * Format: v{keyVersion}:{base64(iv|authTag|ciphertext)}
 * AAD = connectionId so ciphertext cannot be copied across rows.
 */

import { createCipheriv, createDecipheriv, createHash, randomBytes } from "crypto";

const ALGORITHM = "aes-256-gcm";
const IV_LENGTH = 16;
const AUTH_TAG_LENGTH = 16;

function deriveKey(secret: string): Buffer {
  return createHash("sha256").update(secret).digest();
}

function getKeyForVersion(version: number): string {
  if (version === 2) {
    const v2 = process.env.STORAGE_ENCRYPTION_KEY_V2;
    if (v2 && v2.length >= 32) return v2;
  }
  const v1 =
    process.env.STORAGE_ENCRYPTION_KEY_V1 || process.env.STORAGE_ENCRYPTION_KEY;
  if (!v1 || v1.length < 32) {
    throw new Error(
      "STORAGE_ENCRYPTION_KEY must be set and at least 32 characters (fail-closed for OAuth secrets)"
    );
  }
  return v1;
}

export function getCurrentKeyVersion(): number {
  if (process.env.STORAGE_ENCRYPTION_KEY_V2 && process.env.STORAGE_ENCRYPTION_KEY_V2.length >= 32) {
    return 2;
  }
  return 1;
}

/** Assert encryption is configured — call at process start for storage routes. */
export function assertStorageEncryptionConfigured(): void {
  getKeyForVersion(getCurrentKeyVersion());
}

export function encryptSecret(plaintext: string, aad: string, keyVersion?: number): string {
  const version = keyVersion ?? getCurrentKeyVersion();
  const key = deriveKey(getKeyForVersion(version));
  const iv = randomBytes(IV_LENGTH);
  const cipher = createCipheriv(ALGORITHM, key, iv);
  cipher.setAAD(Buffer.from(aad, "utf8"));
  const encrypted = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const authTag = cipher.getAuthTag();
  const packed = Buffer.concat([iv, authTag, encrypted]);
  return `v${version}:${packed.toString("base64")}`;
}

export function decryptSecret(encrypted: string, aad: string): string | null {
  try {
    const match = /^v(\d+):(.+)$/.exec(encrypted);
    if (!match) return null;
    const version = Number(match[1]);
    const packed = Buffer.from(match[2], "base64");
    if (packed.length < IV_LENGTH + AUTH_TAG_LENGTH + 1) return null;

    const key = deriveKey(getKeyForVersion(version));
    const iv = packed.subarray(0, IV_LENGTH);
    const authTag = packed.subarray(IV_LENGTH, IV_LENGTH + AUTH_TAG_LENGTH);
    const ciphertext = packed.subarray(IV_LENGTH + AUTH_TAG_LENGTH);

    const decipher = createDecipheriv(ALGORITHM, key, iv);
    decipher.setAAD(Buffer.from(aad, "utf8"));
    decipher.setAuthTag(authTag);
    const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
    return decrypted.toString("utf8");
  } catch {
    console.error("[secret-box] Failed to decrypt secret");
    return null;
  }
}

/** Re-encrypt with the current key version (for rotation jobs). */
export function reencryptSecret(encrypted: string, aad: string): string | null {
  const plain = decryptSecret(encrypted, aad);
  if (plain === null) return null;
  return encryptSecret(plain, aad);
}
