# @chronicle.app/apple-health

## 0.6.0

### Patch Changes

- Updated dependencies [668d1fb]
- Updated dependencies [aaa7f9f]
- Updated dependencies [057d92d]
  - @chronicle.app/apple@0.6.0
  - @chronicle.app/logging@0.6.0

## 0.5.0

### Minor Changes

- 15228bd: Add the Apple Health plugin, run as `chronicle extract apple-health --input export.zip`. It reads the export the Health app makes, zipped or unzipped, and streams its `export.xml`. There are five kinds, grouped as the Health app groups its data, and a bare run asks which to read. Records come out newest first. `heart` has heart rate, resting and walking heart rate, heart rate variability, heart rate recovery, blood pressure, and the rhythm each ECG found. `respiratory` has respiratory rate and blood oxygen. `body-measurements` has weight and sleeping wrist temperature. `sleep` has nights and naps, with their stages. `activity` has steps and active energy. `--series` reads only the series it names, by Health's name for each type, such as `--series RestingHeartRate,RespiratoryRate`. Without a kind, a run reads the kinds they're in. A kind with none of them doesn't read the export. The flag's help lists every series. Each reading is a `MeasureAction` whose `agent` and `object` are you, with the value as a property of you. Its `instrument` is the device by the name it goes by in Health, with its hardware, such as `Watch7,1`, as its `model`, or the app that wrote the value. An ECG names only the watch's model, a `ProductModel` keyed by Apple's identifier for it. Each night or nap is a `SleepAction` whose result is a `SleepSession`, and each of its stages is an `ExperienceAction` whose result is a `SleepStage` of it: `light`, `deep`, `REM`, `awake`, or `asleep` when the stage isn't known. Time in bed isn't a stage, and isn't read. The export gives nothing an ID, so each record is keyed by what it says: when it happened, the device or app, and what was measured or the stage. Each record is asserted when Health wrote it, by its samples' `creationDate`.

  The vocabulary adds `MeasureAction`, `SleepAction`, `SleepSession`, and `SleepStage`, and properties of a person for the values measured: `heartRate`, `restingHeartRate`, `walkingHeartRate`, `heartRateVariabilitySdnn`, `heartRateRecovery`, `heartRhythm`, `respiratoryRate`, `oxygenSaturation`, `sleepingWristTemperature`, `weight`, `systolicBloodPressure`, `diastolicBloodPressure`, `stepCount`, and `activeEnergyBurned`. Every one but `heartRhythm` is a metric, marked with two new annotations. `metric` says what form a property's values take, and so how its values over a time combine: a `gauge` is a level or a rate, such as a heart rate, and combines as a mean, minimum, or maximum, and a `sum` is an amount, such as a number of steps or the energy burned, and adds up. `unit` is the one unit all its values are in, as a UCUM code such as `/min`, so values from any source can be compared. The generated `METRIC_PROPERTIES` gives each metric's form and unit, and the generator rejects a metric that isn't a gauge or a sum of numbers in one unit. A `Device` can be a watch, and is the instrument of any action done with it. `result` has an inverse, `resultOf`, so a record can name the action it is the result of, and a key can read through it, as a `SleepSession` does for its times. `isStageOf`, with its inverse `hasStage`, links a session to the session it is a stage of, such as a stretch of deep sleep to its night. It is a kind of `isPartOf`, and a whole's stages of the same type don't overlap.

  On the schema site, the keys guide explains paths that follow a property backwards, such as `resultOf.startTime`, and a metric's page gives the form its values take and their unit.

- 5ed2312: Apple Health, Facebook, Instagram, LinkedIn, Slack, Twitter, and YouTube Takeout survey what their exports hold, so `chronicle survey` counts what they would extract, and when each record happened. The exports have no index, so a survey reads the export as a run does, keeping only counts and times. Messages say how many conversations they're in, and YouTube's watches how many videos. Twitter's likes have a count but no dates, since the archive doesn't say when you liked anything. A Slack run's progress total now follows `--since`, `--until`, and `--limit`.
- c37d872: `chronicle scan <path>` looks through a folder or zip for the exports in it, and says for each which source reads it, where it starts, and the command that extracts it. It walks a folder of exports, opens each zip it finds by its index alone, reads a split Takeout's parts as one, and doesn't go into hidden folders, macOS bundles like a photo library, or links. It names the folders and zips at the top that hold no export, and any zip that won't open. Given a file or folder inside an export, like its `export.xml`, it finds that export. `chronicle survey <path>` counts what each export a scan of the path finds holds. A word with a `/`, a leading `~` or `.`, or a `.zip` is a path; any other is a source.

  A plugin's manifest says what each export strategy's exports look like from inside, as `layouts` under the strategy: paths from the folder the export starts at, with `*` and `{option}` as in `locations`, and `"supported": false` for a layout the plugin recognizes but can't read. Matching them takes no plugin code, so an export is found before its plugin is installed. `@chronicle.app/etl` adds `findExports`, to find the exports in a folder or zip, and `findExportsIn`, to find them in a list of paths like a package's manifest. `openExport` opens a folder in a zip by a path through it, like `export.zip/apple_health_export`. Apple Health declares its export's layout.

### Patch Changes

- Updated dependencies [27ce35d]
- Updated dependencies [b112f78]
  - @chronicle.app/apple@0.5.0
  - @chronicle.app/logging@0.5.0
