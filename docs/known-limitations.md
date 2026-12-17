# Known limitations before a public release

This is an early implementation. The following items need real-world testing and/or follow-up work:

1. **No live gamepad/joystick capture yet.** Gamepad and joystick bindings can be edited by choosing a control from the game's extracted control list. Keyboard and mouse input can be captured directly.
2. **Empty-profile behavior needs in-game validation.** The app writes explicit empty rebind entries because missing entries inherit game defaults, and this matches empty entries in the supplied configuration. Confirm the result in Star Citizen before relying on an empty profile.
3. **Context classification follows the supplied game metadata.** Known developer-only maps (including `debug`) are hidden from the normal action list. Newly introduced or renamed maps may need classification updates.
4. **XML formatting is not byte-preserved.** The browser XML serializer can normalize whitespace and empty-element formatting. Unknown elements and attributes are retained, but the file is not guaranteed to remain byte-for-byte identical outside edited bindings.
5. **The keyboard map is a first version.** It provides German QWERTZ and US QWERTY layouts, shows the actions assigned to each physical key, and supports searching for another action to add to that key. Some special inputs such as HMD axes do not correspond to a physical keycap.
6. **Game-version compatibility is not automatic.** Regenerate `data/game-data.json` from the installed game after major updates and compare the resulting catalogue before using the editor on a newer version.
7. **No in-game integration test has been completed.** The XML backup/save logic has automated filesystem tests, but binding edits still need testing against a disposable copy of a real configuration and then in Star Citizen.

Do not treat the first release as stable until these points have been tested and documented.

8. **Binding changes need real-profile validation.** Inherited defaults are materialized as explicit entries before an individual default binding is edited, so other defaults for that action should remain visible. This behavior still needs testing against a disposable copy of a real configuration.
