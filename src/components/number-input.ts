/**
 * Keeps only what a non-negative number can hold while it is typed or pasted: digits and, when decimals are
 * allowed, one separator (comma or point, written as `separator`) followed by at most `decimals` digits. No sign,
 * exponent or letters.
 */
export function cleanNumber(raw: string, decimals: number, separator = ","): string {
  let out = "";
  let sep = false;
  let after = 0;
  for (const ch of raw) {
    if (ch >= "0" && ch <= "9") {
      if (sep) {
        if (after >= decimals) continue;
        after++;
      }
      out += ch;
    } else if (ch === "," || ch === ".") {
      // A second separator, or any with whole numbers only, ends the number: "12.5" stays 12, not 125.
      if (decimals === 0 || sep) break;
      sep = true;
      out += out === "" ? `0${separator}` : separator;
    }
  }
  return out;
}

/** Decimal places a field allows, from its step (1 → 0, 0.1 → 1, 0.001 → 3). */
export function decimalsOf(step: number | undefined): number {
  if (!step || step >= 1) return 0;
  return Math.min(6, Math.max(0, Math.ceil(-Math.log10(step) - 1e-9)));
}
