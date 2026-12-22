import { readFileSync } from 'node:fs';
import { createServer } from 'vite';
import { readClasses } from './classes.mjs';

/** Every class in the schema has an icon that says something, and every icon is for a real class. */
const vite = await createServer({
  configFile: false,
  appType: 'custom',
  logLevel: 'error',
  server: { middlewareMode: true, ws: false },
  plugins: [
    {
      name: 'classes',
      resolveId: id => (id === 'virtual:schema-classes' ? '\0classes' : null),
      load: id => (id === '\0classes' ? `export default ${JSON.stringify(readClasses())}` : null),
    },
  ],
});
const { ICONS, PLAIN, iconClass, iconFor } = await vite.ssrLoadModule('/src/schema/icons.ts');
await vite.close();

const classes = Object.keys(readClasses());
const problems = [
  ...Object.keys(ICONS)
    .filter(t => !classes.includes(t))
    .map(t => `${t} isn't in the schema.`),
  ...classes
    .filter(t => !PLAIN.includes(t) && PLAIN.includes(iconClass(t)))
    .map(t => `${t} has no icon, and nor do its parents.`),
  // The timeline draws icons on a canvas, from their paths.
  ...classes
    .filter(t => iconFor(t).some(([tag]) => tag !== 'path'))
    .map(t => `${t}'s icon has more in it than paths.`),
  ...[...readFileSync('src/schema/words.ts', 'utf8').matchAll(/^ {2}(\w+Action): \[/gm)]
    .filter(([, t]) => !classes.includes(t))
    .map(([, t]) => `${t} has words but isn't in the schema.`),
];
if (problems.length) {
  console.error(problems.join('\n'));
  process.exit(1);
}
console.log(`Icons: all ${classes.length} classes have one.`);
