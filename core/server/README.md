# @chronicle.app/server

Answers questions about one Chronicle archive over HTTP. It opens the archive read only.

```ts
import { serve } from '@chronicle.app/server';

const { url, close } = await serve({ store: '/path/to/chronicle.db', port: 5337 });
```

`chronicle serve` runs this with the web app, whose built pages are its `site`. To listen
yourself, `createServer(store).handle` answers one request.

| Address                         | What it answers                                             |
| ------------------------------- | ----------------------------------------------------------- |
| `/api/status`                   | The archive's name, and how many actions are in it          |
| `/api/query?q=<CQL>`            | What matches, a page at a time (`limit`, `cursor`)          |
| `/api/query?q=<CQL>&by=<field>` | How many match, by a property or `timestamp:hour`           |
| `/api/things/<id>`              | One action, or an entity with its relationships and history |

Each relationship has its true total, and the newest 60 of what's on the other end.

There's no sign-in yet, so it answers only requests to `localhost` and refuses other
websites. That doesn't stop another program on the same machine. Don't put it on a
network.

`@chronicle.app/server/sample` makes a small archive of a made-up life, for the web app
and the tests.

## Known limits

- `type:Action` between two dates goes through every action by its type. `byDate` in
  `src/api.ts` works round it: 550 ms to 60 ms for a day out of 313,000 records. The fix
  belongs in `core/persistence`.
- Counting every hour of those 313,000 takes 250 ms, and 1.3 seconds the first time. A
  much bigger archive needs counts that are kept.
