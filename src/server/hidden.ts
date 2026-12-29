/**
 * Repos that Prism never shows, whatever their folder says, by their name on GitHub. A repo
 * on this list also loses its copy. For when something has to go and its own repo cannot
 * help: it takes a merge and a deploy here.
 */
export const HIDDEN: readonly string[] = [];

/** GitHub takes a name in any case, so this does too. */
export const isIn = (hidden: readonly string[], name: string): boolean =>
  hidden.some((one) => one.toLowerCase() === name.toLowerCase());
