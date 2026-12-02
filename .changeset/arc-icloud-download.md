---
'@chronicle.app/apple': minor
'@chronicle.app/arc-timeline': patch
---

Arc Timeline downloads day files that iCloud Drive keeps only in the cloud, rather than failing with `Unknown system error -11`. It downloads the next files with each one, so a run waits on batches. `readICloudFile` in `@chronicle.app/apple` reads any file in iCloud Drive this way.
