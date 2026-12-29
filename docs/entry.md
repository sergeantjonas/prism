# What an app keeps in its `portfolio/`

Prism shows an app from the folder `portfolio/` in the root of its own public repo. A good example is
`src/server/made-up/lantern/portfolio`.

**Check the folder before its merge.** With Prism beside the repo of the app, run this there:

```sh
pnpm --dir ../prism check-entry "$PWD"
```

It says what is wrong, where, and what it should be. It reads the folder as it is on the disk, also what
is not in a commit. It passes over the `.DS_Store` of Finder: keep that one in `.gitignore`, because the
site refuses it. It also looks for words that may not be there, in `~/.claude/personal/prism-words.txt`,
and fails without that list.

**It does not look at the pictures. Jonas does, and says yes before every merge that changes this
folder,** because all of it is public afterwards, with its history.

## The files

| File                                  | What                                                                                     | At most        |
| ------------------------------------- | ---------------------------------------------------------------------------------------- | -------------- |
| `entry.json`                          | see below                                                                                | 8 kB           |
| `story.md`                            | the story                                                                                | 20 kB          |
| `laptop-1440.webp`, `laptop-960.webp` | 1440 × 900 and 960 × 600                                                                 | 400 kB each    |
| `phone-780.webp`, `phone-390.webp`    | 780 × 1688 and 390 × 844                                                                 | 400 kB each    |
| `strip-360.webp`                      | the picture of the phone at 360 × 779, for the strip on the front                        | 25 kB          |
| `share.jpg`                           | 1200 × 630, for when someone shares the link                                             | 400 kB         |
| `<name>-1440.webp`, `<name>-780.webp` | a picture of the story, at most 2880 high, and the same one smaller                      | 400 kB each    |
| `title.woff2`, `title-licence.txt`    | optional, and only together: the font of the name with only its letters, and its licence | 3 kB and 20 kB |

At most 30 files and 4 MB in all. Names have only `a-z`, `0-9` and dashes before the ending. A picture
does not move, and has no notes in it, such as where it was taken (EXIF or XMP). A file that nothing uses is refused.

## `entry.json`

Every field is there, and no other.

| Field                            | What                                                                                                                                                                        |
| -------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `form`                           | `1`, the version of this form                                                                                                                                               |
| `id`                             | the address of the story, such as `lantern` for `/lantern`: at most 24 of `a-z`, `0-9` and single dashes, and not an address that Prism uses itself, such as `architecture` |
| `name`                           | at most 24 characters                                                                                                                                                       |
| `sentence`                       | what the app does, in at most 100 characters                                                                                                                                |
| `runsOn`                         | `first`, `second` or `outside`, for the model of the servers                                                                                                                |
| `code`                           | where "Code" leads, under `https://github.com/sergeantjonas/` with only letters, numbers and `./_-`, or `null`                                                              |
| `room`                           | `null` for an app that stands in the model only. It then has no other files                                                                                                 |
| `room.order`                     | the place of the room, from 1 to 99                                                                                                                                         |
| `room.ground`, `room.text`       | the colours of the room as `#rrggbb` in small letters, with a contrast of at least 4.5 to 1                                                                                 |
| `room.open`                      | where "Open it" leads, with `https://`, or `null`                                                                                                                           |
| `room.note`                      | the line under the buttons, at most 320 characters, or `null`                                                                                                               |
| `room.pictures.laptop`, `.phone` | what the picture shows, for who cannot see it, at most 200 characters                                                                                                       |

A text is one line with letters or numbers, without spaces at its ends and without signs that nobody can see. An address is written as a browser writes it, with at most 300 characters.

## `story.md`

A small part of Markdown: `##` headings, paragraphs, lists with `-`, `**bold**`, `_italic_`, `` `code` ``,
`[links](https://…)`, and pictures on a line of their own:

```md
![A week of evenings, with a bar for each](evening-1440.webp)
```

The page of the story begins with the name, the sentence, the buttons and the picture of the laptop. On
a wide window a heading stands beside its text, and a picture is as wide as the page. On a phone it is
about 350 pixels wide, so a picture with large signs works best.

Name the large picture, which GitHub then shows too. Prism finds the small one itself. HTML is shown as
text. Bold, italic and links do not go inside each other. The words of a link have a letter or a number.

## A change to the form

The number in `form` goes up only when an old entry would no longer be right. Prism then reads both forms
until every repo has moved, so the repos can change one by one. A new field that may be left out needs no
new number, but Prism has to be live with it first: an older one refuses a field that it does not know.
