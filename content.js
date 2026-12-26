(() => {
  if (window.__mobbinUnlockerLoaded) return;
  window.__mobbinUnlockerLoaded = true;

  const MAX_CONCURRENCY = 3;
  const CACHE_PREFIX = 'mobbinUnlocker:v1:';
  const CACHE_TTL = 6 * 60 * 60 * 1000;
  const UUID_RE = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;

  const state = {
    href: '',
    route: null,
    appName: '',
    appTagline: '',
    appIcon: '',
    platform: '',
    screens: [],
    screenMeta: new Map(),
    screenTags: new Map(),
    selected: new Set(),
    selectMode: false,
    lastSelectedIdx: null,
    cache: new Map(),
    inflight: new Map(),
    appLoading: false,
    appError: null,
    appLoadedKey: null,
    launcherHidden: false,
    overlayOpen: false,
    lightboxIndex: null,
    gridDensity: 'm',
    currentLbUrl: null,
    loadedCount: 0,
    concurrency: 0,
    queue: [],
    prefetchEpoch: 0,
    observer: null,
    inlineObserver: null,
    keyHandler: null,
    lastFocus: null
  };

  const FONT_LINK_ID = 'mobbin-unlocker-fonts';

  const CSS = `
    :host {
      --ground: #0a0a0a;
      --surface: #141414;
      --surface-2: #181818;
      --surface-hover: #242424;
      --line: rgba(255, 255, 255, 0.08);
      --line-strong: rgba(255, 255, 255, 0.16);
      --ink: #f4f4f5;
      --ink-soft: #9a9a9d;
      --ink-muted: #6b6b6f;
      --accent: #ffffff;
      --sans: 'Inter', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
      --mono: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace;
      --ease: cubic-bezier(.2, .8, .2, 1);
      all: initial;
      font-family: var(--sans);
    }
    *, *::before, *::after { box-sizing: border-box; }
    button, a { font-family: var(--sans); }
    :focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
    .mono { font-family: var(--mono); font-variant-numeric: tabular-nums; }

    /* ---------- FAB ---------- */
    .fab {
      position: fixed; right: 22px; bottom: 22px; z-index: 2147483646;
      display: inline-flex; align-items: center; gap: 8px;
      height: 40px; padding: 0 16px; border-radius: 9999px;
      background: var(--accent); color: var(--ground);
      border: 1px solid rgba(255,255,255,.2);
      font: 600 13px/1 var(--sans); letter-spacing: -0.01em;
      cursor: pointer;
      transition: transform 140ms var(--ease), opacity 160ms var(--ease), background 140ms var(--ease);
      opacity: 1; pointer-events: auto;
    }
    .fab:hover { background: #e8e8ea; transform: translateY(-1px); }
    .fab:active { transform: scale(0.96); }
    .fab.is-hidden { opacity: 0; pointer-events: none; transform: translateY(8px) scale(0.95); }
    .fab svg { width: 14px; height: 14px; flex: none; }
    .fab .count {
      background: var(--ground); color: var(--ink);
      font: 500 10.5px/1 var(--mono); font-variant-numeric: tabular-nums;
      padding: 4px 7px; border-radius: 9999px;
    }
    .fab .count[hidden] { display: none; }

    /* ---------- Center Unlock Popup Overlay ---------- */
    .launcher {
      position: fixed; inset: 0; z-index: 2147483646;
      display: grid; place-items: center; padding: 20px;
      background: rgba(5, 5, 5, 0.84);
    }
    .launcher.is-hidden { display: none; }
    .modal {
      width: 100%; max-width: 340px;
      background: #171719;
      border: 1px solid rgba(255, 255, 255, 0.08);
      border-radius: 20px;
      padding: 26px 24px 22px;
      display: flex; flex-direction: column; align-items: flex-start; text-align: left;
      color: var(--ink);
      box-shadow: 0 24px 64px rgba(0, 0, 0, 0.65);
      animation: popIn 220ms var(--ease) both;
    }
    @keyframes popIn {
      from { opacity: 0; transform: translateY(10px) scale(0.97); }
      to { opacity: 1; transform: translateY(0) scale(1); }
    }
    .l-hdr-row { display: flex; align-items: center; gap: 12px; width: 100%; }
    .l-icon {
      width: 42px; height: 42px; flex: none; border-radius: 11px;
      background: #242428; border: 1px solid rgba(255, 255, 255, 0.14);
      display: grid; place-items: center; overflow: hidden;
      font: 600 17px/1 var(--sans); color: var(--ink);
    }
    .l-icon img { width: 100%; height: 100%; object-fit: cover; display: block; }
    .l-title-wrap { display: flex; flex-direction: column; gap: 3px; min-width: 0; flex: 1; }
    .l-title-line { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
    .l-title {
      font: 600 20px/1.15 var(--sans); letter-spacing: -0.025em; color: var(--ink);
      white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 195px;
    }
    .l-pill {
      padding: 3px 9px; border-radius: 9999px;
      border: 1px solid rgba(255, 255, 255, 0.24);
      font: 500 11px/1.2 var(--sans); color: var(--ink);
    }
    .l-pill[hidden] { display: none; }
    .l-sub {
      font: 400 12.5px/1.35 var(--sans); color: var(--ink-soft);
      white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
    }
    .l-sub.error { color: #fca5a5; }
    .l-stat-row { margin-top: 18px; display: flex; align-items: center; gap: 10px; }
    .l-stat-num {
      font: 600 28px/1 var(--sans); letter-spacing: -0.03em;
      font-variant-numeric: tabular-nums; color: var(--ink);
    }
    .l-stat-meta {
      display: flex; flex-direction: column;
      font: 400 11.5px/1.3 var(--sans); color: var(--ink-soft);
    }
    .icon-btn {
      width: 26px; height: 26px; flex: none;
      border-radius: 9999px; border: 1px solid var(--line);
      background: var(--surface-2); color: var(--ink-soft);
      display: grid; place-items: center;
      font: 400 16px/1 var(--sans); cursor: pointer; padding: 0;
      transition: color 120ms, border-color 120ms, background 120ms;
    }
    .icon-btn:hover { color: var(--ink); border-color: var(--line-strong); background: var(--surface-hover); }
    .l-actions { width: 100%; margin-top: 18px; display: flex; flex-direction: column; gap: 8px; }
    .btn {
      width: 100%; border-radius: 9999px; padding: 0 16px;
      font: 600 13.5px/1 var(--sans); letter-spacing: -0.01em;
      cursor: pointer; display: inline-flex; align-items: center; justify-content: center;
      text-decoration: none; white-space: nowrap;
      transition: transform 120ms var(--ease), background 140ms, border-color 140ms, color 140ms;
    }
    .btn:active { transform: scale(0.97); }
    .btn[disabled] { opacity: .55; cursor: default; }
    .btn-primary { height: 42px; background: var(--accent); color: var(--ground); border: 0; font-weight: 600; }
    .btn-primary:not([disabled]):hover { background: #e8e8ea; }
    .btn-ghost {
      height: 36px; background: transparent; color: var(--ink-soft);
      border: 1px solid transparent; font-weight: 500; font-size: 12.5px;
    }
    .btn-ghost:hover { background: rgba(255, 255, 255, 0.05); color: var(--ink); }

    /* ---------- Gallery overlay ---------- */
    .overlay {
      position: fixed; inset: 0; z-index: 2147483647; display: none;
      flex-direction: column; background: rgba(5, 5, 5, .97);
      color: var(--ink); font: 400 13px/1.45 var(--sans);
    }
    .overlay.open { display: flex; animation: fadeIn 180ms var(--ease); }
    .ov-hdr {
      flex: none; display: flex; align-items: center; justify-content: space-between; gap: 10px;
      padding: 11px 14px; border-bottom: 1px solid var(--line); background: var(--ground);
    }
    .ov-title-wrap { display: flex; align-items: baseline; gap: 8px; min-width: 0; }
    .ov-title { font-size: 14px; font-weight: 600; letter-spacing: -0.02em; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .ov-sub { font-family: var(--sans); font-variant-numeric: tabular-nums; font-size: 11px; color: var(--ink-muted); white-space: nowrap; }
    .ov-acts { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
    .density-group {
      display: inline-flex; align-items: center; padding: 2px;
      background: var(--surface-2); border: 1px solid var(--line); border-radius: 9999px;
    }
    .density-btn {
      border: 0; background: transparent; color: var(--ink-soft);
      font: 500 10.5px/1 var(--sans); padding: 4px 8px; border-radius: 9999px;
      cursor: pointer; transition: background 120ms, color 120ms;
    }
    .density-btn:hover { color: var(--ink); }
    .density-btn.active { background: var(--accent); color: var(--ground); font-weight: 600; }
    .ghost {
      display: inline-flex; align-items: center; gap: 6px;
      background: var(--surface-2); border: 1px solid var(--line); color: var(--ink);
      border-radius: 9999px; padding: 6px 11px;
      font: 500 11px/1 var(--sans); text-decoration: none; cursor: pointer;
      transition: border-color 120ms, background 120ms;
    }
    .ghost:hover { border-color: var(--line-strong); background: var(--surface-hover); }
    .ghost.active { background: var(--accent); color: var(--ground); border-color: var(--accent); font-weight: 600; }
    .ghost[hidden] { display: none; }
    .ov-body {
      flex: 1; overflow: auto; padding: 14px 28px 40px; position: relative;
      scrollbar-color: #3f3f46 transparent; overscroll-behavior: contain; overflow-anchor: none;
    }
    .ov-hero {
      text-align: center; padding: 28px 16px 26px;
      display: flex; flex-direction: column; align-items: center; gap: 8px;
    }
    .ov-hero[hidden] { display: none; }
    .ov-hero h2 { margin: 0; font: 600 24px/30px var(--sans); letter-spacing: -0.025em; color: var(--ink); }
    .ov-hero p { margin: 0; font: 400 13px/18px var(--sans); letter-spacing: -0.01em; color: var(--ink-soft); }
    .ov-hero p b { color: var(--ink); font-weight: 600; }
    .ov-hero-pill {
      margin-top: 4px; height: 30px; padding: 0 14px; border-radius: 9999px;
      background: var(--accent); color: var(--ground);
      font: 600 12px/30px var(--sans); letter-spacing: -0.01em;
    }
    .grid {
      max-width: 1560px; margin: 0 auto;
      display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); gap: 18px;
    }
    .grid.density-s { grid-template-columns: repeat(9, minmax(0, 1fr)); gap: 12px; }
    .grid.density-m { grid-template-columns: repeat(7, minmax(0, 1fr)); gap: 18px; }
    .grid.density-l { grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 22px; }
    .grid.is-web.density-s { grid-template-columns: repeat(4, minmax(0, 1fr)); }
    .grid.is-web.density-m { grid-template-columns: repeat(3, minmax(0, 1fr)); }
    .grid.is-web.density-l { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    @media (max-width: 1320px) {
      .grid, .grid.density-m { grid-template-columns: repeat(5, minmax(0, 1fr)); }
      .grid.density-s { grid-template-columns: repeat(7, minmax(0, 1fr)); }
      .grid.density-l { grid-template-columns: repeat(4, minmax(0, 1fr)); }
    }
    @media (max-width: 900px) {
      .grid, .grid.density-m { grid-template-columns: repeat(3, minmax(0, 1fr)); }
      .grid.density-s { grid-template-columns: repeat(4, minmax(0, 1fr)); }
      .grid.density-l { grid-template-columns: repeat(2, minmax(0, 1fr)); }
      .grid.is-web.density-s, .grid.is-web.density-m { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    }
    .card {
      position: relative; aspect-ratio: 1179 / 2556; border-radius: 16px;
      border: 1px solid rgba(255, 255, 255, 0.12); background: var(--surface);
      overflow: hidden; cursor: pointer; padding: 0; width: 100%;
      transition: transform 150ms var(--ease), border-color 150ms var(--ease);
      text-align: left; contain: layout style paint;
      content-visibility: auto; contain-intrinsic-size: auto 430px;
    }
    .grid.is-web .card { aspect-ratio: 16 / 10; contain-intrinsic-size: auto 220px; }
    .card:hover { border-color: rgba(255, 255, 255, .28); transform: translateY(-2px); }
    .card:active { transform: scale(0.985); }
    .card img.shot {
      position: absolute; inset: 0; width: 100%; height: 100%;
      object-fit: cover; object-position: top; background: var(--surface);
      opacity: 0; transition: opacity 220ms var(--ease); z-index: 1;
    }
    .card img.shot.loaded { opacity: 1; }
    .card img.blur-ph {
      position: absolute; inset: 0; width: 100%; height: 100%;
      object-fit: cover; object-position: top;
      opacity: .35;
      pointer-events: none; z-index: 0;
    }
    .card .ph {
      position: absolute; inset: 0;
      background: #161618;
      display: flex; align-items: center; justify-content: center;
      color: var(--ink-muted); font: 500 11px/1 var(--sans);
    }
    .card.is-loading .ph {
      animation: pulseSoft 1.2s ease-in-out infinite;
    }
    .card.is-loading .ph::after {
      content: 'Loading…';
    }
    @keyframes pulseSoft {
      0%, 100% { opacity: 0.55; }
      50% { opacity: 1; }
    }
    .card .ph.hide { display: none; }
    .card .num {
      position: absolute; top: 8px; left: 8px; z-index: 2;
      padding: 2px 6px; border-radius: 6px;
      background: rgba(10, 10, 10, .82); border: 1px solid rgba(255, 255, 255, .14);
      font: 500 10px/1.15 var(--sans); font-variant-numeric: tabular-nums; color: #fff;
      opacity: 0; transition: opacity 140ms var(--ease);
      pointer-events: none;
    }
    .card:hover .num, .card:focus-visible .num { opacity: 1; }
    .card.is-selected { border-color: var(--accent); box-shadow: 0 0 0 2px var(--accent); }
    .card-check {
      position: absolute; top: 8px; right: 8px; z-index: 4;
      width: 22px; height: 22px; border-radius: 9999px;
      border: 1.5px solid rgba(255, 255, 255, .45);
      background: rgba(10, 10, 10, .75); color: transparent;
      display: grid; place-items: center; pointer-events: none;
      opacity: 0; transition: opacity 140ms var(--ease), background 120ms, border-color 120ms;
    }
    .grid.is-selecting .card-check, .card.is-selected .card-check { opacity: 1; }
    .card.is-selected .card-check { background: var(--accent); border-color: var(--accent); color: var(--ground); }
    .card-check svg { width: 12px; height: 12px; }
    .grid.is-selecting .card-acts { display: none; }
    .card-acts {
      position: absolute; top: 5px; right: 5px; z-index: 3;
      display: flex; align-items: center; gap: 4px;
      opacity: 0; transition: opacity 140ms var(--ease);
    }
    .card:hover .card-acts, .card:focus-within .card-acts { opacity: 1; }
    .card-act {
      width: 24px; height: 24px; border-radius: 6px;
      border: 1px solid rgba(255, 255, 255, .16);
      background: rgba(10, 10, 10, .82); color: var(--ink);
      display: grid; place-items: center; cursor: pointer; padding: 0;
      transition: background 120ms, border-color 120ms, color 120ms;
    }
    .card-act:hover { background: var(--accent); color: var(--ground); border-color: var(--accent); }
    .card-act.ok { background: #22c55e; color: #052e16; border-color: #22c55e; }
    .card-act svg { width: 12px; height: 12px; pointer-events: none; }
    .card .retry-flag {
      position: absolute; top: 5px; right: 5px; z-index: 2;
      width: 18px; height: 18px; border-radius: 9999px;
      background: rgba(10, 10, 10, .8); border: 1px solid rgba(255, 255, 255, .14);
      display: grid; place-items: center; color: #fca5a5; font-size: 11px;
    }
    .card.err { border-color: rgba(239, 68, 68, .28); background: rgba(239, 68, 68, .07); }
    .card .err {
      position: absolute; inset: 0; z-index: 3;
      display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 5px;
      padding: 8px; text-align: center;
      color: #fca5a5; background: rgba(239, 68, 68, .06);
    }
    .card .err .err-txt { font: 500 10.5px/1.3 var(--sans); }
    .card .err .err-sub { font: 400 9.5px/1.3 var(--sans); color: var(--ink-muted); }

    .center {
      min-height: 45vh; display: flex; flex-direction: column; align-items: center; justify-content: center;
      gap: 9px; text-align: center; color: var(--ink-soft); font-size: 12px;
    }
    .center .zero { font: 500 12px/1 var(--mono); color: var(--ink-muted); }
    .spin {
      width: 18px; height: 18px; border-radius: 9999px;
      border: 2px solid rgba(255, 255, 255, .15); border-top-color: #fff;
      animation: spin .8s linear infinite;
    }
    .err-box {
      max-width: 420px; margin: 44px auto; padding: 22px 18px;
      display: flex; flex-direction: column; align-items: center; gap: 8px; text-align: center;
      border: 1px solid rgba(239, 68, 68, .28); background: rgba(239, 68, 68, .07);
      border-radius: 12px; color: #fca5a5; font-size: 12px;
    }
    .err-box .err-txt { font-weight: 600; }
    .err-box .err-sub { color: var(--ink-soft); font-size: 11px; }
    .btn.is-busy, .ghost.is-busy, .card-act.is-busy { opacity: .75; pointer-events: none; cursor: progress; }
    .mini-spin {
      width: 11px; height: 11px; flex: none; border-radius: 9999px;
      border: 1.8px solid currentColor; border-top-color: transparent;
      display: inline-block; animation: spin .7s linear infinite;
    }
    .btn-w {
      margin-top: 4px; background: #fff; color: var(--ground); border: 0;
      border-radius: 9999px; padding: 8px 15px;
      font: 600 12px/1 var(--sans); cursor: pointer;
    }
    .btn-w:hover { background: #e8e8ea; }

    /* ---------- Lightbox ---------- */
    .lb {
      position: fixed; inset: 0; z-index: 2147483647; display: none;
      flex-direction: column; background: var(--ground);
      color: var(--ink); font: 400 13px/1.45 var(--sans);
    }
    .lb.open { display: flex; animation: fadeIn 180ms var(--ease); }
    .lb-top {
      flex: none; display: flex; align-items: center; justify-content: space-between; gap: 8px;
      padding: 10px 14px; border-bottom: 1px solid var(--line); background: var(--ground);
    }
    .lb-meta { display: flex; align-items: center; gap: 8px; min-width: 0; font-size: 12px; }
    .lb-meta b { font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .lb-cnt { font-family: var(--mono); font-size: 11px; color: var(--ink-muted); font-variant-numeric: tabular-nums; white-space: nowrap; }
    .lb-acts { display: flex; align-items: center; gap: 6px; flex: none; }
    .lb-stage {
      flex: 1; min-height: 0; display: flex; align-items: center; justify-content: center;
      gap: 20px; padding: 14px 20px; overflow: hidden;
    }
    .lb-frame {
      height: 100%; max-height: 100%; display: flex; align-items: center; justify-content: center;
      min-width: 0; flex: 0 1 auto; position: relative; z-index: 2;
    }
    .lb-frame img {
      max-width: min(100%, 680px); max-height: 100%; object-fit: contain;
      border-radius: 0; border: 1px solid var(--line-strong); background: var(--surface);
      display: block; transition: opacity 200ms var(--ease), filter 200ms var(--ease);
    }
    .lb-peek {
      height: 82%; max-height: 82%; width: min(260px, 22vw);
      display: flex; align-items: center; justify-content: center;
      flex: 0 0 auto; cursor: pointer; border: 0; background: transparent; padding: 0;
      opacity: 0.32; transform: scale(0.94);
      transition: opacity 160ms var(--ease), transform 160ms var(--ease);
      position: relative; z-index: 1;
    }
    .lb-peek-prev { justify-content: flex-end; mask-image: linear-gradient(to left, rgba(0,0,0,1) 35%, rgba(0,0,0,0) 100%); -webkit-mask-image: linear-gradient(to left, rgba(0,0,0,1) 35%, rgba(0,0,0,0) 100%); }
    .lb-peek-next { justify-content: flex-start; mask-image: linear-gradient(to right, rgba(0,0,0,1) 35%, rgba(0,0,0,0) 100%); -webkit-mask-image: linear-gradient(to right, rgba(0,0,0,1) 35%, rgba(0,0,0,0) 100%); }
    .lb-peek:hover { opacity: 0.68; transform: scale(0.98); }
    .lb-peek:active { transform: scale(0.96); }
    .lb-peek[hidden] { display: flex; visibility: hidden; pointer-events: none; }
    .lb-peek img {
      max-width: 100%; max-height: 100%; object-fit: contain;
      border-radius: 0; border: 1px solid var(--line); background: var(--surface);
      display: block; pointer-events: none;
    }
    @media (max-width: 780px) {
      .lb-peek { display: none !important; }
      .lb-stage { justify-content: space-between; gap: 8px; }
    }
    .lb-frame img.preview { filter: blur(2px); opacity: .78; }
    .lb-frame img.entering { opacity: 0; }
    .lb-frame img.entering.loaded { opacity: 1; }
    .lb-progress {
      position: relative; height: 2px; width: 100%; flex: none;
      background: transparent; overflow: hidden; opacity: 0;
      transition: opacity 160ms var(--ease);
    }
    .lb.is-loading .lb-progress { opacity: 1; }
    .lb-progress::after {
      content: ''; position: absolute; inset: 0; width: 40%;
      background: linear-gradient(90deg, transparent, var(--accent), transparent);
      animation: lbSlide 1.1s ease-in-out infinite;
    }
    .lb-skel {
      height: min(78vh, 680px); aspect-ratio: 9 / 19.5; max-width: 100%;
      border-radius: 14px; border: 1px solid var(--line);
      background: linear-gradient(100deg, #141414 25%, #222225 50%, #141414 75%);
      background-size: 200% 100%;
      animation: shimmer 1.3s ease-in-out infinite;
      display: flex; align-items: center; justify-content: center;
    }
    .lb-skel.is-web { width: min(82vw, 680px); height: auto; aspect-ratio: 16 / 10; }
    .lb-loading { color: var(--ink-soft); font-size: 12px; padding: 50px 24px; }
    .nav {
      width: 32px; height: 32px; flex: none; border-radius: 9999px;
      border: 1px solid var(--line); background: var(--surface-2); color: var(--ink);
      display: grid; place-items: center; font-size: 18px; line-height: 1; cursor: pointer; padding: 0;
      transition: opacity 140ms, border-color 140ms, background 140ms;
    }
    .nav:hover:not(:disabled) { border-color: var(--line-strong); background: var(--surface-hover); }
    .nav:disabled { opacity: .25; cursor: not-allowed; }
    .ov-reload, .in-reload, .ov-zip, .in-zip, .lb-copy, .lb-save { gap: 6px; }
    .card-act.is-busy svg { display: none; }
    @media (prefers-reduced-motion: reduce) {
      .mini-spin { animation: none; }
      .card.is-loading .ph { animation: none; }
    }
    .lb-foot {
      flex: none; padding: 7px 14px; border-top: 1px solid var(--line);
      display: flex; justify-content: center; flex-wrap: wrap; gap: 12px;
      font-family: var(--mono); font-size: 10px; color: var(--ink-muted);
    }
    kbd {
      background: var(--surface-2); border: 1px solid var(--line);
      border-radius: 4px; padding: 1px 5px; color: var(--ink-soft); font-family: var(--mono); font-size: 10px;
    }

    @keyframes shimmer { from { background-position: 200% 0; } to { background-position: -200% 0; } }
    @keyframes lbSlide { from { transform: translateX(-120%); } to { transform: translateX(280%); } }
    @keyframes spin { to { transform: rotate(360deg); } }
    @keyframes fadeIn { from { opacity: 0; } to { opacity: 1; } }

    @media (prefers-reduced-motion: reduce) {
      .fab, .btn, .ghost, .nav, .card, .launcher, .icon-btn { transition: none; }
      .modal { animation: none; }
      .card .ph { animation: none; background: #1c1c1e; }
      .spin { animation: none; }
      .overlay.open, .lb.open { animation: none; }
    }
    @media (max-width: 600px) {
      .grid, .grid.density-s, .grid.density-m, .grid.density-l { grid-template-columns: repeat(auto-fill, minmax(140px, 1fr)); }
      .grid.is-web, .grid.is-web.density-s, .grid.is-web.density-m, .grid.is-web.density-l { grid-template-columns: 1fr; }
      .lb-stage { padding: 10px; gap: 6px; }
    }

    /* ---------- Inline section ---------- */
    .inline-wrap {
      margin: 20px 0 36px;
      background: var(--ground);
      border: 1px solid var(--line);
      border-radius: 14px;
      overflow: hidden;
      color: var(--ink);
      font: 400 13px/1.45 var(--sans);
    }
    .inline-hdr {
      display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap;
      padding: 12px 16px; border-bottom: 1px solid var(--line); background: var(--surface);
    }
    .inline-brand {
      display: inline-flex; align-items: center; gap: 6px;
      font: 600 12px/1 var(--sans); color: var(--ink); letter-spacing: -0.01em;
    }
    .inline-badge {
      font: 500 10px/1 var(--mono); color: var(--ground); background: var(--accent);
      padding: 3px 6px; border-radius: 9999px;
    }
    .inline-body { padding: 14px; }
    /* Layout and visual design only */
    :host {
      --ground: #0c1016;
      --surface: #141b25;
      --surface-2: #1b2430;
      --surface-hover: #243142;
      --ink: #f4f8ff;
      --ink-soft: #bed0e3;
      --ink-muted: #94a8bc;
      --line: #ffffff1c;
      --line-strong: #ffffff40;
      --accent: #91eed5;
    }
    :is(button, a, [tabindex]):focus-visible {
      outline: 3px solid var(--accent);
      outline-offset: 3px;
    }
    .launcher {
      place-items: start end;
      padding: 16px;
      background: linear-gradient(90deg, transparent 20%, #06111e40);
    }
    .modal {
      width: min(380px, 100%);
      max-width: 100%;
      max-height: calc(100dvh - 32px);
      overflow: auto;
      overscroll-behavior: contain;
      background: linear-gradient(145deg, #1c3036, var(--surface) 48%);
      padding: 22px;
      border: 1px solid var(--line-strong);
      border-radius: 22px;
      box-shadow: 0 16px 56px #03080e4d, 0 2px 6px #0002;
      animation-name: drawerEnter;
    }
    @keyframes drawerEnter {
      from { opacity: 0; transform: translateX(12px); }
      to { opacity: 1; transform: none; }
    }
    .l-title { max-width: 100%; font-size: 19px; }
    .l-sub { white-space: normal; overflow-wrap: anywhere; line-height: 1.5; }
    .l-stat-row {
      width: 100%; padding: 16px; border-radius: 14px;
      background: #07141f80; border: 1px solid var(--line);
    }
    .l-stat-num, .l-pill { color: var(--accent); }
    .l-stat-meta { font-size: 13px; line-height: 1.45; }
    .l-actions { gap: 10px; }
    .btn { min-height: 44px; border-radius: 12px; font-size: 14px; }
    .btn-primary:hover, .fab:hover { background: #baf9e8; color: var(--ground); }
    .icon-btn { width: 36px; height: 36px; }
    .fab { height: 44px; box-shadow: 0 5px 22px #0003; }
    .overlay { background: var(--ground); }
    .ov-hdr, .inline-hdr {
      padding: 14px clamp(12px, 2vw, 32px); gap: 12px;
      background: var(--surface); flex-wrap: wrap;
    }
    .ov-title-wrap { flex-wrap: wrap; max-width: 100%; }
    .ov-title { font-size: 16px; }
    .ov-sub, .lb-foot { font-size: 12px; }
    .ov-acts { gap: 8px; }
    .ghost, .density-btn { min-height: 34px; }
    .density-group { height: auto; }
    .ov-body, .inline-body { padding: clamp(12px, 2vw, 32px); }
    .ov-hero h2 { font-size: clamp(21px, 2vw, 32px); line-height: 1.2; }
    .grid { max-width: none; --tile: 174px; }
    .grid.density-s { --tile: 134px; }
    .grid.density-l { --tile: 246px; }
    .grid.is-web { --tile: 360px; }
    .grid.is-web.density-s { --tile: 264px; }
    .grid.is-web.density-l { --tile: 480px; }
    .grid:is(.density-s,.density-m,.density-l), .grid.is-web:is(.density-s,.density-m,.density-l) {
      grid-template-columns: repeat(auto-fill, minmax(min(100%, var(--tile)), 1fr));
      gap: clamp(12px, 1.35vw, 22px);
    }
    .card { border-radius: 15px; box-shadow: 0 3px 10px #0002; }
    .card:hover { border-color: #91eed599; }
    .card:focus-within .num { opacity: 1; }
    .lb-foot { padding: 12px; line-height: 1.6; }
    @media (max-width: 540px) {
      .launcher { padding: 10px; }
      .modal { padding: 16px; max-height: calc(100dvh - 20px); }
      .l-hdr-row { gap: 8px; }
      .l-title { font-size: 17px; }
      .ov-hdr { max-height: 38dvh; overflow: auto; }
      .ov-acts { width: 100%; }
      .ov-hero { padding: 16px 0 22px; }
      .grid:not(.is-web).density-m { --tile: 140px; }
      .fab { right: 12px; bottom: 12px; }
    }
    @media (prefers-reduced-motion: reduce) {
      .modal, .overlay.open, .card, .fab { animation: none; transition: none; }
    }

  `;

  const LOCK_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 9.9-1"/></svg>';
  const COPY_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>';
  const DL_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>';

  let host, root, fab, fabCount, launcher, lIcon, lTitle, lPill, lSub, lStatNum, lStatMeta, unlockBtn, dismissBtn, overlay, ovTitle, ovSub, ovHero, ovHeroTitle, ovHeroSub, ovHeroPill, ovBody, ovStatus, gridEl, lb;
  let lbApp, lbCnt, lbCopy, lbSave, lbDl, lbPrev, lbNext, lbPeekPrev, lbPeekNext, lbFrame;
  let inlineHost, inlineRoot, inTitle, inSub, inStatus, inGrid;

  function ensureFonts() {
    if (document.getElementById(FONT_LINK_ID)) return;
    const link = document.createElement('link');
    link.id = FONT_LINK_ID;
    link.rel = 'stylesheet';
    link.href = 'https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600&family=JetBrains+Mono:wght@400;500&display=swap';
    document.head.appendChild(link);
  }

  function buildUi() {
    if (host) return;
    ensureFonts();
    host = document.createElement('div');
    host.id = 'mobbin-unlocker-host';
    root = host.attachShadow({ mode: 'open' });
    root.innerHTML = `
      <style>${CSS}</style>
      <button class="fab is-hidden" type="button" aria-label="Open Mobbin Unlocker Focus Gallery">
        ${LOCK_SVG}
        <span>Focus gallery</span>
        <span class="count mono" hidden></span>
      </button>

      <section class="launcher is-hidden" role="dialog" aria-modal="true" aria-label="Mobbin Unlocker">
        <div class="modal">
          <div class="l-hdr-row">
            <div class="l-icon" aria-hidden="true">M</div>
            <div class="l-title-wrap">
              <div class="l-title-line">
                <div class="l-title">Mobbin Unlocker</div>
                <span class="l-pill" hidden></span>
              </div>
              <div class="l-sub">Loading screens…</div>
            </div>
          </div>
          <div class="l-stat-row">
            <span class="l-stat-num">…</span>
            <div class="l-stat-meta">
              <span>screens unlocked</span>
              <span>full-res 1920w</span>
            </div>
          </div>
          <div class="l-actions">
            <button type="button" class="btn btn-primary l-unlock">Unlock all screens</button>
            <button type="button" class="btn btn-ghost l-dismiss">Not now</button>
          </div>
        </div>
      </section>

      <div class="overlay" role="dialog" aria-modal="true" aria-label="All screens">
        <div class="ov-hdr">
          <div class="ov-title-wrap">
            <span class="ov-title"></span>
            <span class="ov-sub"></span>
          </div>
          <div class="ov-acts">
            <div class="density-group" role="group" aria-label="Grid density">
              <button type="button" class="density-btn" data-density="s">S</button>
              <button type="button" class="density-btn active" data-density="m">M</button>
              <button type="button" class="density-btn" data-density="l">L</button>
            </div>
            <button type="button" class="ghost ov-select">Select</button>
            <button type="button" class="ghost ov-clear" hidden>Clear</button>
            <button type="button" class="ghost ov-zip">Export .zip</button>
            <button type="button" class="ghost ov-reload">Reload</button>
            <button type="button" class="icon-btn ov-close" aria-label="Close">×</button>
          </div>
        </div>
        <div class="ov-body">
          <div class="ov-hero" hidden>
            <h2 class="ov-hero-title"></h2>
            <p class="ov-hero-sub"></p>
            <span class="ov-hero-pill">Unlocked ✓</span>
          </div>
          <div class="ov-status"></div>
          <div class="grid density-m"></div>
        </div>
      </div>

      <div class="lb" role="dialog" aria-modal="true" aria-label="Screen preview">
        <div class="lb-top">
          <div class="lb-meta"><b class="lb-app"></b><span class="lb-cnt mono"></span></div>
          <div class="lb-acts">
            <button type="button" class="ghost lb-copy">Copy</button>
            <button type="button" class="ghost lb-save">Download</button>
            <a class="ghost lb-dl" target="_blank" rel="noreferrer">Full-res ↗</a>
            <button type="button" class="icon-btn lb-close" aria-label="Close">×</button>
          </div>
        </div>
        <div class="lb-progress" aria-hidden="true"></div>
        <div class="lb-stage">
          <button type="button" class="nav lb-prev" aria-label="Previous screen">‹</button>
          <button type="button" class="lb-peek lb-peek-prev" aria-label="Previous screen" hidden></button>
          <div class="lb-frame"></div>
          <button type="button" class="lb-peek lb-peek-next" aria-label="Next screen" hidden></button>
          <button type="button" class="nav lb-next" aria-label="Next screen">›</button>
        </div>
        <div class="lb-foot">
          <span><kbd>←</kbd> <kbd>→</kbd> navigate</span>
          <span><kbd>Esc</kbd> close</span>
          <span>backdrop click exits</span>
        </div>
      </div>
    `;

    fab = root.querySelector('.fab');
    fabCount = root.querySelector('.fab .count');
    launcher = root.querySelector('.launcher');
    lIcon = root.querySelector('.l-icon');
    lTitle = root.querySelector('.l-title');
    lPill = root.querySelector('.l-pill');
    lSub = root.querySelector('.l-sub');
    lStatNum = root.querySelector('.l-stat-num');
    lStatMeta = root.querySelector('.l-stat-meta');
    unlockBtn = root.querySelector('.l-unlock');
    dismissBtn = root.querySelector('.l-dismiss');
    overlay = root.querySelector('.overlay');
    ovTitle = root.querySelector('.ov-title');
    ovSub = root.querySelector('.ov-sub');
    ovHero = root.querySelector('.ov-hero');
    ovHeroTitle = root.querySelector('.ov-hero-title');
    ovHeroSub = root.querySelector('.ov-hero-sub');
    ovHeroPill = root.querySelector('.ov-hero-pill');
    ovBody = root.querySelector('.ov-body');
    ovStatus = root.querySelector('.ov-status');
    gridEl = root.querySelector('.grid');
    lb = root.querySelector('.lb');
    lbApp = root.querySelector('.lb-app');
    lbCnt = root.querySelector('.lb-cnt');
    lbCopy = root.querySelector('.lb-copy');
    lbSave = root.querySelector('.lb-save');
    lbDl = root.querySelector('.lb-dl');
    lbPrev = root.querySelector('.lb-prev');
    lbNext = root.querySelector('.lb-next');
    lbPeekPrev = root.querySelector('.lb-peek-prev');
    lbPeekNext = root.querySelector('.lb-peek-next');
    lbFrame = root.querySelector('.lb-frame');

    fab.addEventListener('click', () => {
      openOverlay();
    });
    dismissBtn.addEventListener('click', () => {
      state.launcherHidden = true;
      updateChrome();
      syncKeys();
      renderInline();
    });
    launcher.addEventListener('click', (e) => {
      if (e.target === launcher) {
        state.launcherHidden = true;
        updateChrome();
        syncKeys();
        renderInline();
      }
    });
    unlockBtn.addEventListener('click', () => {
      state.launcherHidden = true;
      openOverlay();
    });
    root.querySelector('.ov-close').addEventListener('click', closeOverlay);
    const ovSelectBtn = root.querySelector('.ov-select');
    const ovClearBtn = root.querySelector('.ov-clear');
    ovSelectBtn.addEventListener('click', toggleSelectMode);
    ovClearBtn.addEventListener('click', clearSelection);
    const ovZipBtn = root.querySelector('.ov-zip');
    ovZipBtn.addEventListener('click', () => exportAllZip(ovZipBtn));
    const ovReloadBtn = root.querySelector('.ov-reload');
    ovReloadBtn.addEventListener('click', () => withBusyButton(ovReloadBtn, 'Reloading…', async () => {
      await ensureAppData(true);
      renderInline();
      renderOverlay();
    }));
    root.querySelectorAll('.density-btn').forEach((btn) => {
      btn.addEventListener('click', () => setGridDensity(btn.dataset.density));
    });
    lbCopy.addEventListener('click', () => {
      if (!state.currentLbUrl) return;
      withBusyButton(lbCopy, 'Copying…', () => copyImageToClipboard(state.currentLbUrl, lbCopy));
    });
    lbSave.addEventListener('click', () => {
      if (!state.currentLbUrl) return;
      const slug = (state.appName || 'screen').toLowerCase().replace(/[^a-z0-9]+/g, '-');
      withBusyButton(lbSave, 'Downloading…', () => downloadImageUrl(state.currentLbUrl, `${slug}-${pad3((state.lightboxIndex || 0) + 1)}.png`, lbSave));
    });
    lb.querySelector('.lb-close').addEventListener('click', closeLightbox);
    lbPrev.addEventListener('click', () => stepLightbox(-1));
    lbNext.addEventListener('click', () => stepLightbox(1));
    lbPeekPrev.addEventListener('click', () => stepLightbox(-1));
    lbPeekNext.addEventListener('click', () => stepLightbox(1));
    lb.querySelector('.lb-stage').addEventListener('click', (e) => {
      if (e.target === e.currentTarget) closeLightbox();
    });

    document.documentElement.appendChild(host);
  }

  function ensureInlineUi() {
    if (!state.route) {
      if (inlineHost && inlineHost.isConnected) inlineHost.remove();
      return null;
    }
    const main = document.querySelector('main');
    if (!main) return null;
    if (!inlineHost) {
      inlineHost = document.createElement('div');
      inlineHost.id = 'mobbin-unlocker-inline-host';
      inlineRoot = inlineHost.attachShadow({ mode: 'open' });
      inlineRoot.innerHTML = `
        <style>${CSS}</style>
        <section class="inline-wrap" aria-label="Mobbin Unlocker Inline Gallery">
          <div class="inline-hdr">
            <div class="ov-title-wrap">
              <span class="inline-brand">Mobbin Unlocker <span class="inline-badge">INLINE</span></span>
              <span class="ov-title"></span>
              <span class="ov-sub mono"></span>
            </div>
            <div class="ov-acts">
              <div class="density-group" role="group" aria-label="Grid density">
                <button type="button" class="density-btn" data-density="s">S</button>
                <button type="button" class="density-btn active" data-density="m">M</button>
                <button type="button" class="density-btn" data-density="l">L</button>
              </div>
              <button type="button" class="ghost in-select">Select</button>
              <button type="button" class="ghost in-clear" hidden>Clear</button>
              <button type="button" class="ghost in-zip">Export .zip</button>
              <button type="button" class="ghost in-reload">Reload</button>
              <button type="button" class="ghost in-expand">Focus Gallery ↗</button>
            </div>
          </div>
          <div class="inline-body">
            <div class="ov-status"></div>
            <div class="grid density-m"></div>
          </div>
        </section>
      `;
      inTitle = inlineRoot.querySelector('.ov-title');
      inSub = inlineRoot.querySelector('.ov-sub');
      inStatus = inlineRoot.querySelector('.ov-status');
      inGrid = inlineRoot.querySelector('.grid');
      const inSelectBtn = inlineRoot.querySelector('.in-select');
      const inClearBtn = inlineRoot.querySelector('.in-clear');
      inSelectBtn.addEventListener('click', toggleSelectMode);
      inClearBtn.addEventListener('click', clearSelection);
      const inZipBtn = inlineRoot.querySelector('.in-zip');
      inZipBtn.addEventListener('click', () => exportAllZip(inZipBtn));
      const inReloadBtn = inlineRoot.querySelector('.in-reload');
      inReloadBtn.addEventListener('click', () => withBusyButton(inReloadBtn, 'Reloading…', async () => {
        await ensureAppData(true);
        renderInline();
        if (state.overlayOpen) renderOverlay();
      }));
      inlineRoot.querySelector('.in-expand').addEventListener('click', openOverlay);
      inlineRoot.querySelectorAll('.density-btn').forEach((btn) => {
        btn.addEventListener('click', () => setGridDensity(btn.dataset.density));
      });
    }
    if (!inlineHost.isConnected || !main.contains(inlineHost)) {
      const paywall = main.querySelector('[data-mobbin-unlocker-paywall]');
      if (paywall && paywall.parentElement) {
        paywall.parentElement.insertBefore(inlineHost, paywall);
      } else {
        main.appendChild(inlineHost);
      }
    }
    return inlineHost;
  }

  function setGridDensity(density) {
    if (!['s', 'm', 'l'].includes(density)) return;
    state.gridDensity = density;
    [root, inlineRoot].forEach((r) => {
      if (!r) return;
      r.querySelectorAll('.density-btn').forEach((b) => {
        b.classList.toggle('active', b.dataset.density === density);
      });
      const g = r.querySelector('.grid');
      if (g) {
        g.classList.remove('density-s', 'density-m', 'density-l');
        g.classList.add(`density-${density}`);
      }
    });
  }

  function isWebPlatform() {
    const p = (state.platform || '').toLowerCase();
    return p === 'web' || p === 'desktop';
  }

  function parseRoute() {
    const m = location.pathname.match(/^\/apps\/([^/]+)\/([0-9a-f-]{36})\/screens\/?$/i);
    if (!m) return null;
    const slug = decodeURIComponent(m[1]);
    const versionId = m[2];
    const idMatch = slug.match(UUID_RE);
    if (!idMatch) return null;
    const appId = idMatch[0];
    let name = slug.slice(0, slug.length - appId.length).replace(/-+$/, '');
    name = name.replace(/-(ios|web|android)$/i, '');
    const pretty = name
      .split(/[-_]+/)
      .filter(Boolean)
      .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
      .join(' ');
    return { key: `${appId}:${versionId}`, appId, versionId, pretty };
  }

  async function api(path, body) {
    for (let attempt = 0; ; attempt++) {
      let res;
      let json = null;
      try {
        res = await fetch(location.origin + path, {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body)
        });
        try {
          json = await res.json();
        } catch (_) {}
      } catch (err) {
        if (attempt < 2) {
          await new Promise((r) => setTimeout(r, 500 * (attempt + 1)));
          continue;
        }
        throw err;
      }
      const msg = (json && json.error && json.error.message) || `HTTP ${res.status}`;
      if (res.ok && !(json && json.error)) return json ? json.value : null;
      if ((res.status === 429 || res.status >= 500) && attempt < 2) {
        await new Promise((r) => setTimeout(r, 500 * (attempt + 1)));
        continue;
      }
      throw new Error(msg);
    }
  }

  function parseInlineRsc(route) {
    const scripts = document.querySelectorAll('script');
    const parts = [];
    for (const s of scripts) {
      const t = s.textContent || '';
      if (!t.startsWith('self.__next_f.push(')) continue;
      const m = t.match(/^self\.__next_f\.push\(\[1,([\s\S]*)\]\)$/);
      if (!m) continue;
      try {
        parts.push(JSON.parse(m[1]));
      } catch (_) {}
    }
    if (!parts.length) return null;
    const rsc = parts.join('');
    const marker = '"screens":[';
    let idx = 0;
    while ((idx = rsc.indexOf(marker, idx)) !== -1) {
      const start = idx + marker.length - 1;
      let depth = 0;
      let inStr = false;
      let esc = false;
      let i = start;
      for (; i < rsc.length; i++) {
        const c = rsc[i];
        if (inStr) {
          if (esc) esc = false;
          else if (c === '\\') esc = true;
          else if (c === '"') inStr = false;
        } else if (c === '"') {
          inStr = true;
        } else if (c === '[') {
          depth += 1;
        } else if (c === ']') {
          depth -= 1;
          if (depth === 0) {
            i += 1;
            break;
          }
        }
      }
      if (depth === 0) {
        try {
          const arr = JSON.parse(rsc.slice(start, i));
          if (
            Array.isArray(arr) &&
            arr.length &&
            arr[0] &&
            typeof arr[0] === 'object' &&
            'restricted' in arr[0] &&
            arr[0].id &&
            (arr[0].appId === route.appId || arr[0].appVersionId === route.versionId)
          ) {
            return arr;
          }
        } catch (_) {}
      }
      idx += marker.length;
    }
    return null;
  }

  function extractScreenTags(obj) {
    if (!obj || typeof obj !== 'object') return [];
    const out = [];
    const add = (v) => {
      if (!v) return;
      if (typeof v === 'string' && v.trim()) out.push(v.trim());
      else if (typeof v === 'object') {
        const label = v.name || v.title || v.label || v.patternName || v.elementName;
        if (typeof label === 'string' && label.trim()) out.push(label.trim());
      }
    };
    [obj.screenPatterns, obj.uiElements, obj.tags, obj.patterns, obj.elements].forEach((arr) => {
      if (Array.isArray(arr)) arr.forEach(add);
    });
    add(obj.flowName || obj.title || obj.label || obj.pagePattern);
    return Array.from(new Set(out));
  }

  function applyRscScreens(route, arr) {
    const first = arr[0];
    state.appName = first.appName || route.pretty || 'App';
    state.platform = first.platform || '';
    state.screens = arr.map((s) => s.id);
    state.screenMeta.clear();
    state.screenTags.clear();
    for (const s of arr) {
      const tags = extractScreenTags(s);
      if (tags.length) state.screenTags.set(s.id, tags);
      const sources = s.screenCdnImgSources || {};
      if (!s.restricted) {
        const thumb = pickUrl(sources, 'thumb');
        const mid = pickUrl(sources, 'mid');
        const full = pickUrl(sources, 'full');
        if (thumb && full) {
          state.cache.set(s.id, { id: s.id, thumb, mid: mid || thumb, full });
        }
      } else {
        const place = (sources.srcSet || []).find((x) => x.descriptor === '15w');
        const placeholder = (place && place.url) || sources.src || null;
        state.screenMeta.set(s.id, { restricted: true, placeholder });
      }
    }
    state.appLoadedKey = route.key;
    state.loadedCount = 0;
  }

  async function loadApp(route) {
    const value = await api('/api/app/fetch-app-versions-screens', { appId: route.appId });
    const versions = (value && value.appVersions) || [];
    const version = versions.find((v) => v.id === route.versionId) || versions[0];
    if (!version) throw new Error('App version not found');
    return {
      appName: (value && value.appName) || route.pretty || 'App',
      platform: (value && value.platform) || '',
      screens: (version.appScreens || []).map((s) => s.id)
    };
  }

  function pickUrl(sources, mode) {
    if (!sources) return null;
    const srcs = sources.srcSet || [];
    if (!srcs.length) return sources.src || null;
    const order =
      mode === 'thumb'
        ? ['360w', '720w', '1920w']
        : mode === 'mid'
          ? ['720w', '360w', '1920w']
          : ['1920w', '720w', '360w'];
    for (const desc of order) {
      const hit = srcs.find((x) => x.descriptor === desc);
      if (hit && hit.url) return hit.url;
    }
    return srcs[srcs.length - 1].url || sources.src || null;
  }

  function readDiskCache(screenId) {
    try {
      const raw = localStorage.getItem(CACHE_PREFIX + screenId);
      if (!raw) return null;
      const o = JSON.parse(raw);
      if (!o || !o.thumb || !o.full || Date.now() - (o.ts || 0) > CACHE_TTL) return null;
      return { id: screenId, thumb: o.thumb, mid: o.mid || o.thumb, full: o.full };
    } catch (_) {
      return null;
    }
  }

  function writeDiskCache(screenId, info) {
    try {
      localStorage.setItem(
        CACHE_PREFIX + screenId,
        JSON.stringify({ thumb: info.thumb, mid: info.mid, full: info.full, ts: Date.now() })
      );
    } catch (_) {}
  }

  async function getScreenInfo(screenId) {
    if (state.cache.has(screenId)) return state.cache.get(screenId);
    const disk = readDiskCache(screenId);
    if (disk) {
      state.cache.set(screenId, disk);
      return disk;
    }
    if (state.inflight.has(screenId)) return state.inflight.get(screenId);
    const promise = api('/api/screen/fetch-screen-info', { screenId })
      .then((value) => {
        const tags = extractScreenTags(value);
        if (tags.length) state.screenTags.set(screenId, tags);
        const sources = value && value.screenCdnImgSources;
        const info = {
          id: screenId,
          thumb: pickUrl(sources, 'thumb'),
          mid: pickUrl(sources, 'mid'),
          full: pickUrl(sources, 'full')
        };
        state.cache.set(screenId, info);
        writeDiskCache(screenId, info);
        state.inflight.delete(screenId);
        return info;
      })
      .catch((err) => {
        state.inflight.delete(screenId);
        throw err;
      });
    state.inflight.set(screenId, promise);
    return promise;
  }

  function runLimited(task, priority = 1) {
    return new Promise((resolve, reject) => {
      const run = async () => {
        state.concurrency += 1;
        try {
          resolve(await task());
        } catch (e) {
          reject(e);
        } finally {
          state.concurrency -= 1;
          if (state.queue.length) {
            const next = state.queue.shift();
            next.run();
          }
        }
      };
      const item = { run, priority };
      if (state.concurrency < MAX_CONCURRENCY) run();
      else {
        state.queue.push(item);
        state.queue.sort((a, b) => b.priority - a.priority);
      }
    });
  }

  async function withBusyButton(btn, busyText, task) {
    if (!btn || btn.dataset.busy === '1') return;
    btn.dataset.busy = '1';
    const origHtml = btn.innerHTML;
    const hadDisabled = btn.disabled;
    btn.disabled = true;
    btn.classList.add('is-busy');
    if (btn.classList.contains('card-act')) {
      btn.innerHTML = '<span class="mini-spin" aria-hidden="true"></span>';
    } else {
      btn.innerHTML = `<span class="mini-spin" aria-hidden="true"></span><span>${escapeHtml(busyText)}</span>`;
    }
    try {
      return await task();
    } finally {
      btn.dataset.busy = '0';
      btn.classList.remove('is-busy');
      btn.disabled = hadDisabled;
      if (!btn.dataset.feedbackActive) btn.innerHTML = origHtml;
    }
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  function scrapeAppMeta() {
    if (!state.route) return;
    const scope = document.querySelector('main');
    if (!scope) return;
    const hostEl = document.getElementById('mobbin-unlocker-host');
    const inlineEl = document.getElementById('mobbin-unlocker-inline-host');

    const h1 = scope.querySelector('h1');
    if (h1 && !state.appTagline) {
      const container = h1.closest('header, section, div') || h1.parentElement;
      if (container && !(hostEl && hostEl.contains(container)) && !(inlineEl && inlineEl.contains(container))) {
        const p = Array.from(container.querySelectorAll('p, span, div')).find((el) => {
          if (el === h1 || el.contains(h1) || el.children.length) return false;
          const t = (el.textContent || '').trim();
          return t.length >= 4 && t.length <= 120 && t !== h1.textContent.trim();
        });
        if (p) state.appTagline = p.textContent.trim();
      }
    }

    if (!state.appIcon) {
      const imgs = scope.querySelectorAll('img');
      for (const img of imgs) {
        if ((hostEl && hostEl.contains(img)) || (inlineEl && inlineEl.contains(img))) continue;
        const src = img.currentSrc || img.src || '';
        if (!src || src.startsWith('data:')) continue;
        const rect = img.getBoundingClientRect();
        if (rect.width >= 24 && rect.width <= 120 && Math.abs(rect.width - rect.height) <= 12) {
          state.appIcon = src;
          break;
        }
      }
    }
  }

  function updateChrome() {
    if (!root) return;
    const route = state.route;
    if (!route) {
      fab.classList.add('is-hidden');
      launcher.classList.add('is-hidden');
      return;
    }
    if (!state.appIcon || !state.appTagline) scrapeAppMeta();
    const showPopup = !state.launcherHidden && !state.overlayOpen && state.lightboxIndex == null;
    if (showPopup) {
      launcher.classList.remove('is-hidden');
      fab.classList.add('is-hidden');
    } else {
      launcher.classList.add('is-hidden');
      fab.classList.remove('is-hidden');
    }

    const name = state.appName || route.pretty || 'App';
    lTitle.textContent = name;
    if (state.platform) {
      lPill.textContent = state.platform.toUpperCase();
      lPill.hidden = false;
    } else {
      lPill.hidden = true;
    }

    if (state.appIcon) {
      if (!lIcon.dataset.src || lIcon.dataset.src !== state.appIcon) {
        lIcon.dataset.src = state.appIcon;
        lIcon.innerHTML = '';
        const img = new Image();
        img.alt = name;
        img.src = state.appIcon;
        img.onerror = () => {
          lIcon.textContent = name.charAt(0).toUpperCase();
        };
        lIcon.appendChild(img);
      }
    } else {
      lIcon.removeAttribute('data-src');
      lIcon.textContent = name.charAt(0).toUpperCase();
    }

    if (state.screens.length) {
      fabCount.textContent = String(state.screens.length);
      fabCount.hidden = false;
      lStatNum.textContent = `+${state.screens.length}`;
    } else {
      fabCount.hidden = true;
      lStatNum.textContent = state.appLoading ? '…' : '0';
    }

    lSub.classList.toggle('error', !!state.appError);
    if (state.appError) {
      lSub.textContent = 'Couldn’t load — click Unlock to retry';
    } else if (state.appTagline) {
      lSub.textContent = state.appTagline;
    } else if (state.appLoading) {
      lSub.textContent = 'Loading screens…';
    } else {
      lSub.textContent = 'Ready in full resolution';
    }
    unlockBtn.disabled = state.appLoading;
    if (state.appLoading) {
      unlockBtn.classList.add('is-busy');
      unlockBtn.innerHTML = '<span class="mini-spin" aria-hidden="true"></span><span>Loading…</span>';
    } else {
      unlockBtn.classList.remove('is-busy');
      unlockBtn.textContent = 'Unlock all screens';
    }
  }

  async function ensureAppData(force) {
    if (!state.route) return;
    if (state.appLoading) return;
    if (!force && state.appLoadedKey === state.route.key) return;
    const route = state.route;
    state.appLoading = true;
    state.appError = null;
    updateChrome();
    if (state.launcherHidden) renderInline();
    try {
      let rscArr = null;
      try {
        rscArr = parseInlineRsc(route);
      } catch (_) {}
      if (rscArr) {
        applyRscScreens(route, rscArr);
      } else {
        const data = await loadApp(route);
        state.appName = data.appName;
        state.platform = data.platform;
        state.screens = data.screens;
        state.screenMeta.clear();
        state.appLoadedKey = route.key;
        state.loadedCount = 0;
      }
    } catch (err) {
      state.appError = err;
      state.screens = [];
      state.appLoadedKey = null;
    } finally {
      state.appLoading = false;
      updateChrome();
      renderInline();
      if (state.overlayOpen) renderOverlay();
    }
  }

  function setStatusInto(el, html) {
    if (!el) return;
    if (!html) {
      el.innerHTML = '';
      el.style.display = 'none';
      return;
    }
    el.style.display = 'block';
    el.innerHTML = html;
  }

  function renderGalleryView(titleEl, subEl, statusEl, targetGrid, scrollRoot, observerKey, retryFn, heroEl) {
    const name = state.appName || (state.route && state.route.pretty) || 'App';
    titleEl.textContent = name;
    const bits = [];
    if (state.screens.length) bits.push(`${state.screens.length} screens`);
    if (state.platform) bits.push(state.platform.toUpperCase());
    subEl.textContent = bits.join(' · ');

    targetGrid.classList.toggle('is-web', isWebPlatform());
    targetGrid.classList.remove('density-s', 'density-m', 'density-l');
    targetGrid.classList.add(`density-${state.gridDensity}`);

    if (state.appLoading) {
      if (heroEl) heroEl.hidden = true;
      targetGrid.innerHTML = '';
      setStatusInto(statusEl, '<div class="center"><div class="spin"></div><div>Loading screens…</div></div>');
      return;
    }
    if (state.appError) {
      if (heroEl) heroEl.hidden = true;
      targetGrid.innerHTML = '';
      const msg = String((state.appError && state.appError.message) || state.appError);
      setStatusInto(
        statusEl,
        `<div class="err-box">
          <div class="err-txt">Session expired or rate limited</div>
          <div class="err-sub">${escapeHtml(msg)}</div>
          <button type="button" class="btn-w ov-retry">Retry</button>
        </div>`
      );
      const retry = statusEl.querySelector('.ov-retry');
      if (retry) retry.addEventListener('click', retryFn);
      return;
    }
    if (!state.screens.length) {
      if (heroEl) heroEl.hidden = true;
      targetGrid.innerHTML = '';
      setStatusInto(statusEl, '<div class="center"><div class="zero">0</div><div>No screens found</div></div>');
      return;
    }
    if (heroEl) {
      heroEl.hidden = false;
      ovHeroTitle.textContent = `All ${state.screens.length} screens unlocked.`;
      ovHeroSub.innerHTML = `Browse every <b>${escapeHtml(name)}</b> screen in full resolution — click any screen to inspect.`;
    }
    setStatusInto(statusEl, '');
    renderGridInto(targetGrid, scrollRoot, observerKey);
  }

  function renderInline() {
    if (!state.route || (!state.launcherHidden && !state.overlayOpen)) {
      if (state.inlineObserver) {
        state.inlineObserver.disconnect();
        state.inlineObserver = null;
      }
      if (!state.route && inlineHost && inlineHost.isConnected) inlineHost.remove();
      return;
    }
    if (!ensureInlineUi()) return;
    renderGalleryView(inTitle, inSub, inStatus, inGrid, null, 'inlineObserver', () =>
      ensureAppData(true).then(() => {
        renderInline();
        if (state.overlayOpen) renderOverlay();
      })
    );
  }

  function renderOverlay() {
    if (!state.overlayOpen) return;
    renderGalleryView(ovTitle, ovSub, ovStatus, gridEl, ovBody, 'observer', () =>
      ensureAppData(true).then(renderOverlay), ovHero
    );
    startPrefetch();
  }

  async function openOverlay() {
    if (!state.route) return;
    state.overlayOpen = true;
    state.lastFocus = document.activeElement;
    overlay.classList.add('open');
    updateChrome();
    renderOverlay();
    syncKeys();
    if (!state.screens.length && !state.appError) {
      await ensureAppData(true);
      renderOverlay();
    }
  }

  function closeOverlay() {
    state.overlayOpen = false;
    state.prefetchEpoch += 1;
    state.queue = state.queue.filter((item) => item.priority > 0);
    overlay.classList.remove('open');
    if (state.observer) state.observer.disconnect();
    updateChrome();
    syncKeys();
    if (state.lastFocus && state.lastFocus.isConnected && state.lastFocus.focus) state.lastFocus.focus();
  }

  function toggleSelectMode() {
    state.selectMode = !state.selectMode;
    updateSelectionUi();
  }

  function clearSelection() {
    state.selected.clear();
    state.lastSelectedIdx = null;
    updateSelectionUi();
  }

  function updateSelectionUi() {
    const count = state.selected.size;
    [root, inlineRoot].forEach((r) => {
      if (!r) return;
      const selBtn = r.querySelector('.ov-select, .in-select');
      const clrBtn = r.querySelector('.ov-clear, .in-clear');
      const zipBtn = r.querySelector('.ov-zip, .in-zip');
      const grid = r.querySelector('.grid');
      if (selBtn) {
        selBtn.classList.toggle('active', state.selectMode);
        selBtn.textContent = state.selectMode ? (count ? `Done (${count})` : 'Done') : 'Select';
      }
      if (clrBtn) clrBtn.hidden = count === 0;
      if (zipBtn && zipBtn.dataset.busy !== '1') {
        zipBtn.textContent = count > 0 ? `Export ${count} selected .zip` : 'Export .zip';
      }
      if (grid) {
        grid.classList.toggle('is-selecting', state.selectMode);
        grid.querySelectorAll('.card').forEach((card) => {
          const sid = state.screens[Number(card.dataset.index)];
          card.classList.toggle('is-selected', !!sid && state.selected.has(sid));
        });
      }
    });
  }

  function bindGridDelegation(targetGrid) {
    if (targetGrid.dataset.delegated === '1') return;
    targetGrid.dataset.delegated = '1';

    targetGrid.addEventListener('click', async (e) => {
      const actBtn = e.target.closest('.card-act');
      const card = e.target.closest('.card');
      if (!card) return;
      const idx = Number(card.dataset.index);
      const sid = state.screens[idx];
      if (!sid) return;

      if (actBtn) {
        e.stopPropagation();
        withBusyButton(actBtn, '', async () => {
          const info = await getScreenInfo(sid).catch(() => null);
          const url = info && (info.full || info.mid || info.thumb);
          if (!url) return;
          if (actBtn.classList.contains('act-copy')) {
            await copyImageToClipboard(url, actBtn);
          } else if (actBtn.classList.contains('act-dl')) {
            const slug = (state.appName || 'screen').toLowerCase().replace(/[^a-z0-9]+/g, '-');
            await downloadImageUrl(url, `${slug}-${pad3(idx + 1)}.png`, actBtn);
          }
        });
        return;
      }

      if (state.selectMode || e.metaKey || e.ctrlKey || e.shiftKey) {
        if (e.shiftKey && state.lastSelectedIdx != null) {
          const start = Math.min(state.lastSelectedIdx, idx);
          const end = Math.max(state.lastSelectedIdx, idx);
          for (let k = start; k <= end; k++) {
            const id = state.screens[k];
            if (id) state.selected.add(id);
          }
        } else if (state.selected.has(sid)) {
          state.selected.delete(sid);
        } else {
          state.selected.add(sid);
        }
        state.lastSelectedIdx = idx;
        if (!state.selectMode && state.selected.size > 0) state.selectMode = true;
        updateSelectionUi();
        return;
      }

      if (card.dataset.ready === 'err') loadCard(card, idx);
      else openLightbox(idx);
    });

    targetGrid.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      const card = e.target.closest('.card');
      if (!card || e.target !== card) return;
      e.preventDefault();
      const idx = Number(card.dataset.index);
      if (card.dataset.ready === 'err') loadCard(card, idx);
      else openLightbox(idx);
    });
  }

  function renderGridInto(targetGrid, scrollRoot, observerKey) {
    if (state[observerKey]) state[observerKey].disconnect();
    bindGridDelegation(targetGrid);
    targetGrid.innerHTML = '';
    const frag = document.createDocumentFragment();
    const cards = [];
    targetGrid.classList.toggle('is-selecting', state.selectMode);
    state.screens.forEach((sid, idx) => {
      const card = document.createElement('div');
      card.setAttribute('role', 'button');
      card.tabIndex = 0;
      card.className = state.selected.has(sid) ? 'card is-selected' : 'card';
      card.dataset.index = String(idx);
      card.title = `Screen #${idx + 1}`;
      card.setAttribute('aria-label', `Screen ${idx + 1}`);
      card.innerHTML = `
        <div class="ph"></div>
        <span class="num">#${idx + 1}</span>
        <span class="card-check" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg></span>
        <div class="card-acts">
          <button type="button" class="card-act act-copy" title="Copy image" aria-label="Copy image">${COPY_SVG}</button>
          <button type="button" class="card-act act-dl" title="Download image" aria-label="Download image">${DL_SVG}</button>
        </div>
      `;
      frag.appendChild(card);
      cards.push(card);
    });
    targetGrid.appendChild(frag);

    state[observerKey] = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          const card = entry.target;
          state[observerKey].unobserve(card);
          loadCard(card, Number(card.dataset.index));
        }
      },
      { root: scrollRoot, rootMargin: '180px 0px' }
    );
    cards.forEach((c) => state[observerKey].observe(c));
    if (scrollRoot) scrollRoot.scrollTop = 0;
  }

  const CRC_TABLE = (() => {
    const t = new Uint32Array(256);
    for (let i = 0; i < 256; i++) {
      let c = i;
      for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
      t[i] = c >>> 0;
    }
    return t;
  })();

  function crc32(bytes) {
    let c = 0xffffffff;
    for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  }

  function buildZipBlob(entries) {
    const enc = new TextEncoder();
    const localParts = [];
    const centralParts = [];
    let offset = 0;

    for (const entry of entries) {
      const nameBytes = enc.encode(entry.name);
      const data = entry.data;
      const crc = crc32(data);

      const lh = new ArrayBuffer(30 + nameBytes.length);
      const lv = new DataView(lh);
      lv.setUint32(0, 0x04034b50, true);
      lv.setUint16(4, 20, true);
      lv.setUint16(6, 0x0800, true);
      lv.setUint16(8, 0, true);
      lv.setUint16(10, 0, true);
      lv.setUint16(12, 0, true);
      lv.setUint32(14, crc, true);
      lv.setUint32(18, data.length, true);
      lv.setUint32(22, data.length, true);
      lv.setUint16(26, nameBytes.length, true);
      lv.setUint16(28, 0, true);
      new Uint8Array(lh, 30).set(nameBytes);
      localParts.push(new Uint8Array(lh), data);

      const ch = new ArrayBuffer(46 + nameBytes.length);
      const cv = new DataView(ch);
      cv.setUint32(0, 0x02014b50, true);
      cv.setUint16(4, 20, true);
      cv.setUint16(6, 20, true);
      cv.setUint16(8, 0x0800, true);
      cv.setUint16(10, 0, true);
      cv.setUint16(12, 0, true);
      cv.setUint16(14, 0, true);
      cv.setUint32(16, crc, true);
      cv.setUint32(20, data.length, true);
      cv.setUint32(24, data.length, true);
      cv.setUint16(28, nameBytes.length, true);
      cv.setUint16(30, 0, true);
      cv.setUint16(32, 0, true);
      cv.setUint16(34, 0, true);
      cv.setUint16(36, 0, true);
      cv.setUint32(38, 0, true);
      cv.setUint32(42, offset, true);
      new Uint8Array(ch, 46).set(nameBytes);
      centralParts.push(new Uint8Array(ch));

      offset += 30 + nameBytes.length + data.length;
    }

    let centralSize = 0;
    for (const p of centralParts) centralSize += p.length;
    const eocd = new ArrayBuffer(22);
    const ev = new DataView(eocd);
    ev.setUint32(0, 0x06054b50, true);
    ev.setUint16(4, 0, true);
    ev.setUint16(6, 0, true);
    ev.setUint16(8, entries.length, true);
    ev.setUint16(10, entries.length, true);
    ev.setUint32(12, centralSize, true);
    ev.setUint32(16, offset, true);
    ev.setUint16(20, 0, true);

    return new Blob([...localParts, ...centralParts, new Uint8Array(eocd)], { type: 'application/zip' });
  }

  function extFromBlob(blob, url) {
    const t = (blob && blob.type) || '';
    if (t.includes('webp')) return 'webp';
    if (t.includes('jpeg') || t.includes('jpg')) return 'jpg';
    if (t.includes('png')) return 'png';
    const m = String(url || '').match(/\.(png|jpe?g|webp)(?:[?#]|$)/i);
    return m ? m[1].toLowerCase() : 'png';
  }

  async function exportAllZip(btn) {
    if (!state.screens.length) return;
    const indices = state.selected.size > 0
      ? state.screens.map((sid, i) => (state.selected.has(sid) ? i : -1)).filter((i) => i >= 0)
      : state.screens.map((_, i) => i);
    if (!indices.length) return;

    await withBusyButton(btn, `Exporting 0 / ${indices.length}…`, async () => {
      const total = indices.length;
      const slug = (state.appName || 'mobbin-screens').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'screens';
      const labelEl = btn.querySelector('span:last-child');
      const entries = new Array(total);
      const manifestRows = new Array(total);
      let done = 0;
      let cursor = 0;

      const worker = async () => {
        while (cursor < total) {
          const pos = cursor++;
          const screenIdx = indices[pos];
          const sid = state.screens[screenIdx];
          try {
            const info = await runLimited(() => getScreenInfo(sid), 1);
            const url = info && (info.full || info.mid || info.thumb);
            if (url) {
              const res = await fetch(url);
              if (res.ok) {
                const blob = await res.blob();
                const data = new Uint8Array(await blob.arrayBuffer());
                const ext = extFromBlob(blob, url);
                const tags = state.screenTags.get(sid) || [];
                const tagSlug = tags.length
                  ? '-' + tags.slice(0, 2).join('-').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 32)
                  : '';
                const filename = `${slug}-${pad3(screenIdx + 1)}${tagSlug}.${ext}`;
                entries[pos] = { name: `${slug}/${filename}`, data };
                manifestRows[pos] = `- \`${filename}\` (Screen #${screenIdx + 1}${tags.length ? ` · ${tags.join(', ')}` : ''})`;
              }
            }
          } catch (_) {}
          done += 1;
          if (labelEl) labelEl.textContent = `Exporting ${done} / ${total}…`;
        }
      };

      const workers = Array.from({ length: Math.min(8, total) }, () => worker());
      await Promise.all(workers);

      const valid = entries.filter(Boolean);
      if (!valid.length) return;
      const mdLines = [
        `# ${state.appName || slug} (${(state.platform || 'APP').toUpperCase()})`,
        '',
        `- Screens exported: ${valid.length}`,
        `- Source: ${location.href}`,
        '',
        '## Screens',
        ...manifestRows.filter(Boolean)
      ].join('\n');
      valid.unshift({ name: `${slug}/index.md`, data: new TextEncoder().encode(mdLines) });

      if (labelEl) labelEl.textContent = 'Zipping…';
      const zipBlob = buildZipBlob(valid);
      const objUrl = URL.createObjectURL(zipBlob);
      const a = document.createElement('a');
      a.href = objUrl;
      a.download = state.selected.size > 0 ? `${slug}-selected-${valid.length - 1}.zip` : `${slug}-screens.zip`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(objUrl), 3000);
    });
    updateSelectionUi();
  }

  async function copyImageToClipboard(url, btn) {
    const orig = btn.innerHTML;
    try {
      const res = await fetch(url);
      const blob = await res.blob();
      let pngBlob = blob;
      if (blob.type !== 'image/png') {
        const bmp = await createImageBitmap(blob);
        const canvas = document.createElement('canvas');
        canvas.width = bmp.width;
        canvas.height = bmp.height;
        canvas.getContext('2d').drawImage(bmp, 0, 0);
        pngBlob = await new Promise((r) => canvas.toBlob(r, 'image/png'));
      }
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': pngBlob })]);
      btn.classList.add('ok');
      if (btn.classList.contains('ghost')) btn.textContent = 'Copied';
      setTimeout(() => {
        btn.classList.remove('ok');
        btn.innerHTML = orig;
      }, 1200);
    } catch (_) {
      try {
        await navigator.clipboard.writeText(url);
        if (btn.classList.contains('ghost')) {
          btn.textContent = 'URL copied';
          setTimeout(() => { btn.innerHTML = orig; }, 1200);
        }
      } catch (_) {}
    }
  }

  async function downloadImageUrl(url, filename) {
    try {
      const res = await fetch(url);
      const blob = await res.blob();
      const objUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = objUrl;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(objUrl), 1500);
    } catch (_) {
      window.open(url, '_blank', 'noopener,noreferrer');
    }
  }

  function startPrefetch() {
    if (!state.overlayOpen || !state.screens.length) return;
    const epoch = ++state.prefetchEpoch;
    const key = state.route && state.route.key;
    let cursor = 0;
    const step = () => {
      if (epoch !== state.prefetchEpoch || key !== (state.route && state.route.key)) return;
      let sid = null;
      while (cursor < state.screens.length) {
        const id = state.screens[cursor++];
        if (!state.cache.has(id) && !state.inflight.has(id)) {
          sid = id;
          break;
        }
      }
      if (!sid) return;
      runLimited(() => getScreenInfo(sid), 0)
        .then(() => setTimeout(step, 120))
        .catch(() => setTimeout(step, 1200));
    };
    setTimeout(step, 500);
  }

  function updateLoadProgress() {
    if (!state.overlayOpen || !state.screens.length) return;
    const total = state.screens.length;
    const loaded = Math.min(state.loadedCount, total);
    const active = state.concurrency > 0 || state.queue.length > 0;
    const bits = [`${total} screens`];
    if (state.platform) bits.push(state.platform.toUpperCase());
    if (active && loaded < total) {
      bits.push(`loading ${loaded}/${total}`);
      if (ovHeroPill) ovHeroPill.textContent = `Loading ${loaded} / ${total} screens…`;
    } else {
      if (ovHeroPill) ovHeroPill.textContent = 'Unlocked ✓';
    }
    ovSub.textContent = bits.join(' · ');
  }

  async function loadCard(card, idx) {
    const sid = state.screens[idx];
    if (!sid || card.dataset.loading === '1') return;
    card.dataset.loading = '1';
    card.classList.add('is-loading');
    card.classList.remove('err');
    updateLoadProgress();
    const existing = card.querySelector('.err');
    if (existing) existing.remove();
    const flag = card.querySelector('.retry-flag');
    if (flag) flag.remove();
    const ph = card.querySelector('.ph');
    const meta = state.screenMeta.get(sid);
    const hasCached = state.cache.has(sid) || !!readDiskCache(sid);
    if (meta && meta.placeholder && !hasCached && !card.querySelector('.blur-ph')) {
      if (ph) ph.classList.add('hide');
      const blur = new Image();
      blur.className = 'blur-ph';
      blur.alt = '';
      blur.decoding = 'async';
      blur.src = meta.placeholder;
      card.insertBefore(blur, card.firstChild);
    } else if (ph) {
      ph.classList.remove('hide');
    }

    try {
      const info = await runLimited(() => getScreenInfo(sid));
      if (!info.thumb) throw new Error('No image URL');
      await new Promise((resolve, reject) => {
        const img = new Image();
        img.decoding = 'async';
        img.alt = `Screen ${idx + 1}`;
        img.className = 'shot';
        img.onload = () => {
          if (ph) ph.classList.add('hide');
          img.classList.add('loaded');
          card.appendChild(img);
          card.dataset.ready = '1';
          card.dataset.loading = '0';
          card.classList.remove('is-loading');
          state.loadedCount += 1;
          updateLoadProgress();
          const blur = card.querySelector('.blur-ph');
          if (blur) setTimeout(() => blur.remove(), 260);
          resolve();
        };
        img.onerror = () => reject(new Error('Image failed to load'));
        img.src = info.thumb;
      });
    } catch (err) {
      card.dataset.loading = '0';
      card.classList.remove('is-loading');
      card.dataset.ready = 'err';
      updateLoadProgress();
      card.classList.add('err');
      if (ph) ph.classList.add('hide');
      const div = document.createElement('div');
      div.className = 'err';
      div.innerHTML = '<span class="err-txt">Failed to load</span><span class="err-sub">click to retry</span>';
      card.appendChild(div);
      const rf = document.createElement('span');
      rf.className = 'retry-flag';
      rf.textContent = '!';
      card.appendChild(rf);
    }
  }

  async function openFullResShortcut() {
    if (state.appLoading) return;
    if (!state.screens.length) {
      await ensureAppData(true);
      if (!state.screens.length) return;
    }
    openLightbox(0);
  }

  function openLightbox(idx) {
    if (idx < 0 || idx >= state.screens.length) return;
    state.lightboxIndex = idx;
    lb.classList.add('open');
    renderLightbox();
    syncKeys();
  }

  function closeLightbox() {
    if (state.lightboxIndex == null) return;
    state.lightboxIndex = null;
    state.currentLbUrl = null;
    lb.classList.remove('open', 'is-loading');
    lbFrame.innerHTML = '';
    lbPeekPrev.innerHTML = '';
    lbPeekNext.innerHTML = '';
    lbPeekPrev.hidden = true;
    lbPeekNext.hidden = true;
    lbDl.removeAttribute('href');
    syncKeys();
  }

  function stepLightbox(delta) {
    if (state.lightboxIndex == null) return;
    const next = state.lightboxIndex + delta;
    if (next < 0 || next >= state.screens.length) return;
    state.lightboxIndex = next;
    renderLightbox();
  }

  function pad3(n) {
    return String(n).padStart(3, '0');
  }

  function showLbImage(url, preview) {
    lbFrame.innerHTML = '';
    const img = new Image();
    img.alt = 'Screen preview';
    if (preview) img.className = 'preview';
    img.src = url;
    lbFrame.appendChild(img);
  }

  async function renderPeek(slotEl, targetIdx, expectedIdx) {
    slotEl.innerHTML = '';
    if (targetIdx < 0 || targetIdx >= state.screens.length) {
      slotEl.hidden = true;
      return;
    }
    slotEl.hidden = false;
    const sid = state.screens[targetIdx];
    const cached = state.cache.get(sid);
    const meta = state.screenMeta.get(sid);
    const quickUrl = (cached && (cached.mid || cached.thumb)) || (meta && meta.placeholder) || null;
    const setImg = (url) => {
      if (state.lightboxIndex !== expectedIdx || !url) return;
      slotEl.innerHTML = '';
      const img = new Image();
      img.alt = `Screen ${targetIdx + 1}`;
      img.src = url;
      slotEl.appendChild(img);
    };
    if (quickUrl) setImg(quickUrl);
    if (!cached || (!cached.mid && !cached.thumb)) {
      try {
        const info = await runLimited(() => getScreenInfo(sid), 0);
        setImg(info && (info.mid || info.thumb));
      } catch (_) {}
    }
  }

  function prefetchLbNeighbors(idx) {
    [idx + 1, idx + 2, idx - 1].forEach((nIdx) => {
      if (nIdx < 0 || nIdx >= state.screens.length) return;
      const sid = state.screens[nIdx];
      runLimited(() => getScreenInfo(sid), 0)
        .then((info) => {
          const url = info && (info.full || info.mid);
          if (url) {
            const preload = new Image();
            preload.src = url;
          }
        })
        .catch(() => {});
    });
  }

  async function renderLightbox() {
    const idx = state.lightboxIndex;
    if (idx == null) return;
    const total = state.screens.length;
    const sid = state.screens[idx];
    lbApp.textContent = state.appName || (state.route && state.route.pretty) || 'App';
    lbCnt.textContent = `#${pad3(idx + 1)} / ${pad3(total)} · 1920w`;
    state.currentLbUrl = null;
    lbDl.removeAttribute('href');
    lbPrev.disabled = idx === 0;
    lbNext.disabled = idx === total - 1;
    lb.classList.add('is-loading');
    renderPeek(lbPeekPrev, idx - 1, idx);
    renderPeek(lbPeekNext, idx + 1, idx);

    const cached = state.cache.get(sid);
    const meta = state.screenMeta.get(sid);
    const previewUrl = (cached && (cached.thumb || cached.mid)) || (meta && meta.placeholder) || null;
    if (previewUrl) {
      showLbImage(previewUrl, true);
    } else {
      lbFrame.innerHTML = `<div class="lb-skel${isWebPlatform() ? ' is-web' : ''}"><div class="spin"></div></div>`;
    }

    try {
      const info = await runLimited(() => getScreenInfo(sid));
      if (state.lightboxIndex !== idx) return;
      const url = info.full || info.mid || info.thumb;
      if (!url) throw new Error('No image URL');
      state.currentLbUrl = url;
      lbDl.href = url;
      if (previewUrl && previewUrl === url) {
        lb.classList.remove('is-loading');
        showLbImage(url, false);
        prefetchLbNeighbors(idx);
        return;
      }
      const full = new Image();
      full.alt = `Screen ${idx + 1}`;
      full.className = 'entering';
      full.onload = () => {
        if (state.lightboxIndex !== idx) return;
        lb.classList.remove('is-loading');
        lbFrame.innerHTML = '';
        lbFrame.appendChild(full);
        requestAnimationFrame(() => full.classList.add('loaded'));
        prefetchLbNeighbors(idx);
      };
      full.onerror = () => {
        if (state.lightboxIndex !== idx) return;
        lb.classList.remove('is-loading');
        if (!previewUrl) lbFrame.innerHTML = '<div class="lb-loading">Failed to load image</div>';
      };
      full.src = url;
    } catch (err) {
      if (state.lightboxIndex !== idx) return;
      lb.classList.remove('is-loading');
      if (!previewUrl) {
        lbFrame.innerHTML = `<div class="lb-loading">Failed to load: ${escapeHtml((err && err.message) || 'error')}</div>`;
      }
    }
  }

  function syncKeys() {
    const popupOpen = !!state.route && !state.launcherHidden && !state.overlayOpen;
    const need = state.lightboxIndex != null || state.overlayOpen || popupOpen;
    if (need && !state.keyHandler) {
      state.keyHandler = (e) => {
        if (state.lightboxIndex != null) {
          if (e.key === 'Escape') { e.preventDefault(); closeLightbox(); }
          else if (e.key === 'ArrowLeft') { e.preventDefault(); stepLightbox(-1); }
          else if (e.key === 'ArrowRight') { e.preventDefault(); stepLightbox(1); }
          return;
        }
        if (state.overlayOpen && e.key === 'Escape') {
          e.preventDefault();
          closeOverlay();
          return;
        }
        if (!state.launcherHidden && e.key === 'Escape') {
          e.preventDefault();
          state.launcherHidden = true;
          updateChrome();
          syncKeys();
          renderInline();
        }
      };
      window.addEventListener('keydown', state.keyHandler, true);
    } else if (!need && state.keyHandler) {
      window.removeEventListener('keydown', state.keyHandler, true);
      state.keyHandler = null;
    }
  }

  const PAGE_STYLE_ID = 'mobbin-unlocker-page-style';
  let decorateTimer = null;
  let pageObserver = null;

  function ensurePageStyle() {
    if (document.getElementById(PAGE_STYLE_ID)) return;
    const style = document.createElement('style');
    style.id = PAGE_STYLE_ID;
    style.textContent = `
      [data-mobbin-unlocker-badge] {
        background: #f4f4f5 !important;
        color: #0a0a0a !important;
        border-color: #f4f4f5 !important;
        font-weight: 700 !important;
        letter-spacing: 0.03em !important;
      }
      [data-mobbin-unlocker-paywall] {
        display: none !important;
      }
    `;
    document.head.appendChild(style);
  }

  function decoratePage() {
    if (!state.route || state.overlayOpen || state.lightboxIndex != null) return;
    ensurePageStyle();
    const host = document.getElementById('mobbin-unlocker-host');
    const inline = document.getElementById('mobbin-unlocker-inline-host');
    const scope = document.querySelector('main');
    if (!scope) return;

    const walker = document.createTreeWalker(scope, NodeFilter.SHOW_TEXT);
    let textNode;
    while ((textNode = walker.nextNode())) {
      if ((host && host.contains(textNode)) || (inline && inline.contains(textNode))) continue;
      const value = textNode.nodeValue;
      if (!value) continue;
      if (value.includes('Upgrade for full access to')) {
        textNode.nodeValue = value.replace(
          'Upgrade for full access to',
          'All screens unlocked by Mobbin Unlocker —'
        );
        const parentEl = textNode.parentElement;
        const paywallBox = parentEl && parentEl.closest('section, div[class]');
        if (paywallBox && paywallBox !== scope && !paywallBox.contains(scope)) {
          paywallBox.dataset.mobbinUnlockerPaywall = '1';
        }
      }
      if (textNode.nodeValue.includes('other apps and sites')) {
        textNode.nodeValue = textNode.nodeValue.replace(/ and [\d,]+ other apps and sites/, '');
      }
    }

    const nodes = scope.querySelectorAll('span, button, a');
    for (const el of nodes) {
      if ((host && host.contains(el)) || (inline && inline.contains(el))) continue;
      if (el.children.length) continue;
      const text = (el.textContent || '').trim();
      if (text === 'PRO') {
        el.textContent = 'UNLOCKED';
        el.title = 'Unlocked by Mobbin Unlocker';
        el.dataset.mobbinUnlockerBadge = '1';
        el.style.setProperty('background', '#f4f4f5', 'important');
        el.style.setProperty('color', '#0a0a0a', 'important');
        el.style.setProperty('letter-spacing', '0.03em', 'important');
        el.style.setProperty('font-weight', '700', 'important');
      } else if (text === 'Get Pro') {
        el.textContent = 'Unlocked ✓';
        el.title = 'Unlocked by Mobbin Unlocker';
      }
    }

    if (state.launcherHidden) ensureInlineUi();
    if (!state.appIcon || !state.appTagline) updateChrome();
  }

  function scheduleDecorate() {
    if (decorateTimer || !state.route) return;
    decorateTimer = setTimeout(() => {
      decorateTimer = null;
      if (typeof requestIdleCallback === 'function') {
        requestIdleCallback(() => decoratePage(), { timeout: 600 });
      } else {
        decoratePage();
      }
    }, 350);
  }

  function startPageObserver() {
    if (pageObserver || !document.body) return;
    pageObserver = new MutationObserver(() => scheduleDecorate());
    pageObserver.observe(document.body, { childList: true, subtree: true });
  }

  function syncRoute() {
    if (location.href === state.href) return;
    state.href = location.href;
    const route = parseRoute();
    const changed = (route && route.key) !== (state.route && state.route.key);
    state.route = route;
    if (!route) {
      state.appName = '';
      state.appTagline = '';
      state.appIcon = '';
      state.platform = '';
      state.screens = [];
      state.screenMeta.clear();
      state.screenTags.clear();
      state.selected.clear();
      state.selectMode = false;
      state.lastSelectedIdx = null;
      state.inflight.clear();
      state.prefetchEpoch += 1;
      state.appLoadedKey = null;
      state.appError = null;
      updateChrome();
      syncKeys();
      renderInline();
      if (state.overlayOpen) closeOverlay();
      closeLightbox();
      return;
    }
    updateChrome();
    syncKeys();
    scheduleDecorate();
    if (changed) {
      state.appName = route.pretty;
      state.appTagline = '';
      state.appIcon = '';
      state.platform = '';
      state.screens = [];
      state.screenMeta.clear();
      state.screenTags.clear();
      state.selected.clear();
      state.selectMode = false;
      state.lastSelectedIdx = null;
      state.cache.clear();
      state.inflight.clear();
      state.prefetchEpoch += 1;
      state.appLoadedKey = null;
      state.appError = null;
      state.loadedCount = 0;
      state.launcherHidden = false;
      closeLightbox();
      renderInline();
      if (state.overlayOpen) renderOverlay();
      updateChrome();
      syncKeys();
      ensureAppData();
    }
  }

  function boot() {
    buildUi();
    startPageObserver();
    state.href = '';
    syncRoute();
    setInterval(syncRoute, 700);
  }

  if (document.documentElement) boot();
  else document.addEventListener('DOMContentLoaded', boot, { once: true });
})();
