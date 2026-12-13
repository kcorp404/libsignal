// SPDX-License-Identifier: AGPL-3.0-only
import { ed25519 } from '@noble/curves/ed25519.js';
import { wordlist } from '@scure/bip39/wordlists/english.js';
import init, { protocol } from './public/pkg/received.js';
const bytes = (s) => new TextEncoder().encode(s);
export const random = (n) => crypto.getRandomValues(new Uint8Array(n));
export const b64 = (a) => {
  let s = '';
  for (let i = 0; i < a.length; i += 8192) s += String.fromCharCode(...a.subarray(i, i + 8192));
  return btoa(s);
};
const unpack = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
export const hash = async (v) => new Uint8Array(await crypto.subtle.digest('SHA-256', bytes(v)));
export const start = (module_or_path) => init({ module_or_path });
export const run = (data) => JSON.parse(protocol(data === 'generate' ? data : JSON.stringify(data), Date.now()));
// 2048 entries, 11 bits per independent word, no mnemonic checksum.
export function fresh() {
  return Array.from(crypto.getRandomValues(new Uint16Array(16)), (i) => wordlist[i & 2047]).join(' ');
}
export async function credentials(user, input) {
  const phrase = input.trim().toLowerCase().split(/\s+/);
  if (phrase.length !== 16 || !phrase.every((w) => wordlist.includes(w)))
    throw Error('Enter the 16 words in their original order.');
  const base = await crypto.subtle.importKey('raw', bytes(phrase.join(' ')), 'HKDF', false, ['deriveBits']);
  const derive = async (purpose) =>
    new Uint8Array(
      await crypto.subtle.deriveBits(
        { name: 'HKDF', salt: bytes('Received-v1|' + user), info: bytes(purpose), hash: 'SHA-256' },
        base,
        256
      )
    );
  const seed = await derive('login');
  const vaultKey = await crypto.subtle.importKey('raw', await derive('vault'), 'AES-GCM', false, [
    'encrypt',
    'decrypt',
  ]);
  const token = b64(random(32)),
    tokenHash = b64(await hash(token));
  const aad = (version) => bytes('Received-v1|' + user + '|' + version);
  return {
    token,
    tokenHash,
    pub: b64(ed25519.getPublicKey(seed)),
    proof: (challenge) => b64(ed25519.sign(bytes(['Received-v1', user, challenge, tokenHash].join('|')), seed)),
    forget: () => seed.fill(0),
    seal: async (obj, version) => {
      const iv = random(12),
        cipher = await crypto.subtle.encrypt(
          { name: 'AES-GCM', iv, additionalData: aad(version) },
          vaultKey,
          bytes(JSON.stringify(obj))
        );
      const out = new Uint8Array(12 + cipher.byteLength);
      out.set(iv);
      out.set(new Uint8Array(cipher), 12);
      return b64(out);
    },
    open: async (s, version) => {
      const raw = unpack(s);
      const data = await crypto.subtle.decrypt(
        { name: 'AES-GCM', iv: raw.slice(0, 12), additionalData: aad(version) },
        vaultKey,
        raw.slice(12)
      );
      return JSON.parse(new TextDecoder().decode(data));
    },
  };
}
