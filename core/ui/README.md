# @chronicle.app/ui

Chronicle's themes, icons, words and components, for React and Mantine.

| Import                        | What's in it                                                       |
| ----------------------------- | ------------------------------------------------------------------ |
| `@chronicle.app/ui`           | Components. They're given what they show, and never fetch it       |
| `@chronicle.app/ui/schema`    | The icon and the words for each class, and nothing else picks them |
| `@chronicle.app/ui/theme`     | The theme for Mantine, and which one is on                         |
| `@chronicle.app/ui/theme.css` | Every colour, size and style. Import it once, in the app           |

**Icons** are in `src/schema/icons.ts`, by class. A class without one takes its parent's.
The page and the canvas draw from the same paths. The tests fail on a class that has none.

**Entities** have an `EntityCard` in three sizes, whose picture suits the sort of thing it
is (`LOOKS` in `src/components/Card.tsx`), and `EntityDetails` for all that's known of one:
its connections as a picture, then its properties, history and relationships. How a
relationship is put in words is in `src/schema/words.ts`.

**Maps** draw their own streets and ask no map service, so nobody learns where you've been.

**Styles** are only in `src/theme`. `tokens.css` has every value, on top of the themes in
[`core/design`](../design). `theme.ts` hands them to Mantine and the canvas. `styles.css`
has a class for each component. A `style` attribute, one of Mantine's style props, or a
colour or size anywhere else fails `npm run lint`, here, in `core/timeline` and in
`apps/web`.

**Themes** are in `looks.css`: Paper, Almanac, Console, Poster, Bloom and Modernist, each
light and dark. A theme only sets tokens, so it reaches every component and the canvas. To
add one, write its block there and its name in `looks.ts`.

It isn't published yet.
