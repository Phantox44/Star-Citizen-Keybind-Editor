/*
 * Star Citizen actionmaps.xml helpers.
 *
 * The editor deliberately changes only the <rebind> nodes for the action and
 * device being edited. Unknown elements and attributes are left in the XML
 * document so that game-version-specific data is not thrown away.
 */

const DEVICE_PREFIXES = {
  keyboard: 'kb1_',
  gamepad: 'gp1_',
  joystick: 'js1_',
};

/** Parse an actionmaps.xml string and reject malformed or unrelated XML. */
export function parseActionMaps(xmlText) {
  const parser = new DOMParser();
  const document = parser.parseFromString(xmlText, 'application/xml');
  const parserError = document.querySelector('parsererror');

  if (parserError) {
    // Chromium wraps the useful line in text about rendering a web page.
    const detail = parserError.textContent.match(/error on line \d+ at column \d+/i)?.[0] || 'unreadable content';
    throw new Error(`This file is damaged or is not an XML file (${detail}).`);
  }

  const root = document.documentElement;
  if (!root || root.tagName !== 'ActionMaps') {
    throw new Error('This is not a Star Citizen keybinding file. Select an actionmaps.xml file.');
  }

  const profile = Array.from(root.children).find((node) => node.tagName === 'ActionProfiles') || null;
  if (!profile) {
    throw new Error('This actionmaps.xml file does not contain a keybinding profile (its ActionProfiles section is missing).');
  }

  return { document, root, profile };
}

/** Return all direct actionmap children of the active ActionProfiles node. */
function getActionMaps(profile) {
  return Array.from(profile.children).filter((node) => node.tagName === 'actionmap');
}

/** Find the current action element, if this config has an override for it. */
export function findActionNode(profile, action) {
  const map = getActionMaps(profile).find((node) => node.getAttribute('name') === action.map);
  if (!map) return null;
  return Array.from(map.children).find((node) => node.tagName === 'action' && node.getAttribute('name') === action.name) || null;
}

/** Classify an actionmap for the requested on-foot / ground / ship filter. */
export function getActionContext(action, gameData = null) {
  const map = action.map || '';
  // Shared seat/operator controls apply to both ship and ground vehicles.
  if (map === 'seat_general' || map === 'vehicle_mfd') return 'vehicle';

  // Prefer the category extracted from Star Citizen's own default profile.
  // This avoids treating every unclassified/internal map as an on-foot map.
  const metadata = gameData?.maps?.find((entry) => entry.id === map);
  const category = String(metadata?.category || '').toLowerCase();
  if (category === 'flight' || map.startsWith('spaceship_') || map.startsWith('turret_')) return 'ship';
  if (category === 'vehicle' || map.startsWith('vehicle_')) return 'ground';
  if (category === 'on foot' || category === 'e.v.a.' || ['player', 'prone', 'tractor_beam', 'incapacitated', 'zero_gravity_eva', 'zero_gravity_traversal', 'player_emotes'].includes(map)) return 'on-foot';
  return 'other';
}

/** Determine whether a raw input attribute belongs to the selected tab. */
export function inputBelongsToDevice(input, device) {
  const value = String(input || '').toLowerCase();
  if (device === 'keyboard') return value.startsWith('kb1_') || value.startsWith('mouse') || value.startsWith('mwheel');
  if (device === 'gamepad') return value.startsWith('gp');
  if (device === 'joystick') return /^js\d+_/.test(value);
  return false;
}

/** Convert a raw game input identifier into a readable label. */
export function formatInputLabel(input, gameData) {
  const raw = String(input || '').trim();
  if (!raw) return 'Unbound';

  const match = raw.match(/^(kb1_|gp\d+_|js\d+_)(.*)$/i);
  if (!match) return humanizeToken(raw);

  const prefix = match[1].toLowerCase();
  const suffix = match[2].trim();
  if (!suffix) return 'Unbound';

  const deviceName = prefix.startsWith('kb') ? 'keyboard'
    : prefix.startsWith('gp') ? 'control_pad'
      : `joystick${prefix.match(/\d+/)?.[0] || '1'}`;
  const keyMap = gameData?.keys?.[deviceName] || {};

  const formatted = suffix.split('+').map((part) => {
    const token = part.trim().toLowerCase();
    const key = keyMap[token];
    return key?.short || key?.label || humanizeToken(token);
  }).join(' + ');
  if (prefix.startsWith('js')) return `J${prefix.match(/\d+/)?.[0] || '1'} · ${formatted}`;
  return formatted;
}

