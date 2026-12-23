# @chronicle.app/timeline

A whole life on one canvas, for React. Far out it's how much there was, and from a week in,
each thing.

```tsx
import { Timeline } from '@chronicle.app/timeline';

<Timeline source={source} counts={hours} onSelect={show} onView={keep} onOpen={open} />;
```

It's given `counts`, how many actions each hour had, and a `source` it asks for the actions
between two times. It doesn't know about the server. Its colours and sizes are tokens from
`@chronicle.app/ui`, and so are its icons and words.

`src/engine.ts` is the camera and the drawing, with no React in it. `src/clock.ts` is the
dates: a day is always 24 hours tall and starts at midnight, whatever the clocks did.

It isn't published yet.
