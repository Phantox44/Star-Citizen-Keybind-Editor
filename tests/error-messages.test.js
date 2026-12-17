const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { describeError, describeGameDataError } = require('../src/lib/error-messages');

test('missing game data says what to do and that a game folder will not fix it', () => {
  const message = describeGameDataError(Object.assign(new Error('ENOENT: raw'), { code: 'ENOENT' }), '/app/data/game-data.json');
  assert.match(message, /has not been created yet/);
  assert.match(message, /\/app\/data\/game-data\.json/);
  assert.match(message, /Choosing a game folder does not create this file/);
  assert.doesNotMatch(message, /ENOENT/);
});

test('file errors name the real file instead of the temporary one', () => {
  const error = Object.assign(new Error('EPERM: raw'), { code: 'EPERM', path: '/p/actionmaps.xml.tmp-42', dest: '/p/actionmaps.xml' });
  assert.match(describeError(error), /^\/p\/actionmaps\.xml could not be accessed/);
  const writeError = Object.assign(new Error('ENOSPC: raw'), { code: 'ENOSPC', path: '/p/actionmaps.xml.tmp-42' });
  assert.match(describeError(writeError), /write \/p\/actionmaps\.xml\.$/);
});

test('messages that are already readable pass through', () => {
  assert.equal(describeError(new Error('Choose LIVE or PTU.')), 'Choose LIVE or PTU.');
});

test('every channel the preload script calls has a handler', () => {
  const read = (file) => fs.readFileSync(path.join(__dirname, '../src', file), 'utf8');
  const called = [...read('preload.js').matchAll(/invoke\('([^']+)'/g)].map((match) => match[1]);
  const handled = new Set([...read('main.js').matchAll(/\bhandle\('([^']+)'/g)].map((match) => match[1]));
  assert.ok(called.length > 0);
  assert.deepEqual(called.filter((channel) => !handled.has(channel)), []);
});
