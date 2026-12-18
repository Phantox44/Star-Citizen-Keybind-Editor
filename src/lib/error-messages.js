'use strict';

/** Explain a file-system failure in plain words; other messages pass through. */
function describeError(error) {
  // Saves go through a temporary file. Name the file the user knows instead.
  const filePath = String(error.dest || error.path || 'The file').replace(/\.tmp-[^\\/]*$/, '');
  switch (error.code) {
    case 'ENOENT':
      return `${filePath} could not be found. It may have been moved, renamed, or deleted.`;
    case 'EACCES':
    case 'EPERM':
    case 'EBUSY':
      return `${filePath} could not be accessed. It may be read-only or open in another program. Close Star Citizen if it is running, check the file's permissions, and try again.`;
    case 'EROFS':
      return `${filePath} is on a read-only drive. Choose a different location.`;
    case 'ENOSPC':
      return `There is not enough free disk space to write ${filePath}.`;
    case 'EISDIR':
      return `${filePath} is a folder. Select a file instead.`;
    default:
      return error.message;
  }
}

/** Explain why the generated action list could not be loaded. */
function describeGameDataError(error, filePath) {
  const rebuild = 'Build it from your own Star Citizen install with tools/update-game-data.bat (Windows) or tools/update-game-data.sh (Linux), then restart the editor. The "Game data" section of the README has the steps.';
  if (error.code === 'ENOENT') {
    return `The Star Citizen action list has not been created yet.\n\nThe editor expects it at:\n${filePath}\n\nChoosing a game folder does not create this file. ${rebuild}`;
  }
  if (error instanceof SyntaxError) {
    return `The Star Citizen action list is damaged and cannot be read:\n${filePath}\n\n${rebuild}`;
  }
  return describeError(error);
}

module.exports = { describeError, describeGameDataError };
