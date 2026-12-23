# @chronicle.app/apple-notes

## 0.6.0

### Patch Changes

- Updated dependencies [668d1fb]
  - @chronicle.app/apple@0.6.0
  - @chronicle.app/etl-sqlite@0.6.0

## 0.5.0

### Minor Changes

- da123cb: Add the Apple Notes plugin, run as `chronicle extract apple-notes`. It extracts each note in Notes on a Mac, as its last edit and when it was made, and, when asked for with `-t edits`, the bursts of writing still in each one, credited to whoever typed them. A note is an `UpdateAction` at its last edit, whose `object` is the `Note`, keyed by its ID, with its text as Markdown, its hashtags as `tags`, its folder as a `Collection` in the account of whoever owns it, and its image, drawing, PDF, scan, audio, and video attachments under `contains`, and a `CreateAction` by whoever made it. `--since` bounds when each note was last edited, so an incremental run picks up every note changed since. Notes stamps each stretch of text with when it was written and each character with the Notes install that typed it, which each note maps to a person's CloudKit user ID. So `edits` gives each burst of one person's writing as an `UpdateAction` of the note, with its start and end, and the text from it that's still in the note as a `Changeset`, the change it made. You are your Apple Account, as in the other Apple plugins. Anyone else is keyed by their CloudKit user ID in Notes, named from the note's shares, and linked to the same person in other sources by every email and number the shares list, and by the Contacts card each one finds, with its other emails and numbers.

  The vocabulary adds `Note`: a text that its author keeps and edits, such as a note in a notes app or a page in a personal wiki, as against a `DocumentObject`, which is a file. A `Changeset` can be a change applied directly, as the `result` of the `UpdateAction` that made it, as well as a proposal such as a pull request. Its `body` is the text it adds. `nodeKey` gives a node's identity, the hash of the keyset its `@key` names, as a store derives it, so one node can name another, as a note's text names a photo in it as `cid:` and that identity.

- 266f585: `chronicle survey` counts what each source on this computer holds, and over which years, without extracting it. It surveys every source `chronicle scan` finds ready, all at once, and fills in a table as each answers, with where each count comes from. A source that isn't ready is listed with what's in its way, and what to do about it. One read online is listed as not surveyable, with the command that extracts it, and so, in a survey of a folder, a zip, or one source, is one that can't say how much it holds. `chronicle survey <source>` shows one source's records by year, and takes the options `extract` does, so `chronicle survey moves-app --input ~/moves_export` counts an export before you extract it. `--type`, `--since`, and `--until` count what a run with them would extract, and `--format json` or `csv` gives the counts as data.

  An extractor says how much a run would read with `survey()`. For each record type it gives a count, the first and last times, totals worth showing beside the count, like Chrome's pages or iMessage's conversations and attachment bytes, and, when asked, the records in each month. It's measured as cheaply as the source allows, with aggregate queries or file dates, and only a source with no other way to count reads every record. `@chronicle.app/etl-sqlite` adds `monthSql` and `countsByMonth` to count records by month in a query. Apple Call History, Apple Notes, Apple Podcasts, Voice Memos, Apple Wallet, Arc Timeline, Chrome, Claude Code, FoodNoms, iMessage, Moves, Obsidian, Safari, Shazam, the shell history, Things, Timing, WhatsApp, and Zotero each survey what they hold.

### Patch Changes

- 67d3035: `chronicle scan` finds the sources on this computer and says whether each is ready to extract, with the command that extracts it. `chronicle scan chrome` looks for one source, and `--format json` or `csv` lists every row with its command. It opens what it finds to check it can be read, reads none of it, and stays off the network. A row macOS blocks says it needs Full Disk Access, and a source whose plugin isn't installed says which plugin to install.

  A plugin's manifest says where each strategy's files are, as `locations` under the strategy: a path in the home folder, with `*` for any name within one folder and `{option}` for a name that is also the run's option, like Chrome's `{profile}`. A plugin can export a `Locator` from `@chronicle.app/etl` to name what a location matched, or to find what no path can. Chrome names each profile as its profile menu does, with the account it's signed in to. Obsidian lists each vault it has opened, and GitHub finds the credential a run would use without asking GitHub whether it still works.

- Updated dependencies [27ce35d]
- Updated dependencies [679e9c8]
- Updated dependencies [b112f78]
- Updated dependencies [266f585]
  - @chronicle.app/apple@0.5.0
  - @chronicle.app/etl-sqlite@0.5.0
