# Changelog

## Unreleased

- Added `tools/update-game-data.bat` (Windows) and `tools/update-game-data.sh` (Linux) to build or update `data/game-data.json` straight from the game's `Data.p4k`. The archive is opened read-only, only three files are read, the game must be closed, and the existing file is kept if anything fails. The script records the game version and lists added and removed actions.
- **Open config** works again: it called a main-process handler that did not exist.
- Error messages now say what went wrong and what to do, without Electron's "Error invoking remote method" prefix. This covers missing game data, missing, locked or damaged files, a full disk, a wrong game folder, and damaged imports.
- After a failed startup, the editor no longer lets you choose a game folder or change channel, which could overwrite your saved profiles with an empty list.

## 0.3.1

- Removed all Steam-specific discovery and all hard-coded custom-drive paths. Automatic discovery now checks only the standard RSI Launcher install location for the current operating system.
- Added an explicit LIVE/PTU selector. The selected channel is stored separately from the installation root, and selecting a channel never silently falls back to the other one.
- Added **Load channel** and **Save to channel** actions. Loading reads the selected channel's own `actionmaps.xml`; saving writes to that channel's default profile and creates a timestamped backup before replacing an existing file.
- Manual selection accepts either the shared installation root or a direct LIVE/PTU channel folder. Selecting a channel folder automatically selects that channel.
- Older saved install paths are intentionally not reused automatically because 0.3.0 could have discovered custom locations through broad heuristics. Users with a non-default installation must select it once again with **Game folder**.

## 0.3.0

- Added local profile rename and delete controls. Deleting a profile only removes it from the editor's local library; it never deletes the associated game file.
- Added portable JSON profile export/import and direct `actionmaps.xml` import.
- Added automatic Star Citizen installation discovery for common RSI Launcher paths.
- Added manual game-folder selection with support for selecting the install root or a channel directory.
- Remembered the selected game folder and automatically opened the discovered actionmaps file when present.
- Added a Linux per-user AppImage installer script, Windows build script, and native-platform GitHub Actions packaging workflow.


## 0.2.1
- Removed the unused application-version IPC method from the main and preload processes; the renderer never called it.
- Removed a redundant inspector-button margin rule that was superseded by the more specific keyboard-inspector rule.
- Reviewed renderer, main-process, preload, and stylesheet references for leftover code from earlier iterations. No other unreferenced renderer functions or obsolete UI blocks were found; dynamic keyboard classes and cache state are used at runtime.
- Added/retained explanatory comments around security boundaries, profile persistence, input capture, caching, and theme application where they clarify non-obvious behavior.

## 0.2.0
- Added a persistent theme selector with the existing Blue appearance and a new Dark theme. The Dark theme uses `#222222` as its darkest base surface and applies coordinated colors across the editor, keyboard map, controls, and dialogs.

## 0.1.9
- Fixed keyboard capture for AltGr combinations when Chromium reports the pressed letter as the dead-key value `Dead`; letter bindings now fall back to the physical key code (for example, `R-Alt + J` is captured as `R-Alt + J`).

## 0.1.8
- Made numpad keys scale together in width and height with the keyboard map, preserving their proportions as the panel is resized. Tall numpad keys continue spanning two rows.
- Vertically and horizontally centered the “+ Add action” label inside its button.

## 0.1.7
- Improved fallback action names by removing internal `v_`, `ui_`, and `i_` prefixes and humanizing camelCase identifiers. Existing localized labels remain preferred.
- Hide the manual “Or select a control” dropdown when opening the binding editor from the left-hand action list for keyboard assignments.


- Reduced the keyboard assignment inspector minimum height to 100 px and its default height to 160 px.
- Made the keyboard map scale its main key rows to the available panel width.
- Allowed navigation and numpad clusters to wrap onto subsequent lines when horizontal space is limited.
- Kept the mouse buttons and wheel controls in the keyboard map below the keyboard clusters.

# Changelog

## 0.1.4

- Increased the keyboard assignment inspector's default and minimum height so the Add action control remains visible; the inspector can be resized vertically.
- Added a draggable divider to resize the keyboard panel horizontally; keyboard keys and clusters scale with the available width.
- Removed the browser's redundant search-field clear affordance while retaining the permanent clear button.
- Changed action search to match query words only at the beginning of words, preventing matches such as “light” inside “flight”.
- Made action names in the keyboard inspector clickable; they expand the relevant action category and scroll the main list to that action.


## 0.1.3

- Added per-action double-tap checkboxes directly to the keyboard-key assignment inspector.
- Changed keyboard/mouse capture to require explicitly arming the capture area, preventing ordinary typing while editing from changing a binding.
- Added hover tooltips to keyboard and mouse controls showing their assigned actions.
- Added right-click clearing for action bindings in the main list and keyboard-key inspector.
- Added right-click clearing of every action assigned to a physical keyboard or mouse control.

## 0.1.2
- Keyboard-map Add action now assigns the selected action directly to the inspected key; it no longer enters key-capture mode.
- Preserve folded action categories when the list rerenders.
- Enforce one binding per action and input-device tab while preserving bindings on other device tabs.
- Hide explicit unbound XML placeholders in the action list and show the Add control when no binding exists.
- Blank overrides no longer inherit double-tap state from action-level defaults.


## 0.1.1

- Fixed XML serialization so a generated profile contains exactly one XML declaration.
- Corrected gameplay context classification using the categories in the extracted Star Citizen game data.
- Hid developer/engine-only action maps, including `debug`, from the normal action list.
- Changed the keyboard map inspector to support adding an action through a searchable picker.
- Added per-binding double-tap checkboxes to the action list.
- Preserved other inherited default bindings when one default binding is edited or an additional binding is added.

## 0.1.0

- Initial Electron implementation.


## 0.1.5

- Restored the `+ Add action` control for selected unassigned keyboard keys and kept it visible at the bottom of the inspector.
- Increased the assignment inspector's default and minimum height from 190 px to 380 px.
- Added a dedicated draggable horizontal divider between the keyboard map and assignment inspector.
- Reworked the keyboard layout so the main keyboard keeps a stable key-row proportion, while the navigation cluster and numpad sit to its right instead of being pushed below or stretching the main keyboard.
- The keyboard map can scroll horizontally when the available panel width is too small for the full, proportionally laid-out keyboard.
