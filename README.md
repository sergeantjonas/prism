# Prism

Shows what Jonas has been building, with a room for each app.

For own use, without support. It has no licence. The font Geist has its own, in
`src/web/fonts/LICENSE`.

The server makes every page as plain HTML. Vite only builds the styles and one small
script. Every hour the server looks on GitHub for the folder `portfolio/` in each public repo,
and keeps a copy of it in its database. So an app changes its own room and its story,
without a deploy here.

The rooms on a laptop and in the tests are made up.

## Working on it

You need pnpm and Docker. pnpm fetches the right Node itself: the version is in
`package.json`, and the Node on your machine is not used or changed.

```sh
pnpm dev                # the pages on http://localhost:5173, the server behind them
pnpm verify             # the checks a change has to pass
pnpm check-entry <app>  # whether the portfolio/ of an app fits, see docs/entry.md
pnpm share-picture <address>  # takes the picture of a link to the front, see below
pnpm format             # fixes formatting and what the linter can fix
pnpm platform contract  # writes contract.json, after a change to a route that others use
pnpm db:generate        # writes a migration, after a change to a table
```

`pnpm dev` gives the server a free port, so two projects can run at once. The page
of the second one is then on the next port, which Vite prints.

To see the real apps on a laptop, start it with `EXAMPLE_SECRETS=false pnpm dev`. It then asks
GitHub at every start and every hour, which allows 60 questions an hour without a key. The first
time takes about 30. What pulse would hear is a line in the log.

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

Between `contract` and `api` comes `migrations`: the migrations make the tables
that the code names, and the version from before can work after each of them.

## The picture of a shared link

A link to a story shows the `share.jpg` of its app. The front has its own, `src/server/share.jpg`, which
does not follow the apps by itself. To take it again, start `EXAMPLE_SECRETS=false pnpm dev`,
wait until the real rooms are there, and run `pnpm share-picture http://localhost:5173`. Jonas looks at
it before it is committed, because it has the pictures of the apps in it.

## The collecting

What an app keeps in its repo is in `docs/entry.md`. This is what happens with it:

- **Every hour, and at every start,** the server asks for the list of repos, and looks only at those
  that changed. It takes all files from one commit, checks them, and replaces the copy as a whole.
- **A folder that is wrong changes nothing.** The last good copy stays, and pulse hears which repo it
  is and what kind of fault, never a word from the repo. `pnpm check-entry` says exactly what is wrong.
- **No clear answer changes nothing either.** Pulse then hears nothing, and calls the next fact late
  after two and a half hours. The second hour in a row it hears that there was no answer. The log says why, once.
- **To take an app down,** remove its folder: that counts within the hour. With a restart of the site it
  counts after about a minute, because GitHub has to say twice that it is gone. When its own repo
  cannot help, put the name of the repo in `src/server/hidden.ts`, merge and deploy.
- **A picture that was replaced** still answers at its old address for ten minutes, for who has the
  page open. One of an app that was taken down is gone at once.

## The database

It is Postgres, in Docker on this machine. `pnpm dev` starts it and runs the
migrations that wait. Its data stays until `pnpm platform database reset`. The
tests have databases of their own. Everything in it can be collected again, except
what is no longer on GitHub.

To change a table, change `src/server/db/schema.ts`, run `pnpm db:generate`, and
commit the folder that this writes. `pnpm dev` runs it the next time it starts.
While a migration runs on the server, the version from before still answers. So
removing, renaming or requiring a column takes two merges. The README of
`@vyoh/platform` says how, under "Migrations".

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
| `src/server/`    | the pages, the collecting and its tables                       |
| `src/web/`       | the styles, with the look in `look.css`, and the font          |
| `scripts/`       | `check-entry`, `share-picture`                                 |
| `docs/look.md`   | what the look is for                                           |
| `docs/entry.md`  | what an app keeps in its `portfolio/`                          |
| `tests/`         | server tests (`*.test.ts`), page and image tests (`*.spec.ts`) |
| `.github/`       | the pipeline, the same in every project                        |

The server is `@vyoh/server`: it answers `/health` with the commit and the
deploy number, and serves the built files. The checks, the image and the deploy
are `@vyoh/platform`. The names of the colours and sizes, and the check that the
look can be read, are from `@vyoh/ui`.
