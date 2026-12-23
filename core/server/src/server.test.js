import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer as listen, request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { createClient } from '@chronicle.app/client';
import { createServer, serve } from '../dist/index.js';
import { makeSample } from '../dist/sample.js';

// The made-up archive, asked through the client an app uses.
const directory = mkdtempSync(join(tmpdir(), 'chronicle-server-'));
let server;
let http;
let client;
before(async () => {
  const path = join(directory, 'sample.db');
  await makeSample(path);
  server = createServer(path);
  http = listen(server.handle);
  await new Promise(resolve => {
    http.listen(0, '127.0.0.1', resolve);
  });
  client = createClient(`http://127.0.0.1:${http.address().port}`);
});
after(() => {
  http?.close();
  server?.close();
  rmSync(directory, { recursive: true, force: true });
});

const find = async (type, name) => {
  const { entities } = await client.query(`type:${type}`, { limit: 2000 });
  return client.thing(entities.find(e => e.name === name).id);
};

const status = (headers, method = 'GET') =>
  new Promise((resolve, reject) => {
    const { port } = http.address();
    request({ port, host: '127.0.0.1', path: '/api/status', method, headers }, res => {
      res.resume();
      resolve(res.statusCode);
    })
      .on('error', reject)
      .end();
  });

test('pages through everything, and counts the same', async () => {
  const { actions } = await client.status();
  const hours = await client.count('type:Action', 'timestamp:hour');
  assert.equal(
    hours.reduce((sum, [, n]) => sum + n, 0),
    actions
  );
  const seen = new Set();
  let cursor;
  do {
    const page = await client.query('type:Action', { limit: 1000, cursor });
    for (const { id } of page.actions) seen.add(id);
    cursor = page.next;
  } while (cursor);
  assert.equal(seen.size, actions);
});

test('gives an entity its values, relationships and history', async () => {
  const song = await find('MusicRecording', 'Paper Boats');
  assert.equal(song.entity.type, 'MusicRecording');
  assert.equal(song.entity.values.duration, 'PT3M5S');
  const out = Object.fromEntries(song.relations.map(r => [r.property, r.entities[0].name]));
  assert.deepEqual(out, { artist: 'The Lanterns', inAlbum: 'Night Ferry' });
  const [{ type, total }] = song.history;
  assert.equal(type, 'ListenAction');
  assert.ok(total > 1);
});

test('separates relationships by type, and gives the true total of a long one', async () => {
  const { relations } = await find('Person', 'Tom Okafor');
  const received = relations.filter(r => r.property === 'recipient' && r.direction === 'in');
  assert.deepEqual(received.map(r => r.entities[0].type).sort(), ['CallSession', 'Message']);
  const { relations: inside } = await find('Repository', 'sam/tides');
  assert.ok(inside[0].total > 60);
  assert.equal(inside[0].entities.length, 60);
});

test('says what went wrong', async () => {
  await assert.rejects(client.thing('nothing-has-this-id'), /id/);
  await assert.rejects(client.query('type:'));
});

test('answers only this machine, and only to read', async () => {
  assert.equal(await status({ host: 'localhost' }), 200);
  assert.equal(await status({ host: 'localhost', origin: 'http://localhost' }), 200);
  // Another website, and another name that points at this machine.
  assert.equal(await status({ host: 'localhost', origin: 'https://example.com' }), 403);
  assert.equal(await status({ host: 'example.com' }), 403);
  assert.equal(await status({ host: 'web.chronicle.localhost:7777' }), 200);
  assert.equal(await status({ host: 'localhost.example.com' }), 403);
  assert.equal(await status({ host: 'localhost' }, 'POST'), 405);
});

test('serves the web app and the API from one address, and nothing outside its folder', async () => {
  const site = join(directory, 'site');
  mkdirSync(join(site, 'assets'), { recursive: true });
  writeFileSync(join(site, 'index.html'), 'the app');
  writeFileSync(join(site, 'assets', 'app.js'), 'code');
  const store = join(directory, 'sample.db');
  const { url, close } = await serve({ store, port: 0, site });
  try {
    const get = async path => {
      const res = await fetch(url + path);
      return [res.status, await res.text()];
    };
    assert.deepEqual(await get('/'), [200, 'the app']);
    assert.deepEqual(await get('/things/abc?x=1'), [200, 'the app']);
    assert.deepEqual(await get('/assets/app.js'), [200, 'code']);
    assert.equal((await get('/assets/gone.js'))[0], 404);
    assert.equal(JSON.parse((await get('/api/status'))[1]).store, 'sample.db');
    // `fetch` settles `..` itself, so this goes as it is.
    const { port } = new URL(url);
    const outside = await new Promise((resolve, reject) => {
      request({ port, host: '127.0.0.1', path: '/../sample.db' }, res => {
        res.resume();
        resolve(res.statusCode);
      })
        .on('error', reject)
        .end();
    });
    assert.equal(outside, 404);
    await assert.rejects(serve({ store, port: Number(port) }), { code: 'EADDRINUSE' });
  } finally {
    await close();
  }
  await assert.rejects(fetch(url));
});
