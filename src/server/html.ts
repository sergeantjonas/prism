/**
 * A piece of HTML that goes into a page as it is. Only code can make one: what comes from
 * JSON or from a file is never an instance of this class.
 */
export class Html {
  readonly text: string;
  constructor(text: string) {
    this.text = text;
  }
}

type Value = Html | string | number | false | null | undefined | readonly Value[];

/**
 * Makes HTML from a template, with every value safe as text or between the double quotes of
 * an attribute. Anywhere else a value is refused. It does not look at where a link leads:
 * check an address before it gets here. The security policy is the second lock (`headers.ts`).
 */
export function html(literals: TemplateStringsArray, ...values: Value[]): Html {
  let text = literals[0] ?? '';
  let place = walk(TEXT, text);
  for (const [index, value] of values.entries()) {
    const written = write(value);
    // Only an `Html` still has one of these signs, and it could end the attribute.
    if (!canTakeValue(place) || (place.in === 'tag' && /[<>"']/.test(written))) {
      throw new Error(`A value cannot stand after: ${text.slice(-40)}`);
    }
    const next = literals[index + 1] ?? '';
    text += written + next;
    place = walk(walk(place, written), next);
  }
  if (place.in !== 'text') throw new Error(`This ends inside a tag: ${text.slice(-40)}`);
  return new Html(text);
}

/** Where a piece of HTML ends. `tag` is what of a tag is written so far. */
type Place = { in: 'text' | 'tag'; tag: string; quote: string };
const TEXT: Place = { in: 'text', tag: '', quote: '' };

// Other rules for signs and quotes hold in these. The security policy refuses a script or
// a style that is written in a page, and one that is a file goes in index.html.
const REFUSED = /^<(!--|script|style)$/i;

function walk(from: Place, text: string): Place {
  let { in: where, tag, quote } = from;
  for (const sign of text) {
    if (where === 'text') {
      if (sign === '<') [where, tag] = ['tag', '<'];
    } else if (tag === '<' && !/[a-z/!]/i.test(sign)) {
      // A loose <, as in "1 < 2".
      if (sign !== '<') where = 'text';
    } else if (quote === '' && sign === '>') {
      where = 'text';
    } else {
      if (sign === quote) quote = '';
      else if (quote === '' && /["']/.test(sign) && /=\s*$/.test(tag)) quote = sign;
      tag += sign;
      if (REFUSED.test(tag)) throw new Error(`A page cannot have ${tag} in it.`);
    }
  }
  return { in: where, tag, quote };
}

function canTakeValue({ in: where, tag, quote }: Place): boolean {
  if (where === 'text') return true;
  // A browser reads these attributes as code or as a page, whatever signs are made safe.
  return quote === '"' && !/[\s"'/](on[a-z]+|style|srcdoc)\s*=\s*"[^"]*$/i.test(tag);
}

function write(value: Value): string {
  if (value === null || value === undefined || value === false) return '';
  if (value instanceof Html) return value.text;
  if (Array.isArray(value)) return value.map(write).join('');
  if (typeof value === 'object') throw new Error('An object cannot be written in a page.');
  return String(value).replace(/[&<>"']/g, (sign) => `&#${sign.charCodeAt(0)};`);
}
