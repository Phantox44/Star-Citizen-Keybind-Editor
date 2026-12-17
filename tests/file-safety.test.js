const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { writeConfigFile, writeNewConfigFile } = require('../src/lib/file-safety');

const validXml = '<?xml version="1.0"?><ActionMaps><ActionProfiles profileName="test" /></ActionMaps>';

test('saving an existing configuration creates a backup before replacing it', async (t) => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'sc-keybind-test-'));
  t.after(() => fs.rm(directory, { recursive: true, force: true }));

  const filePath = path.join(directory, 'actionmaps.xml');
  const originalXml = '<?xml version="1.0"?><ActionMaps><ActionProfiles profileName="original" /></ActionMaps>';
  await fs.writeFile(filePath, originalXml, 'utf8');

  const result = await writeConfigFile(filePath, validXml);
  assert.equal(await fs.readFile(filePath, 'utf8'), validXml);
  assert.equal(await fs.readFile(result.backupPath, 'utf8'), originalXml);
  assert.equal(result.filePath, filePath);
});

test('saving a new configuration does not create a needless backup', async (t) => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'sc-keybind-test-'));
  t.after(() => fs.rm(directory, { recursive: true, force: true }));

  const filePath = path.join(directory, 'new-actionmaps.xml');
  const result = await writeNewConfigFile(filePath, validXml);
  assert.equal(await fs.readFile(filePath, 'utf8'), validXml);
  assert.equal(result.backupPath, null);
});

test('invalid XML is rejected without changing the existing file', async (t) => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'sc-keybind-test-'));
  t.after(() => fs.rm(directory, { recursive: true, force: true }));

  const filePath = path.join(directory, 'actionmaps.xml');
  const originalXml = '<?xml version="1.0"?><ActionMaps><ActionProfiles /></ActionMaps>';
  await fs.writeFile(filePath, originalXml, 'utf8');

  await assert.rejects(() => writeConfigFile(filePath, '<ActionMaps>broken'), /Nothing was saved because the keybinding profile is incomplete/);
  assert.equal(await fs.readFile(filePath, 'utf8'), originalXml);
});

test('saving through a symbolic link preserves the link and updates its target', async (t) => {
  if (process.platform === 'win32') {
    t.skip('Symbolic-link creation may require elevated Windows permissions.');
  }
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'sc-keybind-test-'));
  t.after(() => fs.rm(directory, { recursive: true, force: true }));

  const targetPath = path.join(directory, 'real-actionmaps.xml');
  const linkPath = path.join(directory, 'actionmaps.xml');
  const originalXml = '<?xml version="1.0"?><ActionMaps><ActionProfiles profileName="original" /></ActionMaps>';
  await fs.writeFile(targetPath, originalXml, 'utf8');
  await fs.symlink(targetPath, linkPath);

  const result = await writeConfigFile(linkPath, validXml);
  const linkInfo = await fs.lstat(linkPath);
  assert.equal(linkInfo.isSymbolicLink(), true);
  assert.equal(await fs.readFile(targetPath, 'utf8'), validXml);
  assert.equal(await fs.readFile(result.backupPath, 'utf8'), originalXml);
});
