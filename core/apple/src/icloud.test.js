import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DatabaseSync } from 'node:sqlite';
import { mkdirSync, mkdtempSync, rmSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PersonSchema } from '@chronicle.app/schema';
import {
  getICloudAccount,
  buildICloudPersonSchema,
  ContactCache,
  readICloudFile,
} from '../dist/index.js';

/** A keyed archive of one string, as `plutil -convert xml1` prints it. */
const archived = value =>
  `<plist><dict><key>$objects</key><array><string>$null</string><string>${value}</string></array></dict></plist>`;

test('account lookup picks the logged-in account, passes paths as arguments, and falls back', async t => {
  const calls = [];
  const account = await getICloudAccount({
    platform: 'darwin',
    homeDir: '/fixture/quoted " $ home',
    run(command, args) {
      calls.push([command, args]);
      return JSON.stringify({
        Accounts: [
          { AccountID: 'old@example.com', LoggedIn: false },
          { AccountID: 'me@example.com', AccountDSID: 123, LoggedIn: true },
        ],
      });
    },
  });
  assert.equal(account.email, 'me@example.com');
  assert.equal(account.dsid, '123');
  assert.equal(
    calls[0][1].at(-1),
    '/fixture/quoted " $ home/Library/Preferences/MobileMeAccounts.plist'
  );
  const person = await buildICloudPersonSchema(account);
  assert.equal(person.sourceId, '123');
  assert.deepEqual(person.sameAs, ['@me']);

  // Without the plist, `defaults` output is piped to plutil rather than interpolated.
  let step = 0;
  const fallback = await getICloudAccount({
    platform: 'darwin',
    run(command, args, input) {
      step++;
      if (step === 1) throw new Error('missing plist');
      if (step === 2) {
        assert.equal(command, '/usr/bin/defaults');
        return 'fixture-plist';
      }
      assert.equal(input, 'fixture-plist');
      return JSON.stringify([{ AccountID: 'fallback@example.com', LoggedIn: '1' }]);
    },
  });
  assert.equal(fallback.email, 'fallback@example.com');

  // Newer macOS leaves the preferences empty; the Apple Account is read from
  // the Accounts database, whose properties are keyed archives.
  const home = mkdtempSync(join(tmpdir(), 'accounts-fixture-'));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  mkdirSync(join(home, 'Library/Accounts'), { recursive: true });
  const accountsDb = new DatabaseSync(join(home, 'Library/Accounts/Accounts4.sqlite'));
  accountsDb.exec(`CREATE TABLE ZACCOUNTTYPE (Z_PK INTEGER, ZIDENTIFIER TEXT);
    CREATE TABLE ZACCOUNT (Z_PK INTEGER, ZACCOUNTTYPE INTEGER, ZUSERNAME TEXT, ZACTIVE INTEGER);
    CREATE TABLE ZACCOUNTPROPERTY (ZOWNER INTEGER, ZKEY TEXT, ZVALUE BLOB);
    INSERT INTO ZACCOUNTTYPE VALUES (1, 'com.apple.account.AppleAccount'), (2, 'com.apple.account.Google');
    INSERT INTO ZACCOUNT VALUES (1, 2, 'other@example.com', 1), (2, 1, 'db@example.com', 1);
    INSERT INTO ZACCOUNTPROPERTY VALUES (2, 'personID', CAST('456' AS BLOB)),
      (2, 'ACPropertyFullName', CAST('Pat &amp; Sam' AS BLOB)), (1, 'personID', CAST('999' AS BLOB));`);
  accountsDb.close();
  const fromDb = await getICloudAccount({
    platform: 'darwin',
    homeDir: home,
    run(command, args, input) {
      if (args.includes('xml1')) return archived(Buffer.from(input).toString());
      return command === '/usr/bin/plutil' ? '{}' : '';
    },
  });
  assert.equal(fromDb.email, 'db@example.com');
  assert.equal(fromDb.dsid, '456');
  assert.equal(fromDb.displayName, 'Pat & Sam');
  assert.equal((await buildICloudPersonSchema(fromDb)).sourceId, '456');

  assert.equal(
    await getICloudAccount({
      platform: 'linux',
      run() {
        throw new Error('must not run');
      },
    }),
    null
  );
  assert.equal(
    await getICloudAccount({
      platform: 'darwin',
      homeDir: '/fixture/no-home',
      run() {
        throw new Error('denied');
      },
    }),
    null
  );

  // Without a readable account there is no identifier to key the owner on.
  assert.equal(await buildICloudPersonSchema(null), null);
  assert.equal(
    await buildICloudPersonSchema(undefined, {
      platform: 'darwin',
      homeDir: '/fixture/no-home',
      run() {
        throw new Error('denied');
      },
    }),
    null
  );
  assert.deepEqual(PersonSchema.parse(person), person);
});

