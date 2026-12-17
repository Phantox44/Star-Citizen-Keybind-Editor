#!/usr/bin/env node
// Builds game-data.json from files YOU extracted from your own Star Citizen Data.p4k.
// Usage: node tools/build-game-data.js <path-to-extracted-Data-parent-folder> [output.json]
// Example: node tools/build-game-data.js ~/sc-data game-data.json
//
// Needs (relative to the folder you pass in):
//   Data/Libs/Config/defaultProfile.xml
//   Data/Libs/Config/keybinding_localization.xml
//   Data/Localization/english/global.ini   (the full file or a trimmed one)

'use strict';
const fs = require('fs');
const path = require('path');

// ---------- CryXmlB (CryEngine binary XML) decoder ----------
function parseCryXml(buf) {
  if (buf.slice(0, 7).toString('latin1') !== 'CryXmlB') {
    throw new Error('Not a CryXmlB file (expected the binary XML that unp4k extracts).');
  }
  const u32 = (o) => buf.readUInt32LE(o);
  const nodeOff = u32(12), nodeCnt = u32(16);
  const attrOff = u32(20), attrCnt = u32(24);
  const childOff = u32(28), childCnt = u32(32);
  const strOff = u32(36);

  const str = (o) => {
    const start = strOff + o;
    return buf.toString('utf8', start, buf.indexOf(0, start));
  };

  const attrs = new Array(attrCnt);
  for (let i = 0; i < attrCnt; i++) {
    attrs[i] = [str(u32(attrOff + i * 8)), str(u32(attrOff + i * 8 + 4))];
  }
  const childIdx = new Array(childCnt);
  for (let i = 0; i < childCnt; i++) childIdx[i] = u32(childOff + i * 4);

  const nodes = new Array(nodeCnt);
  for (let i = 0; i < nodeCnt; i++) {
    const o = nodeOff + i * 28;
    nodes[i] = {
      tag: str(u32(o)),
      content: str(u32(o + 4)),
      ac: buf.readUInt16LE(o + 8),
      cc: buf.readUInt16LE(o + 10),
      fa: u32(o + 16),
      fc: u32(o + 20),
      built: null,
    };
  }
  const build = (i) => {
    const n = nodes[i];
    if (n.built) return n.built;
    const el = { tag: n.tag, attrs: {}, children: [], text: n.content };
    for (let a = n.fa; a < n.fa + n.ac; a++) el.attrs[attrs[a][0]] = attrs[a][1];
    for (let c = n.fc; c < n.fc + n.cc; c++) el.children.push(build(childIdx[c]));
    n.built = el;
    return el;
  };
  return build(0);
}

// ---------- global.ini ----------
function loadLabels(file) {
  const map = new Map();
  const text = fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '');
  for (const line of text.split(/\r?\n/)) {
    const eq = line.indexOf('=');
    if (eq < 1) continue;
    const key = line.slice(0, eq).split(',')[0].trim().toLowerCase();
    map.set(key, line.slice(eq + 1));
  }
  return map;
}

// ---------- main ----------
function main() {
  const root = process.argv[2];
  const out = process.argv[3] || 'game-data.json';
  if (!root) {
    console.error('Usage: node tools/build-game-data.js <extracted-folder> [output.json]');
    process.exit(1);
  }
  const p = (...s) => path.join(root, ...s);
  const files = {
    profile: p('Data', 'Libs', 'Config', 'defaultProfile.xml'),
    keys: p('Data', 'Libs', 'Config', 'keybinding_localization.xml'),
    ini: p('Data', 'Localization', 'english', 'global.ini'),
  };
  for (const [k, f] of Object.entries(files)) {
    if (!fs.existsSync(f)) {
      console.error(`Missing ${k} file: ${f}`);
      process.exit(1);
    }
  }

  const labels = loadLabels(files.ini);
  let unresolved = 0;
  const L = (ref) => {
    if (!ref) return null;
    if (!ref.startsWith('@')) return ref;
    const v = labels.get(ref.slice(1).toLowerCase());
    if (v === undefined || v === '') { unresolved++; return null; }
    return v;
  };
  const clean = (v) => (v === undefined || v.trim() === '' ? '' : v.trim());

  const profile = parseCryXml(fs.readFileSync(files.profile));
  const keyDoc = parseCryXml(fs.readFileSync(files.keys));

  const maps = [];
  const actions = [];
  for (const am of profile.children.filter((c) => c.tag === 'actionmap')) {
    const mapId = am.attrs.name;
    maps.push({
      id: mapId,
      label: L(am.attrs.UILabel || am.attrs.UILable),
      category: L(am.attrs.UICategory),
      actionCount: am.children.filter((c) => c.tag === 'action').length,
    });
    for (const a of am.children.filter((c) => c.tag === 'action')) {
      const extra = [];
      for (const c of a.children) {
        if (['keyboard', 'mouse', 'gamepad', 'joystick'].includes(c.tag) && c.attrs.input !== undefined) {
          extra.push({ device: c.tag, input: clean(c.attrs.input), activationMode: c.attrs.activationMode || null });
        }
      }
      actions.push({
        id: `${mapId}/${a.attrs.name}`,
        map: mapId,
        name: a.attrs.name,
        label: L(a.attrs.UILabel),
        description: L(a.attrs.UIDescription),
        activationMode: a.attrs.activationMode || a.attrs.ActivationMode || a.attrs.activationmode || null,
        defaults: {
          keyboard: clean(a.attrs.keyboard),
          mouse: clean(a.attrs.mouse),
          gamepad: clean(a.attrs.gamepad),
          joystick: clean(a.attrs.joystick),
        },
        extraDefaults: extra,
      });
    }
  }

  const keys = {};
  for (const dev of keyDoc.children.filter((c) => c.tag === 'device')) {
    keys[dev.attrs.name] = {};
    for (const k of dev.children.filter((c) => c.tag === 'Key')) {
      keys[dev.attrs.name][k.attrs.name] = {
        label: L(k.attrs.localizationString),
        short: L(k.attrs.shortLocString),
      };
    }
  }

  const activationModes = (profile.children.find((c) => c.tag === 'ActivationModes') || { children: [] })
    .children.map((c) => c.attrs.name);

  const data = {
    generatedAt: new Date().toISOString(),
    language: 'english',
    maps,
    actions,
    keys,
    activationModes,
  };
  fs.writeFileSync(out, JSON.stringify(data, null, 1));
  console.log(`Wrote ${out}`);
  console.log(`  action groups: ${maps.length}`);
  console.log(`  actions:       ${actions.length}`);
  console.log(`  key devices:   ${Object.keys(keys).join(', ')}`);
  console.log(`  labels missing (fall back to internal names): ${unresolved}`);
}

main();
