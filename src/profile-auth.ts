// A profile change must be signed by the wallet it belongs to. The web app builds the same message.
import { createPublicKey, verify } from 'node:crypto';
import { decodeBase58 } from './base58.ts';
import type { Cluster } from './types.ts';

export interface ProfileMessage {
  /** The web app's origin and the cluster, so a signature is only good for this deployment. */
  site: string;
  cluster: Cluster;
  wallet: string;
  name: string;
  tickers: string[];
  xHandle: string;
  nonce: string;
  issuedAt: number;
}

/** The fields exactly as sent in the request, before any trimming. */
export function buildProfileMessage(p: ProfileMessage): string {
  return [
    'Namesake profile',
    `site: ${p.site}`,
    `cluster: ${p.cluster}`,
    `wallet: ${p.wallet}`,
    `name: ${p.name}`,
    `tickers: ${p.tickers.join(',')}`,
    `x: ${p.xHandle}`,
    `nonce: ${p.nonce}`,
    `issued: ${p.issuedAt}`,
  ].join('\n');
}

// The y coordinates (little-endian hex, sign bit cleared) of the Ed25519 points of order 1, 2, 4 and 8.
// Anyone can forge a signature for such a key. With either sign bit they cover the 8 canonical
// encodings and the non-canonical ones.
const SMALL_ORDER_KEYS = new Set([
  '0000000000000000000000000000000000000000000000000000000000000000', // order 4
  '0100000000000000000000000000000000000000000000000000000000000000', // order 1
  'ecffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff7f', // order 2
  'edffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff7f', // order 4, non-canonical 0
  'eeffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff7f', // order 1, non-canonical 1
  '26e8958fc2b227b045c3f489f2ef98f0d5dfac05d3c63339b13802886d53fc05', // order 8
  'c7176a703d4dd84fba3c0b760d10670f2a2053fa2c39ccc64ec7fd7792ac037a', // order 8
]);

/** wallet and signature must already be valid base58 of 32 and 64 bytes. */
export function verifyProfileSignature(wallet: string, message: string, signature: string): boolean {
  const bytes = Buffer.from(decodeBase58(wallet)!);
  const y = Buffer.from(bytes);
  y[31] &= 0x7f;
  if (SMALL_ORDER_KEYS.has(y.toString('hex'))) return false;
  try {
    const x = bytes.toString('base64url');
    const key = createPublicKey({ key: { kty: 'OKP', crv: 'Ed25519', x }, format: 'jwk' });
    return verify(null, Buffer.from(message, 'utf8'), key, decodeBase58(signature)!);
  } catch {
    return false; // a key the crypto library cannot use
  }
}

export interface AlertMessage {
  site: string;
  cluster: Cluster;
  wallet: string;
  action: 'link' | 'unlink';
  nonce: string;
  issuedAt: number;
}

/** Own first line and an action field, so a profile signature can never pass as an alert one or the reverse. */
export function buildAlertMessage(p: AlertMessage): string {
  return [
    'Namesake alerts',
    `site: ${p.site}`,
    `cluster: ${p.cluster}`,
    `wallet: ${p.wallet}`,
    `action: ${p.action}`,
    `nonce: ${p.nonce}`,
    `issued: ${p.issuedAt}`,
  ].join('\n');
}

/** Same age limit as a profile change, in seconds. */
export const MAX_ALERT_AGE = 300;

/** wallet and signature must already be valid base58 of 32 and 64 bytes. The caller still has to spend the nonce. */
export function verifyAlert(m: AlertMessage, signature: string, now: number): 'ok' | 'stale' | 'bad_signature' {
  if (Math.abs(now - m.issuedAt) > MAX_ALERT_AGE) return 'stale';
  return verifyProfileSignature(m.wallet, buildAlertMessage(m), signature) ? 'ok' : 'bad_signature';
}
