import {
  createEmptyProfile,
  formatInputLabel,
  getActionBindings,
  getActionContext,
  makeInputValue,
  materializeDefaultBindings,
  normalizeInput,
  parseActionMaps,
  serializeActionMaps,
  setActionBinding,
  setProfileName,
} from './lib/actionmaps.mjs';

const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => Array.from(document.querySelectorAll(selector));

const state = {
  gameData: null,
  // Set only after the game data and saved profiles have both loaded.
  ready: false,
  startupError: '',
  profiles: [],
  activeProfileId: null,
  installRoot: null,
  gameDirectory: null,
  gameChannel: 'LIVE',
  parsed: null,
  device: 'keyboard',
  category: 'all',
  bindingFilter: 'all',
  duplicatesOnly: false,
  search: '',
  keyboardLayout: 'qwertz',
  theme: 'blue',
  selectedActionId: null,
  selectedKey: null,
  pendingEdit: null,
  pendingControl: '',
  captureArmed: false,
  isDirty: false,
  status: 'Loading…',
  bindingCache: new Map(),
  keyAssignmentCache: new Map(),
  groupOpen: new Map(),
};

const starterXml = `<?xml version="1.0" encoding="UTF-8"?>\n<ActionMaps>\n  <ActionProfiles version="1" optionsVersion="2" rebindVersion="2" profileName="default">\n    <options type="keyboard" instance="1" />\n    <options type="gamepad" instance="1" />\n    <options type="joystick" instance="1" />\n  </ActionProfiles>\n</ActionMaps>`;

const keyboardLayouts = {
  qwerty: [
    ['escape', 'f1', 'f2', 'f3', 'f4', 'f5', 'f6', 'f7', 'f8', 'f9', 'f10', 'f11', 'f12', 'print', 'scrolllock', 'pause'],
    ['grave', '1', '2', '3', '4', '5', '6', '7', '8', '9', '0', 'minus', 'equals', 'backspace'],
    ['tab', 'q', 'w', 'e', 'r', 't', 'y', 'u', 'i', 'o', 'p', 'lbracket', 'rbracket', 'backslash'],
    ['capslock', 'a', 's', 'd', 'f', 'g', 'h', 'j', 'k', 'l', 'semicolon', 'apostrophe', 'enter'],
    ['lshift', 'z', 'x', 'c', 'v', 'b', 'n', 'm', 'comma', 'period', 'slash', 'rshift'],
    ['lctrl', 'lwin', 'lalt', 'space', 'ralt', 'rwin', 'menu', 'rctrl'],
  ],
  qwertz: [
    ['escape', 'f1', 'f2', 'f3', 'f4', 'f5', 'f6', 'f7', 'f8', 'f9', 'f10', 'f11', 'f12', 'print', 'scrolllock', 'pause'],
    ['grave', '1', '2', '3', '4', '5', '6', '7', '8', '9', '0', 'minus', 'underline', 'backspace'],
    ['tab', 'q', 'w', 'e', 'r', 't', 'z', 'u', 'i', 'o', 'p', 'lbracket', 'rbracket', 'backslash'],
    ['capslock', 'a', 's', 'd', 'f', 'g', 'h', 'j', 'k', 'l', 'semicolon', 'apostrophe', 'enter'],
    ['lshift', 'oem_102', 'y', 'x', 'c', 'v', 'b', 'n', 'm', 'comma', 'period', 'slash', 'rshift'],
    ['lctrl', 'lwin', 'lalt', 'space', 'ralt', 'rwin', 'menu', 'rctrl'],
  ],
};




/** Return the legend printed on a key for the currently selected layout. */
function getKeyDisplay(token) {
  const common = {
    lshift: 'Shift', rshift: 'Shift', lctrl: 'Ctrl', rctrl: 'Ctrl',
    lalt: 'Alt', ralt: state.keyboardLayout === 'qwertz' ? 'Alt Gr' : 'Alt',
    lwin: 'Win', rwin: 'Win', capslock: 'Caps', backspace: 'Backspace',
    enter: 'Enter', space: 'Space', escape: 'Esc', tab: 'Tab', print: 'PrtSc',
    scrolllock: 'ScrLk', pause: 'Pause', menu: 'Menu', oem_102: '< > |',
    mouse1: 'Mouse 1', mouse2: 'Mouse 2', mouse3: 'Mouse 3', mouse4: 'Mouse 4', mouse5: 'Mouse 5',
    mwheel_up: 'Wheel Up', mwheel_down: 'Wheel Down',
    numlock: 'Num Lock', np_divide: 'Num /', np_multiply: 'Num *', np_subtract: 'Num -',
    np_add: 'Num +', np_period: 'Num .', np_enter: 'Num Enter', insert: 'Ins', home: 'Home',
    delete: 'Del', end: 'End', pgup: 'PgUp', pgdn: 'PgDn', up: '↑', down: '↓', left: '←', right: '→',
  };
  const qwertz = {
    grave: '^', minus: 'ß', underline: '´', equals: '=', lbracket: 'Ü',
    rbracket: '+', backslash: '#', semicolon: 'Ö', apostrophe: 'Ä',
    comma: ',', period: '.', slash: '-',
  };
  const qwerty = {
    grave: '`', minus: '-', underline: '_', equals: '=', lbracket: '[',
    rbracket: ']', backslash: '\\', semicolon: ';', apostrophe: "'",
    comma: ',', period: '.', slash: '/',
  };
  if (/^np_[0-9]$/.test(token)) return `Num ${token.slice(-1)}`;
  return common[token] || (state.keyboardLayout === 'qwertz' ? qwertz[token] : qwerty[token]) || token.toUpperCase();
}

