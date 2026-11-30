/**
 * Browser-Native Cryptography Utilities (Web Crypto API)
 * Provides SHA-1 (HIBP k-anonymity), SHA-256 (Gravatar & File Hashing),
 * and PBKDF2 + AES-GCM authenticated encryption for workspace backups.
 */

function bufferToHex(buffer) {
  return [...new Uint8Array(buffer)]
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function bufferToBase64(buffer) {
  let binary = '';
  const bytes = new Uint8Array(buffer);
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function base64ToBuffer(base64) {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export const cryptoUtils = {
  async sha1(text) {
    const data = new TextEncoder().encode(text);
    const hash = await crypto.subtle.digest('SHA-1', data);
    return bufferToHex(hash).toUpperCase();
  },

  async sha256(text) {
    const data = new TextEncoder().encode(text);
    const hash = await crypto.subtle.digest('SHA-256', data);
    return bufferToHex(hash);
  },

  async hashFile(file) {
    const buffer = await file.arrayBuffer();
    const [sha1Buf, sha256Buf, sha512Buf] = await Promise.all([
      crypto.subtle.digest('SHA-1', buffer),
      crypto.subtle.digest('SHA-256', buffer),
      crypto.subtle.digest('SHA-512', buffer)
    ]);
    return {
      name: file.name,
      size: file.size,
      type: file.type || 'application/octet-stream',
      sha1: bufferToHex(sha1Buf),
      sha256: bufferToHex(sha256Buf),
      sha512: bufferToHex(sha512Buf)
    };
  },

  async encryptJSON(obj, password) {
    const enc = new TextEncoder();
    const salt = crypto.getRandomValues(new Uint8Array(16));
    const iv = crypto.getRandomValues(new Uint8Array(12));

    const keyMaterial = await crypto.subtle.importKey(
      'raw',
      enc.encode(password),
      'PBKDF2',
      false,
      ['deriveKey']
    );

    const key = await crypto.subtle.deriveKey(
      { name: 'PBKDF2', salt, iterations: 120000, hash: 'SHA-256' },
      keyMaterial,
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt']
    );

    const ciphertext = await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv },
      key,
      enc.encode(JSON.stringify(obj))
    );

    return {
      encrypted: true,
      cipher: 'AES-256-GCM',
      salt: bufferToBase64(salt),
      iv: bufferToBase64(iv),
      data: bufferToBase64(ciphertext)
    };
  },

  async decryptJSON(envelope, password) {
    const enc = new TextEncoder();
    const dec = new TextDecoder();
    const salt = base64ToBuffer(envelope.salt);
    const iv = base64ToBuffer(envelope.iv);
    const ciphertext = base64ToBuffer(envelope.data);

    const keyMaterial = await crypto.subtle.importKey(
      'raw',
      enc.encode(password),
      'PBKDF2',
      false,
      ['deriveKey']
    );

    const key = await crypto.subtle.deriveKey(
      { name: 'PBKDF2', salt, iterations: 120000, hash: 'SHA-256' },
      keyMaterial,
      { name: 'AES-GCM', length: 256 },
      false,
      ['decrypt']
    );

    const plaintext = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv },
      key,
      ciphertext
    );

    return JSON.parse(dec.decode(plaintext));
  }
};