# @chronicle.app/apple-wallet

## 0.6.0

### Patch Changes

- Updated dependencies [668d1fb]
  - @chronicle.app/apple@0.6.0
  - @chronicle.app/etl-sqlite@0.6.0

## 0.5.0

### Minor Changes

- 8c47a8f: Add the Apple Wallet plugin, run as `chronicle extract apple-wallet`. It extracts the card transactions in Wallet on a Mac, which a card's issuer sends soon after each purchase, with the time to the second, whether the card was used with Apple Pay, in person, or online. Wallet keeps only the ten most recent transactions on each card, so run it often; the archive keeps the rest. Each transaction is a `PayAction`, with you as its `agent` and the card as its `instrument`. Its `result` is the `FinancialTransaction`, keyed by Wallet's ID for it, and the action is keyed by its transaction. The transaction carries the `amount`, a `MonetaryAmount`, and the merchant as its `recipient`, an `Agent` keyed by the name the issuer sends. The card is a `PaymentCard` keyed by the card network's identifier for it, named as its issuer shows it, with its last digits as its `alternateName` and its kind as its `category`. The `FinancialAccount` the card is `inAccount` is keyed by the issuer's identifier for the account when the issuer gives one, which outlives the card number, and otherwise by the card the payment used; it is named after the issuer, as a chart of accounts names it, and is a `liability` for a credit card and an `asset` for a debit or prepaid one. Each transaction carries that account's side as one `FinancialPosting` under `hasPart`, keyed by the transaction and the account, negative for a purchase. Where the transaction happened is its `location` when Wallet knows. Each run is a snapshot, since an issuer can update a transaction after sending it.

  The vocabulary adds `TradeAction` and its kind `PayAction`; the `FinancialTransaction` that moving money produces, with its `amount`; the `FinancialPosting` that is one account's side of it, with its signed `amount`; `MonetaryAmount`, a sum of money with its `value` and `currency`, which every `amount` is; the `FinancialAccount` that money is counted in, with its `financialAccountType`; and the `PaymentCard` that payments draw on. `recipient` applies to a `FinancialTransaction`, and `inAccount` can name a `FinancialAccount`. A property can now name its inverse with `inverseName`: `isPartOf` names `hasPart`, a record can give the relation under either name, the generated types accept the inverse on the forward property's range, and `INVERSE_PROPERTIES` maps each inverse name to the forward property a store keeps.

  `@chronicle.app/etl` adds `reference(node)`: a node's identity alone, its `@type`, `@key`, and the fields its key names, for a node that appears again in one payload. A plugin's `SHAPES.md` leaves out `@asserts`, the completeness marker a snapshot source puts on every node, as it already leaves out `@assertedAt`.

- 9d6d834: iMessage, Apple Call History, Voice Memos, Apple Wallet, Shazam, Things, Apple Podcasts, and WhatsApp declare the tables and columns they read in their app's database, so `chronicle scan ~/Library/Messages` finds a `chat.db`, as does a scan of any folder with a copy of one, and extract refuses a version of the database it can't read. A scan of a folder calls what it finds by its schema a database, as in "Found 2 exports and 1 database", and when it finds only databases where their apps keep them, doesn't list the rest of the folder, the app's own, as unrecognized.
- 266f585: `chronicle survey` counts what each source on this computer holds, and over which years, without extracting it. It surveys every source `chronicle scan` finds ready, all at once, and fills in a table as each answers, with where each count comes from. A source that isn't ready is listed with what's in its way, and what to do about it. One read online is listed as not surveyable, with the command that extracts it, and so, in a survey of a folder, a zip, or one source, is one that can't say how much it holds. `chronicle survey <source>` shows one source's records by year, and takes the options `extract` does, so `chronicle survey moves-app --input ~/moves_export` counts an export before you extract it. `--type`, `--since`, and `--until` count what a run with them would extract, and `--format json` or `csv` gives the counts as data.

  An extractor says how much a run would read with `survey()`. For each record type it gives a count, the first and last times, totals worth showing beside the count, like Chrome's pages or iMessage's conversations and attachment bytes, and, when asked, the records in each month. It's measured as cheaply as the source allows, with aggregate queries or file dates, and only a source with no other way to count reads every record. `@chronicle.app/etl-sqlite` adds `monthSql` and `countsByMonth` to count records by month in a query. Apple Call History, Apple Notes, Apple Podcasts, Voice Memos, Apple Wallet, Arc Timeline, Chrome, Claude Code, FoodNoms, iMessage, Moves, Obsidian, Safari, Shazam, the shell history, Things, Timing, WhatsApp, and Zotero each survey what they hold.

### Patch Changes

- 27ce35d: `@chronicle.app/icloud` is now `@chronicle.app/apple`, since it reads Apple data on a Mac beyond iCloud: the Apple Account signed in, AddressBook contacts, and now binary property lists. Its exports are unchanged, and records still name the Apple Account `icloud`, so every identity stays the same. It adds `parseBinaryPlist` and `Uid`, which read a binary property list such as an NSKeyedArchiver archive; the Shazam plugin, which had its own, now uses them. The plugins that used `@chronicle.app/icloud` depend on `@chronicle.app/apple` instead.
- 67d3035: `chronicle scan` finds the sources on this computer and says whether each is ready to extract, with the command that extracts it. `chronicle scan chrome` looks for one source, and `--format json` or `csv` lists every row with its command. It opens what it finds to check it can be read, reads none of it, and stays off the network. A row macOS blocks says it needs Full Disk Access, and a source whose plugin isn't installed says which plugin to install.

  A plugin's manifest says where each strategy's files are, as `locations` under the strategy: a path in the home folder, with `*` for any name within one folder and `{option}` for a name that is also the run's option, like Chrome's `{profile}`. A plugin can export a `Locator` from `@chronicle.app/etl` to name what a location matched, or to find what no path can. Chrome names each profile as its profile menu does, with the account it's signed in to. Obsidian lists each vault it has opened, and GitHub finds the credential a run would use without asking GitHub whether it still works.

- Updated dependencies [27ce35d]
- Updated dependencies [679e9c8]
- Updated dependencies [b112f78]
- Updated dependencies [266f585]
  - @chronicle.app/apple@0.5.0
  - @chronicle.app/etl-sqlite@0.5.0
