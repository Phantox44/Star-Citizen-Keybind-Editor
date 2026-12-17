const { app, BrowserWindow, dialog, ipcMain, shell } = require('electron');
const fs = require('node:fs/promises');
const path = require('node:path');
const { assertValidConfigText, writeConfigFile, writeNewConfigFile } = require('./lib/file-safety');
const { describeError, describeGameDataError } = require('./lib/error-messages');
const { resolveGameDirectory, normalizeInstallRoot, findActionmapsFile, getDefaultActionmapsPath, detectGameInstall, getProfilesRoot } = require('./lib/game-install');

let mainWindow;
let profileStoreWriteQueue = Promise.resolve();

/** Resolve the per-user location used to keep profiles between launches. */
function getProfileStorePath() {
  return path.join(app.getPath('userData'), 'profiles-store.json');
}

/** Load locally saved profiles, returning an empty store on first launch. */
async function readProfileStore() {
  try {
    const raw = await fs.readFile(getProfileStorePath(), 'utf8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed.profiles) ? parsed : { profiles: [], activeProfileId: null };
  } catch (error) {
    if (error.code === 'ENOENT') return { profiles: [], activeProfileId: null };
    if (error instanceof SyntaxError) {
      throw new Error(`Your saved editor profiles are damaged and cannot be read:\n${getProfileStorePath()}\n\nThe file has not been changed. Move it somewhere safe and restart the editor to start with a new profile list.`);
    }
    throw error;
  }
}

/** Persist the profile store with a temporary file to reduce corruption risk. */
async function writeProfileStore(store) {
  // Serialize writes so rapid edits cannot race over the same temporary file.
  const write = async () => {
    const destination = getProfileStorePath();
    await fs.mkdir(path.dirname(destination), { recursive: true });
    const temporary = `${destination}.tmp-${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    try {
      await fs.writeFile(temporary, JSON.stringify(store, null, 2), 'utf8');
      await fs.rename(temporary, destination);
    } catch (error) {
      await fs.rm(temporary, { force: true }).catch(() => {});
      throw error;
    }
    return true;
  };
  profileStoreWriteQueue = profileStoreWriteQueue.then(write, write);
  return profileStoreWriteQueue;
}

/** Ask the user to select a game folder, then resolve its active channel. */
async function chooseGameInstall(channel = 'LIVE') {
  const result = await dialog.showOpenDialog(mainWindow, {
    title: 'Select Star Citizen installation folder',
    properties: ['openDirectory'],
  });
  if (result.canceled || !result.filePaths[0]) return { canceled: true };
  const selectedPath = result.filePaths[0];
  const selectedFolderName = path.basename(selectedPath).toUpperCase();
  const selectedChannel = ['LIVE', 'PTU'].includes(selectedFolderName) ? selectedFolderName : channel;
  const installRoot = normalizeInstallRoot(selectedPath);
  const gameDirectory = await resolveGameDirectory(selectedPath, selectedChannel);
  if (!gameDirectory) throw new Error(`No ${selectedChannel} installation was found in:\n${selectedPath}\n\nSelect the StarCitizen folder that contains ${selectedChannel}, or the ${selectedChannel} folder itself. It must contain Data.p4k or a Data folder.`);
  const actionmapsPath = await findActionmapsFile(gameDirectory);
  return { installRoot, gameDirectory, channel: selectedChannel, actionmapsPath, xmlText: actionmapsPath ? await fs.readFile(actionmapsPath, 'utf8') : null };
}

/** Ask for a profile export destination and write a versioned portable profile. */
async function exportProfile(profile) {
  if (!profile || typeof profile.name !== 'string' || typeof profile.xmlText !== 'string') {
    throw new Error('The selected profile is incomplete and cannot be exported.');
  }
  const result = await dialog.showSaveDialog(mainWindow, {
    title: 'Export profile', defaultPath: `${profile.name.replace(/[\\/:*?"<>|]/g, '_')}.scprofile.json`,
    filters: [{ name: 'Star Citizen editor profile', extensions: ['json'] }],
  });
  if (result.canceled || !result.filePath) return { canceled: true };
  const payload = { format: 'star-citizen-keybind-editor-profile', schemaVersion: 1, name: profile.name, xmlText: profile.xmlText };
  await fs.writeFile(result.filePath, `${JSON.stringify(payload, null, 2)}\n`, { encoding: 'utf8', flag: 'wx' }).catch(async (error) => {
    if (error.code !== 'EEXIST') throw error;
    await fs.writeFile(result.filePath, `${JSON.stringify(payload, null, 2)}\n`, 'utf8');
  });
  return { filePath: result.filePath };
}

/** Read a portable editor profile or a plain actionmaps XML for importing. */
async function importProfile() {
  const result = await dialog.showOpenDialog(mainWindow, {
    title: 'Import profile', properties: ['openFile'],
    filters: [{ name: 'Profiles and Star Citizen XML', extensions: ['json', 'xml'] }, { name: 'All files', extensions: ['*'] }],
  });
  if (result.canceled || !result.filePaths[0]) return { canceled: true };
  return { filePath: result.filePaths[0], content: await fs.readFile(result.filePaths[0], 'utf8') };
}

/** Ask for an existing actionmaps.xml file and read it without changing it. */
async function openConfigWithDialog() {
  const result = await dialog.showOpenDialog(mainWindow, {
    title: 'Open Star Citizen keybindings',
    properties: ['openFile'],
    filters: [
      { name: 'Star Citizen actionmaps', extensions: ['xml'] },
      { name: 'All files', extensions: ['*'] },
    ],
  });
  if (result.canceled || !result.filePaths[0]) return { canceled: true };
  return { filePath: result.filePaths[0], xmlText: await fs.readFile(result.filePaths[0], 'utf8') };
}

/** Ask the user for a destination and apply the correct backup policy. */
async function saveConfigWithDialog(xmlText, suggestedPath) {
  assertValidConfigText(xmlText);
  const result = await dialog.showSaveDialog(mainWindow, {
    title: 'Save Star Citizen keybindings',
    defaultPath: suggestedPath || 'actionmaps.xml',
    filters: [
      { name: 'Star Citizen actionmaps', extensions: ['xml'] },
      { name: 'All files', extensions: ['*'] },
    ],
  });
  if (result.canceled || !result.filePath) return { canceled: true };

  // A new destination has no previous file to back up. If it already exists,
  // it receives the same backup treatment as an ordinary Save operation.
  try {
    await fs.access(result.filePath);
    return await writeConfigFile(result.filePath, xmlText);
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    return await writeNewConfigFile(result.filePath, xmlText);
  }
}

/** Create the sandboxed desktop window and restrict renderer navigation. */
function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1540,
    height: 980,
    minWidth: 1050,
    minHeight: 720,
    backgroundColor: '#11151b',
    title: 'Star Citizen Keybind Editor',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  mainWindow.loadFile(path.join(__dirname, 'index.html'));
  mainWindow.webContents.on('will-navigate', (event, url) => {
    // The renderer is a local application surface; navigation to other pages
    // is never required and could otherwise replace the trusted UI.
    if (!url.startsWith('file://')) event.preventDefault();
  });
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://') || url.startsWith('http://')) shell.openExternal(url);
    return { action: 'deny' };
  });
}

