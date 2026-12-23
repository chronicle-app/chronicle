# @chronicle.app/server

## 0.6.0

### Minor Changes

- 84ba2b2: `chronicle serve` opens your store in a browser at `http://localhost:5337`, with an API for apps and agents under `/api/`. Both only read the store, and only your computer can reach them, so imports and queries run beside it. `--no-web` serves the API alone, `--port` picks another port, and `--db` another store. It's experimental and not yet in the CLI's help. Publish the server, `@chronicle.app/server`, and what asks it, `@chronicle.app/client`.

### Patch Changes

- Updated dependencies [932a4b0]
- Updated dependencies [21f117c]
- Updated dependencies [4eef8ee]
- Updated dependencies [0726b7e]
- Updated dependencies [365d66a]
- Updated dependencies [84ba2b2]
- Updated dependencies [f702c6a]
  - @chronicle.app/schema@0.6.0
  - @chronicle.app/persistence@0.6.0
  - @chronicle.app/client@0.6.0
  - @chronicle.app/cql@0.6.0
