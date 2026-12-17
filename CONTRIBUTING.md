# Contributing

Thanks for considering a contribution.

## Before changing code

1. Read the root `README.md`, especially the configuration-safety section.
2. Reproduce the issue using a copy of an `actionmaps.xml` file, never the only live copy.
3. Keep the original file and the edited output so XML changes can be compared.

## Development principles

- Prefer small, isolated changes.
- Comment non-obvious logic and XML-format assumptions.
- Preserve unknown XML attributes, child elements, and device bindings.
- Never overwrite a configuration without making a backup first.
- Do not add broad filesystem access to the renderer process.
- Do not commit `data/game-data.json` unless redistribution has been reviewed.

## Checks

```sh
npm run check
npm start
```

Before submitting a change to the save pipeline, test it with a copy of a real configuration and verify that unrelated bindings remain unchanged.
