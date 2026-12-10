/** Parse pasted dotenv content as literal string values; never expand variables or run commands. */
export function parseDotenv(source: string): Record<string, string> {
  if (new TextEncoder().encode(source).length > 1_000_000) throw new Error(".env 내용은 1MB 이하로 입력하세요.");
  const entries: Array<[string, string]> = [];
  const names = new Set<string>();
  const lines = source
    .replace(/^\uFEFF/, "")
    .replace(/\r\n?/g, "\n")
    .split("\n");
  for (let index = 0; index < lines.length; index++) {
    const line = lines[index].trim();
    if (!line || line.startsWith("#")) continue;
    const number = index + 1;
    const fail = () => new Error(`${number}번째 줄: 변수 이름과 KEY=value 형식을 확인하세요.`);
    const match = /^(?:export\s+)?([A-Za-z][A-Za-z0-9_]*)\s*=\s*(.*)$/.exec(line);
    if (!match) throw fail();
    const [, name, raw] = match;
    if (names.has(name)) throw new Error(`${number}번째 줄: 같은 변수 이름이 중복되었습니다.`);
    let value = raw;
    if (raw.startsWith('"') || raw.startsWith("'")) {
      const quote = raw[0];
      let rest = raw.slice(1),
        end = -1;
      for (;;) {
        for (let i = 0; i < rest.length; i++) {
          if (quote === '"' && rest[i] === "\\") {
            i++;
            continue;
          }
          if (rest[i] === quote) {
            end = i;
            break;
          }
        }
        if (end >= 0) break;
        if (++index >= lines.length) throw fail();
        rest += `\n${lines[index]}`;
      }
      if (!/^\s*(?:#.*)?$/.test(rest.slice(end + 1))) throw fail();
      value = rest.slice(0, end);
      if (quote === '"') value = value.replace(/\\([nr"\\])/g, (_, char: string) => ({ n: "\n", r: "\r", '"': '"', "\\": "\\" })[char]!);
    } else value = raw.split("#", 1)[0].trim();
    names.add(name);
    entries.push([name, value]);
  }
  if (!entries.length) throw new Error("등록할 변수를 KEY=value 형식으로 입력하세요.");
  return Object.fromEntries(entries);
}
