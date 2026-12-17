'use strict';

const fs = require('node:fs/promises');
const fsSync = require('node:fs');
const path = require('node:path');
const os = require('node:os');

const CHANNELS = ['LIVE', 'PTU'];

/**
 * Join path segments, using the real on-disk spelling of every segment that
 * already exists. Star Citizen creates "USER" on Windows but "user" under
 * Wine/Linux, and Linux file systems are case-sensitive.
 */
function resolveExistingCase(base, segments) {
  let current = base;
  for (const segment of segments) {
    let actual = segment;
    try {
      const hit = fsSync.readdirSync(current).find((entry) => entry.toLowerCase() === segment.toLowerCase());
      if (hit) actual = hit;
    } catch { /* folder missing: keep the requested spelling */ }
    current = path.join(current, actual);
  }
  return current;
}

/** The Profiles folder of a channel, whatever the capitalisation of "user". */
function getProfilesRoot(gameDirectory) {
  return resolveExistingCase(gameDirectory, ['USER', 'client', '0', 'Profiles']);
}

/** Normalize a selected channel folder to its shared installation root. */
function normalizeInstallRoot(selectedPath) {
  if (typeof selectedPath !== 'string' || !selectedPath.trim()) return null;
  const normalized = path.resolve(selectedPath);
  return CHANNELS.includes(path.basename(normalized).toUpperCase())
    ? path.dirname(normalized)
    : normalized;
}

/**
 * Resolve exactly the requested channel. A folder that directly contains Data
 * is accepted as-is, allowing users to select LIVE or PTU directly.
 */
async function resolveGameDirectory(selectedPath, channel = 'LIVE') {
  if (typeof selectedPath !== 'string' || !selectedPath.trim()) return null;
  const normalizedChannel = String(channel).toUpperCase();
  if (!CHANNELS.includes(normalizedChannel)) throw new Error('Unsupported Star Citizen channel. Choose LIVE or PTU.');

  const selected = path.resolve(selectedPath);
  const candidates = path.basename(selected).toUpperCase() === normalizedChannel
    ? [selected]
    : [selected, path.join(selected, normalizedChannel)];

  for (const candidate of candidates) {
    try {
      const entries = await fs.readdir(candidate, { withFileTypes: true });
      if (entries.some((entry) => (entry.isDirectory() && entry.name.toLowerCase() === 'data')
        || (entry.isFile() && entry.name.toLowerCase() === 'data.p4k'))) return candidate;
    } catch { /* The selected channel may not be installed. */ }
  }
  return null;
}

/** Return only the official default RSI Launcher location for this OS. */
async function getGameDirectoryCandidates() {
  if (process.platform === 'win32') {
    const programFiles = process.env.PROGRAMFILES || 'C:\\Program Files';
    return [path.join(programFiles, 'Roberts Space Industries', 'StarCitizen')];
  }
  if (process.platform === 'darwin') {
    return [path.join(os.homedir(), 'Library', 'Application Support', 'Roberts Space Industries', 'StarCitizen')];
  }
  return [path.join(os.homedir(), '.local', 'share', 'Roberts Space Industries', 'StarCitizen')];
}

/** Locate the default actionmaps file, then a named profile in this channel. */
async function findActionmapsFile(gameDirectory) {
  const userRoot = getProfilesRoot(gameDirectory);
  const defaultPath = resolveExistingCase(userRoot, ['default', 'actionmaps.xml']);
  try {
    await fs.access(defaultPath);
    return defaultPath;
  } catch { /* Try named user profiles below. */ }

  try {
    const folders = await fs.readdir(userRoot, { withFileTypes: true });
    for (const folder of folders) {
      if (!folder.isDirectory() || folder.name.toLowerCase() === 'default') continue;
      const candidate = path.join(userRoot, folder.name, 'actionmaps.xml');
      try { await fs.access(candidate); return candidate; } catch { /* Continue to the next profile. */ }
    }
  } catch { /* USER may not exist until the game has been launched. */ }
  return null;
}

/** The deterministic destination used by Save to Channel. */
function getDefaultActionmapsPath(gameDirectory) {
  return resolveExistingCase(getProfilesRoot(gameDirectory), ['default', 'actionmaps.xml']);
}

/** Detect the selected channel at the one standard OS-specific install path. */
async function detectGameInstall(channel = 'LIVE', candidates = null) {
  const searchRoots = candidates || await getGameDirectoryCandidates();
  for (const root of searchRoots) {
    let rootExists = false;
    try { await fs.access(root); rootExists = true; } catch { continue; }
    const gameDirectory = await resolveGameDirectory(root, channel);
    if (!gameDirectory) return { installRoot: rootExists ? root : null, gameDirectory: null, channel: String(channel).toUpperCase(), actionmapsPath: null };
    return { installRoot: root, gameDirectory, channel: String(channel).toUpperCase(), actionmapsPath: await findActionmapsFile(gameDirectory) };
  }
  return { installRoot: null, gameDirectory: null, channel: String(channel).toUpperCase(), actionmapsPath: null };
}

module.exports = { CHANNELS, getProfilesRoot, normalizeInstallRoot, resolveGameDirectory, getGameDirectoryCandidates, findActionmapsFile, getDefaultActionmapsPath, detectGameInstall };
