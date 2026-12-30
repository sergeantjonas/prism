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
  measure();
  addEventListener('resize', measure);
  // Also when only the letters get another size.
  new ResizeObserver(measure).observe(places);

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
  const within = (value: number) => Math.min(MOST_TURN, Math.max(-MOST_TURN, value));
  let turned = 0;
  let leaning = 0;
  const turn = () => {
    world.style.rotate = `${TURN + within(turned + leaning)}deg`;
    for (const button of turns.querySelectorAll('button'))
      button.ariaDisabled = String(turned === MOST_TURN * Number(button.dataset.turn));
  };
  turns.hidden = false;
  turns.addEventListener('click', ({ target }) => {
    const way = Number((target as Element).closest('button')?.dataset.turn);
    if (!way) return;
    turned = within(turned + way * 12);
    leaning = 0;
    turn();
  });
  turn();

  let from: number | undefined;
  stage.addEventListener('pointerdown', ({ pointerType, clientX }) => {
    if (pointerType !== 'mouse') from = clientX;
  });
  stage.addEventListener('pointermove', ({ pointerType, clientX }) => {
    if (isStill.matches) return;
    if (pointerType === 'mouse') {
      const { left, width } = stage.getBoundingClientRect();
      leaning = ((clientX - left) / width - 0.5) * 16;
    } else if (from !== undefined) {
      turned = within(turned - (clientX - from) * 0.2);
      from = clientX;
    }
    turn();
  });
  for (const end of ['pointerup', 'pointercancel'])
    stage.addEventListener(end, () => {
      from = undefined;
    });
}
