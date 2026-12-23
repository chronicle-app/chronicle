---
'@chronicle.app/cli': minor
'@chronicle.app/client': minor
'@chronicle.app/server': minor
---

`chronicle serve` opens your store in a browser at `http://localhost:5337`, with an API for apps and agents under `/api/`. Both only read the store, and only your computer can reach them, so imports and queries run beside it. `--no-web` serves the API alone, `--port` picks another port, and `--db` another store. It's experimental and not yet in the CLI's help. Publish the server, `@chronicle.app/server`, and what asks it, `@chronicle.app/client`.
