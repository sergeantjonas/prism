// The model turns and its apps can be picked. Without this script, and where the window is too
// small for it, the model is a picture with a list of the same apps below it.

const model = document.querySelector<HTMLElement>('.model');
const stage = model?.querySelector<HTMLElement>('.stage');
const world = model?.querySelector<HTMLElement>('.world');
const turns = model?.querySelector<HTMLElement>('.turns');
const places = model?.querySelector<HTMLElement>('.places');
if (model && stage && world && turns && places) start(model, stage, world, turns, places);

function start(
  model: HTMLElement,
  stage: HTMLElement,
  world: HTMLElement,
  turns: HTMLElement,
  places: HTMLElement,
) {
  const tiles = [...world.querySelectorAll<HTMLElement>('[data-app]')];
  const apps = [...places.querySelectorAll<HTMLElement>('.app')];
  let picked = tiles[0];

  const pick = (tile: HTMLElement) => {
    picked = tile;
    for (const each of tiles) {
      each.ariaSelected = String(each === tile);
      each.tabIndex = each === tile ? 0 : -1;
    }
    for (const app of apps) {
      const isPicked = app.id === `model-app-${tile.dataset.app}`;
      app.classList.toggle('picked', isPicked);
      if (isPicked) app.closest('.place')?.classList.add('picked');
      else if (!app.parentElement?.querySelector('.picked'))
        app.closest('.place')?.classList.remove('picked');
    }
    if (!model.classList.contains('picks')) return;
    places.setAttribute('aria-labelledby', tile.id);
    // Without a link in the card, the card itself is where the keyboard goes on to.
    if (places.querySelector('.app.picked a')) places.removeAttribute('tabindex');
    else places.tabIndex = 0;
  };

  // In the size of the letters, because with large ones the list is easier to use.
  const measure = () => {
    const letter = Number.parseFloat(getComputedStyle(document.documentElement).fontSize);
    const fits = innerWidth >= 70 * letter && innerHeight >= 38.75 * letter;
    if (fits === model.classList.contains('picks')) return;
    model.classList.toggle('picks', fits);
    world.inert = !fits;
    if (fits) places.role = 'tabpanel';
    else {
      places.removeAttribute('role');
      places.removeAttribute('aria-labelledby');
      places.removeAttribute('tabindex');
    }
    if (picked) pick(picked);
  };
  world.addEventListener('click', ({ target }) => {
    const tile = (target as Element).closest('.block')?.querySelector<HTMLElement>('[data-app]');
    if (tile) pick(tile);
  });
  const STEPS: Record<string, (at: number) => number> = {
    ArrowLeft: (at) => at - 1,
    ArrowUp: (at) => at - 1,
    ArrowRight: (at) => at + 1,
    ArrowDown: (at) => at + 1,
    Home: () => 0,
    End: () => tiles.length - 1,
  };
  world.addEventListener('keydown', (event) => {
    const step = STEPS[event.key];
    if (!step || !picked || event.altKey || event.ctrlKey || event.metaKey) return;
    const next = tiles.at(step(tiles.indexOf(picked)) % tiles.length);
    if (!next) return;
    event.preventDefault();
    pick(next);
    next.focus();
  });

  // As in scene.ts, which looks how much room this needs.
  const [TURN, MOST_TURN] = [-36, 24];
  const isStill = matchMedia('(prefers-reduced-motion: reduce)');
  const clamp = (value: number, most: number) => Math.min(most, Math.max(-most, value));
  // Beside its card it turns a little, so nothing hides an app. Elsewhere it goes all the way round,
  // and a whole turn counts for nothing, so a larger window does not find it turned too far.
  const within = (value: number) =>
    model.classList.contains('picks')
      ? clamp(value, MOST_TURN)
      : value - 360 * Math.round(value / 360);
  let turned = 0;
  let leaning = 0;
  const turn = () => {
    const both = turned + leaning;
    const angle = model.classList.contains('picks') ? clamp(both, MOST_TURN) : both;
    world.style.setProperty('--turn', `${TURN + angle}deg`);
    for (const button of turns.querySelectorAll('button'))
      button.ariaDisabled = String(turned === MOST_TURN * Number(button.dataset.turn));
  };
  turns.hidden = false;
  turns.addEventListener('click', ({ target }) => {
    const way = Number((target as Element).closest('button')?.dataset.turn);
    if (!way) return;
    stop();
    turned = within(turned + way * 12);
    leaning = 0;
    turn();
  });

  // In degrees for each pixel and each millisecond, and how many of those it takes to slow down.
  const WITH_FINGER = 0.5;
  const SLOWEST = 0.005;
  const FASTEST = 1;
  const SLOWS = 270;
  let finger: { id: number; x: number; at: number } | undefined;
  let speed = 0;
  let gliding = 0;
  const stop = () => {
    cancelAnimationFrame(gliding);
    speed = 0;
  };
  const glide = (before: number) => {
    gliding = requestAnimationFrame((now) => {
      if (isStill.matches) return;
      // So it comes to the same place with many frames as with few.
      const left = Math.exp(-Math.max(0, now - before) / SLOWS);
      turned = within(turned + speed * SLOWS * (1 - left));
      speed *= left;
      turn();
      if (Math.abs(speed) > SLOWEST) glide(now);
    });
  };
  stage.addEventListener('pointerdown', (event) => {
    const { pointerType, pointerId, isPrimary, clientX, timeStamp } = event;
    // A second finger changes nothing. A new first one means that the last was lost.
    if (pointerType === 'mouse' || (finger && !isPrimary)) return;
    stop();
    world.classList.remove('leans');
    finger = { id: pointerId, x: clientX, at: timeStamp };
  });
  stage.addEventListener('pointermove', ({ pointerType, pointerId, clientX, timeStamp }) => {
    if (isStill.matches) return;
    if (pointerType === 'mouse') {
      stop();
      const { left, width } = stage.getBoundingClientRect();
      leaning = ((clientX - left) / width - 0.5) * 16;
      world.classList.add('leans');
    } else if (finger?.id === pointerId) {
      const by = (finger.x - clientX) * WITH_FINGER;
      const passed = Math.max(1, timeStamp - finger.at);
      turned = within(turned + by);
      // What it did last counts most, because a finger does not move evenly.
      speed += (clamp(by / passed, FASTEST) - speed) * (1 - Math.exp(-passed / 20));
      finger = { id: pointerId, x: clientX, at: timeStamp };
    }
    turn();
  });
  // On the window, because a pen can let go outside of the model.
  addEventListener('pointerup', ({ pointerId, timeStamp }) => {
    if (finger?.id !== pointerId) return;
    // A finger that stood still before it let go does not throw the model.
    if (timeStamp - finger.at < 60) glide(performance.now());
    finger = undefined;
  });
  // The page scrolls instead.
  addEventListener('pointercancel', ({ pointerId }) => {
    if (finger?.id === pointerId) finger = undefined;
  });

  const refit = () => {
    measure();
    turned = within(turned);
    turn();
  };
  refit();
  addEventListener('resize', refit);
  // Also when only the letters get another size.
  new ResizeObserver(refit).observe(places);
}
