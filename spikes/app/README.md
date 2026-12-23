# App spike

A Chronicle app and its server from one address, to settle how the pieces fit: icons
from the schema, one theme, components, a basic timeline, and starting it all easily.

```sh
npm install     # in the repo first, then here
npm run dev     # http://localhost:5336
```

The first run makes a small archive of a made-up life, in a few seconds. For another one:

```sh
CHRONICLE_DB=/path/to/chronicle.db npm run dev
```

It only ever reads the archive, and only answers this machine.

| Command                | What it does                                                            |
| ---------------------- | ----------------------------------------------------------------------- |
| `npm run dev`          | The app and the server together. Edits to either, or `core`, just apply |
| `npm start`            | Builds both and serves them from one port, 5337                         |
| `npm run check`        | Types, where styles are, what imports what, and an icon for every class |
| `npm run sample:reset` | Removes the made-up archive, so the next run makes a new one            |

## Pages

- `/`: the timeline. Far out it's how much there was, and from a week in, each thing.
- `/things/<id>`: one action or entity, what's known of it and how it's connected.
- `/kitchen-sink`: the theme and every component, with whatever is in the archive, and
  a box for any CQL query.

## Where things are

| Folder         | What's in it                                                    | May use                |
| -------------- | --------------------------------------------------------------- | ---------------------- |
| `src/schema`   | The icon and the words for each class, and nothing else chooses | nothing                |
| `src/theme`    | Every colour, size and style                                    | nothing                |
| `src/ui`       | Components. They're given what they show and never fetch it     | `schema`               |
| `src/timeline` | The timeline, on a canvas                                       | `schema`, `theme`      |
| `src/client`   | What can be asked of a server                                   | nothing                |
| `src/app`      | Pages and addresses, and the only place that asks               | all of them            |
| `server`       | `/api/query`, `/api/things/<id>` and `/api/status`              | `core`, client's types |

`npm run check` holds to the last column.

**Icons** are in `src/schema/icons.ts`, by class. A class without one takes its parent's.
The page and the canvas draw from the same paths.

**Entities** have an `EntityCard` in three sizes, whose picture suits the sort of thing it
is (`LOOKS` in `src/ui/Card.tsx`), and `EntityDetails` for all that's known of one: its
connections as a picture, then its properties, history and relationships. How a
relationship is put in words is in `src/schema/words.ts`.

**Cards and maps** are in `src/ui` too, and `src/app/Board.tsx` fills them from the
archive. A map draws its own streets and asks no map service, so nobody learns where
you've been. For now it has the streets of one town, Bern, where the made-up life is;
places in another archive show without streets. The photos are stand-ins, since the server
doesn't serve pictures yet: four public domain (CC0) ones by histogram_man and Image
Catalog on Flickr, and from rawpixel. The streets are © OpenStreetMap contributors, under
the ODbL. `node scripts/streets.mjs` fetches them again.

**Styles** are in one folder. `tokens.css` has every value, on top of the themes in
`core/design`. `theme.ts` hands them to Mantine and the canvas. `styles.css` has a class
for each component. A `style` attribute, one of Mantine's style props, or a colour or
size anywhere else fails the check.

**Themes** are in `looks.css`: Paper, Almanac, Console, Poster, Bloom and Modernist, each light and
dark. A theme only sets tokens, so it reaches every component and the canvas. To add one,
write its block there and its name in `looks.ts`. In the kitchen sink, `1` to `6` change
the theme and `D` flips light and dark.

## What it leaves out

Next to the timeline spike there are no lanes, stories, cards, map or search. There's
no sign-in, and no list of servers.

## Found on the way

- Importing `@chronicle.app/schema` brings Zod and every generated schema with it. The
  app reads only the class tree, out of the source, in `scripts/classes.mjs`. The package
  could offer it by itself.
- `type:Action` between two dates goes through every action by its type. `byDate` in
  `server/api.ts` works round it: 550 ms to 60 ms for a day out of 313,000 records. The
  fix belongs in `core/persistence`.
- Counting every hour of those 313,000 takes 250 ms, and 1.3 seconds the first time.
  An archive hundreds of times bigger needs counts that are kept.
- A row from the store doesn't say the ids of the entities in it, so `server/api.ts`
  looks them up again to link to them.
