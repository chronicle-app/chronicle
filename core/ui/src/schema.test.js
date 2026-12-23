import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { CLASSES, ICONS, PLAIN, iconClass, iconFor } from '../dist/schema/index.js';

const classes = Object.keys(CLASSES);

test('every class has an icon that says something, and every icon is for a real class', () => {
  assert.deepEqual(
    Object.keys(ICONS).filter(type => !classes.includes(type)),
    []
  );
  assert.deepEqual(
    classes.filter(type => !PLAIN.includes(type) && PLAIN.includes(iconClass(type))),
    []
  );
});

test('every icon is only paths, which is what a canvas can draw', () => {
  assert.deepEqual(
    classes.filter(type => iconFor(type).some(([tag]) => tag !== 'path')),
    []
  );
});

test('words are only for real classes', () => {
  const source = readFileSync(new URL('schema/words.ts', import.meta.url), 'utf8');
  const named = [...source.matchAll(/^ {2}(\w+Action): \[/gm)].map(([, type]) => type);
  assert.ok(named.length > 0);
  assert.deepEqual(
    named.filter(type => !classes.includes(type)),
    []
  );
});
