import type { ApiGlobal } from "../../../../../core/shared/workspace";

/** Scenario logins usually store the token under this name, so a pasted token should land in the same variable. */
export const DEFAULT_TOKEN_NAME = "accessToken";

/**
 * What the token dropdown starts on: the connected variable, else the only string variable,
 * else the only token-looking one, else "" (the user picks). null = nothing to pick, enter a new token.
 */
export function defaultTokenChoice(variables: ApiGlobal[], connected: string | null): string | null {
  if (connected) return connected;
  const strings = variables.filter(variable => variable.type === "string");
  if (!strings.length) return null;
  if (strings.length === 1) return strings[0].name;
  const tokens = strings.filter(variable => /token/i.test(variable.name));
  return tokens.length === 1 ? tokens[0].name : "";
}
