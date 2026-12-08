// Characters that read as another letter. Applied to both sides, so only equivalence matters.
const LOOKALIKES: Record<string, string> = {
  // digits and symbols
  '0': 'o', '1': 'i', '3': 'e', '4': 'a', '5': 's', '7': 't', '@': 'a', '$': 's', '|': 'i', l: 'i',
  // Cyrillic
  а: 'a', в: 'b', е: 'e', к: 'k', м: 'm', н: 'h', о: 'o', р: 'p', с: 'c', т: 't', у: 'y', х: 'x',
  і: 'i', ј: 'j', ѕ: 's',
  // Greek
  α: 'a', ε: 'e', ι: 'i', κ: 'k', ν: 'v', ο: 'o', ρ: 'p', τ: 't', υ: 'u', χ: 'x',
};

// Below this length a term must be a whole word; longer terms also match inside glued names.
const MIN_SUBSTRING_LENGTH = 6;

function words(text: string): string[] {
  const folded = Array.from(
    text
      .normalize('NFKD') // fullwidth and styled letters become plain, accents split off
      .replace(/[\p{M}\p{Cf}]/gu, '') // accents and zero-width characters
      .toLowerCase()
      .replace(/(^|\s)\$+/g, '$1'), // a leading $ marks a ticker; elsewhere it stands for s
    (ch) => LOOKALIKES[ch] ?? ch,
  ).join('');
  return folded.split(/[^\p{L}\p{N}]+/u).filter(Boolean);
}

export function normalize(text: string): string {
  return words(text).join('');
}

function containsWords(haystack: string[], needle: string): boolean {
  for (let start = 0; start < haystack.length; start++) {
    let joined = '';
    for (let end = start; end < haystack.length && joined.length < needle.length; end++) {
      joined += haystack[end];
      if (joined === needle) return true;
    }
  }
  return false;
}

export function matches(term: string, name: string | null, symbol: string | null): boolean {
  const needle = normalize(term);
  if (!needle) return false;
  if (symbol && normalize(symbol) === needle) return true;
  if (!name) return false;
  const parts = words(name);
  return containsWords(parts, needle) || (needle.length >= MIN_SUBSTRING_LENGTH && parts.join('').includes(needle));
}
