const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const zlib = require('node:zlib');
const { spawnSync } = require('node:child_process');

const SCRIPT = path.join(__dirname, '../tools/update-game-data.js');
const needsZstd = { skip: zlib.zstdCompressSync ? false : 'this Node.js version has no Zstandard support' };

/** Encode a small tree in the binary XML format that the game uses. */
function cryXml(root) {
  let strings = Buffer.alloc(0);
  const str = (text) => { const at = strings.length; strings = Buffer.concat([strings, Buffer.from(`${text}\0`)]); return at; };
  const nodes = [root];
  const attrs = [];
  const children = [];
  for (const node of nodes) {
    node.firstAttr = attrs.length;
    for (const pair of Object.entries(node.attrs || {})) attrs.push(pair.map(str));
    node.firstChild = children.length;
    for (const child of node.children || []) { children.push(nodes.length); nodes.push(child); }
  }
  const u32 = (...values) => { const b = Buffer.alloc(values.length * 4); values.forEach((v, i) => b.writeUInt32LE(v, i * 4)); return b; };
  const nodeTable = Buffer.concat(nodes.map((node) => {
    const b = Buffer.alloc(28);
    b.writeUInt32LE(str(node.tag), 0);
    b.writeUInt32LE(str(''), 4);
    b.writeUInt16LE(Object.keys(node.attrs || {}).length, 8);
    b.writeUInt16LE((node.children || []).length, 10);
    b.writeUInt32LE(node.firstAttr, 16);
    b.writeUInt32LE(node.firstChild, 20);
    return b;
  }));
  const attrTable = u32(...attrs.flat());
  const childTable = u32(...children);
  const a = 44 + nodeTable.length;
  const c = a + attrTable.length;
  const s = c + childTable.length;
  return Buffer.concat([Buffer.from('CryXmlB\0'), u32(0, 44, nodes.length, a, attrs.length, c, children.length, s, strings.length), nodeTable, attrTable, childTable, strings]);
}

/** Build a ZIP64 archive with the game's own local header signature. */
function p4k(files) {
  const locals = [];
  const central = [];
  let offset = 0;
  for (const [name, contents, corrupt] of files) {
    const id = Buffer.from(name.replaceAll('/', '\\'));
    const data = corrupt ? Buffer.alloc(64, 7) : zlib.zstdCompressSync(contents);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x14034b50, 0);
    local.writeUInt16LE(100, 8);
    local.writeUInt16LE(id.length, 26);
    const head = Buffer.alloc(46);
    head.writeUInt32LE(0x02014b50, 0);
    head.writeUInt16LE(100, 10);
    head.writeUInt32LE(0xffffffff, 20);
    head.writeUInt32LE(0xffffffff, 24);
    head.writeUInt16LE(id.length, 28);
    head.writeUInt16LE(28, 30);
    head.writeUInt32LE(0xffffffff, 42);
    const extra = Buffer.alloc(28);
    extra.writeUInt16LE(1, 0);
    extra.writeUInt16LE(24, 2);
    [contents.length, data.length, offset].forEach((value, i) => extra.writeBigUInt64LE(BigInt(value), 4 + i * 8));
    locals.push(local, id, data);
    central.push(head, id, extra);
    offset += 30 + id.length + data.length;
  }
  const index = Buffer.concat(central);
  const end64 = Buffer.alloc(56);
  end64.writeUInt32LE(0x06064b50, 0);
  end64.writeBigUInt64LE(BigInt(index.length), 40);
  end64.writeBigUInt64LE(BigInt(offset), 48);
  const locator = Buffer.alloc(20);
  locator.writeUInt32LE(0x07064b50, 0);
  locator.writeBigUInt64LE(BigInt(offset + index.length), 8);
  const end = Buffer.alloc(22, 0xff);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(0, 20);
  return Buffer.concat([...locals, index, end64, locator, end]);
}

const gameFiles = (actions) => [
  ['Data/Other/unrelated.xml', Buffer.from('ignored')],
  ['Data/Libs/Config/defaultProfile.xml', cryXml({ tag: 'profile', children: [{
    tag: 'actionmap', attrs: { name: 'ship', UILabel: '@ship' },
    children: actions.map((name) => ({ tag: 'action', attrs: { name, UILabel: `@${name}`, keyboard: 'n' } })),
  }] })],
  ['Data/Libs/Config/keybinding_localization.xml', cryXml({ tag: 'keys', children: [{
    tag: 'device', attrs: { name: 'keyboard' }, children: [{ tag: 'Key', attrs: { name: 'n', localizationString: '@key_n' } }],
  }] })],
  ['Data/Localization/english/global.ini', Buffer.from('\uFEFFship=Ship\nland=Landing Gear\nkey_n=N\n')],
];

async function makeInstall(t, files) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'sc update test-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  await fs.mkdir(path.join(root, 'LIVE'));
  await fs.writeFile(path.join(root, 'LIVE', 'Data.p4k'), p4k(files));
  await fs.writeFile(path.join(root, 'LIVE', 'build_manifest.id'), JSON.stringify({ Data: { Branch: 'sc-alpha-test' } }));
  return { root, archive: path.join(root, 'LIVE', 'Data.p4k'), output: path.join(root, 'out', 'game-data.json') };
}
const run = (...args) => spawnSync(process.execPath, [SCRIPT, ...args], { encoding: 'utf8' });

test('builds the list from a game archive without changing the archive', needsZstd, async (t) => {
  const { root, archive, output } = await makeInstall(t, gameFiles(['land']));
  const before = await fs.readFile(archive);
  const result = run(root, '--output', output);
  assert.equal(result.status, 0, result.stderr);
  const data = JSON.parse(await fs.readFile(output, 'utf8'));
  assert.equal(data.gameVersion, 'sc-alpha-test');
  assert.equal(data.actions[0].id, 'ship/land');
  assert.equal(data.actions[0].label, 'Landing Gear');
  assert.equal(data.actions[0].defaults.keyboard, 'n');
  assert.equal(data.keys.keyboard.n.label, 'N');
  assert.deepEqual(await fs.readFile(archive), before);
});

test('an update reports new and removed actions', needsZstd, async (t) => {
  const { root, archive, output } = await makeInstall(t, gameFiles(['land', 'old']));
  assert.equal(run(root, '--output', output).status, 0);
  await fs.writeFile(archive, p4k(gameFiles(['land', 'fresh'])));
  const result = run(path.join(root, 'LIVE'), '--output', output);
  assert.match(result.stdout, /new actions: 1\s+ship\/fresh/);
  assert.match(result.stdout, /removed actions: 1\s+ship\/old/);
});

test('an unreadable archive keeps the existing list', needsZstd, async (t) => {
  const files = gameFiles(['land']);
  files[1][2] = true;
  const { root, output } = await makeInstall(t, files);
  await fs.mkdir(path.dirname(output));
  await fs.writeFile(output, 'keep me');
  const result = run(root, '--output', output);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /Nothing was changed\. .*defaultProfile\.xml is encrypted or uses an unknown format/);
  assert.equal(await fs.readFile(output, 'utf8'), 'keep me');
});

test('a folder without the game gives a clear message', async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'sc-update-test-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const result = run(root, '--output', path.join(root, 'x.json'));
  assert.equal(result.status, 1);
  assert.match(result.stderr, /No LIVE installation with a Data\.p4k file was found/);
});
