const SECRET = /(^|[^a-z])(pass(word|wd)?|pwd|secret|token)([^a-z]|$)|(Pass(word|wd)?|Pwd|Secret|Token)(?![a-z])|비밀번호|암호|토큰/;

/** Inputs named like credentials are masked while typing; the run result still shows what was sent. */
export function isSecretInput({ name, label }: { name: string; label?: string }): boolean {
  return SECRET.test(name) || (label !== undefined && SECRET.test(label));
}