/** Turn internal key names into readable fallback labels. */
export function humanizeToken(token) {
  const special = {
    lalt: 'Left Alt', ralt: 'Right Alt', lctrl: 'Left Ctrl', rctrl: 'Right Ctrl',
    lshift: 'Left Shift', rshift: 'Right Shift', lwin: 'Left Win', rwin: 'Right Win',
    space: 'Space', enter: 'Enter', esc: 'Esc', tab: 'Tab', backspace: 'Backspace',
    delete: 'Delete', insert: 'Insert', home: 'Home', end: 'End', pgup: 'Page Up',
    pgdn: 'Page Down', up: '↑', down: '↓', left: '←', right: '→',
    mouse1: 'Mouse 1', mouse2: 'Mouse 2', mouse3: 'Mouse 3', mouse4: 'Mouse 4',
    mouse5: 'Mouse 5', mwheel_up: 'Wheel Up', mwheel_down: 'Wheel Down',
    np_add: 'Num +', np_subtract: 'Num −', np_multiply: 'Num ×', np_divide: 'Num ÷',
    np_period: 'Num .', oem_102: 'ISO key',
  };
  if (special[token]) return special[token];
  return token.replace(/^np_/, 'Num ').replace(/_/g, ' ').replace(/\b\w/g, (letter) => letter.toUpperCase());
}

/** Normalize an input string for duplicate detection. */
export function normalizeInput(input) {
  const normalized = String(input || '').trim().toLowerCase().replace(/\s*\+\s*/g, '+');
  const prefixMatch = normalized.match(/^(kb\d+_|gp\d+_|js\d+_)(.*)$/);
  const prefix = prefixMatch ? prefixMatch[1] : '';
  const chord = prefixMatch ? prefixMatch[2] : normalized;
  const parts = chord.split('+').filter(Boolean);
  const modifiers = new Set(['lalt', 'ralt', 'lctrl', 'rctrl', 'lshift', 'rshift', 'lwin', 'rwin']);
  // Modifier order is not meaningful for a chord, so canonicalize it before
  // duplicate checks (e.g. kb1_lshift+u and kb1_u+lshift are the same chord).
  const ordered = [
    ...parts.filter((part) => modifiers.has(part)).sort(),
    ...parts.filter((part) => !modifiers.has(part)),
  ];
  return `${prefix}${ordered.join('+')}`;
}

/**
 * Get the effective bindings for one action and device tab.
 * If the config has an explicit empty rebind, that empty value overrides the
 * game's default. If it has no rebind for this device, the game default is used.
 */
export function getActionBindings(profile, action, device, gameData) {
  const actionNode = findActionNode(profile, action);
  const allRebinds = actionNode
    ? Array.from(actionNode.children).filter((node) => node.tagName === 'rebind')
    : [];
  const selected = allRebinds
    .map((node, rawIndex) => ({ node, rawIndex, input: node.getAttribute('input') || '' }))
    .filter((entry) => inputBelongsToDevice(entry.input, device));

  if (selected.length > 0) {
    return selected.map(({ node, rawIndex, input }, slotIndex) => {
      const blank = !input.replace(/^(kb1_|gp1_|js\d+_)/i, '').trim();
      return {
        slotIndex,
        input,
        label: formatInputLabel(input, gameData),
        blank,
        // Empty overrides are never double-tap bindings, even when the source
        // action carries a legacy action-level double-tap attribute.
        doubleTap: !blank && (node.getAttribute('activationMode') === 'double_tap'
          || node.getAttribute('multiTap') === '2'
          || (!node.hasAttribute('activationMode') && !node.hasAttribute('multiTap')
            && (actionNode.getAttribute('activationMode') === 'double_tap' || action.activationMode === 'double_tap'))),
        rawIndex,
        isDefault: false,
      };
    });
  }

  return getDefaultBindings(action, device, gameData);
}

/** Read the defaultProfile-derived defaults for a device tab. */
function getDefaultBindings(action, device, gameData) {
  const defaults = action.defaults || {};
  const rawValues = [];
  const extraDoubleTapInputs = new Set();

  if (device === 'keyboard') {
    if (defaults.keyboard) rawValues.push(`kb1_${defaults.keyboard}`);
    if (defaults.mouse) rawValues.push(`kb1_${defaults.mouse}`);
  } else if (device === 'gamepad') {
    if (defaults.gamepad) rawValues.push(`gp1_${defaults.gamepad}`);
  } else if (device === 'joystick') {
    if (defaults.joystick) rawValues.push(`js1_${defaults.joystick}`);
  }

  // Some game versions expose extra default inputs in the CryXmlB source.
  for (const extra of action.extraDefaults || []) {
    let extraInput = null;
    if (device === 'keyboard' && ['keyboard', 'mouse'].includes(extra.device)) extraInput = `kb1_${extra.input}`;
    if (device === 'gamepad' && extra.device === 'gamepad') extraInput = `gp1_${extra.input}`;
    if (device === 'joystick' && extra.device === 'joystick') extraInput = `js1_${extra.input}`;
    if (extraInput !== null) {
      rawValues.push(extraInput);
      if (extra.activationMode === 'double_tap') extraDoubleTapInputs.add(extraInput);
    }
  }

  return rawValues.map((input, slotIndex) => ({
    slotIndex,
    input,
    label: formatInputLabel(input, gameData),
    blank: !input.replace(/^(kb1_|gp\d+_|js\d+_)/i, '').trim(),
    doubleTap: action.activationMode === 'double_tap' || extraDoubleTapInputs.has(input),
    rawIndex: null,
    isDefault: true,
  }));
}

