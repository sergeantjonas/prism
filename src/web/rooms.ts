import './model.ts';

// The rooms slide with CSS alone. This measures how high they are, says whether they slide, and
// keeps in sight what the sliding would hide. Without it they follow each other as a normal page:
// the styles wait for the class `slides`.

const rooms = [...document.querySelectorAll<HTMLElement>('.opening, .room, .model')];

const root = document.documentElement;
// As high as the small window of the browser, `svh`, whatever height the rooms have.
const probe = document.createElement('div');
probe.className = 'probe';
// Firefox on an iPhone makes the window itself lower and higher when its bars come and go, and
// `svh` with it: by about 125 pixels in a recording of an iPhone 15 Pro Max. What grows by more
// than this is another window, such as one that no longer shares the screen.
const BARS = 200;

// Not `innerWidth`, which also changes when someone zooms in with two fingers.
const width = () => root.clientWidth;

let size = { width: 0, height: 0 };
/** Where each room begins without sliding, and how high it is. */
let places: { top: number; height: number }[] = [];
/** The room in which the page stands, and how much of it is past the top of the window. */
let standing = { room: 0, past: 0 };

const look = () => {
  // A phone that is turned scrolls by itself before the rooms have their new height.
  if (width() !== size.width) return;
  const room = places.findLastIndex(({ top }) => top <= scrollY + 1);
  const { top, height } = places[room] ?? { top: 0, height: 0 };
  standing = { room: Math.max(room, 0), past: height ? (scrollY - top) / height : 0 };
};

const measure = () => {
  let top = 0;
  places = rooms.map((room) => {
    const { height } = room.getBoundingClientRect();
    top += height;
    return { top: top - height, height };
  });
  // A room that is larger than the window would stop sliding with its end still below it.
  for (const [at, room] of rooms.entries())
    room.classList.toggle('tall', (places[at]?.height ?? 0) > size.height + 1);
};

const follow = () => {
  const { height } = probe.getBoundingClientRect();
  const grown = height - size.height;
  const isSame = width() === size.width;
  if (height === 0 || (isSame && grown === 0)) return;
  // Higher rooms would move the page under the finger. Lower ones have to, or they do not fit.
  if (isSame && grown > 0 && grown < BARS && matchMedia('(pointer: coarse)').matches) return;
  const isFirst = size.height === 0;
  size = { width: width(), height };
  root.style.setProperty('--measured', `${height}px`);
  // Not in a low window. Asked here and not in the styles, where the bars could start and stop it.
  const letter = Number.parseFloat(getComputedStyle(probe).fontSize);
  root.classList.toggle('slides', height >= 38.75 * letter);
  measure();
  const place = places[standing.room];
  if (!isFirst && place)
    scrollTo({ top: place.top + standing.past * place.height, behavior: 'instant' });
  look();
};

if (rooms.length > 0) {
  document.body.append(probe);
  follow();
  addEventListener('scroll', look, { passive: true });
  const sizes = new ResizeObserver(() => {
    follow();
    measure();
    look();
  });
  for (const each of [probe, ...rooms]) sizes.observe(each);
}

// Going back with the keyboard, the next room still covers the button that gets the focus.
// A text that someone finds in the page, or that a screen reader goes back to, stays covered:
// a browser counts it as in sight, and tells no script about it.
addEventListener('focusin', ({ target }) => {
  // Only for the keyboard: moving the page under a click would make it miss.
  if (!(target instanceof Element) || !target.matches(':focus-visible')) return;
  const room = target.closest<HTMLElement>('.room, .model');
  if (!room || getComputedStyle(room).position !== 'sticky') return;
  // Where it stands without sliding, which `offsetTop` does not say of a room that slides.
  const before = rooms.slice(0, rooms.indexOf(room));
  const top = before.reduce((sum, each) => sum + each.getBoundingClientRect().height, 0);
  scrollTo({ top, behavior: 'instant' });
});