/** Create a unique identifier for a locally managed profile. */
function makeId() {
  return `profile-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

/** Resolve the currently selected profile record from application state. */
function getActiveProfile() {
  return state.profiles.find((profile) => profile.id === state.activeProfileId) || null;
}


/** Update the persistent status text in the footer. */
function updateStatus(message) {
  state.status = message;
  $('#status-message').textContent = message;
}

/** Show whether this profile is local-only, saved to disk, or has pending edits. */
function renderDirtyIndicator() {
  const profile = getActiveProfile();
  const indicator = $('#dirty-indicator');
  if (!profile?.filePath) {
    indicator.textContent = 'Local profile';
    indicator.classList.remove('unsaved');
  } else if (state.isDirty) {
    indicator.textContent = 'Unsaved changes';
    indicator.classList.add('unsaved');
  } else {
    indicator.textContent = 'Saved';
    indicator.classList.remove('unsaved');
  }
}

/** Serialize the current in-memory document and persist the edited profile locally. */
function markDirty() {
  state.isDirty = true;
  const profile = getActiveProfile();
  if (profile && state.parsed) {
    profile.xmlText = serializeActionMaps(state.parsed.document);
    profile.name = state.parsed.profile.getAttribute('profileName') || profile.name;
    profile.needsSave = true;
  }
  renderDirtyIndicator();
  persistProfiles().catch((error) => updateStatus(`Could not save your changes in the editor: ${errorText(error)}`));
}

/** Mark the active profile as written to its Star Citizen configuration file. */
function markSaved() {
  state.isDirty = false;
  const profile = getActiveProfile();
  if (profile) profile.needsSave = false;
  renderDirtyIndicator();
}

/**
 * Stop actions that need a completed startup. Without this, a failed startup
 * would replace the user's saved profiles with the empty in-memory list.
 */
function assertReady() {
  if (!state.ready) throw new Error(state.startupError || 'The editor is still loading. Try again in a moment.');
}

/** Store profile XML and metadata in Electron's application-data directory. */
async function persistProfiles() {
  assertReady();
  const store = {
    profiles: state.profiles.map(({ id, name, xmlText, filePath, needsSave }) => ({ id, name, xmlText, filePath: filePath || null, needsSave: Boolean(needsSave) })),
    activeProfileId: state.activeProfileId,
    installRoot: state.installRoot,
    gameDirectory: state.gameDirectory,
    gameChannel: state.gameChannel,
  };
  await window.keybindApp.saveProfiles(store);
}

/** Switch to a profile and rebuild the XML document used by the editor. */
function activateProfile(profileId) {
  const profile = state.profiles.find((entry) => entry.id === profileId);
  if (!profile) return;
  assertReady();

  state.activeProfileId = profileId;
  state.parsed = parseActionMaps(profile.xmlText);
  state.selectedActionId = null;
  state.selectedKey = null;
  state.isDirty = Boolean(profile.needsSave);
  renderDirtyIndicator();
  renderProfileSelect();
  renderAll();
  persistProfiles().catch((error) => updateStatus(`Could not save your profile list: ${errorText(error)}`));
}

/** Rebuild the profile selector from the locally stored profile records. */
function renderProfileSelect() {
  const select = $('#profile-select');
  select.replaceChildren();
  $('#delete-profile-button').disabled = state.profiles.length <= 1;
  for (const profile of state.profiles) {
    const option = document.createElement('option');
    option.value = profile.id;
    option.textContent = profile.name;
    option.selected = profile.id === state.activeProfileId;
    select.append(option);
  }
}

/** Rename the active local profile without changing its external save location. */
async function renameActiveProfile() {
  const profile = getActiveProfile();
  if (!profile) return;
  const requested = window.prompt('New profile name:', profile.name);
  if (requested === null) return;
  const name = requested.trim();
  if (!name) return showError('Invalid profile name', new Error('The name cannot be empty.'));
  if (state.profiles.some((entry) => entry.id !== profile.id && entry.name.toLowerCase() === name.toLowerCase())) {
    return showError('Profile already exists', new Error('Choose a different profile name.'));
  }
  try {
    const parsed = parseActionMaps(profile.xmlText);
    setProfileName(parsed.profile, name);
    profile.name = name;
    profile.xmlText = serializeActionMaps(parsed.document);
    profile.needsSave = true;
    if (profile.id === state.activeProfileId) {
      state.parsed = parsed;
      state.isDirty = true;
      renderAll();
    }
    await persistProfiles();
    updateStatus(`Renamed profile to “${name}”`);
  } catch (error) { showError('Could not rename profile', error); }
}

/** Delete a profile from the app's local library; never delete its game XML file. */
async function deleteActiveProfile() {
  const profile = getActiveProfile();
  if (!profile) return;
  if (state.profiles.length <= 1) return showError('Cannot delete profile', new Error('At least one local profile must remain.'));
  const confirmed = window.confirm(`Delete the local profile “${profile.name}”?\n\nThis removes it from the editor only. It does not delete or modify any Star Citizen configuration file.`);
  if (!confirmed) return;
  state.profiles = state.profiles.filter((entry) => entry.id !== profile.id);
  state.activeProfileId = state.profiles[0].id;
  await persistProfiles();
  activateProfile(state.activeProfileId);
  updateStatus(`Deleted local profile “${profile.name}”`);
}

/** Export the active profile in a portable, versioned JSON container. */
async function exportActiveProfile() {
  const profile = getActiveProfile();
  if (!profile) return;
  try {
    const result = await window.keybindApp.exportProfile({ name: profile.name, xmlText: serializeActionMaps(state.parsed.document) });
    if (!result.canceled) updateStatus(`Exported profile to ${result.filePath}`);
  } catch (error) { showError('Could not export profile', error); }
}

/** Import either this editor's portable profile format or a plain actionmaps XML. */
async function importProfileFromFile() {
  try {
    assertReady();
    const result = await window.keybindApp.importProfile();
    if (result.canceled) return;
    let name;
    let xmlText = result.content;
    if (result.filePath.toLowerCase().endsWith('.json')) {
      let payload;
      try {
        payload = JSON.parse(result.content);
      } catch {
        throw new Error('This JSON file is damaged and cannot be read. Export the profile again and import the new file.');
      }
      if (payload?.format !== 'star-citizen-keybind-editor-profile' || payload.schemaVersion !== 1 || typeof payload.xmlText !== 'string') {
        throw new Error('This JSON file was not exported by this editor, or it comes from an unsupported version.');
      }
      name = typeof payload.name === 'string' ? payload.name.trim() : '';
      xmlText = payload.xmlText;
    }
    const parsed = parseActionMaps(xmlText);
    name ||= parsed.profile.getAttribute('profileName') || result.filePath.split(/[\\/]/).pop().replace(/\.xml$/i, '');
    if (!name) name = 'Imported profile';
    let uniqueName = name;
    let suffix = 2;
    while (state.profiles.some((entry) => entry.name.toLowerCase() === uniqueName.toLowerCase())) uniqueName = `${name} (${suffix++})`;
    setProfileName(parsed.profile, uniqueName);
    const profile = { id: makeId(), name: uniqueName, xmlText: serializeActionMaps(parsed.document), filePath: null, needsSave: true };
    state.profiles.push(profile);
    await persistProfiles();
    activateProfile(profile.id);
    updateStatus(`Imported profile “${uniqueName}”`);
  } catch (error) { showError('Could not import profile', error); }
}

/** Update the selected installation/channel without conflating LIVE and PTU. */
async function setGameSelection(installRoot, gameDirectory, channel, actionmapsPath = null, xmlText = null) {
  state.installRoot = installRoot || null;
  state.gameDirectory = gameDirectory || null;
  state.gameChannel = channel === 'PTU' ? 'PTU' : 'LIVE';
  $('#game-channel-select').value = state.gameChannel;
  const displayPath = state.gameDirectory || state.installRoot || 'Game folder not detected';
  $('#game-directory-path').textContent = displayPath;
  $('#game-directory-path').title = displayPath;
  await persistProfiles();
  if (actionmapsPath && typeof xmlText === 'string') await openConfigAtPath(actionmapsPath, xmlText);
}

/** Open a known actionmaps file and add it as a new local profile. */
async function openConfigAtPath(filePath, xmlText) {
  const parsed = parseActionMaps(xmlText);
  const name = parsed.profile.getAttribute('profileName') || filePath.split(/[\\/]/).pop().replace(/\.xml$/i, '');
  const existing = state.profiles.find((profile) => profile.filePath === filePath);
  if (existing) {
    // Never replace locally pending edits with an older copy from disk.
    if (existing.needsSave) {
      activateProfile(existing.id);
      return;
    }
    existing.xmlText = xmlText;
    existing.name = name;
    existing.needsSave = false;
    activateProfile(existing.id);
    return;
  }
  const profile = { id: makeId(), name, xmlText, filePath, needsSave: false };
  state.profiles.push(profile);
  activateProfile(profile.id);
}

/** Let users manually select a custom installation root or channel folder. */
async function chooseGameDirectory() {
  try {
    assertReady();
    const result = await window.keybindApp.chooseGameInstall(state.gameChannel);
    if (result.canceled) return;
    await setGameSelection(result.installRoot, result.gameDirectory, result.channel, result.actionmapsPath, result.xmlText);
    updateStatus(result.actionmapsPath
      ? `Loaded ${result.channel} keybindings from ${result.actionmapsPath}`
      : `Found ${result.channel}. No actionmaps.xml exists yet; use Save to channel to create the default profile.`);
  } catch (error) { showError('Could not locate Star Citizen', error); }
}

/** Detect only the operating system's standard RSI Launcher installation path. */
async function detectGameDirectory(savedInstallRoot = null, savedChannel = 'LIVE') {
  try {
    state.gameChannel = savedChannel === 'PTU' ? 'PTU' : 'LIVE';
    let result = savedInstallRoot
      ? await window.keybindApp.resolveGameInstall({ installRoot: savedInstallRoot, channel: state.gameChannel })
      : { installRoot: null, gameDirectory: null, channel: state.gameChannel, actionmapsPath: null };
    if (!result.gameDirectory && !savedInstallRoot) result = await window.keybindApp.detectGameInstall(state.gameChannel);
    state.installRoot = result.installRoot || savedInstallRoot || null;
    state.gameDirectory = result.gameDirectory || null;
    $('#game-channel-select').value = state.gameChannel;
    const displayPath = state.gameDirectory || state.installRoot || 'Game folder not detected';
    $('#game-directory-path').textContent = displayPath;
    $('#game-directory-path').title = displayPath;
    if (result.actionmapsPath && typeof result.xmlText === 'string') await openConfigAtPath(result.actionmapsPath, result.xmlText);
    else if (!state.installRoot) updateStatus('Star Citizen was not detected at the default RSI Launcher location. Use Game folder to select a custom installation.');
    else if (!state.gameDirectory) updateStatus(`${state.gameChannel} was not found in the selected installation. Choose the other channel or check the game folder.`);
    else updateStatus(`${state.gameChannel} installation detected. No actionmaps.xml was found yet.`);
    await persistProfiles();
  } catch (error) { updateStatus(`Could not check for a Star Citizen installation: ${errorText(error)}`); }
}

/** Change the channel target without automatically loading or overwriting data. */
async function changeGameChannel(channel) {
  if (!state.ready) {
    $('#game-channel-select').value = state.gameChannel;
    return showError('Could not change the channel', new Error(state.startupError || 'The editor is still loading. Try again in a moment.'));
  }
  state.gameChannel = channel === 'PTU' ? 'PTU' : 'LIVE';
  if (!state.installRoot) {
    state.gameDirectory = null;
    await persistProfiles();
    updateStatus(`Selected ${state.gameChannel}. Select the Star Citizen game folder to use this channel.`);
    return;
  }
  try {
    const result = await window.keybindApp.resolveGameInstall({ installRoot: state.installRoot, channel: state.gameChannel });
    state.gameDirectory = result.gameDirectory || null;
    const displayPath = state.gameDirectory || `${state.installRoot} (${state.gameChannel} not found)`;
    $('#game-directory-path').textContent = displayPath;
    $('#game-directory-path').title = displayPath;
    await persistProfiles();
    updateStatus(state.gameDirectory
      ? `${state.gameChannel} selected. Use Load channel to read its keybindings or Save to channel to write the current profile.`
      : `${state.gameChannel} was not found in this installation. The other channel remains untouched.`);
  } catch (error) { showError(`Could not select ${state.gameChannel}`, error); }
}

/** Load the actionmaps file belonging only to the currently selected channel. */
async function loadSelectedChannel() {
  if (!state.installRoot) return chooseGameDirectory();
  try {
    const result = await window.keybindApp.resolveGameInstall({ installRoot: state.installRoot, channel: state.gameChannel });
    state.gameDirectory = result.gameDirectory || null;
    if (!result.gameDirectory) throw new Error(`${state.gameChannel} was not found in ${state.installRoot}. Choose the other channel, or use Game folder to select a different installation.`);
    if (!result.actionmapsPath || typeof result.xmlText !== 'string') {
      updateStatus(`No keybinding file exists in ${state.gameChannel} yet. You can create one with Save to channel.`);
      return;
    }
    const pending = state.profiles.find((entry) => entry.filePath === result.actionmapsPath && entry.needsSave);
    if (pending && !window.confirm(`The local editor copy of this ${state.gameChannel} profile has unsaved changes. Replace those changes with the file currently on disk?\n\nChoose Cancel to keep your local edits.`)) return;
    if (pending) pending.needsSave = false;
    await openConfigAtPath(result.actionmapsPath, result.xmlText);
    await persistProfiles();
    updateStatus(`Loaded ${state.gameChannel} keybindings from ${result.actionmapsPath}`);
  } catch (error) { showError(`Could not load ${state.gameChannel} keybindings`, error); }
}

/** Save the active profile to the default actionmaps.xml of the selected channel. */
async function saveToSelectedChannel() {
  if (!state.gameDirectory) return showError('Cannot save to channel', new Error(`Select a valid ${state.gameChannel} installation first.`));
  if (!state.parsed) return;
  const button = $('#save-channel-button');
  button.disabled = true;
  try {
    const xmlText = serializeActionMaps(state.parsed.document);
    const result = await window.keybindApp.saveToGameChannel({ gameDirectory: state.gameDirectory, channel: state.gameChannel, targetPath: getActiveProfile()?.filePath || null, xmlText });
    const profile = getActiveProfile();
    profile.filePath = result.filePath;
    profile.xmlText = serializeActionMaps(state.parsed.document);
    markSaved();
    await persistProfiles();
    renderAll();
    updateStatus(result.backupPath
      ? `Saved to ${state.gameChannel}. Previous file backed up to ${result.backupPath}`
      : `Saved new ${state.gameChannel} keybindings to ${result.filePath}`);
  } catch (error) { showError(`Could not save to ${state.gameChannel}`, error); }
  finally { button.disabled = false; }
}

/** Apply the selected on-foot, ground-vehicle, or ship context filter. */
function isContextIncluded(action) {
  // These maps are developer/engine controls, not normal player keybinds.
  const hiddenInternalMaps = new Set(['debug', 'IFCS_controls', 'flycam', 'server_renderer', 'RemoteRigidEntityController']);
  if (hiddenInternalMaps.has(action.map)) return false;
  const context = getActionContext(action, state.gameData);
  if (state.category === 'all') return true;
  if (state.category === 'ship') return context === 'ship' || context === 'vehicle';
  if (state.category === 'ground') return context === 'ground' || context === 'vehicle';
  return context === 'on-foot';
}

/** Decide whether two action contexts can be active at the same time. */
function contextsOverlap(first, second) {
  const a = getActionContext(first, state.gameData);
  const b = getActionContext(second, state.gameData);
  if (a === 'other' || b === 'other') return false;
  if (a === b) return true;
  if (a === 'vehicle') return b === 'ship' || b === 'ground';
  if (b === 'vehicle') return a === 'ship' || a === 'ground';
  return false;
}

/** Read effective current/default bindings, memoized for the current render pass. */
function collectBindings(action) {
  // Reuse effective bindings throughout one render pass instead of repeatedly
  // walking the XML tree for the same action.
  if (!state.bindingCache.has(action.id)) {
    state.bindingCache.set(action.id, getActionBindings(state.parsed.profile, action, state.device, state.gameData));
  }
  return state.bindingCache.get(action.id);
}

/** Invalidate derived binding indexes after changing the XML document. */
function invalidateBindingIndexes() {
  state.bindingCache = new Map();
  state.keyAssignmentCache = new Map();
}

/** Store an explicit empty override so a cleared key does not fall back to defaults. */
function clearActionDeviceBinding(action, device = 'keyboard') {
  setActionBinding(state.parsed.profile, action, device, null,
    makeInputValue(device, '', device === 'joystick' ? Number($('#joystick-instance').value || 1) : 1), false);
  invalidateBindingIndexes();
  markDirty();
}

/** Toggle double-tap for one effective binding, materializing a default if needed. */
function setBindingDoubleTap(action, binding, checked, device = state.device) {
  const effective = getActionBindings(state.parsed.profile, action, device, state.gameData);
  let rawIndex = binding.rawIndex;
  if (binding.isDefault) {
    rawIndex = materializeDefaultBindings(state.parsed.profile, action, device, effective, binding.slotIndex);
  }
  setActionBinding(state.parsed.profile, action, device, rawIndex ?? null, binding.input, checked);
  invalidateBindingIndexes();
  markDirty();
  renderActionList();
}

/** Find duplicate non-empty bindings only across overlapping gameplay contexts. */
function computeDuplicateSet() {
  const actions = state.gameData.actions;
  const entries = [];
  for (const action of actions) {
    if (!isContextIncluded(action)) continue;
    for (const binding of collectBindings(action)) {
      if (!binding.blank) entries.push({ action, binding, key: normalizeInput(binding.input) });
    }
  }

  const duplicateKeys = new Set();
  const duplicateActionIds = new Set();
  for (let i = 0; i < entries.length; i += 1) {
    for (let j = i + 1; j < entries.length; j += 1) {
      const first = entries[i];
      const second = entries[j];
      if (first.key === second.key && first.action.id !== second.action.id && contextsOverlap(first.action, second.action)) {
        duplicateKeys.add(`${first.action.id}:${first.binding.rawIndex ?? 'default'}`);
        duplicateKeys.add(`${second.action.id}:${second.binding.rawIndex ?? 'default'}`);
        duplicateActionIds.add(first.action.id);
        duplicateActionIds.add(second.action.id);
      }
    }
  }
  return { duplicateKeys, duplicateActionIds };
}

/** Match a search term against action names, descriptions, groups, and bindings. */
function matchesSearch(action, bindings) {
  if (!state.search.trim()) return false;
  // Match each query word against the beginning of a real word. This avoids
  // false positives such as matching “light” inside “flight”.
  const queryWords = state.search.toLocaleLowerCase().trim().split(/\s+/).filter(Boolean);
  const searchableText = [action.label, action.name, action.map, action.description,
    ...bindings.map((binding) => binding.label)].filter(Boolean).join(' ').toLocaleLowerCase();
  const searchableWords = searchableText.split(/[^\p{L}\p{N}_]+/u).filter(Boolean);
  return queryWords.every((queryWord) => searchableWords.some((word) => word.startsWith(queryWord)));
}

/** Apply context, bound-state, and duplicate filters to the full action catalogue. */
function getFilteredActions(duplicateActionIds) {
  return state.gameData.actions.filter((action) => {
    if (!isContextIncluded(action)) return false;
    const bindings = collectBindings(action);
    const isBound = bindings.some((binding) => !binding.blank);
    if (state.bindingFilter === 'bound' && !isBound) return false;
    if (state.bindingFilter === 'blank' && isBound) return false;
    if (state.duplicatesOnly && !duplicateActionIds.has(action.id)) return false;
    return true;
  });
}

/** Prefer the localized game label and fall back to a readable internal action name. */
function actionTitle(action) {
  // Star Citizen uses prefixes such as `v_` in internal action identifiers.
  // They are implementation details, not part of the player-facing action name.
  // Preserve genuine localized labels; otherwise humanize snake_case and camelCase.
  if (action.label && action.label.trim() && action.label.trim() !== action.name) return action.label.trim();
  const readableName = action.name
    .replace(/^(?:v|ui|i)_/i, '')
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return readableName.replace(/\b\w/g, (letter) => letter.toUpperCase());
}

/** Create a DOM element and optionally assign its class and text safely. */
function makeElement(tag, className, text) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}

/** Render grouped actions and binding controls for the selected device tab. */
function renderActionList() {
  // The XML document is stable during rendering; clear these memoized lookups
  // once at the start of each render so edited bindings are always reflected.
  state.bindingCache = new Map();
  state.keyAssignmentCache = new Map();
  const container = $('#action-list');
  // Preserve each category's folded state when a row is selected or edited.
  // Rebuilding the list must not reset every <details> element to open.
  container.querySelectorAll('.action-group').forEach((group) => {
    if (group.dataset.mapId) state.groupOpen.set(group.dataset.mapId, group.open);
  });
  container.replaceChildren();

  const { duplicateKeys, duplicateActionIds } = computeDuplicateSet();
  const filteredActions = getFilteredActions(duplicateActionIds);
  const groups = new Map();

  for (const action of filteredActions) {
    if (!groups.has(action.map)) groups.set(action.map, []);
    groups.get(action.map).push(action);
  }

  const searchMatches = state.search.trim()
    ? filteredActions.filter((action) => matchesSearch(action, collectBindings(action)))
    : [];
  $('#action-count').textContent = state.search.trim()
    ? `${filteredActions.length.toLocaleString()} actions · ${searchMatches.length.toLocaleString()} search matches`
    : `${filteredActions.length.toLocaleString()} of ${state.gameData.actions.length.toLocaleString()} actions`;

  for (const [mapId, actions] of groups) {
    const groupData = state.gameData.maps.find((map) => map.id === mapId);
    const details = makeElement('details', 'action-group');
    details.dataset.mapId = mapId;
    details.open = state.groupOpen.has(mapId) ? state.groupOpen.get(mapId) : true;
    details.addEventListener('toggle', () => state.groupOpen.set(mapId, details.open));
    const summary = makeElement('summary', 'group-summary');
    const title = makeElement('span', 'group-title', groupData?.label || mapId.replace(/_/g, ' '));
    const count = makeElement('span', 'group-count', `${actions.length}`);
    summary.append(title, count);
    details.append(summary);

    const rows = makeElement('div', 'group-rows');
    for (const action of actions) {
      const bindings = collectBindings(action);
      const row = makeElement('article', 'action-row');
      row.dataset.actionId = action.id;
      if (action.id === state.selectedActionId) row.classList.add('selected');
      if (matchesSearch(action, bindings)) row.classList.add('search-match');
      if (duplicateActionIds.has(action.id)) row.classList.add('has-duplicate');

      const main = makeElement('div', 'action-main');
      const label = makeElement('div', 'action-name', actionTitle(action));
      const sub = makeElement('div', 'action-subtitle', action.name);
      main.append(label, sub);

      const bindingArea = makeElement('div', 'binding-area');
      // Explicit blank overrides are an internal XML representation, not a
      // user-facing binding row. Show the Add control instead when nothing is bound.
      const visibleBindings = bindings.filter((binding) => !binding.blank);
      visibleBindings.forEach((binding) => {
        const bindingKey = `${action.id}:${binding.rawIndex ?? 'default'}`;
        const duplicate = duplicateKeys.has(bindingKey);
        const bindingLine = makeElement('div', 'binding-line');
        const chip = makeElement('button', `binding-chip${duplicate ? ' duplicate' : ''}${binding.blank ? ' blank' : ''}`, binding.label);
        chip.type = 'button';
        chip.title = binding.isDefault ? 'Default game binding. Click to override.' : 'Click to edit this binding.';
        chip.addEventListener('click', () => openBindingEditor(action, binding, 'action-list'));
        chip.addEventListener('contextmenu', (event) => {
          event.preventDefault();
          clearActionDeviceBinding(action, state.device);
          updateStatus(`Cleared ${actionTitle(action)} binding`);
          renderActionList();
        });
        const doubleTapLabel = makeElement('label', 'binding-double-tap', 'Double-tap');
        const doubleTap = makeElement('input');
        doubleTap.type = 'checkbox';
        doubleTap.checked = Boolean(binding.doubleTap);
        doubleTap.setAttribute('aria-label', `Double-tap for ${actionTitle(action)} — ${binding.label}`);
        doubleTap.addEventListener('click', (event) => event.stopPropagation());
        doubleTap.addEventListener('change', () => setBindingDoubleTap(action, binding, doubleTap.checked));
        doubleTapLabel.prepend(doubleTap);
        bindingLine.append(chip, doubleTapLabel);
        bindingArea.append(bindingLine);
      });

      if (visibleBindings.length === 0) {
        const addButton = makeElement('button', 'add-binding-button', '+ Add');
        addButton.type = 'button';
        addButton.addEventListener('click', () => openBindingEditor(action, null, 'action-list'));
        bindingArea.append(addButton);
      }

      row.append(main, bindingArea);
      row.addEventListener('click', (event) => {
        if (event.target.closest('button')) return;
        state.selectedActionId = action.id;
        renderActionList();
      });
      rows.append(row);
    }
    details.append(rows);
    container.append(details);
  }

  if (filteredActions.length === 0) {
    container.append(makeElement('div', 'empty-state', 'No actions match the selected filters.'));
  }

  // Search is a locator, not a destructive filter: the complete filtered list
  // remains visible and the first matching action is scrolled into view.
  if (state.search.trim() && searchMatches.length) {
    const firstVisible = searchMatches.find((action) => filteredActions.some((entry) => entry.id === action.id));
    if (firstVisible) {
      const target = Array.from(container.querySelectorAll('[data-action-id]'))
        .find((element) => element.dataset.actionId === firstVisible.id);
      if (target) target.scrollIntoView({ block: 'center', behavior: 'smooth' });
    }
  }

  renderKeyboardMap(duplicateKeys);
}

/** Extract individual key tokens from a keyboard input chord. */
function keyTokenFromInput(input) {
  const suffix = String(input || '').replace(/^kb1_/i, '').trim();
  if (!suffix) return [];
  const aliases = { '[': 'lbracket', ']': 'rbracket', '-': 'minus', '=': 'equals',
    ';': 'semicolon', "'": 'apostrophe', '\\': 'backslash', ',': 'comma', '.': 'period', '/': 'slash' };
  return suffix.split('+').map((part) => {
    const token = part.trim().toLowerCase();
    return aliases[token] || token;
  });
}

/** Index keyboard bindings by key token for the on-screen keyboard inspector. */
function getKeyAssignments(token, duplicateKeys) {
  // Build a token-to-actions index once per render. The keyboard map can then
  // query each physical key without scanning all 1,104 actions repeatedly.
  if (!state.keyAssignmentCache.size) {
    for (const action of state.gameData.actions) {
      if (!isContextIncluded(action)) continue;
      const bindings = getActionBindings(state.parsed.profile, action, 'keyboard', state.gameData);
      for (const binding of bindings) {
        if (binding.blank) continue;
        for (const token of keyTokenFromInput(binding.input)) {
          if (!state.keyAssignmentCache.has(token)) state.keyAssignmentCache.set(token, []);
          state.keyAssignmentCache.get(token).push({
            action, binding, duplicate: duplicateKeys.has(`${action.id}:${binding.rawIndex ?? 'default'}`),
          });
        }
      }
    }
  }
  return state.keyAssignmentCache.get(token) || [];
}

/** Create one clickable keycap and mark it when it has a binding or conflict. */
function createKeyboardKey(token, duplicateKeys) {
  const key = makeElement('button', `keyboard-key key-${token}`);
  key.type = 'button';
  key.dataset.key = token;
  key.textContent = getKeyDisplay(token);
  const assignments = getKeyAssignments(token, duplicateKeys);
  if (assignments.length) key.classList.add('bound');
  if (assignments.some((entry) => entry.duplicate)) key.classList.add('duplicate');
  if (state.selectedKey === token) key.classList.add('selected');
  if (assignments.length) {
    const tooltip = assignments.map((entry) => actionTitle(entry.action)).join('\n');
    key.dataset.tooltip = tooltip;
    key.setAttribute('aria-label', `${getKeyDisplay(token)}: ${tooltip.replaceAll('\n', ', ')}`);
  } else {
    key.dataset.tooltip = 'No actions assigned';
  }
  key.addEventListener('contextmenu', (event) => {
    event.preventDefault();
    for (const entry of getKeyAssignments(token, duplicateKeys)) clearActionDeviceBinding(entry.action, 'keyboard');
    state.selectedKey = token;
    invalidateBindingIndexes();
    updateStatus(`Cleared all actions from ${getKeyDisplay(token)}`);
    renderActionList();
  });
  key.addEventListener('click', () => {
    state.selectedKey = token;
    renderKeyboardMap(duplicateKeys);
    renderKeyInspector(token, duplicateKeys);
  });
  return key;
}

/** Draw the selected physical keyboard layout and its current binding indicators. */
function renderKeyboardMap(duplicateKeys) {
  const panel = $('#keyboard-panel');
  panel.classList.toggle('hidden', state.device !== 'keyboard');
  $('.content-grid').classList.toggle('single-column', state.device !== 'keyboard');
  if (state.device !== 'keyboard') return;

  const map = $('#keyboard-map');
  map.replaceChildren();
  const layout = keyboardLayouts[state.keyboardLayout];
  const layoutRow = makeElement('div', 'keyboard-layout-row');
  const mainKeyboard = makeElement('div', 'keyboard-main');

  layout.forEach((rowTokens, rowIndex) => {
    const row = makeElement('div', `keyboard-row keyboard-row-${rowIndex}`);
    rowTokens.forEach((token) => {
      row.append(createKeyboardKey(token, duplicateKeys));
    });
    mainKeyboard.append(row);
  });
  layoutRow.append(mainKeyboard);

  // Navigation cluster and numpad sit beside the main keyboard, preserving
  // their physical proportions instead of stretching the main key rows.
  const extras = makeElement('div', 'keyboard-extras');
  const navigation = makeElement('div', 'navigation-grid');
  for (const token of ['insert', 'home', 'pgup', 'delete', 'end', 'pgdn', 'left', 'down', 'up', 'right']) {
    navigation.append(createKeyboardKey(token, duplicateKeys));
  }
  const numpad = makeElement('div', 'numpad-grid');
  for (const token of ['numlock', 'np_divide', 'np_multiply', 'np_subtract', 'np_7', 'np_8', 'np_9', 'np_add', 'np_4', 'np_5', 'np_6', 'np_1', 'np_2', 'np_3', 'np_enter', 'np_0', 'np_period']) {
    numpad.append(createKeyboardKey(token, duplicateKeys));
  }
  extras.append(navigation, numpad);
  layoutRow.append(extras);
  map.append(layoutRow);

  const mouseRow = makeElement('div', 'mouse-key-row');
  for (const token of ['mouse1', 'mouse2', 'mouse3', 'mouse4', 'mouse5', 'mwheel_up', 'mwheel_down']) {
    const key = makeElement('button', 'keyboard-key mouse-key', token.replace('mouse', 'M').replace('mwheel_', 'Wheel '));
    key.type = 'button';
    key.dataset.key = token;
    const assignments = getKeyAssignments(token, duplicateKeys);
    if (assignments.length) key.classList.add('bound');
    if (assignments.some((entry) => entry.duplicate)) key.classList.add('duplicate');
    if (state.selectedKey === token) key.classList.add('selected');
    key.dataset.tooltip = assignments.length ? assignments.map((entry) => actionTitle(entry.action)).join('\n') : 'No actions assigned';
    key.setAttribute('aria-label', `${getKeyDisplay(token)}: ${key.dataset.tooltip.replaceAll('\n', ', ')}`);
    key.addEventListener('contextmenu', (event) => {
      event.preventDefault();
      for (const entry of getKeyAssignments(token, duplicateKeys)) clearActionDeviceBinding(entry.action, 'keyboard');
      state.selectedKey = token;
      invalidateBindingIndexes();
      updateStatus(`Cleared all actions from ${getKeyDisplay(token)}`);
      renderActionList();
    });
    key.addEventListener('click', () => {
      state.selectedKey = token;
      renderKeyboardMap(duplicateKeys);
      renderKeyInspector(token, duplicateKeys);
    });
    mouseRow.append(key);
  }
  map.append(mouseRow);

  if (state.selectedKey) renderKeyInspector(state.selectedKey, duplicateKeys);
}

/** Expand and scroll the main action list to an action selected in the keyboard inspector. */
function navigateToAction(action) {
  state.selectedActionId = action.id;
  state.groupOpen.set(action.map, true);
  renderActionList();
  requestAnimationFrame(() => {
    const row = Array.from($('#action-list').querySelectorAll('[data-action-id]'))
      .find((element) => element.dataset.actionId === action.id);
    if (row) {
      row.scrollIntoView({ block: 'center', behavior: 'smooth' });
      row.classList.add('navigation-flash');
      window.setTimeout(() => row.classList.remove('navigation-flash'), 1100);
    }
  });
}

/** List actions assigned to a selected key and provide direct edit controls. */
function renderKeyInspector(token, duplicateKeys) {
  const inspector = $('#key-inspector');
  inspector.replaceChildren();
  const heading = makeElement('div', 'inspector-heading', `Assignments for ${getKeyDisplay(token)}`);
  inspector.append(heading);
  const assignments = getKeyAssignments(token, duplicateKeys);
  const assignmentList = makeElement('div', 'inspector-assignment-list');
  inspector.append(assignmentList);

  if (!assignments.length) {
    assignmentList.append(makeElement('div', 'empty-inspector', 'No actions are currently assigned to this key.'));
  }

  for (const entry of assignments) {
    const line = makeElement('div', 'inspector-assignment');
    const label = makeElement('button', 'inspector-action-label inspector-action-link', actionTitle(entry.action));
    label.type = 'button';
    label.title = 'Show this action in the action list';
    label.addEventListener('click', () => navigateToAction(entry.action));
    const doubleTapLabel = makeElement('label', 'binding-double-tap inspector-double-tap', 'Double-tap');
    const doubleTap = makeElement('input');
    doubleTap.type = 'checkbox';
    doubleTap.checked = Boolean(entry.binding.doubleTap);
    doubleTap.setAttribute('aria-label', `Double-tap for ${actionTitle(entry.action)}`);
    doubleTap.addEventListener('click', (event) => event.stopPropagation());
    doubleTap.addEventListener('change', () => setBindingDoubleTap(entry.action, entry.binding, doubleTap.checked, 'keyboard'));
    doubleTapLabel.prepend(doubleTap);
    const edit = makeElement('button', 'small-button', 'Edit');
    edit.type = 'button';
    edit.addEventListener('click', () => openBindingEditor(entry.action, entry.binding));
    line.addEventListener('contextmenu', (event) => {
      event.preventDefault();
      clearActionDeviceBinding(entry.action, 'keyboard');
      updateStatus(`Cleared ${actionTitle(entry.action)} from ${getKeyDisplay(token)}`);
      renderActionList();
    });
    line.append(label, doubleTapLabel, edit);
    assignmentList.append(line);
  }

  const addAction = makeElement('button', 'button button-secondary inspector-add-action', '+ Add action');
  addAction.type = 'button';
  addAction.addEventListener('click', () => openActionPicker(token));
  inspector.append(addAction);
}

/** Open a searchable action picker for assigning an action to a selected key. */
function openActionPicker(keyToken) {
  state.pickerKey = keyToken;
  $('#action-picker-search').value = '';
  renderActionPicker('');
  $('#action-picker-dialog').showModal();
  $('#action-picker-search').focus();
}

/** Render matching actions in the keyboard-map Add action picker. */
function renderActionPicker(query) {
  const list = $('#action-picker-results');
  list.replaceChildren();
  const needle = query.trim().toLowerCase();
  const matches = state.gameData.actions
    .filter((action) => !['debug', 'IFCS_controls', 'flycam', 'server_renderer', 'RemoteRigidEntityController'].includes(action.map))
    .filter((action) => {
      if (!needle) return true;
      const words = `${action.label || ''} ${action.name} ${action.map}`.toLocaleLowerCase().split(/[^\p{L}\p{N}_]+/u).filter(Boolean);
      return needle.split(/\s+/).every((part) => words.some((word) => word.startsWith(part)));
    })
    .slice(0, 100);
  for (const action of matches) {
    const button = makeElement('button', 'action-picker-result');
    button.type = 'button';
    button.append(makeElement('span', 'action-picker-title', actionTitle(action)), makeElement('small', 'muted', `${action.map} · ${action.name}`));
    button.addEventListener('click', () => {
      // Choosing an action in this picker means: bind that action to the key
      // whose inspector opened the picker. Do not enter capture mode here;
      // otherwise the next key typed can accidentally replace the chosen key.
      setActionBinding(
        state.parsed.profile,
        action,
        'keyboard',
        null,
        makeInputValue('keyboard', state.pickerKey),
        false,
      );
      state.selectedActionId = action.id;
      invalidateBindingIndexes();
      $('#action-picker-dialog').close();
      markDirty();
      updateStatus(`Added ${actionTitle(action)} to ${getKeyDisplay(state.pickerKey)}`);
      renderActionList();
    });
    list.append(button);
  }
  if (!matches.length) list.append(makeElement('div', 'empty-state', 'No matching actions.'));
}

/** Refresh the profile selector, status indicator, action list, and file path. */
function renderAll() {
  renderProfileSelect();
  renderDirtyIndicator();
  renderActionList();
  $('#keyboard-layout-select').value = state.keyboardLayout;
  $('#config-path').textContent = getActiveProfile()?.filePath || 'No configuration file opened';
}

/** Populate and open the binding editor for an existing or new binding. */
function openBindingEditor(action, binding, source = 'keyboard-inspector') {
  state.pendingEdit = { action, binding, device: state.device };
  state.captureArmed = false;
  state.pendingControl = binding && !binding.blank ? binding.input.replace(/^(kb1_|gp\d+_|js\d+_)/i, '').trim() : '';

  $('#binding-dialog-title').textContent = actionTitle(action);
  $('#binding-dialog-description').textContent = `${action.map} / ${action.name} · ${state.device === 'keyboard' ? 'Keyboard & Mouse' : state.device}`;
  $('#capture-value').textContent = binding?.label && !binding.blank ? binding.label : 'Waiting for input…';
  $('#capture-hint').textContent = state.device === 'keyboard'
    ? 'Click this area to arm input capture. Otherwise, typing will not change the binding.'
    : 'Choose a control below. Gamepad and joystick capture is not available on every device.';
  $('#binding-capture-area').classList.remove('capture-armed');
  $('#double-tap-checkbox').checked = Boolean(binding?.doubleTap);
  const joystickMatch = binding?.input?.match(/^js(\d+)_/i);
  $('#joystick-instance').value = joystickMatch ? joystickMatch[1] : '1';

  const controls = state.device === 'gamepad' ? state.gameData.keys.control_pad || {}
    : state.device === 'joystick' ? state.gameData.keys.joystick1 || {}
      : state.gameData.keys.keyboard || {};
  const select = $('#control-select');
  select.replaceChildren();
  const emptyOption = document.createElement('option');
  emptyOption.value = '';
  emptyOption.textContent = 'Select a control…';
  select.append(emptyOption);
  for (const [id, info] of Object.entries(controls)) {
    if (id.startsWith('maxis_') || id === 'maxis_xy') continue;
    const option = document.createElement('option');
    option.value = id;
    option.textContent = info.short || info.label || id;
    select.append(option);
  }
  select.value = state.pendingControl;
  $('#joystick-instance-row').classList.toggle('hidden', state.device !== 'joystick');
  // The left-hand action list is used to assign a keyboard key explicitly.
  // In that workflow, avoid offering the redundant manual control dropdown.
  $('#manual-control-area').classList.toggle('hidden', source === 'action-list' && state.device === 'keyboard');
  $('#binding-dialog').showModal();
}

/** Capture a keyboard chord while the binding dialog is active. */
function captureKeyboardInput(event) {
  if (!$('#binding-dialog').open || state.device !== 'keyboard' || !state.captureArmed) return;
  if (event.key === 'Escape') return;
  if (['Shift', 'Control', 'Alt', 'Meta'].includes(event.key)) return;
  event.preventDefault();

  const key = mapEventKey(event);
  if (!key) return;
  const modifiers = [];
  const altGraph = event.getModifierState?.('AltGraph') || false;
  if (event.ctrlKey && !altGraph) modifiers.push('lctrl');
  if (altGraph) modifiers.push('ralt');
  else if (event.altKey) modifiers.push('lalt');
  if (event.shiftKey && key.length === 1) modifiers.push('lshift');
  if (event.metaKey) modifiers.push('lwin');
  state.pendingControl = [...modifiers, key].join('+');
  $('#control-select').value = '';
  $('#capture-value').textContent = formatInputLabel(`kb1_${state.pendingControl}`, state.gameData);
  state.captureArmed = false;
  $('#binding-capture-area').classList.remove('capture-armed');
  $('#capture-hint').textContent = 'Input captured. Click here to capture another key, or use the control list.';
}

/** Translate browser KeyboardEvent values into Star Citizen key identifiers. */
function mapEventKey(event) {
  const codeMap = {
    Escape: 'escape', Enter: 'enter', Tab: 'tab', Backspace: 'backspace', Delete: 'delete',
    Insert: 'insert', Home: 'home', End: 'end', PageUp: 'pgup', PageDown: 'pgdn',
    ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right',
    Space: 'space', CapsLock: 'capslock', PrintScreen: 'print', ScrollLock: 'scrolllock', Pause: 'pause',
    NumpadAdd: 'np_add', NumpadSubtract: 'np_subtract', NumpadMultiply: 'np_multiply',
    NumpadDivide: 'np_divide', NumpadDecimal: 'np_period', NumpadEnter: 'np_enter',
    Minus: 'minus', BracketLeft: 'lbracket', BracketRight: 'rbracket', Backslash: 'backslash',
    Semicolon: 'semicolon', Quote: 'apostrophe', Comma: 'comma', Period: 'period', Slash: 'slash',
  };
  if (event.code === 'Equal') return state.keyboardLayout === 'qwertz' ? 'underline' : 'equals';
  if (codeMap[event.code]) return codeMap[event.code];
  if (/^F(?:[1-9]|1[0-2])$/.test(event.key)) return event.key.toLowerCase();
  if (/^Numpad[0-9]$/.test(event.code)) return `np_${event.code.slice(-1)}`;
  if (/^Key[A-Z]$/.test(event.code)) {
    // AltGr can make Chromium report event.key === 'Dead' for a physical
    // letter key on some layouts. In that case, use the physical key code
    // rather than saving the literal word 'dead' as the binding.
    return event.key === 'Dead' ? event.code.slice(3).toLowerCase() : event.key.toLowerCase();
  }
  if (/^Digit[0-9]$/.test(event.code)) return event.code.slice(-1);
  const punctuation = {
    '-': 'minus', '_': 'underline', '=': 'equals', ';': 'semicolon', "'": 'apostrophe',
    '[': 'lbracket', ']': 'rbracket', '\\': 'backslash', ',': 'comma', '.': 'period', '/': 'slash',
  };
  return punctuation[event.key] || (event.key.length === 1 ? event.key.toLowerCase() : null);
}

/** Capture mouse buttons as keyboard-and-mouse binding identifiers. */
function captureMouseInput(event) {
  if (!$('#binding-dialog').open || state.device !== 'keyboard' || !state.captureArmed) return;
  if (event.target.closest('#binding-dialog button, #binding-dialog select, #binding-dialog input, #binding-capture-area')) return;
  event.preventDefault();
  const mouse = ({ 0: 'mouse1', 1: 'mouse3', 2: 'mouse2', 3: 'mouse4', 4: 'mouse5' })[event.button];
  if (!mouse) return;
  state.pendingControl = mouse;
  $('#control-select').value = mouse;
  $('#capture-value').textContent = formatInputLabel(`kb1_${mouse}`, state.gameData);
  state.captureArmed = false;
  $('#binding-capture-area').classList.remove('capture-armed');
  $('#capture-hint').textContent = 'Input captured. Click here to capture another control, or use the control list.';
}

/** Capture mouse-wheel direction as a binding while the editor is open. */
function captureWheelInput(event) {
  if (!$('#binding-dialog').open || state.device !== 'keyboard' || !state.captureArmed) return;
  event.preventDefault();
  state.pendingControl = event.deltaY < 0 ? 'mwheel_up' : 'mwheel_down';
  $('#control-select').value = state.pendingControl;
  $('#capture-value').textContent = formatInputLabel(`kb1_${state.pendingControl}`, state.gameData);
  state.captureArmed = false;
  $('#binding-capture-area').classList.remove('capture-armed');
  $('#capture-hint').textContent = 'Input captured. Click here to capture another control, or use the control list.';
}

/** Apply a captured/manual binding or an explicit unbound override to XML. */
function applyPendingBinding(clear = false) {
  if (!state.pendingEdit) return;
  const { action, binding, device } = state.pendingEdit;
  const selectedControl = $('#control-select').value;
  const control = clear ? '' : (selectedControl || state.pendingControl);
  const instance = Number($('#joystick-instance').value || 1);
  const input = makeInputValue(device, control, instance);
  let rawIndex = binding?.rawIndex ?? null;
  if (binding?.isDefault || (!binding && collectBindings(action).some((entry) => entry.isDefault))) {
    const effective = collectBindings(action);
    const selectedSlot = binding?.isDefault ? binding.slotIndex : null;
    const selectedRawIndex = materializeDefaultBindings(state.parsed.profile, action, device, effective, selectedSlot);
    if (binding?.isDefault) rawIndex = selectedRawIndex;
  }
  setActionBinding(state.parsed.profile, action, device, rawIndex, input, $('#double-tap-checkbox').checked && !clear);
  state.selectedActionId = action.id;
  markDirty();
  $('#binding-dialog').close();
  state.pendingEdit = null;
  updateStatus(clear ? 'Binding cleared' : 'Binding updated');
  renderActionList();
}

/** Open and import an existing actionmaps.xml file without modifying it. */
async function openConfigFile() {
  try {
    assertReady();
    const result = await window.keybindApp.openConfig();
    if (result.canceled) return;
    const parsed = parseActionMaps(result.xmlText);
    const name = parsed.profile.getAttribute('profileName') || result.filePath.split(/[\\/]/).pop().replace(/\.xml$/i, '');
    const profile = {
      id: makeId(), name, xmlText: result.xmlText, filePath: result.filePath, needsSave: false,
    };
    state.profiles.push(profile);
    activateProfile(profile.id);
    updateStatus(`Opened ${result.filePath}`);
  } catch (error) {
    showError('Could not open configuration', error);
  }
}

/** Save the active XML, backing up an existing destination before replacement. */
async function saveCurrentProfile(saveAs = false) {
  const profile = getActiveProfile();
  if (!profile || !state.parsed) return;
  const saveButton = $('#save-button');
  saveButton.disabled = true;
  try {
    // Save a snapshot. If the user edits again while the file operation is in
    // flight, keep the newer in-memory document marked as needing another save.
    const xmlText = serializeActionMaps(state.parsed.document);
    const result = saveAs || !profile.filePath
      ? await window.keybindApp.saveConfigAs({ xmlText, suggestedPath: profile.filePath || 'actionmaps.xml' })
      : await window.keybindApp.saveConfig({ filePath: profile.filePath, xmlText });
    if (result.canceled) return;

    profile.filePath = result.filePath;
    const latestXmlText = serializeActionMaps(state.parsed.document);
    profile.xmlText = latestXmlText;
    if (latestXmlText === xmlText) {
      markSaved();
    } else {
      state.isDirty = true;
      profile.needsSave = true;
      renderDirtyIndicator();
    }
    await persistProfiles();
    updateStatus(result.backupPath ? `Saved. Backup: ${result.backupPath}` : `Saved ${result.filePath}`);
    renderAll();
  } catch (error) {
    showError('Could not save configuration', error);
  } finally {
    saveButton.disabled = false;
  }
}

/** Remove the technical prefix Electron adds to errors from the main process. */
function errorText(error) {
  return error.message.replace(/^Error invoking remote method '[^']*': (?:\w*Error: )?/, '');
}

/** Present an operation failure and retain its message in the status bar. */
function showError(title, error) {
  const message = errorText(error);
  updateStatus(`${title}: ${message.replace(/\s*\n+\s*/g, ' ')}`);
  window.alert(`${title}\n\n${message}`);
}

/** Create a copy or an explicitly unbound profile from the dialog selection. */
function createNewProfile(event) {
  event.preventDefault();
  const name = $('#new-profile-name').value.trim();
  if (!name) return;
  const mode = $('input[name="profile-mode"]:checked').value;
  const active = getActiveProfile();
  let xmlText = active?.xmlText || starterXml;

  try {
    assertReady();
    if (mode === 'empty') xmlText = createEmptyProfile(xmlText, state.gameData, name);
    else {
      const parsed = parseActionMaps(xmlText);
      setProfileName(parsed.profile, name);
      xmlText = serializeActionMaps(parsed.document);
    }

    const profile = { id: makeId(), name, xmlText, filePath: null, needsSave: true };
    state.profiles.push(profile);
    $('#new-profile-dialog').close();
    $('#new-profile-name').value = '';
    activateProfile(profile.id);
    state.isDirty = true;
    markDirty();
    updateStatus(`Created profile “${name}”`);
  } catch (error) {
    showError('Could not create profile', error);
  }
}

/** Keep device-tab selection and keyboard-map visibility in sync. */
function renderDeviceTabs() {
  $$('.device-tab').forEach((tab) => {
    const active = tab.dataset.device === state.device;
    tab.classList.toggle('active', active);
    tab.setAttribute('aria-selected', String(active));
  });
  $('#keyboard-panel').classList.toggle('hidden', state.device !== 'keyboard');
  $('.content-grid').classList.toggle('single-column', state.device !== 'keyboard');
}

/** Allow the user to resize the keyboard column without distorting its key rows. */
function attachWorkspaceResizer() {
  const grid = $('.content-grid');
  const handle = $('#workspace-resize-handle');
  let startX = 0;
  let startWidth = 0;
  handle.addEventListener('pointerdown', (event) => {
    if (state.device !== 'keyboard') return;
    startX = event.clientX;
    startWidth = $('#keyboard-panel').getBoundingClientRect().width;
    handle.setPointerCapture(event.pointerId);
    document.body.classList.add('resizing-columns');
  });
  handle.addEventListener('pointermove', (event) => {
    if (!handle.hasPointerCapture(event.pointerId)) return;
    const available = grid.getBoundingClientRect().width;
    const width = Math.max(390, Math.min(available - 480, startWidth - (event.clientX - startX)));
    grid.style.setProperty('--keyboard-column-width', `${width}px`);
  });
  const finish = (event) => {
    if (handle.hasPointerCapture(event.pointerId)) handle.releasePointerCapture(event.pointerId);
    document.body.classList.remove('resizing-columns');
  };
  handle.addEventListener('pointerup', finish);
  handle.addEventListener('pointercancel', finish);

  // The horizontal divider between the keyboard and assignment inspector is
  // a real pointer-driven splitter; CSS resize handles do not work reliably
  // inside this flex layout across Electron platforms.
  const inspectorHandle = $('#inspector-resize-handle');
  let inspectorStartY = 0;
  let inspectorStartHeight = 0;
  inspectorHandle.addEventListener('pointerdown', (event) => {
    if (state.device !== 'keyboard') return;
    inspectorStartY = event.clientY;
    inspectorStartHeight = $('#key-inspector').getBoundingClientRect().height;
    inspectorHandle.setPointerCapture(event.pointerId);
    document.body.classList.add('resizing-rows');
    event.preventDefault();
  });
  inspectorHandle.addEventListener('pointermove', (event) => {
    if (!inspectorHandle.hasPointerCapture(event.pointerId)) return;
    const panel = $('#keyboard-panel');
    const available = panel.getBoundingClientRect().height;
    const height = Math.max(100, Math.min(available - 180, inspectorStartHeight - (event.clientY - inspectorStartY)));
    panel.style.setProperty('--inspector-height', `${height}px`);
  });
  const finishInspectorResize = (event) => {
    if (inspectorHandle.hasPointerCapture(event.pointerId)) inspectorHandle.releasePointerCapture(event.pointerId);
    document.body.classList.remove('resizing-rows');
  };
  inspectorHandle.addEventListener('pointerup', finishInspectorResize);
  inspectorHandle.addEventListener('pointercancel', finishInspectorResize);
}

/** Apply a color theme and remember it independently of the active profile. */
function applyTheme(theme) {
  // Only accept themes that are explicitly supported by the stylesheet.
  state.theme = theme === 'dark' ? 'dark' : 'blue';
  document.documentElement.dataset.theme = state.theme;
  $('#theme-select').value = state.theme;

  // localStorage is scoped to this Electron app and does not modify game files.
  try {
    localStorage.setItem('sc-keybind-editor-theme', state.theme);
  } catch {
    // The theme still applies for this session if storage is unavailable.
  }
}

/** Connect UI controls and input-capture listeners to application actions. */
function attachEvents() {
  attachWorkspaceResizer();
  $('#open-file-button').addEventListener('click', openConfigFile);
  $('#save-button').addEventListener('click', () => saveCurrentProfile(false));
  $('#profile-select').addEventListener('change', (event) => activateProfile(event.target.value));
  $('#new-profile-button').addEventListener('click', () => $('#new-profile-dialog').showModal());
  $('#rename-profile-button').addEventListener('click', renameActiveProfile);
  $('#delete-profile-button').addEventListener('click', deleteActiveProfile);
  $('#export-profile-button').addEventListener('click', exportActiveProfile);
  $('#import-profile-button').addEventListener('click', importProfileFromFile);
  $('#choose-game-dir-button').addEventListener('click', chooseGameDirectory);
  $('#game-channel-select').addEventListener('change', (event) => changeGameChannel(event.target.value));
  $('#load-channel-button').addEventListener('click', loadSelectedChannel);
  $('#save-channel-button').addEventListener('click', saveToSelectedChannel);
  $('#theme-select').addEventListener('change', (event) => applyTheme(event.target.value));
  $('#new-profile-form').addEventListener('submit', createNewProfile);
  $('#action-picker-search').addEventListener('input', (event) => renderActionPicker(event.target.value));

  $$('.device-tab').forEach((tab) => tab.addEventListener('click', () => {
    state.device = tab.dataset.device;
    state.selectedKey = null;
    renderDeviceTabs();
    renderActionList();
  }));

  $('#category-filter').addEventListener('change', (event) => { state.category = event.target.value; renderActionList(); });
  $('#binding-filter').addEventListener('change', (event) => { state.bindingFilter = event.target.value; renderActionList(); });
  $('#duplicates-filter').addEventListener('change', (event) => { state.duplicatesOnly = event.target.checked; renderActionList(); });
  $('#search-input').addEventListener('input', (event) => { state.search = event.target.value; renderActionList(); });
  $('#clear-search-button').addEventListener('click', () => { $('#search-input').value = ''; state.search = ''; renderActionList(); });
  $('#keyboard-layout-select').addEventListener('change', (event) => { state.keyboardLayout = event.target.value; renderActionList(); });

  $('#binding-form').addEventListener('submit', (event) => { event.preventDefault(); applyPendingBinding(false); });
  $('#binding-capture-area').addEventListener('click', () => {
    if (state.device !== 'keyboard') return;
    state.captureArmed = true;
    $('#binding-capture-area').classList.add('capture-armed');
    $('#capture-value').textContent = 'Listening for input…';
    $('#capture-hint').textContent = 'Press a key or mouse control. Press Escape to cancel capture.';
  });
  $('#clear-binding-button').addEventListener('click', () => applyPendingBinding(true));
  $('#control-select').addEventListener('change', (event) => {
    state.captureArmed = false;
    $('#binding-capture-area').classList.remove('capture-armed');
    state.pendingControl = event.target.value;
    const prefix = state.device === 'keyboard' ? 'kb1_' : state.device === 'gamepad' ? 'gp1_' : `js${$('#joystick-instance').value}_`;
    $('#capture-value').textContent = state.pendingControl ? formatInputLabel(`${prefix}${state.pendingControl}`, state.gameData) : 'Waiting for input…';
  });
  $('#joystick-instance').addEventListener('change', () => {
    if (state.device === 'joystick' && state.pendingControl) {
      $('#capture-value').textContent = formatInputLabel(`js${$('#joystick-instance').value}_${state.pendingControl}`, state.gameData);
    }
  });

  $$('.close-dialog, .cancel-dialog').forEach((button) => button.addEventListener('click', () => button.closest('dialog').close()));
  $('#binding-dialog').addEventListener('close', () => {
    state.captureArmed = false;
    $('#binding-capture-area').classList.remove('capture-armed');
  });
  document.addEventListener('keydown', captureKeyboardInput, true);
  document.addEventListener('mousedown', captureMouseInput, true);
  document.addEventListener('wheel', captureWheelInput, { capture: true, passive: false });
}

/** Load bundled game data and local profiles, then render the initial workspace. */
async function initialize() {
  attachEvents();
  let savedTheme = 'blue';
  try {
    savedTheme = localStorage.getItem('sc-keybind-editor-theme') || 'blue';
  } catch {
    // Use the default theme if browser storage is unavailable.
  }
  applyTheme(savedTheme);
  try {
    state.gameData = await window.keybindApp.loadGameData();
    const store = await window.keybindApp.loadProfiles();
    state.profiles = Array.isArray(store.profiles) ? store.profiles : [];
    state.ready = true;
    // Only trust the new explicit installRoot field. Older releases also stored
    // paths discovered through broad heuristics, so carrying those forward could
    // silently retain a custom location the user never selected.
    state.installRoot = typeof store.installRoot === 'string' && store.installRoot.trim() ? store.installRoot : null;
    state.gameDirectory = state.installRoot && typeof store.gameDirectory === 'string' ? store.gameDirectory : null;
    state.gameChannel = store.gameChannel === 'PTU' ? 'PTU' : 'LIVE';

    if (!state.profiles.length) {
      const starter = { id: makeId(), name: 'Default', xmlText: starterXml, filePath: null, needsSave: false };
      state.profiles.push(starter);
      state.activeProfileId = starter.id;
    } else {
      state.activeProfileId = state.profiles.some((profile) => profile.id === store.activeProfileId)
        ? store.activeProfileId
        : state.profiles[0].id;
    }

    activateProfile(state.activeProfileId);
    renderDeviceTabs();
    await detectGameDirectory(state.installRoot, state.gameChannel);
    updateStatus(`Loaded ${state.gameData.actions.length.toLocaleString()} actions in ${state.gameData.maps.length} groups`);
  } catch (error) {
    state.startupError ||= errorText(error);
    showError('The editor could not finish loading', error);
  }
}

initialize();
