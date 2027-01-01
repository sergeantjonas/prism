# Prism

What is unusual here. The README has the commands and the layout.

- **Node comes from pnpm.** `package.json` pins it and pnpm downloads it. Run
  everything through `pnpm`: a bare `node` is the machine's own, which may be
  older.
- **The server's TypeScript is not built.** Node runs `src/server` and
  `src/contract` as they are. So imports name the file with its `.ts`, type
  imports say `import type`, and enums and parameter properties do not work.
- **The server's code is `src/server` and `src/contract`.** Only these two reach
  the image. Code elsewhere works on a laptop, and a route that loads it with
  `import()` fails only when it is live.
- **There is no React.** The server makes each page with the functions in
  `src/server/view.ts`, and `src/server/site.ts` puts all of it together, at the start and again
  when an app changed.
  Jonas chose this: a part that needs React later loads it by itself, on its own page.
- **All HTML goes through `html` in `src/server/html.ts`,** which makes a value safe as
  text and between the double quotes of an attribute, and refuses it anywhere else. It
  does not check where a link leads, so do that before. It also refuses comments, scripts
  and styles: a script that is a file goes in `index.html`. `new Html(…)` keeps a text as it is, so give it only what our own code wrote.
- **What an app says about itself is the text of a stranger.** Its form is in
  `src/contract/entry.ts`, and only what `checkFiles` in `src/server/folder.ts` gives back may
  reach a page. The page and `pnpm check-entry` use that same code. A change to the form costs a
  change in the repo of every app: `docs/entry.md` says when its number goes up.
- **The made-up rooms are in `src/server/made-up`,** each a good folder like that of a real app.
  They stand on a laptop and in the tests, and `isReal` in `src/server/collecting.ts` keeps them off
  the live site. Jonas wants to keep them. Ebb has the shortest texts, "Every recipe grandma
  had" the longest that pass, Lantern no address and no font, and Beacon is for the model only.
  Verso runs outside of both servers.
- **What GitHub sends is checked before it is used,** in `src/server/github.ts` and `faults.ts`:
  sizes and names before a download, the bytes against the hash that git lists, and no redirect is
  followed. An address has only our own words, a name of a repo or a file that passed a pattern, and
  hashes.
- **No word from a repo goes to the log, pulse or Discord,** except its name. A fault is one of the
  sentences in `FAULTS`, and an error of a library is never passed on: that of a query holds the
  values, that of JSON a piece of the text.
- **What is not clear changes nothing.** Throw `NoAnswer` for it. Only a fault of the folder itself is
  a `Fault`, and only an answer that says so twice takes a room down.
- **The collecting runs online, and on a laptop only with `EXAMPLE_SECRETS=false`.** Without a deploy
  number nothing goes to pulse.
- **The rooms slide with CSS alone,** and `src/web/rooms.ts` measures their height, says whether they
  slide, and repairs what that hides: a button with the focus under the next room, and a room that
  is larger than the window. Without that script no room slides.
- **The height of a room is `var(--window)`, never `svh`.** `src/web/rooms.ts` measures it in pixels,
  because Firefox on an iPhone changes `svh` when its bars come and go, and every room with it. With
  a finger as the pointer, a window that only gets less than 200 pixels higher changes nothing. After every
  other change the page stays in the same room. Whether the rooms slide is asked then too, not in a
  media query.
- **The pictures of a room move with a marker in front of it,** `.arrival`, and not with the room, which
  is sticky. Safari on an iPhone otherwise draws them in a wrong place. Playwright's WebKit does not
  show that, so look at a change to it in Safari in the simulator.
- **A story is at `/<id>`,** looked up in a `Map` by the route for all other addresses, because apps
  come and go while the server runs. With a slash at the end it goes on to that address. An app
  for the model only has no such page. The way back leads to `/#room-<id>`.
- **The model is the last room,** in CSS 3D without a library. `src/server/scene.ts` works out every
  place from `runsOn`, in a unit of its own, and those go in the stylesheet that the server makes.
  `styles.css` draws them, and has some of the same numbers as `scene.ts`, such as the angles and the
  height of a server. `src/web/model.ts` has the angles too. Change them together.
- **The model and its list are one piece of HTML.** On a large window `model.ts` shows only the app of
  the list that someone picked. Everywhere else, and without the script, the model is `inert`, so a
  keyboard and a screen reader get the list alone. Playwright's `getByRole` still finds what is `inert`.
