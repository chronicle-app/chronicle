# Chronicle web app

Your archive as a timeline, and everything in it. It's early: there's no sign-in, search
or list of servers, and the server doesn't send pictures or maps.

```sh
npm ci            # in the repo's root, as are the rest
npm run build
node apps/cli/bin/run.js import shell --db /path/to/chronicle.db   # if you have no archive yet
CHRONICLE_DB=/path/to/chronicle.db npm run web                     # http://localhost:5336
```

`CHRONICLE_DB` is the archive to show, and there's no default. The app only ever reads the archive, and only answers this machine.

`chronicle serve` serves your own archive with these pages, which the CLI ships with. From
this repo, run `npm run build && npm run web:build`, then `node apps/cli/bin/run.js serve`.

| Command             | What it does                                                |
| ------------------- | ----------------------------------------------------------- |
| `npm run web`       | The app and the server together. Edits to either just apply |
| `npm run web:start` | Builds both and serves them from one port, 5338             |

`npm run web` uses the source of every package in `core`, so nothing in it needs building first.
Type checks use what's built: run `npm run build` after changing a package's types.

## Pages

- `/`: the timeline.
- `/things/<id>`: one action or entity, what's known of it and how it's connected.
- `/kitchen-sink`: the theme and every component, with whatever is in the archive, and a
  box for any CQL query. `1` to `6` change the theme and `D` flips light and dark.

## Where things are

| Package                                | What's in it                                       |
| -------------------------------------- | -------------------------------------------------- |
| `apps/web`                             | Pages and addresses, and the only place that asks  |
| [`core/ui`](../../core/ui)             | Themes, icons, words and components                |
| [`core/timeline`](../../core/timeline) | The timeline                                       |
| [`core/client`](../../core/client)     | What can be asked of a server, and what comes back |
| [`core/server`](../../core/server)     | Answers from an archive                            |
