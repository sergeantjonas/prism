# Prism

Shows what Jonas has been building, with a room for each app.

For own use, without support. It has no licence. The font Geist has its own, in
`src/web/fonts/LICENSE`.

The server makes every page as plain HTML, and there is no script in it. Vite only
builds the styles. The one room that is there now, Lantern, is made up.

## Working on it

You need pnpm and Docker. pnpm fetches the right Node itself: the version is in
`package.json`, and the Node on your machine is not used or changed.

```sh
pnpm dev                # the pages on http://localhost:5173, the server behind them
pnpm verify             # the checks a change has to pass
pnpm check-entry <app>  # whether the portfolio/ of an app fits, see docs/entry.md
pnpm format             # fixes formatting and what the linter can fix
pnpm platform contract  # writes contract.json, after a change to a route that others use
```

`pnpm dev` gives the server a free port, so two projects can run at once. The page
of the second one is then on the next port, which Vite prints.

`pnpm verify` stops at the first check that fails. A name runs one check alone,
such as `pnpm verify api`. The checks are:

1. `setup`: the project fits the installed version of `@vyoh/platform`, and its
   tests measure its look. When it does not fit, `pnpm platform update` writes what
   is missing.
2. `format`: formatting and lint
3. `types`: types
4. `contract`: `contract.json` fits the routes and breaks nothing for its users
5. `api`: tests of the server
6. `build`: build of the page and the image, with the page's size
7. `page`: page tests against that image, at phone size in WebKit and at desktop
   size in Chromium

The last one fetches both browsers the first time, about 170 MB.

In a project that uses the contract of another one, `copies` comes after
`contract`: the other project still does what the copy says. The README of
`@vyoh/platform` says how to take one over.

## The pipeline

GitHub runs `pnpm verify` on every pull request. After a merge it runs it again
on `main`, uploads the tested image to `ghcr.io` under the hash of its commit,
and brings it live at `prism.vyoh.gg`. That last job is skipped until the
repo has a variable `DEPLOYS` with the value `on`.

`pnpm platform launch` sets all of this up. It takes two runs, and says after the
first one what to do in between.

```sh
pnpm run deploy <commit>   # goes back to a commit, and holds the next merges
pnpm run deploy --release  # ends the hold with the newest commit of main
```

Going back holds the deploys, because the next merge would bring the fault back.
A merge during a hold still uploads its image, and its run then fails and says
how to release the hold.

## Where things are

| Path             | What                                                           |
| ---------------- | -------------------------------------------------------------- |
| `platform.jsonc` | name, address and audience of the project                      |
| `contract.json`  | what other projects may use, written by a command              |
| `src/contract/`  | the form of what an app says about itself                      |
| `src/server/`    | the pages and the rooms in them                                |
| `src/web/`       | the styles, with the look in `look.css`, and the font          |
| `scripts/`       | `check-entry`                                                  |
| `docs/look.md`   | what the look is for                                           |
| `docs/entry.md`  | what an app keeps in its `portfolio/`                          |
| `tests/`         | server tests (`*.test.ts`), page and image tests (`*.spec.ts`) |
| `.github/`       | the pipeline, the same in every project                        |

The server is `@vyoh/server`: it answers `/health` with the commit and the
deploy number, and serves the built files. The checks, the image and the deploy
are `@vyoh/platform`. The names of the colours and sizes, and the check that the
look can be read, are from `@vyoh/ui`.
