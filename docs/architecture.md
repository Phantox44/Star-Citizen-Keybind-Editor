# Architecture and data model

## Process boundaries

The app has two Electron processes and one deliberately restricted bridge:

- `src/main.js` owns native dialogs, file reads/writes, backups, and the local profile store.
- `src/preload.js` exposes only the explicit IPC functions needed by the renderer.
- `src/renderer.js` owns UI state and rendering. It has no direct Node.js filesystem access.

Keep `contextIsolation: true`, `nodeIntegration: false`, and the sandbox enabled. Do not expose generic filesystem functions through the preload bridge.

## Game metadata

`data/game-data.json` is generated from the user's own game files. `tools/update-game-data.js` (run through `update-game-data.bat` or `update-game-data.sh`) reads the three source files straight from `Data.p4k` with `tools/lib/p4k.js`, or from an extracted folder, and passes them to `tools/build-game-data.js`. It also records the game version and lists added and removed actions. It contains:

- action map identifiers and localized names;
- action identifiers, labels, descriptions, and default bindings;
- key labels for keyboard, mouse, gamepad, and joystick controls;
- the game's activation-mode identifiers.

The metadata file is ignored by Git because it is derived from game files. A development copy is included in this handoff so the current build has real data available.

## Effective binding lookup

The game metadata describes defaults. `actionmaps.xml` describes overrides. For a given action and device:

1. If the config contains one or more `<rebind>` elements for that device, those are the effective values.
2. An explicit empty input such as `kb1_ ` means the binding was intentionally cleared and suppresses the default.
3. If there is no override for that device, the editor displays the default from `defaultProfile.xml`.

The current XML device prefixes observed in the supplied configuration are `kb1_`, `gp1_`, and `js1_`. Joystick identifiers can use instances 1–8.

## Editing

`src/lib/actionmaps.mjs` is the XML boundary. It locates the relevant `actionmap`, `action`, and `rebind` nodes and updates only the selected binding node. Other device bindings and unknown XML attributes/elements are retained.

The browser's `DOMParser` and `XMLSerializer` are used for parsing and serialization. Serialization may normalize whitespace and tag formatting; the semantic XML elements and unrelated attributes are retained. The app does not currently promise byte-for-byte preservation.

## Context and duplicate rules

The first implementation infers context from action-map identifiers:

- `spaceship_*` and `turret_*`: ship;
- `vehicle_*`: ground vehicle;
- `seat_general`: shared vehicle context, shown under both vehicle filters;
- remaining maps: on foot.

Two bindings count as duplicates only if their normalized input chord matches and their contexts can overlap. Modifier order is normalized, so `lshift+u` and `u+lshift` are treated as the same chord. Ship-only and ground-only bindings are not compared against one another.

This mapping is intentionally centralized in `getActionContext()` and `contextsOverlap()` so it can be corrected as game data changes.

## Empty profiles

An action absent from `actionmaps.xml` normally inherits its game default. Therefore, simply removing all action nodes would not create an empty profile. The initial implementation creates explicit empty `<rebind>` overrides for keyboard, gamepad, and each joystick instance declared by the imported profile (up to 8) for each known action.

This behavior is based on the empty `<rebind input="... "/>` entries present in the supplied user configuration. It still needs in-game validation before being treated as guaranteed across all Star Citizen versions.

## Saving

Before replacing an existing configuration, the main process copies it to a timestamped sibling backup. It writes the new XML to a temporary file and renames the temporary file into place. A new Save As destination is written without a backup if it did not exist; an existing destination is backed up first.

Do not remove the backup step or replace the atomic write with direct truncating writes.
