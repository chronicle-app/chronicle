import { rmSync } from 'node:fs';

// The next `npm run dev` makes a new one.
for (const end of ['db', 'db-shm', 'db-wal', 'ops.db', 'ops.db-shm', 'ops.db-wal'])
  rmSync(`.data/sample.${end}`, { force: true });
console.log('Sample archive removed. `npm run dev` makes a new one.');