/** Build the input attribute for a newly captured control. */
export function makeInputValue(device, control, joystickInstance = 1) {
  const clean = String(control || '').trim();
  if (device === 'keyboard') return clean ? `kb1_${clean}` : 'kb1_ ';
  if (device === 'gamepad') return clean ? `gp1_${clean}` : 'gp1_ ';
  const instance = Math.min(8, Math.max(1, Number(joystickInstance) || 1));
  return clean ? `js${instance}_${clean}` : `js${instance}_ `;
}

/**
 * Materialize a device's inherited defaults before changing one of them.
 * Star Citizen treats the first explicit rebind list as a full override, so
 * appending only one edited default would otherwise hide the other defaults.
 * Returns the raw child index corresponding to the requested default slot.
 */
export function materializeDefaultBindings(profile, action, device, bindings, selectedSlot = null) {
  const actionNode = findActionNode(profile, action);
  const existing = actionNode
    ? Array.from(actionNode.children).filter((node) => node.tagName === 'rebind' && inputBelongsToDevice(node.getAttribute('input'), device))
    : [];
  if (existing.length) {
    const allRebinds = Array.from(actionNode.children).filter((node) => node.tagName === 'rebind');
    const selected = bindings.find((binding) => binding.slotIndex === selectedSlot);
    if (!selected) return null;
    const matching = allRebinds.findIndex((node) => node.getAttribute('input') === selected.input);
    return matching >= 0 ? matching : null;
  }

  let actionMap = getActionMaps(profile).find((node) => node.getAttribute('name') === action.map);
  if (!actionMap) {
    actionMap = profile.ownerDocument.createElement('actionmap');
    actionMap.setAttribute('name', action.map);
    profile.appendChild(actionMap);
  }
  let targetAction = actionNode;
  if (!targetAction) {
    targetAction = profile.ownerDocument.createElement('action');
    targetAction.setAttribute('name', action.name);
    actionMap.appendChild(targetAction);
  }

  let selectedRawIndex = null;
  for (const binding of bindings) {
    const rebind = profile.ownerDocument.createElement('rebind');
    rebind.setAttribute('input', binding.input);
    if (binding.doubleTap) rebind.setAttribute('activationMode', 'double_tap');
    if (binding.slotIndex === selectedSlot) {
      selectedRawIndex = Array.from(targetAction.children).filter((node) => node.tagName === 'rebind').length;
    }
    targetAction.appendChild(rebind);
  }
  return selectedRawIndex;
}

/**
 * Add or update the single binding for one action/device pair. Existing
 * bindings for other devices are preserved; extra bindings for this device
 * are removed so the editor never creates ambiguous same-device assignments.
 */
export function setActionBinding(profile, action, device, rawIndex, input, doubleTap) {
  let actionMap = getActionMaps(profile).find((node) => node.getAttribute('name') === action.map);
  if (!actionMap) {
    actionMap = profile.ownerDocument.createElement('actionmap');
    actionMap.setAttribute('name', action.map);
    profile.appendChild(actionMap);
  }

  let actionNode = Array.from(actionMap.children).find((node) => node.tagName === 'action' && node.getAttribute('name') === action.name);
  if (!actionNode) {
    actionNode = profile.ownerDocument.createElement('action');
    actionNode.setAttribute('name', action.name);
    actionMap.appendChild(actionNode);
  }

  const rebindNodes = Array.from(actionNode.children).filter((node) => node.tagName === 'rebind');
  let target = null;

  if (rawIndex !== null && rawIndex !== undefined) {
    const candidate = rebindNodes[rawIndex];
    if (candidate && inputBelongsToDevice(candidate.getAttribute('input'), device)) target = candidate;
  }

  // Reuse the selected node when possible, then remove every other binding
  // belonging to this device. Keyboard, gamepad, and joystick stay independent.
  for (const node of rebindNodes) {
    if (!inputBelongsToDevice(node.getAttribute('input'), device)) continue;
    if (!target) target = node;
    else if (node !== target) actionNode.removeChild(node);
  }

  if (!target) {
    target = profile.ownerDocument.createElement('rebind');
    actionNode.appendChild(target);
  }

  target.setAttribute('input', input || `${DEVICE_PREFIXES[device] || 'kb1_'} `);
  if (doubleTap) {
    // Preserve the game's existing multiTap representation when it is already
    // used for this binding; otherwise use the activationMode representation.
    if (target.getAttribute('multiTap') === '2') {
      target.removeAttribute('activationMode');
    } else {
      target.setAttribute('activationMode', 'double_tap');
      target.removeAttribute('multiTap');
    }
  } else {
    if (action.activationMode === 'double_tap') {
      // Explicitly override a default double-tap action when the checkbox is
      // cleared; removing the attribute would otherwise inherit the default.
      target.setAttribute('activationMode', 'tap');
    } else if (target.getAttribute('activationMode') === 'double_tap') {
      target.removeAttribute('activationMode');
    }
    if (target.getAttribute('multiTap') === '2') target.removeAttribute('multiTap');
  }
}

