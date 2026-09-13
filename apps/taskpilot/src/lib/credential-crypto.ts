/**
 * Credential Encryption/Decryption Utility
 *
 * Uses Node.js crypto module (AES-256-GCM) for secure, portable
 * encryption of credential passwords. Replaces the missing SQL-based
 * encrypt_credential_password / decrypt_credential_password functions.
 *
 * Encrypted format: base64( iv:authTag:ciphertext )
 */

import { createCipheriv, createDecipheriv, randomBytes } from "crypto";

const ALGORITHM = "aes-256-gcm";
const IV_LENGTH = 16;
const AUTH_TAG_LENGTH = 16;
const KEY_LENGTH = 32; // 256 bits

/**
 * Derives a 32-byte key from the configured encryption key string.
 * Uses SHA-256 hash to normalize any key length to 32 bytes.
 */
function deriveKey(secret: string): Buffer {
  const { createHash } = require("crypto") as typeof import("crypto");
  return createHash("sha256").update(secret).digest();
}

function getEncryptionKey(): string {
  const key = process.env.CREDENTIAL_ENCRYPTION_KEY;
  if (!key) {
    if (process.env.NODE_ENV === "production") {
      throw new Error(
        "FATAL: CREDENTIAL_ENCRYPTION_KEY environment variable is not configured."
      );
    }
    console.warn(
      "[Security Warning] CREDENTIAL_ENCRYPTION_KEY is not set. Using dev-only key."
    );
    return "taskpilot-dev-credential-key-32bytes!";
  }
  return key;
}

/**
 * Encrypts a plaintext password string.
 * Returns a base64-encoded string containing IV + auth tag + ciphertext.
 */
export function encryptPassword(plaintext: string): string {
  const key = deriveKey(getEncryptionKey());
  const iv = randomBytes(IV_LENGTH);

  const cipher = createCipheriv(ALGORITHM, key, iv);
  const encrypted = Buffer.concat([
    cipher.update(plaintext, "utf8"),
    cipher.final(),
  ]);
  const authTag = cipher.getAuthTag();

  // Pack as: iv (16) + authTag (16) + ciphertext (variable)
  const packed = Buffer.concat([iv, authTag, encrypted]);
  return packed.toString("base64");
}

/**
 * Decrypts a base64-encoded encrypted password string.
 * Returns the original plaintext, or null if decryption fails.
 */
export function decryptPassword(encryptedBase64: string): string | null {
  try {
    const key = deriveKey(getEncryptionKey());
    const packed = Buffer.from(encryptedBase64, "base64");

    if (packed.length < IV_LENGTH + AUTH_TAG_LENGTH + 1) {
      return null;
    }

    const iv = packed.subarray(0, IV_LENGTH);
    const authTag = packed.subarray(IV_LENGTH, IV_LENGTH + AUTH_TAG_LENGTH);
    const ciphertext = packed.subarray(IV_LENGTH + AUTH_TAG_LENGTH);

    const decipher = createDecipheriv(ALGORITHM, key, iv);
    decipher.setAuthTag(authTag);

    const decrypted = Buffer.concat([
      decipher.update(ciphertext),
      decipher.final(),
    ]);

    return decrypted.toString("utf8");
  } catch {
    console.error("Failed to decrypt credential password");
    return null;
  }
}