/** Register an IPC handler whose file errors reach the user in plain words. */
function handle(channel, listener) {
  ipcMain.handle(channel, async (...args) => {
    try {
      return await listener(...args);
    } catch (error) {
      console.error(`${channel} failed:`, error);
      throw new Error(describeError(error));
    }
  });
}

handle('game-data:load', async () => {
  const gameDataPath = app.isPackaged
    ? path.join(process.resourcesPath, 'data', 'game-data.json')
    : path.join(app.getAppPath(), 'data', 'game-data.json');
  try {
    return JSON.parse(await fs.readFile(gameDataPath, 'utf8'));
  } catch (error) {
    throw new Error(describeGameDataError(error, gameDataPath));
  }
});

handle('config:open', async () => openConfigWithDialog());
handle('config:save', async (_event, { filePath, xmlText }) => {
  if (!filePath) return saveConfigWithDialog(xmlText);
  return writeConfigFile(filePath, xmlText);
});

handle('config:save-as', async (_event, { xmlText, suggestedPath }) => {
  return saveConfigWithDialog(xmlText, suggestedPath);
});

handle('profiles:load', async () => readProfileStore());
handle('profiles:save', async (_event, store) => writeProfileStore(store));
handle('profiles:export', async (_event, profile) => exportProfile(profile));
handle('profiles:import', async () => importProfile());
handle('game:detect', async (_event, channel = 'LIVE') => {
  const result = await detectGameInstall(channel);
  return { ...result, xmlText: result.actionmapsPath ? await fs.readFile(result.actionmapsPath, 'utf8') : null };
});
handle('game:resolve', async (_event, { installRoot, channel }) => {
  const gameDirectory = await resolveGameDirectory(installRoot, channel);
  const actionmapsPath = gameDirectory ? await findActionmapsFile(gameDirectory) : null;
  return { installRoot: normalizeInstallRoot(installRoot), gameDirectory, channel, actionmapsPath, xmlText: actionmapsPath ? await fs.readFile(actionmapsPath, 'utf8') : null };
});
handle('game:choose', async (_event, channel = 'LIVE') => chooseGameInstall(channel));
handle('game:save-channel', async (_event, { gameDirectory, channel, targetPath, xmlText }) => {
  assertValidConfigText(xmlText);
  if (!gameDirectory || !(await resolveGameDirectory(gameDirectory, channel))) {
    throw new Error(`The ${channel} folder could not be found. It may have been moved or uninstalled. Use Game folder to select it again.`);
  }
  const profilesRoot = path.resolve(getProfilesRoot(gameDirectory));
  let destination = getDefaultActionmapsPath(gameDirectory);
  if (typeof targetPath === 'string' && path.basename(targetPath).toLowerCase() === 'actionmaps.xml') {
    const relativeTarget = path.relative(profilesRoot, path.resolve(targetPath));
    // Only reuse a profile file that belongs to the selected channel. A LIVE
    // path must never be accepted as the target while PTU is selected.
    if (relativeTarget && !relativeTarget.startsWith(`..${path.sep}`) && relativeTarget !== '..' && !path.isAbsolute(relativeTarget)) {
      destination = path.resolve(targetPath);
    }
  }
  await fs.mkdir(path.dirname(destination), { recursive: true });
  try {
    await fs.access(destination);
    return await writeConfigFile(destination, xmlText);
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    return await writeNewConfigFile(destination, xmlText);
  }
});

app.whenReady().then(() => {
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
