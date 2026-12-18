/** The length of a block, of a key and of an IV in AES-128, in bytes. */
export const AES_BLOCK_LENGTH = 16;

function importKey(key: Uint8Array) {
  return crypto.subtle.importKey(
    'raw',
    Uint8Array.from(key),
    'AES-CBC',
    false,
    ['encrypt', 'decrypt'],
  );
}

/** Encrypts with AES-CBC, padded with PKCS#7. */
export async function encryptAesCbc(
  plaintext: Uint8Array,
  key: Uint8Array,
  iv: Uint8Array,
): Promise<Uint8Array> {
  const encrypted = await crypto.subtle.encrypt(
    { name: 'AES-CBC', iv: Uint8Array.from(iv) },
    await importKey(key),
    Uint8Array.from(plaintext),
  );
  return new Uint8Array(encrypted);
}

/** Decrypts AES-CBC padded with PKCS#7. Undefined when the bytes are not whole blocks or the padding is wrong. */
export async function decryptAesCbc(
  ciphertext: Uint8Array,
  key: Uint8Array,
  iv: Uint8Array,
): Promise<Uint8Array | undefined> {
  if (ciphertext.length === 0 || ciphertext.length % AES_BLOCK_LENGTH !== 0) {
    return undefined;
  }
  try {
    const decrypted = await crypto.subtle.decrypt(
      { name: 'AES-CBC', iv: Uint8Array.from(iv) },
      await importKey(key),
      Uint8Array.from(ciphertext),
    );
    return new Uint8Array(decrypted);
  } catch {
    return undefined;
  }
}
