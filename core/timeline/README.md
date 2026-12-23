# @chronicle.app/timeline

A whole life on one canvas, for React, from all of it on the screen down to a single message.

```tsx
import { createClient } from '@chronicle.app/client';
import { createArchive, Timeline } from '@chronicle.app/timeline';

const archive = createArchive(createClient());

<Timeline source={archive} start={place} onSelect={show} onView={keep} onOpen={open} />;
```

Make the source once, outside your component: a new one starts the timeline again.

## How it loads

Nothing you press waits for the server.

1. It asks once for the whole life: how much there was of each kind every day, the homes, jobs,
   people and trips, and what mattered. That's enough to draw everything down to a month.
2. Closer than that, each frame draws the best it holds and says which days it wished it had.
   Those are asked for nearest first, eight at a time, and any you've since gone past are
   forgotten. Until a day comes there are blank cards in its place.
3. The two days either side of where you are are asked for as well, so the next one is there
   when you get to it. The last 400 days stay.
4. A day that fails is asked for again, after a second and then less and less often.

## How it moves

- Each key press is one level: Life, Decade, Year, Month, Day, Hour, Moment. What you're on
  stays where it is on the screen.
- A card has things inside it. As you go in it opens, they take its place, and it goes to a
  lane on the left for as long as it lasted.
- How tall a thing is comes from what's in it and not how long it took, so there's always
  something on the screen.
- When you stop, it comes to rest on the nearest thing.
- The map down the left edge is the whole life. Point at it to open it, and press or drag
  along it to go anywhere.

`?` lists every key.

## Where things are

| File                                 | What it does                                             |
| ------------------------------------ | -------------------------------------------------------- |
| `src/Timeline.tsx`                   | The canvas in a page: keys, pointer, touch, the top      |
| `src/engine.ts`                      | The camera and the frame loop. No React                  |
| `src/store.ts`                       | What it holds, and what it asks for next                 |
| `src/nest.ts`, `src/nestview.ts`     | The cards: laying them out, and drawing them             |
| `src/lanes.ts`, `src/context.ts`     | Which lanes there are, and what's in them now            |
| `src/blocks.ts`, `src/lifebar.ts`    | Drawing the lanes, and the map of the whole life         |
| `src/data/archive.ts`                | Turns a server's answers into what the timeline asks for |
| `src/data/kinds.ts`, `src/data/*.ts` | Which records are which kind, and how a day is gathered  |

The engine only knows `TimelineSource`, which is two requests: `overview()` and `records(day)`.
Its colours, font and corners are tokens from `@chronicle.app/ui`, and so are its icons.

It works in clock time: a day is always 24 hours tall and starts at midnight, whatever the
clocks did. `src/data/zone.ts` goes between that and the instants a server has.

It isn't published yet.
