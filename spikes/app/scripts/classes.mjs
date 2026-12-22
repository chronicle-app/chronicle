import { readFileSync } from 'node:fs';

/**
 * The schema's classes and their parents, read from the generated source. Importing
 * @chronicle.app/schema would bring every Zod schema into the browser with them.
 */
const SCHEMA = new URL('../../../core/schema/src/schema.ts', import.meta.url);

export function readClasses() {
  const [, body] = /export const CLASS_PARENTS[^=]*= (\{[\s\S]*?\n\});/.exec(
    readFileSync(SCHEMA, 'utf8')
  );
  const classes = {};
  for (const [, name, parents] of body.matchAll(/(\w+): \[([^\]]*)\]/g))
    classes[name] = [...parents.matchAll(/'(\w+)'/g)].map(m => m[1]);
  return classes;
}
