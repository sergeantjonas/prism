import './model.ts';

// The rooms slide with CSS alone. This only keeps in sight what that would hide, so without it
// they follow each other as a normal page: the styles wait for the class `slides`.

const rooms = [...document.querySelectorAll<HTMLElement>('.opening, .room, .model')];

// A room that is larger than the window would stop sliding with its end still below it.
const measure = () => {
  for (const room of rooms) room.classList.toggle('tall', room.offsetHeight > innerHeight + 1);
};
measure();
document.documentElement.classList.add('slides');
const sizes = new ResizeObserver(measure);
for (const room of rooms) sizes.observe(room);
addEventListener('resize', measure);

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
