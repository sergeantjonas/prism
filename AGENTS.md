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
  `src/server/view.ts`, and `src/server/site.ts` puts all of it together once.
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
  The server does not start when one is wrong. Ebb has the shortest texts, "Every recipe grandma
  had" the longest that pass, Lantern no address and no font, and Beacon is for the model only.
- **The rooms slide with CSS alone,** and `src/web/rooms.ts` repairs what that hides: a button with
  the focus under the next room, and a room that is larger than the window. Without that script
  no room slides.
- **Before someone scrolls, only the strip loads.** The pictures of the rooms wait outside their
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
- **Run `pnpm verify` before a commit.** Its last two checks need Docker.
