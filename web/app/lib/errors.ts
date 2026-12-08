export function isWalletRejection(err: unknown): boolean {
  return errorChainIncludes(
    err,
    /user (?:rejected|declined)|rejected by user|transaction cancel(?:led|ed)/i
  );
}

function errorChainIncludes(err: unknown, pattern: RegExp): boolean {
  let current: unknown = err;

  while (current instanceof Error) {
    if (pattern.test(current.message)) return true;
    current = current.cause;
  }

  return false;
}
