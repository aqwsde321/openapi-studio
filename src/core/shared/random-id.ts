/** crypto.randomUUID exists only on https and localhost; getRandomValues also works on a plain http page. */
export const randomId = (): string =>
  Array.from(crypto.getRandomValues(new Uint32Array(4)), part => part.toString(16).padStart(8, "0")).join("");
