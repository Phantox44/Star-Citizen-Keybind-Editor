const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const {
  normalizeInstallRoot,
  resolveGameDirectory,
  findActionmapsFile,
  getDefaultActionmapsPath,
  detectGameInstall,
} = require('../src/lib/game-install');

async function temporaryDirectory(t) {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'sc-keybind-game-'));
  t.after(() => fs.rm(directory, { recursive: true, force: true }));
  return directory;
}

async function createChannel(root, channel) {
  const directory = path.join(root, channel);
  await fs.mkdir(path.join(directory, 'Data'), { recursive: true });
  return directory;
}

test('resolves LIVE and PTU independently from the same installation root', async (t) => {
  const root = await temporaryDirectory(t);
  const live = await createChannel(root, 'LIVE');
  const ptu = await createChannel(root, 'PTU');
  assert.equal(await resolveGameDirectory(root, 'LIVE'), live);
  assert.equal(await resolveGameDirectory(root, 'PTU'), ptu);
});

test('accepts a channel folder selected directly', async (t) => {
  const root = await temporaryDirectory(t);
  const ptu = await createChannel(root, 'PTU');
  assert.equal(await resolveGameDirectory(ptu, 'PTU'), ptu);
  assert.equal(normalizeInstallRoot(ptu), root);
});

test('does not silently substitute LIVE when PTU was requested', async (t) => {
  const root = await temporaryDirectory(t);
  await createChannel(root, 'LIVE');
  assert.equal(await resolveGameDirectory(root, 'PTU'), null);
});

test('rejects a folder without a Star Citizen Data directory', async (t) => {
  const root = await temporaryDirectory(t);
  await fs.mkdir(path.join(root, 'Documents'));
  assert.equal(await resolveGameDirectory(root, 'LIVE'), null);
});

test('finds the default profile before named profiles', async (t) => {
  const root = await temporaryDirectory(t);
  const game = await createChannel(root, 'LIVE');
  const profiles = path.join(game, 'USER', 'client', '0', 'Profiles');
  const expected = path.join(profiles, 'default', 'actionmaps.xml');
  await fs.mkdir(path.dirname(expected), { recursive: true });
  await fs.mkdir(path.join(profiles, 'My HOSAS'), { recursive: true });
  await fs.writeFile(path.join(profiles, 'My HOSAS', 'actionmaps.xml'), '<ActionMaps/>');
  await fs.writeFile(expected, '<ActionMaps/>');
  assert.equal(await findActionmapsFile(game), expected);
  assert.equal(getDefaultActionmapsPath(game), expected);
});

test('finds a named profile when the default profile does not exist', async (t) => {
  const root = await temporaryDirectory(t);
  const game = await createChannel(root, 'PTU');
  const expected = path.join(game, 'USER', 'client', '0', 'Profiles', 'My HOSAS', 'actionmaps.xml');
  await fs.mkdir(path.dirname(expected), { recursive: true });
  await fs.writeFile(expected, '<ActionMaps/>');
  assert.equal(await findActionmapsFile(game), expected);
});

test('keeps the detected installation root when the selected channel is absent', async (t) => {
  const root = await temporaryDirectory(t);
  const result = await detectGameInstall('PTU', [root]);
  assert.equal(result.channel, 'PTU');
  assert.equal(result.gameDirectory, null);
  assert.equal(result.installRoot, root);
});

test('returns no installation when the standard candidate is missing', async () => {
  const result = await detectGameInstall('LIVE', ['/a/path/that/does/not/exist']);
  assert.equal(result.channel, 'LIVE');
  assert.equal(result.gameDirectory, null);
  assert.equal(result.installRoot, null);
});

test('handles an empty saved path safely', async () => {
  assert.equal(await resolveGameDirectory('', 'LIVE'), null);
});

test('finds actionmaps.xml when the folder is lowercase "user" (Wine/Linux)', async (t) => {
  const root = await temporaryDirectory(t);
  const game = await createChannel(root, 'LIVE');
  const expected = path.join(game, 'user', 'client', '0', 'Profiles', 'default', 'actionmaps.xml');
  await fs.mkdir(path.dirname(expected), { recursive: true });
  await fs.writeFile(expected, '<ActionMaps/>');
  assert.equal(await findActionmapsFile(game), expected);
  assert.equal(getDefaultActionmapsPath(game), expected);
});

test('accepts a channel folder that has Data.p4k but no Data directory', async (t) => {
  const root = await temporaryDirectory(t);
  const live = path.join(root, 'LIVE');
  await fs.mkdir(live, { recursive: true });
  await fs.writeFile(path.join(live, 'Data.p4k'), '');
  assert.equal(await resolveGameDirectory(root, 'LIVE'), live);
});
