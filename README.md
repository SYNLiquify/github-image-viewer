<p align="center">
  <img src="assets/logo.png" alt="GitHub Image Viewer logo" width="128" />
</p>

<h1 align="center">GitHub Image Viewer</h1>

<p align="center">
  A lightweight, zero-dependency Chrome, Firefox, and <strong>Firefox for Android</strong> extension that lets you view, zoom, pan, and cycle through GitHub repository images in a modal gallery without leaving your tab.
</p>

<p align="center">
  <a href="https://github.com/SYNLiquify/github-image-viewer/releases/download/v1.5.0/GitHub-Image-Viewer-Chrome-1.5.0.crx">
    <img src="assets/badge-chrome.png" alt="Get it for Chrome" height="60" />
  </a>
  &nbsp;&nbsp;
  <a href="https://github.com/SYNLiquify/github-image-viewer/releases/download/v1.5.0/GitHub-Image-Viewer-Firefox-1.5.0.xpi">
    <img src="assets/badge-firefox.png" alt="Get it for Firefox" height="60" />
  </a>
</p>

## Features

- **In-tab image gallery**: Tap or click any README/Markdown image or image file in a GitHub repository file tree to open it in a full-viewport modal viewer.
- **Desktop & Android touch gestures**:
  - **Desktop**: Scroll to zoom toward your cursor (up to 8×), double-click to toggle zoom, drag to pan, and use keyboard shortcuts.
  - **Firefox for Android / Touch**: Two-finger pinch-to-zoom & pan, double-tap to zoom, swipe left/right to switch images, and safe-area-aware touch controls.
- **Gallery navigation**: Cycle through all images on the page with arrows, swipe gestures, thumbnail strip, or keyboard shortcuts, with automatic neighbor preloading.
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

## Installation

Grab the latest builds from the [Releases](https://github.com/SYNLiquify/github-image-viewer/releases/latest) page (`.crx`, `.xpi`, and `.zip` packages are all provided).

### Firefox (Desktop & Android)

The Firefox package includes `gecko_android` support and works on both desktop and Android:

- **Firefox for Android**:
  - Install the signed `.xpi` via **Settings → About Firefox** (tap the logo 5× to enable debug menu) → **Install extension from file**, or install directly from AMO once signed.
  - On Firefox Nightly / Fennec / IronFox / Waterfox Android, you can also install the `.xpi` directly from file.
- **Firefox Desktop (`.xpi`)**: Open `GitHub-Image-Viewer-Firefox-1.5.0.xpi` in Firefox (requires AMO signing for release Firefox, or `xpinstall.signatures.required = false` on Developer Edition / Nightly / forks).
- **Firefox Desktop (Temporary Add-on / `.zip`)**: Extract `GitHub-Image-Viewer-Firefox-1.5.0.zip`, open `about:debugging#/runtime/this-firefox`, click **Load Temporary Add-on**, and select `manifest.json`.

### Chrome / Chromium

- **CRX package**: Download `GitHub-Image-Viewer-Chrome-1.5.0.crx`, open `chrome://extensions`, enable **Developer mode**, and drag-and-drop the `.crx` file onto the page.
- **Unpacked / ZIP**: Extract `GitHub-Image-Viewer-Chrome-1.5.0.zip` (or run `npm run build`), open `chrome://extensions`, enable **Developer mode**, click **Load unpacked**, and select the folder containing `manifest.json`.

## Building from Source

Requires Node.js 18+.

```bash
# Build unpacked extensions to dist/chrome and dist/firefox
npm run build

# Build and package release .zip, .crx, and .xpi files into dist/
npm run package
```

## Project Structure

```text
├── assets/             # README download badges
├── src/
│   ├── viewer.js       # Content script (gallery detection, modal, zoom/pan, touch gestures)
│   ├── viewer.css      # Modal, touch, and responsive styles
│   └── icons/          # Extension icons (16–128px)
├── manifests/
│   ├── chrome.json     # Chrome Manifest V3
│   └── firefox.json    # Firefox Desktop & Android Manifest V3 (gecko + gecko_android)
└── scripts/
    └── build.mjs       # Zero-dependency build & packaging script (.zip, .crx, .xpi)
```

## License

[MIT](LICENSE)
