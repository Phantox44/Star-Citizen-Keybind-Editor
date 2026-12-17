# Star Citizen Keybind Editor

**An AI-assisted, community-oriented desktop editor for Star Citizen keybinding profiles.**

The project targets Linux and Windows 10/11 using Electron. It is not affiliated with Cloud Imperium Games or Roberts Space Industries.

> **Development status:** Early implementation. Treat this as a test build, not as a replacement for a verified backup. The editor creates a timestamped backup before overwriting an existing configuration file, but you should still keep your own backup outside the application.

## Current feature set

- Open an existing Star Citizen `actionmaps.xml` file.
- Browse the full action catalogue extracted from `defaultProfile.xml`.
- Separate Keyboard & Mouse, Gamepad, and Joystick views.
- Filter actions by on-foot, ground-vehicle, and ship context.
- Filter bound and unbound actions.
- Find duplicate bindings in overlapping gameplay contexts; duplicates are highlighted in orange.
- Search actions and bindings. Search highlights and scrolls to the matching action without replacing the full list with a search-results-only view.
- Inspect bindings on a two-dimensional keyboard map, with German QWERTZ and US QWERTY layouts.
- Edit keyboard and mouse bindings by pressing a key or mouse control, or by selecting a control manually.
- Edit gamepad and joystick bindings using the controls extracted from the game data. Joystick instance 1–8 can be selected.
- Toggle double-tap activation with a checkbox.
- Create named profiles by copying the active profile or starting with explicit empty overrides.
- Rename and delete locally saved profiles without deleting the original Star Citizen XML file.
- Import and export portable `.scprofile.json` files; plain `actionmaps.xml` files can also be imported as profiles.
- Keep profiles locally in the application's user-data folder.
- Detect the standard RSI Launcher installation location for the current operating system; manually select custom installation folders.
- Create a timestamped backup before saving over an existing configuration file.
- Preserve unrelated XML nodes and attributes when changing a binding.

## Requirements

- Node.js 20 or newer (recommended).
- npm.
- Linux or Windows 10/11.

## Run from source

```sh
npm install
npm start
```

## Install and build installers

### Linux

To install a prebuilt AppImage for the current user, place it in the project folder and run:

```sh
./install.sh
```

If no AppImage is present, the script attempts to build one from source first. It installs the AppImage under `~/.local/opt/` and creates a desktop-menu entry. Alternatively, build Linux AppImage and `.deb` packages with:

```sh
npm install
npm run dist:linux
```

### Windows 10/11

Run `build-windows.bat` from the extracted project folder, or run `npm install` followed by `npm run dist:windows`. This creates an NSIS setup executable and a portable executable in `release/`. The NSIS installer lets the user choose the installation directory and creates a desktop shortcut.

Build artifacts are written to `release/`. Linux and Windows packaging are also configured in `.github/workflows/build-release.yml`; the workflow builds each platform on its native GitHub Actions runner.

## Game data

The editor reads a generated `data/game-data.json` file. At startup it checks only the standard RSI Launcher installation location for the current operating system. It does not search Steam libraries or guess custom drive layouts. If the installation is elsewhere, use **Game folder** and select either the shared installation root or the desired `LIVE`/`PTU` channel folder. Choose **LIVE** or **PTU** explicitly in the Channel selector. **Load channel** reads the selected channel's existing keybindings; **Save to channel** writes the active profile to its existing profile file when that file belongs to the selected channel; otherwise it writes to that channel's default `USER/client/0/Profiles/default/actionmaps.xml`. Existing files receive a timestamped backup before replacement. The selected location and channel are remembered locally. **Open config** and **Save** remain available for manually chosen XML paths. This file is based on the user's own extracted Star Citizen data and is intentionally ignored by Git by default because it contains game-derived names and action metadata.

### Build or update the file

Close Star Citizen, then run the script for your system with the path to your `StarCitizen`, `LIVE`, or `PTU` folder. Run it again after a game patch that changes the controls.

Windows (you can also drag the game folder onto the file):

```bat
tools\update-game-data.bat "D:\path\to\StarCitizen"
```

Linux:

```sh
sh tools/update-game-data.sh "/path/to/StarCitizen"
```

Leave the path out to use the standard RSI Launcher location. Add `--channel PTU` for PTU. The script needs Node.js 22.15 or newer. It opens `Data.p4k` read-only, takes only the three files listed below, and keeps the existing `game-data.json` if anything fails.

### Build from files you extracted yourself

If the script cannot read the archive, extract the files with another tool. The generator `tools/build-game-data.js` expects this folder structure from an extraction of the user's own game files:

```text
extracted-folder/
└── Data/
    ├── Libs/Config/
    │   ├── defaultProfile.xml
    │   └── keybinding_localization.xml
    └── Localization/english/
        └── global.ini
```

Generate the data file with:

```sh
node tools/build-game-data.js /path/to/extracted-folder data/game-data.json
```

The generator supports CryXmlB binary XML files as extracted from the game archive. The application bundle used for this development handoff contains a local generated data file so it can be tested immediately. Do not commit or redistribute that file without checking the game's applicable terms and permissions.

## Configuration safety

- Opening a file does not modify it.
- Editing changes the in-memory profile and the application's local profile store only.
- Pressing **Save** writes to the selected configuration path.
- Before overwriting an existing file, the app creates a sibling backup named `actionmaps.xml.backup-<timestamp>`.
- The write uses a temporary file followed by an atomic rename.
- **Save As** creates a new file. If the destination already exists, it is backed up first.
- The editor updates only the relevant `<rebind>` node(s) for the action being edited; it does not replace the entire configuration with the default profile.

Keep a separate backup of your Star Citizen `actionmaps.xml` before testing. If a game update changes the XML format, stop and inspect the file before saving.

## Project structure

```text
src/
  main.js                 Electron main process and safe file operations
  preload.js              Narrow, context-isolated API for the renderer
  index.html              Application structure and dialogs
  renderer.js             UI state, rendering, event handling
  lib/actionmaps.mjs       XML parsing, binding lookup and safe XML edits
  styles/app.css          Application styling
data/
  game-data.json          Locally generated game action and key metadata
 tools/
  update-game-data.*      Builds or updates game-data.json from a game install
  build-game-data.js      CryXmlB and localization data generator
```

## Contribution notes

- Keep filesystem access in the Electron main process. Do not enable `nodeIntegration` in the renderer.
- Preserve unknown XML attributes and elements when editing profiles.
- Add tests for XML edge cases before changing the save pipeline.
- Do not silently rewrite unrelated action bindings.
- Keep UI labels separate from Star Citizen's internal action identifiers.
- Clearly document any assumptions about how Star Citizen interprets blank and duplicate rebind entries.

## AI disclosure

The initial implementation and documentation were generated with AI assistance. Human review, testing against multiple Star Citizen versions, and community contributions are expected before treating the editor as stable.

For implementation details, binding precedence, context classification, and save behavior, see [`docs/architecture.md`](docs/architecture.md). See [`docs/known-limitations.md`](docs/known-limitations.md) before using or publishing an early build.

## Appearance

The toolbar theme selector switches between the existing Blue appearance and a Dark charcoal theme. The selection is stored locally and restored on the next launch.
