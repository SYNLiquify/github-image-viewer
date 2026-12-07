(() => {
  'use strict';

  const MARKDOWN_IMAGE = 'main .markdown-body img';
  const FILE_LINK = [
    'main a[href][aria-label$=", (File)"]',
    'main .react-directory-truncate a[href*="/blob/"]',
    'main a.Link--primary[href*="/blob/"]',
  ].join(', ');
  const CANDIDATES = `${MARKDOWN_IMAGE}, ${FILE_LINK}`;
  const IMAGE_EXTENSION = /\.(?:avif|bmp|gif|ico|jpe?g|png|svg|webp)$/i;
  const RESERVED_PATHS = new Set([
    'about', 'account', 'codespaces', 'collections', 'contact', 'dashboard',
    'enterprise', 'events', 'explore', 'features', 'issues', 'login',
    'marketplace', 'new', 'notifications', 'orgs', 'pricing', 'pulls',
    'search', 'security', 'settings', 'signup', 'site', 'sponsors', 'stars',
    'team', 'topics', 'trending', 'users',
  ]);

  const MIN_SCALE = 1;
  const MAX_SCALE = 8;
  const DOUBLE_CLICK_SCALE = 2.5;
  const KEYBOARD_ZOOM_FACTOR = 1.35;
  const SWIPE_THRESHOLD_PX = 52;
  const DOUBLE_TAP_MS = 300;
  const DOUBLE_TAP_DISTANCE_PX = 28;

  let activeViewer;

  function parseHttpsUrl(value) {
    if (!value) return null;
    try {
      const url = new URL(value, location.href);
      return url.protocol === 'https:' ? url : null;
    } catch {
      return null;
    }
  }

  function fileName(url) {
    const name = url.pathname.split('/').at(-1) || '';
    try {
      return decodeURIComponent(name);
    } catch {
      return name;
    }
  }

  function getPageContext() {
    const metaSlug = document.querySelector('meta[name="octolytics-dimension-repository_nwo"]')?.content?.trim();
    if (metaSlug && /^[^/]+\/[^/]+$/.test(metaSlug)) {
      return {slug: metaSlug, owner: metaSlug.split('/')[0], repository: `/${metaSlug}`};
    }

    const segments = location.pathname.split('/').filter(Boolean);
    const first = segments[0];
    if (!first || RESERVED_PATHS.has(first.toLowerCase())) {
      return {slug: '', owner: 'GitHub', repository: null};
    }

    if (segments.length >= 2 && !segments[1].startsWith('.')) {
      const slug = `${segments[0]}/${segments[1]}`;
      return {slug, owner: segments[0], repository: `/${slug}`};
    }

    return {slug: first, owner: first, repository: null};
  }

  function isRepositoryFile(url, repository) {
    if (!repository || url?.origin !== location.origin || !IMAGE_EXTENSION.test(fileName(url))) {
      return false;
    }
    return url.pathname.toLowerCase().startsWith(`${repository.toLowerCase()}/blob/`);
  }

  function toRawUrl(url) {
    const raw = new URL(url.href);
    raw.pathname = raw.pathname.replace(/^(\/[^/]+\/[^/]+)\/blob\//i, '$1/raw/');
    raw.hash = '';
    raw.search = '';
    return raw;
  }

  function entryFor(element, repository) {
    if (!element.getClientRects().length || getComputedStyle(element).visibility !== 'visible') {
      return null;
    }

    if (element instanceof HTMLAnchorElement) {
      const href = parseHttpsUrl(element.href);
      if (isRepositoryFile(href, repository)) {
        return {src: toRawUrl(href), label: fileName(href)};
      }
      return null;
    }

    const src = parseHttpsUrl(element.currentSrc || element.src);
    if (!src || element.matches('.emoji, .g-emoji img') || src.hostname === 'github.githubassets.com') {
      return null;
    }

    const link = element.closest('a[href]');
    const href = link && parseHttpsUrl(link.href);
    const isRepoFile = isRepositoryFile(href, repository);
    const isGitHubBlobPage = href?.origin === location.origin && /^\/[^/]+\/[^/]+\/blob\//i.test(href.pathname);

    // Preserve README images that act as links to external pages or non-image GitHub pages.
    if (link && !isRepoFile
      && (!href || isGitHubBlobPage || (href.href !== src.href && !IMAGE_EXTENSION.test(fileName(href))))) {
      return null;
    }

    const fullSize = isRepoFile ? toRawUrl(href) : (href || src);
    const name = fileName(fullSize);
    const label = element.alt?.trim() || (IMAGE_EXTENSION.test(name) ? name : 'Image');
    return {src: fullSize, label};
  }

  function galleryKey({src}) {
    // Preserve signed URL query parameters so distinct signed assets don't collide.
    return src.origin + src.pathname + src.search;
  }

  function make(tag, className, text) {
    const element = document.createElement(tag);
    if (className) element.className = `ghiv-${className}`;
    if (text) element.textContent = text;
    return element;
  }

  function createButton(label, symbol, extraClass = '') {
    const control = make('button', extraClass ? `button ghiv-${extraClass}` : 'button', symbol);
    control.type = 'button';
    control.setAttribute('aria-label', label);
    control.title = label;
    return control;
  }

  function preloadAdjacent(entries, index) {
    if (entries.length < 2) return;
    const neighbors = new Set([
      (index - 1 + entries.length) % entries.length,
      (index + 1) % entries.length,
    ]);
    for (const i of neighbors) {
      const img = new Image();
      img.decoding = 'async';
      img.src = entries[i].src.href;
    }
  }

  function enableZoom(dialog, picture, getImage, onScaleChange, onSwipe) {
    let scale = MIN_SCALE;
    let x = 0;
    let y = 0;
    let baseWidth = 0;
    let baseHeight = 0;
    let drag = null;
    let swipe = null;
    let pinch = null;
    let lastTap = null;
    let suppressNextClick = false;
    const activePointers = new Map();

    function getIntrinsicSize(image) {
      if (image.naturalWidth > 0 && image.naturalHeight > 0) {
        return {width: image.naturalWidth, height: image.naturalHeight};
      }
      if (!baseWidth || !baseHeight) {
        const rect = image.getBoundingClientRect();
        if (rect.width > 0 && rect.height > 0) {
          baseWidth = rect.width;
          baseHeight = rect.height;
        }
      }
      return {width: baseWidth, height: baseHeight};
    }

    function applyTransform(image, nextX, nextY, sizeChanged) {
      const viewportWidth = picture.clientWidth;
      const viewportHeight = picture.clientHeight;
      const intrinsic = getIntrinsicSize(image);
      if (!intrinsic.width || !intrinsic.height || !viewportWidth || !viewportHeight) return;

      const fit = Math.min(1, viewportWidth / intrinsic.width, viewportHeight / intrinsic.height);
      const width = intrinsic.width * fit * scale;
      const height = intrinsic.height * fit * scale;
      const limitX = Math.max(0, (width - viewportWidth) / 2);
      const limitY = Math.max(0, (height - viewportHeight) / 2);

      x = scale === MIN_SCALE ? 0 : Math.max(-limitX, Math.min(limitX, nextX));
      y = scale === MIN_SCALE ? 0 : Math.max(-limitY, Math.min(limitY, nextY));

      const zoomed = scale > MIN_SCALE;
      if (sizeChanged) {
        image.style.width = zoomed ? `${width}px` : '';
        image.style.height = zoomed ? `${height}px` : '';
        image.classList.toggle('ghiv-zoomed', zoomed);
      }
      image.style.transform = zoomed ? `translate3d(${x}px, ${y}px, 0)` : '';
    }

    function setScale(nextScale, focusX = 0, focusY = 0) {
      const image = getImage();
      if (!image || image.hidden) return;
      const clamped = Math.max(MIN_SCALE, Math.min(MAX_SCALE, nextScale));
      if (Math.abs(clamped - scale) < 0.001) return;

      const ratio = clamped / scale;
      scale = clamped;
      applyTransform(image, focusX + (x - focusX) * ratio, focusY + (y - focusY) * ratio, true);
      onScaleChange(scale);
    }

    function toggleZoomAt(clientX, clientY) {
      if (scale > MIN_SCALE) {
        reset();
      } else {
        const view = picture.getBoundingClientRect();
        const focusX = clientX - view.left - view.width / 2;
        const focusY = clientY - view.top - view.height / 2;
        setScale(DOUBLE_CLICK_SCALE, focusX, focusY);
      }
    }

    function startPinch(image) {
      const [p1, p2] = [...activePointers.values()];
      const distance = Math.hypot(p2.x - p1.x, p2.y - p1.y);
      if (distance < 1) return;
      const view = picture.getBoundingClientRect();
      const midX = (p1.x + p2.x) / 2 - view.left - view.width / 2;
      const midY = (p1.y + p2.y) / 2 - view.top - view.height / 2;
      pinch = {
        image,
        startDistance: distance,
        startScale: scale,
        startX: x,
        startY: y,
        startMidX: midX,
        startMidY: midY,
      };
      drag = null;
      swipe = null;
      image.classList.remove('ghiv-dragging');
    }

    function reset() {
      for (const pointerId of activePointers.keys()) {
        if (picture.hasPointerCapture(pointerId)) {
          picture.releasePointerCapture(pointerId);
        }
      }
      activePointers.clear();
      drag = null;
      swipe = null;
      pinch = null;
      lastTap = null;
      suppressNextClick = false;
      scale = MIN_SCALE;
      x = 0;
      y = 0;
      baseWidth = 0;
      baseHeight = 0;
      const image = getImage();
      if (image) {
        image.style.width = '';
        image.style.height = '';
        image.style.transform = '';
        image.classList.remove('ghiv-zoomed', 'ghiv-dragging');
      }
      onScaleChange(scale);
    }

    const resize = new ResizeObserver(() => {
      const image = getImage();
      if (scale > MIN_SCALE && image && !image.hidden) {
        applyTransform(image, x, y, true);
      }
    });
    resize.observe(picture);
    dialog.addEventListener('close', () => resize.disconnect(), {once: true});

    dialog.addEventListener('wheel', event => {
      const image = getImage();
      if (!image || image.hidden || event.ctrlKey || event.metaKey || !event.deltaY) return;
      event.preventDefault();
      if (drag || pinch) return;

      const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? picture.clientHeight : 1;
      const nextScale = scale * Math.exp((-event.deltaY * unit) / 500);
      const view = picture.getBoundingClientRect();
      const cursorX = event.clientX - view.left - view.width / 2;
      const cursorY = event.clientY - view.top - view.height / 2;
      setScale(nextScale, cursorX, cursorY);
    }, {passive: false});

    picture.addEventListener('dblclick', event => {
      const image = getImage();
      if (!image || event.target !== image || image.hidden) return;
      toggleZoomAt(event.clientX, event.clientY);
    });

    picture.addEventListener('pointerdown', event => {
      const image = getImage();
      if (!image || image.hidden) return;
      if (event.pointerType === 'mouse' && event.button !== 0) return;

      const isTouch = event.pointerType === 'touch';
      if (!isTouch && (event.target !== image || scale === MIN_SCALE)) return;

      activePointers.set(event.pointerId, {x: event.clientX, y: event.clientY});
      try {
        picture.setPointerCapture(event.pointerId);
      } catch {
        // Ignore capture failures on synthetic events.
      }

      if (activePointers.size === 2) {
        startPinch(image);
        return;
      }

      if (activePointers.size === 1) {
        if (scale > MIN_SCALE) {
          image.classList.add('ghiv-dragging');
          drag = {
            id: event.pointerId,
            image,
            startX: event.clientX,
            startY: event.clientY,
            offsetX: event.clientX - x,
            offsetY: event.clientY - y,
            moved: false,
            isTouch,
          };
        } else if (isTouch) {
          swipe = {
            id: event.pointerId,
            startX: event.clientX,
            startY: event.clientY,
            lastX: event.clientX,
            lastY: event.clientY,
            moved: false,
            onImage: event.target === image,
          };
        }
      }
    });

    picture.addEventListener('pointermove', event => {
      if (!activePointers.has(event.pointerId)) return;
      activePointers.set(event.pointerId, {x: event.clientX, y: event.clientY});

      if (pinch && activePointers.size >= 2) {
        const [p1, p2] = [...activePointers.values()];
        const distance = Math.hypot(p2.x - p1.x, p2.y - p1.y);
        if (distance < 1) return;

        const view = picture.getBoundingClientRect();
        const midX = (p1.x + p2.x) / 2 - view.left - view.width / 2;
        const midY = (p1.y + p2.y) / 2 - view.top - view.height / 2;
        const nextScale = Math.max(MIN_SCALE, Math.min(MAX_SCALE, pinch.startScale * (distance / pinch.startDistance)));
        const ratio = nextScale / pinch.startScale;
        const nextX = midX + (pinch.startX - pinch.startMidX) * ratio;
        const nextY = midY + (pinch.startY - pinch.startMidY) * ratio;

        scale = nextScale;
        applyTransform(pinch.image, nextX, nextY, true);
        onScaleChange(scale);
        suppressNextClick = true;
        return;
      }

      if (drag && event.pointerId === drag.id) {
        if (!drag.moved && Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY) > 3) {
          drag.moved = true;
        }
        applyTransform(drag.image, event.clientX - drag.offsetX, event.clientY - drag.offsetY, false);
        return;
      }

      if (swipe && event.pointerId === swipe.id) {
        swipe.lastX = event.clientX;
        swipe.lastY = event.clientY;
        if (!swipe.moved && Math.hypot(event.clientX - swipe.startX, event.clientY - swipe.startY) > 10) {
          swipe.moved = true;
        }
      }
    });

    function finishPointer(event) {
      if (!activePointers.has(event.pointerId)) return;
      activePointers.delete(event.pointerId);

      if (pinch) {
        suppressNextClick = true;
        if (activePointers.size < 2) {
          pinch = null;
          if (activePointers.size === 1 && scale > MIN_SCALE) {
            const [[remainingId, point]] = [...activePointers.entries()];
            const image = getImage();
            if (image) {
              image.classList.add('ghiv-dragging');
              drag = {
                id: remainingId,
                image,
                startX: point.x,
                startY: point.y,
                offsetX: point.x - x,
                offsetY: point.y - y,
                moved: true,
                isTouch: true,
              };
            }
          }
        }
        return;
      }

      if (drag && drag.id === event.pointerId) {
        const wasMoved = drag.moved;
        const isTouch = drag.isTouch;
        drag.image.classList.remove('ghiv-dragging');
        drag = null;

        if (wasMoved) {
          suppressNextClick = true;
        } else if (isTouch) {
          const now = Date.now();
          if (lastTap && now - lastTap.time < DOUBLE_TAP_MS
            && Math.hypot(event.clientX - lastTap.x, event.clientY - lastTap.y) < DOUBLE_TAP_DISTANCE_PX) {
            lastTap = null;
            suppressNextClick = true;
            toggleZoomAt(event.clientX, event.clientY);
          } else {
            lastTap = {time: now, x: event.clientX, y: event.clientY};
          }
        }
        return;
      }

      if (swipe && swipe.id === event.pointerId) {
        const dx = swipe.lastX - swipe.startX;
        const dy = swipe.lastY - swipe.startY;
        const wasMoved = swipe.moved;
        const onImage = swipe.onImage;
        swipe = null;

        if (Math.abs(dx) >= SWIPE_THRESHOLD_PX && Math.abs(dx) > Math.abs(dy) * 1.4) {
          suppressNextClick = true;
          lastTap = null;
          onSwipe(dx < 0 ? 1 : -1);
        } else if (!wasMoved && onImage) {
          const now = Date.now();
          if (lastTap && now - lastTap.time < DOUBLE_TAP_MS
            && Math.hypot(event.clientX - lastTap.x, event.clientY - lastTap.y) < DOUBLE_TAP_DISTANCE_PX) {
            lastTap = null;
            suppressNextClick = true;
            toggleZoomAt(event.clientX, event.clientY);
          } else {
            lastTap = {time: now, x: event.clientX, y: event.clientY};
          }
        }
      }
    }

    picture.addEventListener('pointerup', finishPointer);
    picture.addEventListener('pointercancel', finishPointer);
    picture.addEventListener('lostpointercapture', finishPointer);

    return {
      reset,
      zoomBy: factor => setScale(scale * factor),
      consumeSuppressedClick: () => {
        if (!suppressNextClick) return false;
        suppressNextClick = false;
        return true;
      },
    };
  }

  function openViewer(entries, startIndex, trigger, context) {
    let index = startIndex;
    const dialog = make('dialog', 'dialog');
    dialog.setAttribute('aria-label', 'GitHub image viewer');

    const bar = make('header', 'bar');
    const identity = make('div', 'identity');
    const owner = context.owner || 'GitHub';
    const avatar = make('img', 'avatar');
    avatar.alt = '';
    avatar.decoding = 'async';
    const accountId = document.querySelector('meta[name="octolytics-dimension-user_id"]')?.content;
    avatar.src = /^\d+$/.test(accountId || '')
      ? `https://avatars.githubusercontent.com/u/${accountId}?s=80`
      : `https://github.com/${encodeURIComponent(owner)}.png?size=80`;
    avatar.addEventListener('error', () => {
      avatar.replaceWith(make('span', 'initial', (owner[0] || '?').toUpperCase()));
    }, {once: true});

    const details = make('div', 'details');
    const caption = make('div', 'caption');
    caption.setAttribute('aria-live', 'polite');
    const name = make('span', 'name');
    const counter = make('span', 'counter');
    caption.append(name, counter);
    details.append(make('strong', 'owner', context.slug || owner), caption);
    identity.append(avatar, details);

    const actions = make('div', 'actions');
    const zoomPill = createButton('Reset zoom (0)', '100%', 'zoom-pill');
    zoomPill.hidden = true;

    const openOriginal = make('a', 'button ghiv-link', '↗');
    openOriginal.target = '_blank';
    openOriginal.rel = 'noopener noreferrer';
    openOriginal.setAttribute('aria-label', 'Open original image in new tab');
    openOriginal.title = 'Open original image in new tab';

    const close = createButton('Close viewer (Esc)', '×');
    close.autofocus = true;
    actions.append(zoomPill, openOriginal, close);
    bar.append(identity, actions);

    const stage = make('div', 'stage');
    const picture = make('div', 'picture');
    const status = make('span', 'status');
    status.setAttribute('role', 'status');
    const previous = createButton('Previous image (Left arrow)', '‹', 'nav');
    const next = createButton('Next image (Right arrow)', '›', 'nav');
    previous.hidden = next.hidden = entries.length < 2;
    stage.append(previous, picture, next);

    const strip = make('nav', 'strip');
    strip.setAttribute('aria-label', 'Gallery thumbnails');
    strip.hidden = entries.length < 2;
    const thumbs = entries.map((entry, position) => {
      const thumb = createButton(`Image ${position + 1}: ${entry.label}`, '');
      const preview = make('img', 'thumb');
      preview.loading = 'lazy';
      preview.decoding = 'async';
      preview.alt = '';
      preview.addEventListener('error', () => {
        preview.replaceWith(make('span', 'thumb-fallback', '?'));
      }, {once: true});
      preview.src = entry.src.href;
      thumb.append(preview);
      thumb.addEventListener('click', () => show(position));
      strip.append(thumb);
      return thumb;
    });

    let currentThumb;
    let image;
    const zoom = enableZoom(
      dialog,
      picture,
      () => image,
      currentScale => {
        const zoomed = currentScale > MIN_SCALE;
        zoomPill.hidden = !zoomed;
        if (zoomed) {
          zoomPill.textContent = `${Math.round(currentScale * 100)}%`;
        }
      },
      direction => {
        if (entries.length > 1) show(index + direction);
      },
    );

    function show(targetIndex) {
      zoom.reset();
      index = ((targetIndex % entries.length) + entries.length) % entries.length;
      const entry = entries[index];

      currentThumb?.removeAttribute('aria-current');
      currentThumb = thumbs[index];
      currentThumb.setAttribute('aria-current', 'true');
      if (!strip.hidden) {
        currentThumb.scrollIntoView({block: 'nearest', inline: 'center'});
      }

      name.textContent = entry.label;
      name.title = entry.label;
      counter.textContent = entries.length > 1 ? `${index + 1} / ${entries.length}` : '';
      openOriginal.href = entry.src.href;

      const pending = make('img', 'image');
      image = pending;
      pending.alt = entry.label;
      pending.draggable = false;
      pending.decoding = 'async';
      pending.hidden = true;

      const reveal = () => {
        if (image !== pending) return;
        pending.hidden = false;
        status.hidden = true;
      };

      pending.addEventListener('load', reveal, {once: true});
      pending.addEventListener('error', () => {
        if (image === pending) {
          status.textContent = 'This image could not be loaded.';
          status.hidden = false;
        }
      }, {once: true});

      status.textContent = 'Loading image…';
      status.hidden = false;
      picture.replaceChildren(pending, status);
      pending.src = entry.src.href;

      if (pending.complete && pending.naturalWidth > 0) {
        reveal();
      }
      preloadAdjacent(entries, index);
    }

    zoomPill.addEventListener('click', () => zoom.reset());
    close.addEventListener('click', () => dialog.close());
    previous.addEventListener('click', () => show(index - 1));
    next.addEventListener('click', () => show(index + 1));

    dialog.addEventListener('keydown', event => {
      if (event.ctrlKey || event.altKey || event.metaKey) return;

      if (entries.length > 1) {
        if (event.key === 'ArrowLeft') {
          event.preventDefault();
          event.stopPropagation();
          show(index - 1);
          return;
        }
        if (event.key === 'ArrowRight') {
          event.preventDefault();
          event.stopPropagation();
          show(index + 1);
          return;
        }
        if (event.key === 'Home') {
          event.preventDefault();
          event.stopPropagation();
          show(0);
          return;
        }
        if (event.key === 'End') {
          event.preventDefault();
          event.stopPropagation();
          show(entries.length - 1);
          return;
        }
      }

      if (event.key === '+' || event.key === '=') {
        event.preventDefault();
        zoom.zoomBy(KEYBOARD_ZOOM_FACTOR);
      } else if (event.key === '-' || event.key === '_') {
        event.preventDefault();
        zoom.zoomBy(1 / KEYBOARD_ZOOM_FACTOR);
      } else if (event.key === '0') {
        event.preventDefault();
        zoom.reset();
      }
    });

    dialog.addEventListener('click', event => {
      if (zoom.consumeSuppressedClick()) return;
      if (!event.target.closest('button, a, .ghiv-image, .ghiv-bar, .ghiv-strip')) {
        dialog.close();
      }
    });

    dialog.addEventListener('close', () => {
      zoom.reset();
      dialog.remove();
      if (activeViewer === dialog) {
        activeViewer = undefined;
        if (trigger?.isConnected) trigger.focus({preventScroll: true});
      }
    });

    dialog.append(bar, stage, strip);
    document.body.append(dialog);
    dialog.showModal();
    activeViewer = dialog;
    show(startIndex);
  }

  // Resolve the gallery at click time so GitHub's Turbo navigation and lazy content work seamlessly.
  window.addEventListener('click', event => {
    if (activeViewer?.open || event.defaultPrevented || event.button !== 0
      || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey
      || !(event.target instanceof Element)) {
      return;
    }

    const image = event.target.closest(MARKDOWN_IMAGE)
      || event.target.closest('picture')?.querySelector(MARKDOWN_IMAGE);
    const clicked = image || event.target.closest(FILE_LINK);
    if (!clicked) return;

    const context = getPageContext();
    const selected = entryFor(clicked, context.repository);
    if (!selected) return;

    const entries = new Map();
    for (const element of document.querySelectorAll(CANDIDATES)) {
      const entry = entryFor(element, context.repository);
      if (entry && !entries.has(galleryKey(entry))) {
        entries.set(galleryKey(entry), entry);
      }
    }

    const key = galleryKey(selected);
    if (!entries.has(key)) {
      entries.set(key, selected);
    }
    const index = [...entries.keys()].indexOf(key);
    const trigger = clicked.closest('a[href]') || clicked;

    event.preventDefault();
    event.stopImmediatePropagation();
    openViewer([...entries.values()], index, trigger, context);
  }, {capture: true});

  function closeViewer() {
    if (activeViewer?.open) activeViewer.close();
  }

  document.addEventListener('turbo:before-render', closeViewer);
  window.addEventListener('popstate', closeViewer);
})();
