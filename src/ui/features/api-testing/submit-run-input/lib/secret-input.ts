const SECRET =
  /(password|passwd|passphrase|passcode|pwd|pw|secret|token|jwt)\b|\b(pass|credentials?|(api|access|private|secret|auth) ?key)\b|비밀번호|패스워드|암호|시크릿|토큰|(api|인증|비밀) ?키/;
/** "userPW", "X-API-KEY" and "access_token" all read as separate lowercase words. */
const words = (text: string): string =>
  text
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/([A-Z])([A-Z][a-z])/g, "$1 $2")
    .toLowerCase()
    .replace(/[^a-z가-힣]+/g, " ");

/** Inputs named like credentials are masked while typing; the run result still shows what was sent. */
export function isSecretInput({ name, label }: { name: string; label?: string }): boolean {
  return SECRET.test(words(name)) || (label !== undefined && SECRET.test(words(label)));
}