/** Set the profile name shown by Star Citizen. */
export function setProfileName(profile, name) {
  profile.setAttribute('profileName', name);
}

/** Serialize the edited XML document. */
export function serializeActionMaps(document) {
  // Chromium's XMLSerializer may include the declaration itself. Strip any
  // serialized declaration before adding exactly one canonical declaration.
  const serialized = new XMLSerializer().serializeToString(document)
    .replace(/^\uFEFF/, '')
    .replace(/^\s*<\?xml\s+[^?]*\?>\s*/i, '');
  return `<?xml version="1.0" encoding="UTF-8"?>\n${serialized}`;
}

/**
 * Create a genuinely blank profile by explicitly overriding defaults for every
 * known action and every supported input device slot. Empty rebinds are the
 * same representation already present in the user's own actionmaps.xml.
 */
export function createEmptyProfile(sourceXml, gameData, profileName) {
  const parsed = parseActionMaps(sourceXml);
  const { profile } = parsed;
  setProfileName(profile, profileName);

  // One explicit empty override per input slot is needed because an absent
  // action or rebind normally falls back to the game's default binding.
  const joystickSlots = Array.from(profile.children)
    .filter((node) => node.tagName === 'options' && node.getAttribute('type') === 'joystick')
    .map((node) => Number(node.getAttribute('instance') || 1))
    .filter((instance) => Number.isInteger(instance) && instance >= 1 && instance <= 8);
  // Respect the device slots declared in the imported profile. If no joystick
  // slot is declared yet, instance 1 is the only safe assumption.
  const activeJoystickSlots = joystickSlots.length ? [...new Set(joystickSlots)] : [1];
  const blankInputs = ['kb1_', 'gp1_', ...activeJoystickSlots.map((instance) => `js${instance}_`)];
  const addBlankOverrides = (actionNode) => {
    for (const prefix of blankInputs) {
      const rebind = parsed.document.createElement('rebind');
      rebind.setAttribute('input', `${prefix} `);
      actionNode.appendChild(rebind);
    }
  };

  // Clear every action already in the imported file, including action IDs
  // unknown to the bundled game-data snapshot. This avoids leaving custom or
  // newer-version bindings active in a profile advertised as empty.
  for (const actionMap of getActionMaps(profile)) {
    for (const actionNode of Array.from(actionMap.children).filter((node) => node.tagName === 'action')) {
      for (const child of Array.from(actionNode.children)) {
        if (child.tagName === 'rebind') actionNode.removeChild(child);
      }
      addBlankOverrides(actionNode);
    }
  }

  // Add missing actions from the default catalogue so they also suppress
  // inherited game defaults in this new empty profile.
  for (const action of gameData.actions) {
    let actionMap = getActionMaps(profile).find((node) => node.getAttribute('name') === action.map);
    if (!actionMap) {
      actionMap = parsed.document.createElement('actionmap');
      actionMap.setAttribute('name', action.map);
      profile.appendChild(actionMap);
    }

    const actionExists = Array.from(actionMap.children)
      .some((node) => node.tagName === 'action' && node.getAttribute('name') === action.name);
    if (!actionExists) {
      const actionNode = parsed.document.createElement('action');
      actionNode.setAttribute('name', action.name);
      actionMap.appendChild(actionNode);
      addBlankOverrides(actionNode);
    }
  }

  return serializeActionMaps(parsed.document);
}

/** Return a concise label for the selected tab. */
export function getDeviceLabel(device) {
  return ({ keyboard: 'Keyboard & Mouse', gamepad: 'Gamepad', joystick: 'Joystick' })[device] || device;
}
