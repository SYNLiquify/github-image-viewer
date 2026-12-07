# GitHub Image Viewer

A lightweight, zero-dependency Chrome and Firefox extension that lets you view, zoom, pan, and cycle through GitHub repository images in a modal gallery without leaving your tab.

## Features

- **In-tab image gallery**: Click any README/Markdown image or image file in a GitHub repository file tree to open it in a full-viewport modal viewer.
- **Gallery navigation**: Cycle through all images on the page with arrow buttons, thumbnail strip, or keyboard shortcuts, with automatic neighbor preloading.
- **Smooth zoom & pan**: Scroll to zoom toward your cursor (up to 8×), double-click to toggle zoom, drag to pan with GPU-accelerated transforms, and click the zoom pill (or press `0`) to reset.
- **Preserves normal links**: Clicking a README badge or image that links to an external website or non-image page behaves normally.
- **Zero permissions & zero tracking**: Runs purely as a content script on `https://github.com/*` with no background script, no storage, and no data collection.

## Keyboard Shortcuts

| Key | Action |
| --- | --- |
| `←` / `→` | Previous / next image |
| `Home` / `End` | First / last image |
| `+` / `-` | Zoom in / zoom out |
| `0` | Reset zoom to 100% |
| `Esc` | Close viewer |

## Building from Source

Requires Node.js 18+.

```bash
# Build unpacked extensions to dist/chrome and dist/firefox
npm run build

# Build and package release ZIPs into dist/
npm run package
```

## Installation

### Chrome / Chromium

1. Run `npm run build` (or download and extract the Chrome release ZIP).
2. Open `chrome://extensions` and enable **Developer mode**.
3. Click **Load unpacked** and select `dist/chrome` (or the extracted folder containing `manifest.json`).

### Firefox

1. Run `npm run build` (or download and extract the Firefox release ZIP).
2. Open `about:debugging#/runtime/this-firefox`.
3. Click **Load Temporary Add-on** and select `dist/firefox/manifest.json`.
   - For permanent installation, submit the packaged ZIP (`npm run package`) to Mozilla Add-ons (AMO) for signing.

## Project Structure

```text
├── src/
│   ├── viewer.js       # Content script (gallery detection, modal, zoom/pan)
│   ├── viewer.css      # Modal and responsive styles
│   └── icons/          # Extension icons (16–128px)
├── manifests/
│   ├── chrome.json     # Chrome Manifest V3
│   └── firefox.json    # Firefox Manifest V3 (Gecko settings)
└── scripts/
    └── build.mjs       # Zero-dependency build & packaging script
```

## License

[MIT](LICENSE)
