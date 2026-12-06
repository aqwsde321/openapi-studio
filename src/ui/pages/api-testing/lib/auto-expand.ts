/** Every open operation re-renders while typing, so only small specs start with their tags open (operations stay folded). */
export const AUTO_EXPAND_LIMIT = 12;
export const shouldExpandTags = (operationCount: number) => operationCount > 0 && operationCount <= AUTO_EXPAND_LIMIT;
