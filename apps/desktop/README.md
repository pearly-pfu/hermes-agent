# Hermes Desktop Release Notes

This desktop app packages Hermes into a Claude-style workspace with:
- live Hermes chat
- session history browsing
- resource explorer for Obsidian, n8n, Apify, plans, and skills
- Windows installer packaging via electron-builder + NSIS

## Development

```bash
npm install
npm run dev
```

## Production build

```bash
npm run build
npm run pack
```

## Windows installer build

```bash
npm run dist:win
```

Notes:
- Best run on Windows for the smoothest NSIS installer output.
- On Linux/WSL, Windows builds may require extra tooling such as Wine.
- App icon is sourced from `build/icon.ico`.

## Current artifact locations

- unpacked builds: `release/`
- installer outputs: `release/*.exe` when Windows packaging succeeds
