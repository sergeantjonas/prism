import * as z from 'zod/mini';

/**
 * What an app writes about itself in `portfolio/entry.json`, in its own repo. It is the
 * text of a stranger until `checkFiles` in `src/server/folder.ts` passes it.
 *
 * A change here costs a change in the repo of every app. The number goes up only when an
 * old entry would no longer be right, and Prism then reads both until every repo has moved.
 */
export const FORM = 1;

/** The addresses that Prism uses itself, so no story can have them. */
const OWN_ADDRESSES = ['api', 'architecture', 'assets', 'files', 'health', 'index'];

/** A value that fits, or a sentence that begins with "It should be". */
const value = <T>(fits: (value: unknown) => boolean, should: string) =>
  z.custom<T>((found) => fits(found), { error: should });

const line = (most: number) => value<string>((found) => isLine(found, most), lineOf(most));

/** What `isAddress` asks for, in words. */
export const ADDRESS =
  'an address that starts with https://, as a browser writes it, in at most 300 characters';

const colour = value<string>(
  (found) => typeof found === 'string' && /^#[0-9a-f]{6}$/.test(found),
  'a colour as #rrggbb, with small letters',
);

const room = z.strictObject(
  {
    order: value<number>(
      (found) => Number.isInteger(found) && Number(found) >= 1 && Number(found) <= 99,
      'a whole number from 1 to 99',
    ),
    ground: colour,
    /** The colour of the text on the ground. */
    text: colour,
    /** Where "Open it" leads, or null for an app that visitors cannot open. */
    open: z.nullable(value<string>(isAddress, `${ADDRESS}, or null`)),
    /** The line under the buttons. */
    note: z.nullable(value<string>((found) => isLine(found, 320), `${lineOf(320)}, or null`)),
    /** What someone who cannot see the pictures hears. */
    pictures: z.strictObject({ laptop: line(200), phone: line(200) }, { error: 'an object' }),
  },
  { error: 'an object, or null for an app without a room' },
);

export const entrySchema = z.strictObject(
  {
    form: value<typeof FORM>((found) => found === FORM, `${FORM}, the form that Prism reads`),
    /** The address of its story, and in the names of the styles. */
    id: value<string>(
      (found) =>
        typeof found === 'string' &&
        /^[a-z0-9]+(-[a-z0-9]+)*$/.test(found) &&
        found.length <= 24 &&
        !OWN_ADDRESSES.includes(found),
      `at most 24 of a-z, 0-9 and single dashes, and not ${OWN_ADDRESSES.join(', ')}`,
    ),
    name: line(24),
    sentence: line(100),
    /** On which of the two servers, for the model. */
    runsOn: z.enum(['first', 'second', 'outside'], { error: '"first", "second" or "outside"' }),
    /** Where "Code" leads, or null when nothing may link to its repo. */
    code: z.nullable(
      value<string>(
        (found) =>
          isAddress(found) &&
          /^https:\/\/github\.com\/sergeantjonas\/\w[\w./-]*$/.test(String(found)),
        'an address under https://github.com/sergeantjonas/ with only letters, numbers and ./_-, or null',
      ),
    ),
    /** Null for an app that stands in the model only. */
    room: z.nullable(room),
  },
  { error: 'an object' },
);

export type Entry = z.infer<typeof entrySchema>;
export type Room = z.infer<typeof room>;
export type EntryWithRoom = Entry & { room: Room };

function lineOf(most: number): string {
  return `one line of at most ${most} characters, with letters or numbers and no hidden signs`;
}

/** One line that shows all it has: no signs that nobody sees, or that turn text around. */
export function isLine(found: unknown, most: number): boolean {
  return (
    typeof found === 'string' &&
    found.trim() === found &&
    found !== '' &&
    [...found].length <= most &&
    /[\p{L}\p{N}]/u.test(found) &&
    !HIDDEN.test(found)
  );
}
/** Not the two signs that say how an emoji looks, because a keyboard writes those itself. */
export const HIDDEN = /(?![\ufe0e\ufe0f])[\p{C}\p{Zl}\p{Zp}\p{Default_Ignorable_Code_Point}]/u;

/**
 * An address on another site, written as a browser reads it. That refuses what looks like
 * one site and leads to another, such as a backslash, a name before an @, or `..`.
 */
export function isAddress(found: unknown): boolean {
  if (typeof found !== 'string' || found.length > 300 || !URL.canParse(found)) return false;
  const { protocol, username, password, href } = new URL(found);
  if (protocol !== 'https:' || username !== '' || password !== '') return false;
  return href === found || href === `${found}/`;
}

/** How well two colours can be told apart, from 1 to 21, as WCAG counts it. */
export function contrast(one: string, other: string): number {
  const [light = 0, dark = 0] = [luminance(one), luminance(other)].sort((a, b) => b - a);
  return (light + 0.05) / (dark + 0.05);
}

function luminance(colour: string): number {
  const [red = 0, green = 0, blue = 0] = [1, 3, 5].map((at) => {
    const part = Number.parseInt(colour.slice(at, at + 2), 16) / 255;
    return part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}
