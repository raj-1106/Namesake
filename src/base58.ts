const ALPHABET = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
const MAX_LENGTH = 90; // a 64-byte signature is at most 88 characters

export function decodeBase58(text: string): Uint8Array | null {
  if (text.length > MAX_LENGTH) return null;
  let value = 0n;
  for (const ch of text) {
    const digit = ALPHABET.indexOf(ch);
    if (digit < 0) return null;
    value = value * 58n + BigInt(digit);
  }
  const bytes: number[] = [];
  for (; value > 0n; value >>= 8n) bytes.unshift(Number(value & 0xffn));
  const zeros = text.length - text.replace(/^1+/, '').length;
  return new Uint8Array([...new Array<number>(zeros).fill(0), ...bytes]);
}

export const isAddress = (text: string): boolean => decodeBase58(text)?.length === 32;
export const isSignature = (text: string): boolean => decodeBase58(text)?.length === 64;
