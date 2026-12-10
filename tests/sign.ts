// Test-only wallet: an ed25519 keypair that signs profile messages.
import { generateKeyPairSync, sign } from 'node:crypto';
import { buildAlertMessage, buildProfileMessage } from '../src/profile-auth.ts';

const ALPHABET = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';

export function encodeBase58(bytes: Uint8Array): string {
  let value = BigInt(`0x0${Buffer.from(bytes).toString('hex')}`);
  let text = '';
  for (; value > 0n; value /= 58n) text = ALPHABET[Number(value % 58n)] + text;
  for (let i = 0; i < bytes.length && bytes[i] === 0; i++) text = `1${text}`;
  return text;
}

let nonces = 0;

export function createSigner() {
  const { publicKey, privateKey } = generateKeyPairSync('ed25519');
  const wallet = encodeBase58(Buffer.from(publicKey.export({ format: 'jwk' }).x!, 'base64url'));
  return {
    wallet,
    /** The request body for a profile, with a fresh nonce and a signature over the fields as given. */
    profileBody(
      profile: any,
      issuedAt: number,
      nonce = String(++nonces).padStart(16, 'n'),
      deployment: { site: string; cluster: string } = { site: 'http://web.local', cluster: 'devnet' },
    ) {
      const tickers = Array.isArray(profile.tickers) ? profile.tickers : []; // invalid bodies are signed too
      const message = buildProfileMessage({ ...profile, ...deployment, tickers, wallet, nonce, issuedAt });
      return { ...profile, nonce, issuedAt, signature: encodeBase58(sign(null, Buffer.from(message), privateKey)) };
    },
    /** The request body for an alert link or unlink, with a fresh nonce. */
    alertBody(
      action: 'link' | 'unlink',
      issuedAt: number,
      nonce = String(++nonces).padStart(16, 'a'),
      deployment: { site: string; cluster: 'devnet' | 'mainnet-beta' } = { site: 'http://web.local', cluster: 'devnet' },
    ) {
      const message = buildAlertMessage({ ...deployment, wallet, action, nonce, issuedAt });
      return { nonce, issuedAt, signature: encodeBase58(sign(null, Buffer.from(message), privateKey)) };
    },
  };
}
