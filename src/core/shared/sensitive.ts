/**
 * Key names whose values are secrets (headers, JSON keys, query parameters, variable names).
 * Used to keep them out of stored data (remembered docs inputs, extraction flags), not to hide them on screen.
 *
 * Most keywords match anywhere in the name, because secrets are often spelled as one lowercase word
 * (csrftoken, apikey). Leaking a secret costs more than forgetting a harmless value, so only
 * spellings that are plainly something else are excluded: "otp" must be a word of its own
 * (otpCode, mfa_otp, OTP) so footprint and hotpot stay ordinary, and "possession" is not a session.
 */
export const sensitiveKeyPattern = /authorization|cookie|passw(?:or)?d|token|secret|api.?key|credential|(?<!pos)session/i;

/** camelCase, snake_case, kebab-case and digits split into words: "OTPCode" → OTP, Code. */
const words = (key: string): string[] => key.match(/[A-Z]+(?![a-z])|[A-Z]?[a-z]+|\d+/g) ?? [];

export function isSensitiveKey(key: string): boolean {
  return sensitiveKeyPattern.test(key) || words(key).some(word => word.toLowerCase() === "otp");
}