- **Beside its card the model turns 24 degrees to each side, and elsewhere all the way round.** Then it
  has signs with the names, which turn back as much as `--turn` says, and the two sides at the back.
  `scene.ts` works out the room for both, `span` and `round`.
- **Playwright's WebKit takes a flat picture of the model.** Look in Safari before you call that a fault.
- **The model says "First server" and "Second server".** Names of servers, providers and ports stay out.
- **Before someone scrolls on the front, only the strip loads.** The pictures of the rooms wait outside their
  frames in the styles, because Chromium loads those of the next two rooms at once, also with
  `loading="lazy"`. So a picture of the whole page, taken without scrolling, has empty frames.
- **The security policy refuses what is written in a page:** no `<style>`, no `style="…"`,
  no `<script>` with code, and nothing from another site. The colours of the rooms are
  therefore in a file that the server makes, `/files/rooms-<hash>.css`.
- **Every answer has `noindex`,** from `src/server/headers.ts`. Search engines stay away
  until Jonas says otherwise. Do not add a `robots.txt` that shuts them out: they would
  then not see the header. `app.inject` does not show these headers, so test them over
  HTTP, as `tests/pages.test.ts` does.
- **`index.html` is a template:** the server fills in `<!--body-->` and the end of the
  head. A visitor who asks for it gets a 404.
- **In `pnpm dev` the plugin in `vite.config.ts` asks the server for each page,** and Vite
  adds the styles. The security policy is not there then: see it with
  `pnpm build && pnpm start`. After a change in `src/server`, reload the page yourself.
- **The server has another port at every `pnpm dev`.** Ask it through the address that
  Vite prints. Vite takes the next port when another project runs.
- **Online, what is missing under `/api` gets a 404 as JSON,** and a missing file one as text. A `GET`
  of any other address gets the page that says so, also with a 404.
- **`src/contract` cannot be empty,** because the shared Dockerfile copies it.
- **The look is `src/web/look.css`, for the reasons in `docs/look.md`.** It has one mode and
  no accent colour. A room brings its own ground and text colour.
- **Only `dependencies` reach the image.** What the server imports goes there, and what
  only the styles and the tests need goes in `devDependencies`.
- **`contract.json` is written by `pnpm platform contract`,** and holds only the
  routes that say who uses them. Commit it with the change. A change that breaks
  a user fails `pnpm verify`. The README of `@vyoh/platform` says how to rename
  or remove something.
- **`src/contract/others` is written by a command too,** from the contract of
  another project: `pnpm platform contract take <account>/<repo>`. Take it over
  again when `pnpm verify` says that the other project changed.
- **A `GET` never changes anything.** The server refuses a change from a page of another
  site, and a link on any site can send a `GET`.
- **`checkLook` in `tests/page.spec.ts` measures whether the look can be read.**
  `pnpm verify` refuses a project whose tests do not call it.
- **`.github/workflows/pipeline.yml` is the same in every project.** The
  Dockerfile, the checks and the shared settings come from `@vyoh/platform`. A
  change to any of these is a change for all projects, in
  `github.com/sergeantjonas/platform`.
- **After a new version of `@vyoh/platform`, run `pnpm platform update`** and
  commit what it writes. Until then `pnpm verify` can fail at its first check.
  `@vyoh/server` and `@vyoh/ui` always get the same version.
- **Install scripts of dependencies do not run,** and a version must be a day
  old before pnpm installs it. Both are settings in `pnpm-workspace.yaml`. A new
  dependency that needs its script stops the install until it is listed there.
- **A new pnpm version changes two things** in `packageManager`: the number and
  the hash behind it.
- **After a change in `src/server/db/schema.ts`, run `pnpm db:generate`** and
  commit what it writes. A migration that is on `main` is never changed or
  removed: a new one corrects it.
- **Removing or renaming a column, or making one required, takes two merges,**
  because the version from before still runs while a migration does. Read
  "Migrations" in the README of `@vyoh/platform` first.
- **These places are fixed:** `src/server/db/schema.ts`, which exports every
  table, `src/server/db/migrations`, and `src/server/migrate.ts`, which the
  deployer starts.
- **`DATABASE_URL` is set for you,** by `pnpm dev`, in the tests and on the
  server. Every test file has an empty database of its own.
- **`drizzle-orm` and `drizzle-kit` have the exact version that `@vyoh/server`
  asks for.** `pnpm platform update` sets them. Do not change them by hand.
- **Run `pnpm verify` before a commit.** The checks `migrations`, `api`, `build` and `page` need
  Docker.
