# @chronicle.app/client

What a Chronicle server sends, and the code that asks it. The server and every app share
these types, so they can't disagree.

```ts
import { createClient } from '@chronicle.app/client';

const client = createClient('http://localhost:5336'); // nothing, for the same address
const { entities } = await client.query('type:Book');
const book = await client.thing(entities[0].id);
```

It uses only `fetch`, so it runs in a browser or in Node. It isn't published yet.
