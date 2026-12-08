import {
  isSolanaError,
  SOLANA_ERROR__INSTRUCTION_ERROR__CUSTOM,
} from "@solana/kit";

export function isWalletRejection(err: unknown): boolean {
  return errorChainIncludes(
    err,
    /user (?:rejected|declined)|rejected by user|transaction cancel(?:led|ed)/i
  );
}

export function parseTransactionError(err: unknown): string {
  if (isWalletRejection(err)) {
    return "Transaction was rejected by the wallet.";
  }

  const message = getDeepestMessage(err);
  return message.length > 200 ? `${message.slice(0, 200)}...` : message;
}

function errorChainIncludes(err: unknown, pattern: RegExp): boolean {
  let current: unknown = err;

  while (current instanceof Error) {
    if (pattern.test(current.message)) return true;
    current = current.cause;
  }

  return false;
}

export function isCustomProgramError(err: unknown, code: number): boolean {
  let current: unknown = err;

  while (current instanceof Error) {
    if (
      isSolanaError(current, SOLANA_ERROR__INSTRUCTION_ERROR__CUSTOM) &&
      current.context.code === code
    ) {
      return true;
    }
    current = current.cause;
  }

  return false;
}

function getDeepestMessage(err: unknown): string {
  let deepest = err instanceof Error ? err.message : String(err);
  let current: unknown = err;

  while (current instanceof Error && current.cause) {
    current = current.cause;
    if (current instanceof Error) {
      deepest = current.message;
    }
  }

  return deepest;
}
