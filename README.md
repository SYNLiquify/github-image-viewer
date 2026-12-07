# GitHub Image Viewer

A lightweight, zero-dependency Chrome and Firefox extension that lets you view, zoom, pan, and cycle through GitHub repository images in a modal gallery without leaving your tab.

<p align="center">
  <a href="https://github.com/SYNLiquify/github-image-viewer/releases/download/v1.4.0/GitHub-Image-Viewer-Chrome-1.4.0.crx">
    <img src="assets/badge-chrome.svg" alt="Get it for Chrome" height="60" />
  </a>
  &nbsp;&nbsp;
  <a href="https://github.com/SYNLiquify/github-image-viewer/releases/download/v1.4.0/GitHub-Image-Viewer-Firefox-1.4.0.xpi">
    <img src="assets/badge-firefox.svg" alt="Get it for Firefox" height="60" />
  </a>
</p>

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

## Installation

Grab the latest builds from the [Releases](https://github.com/SYNLiquify/github-image-viewer/releases/latest) page (`.crx`, `.xpi`, and `.zip` packages are all provided).

### Chrome / Chromium

- **CRX package**: Download `GitHub-Image-Viewer-Chrome-1.4.0.crx`, open `chrome://extensions`, enable **Developer mode**, and drag-and-drop the `.crx` file onto the page.
- **Unpacked / ZIP**: Download and extract `GitHub-Image-Viewer-Chrome-1.4.0.zip` (or run `npm run build`), open `chrome://extensions`, enable **Developer mode**, click **Load unpacked**, and select the folder containing `manifest.json`.

### Firefox

- **XPI package**: Download `GitHub-Image-Viewer-Firefox-1.4.0.xpi` and open it in Firefox (requires Firefox Developer Edition / Nightly / forks with `xpinstall.signatures.required` set to `false` until signed on AMO).
- **Temporary Add-on / ZIP**: Download and extract `GitHub-Image-Viewer-Firefox-1.4.0.zip` (or run `npm run build`), open `about:debugging#/runtime/this-firefox`, click **Load Temporary Add-on**, and select `manifest.json`.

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
│   ├── viewer.js       # Content script (gallery detection, modal, zoom/pan)
│   ├── viewer.css      # Modal and responsive styles
│   └── icons/          # Extension icons (16–128px)
├── manifests/
│   ├── chrome.json     # Chrome Manifest V3
│   └── firefox.json    # Firefox Manifest V3 (Gecko settings)
└── scripts/
    └── build.mjs       # Zero-dependency build & packaging script (.zip, .crx, .xpi)
```

## License

[MIT](LICENSE)
