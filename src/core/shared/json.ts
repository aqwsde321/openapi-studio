import type { Json } from "./scenario";

/** Digits of an integer JavaScript would round (64-bit ids); they are kept as text instead. */
export const isBigInteger = (value: unknown): value is string =>
  typeof value === "string" && /^-?[1-9]\d{15,}$/.test(value) && String(Number(value)) !== value;

/** An integer read exactly (from YAML), by the same rule as parseJson. */
export function fromBigInt(value: bigint): number | string {
  const digits = String(value);
  return isBigInteger(digits) ? digits : Number(digits);
}

/** JSON.parse that keeps the exact digits of integers too big for a JavaScript number, as strings. */
export function parseJson(text: string): Json {
  const parsed = JSON.parse(text) as Json;
  if (!/\d{16}/.test(text)) return parsed;
  // Already valid JSON, so every match is a whole string or a whole number.
  return JSON.parse(
    text.replace(/"[^"\\]*(?:\\.[^"\\]*)*"|-?\d[\d.eE+-]*/g, token => (isBigInteger(token) ? `"${token}"` : token)),
  ) as Json;
}
