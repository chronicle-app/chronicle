---
'@chronicle.app/cli': patch
'@chronicle.app/etl': patch
'@chronicle.app/persistence': patch
---

`chronicle import` stores each record as it's read. It held the whole source in memory first, so a large one, such as Timing's millions of app activities, ran out of memory before anything was imported. The store no longer reads all of a thing's history again for each batch of records about it, so a long import keeps its pace and its memory stays level. Progress shows, and Ctrl-C works, while a run reads a local database.