test('read-only contact cache combines databases and resolves email, phone and ambiguous names', t => {
  const dir = mkdtempSync(join(tmpdir(), 'contacts-fixture-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const paths = [join(dir, 'first.db'), join(dir, 'second.db')];
  for (const [i, file] of paths.entries()) {
    const db = new DatabaseSync(file);
    db.exec(`CREATE TABLE ZABCDRECORD (Z_PK INTEGER, ZFIRSTNAME TEXT, ZLASTNAME TEXT, ZORGANIZATION TEXT, ZEXTERNALUUID TEXT);
      CREATE TABLE ZABCDEMAILADDRESS (ZOWNER INTEGER, ZADDRESS TEXT);
      CREATE TABLE ZABCDPHONENUMBER (ZOWNER INTEGER, ZFULLNUMBER TEXT);
      INSERT INTO ZABCDRECORD VALUES (1, 'Pat', 'Example', NULL, 'contact-${i}');
      INSERT INTO ZABCDEMAILADDRESS VALUES (1, 'pat${i}@example.com');`);
    if (i === 0) db.exec("INSERT INTO ZABCDPHONENUMBER VALUES (1, '+1 (416) 555-0123');");
    db.close();
  }
  const before = paths.map(file => readFileSync(file));
  const cache = new ContactCache(paths);
  assert.equal(cache.lookupByEmail('PAT1@example.com').id, 'contact-1');
  assert.equal(cache.lookupByPhone('+14165550123').id, 'contact-0');
  assert.equal(cache.lookupByName('Pat Example'), null);
  assert.equal(cache.lookupByName('Pat Example', { preferPhone: true }).id, 'contact-0');
  assert.equal(cache.getAllContactsWithEmails().length, 2);
  assert.deepEqual(
    paths.map(file => readFileSync(file)),
    before
  );
  // An empty cache must not fall back to the host's own contacts.
  assert.equal(new ContactCache([]).lookupByHandle('nobody@example.com'), null);
});

test('an iCloud Drive file not yet on the Mac is downloaded, with the files read next, then read', async () => {
  // macOS fails a read of a placeholder with EDEADLK, which Node reports as errno -11.
  const notDownloaded = () => Object.assign(new Error('Unknown system error -11'), { errno: -11 });
  const calls = [];
  let reads = 0;
  const options = {
    platform: 'darwin',
    alsoDownload: ['/drive/b.json.gz'],
    async sleep() {},
    async run(command, args) {
      calls.push([command, args]);
    },
    async read() {
      if (++reads < 3) throw notDownloaded();
      return Buffer.from('day');
    },
  };
  assert.equal(String(await readICloudFile('/drive/a.json.gz', options)), 'day');
  assert.deepEqual(calls, [
    ['/usr/bin/brctl', ['download', '/drive/a.json.gz', '/drive/b.json.gz']],
  ]);

  // A file that never arrives fails as a missing input; other errors pass through.
  await assert.rejects(
    readICloudFile('/drive/a.json.gz', {
      ...options,
      timeoutMs: 1000,
      async read() {
        throw notDownloaded();
      },
    }),
    { code: 'input-not-found' }
  );
  const missing = Object.assign(new Error('missing'), { code: 'ENOENT' });
  await assert.rejects(
    readICloudFile('/drive/a.json.gz', {
      ...options,
      async read() {
        throw missing;
      },
    }),
    missing
  );
});
