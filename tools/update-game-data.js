#!/usr/bin/env node
// Builds or updates data/game-data.json from your own Star Citizen install.
// Run it through update-game-data.bat (Windows) or update-game-data.sh (Linux).
'use strict';

const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { readFilesFromP4k } = require('./lib/p4k');
const { getGameDirectoryCandidates, resolveGameDirectory } = require('../src/lib/game-install');

const FILES = [
  'Data/Libs/Config/defaultProfile.xml',
  'Data/Libs/Config/keybinding_localization.xml',
  'Data/Localization/english/global.ini',
];
const USAGE = `Usage: update-game-data [game folder] [--channel LIVE|PTU] [--output file]

The game folder can be the StarCitizen folder, its LIVE or PTU folder, or a
folder that already holds the extracted Data files. Without one, the standard
RSI Launcher location is used.`;

function parseArguments(args) {
  const options = { source: null, channel: null, output: path.join(__dirname, '..', 'data', 'game-data.json') };
  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i];
    if (arg === '--help' || arg === '-h') return { help: true };
    if (arg === '--channel' || arg === '--output') {
      const value = args[i += 1];
      if (!value) throw new Error(`${arg} needs a value.\n\n${USAGE}`);
      options[arg.slice(2)] = value;
    } else if (arg.startsWith('-') || options.source) throw new Error(`Unexpected argument: ${arg}\n\n${USAGE}`);
    else options.source = arg;
  }
  return options;
}

const exists = (file) => fs.access(file).then(() => true, () => false);

/** Reading is harmless, but stay clear of a running game and its anti-cheat. */
function assertGameClosed() {
  let running = '';
  try {
    running = process.platform === 'win32'
      ? execFileSync('tasklist', ['/FI', 'IMAGENAME eq StarCitizen.exe', '/NH'], { encoding: 'utf8' })
      : execFileSync('ps', ['-eo', 'args'], { encoding: 'utf8' });
  } catch { return; }
  if (/StarCitizen\.exe/i.test(running)) throw new Error('Star Citizen is running. Close the game and try again.');
}

/** Return the three source files and the game version, when it is known. */
async function loadSource({ source, channel }) {
  if (source) {
    const extracted = FILES.map((name) => path.join(source, name));
    if ((await Promise.all(extracted.map(exists))).every(Boolean)) {
      const contents = await Promise.all(extracted.map((file) => fs.readFile(file)));
      return { from: path.resolve(source), gameVersion: null, files: new Map(FILES.map((name, i) => [name, contents[i]])) };
    }
  }
  const selectedName = source ? path.basename(path.resolve(source)).toUpperCase() : '';
  const selectedChannel = channel || (['LIVE', 'PTU'].includes(selectedName) ? selectedName : 'LIVE');
  let directory = null;
  for (const root of source ? [source] : await getGameDirectoryCandidates()) {
    directory ||= await resolveGameDirectory(root, selectedChannel);
  }
  const archive = directory && path.join(directory, 'Data.p4k');
  if (!archive || !(await exists(archive))) {
    throw new Error(`No ${selectedChannel} installation with a Data.p4k file was found${source ? ` in ${source}` : ' in the standard location'}.\n\n${USAGE}`);
  }
  assertGameClosed();
  console.log(`Reading 3 files from ${archive} (read-only)...`);
  let gameVersion = null;
  try {
    const manifest = JSON.parse(await fs.readFile(path.join(directory, 'build_manifest.id'), 'utf8'));
    gameVersion = manifest.Data?.Branch || null;
  } catch { /* The version is only informational. */ }
  return { from: archive, gameVersion, files: await readFilesFromP4k(archive, FILES) };
}

function printChanges(previous, next) {
  if (!previous) return;
  const before = new Set(previous.actions.map((action) => action.id));
  const after = new Set(next.actions.map((action) => action.id));
  const show = (label, ids) => {
    console.log(`  ${label}: ${ids.length}`);
    for (const id of ids.slice(0, 15)) console.log(`    ${id}`);
    if (ids.length > 15) console.log(`    ...and ${ids.length - 15} more`);
  };
  console.log('Compared with the previous file:');
  show('new actions', [...after].filter((id) => !before.has(id)));
  show('removed actions', [...before].filter((id) => !after.has(id)));
}

async function main() {
  const options = parseArguments(process.argv.slice(2));
  if (options.help) return console.log(USAGE);
  const source = await loadSource(options);
  const output = path.resolve(options.output);
  const work = await fs.mkdtemp(path.join(os.tmpdir(), 'sc-game-data-'));
  const pending = `${output}.tmp-${process.pid}`;
  try {
    for (const [name, contents] of source.files) {
      const file = path.join(work, name);
      await fs.mkdir(path.dirname(file), { recursive: true });
      await fs.writeFile(file, contents);
    }
    const built = path.join(work, 'game-data.json');
    try {
      execFileSync(process.execPath, [path.join(__dirname, 'build-game-data.js'), work, built], { encoding: 'utf8', stdio: 'pipe' });
    } catch (error) {
      throw new Error(`The game files could not be converted: ${/^Error: (.*)$/m.exec(error.stderr)?.[1] || error.stderr || error.message}`);
    }
    const data = JSON.parse(await fs.readFile(built, 'utf8'));
    if (!data.actions.length || !data.maps.length || !Object.keys(data.keys).length) {
      throw new Error('The game files contained no usable actions. Their format may have changed.');
    }
    const previous = await fs.readFile(output, 'utf8').then(JSON.parse).catch(() => null);
    await fs.mkdir(path.dirname(output), { recursive: true });
    await fs.writeFile(pending, `${JSON.stringify({ gameVersion: source.gameVersion, ...data }, null, 1)}\n`);
    await fs.rename(pending, output);
    console.log(`${previous ? 'Updated' : 'Created'} ${output}`);
    console.log(`  ${data.actions.length} actions in ${data.maps.length} groups, game version: ${source.gameVersion || 'unknown'}`);
    printChanges(previous?.actions ? previous : null, data);
    console.log('Restart the editor to use the new list.');
  } finally {
    await fs.rm(work, { recursive: true, force: true });
    await fs.rm(pending, { force: true });
  }
}

main().catch((error) => {
  console.error(`\nNothing was changed. ${error.message}`);
  process.exitCode = 1;
});
