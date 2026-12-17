import test from 'node:test';
import assert from 'node:assert/strict';
import {
  formatInputLabel,
  getActionContext,
  inputBelongsToDevice,
  makeInputValue,
  normalizeInput,
  serializeActionMaps,
} from '../src/lib/actionmaps.mjs';

const smallGameData = {
  keys: {
    keyboard: {
      lalt: { short: 'L-Alt', label: 'Left Alt' },
      y: { label: 'Y' },
    },
    control_pad: { a: { label: 'A Button' } },
    joystick2: { x: { label: 'X Axis' } },
  },
};

test('modifier order is normalized for duplicate detection', () => {
  assert.equal(normalizeInput('kb1_u+lshift'), 'kb1_lshift+u');
  assert.equal(normalizeInput('kb1_lshift+u'), 'kb1_lshift+u');
  assert.equal(normalizeInput('gp1_b+a'), 'gp1_b+a');
});

test('input identifiers are created for the selected device and joystick slot', () => {
  assert.equal(makeInputValue('keyboard', 'lalt+y'), 'kb1_lalt+y');
  assert.equal(makeInputValue('gamepad', 'a'), 'gp1_a');
  assert.equal(makeInputValue('joystick', 'x', 2), 'js2_x');
  assert.equal(makeInputValue('joystick', '', 9), 'js8_ ');
});

test('device tabs recognize the prefixes used in the supplied XML', () => {
  assert.equal(inputBelongsToDevice('kb1_lalt+y', 'keyboard'), true);
  assert.equal(inputBelongsToDevice('gp1_a', 'gamepad'), true);
  assert.equal(inputBelongsToDevice('js2_x', 'joystick'), true);
  assert.equal(inputBelongsToDevice('gp1_a', 'keyboard'), false);
});

test('localized input labels are resolved with readable fallbacks', () => {
  assert.equal(formatInputLabel('kb1_lalt+y', smallGameData), 'L-Alt + Y');
  assert.equal(formatInputLabel('gp1_a', smallGameData), 'A Button');
  assert.equal(formatInputLabel('js2_x', smallGameData), 'J2 · X Axis');
  assert.equal(formatInputLabel('kb1_ ', smallGameData), 'Unbound');
});

test('action maps are classified into gameplay contexts without treating unknown maps as on-foot', () => {
  const gameData = { maps: [
    { id: 'spaceship_movement', category: 'FLIGHT' },
    { id: 'vehicle_driver', category: 'Vehicle' },
    { id: 'player', category: 'ON FOOT' },
    { id: 'debug', category: null },
  ] };
  assert.equal(getActionContext({ map: 'spaceship_movement' }, gameData), 'ship');
  assert.equal(getActionContext({ map: 'vehicle_driver' }, gameData), 'ground');
  assert.equal(getActionContext({ map: 'seat_general' }, gameData), 'vehicle');
  assert.equal(getActionContext({ map: 'vehicle_mfd' }, gameData), 'vehicle');
  assert.equal(getActionContext({ map: 'player' }, gameData), 'on-foot');
  assert.equal(getActionContext({ map: 'debug' }, gameData), 'other');
});

test('serialization emits exactly one XML declaration at the start', () => {
  const original = globalThis.XMLSerializer;
  globalThis.XMLSerializer = class { serializeToString() { return '<?xml version="1.0"?><ActionMaps />'; } };
  try {
    const xml = serializeActionMaps({});
    assert.equal((xml.match(/<\?xml/g) || []).length, 1);
    assert.match(xml, /^<\?xml/);
    assert.match(xml, /<ActionMaps/);
  } finally {
    if (original === undefined) delete globalThis.XMLSerializer;
    else globalThis.XMLSerializer = original;
  }
});

class FakeElement {
  constructor(tagName, ownerDocument = null) {
    this.tagName = tagName;
    this.ownerDocument = ownerDocument || this;
    this.children = [];
    this.attributes = new Map();
  }
  appendChild(node) { node.ownerDocument = this.ownerDocument; this.children.push(node); return node; }
  removeChild(node) { this.children.splice(this.children.indexOf(node), 1); return node; }
  getAttribute(name) { return this.attributes.get(name) ?? null; }
  setAttribute(name, value) { this.attributes.set(name, String(value)); }
  hasAttribute(name) { return this.attributes.has(name); }
  createElement(tagName) { return new FakeElement(tagName, this); }
}

function makeFakeProfile() {
  const document = new FakeElement('#document');
  const profile = document.createElement('ActionProfiles');
  document.appendChild(profile);
  const map = document.createElement('actionmap');
  map.setAttribute('name', 'player');
  profile.appendChild(map);
  const action = document.createElement('action');
  action.setAttribute('name', 'v_test');
  map.appendChild(action);
  return { profile, action };
}

test('setting a binding enforces one binding per action/device and preserves other devices', async () => {
  const { setActionBinding } = await import('../src/lib/actionmaps.mjs');
  const { profile, action } = makeFakeProfile();
  for (const input of ['kb1_w', 'kb1_e', 'gp1_a']) {
    const rebind = profile.ownerDocument.createElement('rebind');
    rebind.setAttribute('input', input);
    action.appendChild(rebind);
  }

  setActionBinding(profile, { map: 'player', name: 'v_test' }, 'keyboard', null, 'kb1_q', false);
  const inputs = action.children.map((node) => node.getAttribute('input'));
  assert.deepEqual(inputs.sort(), ['gp1_a', 'kb1_q']);
});

test('blank overrides do not inherit double-tap from the action', async () => {
  const { getActionBindings } = await import('../src/lib/actionmaps.mjs');
  const { profile, action } = makeFakeProfile();
  action.setAttribute('activationMode', 'double_tap');
  const blank = profile.ownerDocument.createElement('rebind');
  blank.setAttribute('input', 'kb1_ ');
  action.appendChild(blank);
  const bindings = getActionBindings(profile, { map: 'player', name: 'v_test', activationMode: 'double_tap' }, 'keyboard', smallGameData);
  assert.equal(bindings.length, 1);
  assert.equal(bindings[0].blank, true);
  assert.equal(bindings[0].doubleTap, false);
});
