// A disown is a successful transaction with a top-level memo "namesake:disown:<mint>", signed by the fee payer.
import { decodeBase58, isAddress } from './base58.ts';
import type { Cluster } from './types.ts';

export const MEMO_PROGRAM_IDS = [
  'Memo4c2pN8afCj432Lb7RMVKi9PbQnnW7ewFFaV3oAH', // v4, sent by the web client
  'MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr',
  'Memo1UhkJRfHyvLMcVucJwxXeuD728EqVDDwQDxFMNo',
];
const PREFIX = 'namesake:disown:';

export type VerifyResult =
  | { ok: true; mint: string; wallet: string; memo: string; blockTime: number | null }
  | { ok: false; status: 404 | 422 | 503; code: 'tx_not_found' | 'not_a_disown' | 'rpc_unavailable' };

export function rpcUrlFor(cluster: Cluster, override?: string): string {
  return override || (cluster === 'devnet' ? 'https://api.devnet.solana.com' : 'https://api.mainnet-beta.solana.com');
}

/** The text of a jsonParsed memo instruction, or null if it cannot be read. */
function memoText(instruction: any): string | null {
  if (typeof instruction.parsed === 'string') return instruction.parsed;
  const bytes = typeof instruction.data === 'string' ? decodeBase58(instruction.data) : null;
  if (!bytes) return null;
  try {
    return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes);
  } catch {
    return null;
  }
}

export function parseDisownTx(result: any): VerifyResult {
  if (result === null) return { ok: false, status: 404, code: 'tx_not_found' };
  const rejected: VerifyResult = { ok: false, status: 422, code: 'not_a_disown' };
  if (result.meta?.err !== null) return rejected;

  const { accountKeys, instructions } = result.transaction?.message ?? {};
  if (!Array.isArray(accountKeys) || !Array.isArray(instructions)) return rejected;
  const memo = instructions
    .filter((i: any) => MEMO_PROGRAM_IDS.includes(i?.programId))
    .map(memoText)
    .find((text: string | null) => text?.startsWith(PREFIX) && isAddress(text.slice(PREFIX.length)));
  const payer = accountKeys[0];
  if (!memo || payer?.signer !== true || typeof payer.pubkey !== 'string') return rejected;

  return { ok: true, mint: memo.slice(PREFIX.length), wallet: payer.pubkey, memo, blockTime: result.blockTime ?? null };
}

export interface VerifyOptions {
  rpcUrl: string;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}

export async function verifyDisown(signature: string, opts: VerifyOptions): Promise<VerifyResult> {
  const { rpcUrl, fetchImpl = fetch, timeoutMs = 10_000 } = opts;
  const unavailable: VerifyResult = { ok: false, status: 503, code: 'rpc_unavailable' };
  let body: any;
  try {
    const res = await fetchImpl(rpcUrl, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'getTransaction',
        params: [signature, { encoding: 'jsonParsed', maxSupportedTransactionVersion: 1, commitment: 'confirmed' }],
      }),
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) return unavailable;
    body = await res.json();
  } catch {
    return unavailable;
  }
  if (body?.error || body?.result === undefined) return unavailable;
  return parseDisownTx(body.result);
}
