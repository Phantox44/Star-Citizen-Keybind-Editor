const fs = require('node:fs/promises');

/** Refuse empty or obviously incomplete XML before touching a user file. */
function assertValidConfigText(xmlText) {
  if (typeof xmlText !== 'string' || !xmlText.trim()) {
    throw new Error('Nothing was saved because the keybinding profile is empty.');
  }
  if (!/<ActionMaps(?:\s|>)/.test(xmlText) || !/<\/ActionMaps\s*>/.test(xmlText)) {
    throw new Error('Nothing was saved because the keybinding profile is incomplete (its ActionMaps section is missing or cut off).');
  }
}

/** Build a Windows-safe timestamped backup path beside the original file. */
function makeBackupPath(filePath) {
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  return `${filePath}.backup-${stamp}`;
}

/**
 * Atomically create a new XML file. This is used only when the chosen
 * Save-As destination does not already exist, so no backup is necessary.
 */
async function writeNewConfigFile(filePath, xmlText) {
  assertValidConfigText(xmlText);
  const temporary = `${filePath}.tmp-${process.pid}`;
  try {
    await fs.writeFile(temporary, xmlText, 'utf8');
    await fs.rename(temporary, filePath);
  } catch (error) {
    await fs.rm(temporary, { force: true }).catch(() => {});
    throw error;
  }
  return { filePath, backupPath: null };
}

/**
 * Preserve a timestamped backup, then replace the existing config atomically.
 * COPYFILE_EXCL prevents an accidental overwrite of an earlier backup.
 */
async function writeConfigFile(filePath, xmlText) {
  assertValidConfigText(xmlText);
  await fs.access(filePath);
  // Resolve symbolic links so replacing a selected symlink does not sever it
  // and leave the actual Star Citizen configuration untouched.
  const destinationPath = await fs.realpath(filePath);
  const backupPath = makeBackupPath(destinationPath);
  await fs.copyFile(destinationPath, backupPath, fs.constants.COPYFILE_EXCL);

  const temporary = `${destinationPath}.tmp-${process.pid}`;
  try {
    await fs.writeFile(temporary, xmlText, 'utf8');
    await fs.rename(temporary, destinationPath);
  } catch (error) {
    await fs.rm(temporary, { force: true }).catch(() => {});
    throw error;
  }

  return { filePath, backupPath };
}

module.exports = { assertValidConfigText, makeBackupPath, writeConfigFile, writeNewConfigFile };
