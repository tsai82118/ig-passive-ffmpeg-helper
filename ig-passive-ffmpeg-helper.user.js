// ==UserScript==
// @name               IG 最高畫質下載列（首頁瀑布流彈出・影音圖全能・共創・已下載記憶）
// @name:zh-CN         IG 最高画质下载栏（首页瀑布流弹出・影音图全能・共创・已下载记忆）
// @name:en            IG Passive FFmpeg Helper (Feed Auto-Popup, HDR/SDR Video, Original Photos & Local Memory)
// @namespace          local.ig.ffmpeg
// @version            4.1.0
// @author             tsai82118
// @license            MIT
// @homepageURL        https://github.com/tsai82118/ig-passive-ffmpeg-helper
// @supportURL         https://github.com/tsai82118/ig-passive-ffmpeg-helper/issues
// @downloadURL        https://raw.githubusercontent.com/tsai82118/ig-passive-ffmpeg-helper/main/ig-passive-ffmpeg-helper.user.js
// @updateURL          https://raw.githubusercontent.com/tsai82118/ig-passive-ffmpeg-helper/main/ig-passive-ffmpeg-helper.user.js
// @description        純被動偵測單/多創作者、限時動態／貼文／Reel 影音圖與 HDR/SDR，支援首頁瀑布流／燈箱自動彈出、拖放記憶位置、發文日期檔名、單篇已下載標記、作者主頁複製／被標記者主頁複製、登入牆/yt-dlp時間戳，以及進度條批次另存與失敗重試
// @description:zh-CN  纯被动检测单/多创作者、快拍/帖子/Reel 音视频与图片原图、HDR/SDR，支持首页瀑布流／灯箱自动弹出、拖放记忆位置、发文日期文件名、单篇已下载标记、作者主页复制／被标记者主页复制、登录墙/yt-dlp时间戳，以及进度条批量另存与失败重试
// @description:en     Passive-first Instagram helper for feed waterfall, Stories, HDR/SDR videos & original photos — PowerShell FFmpeg commands, unauthenticated yt-dlp routing, co-author & clean author/Story & tagged user profile URL support, date-stamped filenames, progress/retry batch saving, and local memory.
// @match              https://www.instagram.com/*
// @compatible         firefox
// @compatible         chrome
// @compatible         edge
// @grant              GM_registerMenuCommand
// @grant              GM_setClipboard
// @grant              GM_getValue
// @grant              GM_setValue
// @grant              GM_openInTab
// @grant              GM_download
// @grant              GM_xmlhttpRequest
// @grant              unsafeWindow
// @connect            cdninstagram.com
// @connect            fbcdn.net
// @noframes
// @run-at             document-start
// ==/UserScript==

(() => {
  'use strict';

  if (window.top !== window.self) return;

  // ====== 基本設定 ======
  const OUT_DIR = '$env:USERPROFILE\\Downloads';
  // false = 直接由瀏覽器存進預設下載資料夾（批次多圖推薦）；true = 每張都彈出「另存新檔」對話框
  const PHOTO_SAVE_AS_DIALOG = false;
  const PHOTO_RECOMMEND_THRESHOLD = 5; // 達 5 張以上亮燈推薦批次另存
  const MAX_FILENAME_LEN = 160;        // 檔名超過此長度時，多共創自動縮減為前兩位作者
  const MAX_DOWNLOADED_RECORDS = 3000; // 已下載貼文記憶上限（自動淘汰最舊）

  const LEGACY_WALL_KEY = 'ig_suspected_wall_accounts_v1';
  const HISTORY_STORE_KEY = 'ig_account_history_v2';
  const DOWNLOADED_STORE_KEY = 'ig_downloaded_posts_v1';
  const AUTO_MARK_VIDEO_KEY = 'ig_auto_mark_video_copy_v1';
  const POS_STORE_KEY = 'ig_panel_pos_v1';
  const PANEL_ROOT_ID = 'ig-passive-ffmpeg-helper-root';
  const FALLBACK_WINDOW_MS = 15 * 60 * 1000;

  const pageWin =
    typeof unsafeWindow !== 'undefined' && unsafeWindow
      ? unsafeWindow.self || unsafeWindow
      : window;

  const rawFetch =
    pageWin !== window && typeof window.fetch === 'function'
      ? window.fetch.bind(window)
      : typeof pageWin.fetch === 'function'
      ? pageWin.fetch.bind(pageWin)
      : null;

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const psQuote = (s) => "'" + String(s).replace(/'/g, "''") + "'";
  const psPathQuote = (p) =>
    /\$env:/i.test(p)
      ? '"' + String(p).replace(/[`"]/g, '`$&') + '"'
      : psQuote(p);

  const parseStrictInt = (v) =>
    typeof v === 'string' && /^\d+$/.test(v.trim()) ? parseInt(v.trim(), 10) : null;

  const pad2 = (n) => String(n).padStart(2, '0');
  const fmtTime = (ts) => {
    if (!ts) return '-';
    const d = new Date(ts);
    if (Number.isNaN(d.getTime())) return '-';
    return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
  };
  const fmtShortTime = (ts) => {
    if (!ts) return '';
    const d = new Date(ts);
    if (Number.isNaN(d.getTime())) return '';
    return `${pad2(d.getMonth() + 1)}/${pad2(d.getDate())} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
  };

  // 解析 IG 發文時間（Unix 秒/毫秒、數字字串、ISO 時間字串）-> 毫秒時間戳
  const parseIgDate = (raw) => {
    if (!raw && raw !== 0) return 0;
    if (typeof raw === 'number' && Number.isFinite(raw) && raw > 0) {
      return raw < 1e12 ? raw * 1000 : raw;
    }
    if (raw instanceof Date) return Number.isNaN(raw.getTime()) ? 0 : raw.getTime();
    const s = String(raw).trim();
    if (!s) return 0;
    if (/^\d{9,13}$/.test(s)) {
      const n = Number(s);
      return n < 1e12 ? n * 1000 : n;
    }
    const parsed = Date.parse(s);
    return Number.isNaN(parsed) ? 0 : parsed;
  };

  const fmtDateCompact = (raw) => {
    const ts = parseIgDate(raw);
    if (!ts) return '';
    const d = new Date(ts);
    if (Number.isNaN(d.getTime())) return '';
    return `${d.getFullYear()}${pad2(d.getMonth() + 1)}${pad2(d.getDate())}`;
  };

  const getCookie = (name) => {
    const m = (document.cookie || '').match(new RegExp(`(?:^|;\\s*)${name}=([^;]+)`));
    if (!m) return '';
    try {
      return decodeURIComponent(m[1]);
    } catch {
      return m[1];
    }
  };

  const IG_B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
  const shortcodeToPk = (code) => {
    if (!code) return '';
    const trimmed = code.length > 28 ? code.slice(0, -28) : code;
    if (!trimmed || trimmed.length > 14) return '';
    let pk = 0n;
    for (const ch of trimmed) {
      const idx = IG_B64.indexOf(ch);
      if (idx < 0) return '';
      pk = pk * 64n + BigInt(idx);
    }
    return pk > 0n ? pk.toString() : '';
  };

  const copyText = (text) => {
    try {
      GM_setClipboard(text);
      return true;
    } catch {
      try {
        navigator.clipboard?.writeText(text);
        return true;
      } catch {
        return false;
      }
    }
  };

  // ====== 統一檔名產生器：Instagram_作者(+共創)[_YYYYMMDD]_短碼[_p頁碼].ext ======
  const sanitizeToken = (s) => String(s || '').replace(/[^a-zA-Z0-9._-]/g, '');

  const buildMediaFilename = (authors, codeOrId, suffix = '', ext = 'mp4', createdAt = '') => {
    const cleanCode = sanitizeToken(codeOrId) || 'media';
    const cleanSuffix = sanitizeToken(suffix);
    const cleanExt = String(ext || 'mp4').replace(/[^a-zA-Z0-9]/g, '').toLowerCase() || 'mp4';
    const datePart = fmtDateCompact(createdAt);
    const dateSeg = datePart ? `_${datePart}` : '';
    const tail = `${dateSeg}_${cleanCode}${cleanSuffix}.${cleanExt}`;
    const prefix = 'Instagram_';

    const cleanAuthors = [...new Set((authors || []).map(sanitizeToken).filter(Boolean))];
    if (!cleanAuthors.length) {
      return `Instagram${tail}`;
    }

    let authorPart = cleanAuthors.join('+');
    if (prefix.length + authorPart.length + tail.length > MAX_FILENAME_LEN && cleanAuthors.length > 2) {
      authorPart = cleanAuthors.slice(0, 2).join('+');
    }
    // 二次防呆：若僅前 2 位作者加長短碼依然超過上限，安全截斷作者段
    const maxAuthorLen = Math.max(16, MAX_FILENAME_LEN - prefix.length - tail.length);
    if (authorPart.length > maxAuthorLen) {
      authorPart = authorPart.slice(0, maxAuthorLen).replace(/[+._-]+$/, '');
    }
    return `${prefix}${authorPart}${tail}`;
  };

  // ====== 本機帳號狀態記憶（登入牆時間戳 + 手動 yt-dlp 成功時間戳）======
  const normalizeUser = (u) =>
    typeof u === 'string' ? u.trim().replace(/^@/, '').toLowerCase() : '';

  const parseStoreObj = (key) => {
    try {
      const raw = GM_getValue(key, '');
      if (!raw) return null;
      const obj = typeof raw === 'string' ? JSON.parse(raw) : raw;
      return obj && typeof obj === 'object' ? obj : null;
    } catch {
      return null;
    }
  };

  const saveAccountMap = (map) => {
    try {
      GM_setValue(HISTORY_STORE_KEY, JSON.stringify(map));
    } catch {}
  };

  const loadAccountMap = () => {
    const v2 = parseStoreObj(HISTORY_STORE_KEY);
    if (v2) return v2;
    const legacy = parseStoreObj(LEGACY_WALL_KEY);
    if (legacy && Object.keys(legacy).length) {
      const migrated = {};
      for (const [u, rec] of Object.entries(legacy)) {
        const nu = normalizeUser(u);
        if (!nu || !rec) continue;
        const ts = Number(rec.updatedAt) || Date.now();
        migrated[nu] = {
          status: 'wall',
          wallCount: Number(rec.count) || 1,
          lastWallAt: ts,
          lastWallCode: String(rec.lastCode || ''),
          okCount: 0,
          lastOkAt: 0,
          lastOkCode: '',
          updatedAt: ts,
        };
      }
      saveAccountMap(migrated);
      return migrated;
    }
    return {};
  };

  const markWallAccount = (username, code) => {
    const u = normalizeUser(username);
    if (!u) return null;
    const map = loadAccountMap();
    const now = Date.now();
    const prev = map[u] || {
      status: 'wall',
      wallCount: 0,
      lastWallAt: 0,
      lastWallCode: '',
      okCount: 0,
      lastOkAt: 0,
      lastOkCode: '',
      updatedAt: 0,
    };
    const next = {
      ...prev,
      status: 'wall',
      wallCount: (prev.wallCount || 0) + 1,
      lastWallAt: now,
      lastWallCode: code || prev.lastWallCode || '',
      updatedAt: now,
    };
    map[u] = next;
    saveAccountMap(map);
    return next;
  };

  const markYtdlpOkAccount = (username, code) => {
    const u = normalizeUser(username);
    if (!u) return null;
    const map = loadAccountMap();
    const now = Date.now();
    const prev = map[u] || {
      status: 'ok',
      wallCount: 0,
      lastWallAt: 0,
      lastWallCode: '',
      okCount: 0,
      lastOkAt: 0,
      lastOkCode: '',
      updatedAt: 0,
    };
    const next = {
      ...prev,
      status: 'ok',
      okCount: (prev.okCount || 0) + 1,
      lastOkAt: now,
      lastOkCode: code || prev.lastOkCode || '',
      updatedAt: now,
    };
    map[u] = next;
    saveAccountMap(map);
    return next;
  };

  const removeAccountRecords = (usernames) => {
    const map = loadAccountMap();
    let removed = 0;
    for (const raw of usernames || []) {
      const u = normalizeUser(raw);
      if (u && map[u]) {
        delete map[u];
        removed++;
      }
    }
    if (removed) saveAccountMap(map);
    return removed;
  };

  // ====== 本機單篇「已下載」貼文記憶（上限 3000 筆）+ 自動標記開關 ======
  const getAutoMarkVideoCopy = () => {
    try { return Boolean(GM_getValue(AUTO_MARK_VIDEO_KEY, false)); } catch { return false; }
  };
  const setAutoMarkVideoCopy = (enabled) => {
    try { GM_setValue(AUTO_MARK_VIDEO_KEY, Boolean(enabled)); } catch {}
  };

  const loadDownloadedMap = () => parseStoreObj(DOWNLOADED_STORE_KEY) || {};
  const saveDownloadedMap = (map) => {
    try {
      const entries = Object.entries(map);
      if (entries.length > MAX_DOWNLOADED_RECORDS) {
        entries.sort((a, b) => (b[1]?.at || 0) - (a[1]?.at || 0));
        map = Object.fromEntries(entries.slice(0, MAX_DOWNLOADED_RECORDS));
      }
      GM_setValue(DOWNLOADED_STORE_KEY, JSON.stringify(map));
    } catch {}
  };

  const getTargetDownloadKeys = (ctx) => {
    if (!ctx) return [];
    const keys = [];
    const push = (k) => { if (k && !keys.includes(k)) keys.push(k); };
    const code = ctx.activeCode || ctx.pageCode || '';
    if (code) push(`code:${code}`);
    if (!code && ctx.storyId) push(`id:${ctx.storyId}`);
    if (!code && !ctx.storyId && ctx.candidates?.[0]?.id) push(`id:${ctx.candidates[0].id}`);
    return keys;
  };

  const getPostOwnerKey = (ctx) => {
    if (!ctx) return location.pathname;
    const keys = getTargetDownloadKeys(ctx);
    return keys[0] || location.pathname;
  };

  const getDownloadedRecord = (ctx) => {
    const keys = getTargetDownloadKeys(ctx);
    if (!keys.length) return null;
    const map = loadDownloadedMap();
    for (const k of keys) {
      if (map[k]) return { key: k, ...map[k] };
    }
    return null;
  };

  const markTargetDownloaded = (ctx, kind, count = 1) => {
    const keys = getTargetDownloadKeys(ctx);
    if (!keys.length) return null;
    const map = loadDownloadedMap();
    const code = ctx.activeCode || ctx.pageCode || ctx.storyId || '';
    const author = (ctx.authors || []).slice(0, 3).join('+');
    const entry = {
      at: Date.now(),
      kind: String(kind || 'media'),
      count: Number(count) || 1,
      code,
      author,
    };
    map[keys[0]] = entry;
    saveDownloadedMap(map);
    return { key: keys[0], ...entry };
  };

  const clearTargetDownloaded = (ctx) => {
    const keys = getTargetDownloadKeys(ctx);
    if (!keys.length) return 0;
    const map = loadDownloadedMap();
    let removed = 0;
    for (const k of keys) {
      if (map[k]) { delete map[k]; removed++; }
    }
    if (removed) saveDownloadedMap(map);
    return removed;
  };

  // ====== 懸浮列位置記憶 ======
  const loadSavedPos = () => {
    const obj = parseStoreObj(POS_STORE_KEY);
    if (obj && typeof obj.left === 'number' && typeof obj.top === 'number') {
      return { left: obj.left, top: obj.top };
    }
    return null;
  };
  const savePos = (left, top) => {
    try {
      GM_setValue(POS_STORE_KEY, JSON.stringify({ left: Math.round(left), top: Math.round(top) }));
    } catch {}
  };
  const clearSavedPos = () => {
    try {
      GM_setValue(POS_STORE_KEY, '');
    } catch {}
  };

  const lastUrlCopy = { code: '', authors: [], at: 0 };
  let lastCopiedPostKey = '';
  let photoDlBusy = false;

  // ====== XML / HDR 解析 ======
  const decodeXml = (s) =>
    s.replace(/&(?:amp|lt|gt|quot|apos|#39|#x([0-9a-f]+)|#(\d+));/gi, (m, hex, dec) => {
      if (hex) return String.fromCharCode(parseInt(hex, 16));
      if (dec) return String.fromCharCode(Number(dec));
      return { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&apos;': "'", '&#39;': "'" }[m.toLowerCase()] || m;
    });

  const parseAttrs = (text) => {
    const out = {};
    for (const m of text.matchAll(/([A-Za-z_][\w:.-]*)\s*=\s*(["'])([\s\S]*?)\2/g)) {
      out[m[1]] = decodeXml(m[3]);
    }
    return out;
  };

  const parseFps = (val) => {
    if (!val) return 0;
    const parts = String(val).split('/');
    if (parts.length === 2) {
      const n = Number(parts[0]);
      const d = Number(parts[1]);
      return d ? n / d : 0;
    }
    return Number(val) || 0;
  };

  const codecDetails = (codec = '') => {
    const parts = codec.toLowerCase().split('.');
    const d = { family: null, profile: null, bitDepth: null, primaries: null, transfer: null };
    if (parts[0] === 'vp09') {
      d.family = 'vp9';
      d.profile = parseStrictInt(parts[1]);
      d.bitDepth = parseStrictInt(parts[3]);
      d.primaries = parseStrictInt(parts[5]);
      d.transfer = parseStrictInt(parts[6]);
    } else if (parts[0] === 'av01') {
      d.family = 'av1';
      d.profile = parseStrictInt(parts[1]);
      d.bitDepth = parseStrictInt(parts[3]);
      d.primaries = parseStrictInt(parts[6]);
      d.transfer = parseStrictInt(parts[7]);
    }
    return d;
  };

  const cicpDetails = (text = '') => {
    const details = {};
    for (const m of text.matchAll(/<(?:SupplementalProperty|EssentialProperty)\b([^>]*)\/?>/gi)) {
      const attrs = parseAttrs(m[1]);
      const scheme = (attrs.schemeIdUri || '').toLowerCase();
      const val = parseStrictInt(attrs.value);
      if (val === null) continue;
      if (scheme.includes('colourprimaries') || scheme.includes('colorprimaries')) {
        details.primaries = val;
      } else if (scheme.includes('transfercharacteristics')) {
        details.transfer = val;
      }
    }
    return details;
  };

  const hdrKind = (attrs, context = '') => {
    const codec = codecDetails(attrs.codecs || '');
    if ((codec.family !== 'vp9' && codec.family !== 'av1') || codec.bitDepth !== 10) return null;
    if (codec.family === 'vp9' && codec.profile !== 2) return null;

    const cicp = cicpDetails(context);
    const primaries = codec.primaries !== null ? codec.primaries : (cicp.primaries ?? null);
    const transfer = codec.transfer !== null ? codec.transfer : (cicp.transfer ?? null);
    const tag = `${attrs.FBEncodingTag || ''} ${attrs.id || ''} ${context}`.toLowerCase();

    let kind = null;
    if (transfer === 18) kind = 'HLG';
    else if (transfer === 16) kind = 'HDR10';
    else if (transfer !== null) return null;
    else if (tag.includes('hlg') || tag.includes('arib-std-b67')) kind = 'HLG';
    else if (tag.includes('pq') || tag.includes('smpte2084')) kind = 'HDR10';
    else if (tag.includes('hdr')) kind = 'HDR';
    else return null;

    if (primaries !== null && primaries !== 9) return null;
    return kind;
  };

  const hdrRank = (kind) => (kind === 'HLG' || kind === 'HDR10' ? 2 : kind === 'HDR' ? 1 : 0);
  const isXheAac = (track) => (track.codecs || '').toLowerCase() === 'mp4a.40.42';

  const RESERVED_ROUTES = new Set([
    'p', 'reel', 'reels', 'tv', 'stories', 'explore', 'direct', 'accounts', 'api', 'graphql',
  ]);
  const NON_SHORTCODE_SEGMENTS = new Set([
    'audio', 'videos', 'following', 'favorites', 'liked_by', 'comments',
    'saved', 'tagged', 'channel', 'guides', 'highlights', 'create', 'effects',
  ]);

  const isShortcode = (s) =>
    typeof s === 'string' &&
    /^[A-Za-z0-9_-]{8,64}$/.test(s) &&
    /[A-Za-z]/.test(s) &&
    !NON_SHORTCODE_SEGMENTS.has(s.toLowerCase());

  const parseIgPostUrl = (rawUrl) => {
    const s = String(rawUrl || '').trim();
    if (!s || s === '#') return null;
    try {
      const u = new URL(s, location.origin);
      if (!/(?:^|\.)instagram\.com$/i.test(u.hostname)) return null;
      const path = u.pathname;
      if (/\/(?:liked_by|comments)(?:\/|$)/i.test(path)) return null;
      const m = path.match(/^\/(?:([A-Za-z0-9._]{1,30})\/)?(p|reel|reels|tv)\/([A-Za-z0-9_-]{6,64})(?:\/|$)/i);
      if (!m) return null;
      const urlUser = m[1] ? m[1].toLowerCase() : '';
      if (urlUser && RESERVED_ROUTES.has(urlUser)) return null;
      const rawKind = m[2].toLowerCase();
      const kind = rawKind === 'reels' ? 'reel' : rawKind;
      const code = m[3];
      if (NON_SHORTCODE_SEGMENTS.has(code.toLowerCase())) return null;
      if (!/[A-Za-z]/.test(code)) return null;
      return { code, kind, urlUser };
    } catch {
      return null;
    }
  };

  const getPageCode = () => parseIgPostUrl(location.pathname)?.code || '';
  const getPageKind = () => parseIgPostUrl(location.pathname)?.kind || 'p';

  const parseIgStoryUrl = (rawUrl = location.pathname) => {
    const s = String(rawUrl || '').trim();
    if (!s || s === '#') return null;
    try {
      const u = new URL(s, location.origin);
      if (!/(?:^|\.)instagram\.com$/i.test(u.hostname)) return null;
      const path = u.pathname;
      if (!path.startsWith('/stories/')) return null;
      const hm = path.match(/^\/stories\/highlights\/(\d{6,25})(?:\/(\d{6,25}))?(?:\/|$)/i);
      if (hm) {
        return {
          isStory: true,
          isHighlight: true,
          storyUser: '',
          highlightId: hm[1],
          storyId: hm[2] || '',
        };
      }
      const sm = path.match(/^\/stories\/([A-Za-z0-9._]{1,30})(?:\/(\d{6,25}))?(?:\/|$)/i);
      if (sm) {
        const storyUser = sm[1].toLowerCase();
        if (RESERVED_ROUTES.has(storyUser)) {
          return { isStory: true, isHighlight: false, storyUser: '', highlightId: '', storyId: sm[2] || '' };
        }
        return {
          isStory: true,
          isHighlight: false,
          storyUser,
          highlightId: '',
          storyId: sm[2] || '',
        };
      }
      return { isStory: true, isHighlight: false, storyUser: '', highlightId: '', storyId: '' };
    } catch {
      return null;
    }
  };

  const getPageStory = () => parseIgStoryUrl(location.pathname);

  // 從 Meta CDN 的 ig_cache_key 參數（Base64）反解媒體數字 PK（僅純文字解析）
  const extractMediaPkFromCacheKey = (rawUrl) => {
    if (!rawUrl || typeof rawUrl !== 'string') return '';
    try {
      const u = new URL(rawUrl, location.origin);
      const rawKey = u.searchParams.get('ig_cache_key') || '';
      if (!rawKey) return '';
      const head = rawKey.split('.')[0];
      if (!head) return '';
      let b64 = head.replace(/-/g, '+').replace(/_/g, '/');
      while (b64.length % 4) b64 += '=';
      if (typeof atob !== 'function') return '';
      const decoded = atob(b64);
      const pk = decoded.split('_')[0];
      return /^\d{6,25}$/.test(pk) ? pk : '';
    } catch {
      return '';
    }
  };

  const trackIdentity = (item) => {
    try {
      return `${new URL(item.url).pathname}|${item.width || 0}x${item.height || 0}`;
    } catch {
      return item.url;
    }
  };

  const urlPathname = (u) => {
    try {
      return new URL(u).pathname;
    } catch {
      return u;
    }
  };

  const guessImageExt = (url) => {
    try {
      const m = new URL(url).pathname.match(/\.(jpe?g|png|webp|heic|avif)$/i);
      if (m) return m[1].toLowerCase() === 'jpeg' ? 'jpg' : m[1].toLowerCase();
    } catch {}
    return 'jpg';
  };

  // 判斷是否為帶簽名參數的 Meta CDN 網址（重試時絕不可附加破快取參數以免破壞簽名）
  const isSignedMediaUrl = (raw) => {
    const u = String(raw || '');
    if (!u) return false;
    try {
      const parsed = new URL(u);
      if (/(?:^|\.)(?:cdninstagram\.com|fbcdn\.net)$/i.test(parsed.hostname)) return true;
      for (const k of ['oh', 'oe', '_nc_ohc', '_nc_ht', 'efg', 'ccb', 'sig', 'signature']) {
        if (parsed.searchParams.has(k)) return true;
      }
      return /[?&](?:oh|oe|efg|sig|signature)=/i.test(parsed.search);
    } catch {
      return /(?:cdninstagram\.com|fbcdn\.net|[?&](?:oh|oe|efg)=)/i.test(u);
    }
  };

  let bustSeq = 0;
  const appendCacheBuster = (url) => {
    if (!url || isSignedMediaUrl(url)) return url;
    const clean = String(url).replace(/([?&])download_timestamp=\d+&?/g, '$1').replace(/[?&]$/, '');
    const now = Date.now();
    bustSeq = now > bustSeq ? now : bustSeq + 1;
    return `${clean}${clean.includes('?') ? '&' : '?'}download_timestamp=${bustSeq}`;
  };

  const COMMENT_RE = /<!--[\s\S]*?-->/g;
  const SELF_CLOSING_RE = /<(?:Representation|AdaptationSet)\b[^>]*\/>/gi;
  const ADAPTATION_RE = /<AdaptationSet\b([^>]*(?<!\/))>([\s\S]*?)<\/AdaptationSet\s*>/gi;
  const REPRESENTATION_RE = /<Representation\b([^>]*(?<!\/))>([\s\S]*?)<\/Representation\s*>/gi;
  const BASE_URL_RE = /<BaseURL\b[^>]*>([\s\S]*?)<\/BaseURL\s*>/i;
  const BASE_URL_RE_G = /<BaseURL\b[^>]*>([\s\S]*?)<\/BaseURL\s*>/gi;

  // ====== 全域被動快取 & 手動 API 保護狀態 ======
  const cache = {
    buckets: new Map(),
    postMetaByCode: new Map(),
    postMetaById: new Map(),
    idToCode: new Map(),
    codeToId: new Map(),
    idToSlide: new Map(),
    anonIdx: 0,
    scannedScripts: new WeakSet(),
  };

  const apiState = {
    blocked: false,
    blockReason: '',
    busy: false,
    lastAt: 0,
    cooldownMs: 5000,
    queriedIds: new Set(),
  };

  let currentActiveCode = '';
  let currentActiveStoryId = '';
  const feedFocus = {
    hoveredCard: null,
    hoveredScrollY: 0,
    panelHovered: false,
    lockedActive: null,
  };

  let uiUpdateTimer = null;
  const scheduleUiUpdate = (delay = 180) => {
    if (uiUpdateTimer) return;
    uiUpdateTimer = setTimeout(() => {
      uiUpdateTimer = null;
      updateUi();
    }, delay);
  };

  const getPostMeta = (code) => {
    if (!code) return null;
    if (!cache.postMetaByCode.has(code)) {
      if (cache.postMetaByCode.size > 500) {
        const pageCode = getPageCode();
        for (const [k] of cache.postMetaByCode) {
          if (k !== pageCode && k !== currentActiveCode) {
            cache.postMetaByCode.delete(k);
            break;
          }
        }
      }
      cache.postMetaByCode.set(code, {
        authors: [],
        taggedUsers: [],
        taggedSlides: {},
        isPrivate: code.length > 28 ? true : null,
        isCarousel: false,
        photos: [],
        createdAt: 0,
        productType: '',
      });
    }
    return cache.postMetaByCode.get(code);
  };

  const getPostMetaById = (mediaId) => {
    const id = String(mediaId || '').trim();
    if (!/^\d{6,25}$/.test(id)) return null;
    if (!cache.postMetaById.has(id)) {
      if (cache.postMetaById.size > 500) {
        const activeSid = currentActiveStoryId || getPageStory()?.storyId || '';
        for (const [k] of cache.postMetaById) {
          if (k !== activeSid) {
            cache.postMetaById.delete(k);
            break;
          }
        }
      }
      cache.postMetaById.set(id, {
        authors: [],
        taggedUsers: [],
        taggedSlides: {},
        isPrivate: null,
        isCarousel: false,
        photos: [],
        createdAt: 0,
        productType: '',
      });
    }
    return cache.postMetaById.get(id);
  };

  const pushAuthor = (arr, rawName) => {
    const u = normalizeUser(rawName);
    if (u && !RESERVED_ROUTES.has(u) && !arr.includes(u)) arr.push(u);
  };

  const cleanIgUsername = (rawName) => {
    const u = normalizeUser(rawName).replace(/\.+$/, '');
    if (!u || u.length > 30 || u.startsWith('.') || u.includes('..')) return '';
    if (!/^[a-z0-9._]+$/.test(u) || RESERVED_ROUTES.has(u)) return '';
    return u;
  };

  const pushTaggedUser = (target, rawName, slideIndex = 0) => {
    if (!target) return;
    const u = cleanIgUsername(rawName);
    if (!u) return;
    if (!Array.isArray(target.taggedUsers)) target.taggedUsers = [];
    if (!target.taggedUsers.includes(u)) target.taggedUsers.push(u);
    if (slideIndex > 0) {
      if (!target.taggedSlides || typeof target.taggedSlides !== 'object') target.taggedSlides = {};
      if (!Array.isArray(target.taggedSlides[u])) target.taggedSlides[u] = [];
      if (!target.taggedSlides[u].includes(slideIndex)) {
        target.taggedSlides[u].push(slideIndex);
        target.taggedSlides[u].sort((a, b) => a - b);
      }
    }
  };

  const mergeTaggedFrom = (target, src) => {
    if (!target || !src) return;
    const slidesMap = src.taggedSlides && typeof src.taggedSlides === 'object' ? src.taggedSlides : {};
    for (const u of src.taggedUsers || []) {
      const slides = Array.isArray(slidesMap[u]) ? slidesMap[u] : [];
      if (slides.length) {
        for (const s of slides) pushTaggedUser(target, u, s);
      } else {
        pushTaggedUser(target, u, 0);
      }
    }
  };

  const addPhotoToMeta = (meta, photo) => {
    if (!meta || !photo?.url) return;
    const pPath = urlPathname(photo.url);
    const existing = meta.photos.find(
      (x) => (photo.slideIndex && x.slideIndex === photo.slideIndex) || urlPathname(x.url) === pPath
    );
    if (existing) {
      if ((photo.width * photo.height) > (existing.width * existing.height)) {
        Object.assign(existing, photo);
      }
      return;
    }
    meta.photos.push(photo);
    meta.photos.sort((a, b) => (a.slideIndex || 0) - (b.slideIndex || 0));
  };

  const extractBestImage = (item) => {
    const pool = [];
    if (Array.isArray(item?.image_versions2?.candidates)) {
      for (const c of item.image_versions2.candidates) {
        if (typeof c?.url === 'string' && c.url.startsWith('https://')) {
          pool.push({ url: c.url, width: Number(c.width) || 0, height: Number(c.height) || 0 });
        }
      }
    }
    if (Array.isArray(item?.display_resources)) {
      for (const r of item.display_resources) {
        if (typeof r?.src === 'string' && r.src.startsWith('https://')) {
          pool.push({
            url: r.src,
            width: Number(r.config_width) || 0,
            height: Number(r.config_height) || 0,
          });
        }
      }
    }
    const fallbackUrl = item?.display_url || item?.display_uri;
    if (typeof fallbackUrl === 'string' && fallbackUrl.startsWith('https://')) {
      pool.push({
        url: fallbackUrl,
        width: Number(item?.original_width || item?.dimensions?.width) || 0,
        height: Number(item?.original_height || item?.dimensions?.height) || 0,
      });
    }
    if (!pool.length) return null;
    pool.sort((a, b) => (b.width * b.height) - (a.width * a.height));
    return pool[0];
  };

  const isItemVideo = (item) =>
    Boolean(
      item &&
        typeof item === 'object' &&
        (item.media_type === 2 ||
          item.is_video === true ||
          (Array.isArray(item.video_versions) && item.video_versions.length > 0) ||
          (typeof item.video_dash_manifest === 'string' && item.video_dash_manifest.includes('<MPD')) ||
          (typeof item.video_url === 'string' && item.video_url.startsWith('https://')))
    );

  const getBucket = (key, code = '', slideIndex = 0) => {
    if (!cache.buckets.has(key)) {
      if (cache.buckets.size > 200) {
        const pageCode = getPageCode();
        const activeSid = currentActiveStoryId || getPageStory()?.storyId || '';
        for (const [k, v] of cache.buckets) {
          if (v.code !== pageCode && v.code !== currentActiveCode && v.id !== activeSid) {
            cache.buckets.delete(k);
            break;
          }
        }
      }
      cache.buckets.set(key, {
        id: key,
        code,
        slideIndex: slideIndex || 0,
        authors: [],
        taggedUsers: [],
        taggedSlides: {},
        isPrivate: code && code.length > 28 ? true : null,
        createdAt: 0,
        videos: [],
        audios: [],
        progressive: [],
      });
    }
    const b = cache.buckets.get(key);
    if (code && !b.code) b.code = code;
    if (slideIndex && !b.slideIndex) b.slideIndex = slideIndex;
    if (code && code.length > 28) b.isPrivate = true;
    return b;
  };

  const addTrack = (arr, item) => {
    if (!item.url) return;
    const id = trackIdentity(item);
    const prev = arr.find((x) => trackIdentity(x) === id);
    if (prev) {
      if (!prev.hdrKind && item.hdrKind) prev.hdrKind = item.hdrKind;
      if (!prev.codecs && item.codecs) prev.codecs = item.codecs;
      if (!prev.bandwidth && item.bandwidth) prev.bandwidth = item.bandwidth;
      if (!prev.fps && item.fps) prev.fps = item.fps;
      if (!prev.width && item.width) prev.width = item.width;
      if (!prev.height && item.height) prev.height = item.height;
      return;
    }
    arr.push(item);
  };

  const parseMpd = (rawXml, bucket, source) => {
    let xml = rawXml;
    let prevXml;
    do {
      prevXml = xml;
      xml = xml.replace(COMMENT_RE, '');
    } while (xml !== prevXml);
    const adaptations = [...xml.matchAll(ADAPTATION_RE)];
    const blocks = adaptations.length
      ? adaptations.map((m) => ({ setAttrs: parseAttrs(m[1]), body: m[2] }))
      : [{ setAttrs: {}, body: xml }];

    for (const { setAttrs, body } of blocks) {
      const adaptationContext = body
        .replace(REPRESENTATION_RE, '')
        .replace(SELF_CLOSING_RE, '')
        .replace(BASE_URL_RE_G, '');

      for (const m of body.matchAll(REPRESENTATION_RE)) {
        const repAttrsStr = m[1];
        const repBody = m[2];
        const attrs = { ...setAttrs, ...parseAttrs(repAttrsStr) };
        const urlMatch = repBody.match(BASE_URL_RE);
        if (!urlMatch) continue;
        const url = decodeXml(urlMatch[1].trim());
        if (!url.toLowerCase().startsWith('https://')) continue;

        const mime = (attrs.mimeType || '').toLowerCase();
        const ctype = (attrs.contentType || '').toLowerCase();
        const isVideo = mime.startsWith('video/') || ctype === 'video';
        const isAudio = mime.startsWith('audio/') || ctype === 'audio';
        if (!isVideo && !isAudio) continue;

        if (isVideo) {
          const repContext = `${adaptationContext} ${repAttrsStr} ${repBody.replace(BASE_URL_RE_G, '')}`;
          addTrack(bucket.videos, {
            url,
            width: Number(attrs.width) || 0,
            height: Number(attrs.height) || 0,
            bandwidth: Number(attrs.bandwidth) || 0,
            fps: parseFps(attrs.frameRate),
            codecs: attrs.codecs || '',
            hdrKind: hdrKind(attrs, repContext),
            source: `${source}/MPD`,
          });
        } else {
          addTrack(bucket.audios, {
            url,
            bandwidth: Number(attrs.FBAvgBitrate) || Number(attrs.bandwidth) || 0,
            codecs: attrs.codecs || '',
            asr: Number(attrs.audioSamplingRate) || 0,
            source: `${source}/MPD`,
          });
        }
      }
    }
  };

  const extractCoauthors = (node) => {
    const raw = node?.coauthor_producers;
    if (!raw || typeof raw !== 'object') return [];
    const list = Array.isArray(raw) ? raw : Object.values(raw);
    return list.filter((x) => x && typeof x === 'object' && typeof x.username === 'string');
  };

  const extractTaggedFromAltText = (alt) => {
    if (typeof alt !== 'string' || !alt) return [];
    const m = alt.match(/tagging\s+(@[A-Za-z0-9._]+(?:\s*(?:,\s*and\b|,|and\b|&|、|和)\s*@[A-Za-z0-9._]+)*)/i);
    if (!m) return [];
    const out = [];
    for (const hm of m[1].matchAll(/@([A-Za-z0-9._]{1,30})/g)) {
      const u = cleanIgUsername(hm[1]);
      if (u && !out.includes(u)) out.push(u);
    }
    return out;
  };

  const extractTaggedUsers = (node) => {
    if (!node || typeof node !== 'object') return [];
    const out = [];
    const add = (raw) => {
      const u = cleanIgUsername(raw);
      if (u && !out.includes(u)) out.push(u);
    };

    const collectUsertagList = (rawList) => {
      if (!Array.isArray(rawList)) return;
      for (const item of rawList) {
        if (!item || typeof item !== 'object') continue;
        add(item.user?.username ?? item.node?.user?.username ?? item.username);
      }
    };

    // 1. 貼文 / 輪播 / Reel 正式人物標籤
    if (node.usertags) {
      if (Array.isArray(node.usertags)) collectUsertagList(node.usertags);
      else {
        collectUsertagList(node.usertags.in);
        collectUsertagList(node.usertags.nodes);
      }
    }
    if (Array.isArray(node.edge_media_to_tagged_user?.edges)) {
      collectUsertagList(node.edge_media_to_tagged_user.edges);
    }
    if (Array.isArray(node.fb_user_tags?.in)) {
      collectUsertagList(node.fb_user_tags.in);
    }

    // 2. 限時動態（Stories）@提及貼紙（嚴格不讀貼文 caption）
    if (Array.isArray(node.story_bloks_stickers)) {
      for (const s of node.story_bloks_stickers) {
        const mention = s?.bloks_sticker?.sticker_data?.ig_mention || s?.sticker_data?.ig_mention;
        if (mention) add(mention.username ?? mention.user?.username);
      }
    }
    if (Array.isArray(node.reel_mentions)) {
      for (const m of node.reel_mentions) {
        add(m?.user?.username ?? m?.username);
      }
    }
    if (Array.isArray(node.story_mentions)) {
      for (const m of node.story_mentions) {
        add(m?.user?.username ?? m?.username);
      }
    }
    if (Array.isArray(node.tappable_elements)) {
      for (const el of node.tappable_elements) {
        if (el?.ig_mention) add(el.ig_mention.username ?? el.ig_mention.user?.username);
        if (el?.reel_mention) add(el.reel_mention.user?.username ?? el.reel_mention.username);
      }
    }

    // 3. IG 系統無障礙文字（僅解析 "tagging @..."，不讀用戶內文 caption）
    if (typeof node.accessibility_caption === 'string') {
      for (const u of extractTaggedFromAltText(node.accessibility_caption)) add(u);
    }

    return out;
  };

  const walk = (node, source, ctxCode = '', ctxId = '', ctxSlide = 0, ctxReelOwner = null) => {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) {
      for (const item of node) walk(item, source, ctxCode, ctxId, ctxSlide, ctxReelOwner);
      return;
    }

    const ownCode = isShortcode(node.code)
      ? node.code
      : isShortcode(node.shortcode)
      ? node.shortcode
      : '';
    const curCode = ownCode || ctxCode;

    const rawId = node.pk ?? node.id;
    const ownId =
      rawId != null && (typeof rawId === 'string' || typeof rawId === 'number')
        ? String(rawId).split('_')[0]
        : '';
    const numericOwnId = /^\d{6,}$/.test(ownId) ? ownId : '';
    const curId = numericOwnId || ctxId;

    if (numericOwnId && curCode) {
      cache.idToCode.set(numericOwnId, curCode);
      if (!ctxSlide && !cache.codeToId.has(curCode)) cache.codeToId.set(curCode, numericOwnId);
      if (ctxSlide) cache.idToSlide.set(numericOwnId, ctxSlide);
    }

    const hasImageCandidates = Boolean(
      (Array.isArray(node.image_versions2?.candidates) && node.image_versions2.candidates.length > 0) ||
        (Array.isArray(node.display_resources) && node.display_resources.length > 0)
    );

    const isMediaNode = Boolean(
      ownCode ||
        (numericOwnId && !ctxSlide && hasImageCandidates) ||
        node.video_versions ||
        node.video_dash_manifest ||
        node.dash_info ||
        node.carousel_media ||
        node.edge_sidecar_to_children ||
        node.coauthor_producers ||
        node.usertags ||
        node.edge_media_to_tagged_user ||
        node.story_bloks_stickers ||
        node.reel_mentions
    );

    if (isMediaNode) {
      const meta = curCode ? getPostMeta(curCode) : null;
      const metaById = numericOwnId && !ctxSlide ? getPostMetaById(numericOwnId) : null;
      const key = curId || (curCode ? `code_${curCode}` : '');
      const targetBucket =
        key && !node.carousel_media && !node.edge_sidecar_to_children
          ? getBucket(key, curCode, ctxSlide)
          : null;
      const metaTargets = [meta, metaById].filter(Boolean);

      const rawTs = node.taken_at ?? node.taken_at_timestamp;
      const ts = parseIgDate(rawTs);
      if (ts) {
        for (const m of metaTargets) {
          if (!m.createdAt) m.createdAt = ts;
        }
        if (targetBucket && !targetBucket.createdAt) targetBucket.createdAt = ts;
      }
      if (typeof node.product_type === 'string') {
        for (const m of metaTargets) {
          if (!m.productType) m.productType = node.product_type;
        }
      }

      const primaryCandidates = [node.user, node.owner].filter((o) => o && typeof o === 'object');
      for (const obj of primaryCandidates) {
        if (typeof obj.username === 'string') {
          for (const m of metaTargets) pushAuthor(m.authors, obj.username);
          if (targetBucket) pushAuthor(targetBucket.authors, obj.username);
        }
        if (typeof obj.is_private === 'boolean') {
          for (const m of metaTargets) {
            if (obj.is_private === true) m.isPrivate = true;
            else if (m.isPrivate === null) m.isPrivate = false;
          }
          if (targetBucket) {
            if (obj.is_private === true) targetBucket.isPrivate = true;
            else if (targetBucket.isPrivate === null) targetBucket.isPrivate = false;
          }
        }
      }

      if (ctxReelOwner && !ctxSlide) {
        if (ctxReelOwner.username) {
          for (const m of metaTargets) {
            if (!m.authors.length) pushAuthor(m.authors, ctxReelOwner.username);
          }
          if (targetBucket && !targetBucket.authors.length) pushAuthor(targetBucket.authors, ctxReelOwner.username);
        }
        if (typeof ctxReelOwner.isPrivate === 'boolean') {
          for (const m of metaTargets) {
            if (ctxReelOwner.isPrivate === true) m.isPrivate = true;
            else if (m.isPrivate === null) m.isPrivate = false;
          }
          if (targetBucket) {
            if (ctxReelOwner.isPrivate === true) targetBucket.isPrivate = true;
            else if (targetBucket.isPrivate === null) targetBucket.isPrivate = false;
          }
        }
      }

      for (const co of extractCoauthors(node)) {
        for (const m of metaTargets) pushAuthor(m.authors, co.username);
        if (targetBucket) pushAuthor(targetBucket.authors, co.username);
      }

      for (const tu of extractTaggedUsers(node)) {
        for (const m of metaTargets) pushTaggedUser(m, tu, ctxSlide);
        if (targetBucket) pushTaggedUser(targetBucket, tu, ctxSlide);
      }

      const capUser = node.caption?.user?.username;
      if (typeof capUser === 'string') {
        for (const m of metaTargets) {
          if (!m.authors.length) pushAuthor(m.authors, capUser);
        }
        if (targetBucket && !targetBucket.authors.length) pushAuthor(targetBucket.authors, capUser);
      }
    }

    const carouselSlides = Array.isArray(node.carousel_media)
      ? node.carousel_media
      : Array.isArray(node.edge_sidecar_to_children?.edges)
      ? node.edge_sidecar_to_children.edges.map((e) => e?.node).filter(Boolean)
      : null;

    if (carouselSlides && carouselSlides.length && curCode) {
      const meta = getPostMeta(curCode);
      meta.isCarousel = true;
      carouselSlides.forEach((slide, idx) => {
        if (!slide || typeof slide !== 'object') return;
        const slideIndex = idx + 1;
        const slideRawId = slide.pk ?? slide.id;
        const slideIdStr = slideRawId != null ? String(slideRawId).split('_')[0] : '';
        const slideNumId = /^\d{6,}$/.test(slideIdStr) ? slideIdStr : '';
        if (slideNumId) {
          cache.idToCode.set(slideNumId, curCode);
          cache.idToSlide.set(slideNumId, slideIndex);
        }
        for (const tu of extractTaggedUsers(slide)) {
          pushTaggedUser(meta, tu, slideIndex);
        }
        if (isItemVideo(slide)) {
          walk(slide, source, curCode, slideNumId || `slide_${curCode}_${slideIndex}`, slideIndex);
        } else {
          const img = extractBestImage(slide);
          if (img) addPhotoToMeta(meta, { ...img, slideIndex });
        }
      });
    } else if (
      (ownCode || numericOwnId) &&
      !ctxSlide &&
      !isItemVideo(node) &&
      node.media_type !== 2 &&
      node.media_type !== 8 &&
      !node.video_duration &&
      !node.dash_info &&
      (node.media_type === 1 ||
        node.is_video === false ||
        node.__typename === 'GraphImage' ||
        node.__typename === 'XDTGraphImage' ||
        (Array.isArray(node.image_versions2?.candidates) && node.image_versions2.candidates.length > 0))
    ) {
      const img = extractBestImage(node);
      if (img) {
        if (ownCode) addPhotoToMeta(getPostMeta(ownCode), { ...img, slideIndex: 1 });
        if (numericOwnId) addPhotoToMeta(getPostMetaById(numericOwnId), { ...img, slideIndex: 1 });
      }
    }

    for (const v of Object.values(node)) {
      if (typeof v === 'string' && v.includes('<MPD') && v.includes('<Representation')) {
        const key =
          curId ||
          (curCode ? (ctxSlide ? `slide_${curCode}_${ctxSlide}` : `code_${curCode}`) : `anon_${++cache.anonIdx}`);
        parseMpd(v, getBucket(key, curCode, ctxSlide), source);
      }
    }

    if (Array.isArray(node.all_video_dash_prefetch_representations)) {
      for (const entry of node.all_video_dash_prefetch_representations) {
        if (!Array.isArray(entry?.representations)) continue;
        const key = String(entry.video_id || `anon_${++cache.anonIdx}`).split('_')[0];
        const mappedCode = cache.idToCode.get(key) || curCode;
        const mappedSlide = cache.idToSlide.get(key) || ctxSlide;
        const b = getBucket(key, mappedCode, mappedSlide);
        for (const r of entry.representations) {
          if (!r?.base_url) continue;
          const isAudio = (r.mime_type || '').toLowerCase().startsWith('audio/');
          if (isAudio) {
            addTrack(b.audios, {
              url: r.base_url,
              bandwidth: Number(r.bandwidth) || 0,
              codecs: r.codecs || '',
              asr: 0,
              source: `${source}/prefetch`,
            });
          } else {
            addTrack(b.videos, {
              url: r.base_url,
              width: Number(r.width) || 0,
              height: Number(r.height) || 0,
              bandwidth: Number(r.bandwidth) || 0,
              fps: 0,
              codecs: r.codecs || '',
              hdrKind: hdrKind({ codecs: r.codecs || '', id: String(r.id || '') }),
              source: `${source}/prefetch`,
            });
          }
        }
      }
    }

    if (Array.isArray(node.video_versions) && node.video_versions.length) {
      const key =
        curId ||
        (curCode ? (ctxSlide ? `slide_${curCode}_${ctxSlide}` : `code_${curCode}`) : `anon_${++cache.anonIdx}`);
      const b = getBucket(key, curCode, ctxSlide);
      for (const v of node.video_versions) {
        if (!v?.url) continue;
        addTrack(b.progressive, {
          url: v.url,
          width: Number(v.width) || 0,
          height: Number(v.height) || 0,
          type: v.type ?? '',
          source: `${source}/video_versions`,
        });
      }
    }
    if (typeof node.video_url === 'string' && node.video_url.startsWith('https://')) {
      const key =
        curId ||
        (curCode ? (ctxSlide ? `slide_${curCode}_${ctxSlide}` : `code_${curCode}`) : `anon_${++cache.anonIdx}`);
      const b = getBucket(key, curCode, ctxSlide);
      addTrack(b.progressive, {
        url: node.video_url,
        width: Number(node.dimensions?.width) || 0,
        height: Number(node.dimensions?.height) || 0,
        type: 'video_url',
        source: `${source}/video_url`,
      });
    }

    for (const [k, val] of Object.entries(node)) {
      if (
        k === 'carousel_media' ||
        k === 'edge_sidecar_to_children' ||
        k === 'usertags' ||
        k === 'fb_user_tags' ||
        k === 'edge_media_to_tagged_user' ||
        k === 'story_bloks_stickers' ||
        k === 'reel_mentions' ||
        k === 'story_mentions' ||
        k === 'facepile_top_likers'
      ) continue;
      if (val && typeof val === 'object') {
        let nextReelOwner = null;
        if (k === 'items' && Array.isArray(val)) {
          const ownerObj =
            node.user && typeof node.user === 'object'
              ? node.user
              : node.owner && typeof node.owner === 'object'
              ? node.owner
              : null;
          nextReelOwner =
            ownerObj && typeof ownerObj.username === 'string'
              ? {
                  username: ownerObj.username,
                  isPrivate: typeof ownerObj.is_private === 'boolean' ? ownerObj.is_private : null,
                }
              : ctxReelOwner;
        }
        walk(val, source, curCode, curId, ctxSlide, nextReelOwner);
      }
    }
  };

  const hasMediaHint = (txt) =>
    Boolean(
      txt &&
        (txt.includes('<MPD') ||
          txt.includes('\\u003cMPD') ||
          txt.includes('\\u003CMPD') ||
          txt.includes('dash_manifest') ||
          txt.includes('all_video_dash_prefetch_representations') ||
          txt.includes('video_versions') ||
          txt.includes('"video_url"') ||
          txt.includes('carousel_media') ||
          txt.includes('image_versions2') ||
          txt.includes('display_resources') ||
          txt.includes('usertags') ||
          txt.includes('edge_media_to_tagged_user') ||
          txt.includes('story_bloks_stickers') ||
          txt.includes('reel_mentions'))
    );

  const parseJsonPayloads = (raw) => {
    const cleaned = raw.replace(/^\s*for\s*\(\s*;\s*;\s*\)\s*;\s*/, '').trim();
    if (!cleaned) return [];
    try {
      return [JSON.parse(cleaned)];
    } catch {}
    const objs = [];
    for (const line of cleaned.split(/\r?\n/)) {
      const s = line.trim();
      if (!s || s[0] !== '{') continue;
      try {
        objs.push(JSON.parse(s));
      } catch {}
    }
    return objs;
  };

  const ingestText = (txt, source) => {
    if (!hasMediaHint(txt)) return;
    const payloads = parseJsonPayloads(txt);
    if (!payloads.length) return;
    for (const obj of payloads) walk(obj, source);
    scheduleUiUpdate();
  };

  const scanScriptTags = () => {
    if (!document?.querySelectorAll) return;
    document.querySelectorAll('script[type="application/json"]').forEach((s) => {
      if (cache.scannedScripts.has(s)) return;
      cache.scannedScripts.add(s);
      const t = s.textContent || '';
      if (!hasMediaHint(t)) return;
      for (const obj of parseJsonPayloads(t)) walk(obj, 'HTML');
    });
  };

  const onSpaRouteChange = () => {
    feedFocus.hoveredCard = null;
    feedFocus.lockedActive = null;
    scheduleUiUpdate(120);
  };

  // ====== 純被動旁聽 IG 自身的 fetch / XHR 回應 + SPA 路由監聽 ======
  const hookNetworkAndHistoryPassive = () => {
    const isIgApi = (u) => /\/(?:api\/)?graphql|\/api\/v1\//i.test(String(u || ''));

    const origFetch = pageWin.fetch;
    if (typeof origFetch === 'function') {
      pageWin.fetch = function (...args) {
        const p = origFetch.apply(this, args);
        try {
          const req = args[0];
          const url = typeof req === 'string' ? req : req?.url || '';
          if (isIgApi(url)) {
            p.then((res) => {
              if (!res || !res.ok) return;
              res.clone().text().then((txt) => ingestText(txt, 'GraphQL')).catch(() => {});
            }).catch(() => {});
          }
        } catch {}
        return p;
      };
    }

    const XHR = pageWin.XMLHttpRequest;
    if (XHR?.prototype) {
      const origOpen = XHR.prototype.open;
      const origSend = XHR.prototype.send;
      XHR.prototype.open = function (method, url, ...rest) {
        this.__igTrackUrl = typeof url === 'string' ? url : String(url || '');
        return origOpen.call(this, method, url, ...rest);
      };
      XHR.prototype.send = function (...args) {
        if (isIgApi(this.__igTrackUrl)) {
          this.addEventListener('load', () => {
            try {
              if (!this.responseType || this.responseType === 'text') {
                ingestText(this.responseText, 'GraphQL');
              }
            } catch {}
          });
        }
        return origSend.apply(this, args);
      };
    }

    try {
      const hist = pageWin.history;
      if (hist) {
        const origPush = hist.pushState;
        const origReplace = hist.replaceState;
        if (typeof origPush === 'function') {
          hist.pushState = function (...args) {
            const ret = origPush.apply(this, args);
            onSpaRouteChange();
            return ret;
          };
        }
        if (typeof origReplace === 'function') {
          hist.replaceState = function (...args) {
            const ret = origReplace.apply(this, args);
            onSpaRouteChange();
            return ret;
          };
        }
      }
      window.addEventListener('popstate', onSpaRouteChange);
    } catch {}
  };
  hookNetworkAndHistoryPassive();

  // ====== 手動單次 API 查詢（附冷卻、單片去重與自動熔斷）======
  const isRestrictedRedirect = (url) => {
    try {
      const path = new URL(url, location.origin).pathname;
      return (
        path === '/' ||
        /^\/(?:accounts\/(?:login|suspended|disabled)|challenge|checkpoint|consent)(?:\/|$)/i.test(path)
      );
    } catch {
      return false;
    }
  };

  const hasRestrictionSignal = (obj) => {
    if (!obj || typeof obj !== 'object') return false;
    if (obj.status === 'fail') return true;
    for (const k of ['challenge', 'challenge_required', 'checkpoint_url', 'feedback_required', 'feedback_url', 'spam']) {
      if (obj[k]) return true;
    }
    const sig = ['message', 'error_type', 'feedback_title', 'feedback_message']
      .map((k) => String(obj[k] || ''))
      .join(' ')
      .toLowerCase();
    return /challenge|checkpoint|login_required|login required|feedback_required|consent_required|rate.?limit|please wait|wait a few minutes|sentry_block|suspend|disabled|try again later|we restrict certain activity/i.test(sig);
  };

  const tripApiBreaker = (reason) => {
    apiState.blocked = true;
    apiState.blockReason = reason;
    updateUi();
    showToast(`⛔ 熔斷保護觸發（${reason}）：本次已停用 API 查詢，請先確認 IG 帳號狀態且勿重試`, true, 9000);
  };

  const resolveCurrentMediaId = (targetCode = '', targetStoryId = '') => {
    const ctxCode = targetCode || getPageCode();
    if (!ctxCode) {
      const sid = targetStoryId || getPageStory()?.storyId || '';
      if (sid && /^\d{6,25}$/.test(sid)) return { pageCode: '', mediaId: sid };
      return { pageCode: '', mediaId: '' };
    }
    scanScriptTags();
    const cachedId = cache.codeToId.get(ctxCode);
    if (cachedId && /^\d{6,}$/.test(cachedId)) return { pageCode: ctxCode, mediaId: cachedId };
    return { pageCode: ctxCode, mediaId: shortcodeToPk(ctxCode) };
  };

  const handleManualApiLookup = async () => {
    if (apiState.blocked) {
      showToast(`⛔ API 查詢已熔斷（${apiState.blockReason}），請確認帳號正常後再考慮使用`, true, 7000);
      return;
    }
    if (apiState.busy) return;
    if (!rawFetch) {
      showToast('找不到可用的原生 fetch，無法查詢 API', true);
      return;
    }

    const ctx = getCurrentCandidates();
    const { pageCode, mediaId } = resolveCurrentMediaId(ctx.activeCode, ctx.storyId);
    if (!mediaId || (!pageCode && !ctx.isStory)) {
      showToast('請先打開單篇貼文／Reel／限時動態，或聚焦動態流中的貼文後再點「⚠️ 查API」', true);
      return;
    }
    const isLoggedIn = /^\d+$/.test(getCookie('ds_user_id'));
    if (ctx.isStory && !isLoggedIn) {
      showToast('限時動態需在登入狀態下才能手動查詢 API', true);
      return;
    }
    if (apiState.queriedIds.has(mediaId)) {
      showToast(`本項 [${pageCode || mediaId}] 已查過 API，直接點下載按鈕即可`);
      return;
    }

    const elapsed = Date.now() - apiState.lastAt;
    if (elapsed < apiState.cooldownMs) {
      const waitSec = Math.ceil((apiState.cooldownMs - elapsed) / 1000);
      showToast(`冷卻保護中：請等 ${waitSec} 秒再查下一篇（避免連續請求）`, true);
      return;
    }

    apiState.busy = true;
    apiState.lastAt = Date.now();
    updateUi();

    const csrf = getCookie('csrftoken');

    try {
      let res;
      if (isLoggedIn) {
        const headers = {
          'X-IG-App-ID': '936619743392459',
          'X-Requested-With': 'XMLHttpRequest',
        };
        if (csrf) headers['X-CSRFToken'] = csrf;
        res = await rawFetch(`https://www.instagram.com/api/v1/media/${mediaId}/info/`, {
          method: 'GET',
          credentials: 'include',
          headers,
        });
      } else {
        const headers = {
          'Content-Type': 'application/x-www-form-urlencoded',
          'X-IG-App-ID': '936619743392459',
          'X-FB-Friendly-Name': 'PolarisLoggedOutDesktopWWWPostRootContentQuery',
        };
        if (csrf) headers['X-CSRFToken'] = csrf;
        const body =
          'doc_id=27130156389949648&variables=' +
          encodeURIComponent(JSON.stringify({ media_id: mediaId }));
        res = await rawFetch('https://www.instagram.com/api/graphql', {
          method: 'POST',
          credentials: 'omit',
          headers,
          body,
        });
      }

      if ([401, 403, 404, 429].includes(res.status)) {
        tripApiBreaker(`HTTP ${res.status}`);
        return;
      }
      if (res.url && isRestrictedRedirect(res.url)) {
        tripApiBreaker('被導向登入或驗證頁');
        return;
      }

      const txt = await res.text();
      const payloads = parseJsonPayloads(txt);
      if (!payloads.length) {
        if (/login|challenge|checkpoint/i.test(txt.slice(0, 1500))) {
          tripApiBreaker('回傳非 JSON 驗證頁');
        } else {
          showToast(`API 回傳非預期格式（HTTP ${res.status}），未重試`, true);
        }
        return;
      }

      for (const obj of payloads) {
        if (hasRestrictionSignal(obj)) {
          tripApiBreaker('JSON 含驗證或限流訊號');
          return;
        }
      }

      apiState.queriedIds.add(mediaId);
      if (pageCode) {
        cache.idToCode.set(mediaId, pageCode);
        cache.codeToId.set(pageCode, mediaId);
      }
      for (const obj of payloads) {
        walk(obj, isLoggedIn ? 'ManualWebAPI' : 'ManualPublicGQL', pageCode, mediaId, 0);
      }

      updateUi();
      const { candidates, pagePhotos } = getCurrentCandidates();
      const b = candidates[0];
      const v = b?.videos[0];
      if (v) {
        const tag = v.hdrKind ? `★${v.hdrKind} HDR` : 'SDR';
        showToast(
          `✓ API 查詢完成！最高：[${tag}] ${v.width}x${v.height} ${Math.round(v.bandwidth / 1000)}k ${(v.codecs || '').split('.')[0]}`,
          false,
          6000
        );
      } else if (pagePhotos.length) {
        showToast(`✓ API 查詢完成！偵測到 ${pagePhotos.length} 張原圖`, false, 5000);
      } else {
        showToast('✓ API 已回應，但未發現更高畫質的額外軌道', true, 5000);
      }
    } catch (err) {
      showToast(`API 查詢失敗：${err?.message || err}`, true, 5500);
    } finally {
      apiState.busy = false;
      updateUi();
    }
  };

  // ====== 彙整、首頁瀑布流／燈箱偵測、共創備援、輪播分桶與照片提取 ======
  const getUrlUsername = () => {
    const m = location.pathname.match(/^\/([A-Za-z0-9._]{1,30})\/(?:p|reel|reels|tv)\//);
    if (m && !RESERVED_ROUTES.has(m[1].toLowerCase())) return m[1].toLowerCase();
    const s = location.pathname.match(/^\/stories\/([A-Za-z0-9._]{1,30})\//);
    if (s && s[1].toLowerCase() !== 'highlights') return s[1].toLowerCase();
    return '';
  };

  const getProfilePageUsername = () => {
    const m = location.pathname.match(/^\/([A-Za-z0-9._]{1,30})(?:\/(?:reels|tagged|channel))?\/?$/);
    if (!m) return '';
    const u = m[1].toLowerCase();
    return RESERVED_ROUTES.has(u) ? '' : u;
  };

  const getFallbackAuthors = (pageCode) => {
    const found = [];
    pushAuthor(found, getUrlUsername());
    if (pageCode) {
      const canon = document.querySelector('link[rel="canonical"]')?.getAttribute('href') || '';
      if (canon.includes(pageCode)) {
        const cm = canon.match(/instagram\.com\/([A-Za-z0-9._]{1,30})\/(?:p|reel|reels|tv)\//i);
        if (cm) pushAuthor(found, cm[1]);
        const ogTitle = document.querySelector('meta[property="og:title"]')?.getAttribute('content') || '';
        const om = ogTitle.match(/\(@([A-Za-z0-9._]{1,30})\)/);
        if (om) pushAuthor(found, om[1]);
      }
    }
    return found;
  };

  const getCleanUrl = (code, kindHint = '', storyCtx = null) => {
    if (code) {
      let kind = kindHint;
      if (!kind) {
        if (location.pathname.includes('/reel')) kind = 'reel';
        else if (location.pathname.includes('/tv/')) kind = 'tv';
        else {
          const meta = cache.postMetaByCode.get(code);
          kind = meta?.productType === 'clips' ? 'reel' : 'p';
        }
      }
      if (kind === 'reels') kind = 'reel';
      if (kind !== 'reel' && kind !== 'tv') kind = 'p';
      return `https://www.instagram.com/${kind}/${code}/`;
    }
    const sInfo = storyCtx?.storyInfo || getPageStory();
    if (sInfo?.isStory) {
      if (sInfo.isHighlight && sInfo.highlightId) {
        return `https://www.instagram.com/stories/highlights/${sInfo.highlightId}/`;
      }
      const sUser = storyCtx?.storyUser || sInfo.storyUser || storyCtx?.authors?.[0] || '';
      const sId = storyCtx?.storyId || sInfo.storyId || '';
      if (sUser && sId) return `https://www.instagram.com/stories/${sUser}/${sId}/`;
      if (sUser) return `https://www.instagram.com/stories/${sUser}/`;
    }
    return `${location.origin}${location.pathname}`;
  };

  const isHiddenByAncestor = (el) => {
    if (!el) return true;
    if (el.closest?.('[hidden], .sf-hidden')) return true;
    let cur = el;
    while (cur && cur.nodeType === 1) {
      if (cur.hidden || cur.hasAttribute?.('hidden') || cur.classList?.contains?.('sf-hidden')) return true;
      const st = cur.style;
      if (st && (st.display === 'none' || st.visibility === 'hidden')) return true;
      cur = cur.parentElement;
    }
    return false;
  };

  const isElementVisibleInViewport = (el, vw, vh, minW = 1, minH = 1) => {
    if (!el) return null;
    const rect = el.getBoundingClientRect();
    if (rect.width < minW || rect.height < minH) return null;
    if (rect.bottom <= 0 || rect.top >= vh || rect.right <= 0 || rect.left >= vw) return null;
    const st = getComputedStyle(el);
    if (st.display === 'none' || st.visibility === 'hidden' || Number(st.opacity) === 0) return null;
    return rect;
  };

  const pickLargestSrcFromImg = (img) => {
    const candidates = [];
    const srcset = img.getAttribute?.('srcset') || img.srcset || '';
    if (srcset) {
      for (const part of srcset.split(',')) {
        const seg = part.trim();
        if (!seg) continue;
        const pieces = seg.split(/\s+/);
        const u = pieces[0];
        const desc = pieces[1] || '';
        const w = desc.endsWith('w') ? parseInt(desc, 10) || 0 : 0;
        if (u && u.startsWith('https://')) candidates.push({ url: u, width: w });
      }
    }
    const cur = img.currentSrc || img.src || img.getAttribute?.('src') || '';
    if (cur && cur.startsWith('https://')) {
      candidates.push({ url: cur, width: Number(img.naturalWidth) || 0 });
    }
    if (!candidates.length) return null;
    candidates.sort((a, b) => b.width - a.width);
    return candidates[0];
  };

  const extractDomPhotosFromArticle = (article) => {
    if (!article) return [];
    const photos = [];
    const seenPaths = new Set();
    const imgs = article.querySelectorAll('img');
    for (const img of imgs) {
      if (img.closest(`a[href*="/liked_by/"], #${PANEL_ROOT_ID}`)) continue;
      const alt = img.getAttribute?.('alt') || img.alt || '';
      if (/大頭貼|profile picture|avatar/i.test(alt)) continue;
      const rect = img.getBoundingClientRect?.() || { width: 0, height: 0 };
      if ((rect.width > 0 && rect.width < 140) || (rect.height > 0 && rect.height < 140)) continue;
      if (rect.width === 0 && rect.height === 0) {
        try {
          if (getComputedStyle(img).display === 'none') continue;
        } catch {}
        const nw = Number(img.naturalWidth) || Number(img.width) || 0;
        const nh = Number(img.naturalHeight) || Number(img.height) || 0;
        if ((nw > 0 && nw < 150) || (nh > 0 && nh < 150)) continue;
      }
      const best = pickLargestSrcFromImg(img);
      if (!best) continue;
      const pPath = urlPathname(best.url);
      if (seenPaths.has(pPath)) continue;
      seenPaths.add(pPath);
      photos.push({
        url: best.url,
        width: best.width || Number(img.naturalWidth) || 0,
        height: Number(img.naturalHeight) || 0,
        slideIndex: photos.length + 1,
      });
    }
    return photos;
  };

  const detectActiveStoryDom = (storyInfo) => {
    if (!storyInfo?.isStory || !document?.querySelectorAll) return null;
    try {
      const vw = window.innerWidth || 1280;
      const vh = window.innerHeight || 800;
      const cx = vw / 2;

      const isVisibleStoryEl = (el, minW = 180, minH = 180) => {
        if (!el || isHiddenByAncestor(el)) return null;
        if (el.closest?.(`#${PANEL_ROOT_ID}`)) return null;
        return isElementVisibleInViewport(el, vw, vh, minW, minH);
      };

      const scoreCenterEl = (rect) => {
        const area = rect.width * rect.height;
        const midX = (rect.left + rect.right) / 2;
        const distNorm = Math.abs(midX - cx) / Math.max(vw, 1);
        return area / (1 + distNorm * 4);
      };

      let bestVideo = null;
      for (const v of document.querySelectorAll('video')) {
        const rect = isVisibleStoryEl(v, 180, 180);
        if (!rect) continue;
        const centerScore = scoreCenterEl(rect);
        if (!bestVideo || centerScore > bestVideo.centerScore) {
          bestVideo = { el: v, rect, centerScore };
        }
      }

      const imgCandidates = [];
      for (const img of document.querySelectorAll('img')) {
        const rect = isVisibleStoryEl(img, 180, 180);
        if (!rect) continue;
        if (img.closest?.('a[href*="/p/"], a[href*="/reel/"], a[href*="/reels/"], a[href*="/tv/"], a[href*="/liked_by/"]')) {
          continue;
        }
        const alt = img.getAttribute?.('alt') || img.alt || '';
        if (/大頭貼|profile picture|avatar/i.test(alt)) continue;
        const best = pickLargestSrcFromImg(img);
        if (!best?.url) continue;
        try {
          if (/(?:^|\.)static\.cdninstagram\.com$/i.test(new URL(best.url).hostname)) continue;
        } catch {}
        const cachePk = extractMediaPkFromCacheKey(best.url);
        const exactIdMatch = Boolean(storyInfo.storyId && cachePk && cachePk === storyInfo.storyId);
        imgCandidates.push({
          el: img,
          rect,
          url: best.url,
          width: best.width,
          cachePk,
          exactIdMatch,
          centerScore: scoreCenterEl(rect),
        });
      }

      imgCandidates.sort(
        (a, b) =>
          (b.exactIdMatch ? 1 : 0) - (a.exactIdMatch ? 1 : 0) ||
          b.centerScore - a.centerScore
      );
      const bestImg = imgCandidates[0] || null;

      const hasVideo = Boolean(
        bestVideo && (!bestImg || !bestImg.exactIdMatch || bestVideo.centerScore >= bestImg.centerScore * 0.5)
      );

      const anchorEl = (hasVideo ? bestVideo?.el : bestImg?.el) || bestVideo?.el || bestImg?.el || null;
      let container = null;
      let cur = anchorEl?.parentElement || null;
      let depth = 0;
      while (cur && depth < 12) {
        const tag = cur.tagName;
        if (tag === 'BODY' || tag === 'HTML' || tag === 'MAIN') break;
        if (!isHiddenByAncestor(cur) && cur.querySelector?.('time[datetime]')) {
          container = cur;
          break;
        }
        if (tag === 'SECTION') {
          container = cur;
          break;
        }
        cur = cur.parentElement;
        depth++;
      }
      if (!container) {
        container = anchorEl?.closest?.('section') || document.body;
      }

      let createdAt = 0;
      if (container?.querySelectorAll) {
        for (const t of container.querySelectorAll('time[datetime]')) {
          if (isHiddenByAncestor(t)) continue;
          const ts = parseIgDate(t.getAttribute?.('datetime') || '');
          if (ts) {
            createdAt = ts;
            break;
          }
        }
      }

      const authors = [];
      if (container?.querySelectorAll) {
        for (const a of container.querySelectorAll('a[href]')) {
          if (isHiddenByAncestor(a)) continue;
          const rawHref = a.getAttribute?.('href') || a.href || '';
          try {
            const u = new URL(rawHref, location.origin);
            if (!/(?:^|\.)instagram\.com$/i.test(u.hostname)) continue;
            const um = u.pathname.match(/^\/([A-Za-z0-9._]{1,30})\/?$/);
            if (um && !RESERVED_ROUTES.has(um[1].toLowerCase())) {
              pushAuthor(authors, um[1]);
              break;
            }
          } catch {}
        }
      }

      return {
        hasVideo,
        storyId: storyInfo.storyId || (!hasVideo ? bestImg?.cachePk : '') || '',
        photo:
          !hasVideo && bestImg
            ? {
                url: bestImg.url,
                width: bestImg.width || Number(bestImg.el.naturalWidth) || Math.round(bestImg.rect.width) || 0,
                height: Number(bestImg.el.naturalHeight) || Math.round(bestImg.rect.height) || 0,
                slideIndex: 1,
              }
            : null,
        authors,
        createdAt,
      };
    } catch {
      return null;
    }
  };

  const extractFeedArticleMeta = (article, isModal = false) => {
    if (!article) return null;
    const timeEl = article.querySelector('time[datetime]') || article.querySelector('time');
    const timeLink = timeEl?.closest?.('a[href]') || null;

    let code = '';
    let kind = '';
    const authors = [];

    if (timeLink) {
      const tp = parseIgPostUrl(timeLink.getAttribute?.('href') || timeLink.href || '');
      if (tp) {
        code = tp.code;
        kind = tp.kind;
        if (tp.urlUser) pushAuthor(authors, tp.urlUser);
      }
    }

    const links = article.querySelectorAll('a[href]');
    for (const a of links) {
      const rawHref = a.getAttribute?.('href') || a.href || '';
      const parsed = parseIgPostUrl(rawHref);
      if (parsed) {
        if (!code) {
          code = parsed.code;
          kind = parsed.kind;
          if (parsed.urlUser) pushAuthor(authors, parsed.urlUser);
        } else if (parsed.code === code) {
          if (parsed.kind === 'reel' || parsed.kind === 'tv') kind = parsed.kind;
          if (parsed.urlUser) pushAuthor(authors, parsed.urlUser);
        }
        continue;
      }

      if (timeLink && typeof a.compareDocumentPosition === 'function') {
        if (a.classList?.contains('_aa1q') || a.closest?.('._aa1z')) continue;
        const isBeforeTime = Boolean(a.compareDocumentPosition(timeLink) & Node.DOCUMENT_POSITION_FOLLOWING);
        if (!isBeforeTime) continue;
        try {
          const u = new URL(rawHref, location.origin);
          if (!/(?:^|\.)instagram\.com$/i.test(u.hostname)) continue;
          if (u.search.includes('a_mpk=')) continue;
          const um = u.pathname.match(/^\/([A-Za-z0-9._]{1,30})\/?$/);
          if (um && !RESERVED_ROUTES.has(um[1].toLowerCase())) {
            pushAuthor(authors, um[1]);
          }
        } catch {}
      }
    }

    if (!code) return null;

    const createdAt = parseIgDate(timeEl?.getAttribute?.('datetime') || '');
    const hasVideo = Boolean(article.querySelector('video'));
    const slideCountHint = article.querySelectorAll('button[aria-label^="Go to slide"], div[aria-label^="Go to slide"]').length;

    const vw = window.innerWidth || 1280;
    const vh = window.innerHeight || 720;
    const rect = article.getBoundingClientRect();
    let mediaRect = rect;
    const mediaEl = article.querySelector('video') || article.querySelector('ul') || null;
    if (mediaEl) {
      const mr = isElementVisibleInViewport(mediaEl, vw, vh, 80, 80);
      if (mr) mediaRect = mr;
    } else {
      for (const img of article.querySelectorAll('img')) {
        if (img.closest(`a[href*="/liked_by/"], #${PANEL_ROOT_ID}`)) continue;
        const alt = img.getAttribute?.('alt') || '';
        if (/大頭貼|profile picture|avatar/i.test(alt)) continue;
        const ir = isElementVisibleInViewport(img, vw, vh, 120, 120);
        if (ir) {
          mediaRect = ir;
          break;
        }
      }
    }

    return {
      code,
      kind: kind || 'p',
      authors,
      createdAt,
      hasVideo,
      slideCountHint,
      isModal,
      card: article,
      rect,
      mediaRect,
    };
  };

  const detectActiveFeedPost = () => {
    try {
      const vw = window.innerWidth || 1280;
      const vh = window.innerHeight || 720;

      if (feedFocus.panelHovered && feedFocus.lockedActive && document.body?.contains(feedFocus.lockedActive.card)) {
        const refreshed = extractFeedArticleMeta(feedFocus.lockedActive.card, feedFocus.lockedActive.isModal);
        if (refreshed) {
          feedFocus.lockedActive = refreshed;
          return refreshed;
        }
      }

      // 優先級 1：貼文彈窗／全螢幕燈箱 ([role="dialog"])
      const dialogs = document.querySelectorAll('[role="dialog"]');
      for (const dlg of dialogs) {
        if (dlg.id === PANEL_ROOT_ID || dlg.closest(`#${PANEL_ROOT_ID}`) || dlg.querySelector(`#${PANEL_ROOT_ID}`)) continue;
        const dRect = isElementVisibleInViewport(dlg, vw, vh, 200, 160);
        if (!dRect) continue;
        const target = dlg.querySelector('article') || dlg;
        const meta = extractFeedArticleMeta(target, true);
        if (meta) {
          feedFocus.lockedActive = meta;
          return meta;
        }
      }

      // 優先級 2：首頁瀑布流可視貼文卡片 (<article>)
      let cards = document.querySelectorAll('main article');
      if (!cards.length) cards = document.querySelectorAll('article');
      if (!cards.length) {
        feedFocus.lockedActive = null;
        return null;
      }

      const focusY = vh * 0.42;
      const candidates = [];
      for (const card of cards) {
        if (card.closest(`#${PANEL_ROOT_ID}`)) continue;
        const rect = isElementVisibleInViewport(card, vw, vh, 120, 80);
        if (!rect || rect.bottom <= 56 || rect.top >= vh - 56) continue;
        const meta = extractFeedArticleMeta(card, false);
        if (!meta) continue;
        candidates.push(meta);
      }

      if (!candidates.length) {
        feedFocus.lockedActive = null;
        return null;
      }

      const hoveredMatch = feedFocus.hoveredCard
        ? candidates.find((c) => c.card === feedFocus.hoveredCard)
        : null;
      let chosen = hoveredMatch;
      if (!chosen) {
        let bestDist = Infinity;
        for (const c of candidates) {
          const mr = c.mediaRect || c.rect;
          const midY = (mr.top + mr.bottom) / 2;
          const dist = Math.abs(midY - focusY);
          if (dist < bestDist) {
            bestDist = dist;
            chosen = c;
          }
        }
      }
      feedFocus.lockedActive = chosen || null;
      return chosen || null;
    } catch {
      return null;
    }
  };

  const extractDomTaggedUsers = (container, activeCode = '') => {
    if (!container?.querySelectorAll) return [];
    const out = [];
    const add = (raw) => {
      const u = cleanIgUsername(raw);
      if (u && !out.includes(u)) out.push(u);
    };
    const isOutsideCurrentPost = (el) => {
      if (!el || el.closest(`#${PANEL_ROOT_ID}`)) return true;
      const postLink = el.closest('a[href]');
      if (postLink) {
        const parsed = parseIgPostUrl(postLink.getAttribute('href') || postLink.href || '');
        if (parsed && (!activeCode || parsed.code !== activeCode)) return true;
      }
      return false;
    };

    // 1) 照片標籤覆蓋層連結（即使尚未點擊標籤按鈕，IG 也已渲染在 DOM 中）
    for (const a of container.querySelectorAll('a._aa1q[href], ._aa1z a[href]')) {
      if (isOutsideCurrentPost(a)) continue;
      const rawHref = a.getAttribute('href') || a.href || '';
      try {
        const u = new URL(rawHref, location.origin);
        if (!/(?:^|\.)instagram\.com$/i.test(u.hostname)) continue;
        const m = u.pathname.match(/^\/([A-Za-z0-9._]{1,30})\/?$/);
        if (m) add(m[1]);
      } catch {}
    }

    // 2) 主貼文圖片的系統 alt 屬性（排除「更多貼文」網格卡片與按讚頭像）
    for (const img of container.querySelectorAll('img[alt]')) {
      if (isOutsideCurrentPost(img) || img.closest('a[href*="/liked_by/"]')) continue;
      for (const u of extractTaggedFromAltText(img.getAttribute('alt') || '')) add(u);
    }

    return out;
  };

  const getMergedBuckets = () => {
    scanScriptTags();
    const grouped = new Map();
    const standalone = [];

    const mergeInto = (target, src) => {
      if (src.isPrivate === true) target.isPrivate = true;
      else if (target.isPrivate === null && src.isPrivate === false) target.isPrivate = false;
      if (!target.createdAt && src.createdAt) target.createdAt = src.createdAt;
      (src.authors || []).forEach((u) => pushAuthor(target.authors, u));
      mergeTaggedFrom(target, src);
      src.videos.forEach((v) => addTrack(target.videos, { ...v }));
      src.audios.forEach((a) => addTrack(target.audios, { ...a }));
      src.progressive.forEach((p) => addTrack(target.progressive, { ...p }));
    };

    for (const raw of cache.buckets.values()) {
      const code = raw.code || cache.idToCode.get(raw.id) || '';
      const slideIdx = raw.slideIndex || cache.idToSlide.get(raw.id) || 0;
      if (code) {
        const meta = cache.postMetaByCode.get(code);
        const groupKey = meta?.isCarousel || slideIdx ? `${code}#${slideIdx}` : code;
        if (!grouped.has(groupKey)) {
          grouped.set(groupKey, {
            id: raw.id,
            code,
            slideIndex: slideIdx,
            authors: [],
            taggedUsers: [],
            taggedSlides: {},
            isPrivate: code.length > 28 ? true : null,
            createdAt: 0,
            videos: [],
            audios: [],
            progressive: [],
          });
        }
        mergeInto(grouped.get(groupKey), raw);
      } else {
        const clone = {
          id: raw.id,
          code: '',
          slideIndex: slideIdx,
          authors: [],
          taggedUsers: [],
          taggedSlides: {},
          isPrivate: raw.isPrivate ?? null,
          createdAt: 0,
          videos: [],
          audios: [],
          progressive: [],
        };
        mergeInto(clone, raw);
        standalone.push(clone);
      }
    }

    const list = [...grouped.values(), ...standalone].filter(
      (b) => b.videos.length || b.progressive.length
    );

    const pageCode = getPageCode();
    const fallbackUsers = getFallbackAuthors(pageCode);

    for (const b of list) {
      const meta =
        (b.code ? cache.postMetaByCode.get(b.code) : null) ||
        (b.id ? cache.postMetaById.get(b.id) : null);
      if (meta) {
        meta.authors.forEach((u) => pushAuthor(b.authors, u));
        mergeTaggedFrom(b, meta);
        if (meta.isPrivate === true) b.isPrivate = true;
        else if (b.isPrivate === null && meta.isPrivate === false) b.isPrivate = false;
        if (!b.createdAt && meta.createdAt) b.createdAt = meta.createdAt;
        b.isCarousel = meta.isCarousel;
        b.photos = meta.photos || [];
      } else {
        b.isCarousel = Boolean(b.slideIndex);
        b.photos = [];
      }

      if (!b.authors.length && (!pageCode || b.code === pageCode)) {
        fallbackUsers.forEach((u) => pushAuthor(b.authors, u));
      }
      b.username = b.authors[0] || '';

      b.videos.sort(
        (a, x) =>
          hdrRank(x.hdrKind) - hdrRank(a.hdrKind) ||
          x.width * x.height - a.width * a.height ||
          x.bandwidth - a.bandwidth ||
          x.fps - a.fps
      );
      b.audios.sort((a, x) => x.bandwidth - a.bandwidth);
      b.progressive.sort((a, x) => x.width * x.height - a.width * a.height);
      b.hasHdr = b.videos.some((v) => Boolean(v.hdrKind));
      b.hasXheAac = b.audios.some(isXheAac);
    }

    list.sort((a, b) => (a.slideIndex || 999) - (b.slideIndex || 999));
    return list;
  };

  const getCurrentCandidates = () => {
    const pageCode = getPageCode();
    const storyInfo = !pageCode ? getPageStory() : null;
    const isStory = Boolean(storyInfo);
    const activeFeed = !pageCode && !isStory ? detectActiveFeedPost() : null;
    const activeCode = pageCode || activeFeed?.code || '';
    const activeKind = pageCode ? getPageKind() : (activeFeed?.kind || 'p');
    const isFeed = Boolean(!pageCode && !isStory && activeFeed);
    const storyDom = isStory ? detectActiveStoryDom(storyInfo) : null;
    const storyId = isStory ? (storyInfo.storyId || storyDom?.storyId || '') : '';
    const storyUser = isStory ? (storyInfo.storyUser || storyDom?.authors?.[0] || '') : '';
    currentActiveCode = activeCode;
    currentActiveStoryId = storyId;

    const all = getMergedBuckets();
    const postMeta = activeCode
      ? cache.postMetaByCode.get(activeCode) || null
      : isStory && storyId
      ? cache.postMetaById.get(storyId) || null
      : null;

    let candidates = [];
    if (activeCode) {
      candidates = all.filter((b) => b.code === activeCode);
    } else if (isStory) {
      if (storyId) {
        candidates = all.filter(
          (b) => b.id === storyId || (b.code && cache.codeToId.get(b.code) === storyId)
        );
      } else if (storyDom?.hasVideo) {
        candidates = all.filter(
          (b) => !b.code && (!storyUser || !b.authors.length || b.authors.includes(storyUser))
        );
      }
    }

    let pagePhotos =
      postMeta?.photos?.length && (postMeta.isCarousel || candidates.length === 0)
        ? postMeta.photos
        : [];
    let isDomFallbackPhoto = false;
    if (!pagePhotos.length && activeFeed && !candidates.length && !activeFeed.hasVideo) {
      const domPhotos = extractDomPhotosFromArticle(activeFeed.card);
      if (domPhotos.length) {
        pagePhotos = domPhotos;
        isDomFallbackPhoto = true;
      }
    } else if (!pagePhotos.length && isStory && !candidates.length && storyDom && !storyDom.hasVideo && storyDom.photo) {
      pagePhotos = [storyDom.photo];
      isDomFallbackPhoto = true;
    }

    const authors = [];
    const addAuthors = (arr) => (arr || []).forEach((u) => pushAuthor(authors, u));
    addAuthors(candidates[0]?.authors);
    addAuthors(postMeta?.authors);
    addAuthors(activeFeed?.authors);
    if (storyUser) pushAuthor(authors, storyUser);
    addAuthors(storyDom?.authors);
    if (!authors.length) addAuthors(getFallbackAuthors(activeCode));

    const taggedHolder = { taggedUsers: [], taggedSlides: {} };
    mergeTaggedFrom(taggedHolder, postMeta);
    for (const b of candidates) mergeTaggedFrom(taggedHolder, b);
    if (activeCode) {
      const domScope = isFeed && activeFeed?.card
        ? activeFeed.card
        : pageCode
        ? document.querySelector('main') || document.body
        : null;
      if (domScope) {
        for (const u of extractDomTaggedUsers(domScope, activeCode)) {
          pushTaggedUser(taggedHolder, u, 0);
        }
      }
    }
    const authorSet = new Set(authors.map(cleanIgUsername).filter(Boolean));
    const taggedUsers = taggedHolder.taggedUsers.filter((u) => !authorSet.has(u));
    const taggedSlides = {};
    for (const u of taggedUsers) {
      if (taggedHolder.taggedSlides[u]?.length) taggedSlides[u] = taggedHolder.taggedSlides[u];
    }

    const createdAt =
      candidates[0]?.createdAt ||
      postMeta?.createdAt ||
      activeFeed?.createdAt ||
      storyDom?.createdAt ||
      0;

    return {
      pageCode,
      activeCode,
      activeKind,
      isFeed,
      isStory,
      storyInfo,
      storyId,
      storyUser,
      storyDom,
      activeFeed,
      candidates,
      all,
      postMeta,
      pagePhotos,
      authors,
      taggedUsers,
      taggedSlides,
      createdAt,
      isDomFallbackPhoto,
    };
  };

  const formatAuthorsBadge = (authors) => {
    if (!authors || !authors.length) return '';
    if (authors.length === 1) return ` @${authors[0]}`;
    return ` @${authors[0]} +${authors.length - 1}人`;
  };

  const getCompositionText = (candidates, pagePhotos) => {
    const vCount = candidates.length;
    const pCount = pagePhotos.length;
    if (vCount > 0 && pCount > 0) {
      return {
        isMixed: true,
        isMultiVideo: vCount > 1,
        text: `含 ${vCount} 支影片 + ${pCount} 張照片`,
        short: `🎬${vCount}片+🖼️${pCount}圖`,
      };
    }
    if (vCount > 1) {
      return { isMixed: false, isMultiVideo: true, text: `含 ${vCount} 支影片`, short: `🎬${vCount}片` };
    }
    if (vCount === 0 && pCount > 0) {
      return { isMixed: false, isMultiVideo: false, text: `含 ${pCount} 張照片`, short: `🖼️${pCount}圖` };
    }
    return { isMixed: false, isMultiVideo: false, text: '', short: '' };
  };

  const getRecommendation = (candidates, pageCode, pagePhotos, ctxAuthors = null) => {
    const b = candidates[0];
    const isStory = location.pathname.startsWith('/stories/');
    const comp = getCompositionText(candidates, pagePhotos);
    const authors = ctxAuthors?.length ? ctxAuthors : (b.authors || []);
    const authorLabel = authors.length
      ? authors.length === 1
        ? `@${authors[0]}`
        : `@${authors[0]} 等${authors.length}人`
      : '';

    if (isStory) return { preferYtdlp: false, mode: 'ffmpeg', reason: '限時動態（必鎖登入）', comp };
    if (!pageCode) return { preferYtdlp: false, mode: 'ffmpeg', reason: '非單篇貼文網址', comp };
    if (b.isPrivate === true || pageCode.length > 28) {
      return { preferYtdlp: false, mode: 'ffmpeg', reason: '私密帳號（必鎖登入）', comp };
    }

    const allHighRes = candidates.every((c) => {
      const topV = c.videos[0];
      return c.hasHdr || (topV && Math.max(topV.width, topV.height) >= 1920);
    });
    if (allHighRes) {
      const topV = b.videos[0];
      const qDesc = b.hasHdr ? `${topV?.hdrKind || ''} HDR` : `${topV.width}x${topV.height}`;
      return { preferYtdlp: false, mode: 'ffmpeg', reason: `瀏覽器已取得最高畫質 (${qDesc})`, comp };
    }

    const map = loadAccountMap();
    const wallHits = authors
      .map((u) => ({ user: u, rec: map[u] }))
      .filter((x) => x.rec?.status === 'wall')
      .sort((a, x) => (x.rec.lastWallAt || 0) - (a.rec.lastWallAt || 0));

    if (wallHits.length) {
      const names = wallHits.map((x) => `@${x.user}`).join(', ');
      const top = wallHits[0].rec;
      const tStr = fmtShortTime(top.lastWallAt);
      const compSuffix = comp.text ? `｜${comp.text}` : '';
      return {
        preferYtdlp: false,
        mode: 'wall',
        recordUsers: wallHits.map((x) => x.user),
        reason: `${names} 上次疑似遇登入牆（${tStr}｜${top.wallCount}次${compSuffix}）`,
        comp,
      };
    }

    const okHits = authors
      .map((u) => ({ user: u, rec: map[u] }))
      .filter((x) => x.rec?.status === 'ok')
      .sort((a, x) => (x.rec.lastOkAt || 0) - (a.rec.lastOkAt || 0));

    if (okHits.length) {
      const names = okHits.map((x) => `@${x.user}`).join(', ');
      const top = okHits[0].rec;
      const tStr = fmtShortTime(top.lastOkAt);
      const compSuffix = comp.text ? `｜${comp.text}` : '';
      return {
        preferYtdlp: true,
        mode: 'verified_ok',
        recordUsers: okHits.map((x) => x.user),
        reason: `${names} 上次 yt-dlp 成功（${tStr}｜${top.okCount}次${compSuffix}）`,
        comp,
      };
    }

    const compPart = comp.text ? `（${comp.text}）` : '';
    if (b.isPrivate === false) {
      return {
        preferYtdlp: true,
        mode: 'public',
        reason: `${authorLabel ? authorLabel + ' ' : ''}公開帳號${compPart}`,
        comp,
      };
    }
    return {
      preferYtdlp: true,
      mode: 'public',
      reason: `網頁僅 720p SDR${compPart}（可先試未登入 yt-dlp）`,
      comp,
    };
  };

  const pickAudio = (audios, preferXheAac) => {
    if (!audios.length) return { track: null, note: '' };
    const xhe = audios.filter(isXheAac);
    const compat = audios.filter((a) => !isXheAac(a));

    if (preferXheAac) {
      if (xhe.length) return { track: xhe[0], note: 'xHE-AAC' };
      return { track: compat[0], note: '無 xHE-AAC，改選相容 AAC' };
    }
    if (compat.length) return { track: compat[0], note: '相容 AAC' };
    return { track: xhe[0], note: 'xHE-AAC (唯一音軌)' };
  };

  const buildFfmpegCommand = (b, { preferXheAac = false, idxSuffix = '', fallbackAuthors = null, fallbackCreatedAt = 0 } = {}) => {
    const authors = b.authors?.length
      ? b.authors
      : fallbackAuthors?.length
      ? fallbackAuthors
      : getFallbackAuthors(b.code);
    const createdAt = b.createdAt || fallbackCreatedAt || 0;
    const outFile = buildMediaFilename(authors, b.code || b.id, idxSuffix, 'mp4', createdAt);
    const outFullPath = `${OUT_DIR.replace(/[\\/]+$/, '')}\\${outFile}`;
    const outArg = psPathQuote(outFullPath);
    const ref = "-referer 'https://www.instagram.com/'";

    if (b.videos.length) {
      const v = b.videos[0];
      const { track: a, note: aNote } = pickAudio(b.audios, preferXheAac);
      const hdrLabel = b.hasHdr ? `有HDR (${v.hdrKind})` : '無HDR→SDR最高';
      const vShort = `${v.width}x${v.height} ${Math.round(v.bandwidth / 1000)}k ${(v.codecs || '').split('.')[0] || 'video'}`;
      if (a) {
        const aShort = `${Math.round(a.bandwidth / 1000)}k ${aNote}`;
        return {
          cmd: `ffmpeg ${ref} -i ${psQuote(v.url)} ${ref} -i ${psQuote(a.url)} -c copy ${outArg}`,
          summary: `${hdrLabel} | ${vShort} + ${aShort}`,
          outFile,
        };
      }
      return {
        cmd: `ffmpeg ${ref} -i ${psQuote(v.url)} -c copy ${outArg}`,
        summary: `${hdrLabel} | ${vShort} (無獨立音軌)`,
        outFile,
      };
    }

    const p = b.progressive[0];
    return {
      cmd: `ffmpeg ${ref} -i ${psQuote(p.url)} -c copy ${outArg}`,
      summary: `無HDR→單檔MP4 ${p.width || '?'}x${p.height || '?'}`,
      outFile,
    };
  };

  const chooseBucket = (candidates, pageCode) => {
    if (!candidates.length) return null;
    if (candidates.length === 1) {
      const only = candidates[0];
      const suf = only.slideIndex ? `_p${only.slideIndex}` : '';
      return { chosen: only, suffix: suf };
    }
    const listText = candidates
      .map((b, i) => {
        const v = b.videos[0];
        const slideTag = b.slideIndex ? `第${b.slideIndex}頁` : `#${i + 1}`;
        const tag = v
          ? `${b.hasHdr ? `★${v.hdrKind} HDR` : 'SDR'} ${v.width}x${v.height} ${Math.round(v.bandwidth / 1000)}k (${v.codecs || '?'})`
          : `MP4 (${b.progressive.length}個版本)`;
        return `${i + 1}. [${b.code || b.id}｜${slideTag}] ${tag}`;
      })
      .join('\n');
    const ans = prompt(`偵測到多個影片，請輸入編號（1-${candidates.length}）：\n\n${listText}`, '1');
    if (ans === null) return null;
    const idx = Math.max(0, Math.min(candidates.length - 1, (parseInt(ans, 10) || 1) - 1));
    const chosen = candidates[idx];
    const isMultiMatch = Boolean(pageCode && candidates.every((c) => c.code === pageCode));
    const suffix = chosen.slideIndex
      ? `_p${chosen.slideIndex}`
      : isMultiMatch
      ? `_${idx + 1}`
      : '';
    return { chosen, suffix };
  };

  // ====== 照片進度條另存引擎（魔術位元組驗證 + 簽名網址保護 + 失敗單獨重試）+ 背景分頁開啟 ======
  const fmtBytes = (bytes) => {
    const n = Number(bytes) || 0;
    if (n <= 0) return '';
    if (n < 1024) return `${Math.round(n)} B`;
    if (n < 100 * 1024) return `${(n / 1024).toFixed(1)} KB`;
    if (n < 1048576) return `${Math.round(n / 1024)} KB`;
    if (n < 10 * 1048576) return `${(n / 1048576).toFixed(2)} MB`;
    if (n < 100 * 1048576) return `${(n / 1048576).toFixed(1)} MB`;
    if (n < 1073741824) return `${Math.round(n / 1048576)} MB`;
    return `${(n / 1073741824).toFixed(2)} GB`;
  };

  const fmtByteProgress = (loaded, total) => {
    const l = Math.max(0, Number(loaded) || 0);
    const t = Math.max(0, Number(total) || 0);
    if (t > 0) {
      if (t >= 1073741824) return `${(l / 1073741824).toFixed(2)}/${(t / 1073741824).toFixed(2)} GB`;
      if (t >= 100 * 1048576) return `${Math.round(l / 1048576)}/${Math.round(t / 1048576)} MB`;
      if (t >= 1048576) return `${(l / 1048576).toFixed(1)}/${(t / 1048576).toFixed(1)} MB`;
      if (t >= 100 * 1024) return `${Math.round(l / 1024)}/${Math.round(t / 1024)} KB`;
      if (t >= 1024) return `${(l / 1024).toFixed(1)}/${(t / 1024).toFixed(1)} KB`;
      return `${Math.round(l)}/${Math.round(t)} B`;
    }
    return l > 0 ? `已接收 ${fmtBytes(l)}` : '連線中...';
  };

  const fmtSpeed = (bytesPerSec) => {
    const bps = Number(bytesPerSec) || 0;
    if (!Number.isFinite(bps) || bps <= 0) return '';
    if (bps < 1024) return `${Math.round(bps)} B/s`;
    if (bps < 100 * 1024) return `${(bps / 1024).toFixed(1)} KB/s`;
    if (bps < 1048576) return `${Math.round(bps / 1024)} KB/s`;
    if (bps < 10 * 1048576) return `${(bps / 1048576).toFixed(2)} MB/s`;
    return `${(bps / 1048576).toFixed(1)} MB/s`;
  };

  const fmtElapsed = (ms) => {
    const sec = Math.max(0, Number(ms) || 0) / 1000;
    if (sec < 10) return `${sec.toFixed(1)}s`;
    if (sec < 60) return `${Math.round(sec)}s`;
    const m = Math.floor(sec / 60);
    const s = Math.round(sec % 60);
    return s > 0 ? `${m}m${s}s` : `${m}m`;
  };

  const createSpeedEstimator = (windowMs = 1500) => {
    let startedAt = Date.now();
    let lastLoaded = 0;
    let samples = [{ t: startedAt, bytes: 0 }];
    const reset = (now = Date.now()) => {
      startedAt = now;
      lastLoaded = 0;
      samples = [{ t: now, bytes: 0 }];
    };
    const update = (loaded, total = 0, now = Date.now()) => {
      const l = Math.max(0, Number(loaded) || 0);
      const t = Math.max(0, Number(total) || 0);
      if (l < lastLoaded) reset(now);
      lastLoaded = l;
      samples.push({ t: now, bytes: l });
      while (samples.length > 2 && now - samples[1].t > windowMs) samples.shift();
      const anchor = samples[0];
      const dtMs = now - anchor.t;
      const dBytes = l - anchor.bytes;
      let speedBps = 0;
      if (dtMs >= 120 && dBytes > 0) speedBps = (dBytes * 1000) / dtMs;
      else if (t > 0 && l >= t && l > 0) speedBps = (l * 1000) / Math.max(now - startedAt, 100);
      const pct = t > 0 ? Math.min(100, Math.round((l / t) * 100)) : null;
      return {
        pct,
        sizeText: fmtByteProgress(l, t),
        speedBps,
        speedText: fmtSpeed(speedBps),
        elapsedMs: Math.max(0, now - startedAt),
      };
    };
    return { reset, update };
  };

  const isImageBlobValid = async (blob) => {
    if (!blob || blob.size < 256) return false;
    const type = String(blob.type || '').toLowerCase();
    if (type.includes('text/html') || type.includes('application/json') || type.includes('text/plain')) return false;
    try {
      const buf = new Uint8Array(await blob.slice(0, 12).arrayBuffer());
      if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return true; // JPEG
      if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return true; // PNG
      if (buf[0] === 0x47 && buf[1] === 0x49 && buf[2] === 0x46 && buf[3] === 0x38) return true; // GIF
      if (buf[0] === 0x52 && buf[1] === 0x49 && buf[2] === 0x46 && buf[3] === 0x46) return true; // WEBP/RIFF
      if (buf[0] === 0x42 && buf[1] === 0x4d) return true; // BMP
      if (buf[4] === 0x66 && buf[5] === 0x74 && buf[6] === 0x79 && buf[7] === 0x70) return true; // HEIC/AVIF
      const head = String.fromCharCode(...buf.slice(0, 6)).trim().toLowerCase();
      if (head.startsWith('<') || head.startsWith('{')) return false;
      return type.startsWith('image/');
    } catch {
      return type.startsWith('image/');
    }
  };

  const fetchBlobOnce = (url, timeoutMs = 30000, onProgress = null) =>
    new Promise((resolve, reject) => {
      if (typeof GM_xmlhttpRequest !== 'function') {
        reject(new Error('腳本管理器未啟用 GM_xmlhttpRequest'));
        return;
      }
      let settled = false;
      let req = null;
      const done = (fn, arg) => {
        if (settled) return;
        settled = true;
        clearTimeout(hardTimer);
        fn(arg);
      };
      const hardTimer = setTimeout(() => {
        try { req?.abort?.(); } catch {}
        done(reject, Object.assign(new Error('連線逾時 (hard)'), { retryable: true }));
      }, timeoutMs + 5000);

      try {
        req = GM_xmlhttpRequest({
          method: 'GET',
          url,
          responseType: 'blob',
          headers: { Referer: 'https://www.instagram.com/' },
          timeout: timeoutMs,
          onprogress: (e) => {
            if (onProgress && e && typeof e.loaded === 'number') onProgress(e.loaded, e.total || 0);
          },
          onload: (res) => {
            if (res.status < 200 || res.status >= 300 || !res.response) {
              const retryable = res.status >= 500 || res.status === 0 || res.status === 408 || res.status === 429;
              done(reject, Object.assign(new Error(`HTTP ${res.status}`), { status: res.status, retryable }));
              return;
            }
            const blob = res.response;
            if (!blob || blob.size === 0) {
              done(reject, Object.assign(new Error('CDN 回傳空檔 (0B)'), { retryable: true }));
              return;
            }
            const rawHeaders = String(res.responseHeaders || '');
            const mLen = rawHeaders.match(/^content-length:\s*(\d+)/im);
            const want = mLen ? Number(mLen[1]) : 0;
            if (want > 0 && blob.size > 0 && blob.size < want) {
              done(reject, Object.assign(new Error(`下載不完整 (${blob.size}/${want})`), { retryable: true }));
              return;
            }
            const mCt = rawHeaders.match(/^content-type:\s*([^\r\n;]+)/im);
            const contentType = mCt ? mCt[1].trim().toLowerCase() : String(blob.type || '').toLowerCase();
            if (onProgress && blob.size > 0) {
              try { onProgress(blob.size, want || blob.size); } catch {}
            }
            done(resolve, { blob, contentType, finalUrl: res.finalUrl || url, status: res.status });
          },
          onerror: () => done(reject, Object.assign(new Error('網路錯誤'), { retryable: true })),
          ontimeout: () => done(reject, Object.assign(new Error('連線逾時'), { retryable: true })),
        });
      } catch (e) {
        done(reject, e);
      }
    });

  const fetchBlobWithReferer = async (url, timeoutMs = 30000, onProgress = null, maxAttempts = 3, forceBustFirst = false) => {
    let lastErr = new Error('下載失敗');
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      const needBust = attempt > 1 || forceBustFirst;
      const targetUrl = needBust ? appendCacheBuster(url) : url;
      try {
        return await fetchBlobOnce(targetUrl, timeoutMs, onProgress);
      } catch (e) {
        lastErr = e;
        if (!e?.retryable || attempt >= maxAttempts) break;
        await sleep(500);
      }
    }
    throw lastErr;
  };

  const saveBlobViaAnchor = (blob, filename) => {
    const objUrl = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = objUrl;
    a.download = filename;
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { if (a.parentNode) a.parentNode.removeChild(a); }, 2000);
    const revokeMs = blob && blob.size >= 5 * 1024 * 1024 ? 300000 : 120000;
    setTimeout(() => { try { URL.revokeObjectURL(objUrl); } catch {} }, revokeMs);
  };

  const saveBlobSmart = (blob, filename) =>
    new Promise((resolve) => {
      if (PHOTO_SAVE_AS_DIALOG && typeof GM_download === 'function' && blob.size < 8 * 1024 * 1024) {
        const objUrl = URL.createObjectURL(blob);
        let settled = false;
        const done = (ok) => {
          if (settled) return;
          settled = true;
          setTimeout(() => { try { URL.revokeObjectURL(objUrl); } catch {} }, 30000);
          if (!ok) saveBlobViaAnchor(blob, filename);
          resolve();
        };
        try {
          const ret = GM_download({
            url: objUrl,
            name: filename,
            saveAs: true,
            onload: () => done(true),
            onerror: () => done(false),
            ontimeout: () => done(false),
          });
          if (ret === false) done(false);
        } catch {
          done(false);
        }
        return;
      }
      saveBlobViaAnchor(blob, filename);
      resolve();
    });

  const downloadUrlViaGM = (url, filename, timeoutMs = 30000, onProgress = null) =>
    new Promise((resolve, reject) => {
      if (typeof GM_download !== 'function') {
        reject(new Error('目前的腳本管理器不支援 GM_download'));
        return;
      }
      let settled = false;
      let lastLoaded = 0;
      let lastTotal = 0;
      const done = (fn, arg) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        fn(arg);
      };
      const timer = setTimeout(() => done(reject, new Error('逾時')), timeoutMs);
      try {
        const ret = GM_download({
          url,
          name: filename,
          saveAs: PHOTO_SAVE_AS_DIALOG,
          conflictAction: 'uniquify',
          headers: { Referer: 'https://www.instagram.com/' },
          onprogress: (e) => {
            if (e && typeof e.loaded === 'number') {
              lastLoaded = e.loaded;
              lastTotal = e.total || 0;
              if (onProgress) onProgress(lastLoaded, lastTotal);
            }
          },
          onload: () => {
            if (lastTotal > 0 && lastLoaded > 0 && lastLoaded < lastTotal) {
              done(reject, new Error(`位元組不完整 (${lastLoaded}/${lastTotal})`));
              return;
            }
            done(resolve, { size: lastLoaded || lastTotal || 0 });
          },
          onerror: (err) => done(reject, new Error(err?.error || err?.details || '下載失敗')),
          ontimeout: () => done(reject, new Error('連線逾時')),
        });
        if (ret === false) done(reject, new Error('GM_download rejected'));
      } catch (e) {
        done(reject, e);
      }
    });

  const downloadOnePhoto = async (url, filename, opts = {}) => {
    if (typeof GM_xmlhttpRequest === 'function') {
      const targetUrl = opts?.forceBustFirst ? appendCacheBuster(url) : url;
      const { blob } = await fetchBlobWithReferer(targetUrl, 30000, opts?.onProgress || null, 3, opts?.forceBustFirst);
      if (!(await isImageBlobValid(blob))) {
        throw new Error('回傳非有效圖片格式（可能連結已過期）');
      }
      await saveBlobSmart(blob, filename);
      return { size: blob?.size || 0, finalName: filename };
    }
    const targetUrl = opts?.forceBustFirst ? appendCacheBuster(url) : url;
    const res = await downloadUrlViaGM(targetUrl, filename, 30000, opts?.onProgress || null);
    return { ...res, finalName: filename };
  };

  const buildPhotoTasks = (ctx) => {
    const { activeCode, storyId, postMeta, pagePhotos, authors, createdAt } = ctx;
    const codeOrId = activeCode || storyId || 'photo';
    return (pagePhotos || []).map((ph, i) => {
      const ext = guessImageExt(ph.url);
      const slideNo = ph.slideIndex || i + 1;
      const needIndex = pagePhotos.length > 1 || Boolean(postMeta?.isCarousel) || (ph.slideIndex || 0) > 1;
      const suffix = needIndex ? `_p${slideNo}` : '';
      return {
        label: `p${slideNo}`,
        url: ph.url,
        slideIndex: slideNo,
        filename: buildMediaFilename(authors, codeOrId, suffix, ext, createdAt),
      };
    });
  };

  let openTabBusy = false;
  const openPhotoTasksInBackgroundTabs = async (tasks) => {
    if (!tasks || !tasks.length) return { opened: 0, failedOpenTasks: [] };
    if (openTabBusy) {
      showToast('正在開啟背景分頁，請稍候...', true);
      return { opened: 0, failedOpenTasks: [], skipped: true };
    }
    openTabBusy = true;
    const hasGmTab = typeof GM_openInTab === 'function';
    let opened = 0;
    const failedOpenTasks = [];
    try {
      showToast(`🖼️ 正在於背景依序開啟 ${tasks.length} 張原圖分頁...`, false, 15000);
      for (let i = tasks.length - 1; i >= 0; i--) {
        const task = tasks[i];
        let ok = false;
        if (hasGmTab) {
          try {
            GM_openInTab(task.url, { active: false, insert: true, setParent: true });
            ok = true;
          } catch {}
        }
        if (!ok) {
          try {
            const win = window.open(task.url, '_blank', 'noopener');
            if (win) ok = true;
          } catch {}
        }
        if (ok) opened++;
        else failedOpenTasks.push(task);
        if (i > 0) await sleep(60);
      }
      failedOpenTasks.reverse();
      return { opened, failedOpenTasks };
    } finally {
      openTabBusy = false;
    }
  };

  const handleOpenAllPhotos = async () => {
    const ctx = getCurrentCandidates();
    if (!ctx.pagePhotos.length) {
      showToast('本頁未偵測到照片原圖（若是剛滑進來的貼文，可點「⚠️ 查API」或按 F5 重整）', true);
      return;
    }
    const tasks = buildPhotoTasks(ctx);
    const res = await openPhotoTasksInBackgroundTabs(tasks);
    if (res?.skipped) return;
    if (res.failedOpenTasks.length === 0) {
      showToast(`✓ 已於背景開啟 ${res.opened} 張照片原圖分頁`, false, 5000);
    } else {
      const labels = res.failedOpenTasks.map((t) => t.label).join('、');
      showToast(`⚠️ 已開啟 ${res.opened} 張、遭阻擋 ${res.failedOpenTasks.length} 張（${labels}）`, true, 7000);
    }
  };

  const formatFailedItemsSummary = (failedTasks) => {
    const labels = failedTasks.map((t) => t.label);
    const detailTitle = failedTasks.map((t) => `${t.label}：${t.error || '失敗'}`).join('\n');
    const summaryText =
      failedTasks.length === 1 && failedTasks[0].error
        ? `${failedTasks[0].label}｜${failedTasks[0].error}`
        : labels.join('、');
    return { labelsText: labels.join('、'), summaryText, detailTitle };
  };

  const createDownloadStatusReporter = ({ ownerKey = '', titleText = '', initialMeta = '連線中...', barColor = '#0095f6' } = {}) => {
    const startedAt = Date.now();
    let lastProgressAt = startedAt;
    let lastRenderAt = 0;
    let lastLoaded = 0;
    let lastTotal = 0;
    let stopped = false;
    const estimator = createSpeedEstimator(1500);

    showToast(titleText, false, 0, {
      sticky: true,
      allowClose: false,
      ownerKey,
      meta: initialMeta,
      metaColor: '#9dd9ff',
      progressPct: 0,
      barColor,
    });

    const timer = setInterval(() => {
      if (stopped) return;
      const now = Date.now();
      const idleMs = now - lastProgressAt;
      if (idleMs < 1500) return;
      if (lastLoaded === 0) {
        updateToastProgress({ meta: `等待 CDN 回應 (${Math.round((now - startedAt) / 1000)}s)...`, metaColor: '#fde68a' });
      } else {
        const pct = lastTotal > 0 ? Math.min(100, Math.round((lastLoaded / lastTotal) * 100)) : null;
        const pctPrefix = pct !== null ? `${pct}% · ` : '';
        updateToastProgress({
          meta: `${pctPrefix}${fmtByteProgress(lastLoaded, lastTotal)} · 0 KB/s (等待 CDN ${Math.round(idleMs / 1000)}s)`,
          metaColor: '#fde68a',
        });
      }
    }, 500);

    const onProgress = (loaded, total = 0) => {
      if (stopped) return;
      const now = Date.now();
      const hadBytes = lastLoaded > 0;
      lastProgressAt = now;
      lastLoaded = Math.max(0, Number(loaded) || 0);
      lastTotal = Math.max(0, Number(total) || 0);
      const st = estimator.update(lastLoaded, lastTotal, now);
      const isComplete = lastTotal > 0 && lastLoaded >= lastTotal;
      if (hadBytes && !isComplete && now - lastRenderAt < 120) return;
      lastRenderAt = now;
      const pctPrefix = st.pct !== null ? `${st.pct}% · ` : '';
      const speedSuffix = st.speedText ? ` · ${st.speedText}` : '';
      updateToastProgress({
        meta: `${pctPrefix}${st.sizeText}${speedSuffix}`,
        metaColor: '#9dd9ff',
        progressPct: st.pct !== null ? st.pct : lastLoaded > 0 ? 50 : 0,
        barColor,
      });
    };

    const stop = () => {
      if (stopped) return;
      stopped = true;
      clearInterval(timer);
    };
    return { onProgress, stop };
  };

  const showBatchFailureToast = ({
    ctx, ownerKey, okCount, failedTasks, isRetry = false, summaryMeta = '',
  }) => {
    const { labelsText, summaryText, detailTitle } = formatFailedItemsSummary(failedTasks);
    const prefix = isRetry
      ? okCount > 0
        ? `⚠️ 重試失敗照片：成功 ${okCount} 張、仍失敗 ${failedTasks.length} 張`
        : `⚠️ 重試失敗照片：仍失敗 ${failedTasks.length} 張`
      : okCount > 0
      ? `⚠️ 照片另存完成：成功 ${okCount} 張、失敗 ${failedTasks.length} 張`
      : `⚠️ 照片另存失敗：失敗 ${failedTasks.length} 張`;
    const msg = `${prefix}（失敗項目：${summaryText}）`;

    const buildActions = () => [
      {
        label: `🔄 僅重試失敗項目 (${failedTasks.length})`,
        bg: '#b45309',
        title: `僅重試失敗項目：${labelsText}`,
        onClick: () => runBatchPhotoDownloadTasks({ ctx, tasks: failedTasks, isRetry: true }),
      },
      {
        label: `🖼️ 僅在背景開啟失敗項目 (${failedTasks.length})`,
        bg: '#1f6f8b',
        title: `僅在背景分頁開啟失敗項目：${labelsText}`,
        onClick: async () => {
          const res = await openPhotoTasksInBackgroundTabs(failedTasks);
          if (res?.skipped) return;
          const afterMsg =
            res.failedOpenTasks.length === 0
              ? `✓ 已於新背景分頁開啟 ${res.opened} 張失敗照片（${labelsText}）`
              : `⚠️ 已於背景開啟 ${res.opened} 張、遭阻擋 ${res.failedOpenTasks.length} 張（失敗項目：${labelsText}）`;
          showToast(afterMsg, res.failedOpenTasks.length > 0, 0, {
            sticky: true,
            allowClose: true,
            ownerKey,
            title: detailTitle,
            meta: summaryMeta,
            metaColor: res.failedOpenTasks.length > 0 ? '#fde68a' : '#86efac',
            actions: buildActions(),
          });
        },
      },
    ];

    showToast(msg, true, 0, {
      sticky: true,
      allowClose: true,
      ownerKey,
      title: detailTitle,
      meta: summaryMeta,
      metaColor: '#fde68a',
      progressPct: 100,
      barColor: '#f59e0b',
      actions: buildActions(),
    });
  };

  const runBatchPhotoDownloadTasks = async ({ ctx, tasks, isRetry = false }) => {
    if (photoDlBusy) {
      showToast('照片批次另存進行中，請稍候...', true);
      return;
    }
    if (!tasks || !tasks.length) return;

    const ownerKey = getPostOwnerKey(ctx);
    const batchStartAt = Date.now();
    photoDlBusy = true;
    updateUi();
    const okTasks = [];
    const failedTasks = [];
    let lastSavedName = '';
    let totalBytesSaved = 0;

    try {
      for (let i = 0; i < tasks.length; i++) {
        const task = tasks[i];
        const prefix = isRetry ? '重試失敗照片' : '正在另存照片';
        const reporter = createDownloadStatusReporter({
          ownerKey,
          titleText: `⏳ ${prefix} (${i + 1}/${tasks.length}) [${task.label}]：${task.filename}`,
          initialMeta: '連線中...',
        });
        try {
          const res = await downloadOnePhoto(task.url, task.filename, {
            forceBustFirst: isRetry,
            onProgress: reporter.onProgress,
          });
          totalBytesSaved += Number(res?.size) || 0;
          okTasks.push(task);
          lastSavedName = res?.finalName || task.filename;
        } catch (err) {
          failedTasks.push({ ...task, error: err?.message || String(err || '下載失敗') });
        } finally {
          reporter.stop();
        }
        if (i < tasks.length - 1) await sleep(200);
      }

      if (okTasks.length > 0) markTargetDownloaded(ctx, '照片', okTasks.length);
      const elapsedMs = Math.max(1, Date.now() - batchStartAt);
      const summaryMeta = [
        totalBytesSaved > 0 ? `共 ${fmtBytes(totalBytesSaved)}` : '',
        `耗時 ${fmtElapsed(elapsedMs)}`,
        totalBytesSaved > 0 ? `均速 ${fmtSpeed(totalBytesSaved / (elapsedMs / 1000))}` : '',
      ].filter(Boolean).join(' · ');

      if (failedTasks.length === 0) {
        const successMsg = isRetry
          ? `✓ 已完成重試並另存全部 ${okTasks.length} 張失敗照片！（末檔：${lastSavedName}）`
          : `✓ 已完成另存全部 ${okTasks.length} 張原圖！（末檔：${lastSavedName}）`;
        showToast(successMsg, false, 0, {
          sticky: true,
          allowClose: true,
          ownerKey,
          meta: summaryMeta,
          metaColor: '#86efac',
          progressPct: 100,
          barColor: '#22c55e',
        });
      } else {
        showBatchFailureToast({
          ctx, ownerKey, okCount: okTasks.length, failedTasks, isRetry, summaryMeta,
        });
      }
    } finally {
      photoDlBusy = false;
      updateUi();
    }
  };

  const handleDownloadAllPhotos = async () => {
    if (photoDlBusy) {
      showToast('照片批次另存進行中，請稍候...', true);
      return;
    }
    const ctx = getCurrentCandidates();
    if (!ctx.pagePhotos.length) {
      showToast('本頁未偵測到照片原圖', true);
      return;
    }
    if (typeof GM_xmlhttpRequest !== 'function' && typeof GM_download !== 'function') {
      showToast('目前腳本管理器未啟用 GM_xmlhttpRequest / GM_download，請改點「🖼️ 背景開原圖」', true);
      return;
    }
    const tasks = buildPhotoTasks(ctx);
    await runBatchPhotoDownloadTasks({ ctx, tasks, isRetry: false });
  };

  // ====== 影片、作者主頁、帳號狀態記憶與單篇已下載操作 ======
  const resolveContextAuthors = (ctx) => {
    if (ctx?.authors?.length) return ctx.authors;
    if (!ctx?.activeCode) {
      const prof = getProfilePageUsername();
      if (prof) return [prof];
    }
    return [];
  };

  const handleCopyAuthorUrl = () => {
    const ctx = getCurrentCandidates();
    const list = resolveContextAuthors(ctx);
    if (!list.length) {
      showToast('本頁尚未偵測到作者帳號名稱（可滾動貼文或點「⚠️ 查API」）', true);
      return;
    }
    let chosen = list[0];
    if (list.length > 1) {
      const msg = list.map((u, i) => `${i + 1}. @${u}`).join('\n');
      const ans = prompt(`偵測到 ${list.length} 位共創作者，請輸入要複製主頁的編號（1-${list.length}）：\n\n${msg}`, '1');
      if (ans === null) return;
      const idx = Math.max(0, Math.min(list.length - 1, (parseInt(ans, 10) || 1) - 1));
      chosen = list[idx];
    }
    const url = `https://www.instagram.com/${chosen}/`;
    copyText(url);
    showToast(`✓ 已複製作者主頁乾淨網址 (@${chosen})：${url}`);
  };

  const resolveContextTaggedUsers = (ctx) => {
    if (!ctx?.taggedUsers?.length) return [];
    const authorSet = new Set(resolveContextAuthors(ctx).map(cleanIgUsername).filter(Boolean));
    return ctx.taggedUsers.filter((u) => {
      const clean = cleanIgUsername(u);
      return Boolean(clean && !authorSet.has(clean));
    });
  };

  const handleCopyTaggedUrl = () => {
    const ctx = getCurrentCandidates();
    const list = resolveContextTaggedUsers(ctx);
    if (!list.length) {
      showToast('本篇未偵測到被標記者（已自動排除作者／共創者；若為輪播可切頁或點「⚠️ 查API」）', true);
      return;
    }
    let chosen = list[0];
    if (list.length > 1) {
      const slidesMap = ctx.taggedSlides || {};
      const msg = list
        .map((u, i) => {
          const slides = slidesMap[u];
          const slideNote = slides?.length ? ` (${slides.map((n) => `p${n}`).join(', ')})` : '';
          return `${i + 1}. @${u}${slideNote}`;
        })
        .join('\n');
      const ans = prompt(
        `偵測到 ${list.length} 位被標記者，請輸入要複製乾淨主頁的編號（1-${list.length}）：\n\n${msg}`,
        '1'
      );
      if (ans === null) return;
      const idx = Math.max(0, Math.min(list.length - 1, (parseInt(ans, 10) || 1) - 1));
      chosen = list[idx];
    }
    const url = `https://www.instagram.com/${chosen}/`;
    copyText(url);
    showToast(`✓ 已複製被標記者乾淨主頁 (@${chosen})：${url}`);
  };

  const handleUrlCopy = () => {
    const ctx = getCurrentCandidates();
    const { activeCode, activeKind, isStory, candidates, postMeta, authors, activeFeed } = ctx;
    const url = getCleanUrl(activeCode, activeKind, ctx);
    copyText(url);

    const b = candidates[0];
    const isPrivatePost = b?.isPrivate === true || postMeta?.isPrivate === true || (activeCode && activeCode.length > 28);
    if (activeCode && !isPrivatePost && !isStory) {
      lastUrlCopy.code = activeCode;
      lastUrlCopy.authors = [...authors];
      lastUrlCopy.at = Date.now();
    }

    const ownerKey = getPostOwnerKey(ctx);
    lastCopiedPostKey = ownerKey;
    if (isStory) {
      updateUi();
      showToast(`✓ 已複製限動乾淨網址：${url}`);
      return;
    }

    const isVideoPost = Boolean(candidates.length || activeKind === 'reel' || activeFeed?.hasVideo);
    if (isVideoPost && getAutoMarkVideoCopy() && getTargetDownloadKeys(ctx).length) {
      markTargetDownloaded(ctx, '影片(yt-dlp)', 1);
      lastCopiedPostKey = '';
      updateUi();
      showToast(`✓ 已複製乾淨網址並自動標記已下載：${url}`);
      return;
    }

    updateUi();
    showToast(`✓ 已複製乾淨網址（給未登入 yt-dlp）：${url}`);
  };

  const handleMarkYtdlpSuccess = () => {
    const ctx = getCurrentCandidates();
    const { activeCode, candidates, postMeta } = ctx;
    const b = candidates[0];
    if (
      b?.isPrivate === true ||
      postMeta?.isPrivate === true ||
      location.pathname.startsWith('/stories/') ||
      (activeCode && activeCode.length > 28)
    ) {
      showToast('此頁為私密帳號或限動，不需記錄未登入 yt-dlp 成功', true);
      return;
    }
    const authors = ctx.authors?.length
      ? ctx.authors
      : lastUrlCopy.authors?.length
      ? lastUrlCopy.authors
      : [];

    if (!authors.length) {
      showToast('本頁未偵測到作者帳號名稱，無法記錄', true);
      return;
    }
    const logged = [];
    let ts = 0;
    for (const u of authors.slice(0, 5)) {
      const rec = markYtdlpOkAccount(u, activeCode);
      if (rec) {
        logged.push(`@${u}`);
        ts = rec.lastOkAt;
      }
    }
    if (lastUrlCopy.code === activeCode) lastUrlCopy.code = '';
    updateUi();
    showToast(`✅ 已記錄 ${logged.join(', ')} yt-dlp 成功（${fmtTime(ts)}）`);
  };

  const handleFfmpegCopy = (preferXheAac) => {
    const ctx = getCurrentCandidates();
    const { activeCode, candidates, authors, createdAt } = ctx;
    if (!candidates.length) {
      showToast('本頁沒有影片軌道（若為純照片貼文請用下方照片按鈕）', true);
      return;
    }
    const picked = chooseBucket(candidates, activeCode);
    if (!picked) return;

    const chosen = picked.chosen;
    const { cmd, summary, outFile } = buildFfmpegCommand(chosen, {
      preferXheAac,
      idxSuffix: picked.suffix,
      fallbackAuthors: authors,
      fallbackCreatedAt: createdAt,
    });
    copyText(cmd);

    let learnedNote = '';
    const isFallbackAfterUrl =
      Boolean(activeCode) &&
      lastUrlCopy.code === activeCode &&
      Date.now() - lastUrlCopy.at <= FALLBACK_WINDOW_MS &&
      chosen.isPrivate !== true &&
      activeCode.length <= 28;

    if (isFallbackAfterUrl) {
      const targetAuthors = chosen.authors?.length
        ? chosen.authors
        : authors?.length
        ? authors
        : lastUrlCopy.authors || [];

      if (targetAuthors.length) {
        const recorded = [];
        let ts = 0;
        for (const u of targetAuthors.slice(0, 5)) {
          const rec = markWallAccount(u, activeCode);
          if (rec) {
            recorded.push(`@${u}`);
            ts = rec.lastWallAt;
          }
        }
        if (recorded.length) {
          learnedNote = `｜📝 已記錄 ${recorded.join(', ')} 疑似遇登入牆 (${fmtShortTime(ts)})`;
          lastUrlCopy.code = '';
        }
      } else {
        learnedNote = '｜⚠️ 未偵測到作者帳號，未能自動記錄登入牆';
      }
    }

    const ownerKey = getPostOwnerKey(ctx);
    lastCopiedPostKey = ownerKey;
    if (getAutoMarkVideoCopy() && getTargetDownloadKeys(ctx).length) {
      markTargetDownloaded(ctx, '影片(FFmpeg)', 1);
      lastCopiedPostKey = '';
    }
    updateUi();

    showToast(
      `✓ 已複製 FFmpeg (Downloads\\${outFile})：${summary}${learnedNote}`,
      false,
      learnedNote ? 6500 : 4500
    );
  };

  const handleMarkCurrentDownloaded = () => {
    const ctx = getCurrentCandidates();
    const keys = getTargetDownloadKeys(ctx);
    if (!keys.length) {
      showToast('目前未鎖定任何可標記的貼文、限動或短碼', true);
      return;
    }
    const isVideo = Boolean(ctx.candidates.length || ctx.activeKind === 'reel' || ctx.activeFeed?.hasVideo || ctx.storyDom?.hasVideo);
    const kind = isVideo ? '影片' : ctx.pagePhotos.length ? '照片' : ctx.isStory ? '限動' : '貼文';
    const count = Math.max(1, ctx.candidates.length || ctx.pagePhotos.length || 1);
    const rec = markTargetDownloaded(ctx, kind, count);
    lastCopiedPostKey = '';
    updateUi();
    showToast(`✓ 已標記 [${ctx.activeCode || ctx.storyId || keys[0]}] 為已下載（${fmtTime(rec?.at)}）`);
  };

  const handleClearCurrentDownloaded = () => {
    const ctx = getCurrentCandidates();
    const removed = clearTargetDownloaded(ctx);
    updateUi();
    showToast(removed ? '✓ 已清除本篇的「已下載」標記' : '本篇目前沒有已下載標記');
  };

  const handleToggleAutoMarkVideo = () => {
    const next = !getAutoMarkVideoCopy();
    setAutoMarkVideoCopy(next);
    showToast(next ? '✓ 已開啟：複製 FFmpeg／影片網址時自動標記「已下載」' : '✓ 已關閉：複製影片指令／網址時不自動標記（改由手動點按鈕）');
  };

  const handleManageDownloadedRecords = () => {
    const map = loadDownloadedMap();
    const entries = Object.entries(map);
    if (!entries.length) {
      showToast('目前沒有任何本機「已下載」貼文紀錄');
      return;
    }
    const preview = entries
      .sort((a, b) => (b[1].at || 0) - (a[1].at || 0))
      .slice(0, 25)
      .map(([k, r], i) => `${i + 1}. ${r.author ? `@${r.author} ` : ''}[${r.code || k}] ${r.kind}×${r.count} (${fmtTime(r.at)})`)
      .join('\n');
    const tail = entries.length > 25 ? `\n...（另有 ${entries.length - 25} 筆較舊紀錄）` : '';
    if (confirm(`本機 IG「已下載」貼文紀錄（共 ${entries.length} 筆，顯示最近 25 筆）：\n\n${preview}${tail}\n\n按「確定」清空全部已下載紀錄，按「取消」保留。`)) {
      saveDownloadedMap({});
      updateUi();
      showToast('✓ 已清空所有本機「已下載」紀錄');
    }
  };

  const handleExportDownloaded = () => {
    const map = loadDownloadedMap();
    const count = Object.keys(map).length;
    if (!count) {
      showToast('目前沒有任何已下載紀錄可匯出', true);
      return;
    }
    const payload = {
      schema: 'ig-passive-helper-downloaded-v1',
      exportedAt: new Date().toISOString(),
      downloaded: map,
    };
    copyText(JSON.stringify(payload, null, 2));
    showToast(`✓ 已將 ${count} 筆 IG 已下載紀錄 JSON 複製到剪貼簿`);
  };

  const handleImportDownloaded = () => {
    const raw = prompt('請貼上先前匯出的已下載紀錄 JSON（會依較新時間戳自動合併）：');
    if (!raw || !raw.trim()) return;
    try {
      const parsed = JSON.parse(raw);
      const incoming = parsed?.downloaded && typeof parsed.downloaded === 'object' ? parsed.downloaded : parsed;
      if (!incoming || typeof incoming !== 'object') throw new Error('格式錯誤');
      const current = loadDownloadedMap();
      let merged = 0;
      for (const [k, rec] of Object.entries(incoming)) {
        if (!k || !rec || typeof rec !== 'object') continue;
        const inAt = Number(rec.at) || 0;
        const prevAt = Number(current[k]?.at) || 0;
        if (!current[k] || inAt >= prevAt) {
          current[k] = {
            at: inAt || Date.now(),
            kind: String(rec.kind || 'media'),
            count: Number(rec.count) || 1,
            code: String(rec.code || ''),
            author: String(rec.author || ''),
          };
          merged++;
        }
      }
      saveDownloadedMap(current);
      updateUi();
      showToast(`✓ 已成功匯入／合併 ${merged} 筆已下載紀錄`);
    } catch (e) {
      showToast(`匯入失敗：JSON 格式不正確（${e?.message || e}）`, true);
    }
  };

  // ====== 名單管理與本機 JSON 匯出／匯入合併 ======
  const handleExportRecords = () => {
    const map = loadAccountMap();
    const count = Object.keys(map).length;
    if (!count) {
      showToast('目前沒有任何帳號紀錄可匯出', true);
      return;
    }
    const payload = {
      schema: 'ig-passive-helper-records-v2',
      exportedAt: new Date().toISOString(),
      accounts: map,
    };
    copyText(JSON.stringify(payload, null, 2));
    showToast(`✓ 已將 ${count} 筆帳號紀錄（含時間戳 JSON）複製到剪貼簿`);
  };

  const handleImportRecords = () => {
    const raw = prompt('請貼上先前匯出的 JSON 紀錄（會依較新時間戳自動合併）：');
    if (!raw || !raw.trim()) return;
    try {
      const parsed = JSON.parse(raw);
      const incoming = parsed?.accounts && typeof parsed.accounts === 'object' ? parsed.accounts : parsed;
      if (!incoming || typeof incoming !== 'object') throw new Error('格式錯誤');
      const current = loadAccountMap();
      let mergedCount = 0;
      for (const [k, rec] of Object.entries(incoming)) {
        const u = normalizeUser(k);
        if (!u || !rec || (rec.status !== 'wall' && rec.status !== 'ok')) continue;
        const prev = current[u];
        const inUpdated = Number(rec.updatedAt) || Number(rec.lastWallAt) || Number(rec.lastOkAt) || 0;
        const prevUpdated = prev?.updatedAt || 0;
        if (!prev || inUpdated >= prevUpdated) {
          current[u] = {
            status: rec.status,
            wallCount: Math.max(Number(rec.wallCount) || 0, prev?.wallCount || 0),
            lastWallAt: Math.max(Number(rec.lastWallAt) || 0, prev?.lastWallAt || 0),
            lastWallCode: (Number(rec.lastWallAt) || 0) >= (prev?.lastWallAt || 0) ? String(rec.lastWallCode || '') : (prev?.lastWallCode || ''),
            okCount: Math.max(Number(rec.okCount) || 0, prev?.okCount || 0),
            lastOkAt: Math.max(Number(rec.lastOkAt) || 0, prev?.lastOkAt || 0),
            lastOkCode: (Number(rec.lastOkAt) || 0) >= (prev?.lastOkAt || 0) ? String(rec.lastOkCode || '') : (prev?.lastOkCode || ''),
            updatedAt: Math.max(inUpdated, prevUpdated) || Date.now(),
          };
          mergedCount++;
        }
      }
      saveAccountMap(current);
      updateUi();
      showToast(`✓ 已成功匯入／合併 ${mergedCount} 筆帳號紀錄`);
    } catch (e) {
      showToast(`匯入失敗：JSON 格式不正確（${e?.message || e}）`, true);
    }
  };

  const handleManageRecords = () => {
    const map = loadAccountMap();
    const entries = Object.entries(map);
    if (!entries.length) {
      showToast('目前沒有任何本機帳號紀錄');
      return;
    }
    const text = entries
      .sort((a, b) => (b[1].updatedAt || 0) - (a[1].updatedAt || 0))
      .map(([u, r], i) => {
        const icon = r.status === 'wall' ? '⚠️登入牆' : '✅yt-dlp成功';
        const wPart = r.lastWallAt ? `牆:${r.wallCount}次(${fmtTime(r.lastWallAt)})` : '';
        const oPart = r.lastOkAt ? `成功:${r.okCount}次(${fmtTime(r.lastOkAt)})` : '';
        return `${i + 1}. @${u} [${icon}] ${[wPart, oPart].filter(Boolean).join(' / ')}`;
      })
      .join('\n');
    if (confirm(`本機帳號狀態紀錄（共 ${entries.length} 個）：\n\n${text}\n\n按「確定」清空全部紀錄，按「取消」保留。`)) {
      saveAccountMap({});
      updateUi();
      showToast('✓ 已清空所有本機帳號紀錄');
    }
  };

  const handleDumpToClipboard = () => {
    const ctx = getCurrentCandidates();
    const { activeCode, activeKind, isStory, storyId, candidates, all, postMeta, pagePhotos, authors, createdAt } = ctx;
    const targetList = activeCode || isStory ? candidates : all;
    if (!targetList.length && !pagePhotos.length) {
      showToast('本頁尚未偵測到任何影片或圖片格式（可點播放、按 F5 重整或點「⚠️ 查API」試試）', true);
      return;
    }

    const dlRec = getDownloadedRecord(ctx);
    const lines = [];
    lines.push(`=== IG 格式偵測報告 ===`);
    lines.push(`頁面網址: ${location.href}`);
    lines.push(`乾淨網址: ${getCleanUrl(activeCode, activeKind, ctx)}`);
    lines.push(
      isStory
        ? `限動 ID : ${storyId || '(未取得)'}`
        : `目前短碼: ${activeCode || '(非單篇貼文/Reel頁)'}`
    );
    lines.push(`發布日期: ${createdAt ? `${fmtDateCompact(createdAt)} (${fmtTime(createdAt)})` : '(未知)'}`);
    const comp = getCompositionText(candidates, pagePhotos);
    if (comp.text) lines.push(`貼文組成: ${comp.text}`);
    lines.push(`已下載過: ${dlRec ? `是 (${dlRec.kind}×${dlRec.count} @ ${fmtTime(dlRec.at)})` : '否'}`);
    lines.push(`偵測桶數: 本頁匹配影片 ${candidates.length} / 圖片 ${pagePhotos.length} / 快取總計 ${all.length}`);
    lines.push('');

    const map = loadAccountMap();
    const allAuthors = authors.length
      ? authors
      : targetList[0]?.authors?.length
      ? targetList[0].authors
      : postMeta?.authors?.length
      ? postMeta.authors
      : getFallbackAuthors(activeCode);

    lines.push(
      `作者帳號: ${allAuthors.length ? allAuthors.map((u) => '@' + u).join(', ') + (allAuthors.length > 1 ? `（共 ${allAuthors.length} 人共創）` : '') : '(未知)'}`
    );
    if (allAuthors.length) {
      lines.push(`作者主頁: ${allAuthors.map((u) => `https://www.instagram.com/${u}/`).join(' | ')}`);
    }
    const allTagged = resolveContextTaggedUsers(ctx);
    if (allTagged.length) {
      lines.push(`被標記者: ${allTagged.map((u) => '@' + u).join(', ')}（共 ${allTagged.length} 人）`);
      lines.push(`被標記者主頁: ${allTagged.map((u) => `https://www.instagram.com/${u}/`).join(' | ')}`);
    }
    for (const u of allAuthors) {
      const r = map[u];
      if (!r) continue;
      lines.push(
        `  紀錄 @${u}: 狀態=${r.status} | 登入牆=${r.wallCount || 0}次(${fmtTime(r.lastWallAt)}) | yt-dlpOK=${r.okCount || 0}次(${fmtTime(r.lastOkAt)})`
      );
    }
    if (targetList.length) {
      const rec = getRecommendation(targetList, activeCode, pagePhotos, allAuthors);
      lines.push(`建議方式: ${rec.preferYtdlp ? '先試未登入 yt-dlp（複製網址）' : '直接用 FFmpeg'} — ${rec.reason}`);
    }
    lines.push('');

    for (const b of targetList) {
      const hdrList = [...new Set(b.videos.map((v) => v.hdrKind).filter(Boolean))];
      const slideNote = b.slideIndex ? `｜第 ${b.slideIndex} 頁` : '';
      lines.push(`--- [${b.code || b.id}${slideNote}] ---`);
      lines.push(`HDR 狀態: ${b.hasHdr ? `有 HDR (${hdrList.join(', ')})` : '無 HDR（僅 SDR）'}`);
      lines.push(`xHE-AAC : ${b.hasXheAac ? '有 (mp4a.40.42)' : '無'}`);

      if (b.videos.length) {
        lines.push(`[DASH 視訊 (${b.videos.length} 條，已依 HDR → 解析度 → 碼率 排序)]`);
        b.videos.forEach((v, i) => {
          const fps = v.fps ? `${Math.round(v.fps)}fps` : '-';
          lines.push(
            `  V${i + 1}. [${v.hdrKind || 'SDR'}] ${v.width}x${v.height} | ${Math.round(v.bandwidth / 1000)}k | ${fps} | ${v.codecs || '?'} | (${v.source})`
          );
          lines.push(`      ${v.url}`);
        });
      }

      if (b.audios.length) {
        lines.push(`[DASH 音訊 (${b.audios.length} 條)]`);
        b.audios.forEach((a, i) => {
          const tag = isXheAac(a) ? 'xHE-AAC' : 'AAC';
          lines.push(
            `  A${i + 1}. [${tag}] ${Math.round(a.bandwidth / 1000)}k | ${a.asr || '-'}Hz | ${a.codecs || '?'} | (${a.source})`
          );
          lines.push(`      ${a.url}`);
        });
      }

      if (b.progressive.length) {
        lines.push(`[單檔 MP4 (${b.progressive.length} 條)]`);
        b.progressive.forEach((p, i) => {
          lines.push(
            `  P${i + 1}. ${p.width || '?'}x${p.height || '?'} | type=${p.type} | (${p.source})`
          );
          lines.push(`      ${p.url}`);
        });
      }

      const ff = buildFfmpegCommand(b, {
        preferXheAac: false,
        idxSuffix: b.slideIndex ? `_p${b.slideIndex}` : '',
        fallbackAuthors: allAuthors,
        fallbackCreatedAt: createdAt,
      });
      lines.push(`[FFmpeg 指令 (相容音訊)]`);
      lines.push(ff.cmd);
      lines.push('');
    }

    if (pagePhotos.length) {
      lines.push(`[本篇圖片原圖 (${pagePhotos.length} 張)]`);
      pagePhotos.forEach((ph, i) => {
        const ext = guessImageExt(ph.url);
        const needIdx = pagePhotos.length > 1 || Boolean(postMeta?.isCarousel) || (ph.slideIndex || 0) > 1;
        const fname = buildMediaFilename(allAuthors, activeCode || storyId || 'photo', needIdx ? `_p${ph.slideIndex || i + 1}` : '', ext, createdAt);
        lines.push(`  I${i + 1}. [第${ph.slideIndex || i + 1}頁] ${ph.width || '?'}x${ph.height || '?'} → ${fname}`);
        lines.push(`      ${ph.url}`);
      });
      lines.push('');
    }

    copyText(lines.join('\n'));
    const totalTracks = targetList.reduce(
      (sum, b) => sum + b.videos.length + b.audios.length + b.progressive.length,
      0
    );
    showToast(`✓ 已複製格式報告（${totalTracks} 條影音流${pagePhotos.length ? ` + ${pagePhotos.length} 張原圖` : ''}）`);
  };

  // ====== 頁面懸浮下載列（可拖放＋記憶位置＋進度條＋首頁瀑布流自動彈出＋100% Trusted Types 安全）======
  const ui = {
    root: null,
    panel: null,
    miniBtn: null,
    feedBadge: null,
    privBadge: null,
    dlBadge: null,
    badge: null,
    info: null,
    hint: null,
    hintText: null,
    unflagBtn: null,
    currentRecordUsers: [],
    ffBtn: null,
    urlBtn: null,
    authorUrlBtn: null,
    taggedUrlBtn: null,
    okBtn: null,
    markDlBtn: null,
    xheBtn: null,
    apiBtn: null,
    photoRow: null,
    openPhotosBtn: null,
    savePhotosBtn: null,
    toast: null,
    toastMsg: null,
    toastMeta: null,
    toastBarWrap: null,
    toastBarFill: null,
    toastActions: null,
    toastTimer: null,
    stickyToastOwnerKey: '',
    userCollapsed: false,
    miniWasDragged: false,
  };

  const makeEl = (tag, styles = {}, text = '') => {
    const el = document.createElement(tag);
    Object.assign(el.style, styles);
    if (text) el.textContent = text;
    return el;
  };

  const makeBtn = (label, bg, onClick) => {
    const btn = makeEl(
      'button',
      {
        background: bg,
        color: '#fff',
        border: '1px solid rgba(255,255,255,0.18)',
        borderRadius: '6px',
        padding: '5px 8px',
        fontSize: '12px',
        fontWeight: '600',
        cursor: 'pointer',
        lineHeight: '1.2',
        whiteSpace: 'nowrap',
      },
      label
    );
    btn.type = 'button';
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      onClick();
    });
    return btn;
  };

  const clampAndApplyPos = (left, top) => {
    if (!ui.root) return;
    const rect = ui.root.getBoundingClientRect();
    const w = rect.width || 300;
    const h = rect.height || 100;
    const maxL = Math.max(8, window.innerWidth - w - 8);
    const maxT = Math.max(8, window.innerHeight - h - 8);
    const clampedL = Math.min(Math.max(8, left), maxL);
    const clampedT = Math.min(Math.max(8, top), maxT);
    ui.root.style.left = `${Math.round(clampedL)}px`;
    ui.root.style.top = `${Math.round(clampedT)}px`;
    ui.root.style.right = 'auto';
    return { left: clampedL, top: clampedT };
  };

  const applySavedPos = () => {
    if (!ui.root) return;
    const saved = loadSavedPos();
    if (saved) {
      clampAndApplyPos(saved.left, saved.top);
    } else {
      ui.root.style.left = 'auto';
      ui.root.style.right = '16px';
      ui.root.style.top = '12px';
    }
  };

  const resetPanelPos = () => {
    clearSavedPos();
    applySavedPos();
    showToast('✓ 已重置懸浮列位置至右上角');
  };

  const attachDrag = (handleEl, { isMini = false } = {}) => {
    handleEl.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      if (!isMini && e.target.closest('button')) return;

      const rect = ui.root.getBoundingClientRect();
      const startX = e.clientX;
      const startY = e.clientY;
      const origLeft = rect.left;
      const origTop = rect.top;
      let dragged = false;

      if (!isMini) handleEl.style.cursor = 'grabbing';

      const onMove = (ev) => {
        const dx = ev.clientX - startX;
        const dy = ev.clientY - startY;
        if (!dragged && Math.hypot(dx, dy) < 5) return;
        dragged = true;
        clampAndApplyPos(origLeft + dx, origTop + dy);
      };

      const onUp = () => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        if (!isMini) handleEl.style.cursor = 'grab';
        if (dragged) {
          const finalRect = ui.root.getBoundingClientRect();
          savePos(finalRect.left, finalRect.top);
          if (isMini) {
            ui.miniWasDragged = true;
            setTimeout(() => { ui.miniWasDragged = false; }, 100);
          }
        }
      };

      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
    });
  };

  const hideToast = () => {
    clearTimeout(ui.toastTimer);
    ui.toastTimer = null;
    ui.stickyToastOwnerKey = '';
    if (ui.toast) ui.toast.style.display = 'none';
    if (ui.toastMsg) { ui.toastMsg.textContent = ''; ui.toastMsg.removeAttribute('title'); }
    if (ui.toastMeta) { ui.toastMeta.textContent = ''; ui.toastMeta.style.display = 'none'; }
    if (ui.toastBarWrap) ui.toastBarWrap.style.display = 'none';
    if (ui.toastBarFill) ui.toastBarFill.style.width = '0%';
    if (ui.toastActions) {
      while (ui.toastActions.firstChild) ui.toastActions.removeChild(ui.toastActions.firstChild);
      ui.toastActions.style.display = 'none';
    }
  };

  const updateToastProgress = ({ meta = '', metaColor = '', progressPct = null, barColor = '' } = {}) => {
    if (ui.toastMeta) {
      if (meta) {
        ui.toastMeta.textContent = meta;
        ui.toastMeta.style.display = 'block';
        if (metaColor) ui.toastMeta.style.color = metaColor;
      } else {
        ui.toastMeta.textContent = '';
        ui.toastMeta.style.display = 'none';
      }
    }
    if (ui.toastBarWrap && ui.toastBarFill && typeof progressPct === 'number' && Number.isFinite(progressPct)) {
      const pct = Math.min(100, Math.max(0, Math.round(progressPct)));
      ui.toastBarWrap.style.display = 'block';
      ui.toastBarFill.style.width = `${pct}%`;
      if (barColor) ui.toastBarFill.style.background = barColor;
    }
  };

  const showToast = (msg, isWarn = false, duration = 4500, options = null) => {
    if (!ui.toast || !ui.toastMsg || !ui.toastActions) {
      console.log('[IG FFmpeg]', msg);
      return;
    }
    if (ui.panel && ui.panel.style.display === 'none') {
      ui.panel.style.display = 'flex';
      ui.miniBtn.style.display = 'none';
      applySavedPos();
    }
    clearTimeout(ui.toastTimer);
    ui.toastTimer = null;

    ui.toastMsg.textContent = msg;
    ui.toastMsg.style.color = isWarn ? '#ffd166' : '#7ef29d';
    if (options?.title) ui.toastMsg.title = String(options.title);
    else ui.toastMsg.removeAttribute('title');

    if (ui.toastMeta) {
      const metaText = typeof options?.meta === 'string' ? options.meta : '';
      ui.toastMeta.textContent = metaText;
      ui.toastMeta.style.display = metaText ? 'block' : 'none';
      ui.toastMeta.style.color = options?.metaColor || (isWarn ? '#fde68a' : '#9dd9ff');
    }

    if (ui.toastBarWrap && ui.toastBarFill) {
      if (typeof options?.progressPct === 'number' && Number.isFinite(options.progressPct)) {
        const pct = Math.min(100, Math.max(0, Math.round(options.progressPct)));
        ui.toastBarWrap.style.display = 'block';
        ui.toastBarFill.style.width = `${pct}%`;
        ui.toastBarFill.style.background = options?.barColor || (isWarn ? '#f59e0b' : '#0095f6');
      } else {
        ui.toastBarWrap.style.display = 'none';
        ui.toastBarFill.style.width = '0%';
      }
    }

    while (ui.toastActions.firstChild) ui.toastActions.removeChild(ui.toastActions.firstChild);
    const actions = Array.isArray(options?.actions) ? options.actions : [];
    const sticky = Boolean(options?.sticky || duration === 0);
    const allowClose = options?.allowClose !== false;

    if (actions.length || (sticky && allowClose)) {
      for (const act of actions) {
        if (!act || !act.label || typeof act.onClick !== 'function') continue;
        const btn = makeBtn(act.label, act.bg || '#3a3a46', () => act.onClick());
        Object.assign(btn.style, { padding: '3px 7px', fontSize: '11px' });
        if (act.title) btn.title = act.title;
        ui.toastActions.appendChild(btn);
      }
      if (allowClose) {
        const closeBtn = makeBtn('✕', 'rgba(255,255,255,0.12)', () => hideToast());
        Object.assign(closeBtn.style, { padding: '3px 6px', fontSize: '11px', color: '#ccc', marginLeft: 'auto' });
        closeBtn.title = '關閉此提示';
        ui.toastActions.appendChild(closeBtn);
      }
      ui.toastActions.style.display = 'flex';
    } else {
      ui.toastActions.style.display = 'none';
    }

    ui.toast.style.display = 'flex';
    if (sticky) {
      ui.stickyToastOwnerKey = String(options?.ownerKey || '');
    } else {
      ui.stickyToastOwnerKey = '';
      ui.toastTimer = setTimeout(() => { hideToast(); }, duration);
    }

    const savedPos = loadSavedPos();
    if (savedPos) clampAndApplyPos(savedPos.left, savedPos.top);
  };

  const setCollapsed = (collapsed, manual = false) => {
    if (manual) ui.userCollapsed = collapsed;
    if (!ui.panel || !ui.miniBtn) return;
    ui.panel.style.display = collapsed ? 'none' : 'flex';
    ui.miniBtn.style.display = collapsed ? 'inline-flex' : 'none';
    const p = loadSavedPos();
    if (p) clampAndApplyPos(p.left, p.top);
  };

  const mountUi = () => {
    if (!document.body || (ui.root && document.body.contains(ui.root))) return;

    const root = makeEl('div', {
      position: 'fixed',
      top: '12px',
      right: '16px',
      zIndex: '2147483647',
      fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
      userSelect: 'none',
    });
    root.id = PANEL_ROOT_ID;
    root.addEventListener('click', (e) => e.stopPropagation());
    root.addEventListener('mousedown', (e) => e.stopPropagation());
    root.addEventListener('mouseenter', () => {
      feedFocus.panelHovered = true;
    });
    root.addEventListener('mouseleave', () => {
      feedFocus.panelHovered = false;
      if (!getPageCode() && !location.pathname.startsWith('/stories/')) scheduleUiUpdate(120);
    });

    const miniBtn = makeBtn('IG ⬇', 'rgba(20, 20, 26, 0.9)', () => {
      if (ui.miniWasDragged) return;
      setCollapsed(false, true);
    });
    miniBtn.style.display = 'none';
    miniBtn.style.boxShadow = '0 4px 14px rgba(0,0,0,0.35)';
    miniBtn.title = '點擊展開，按住可拖動位置';

    const panel = makeEl('div', {
      display: 'flex',
      flexDirection: 'column',
      gap: '6px',
      minWidth: '305px',
      maxWidth: '470px',
      padding: '8px 10px',
      background: 'rgba(20, 20, 26, 0.92)',
      backdropFilter: 'blur(8px)',
      color: '#f4f4f6',
      border: '1px solid rgba(255,255,255,0.16)',
      borderRadius: '10px',
      boxShadow: '0 6px 20px rgba(0,0,0,0.4)',
      fontSize: '12px',
    });

    const header = makeEl('div', {
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: '6px',
      cursor: 'grab',
      paddingBottom: '2px',
    });
    header.title = '按住此標題列可拖動位置；雙擊重置回右上角';
    header.addEventListener('dblclick', (e) => {
      if (e.target.closest('button')) return;
      e.stopPropagation();
      resetPanelPos();
    });

    const titleWrap = makeEl('div', {
      display: 'flex',
      alignItems: 'center',
      gap: '5px',
      flexWrap: 'wrap',
    });
    const dragGrip = makeEl('span', { color: '#777', fontSize: '12px', letterSpacing: '-1px' }, '⋮⋮');
    const title = makeEl('span', { fontWeight: '700', letterSpacing: '0.2px' }, 'IG 下載');
    const feedBadge = makeEl(
      'span',
      {
        display: 'none',
        padding: '2px 5px',
        borderRadius: '4px',
        fontSize: '11px',
        fontWeight: '700',
        background: 'rgba(56, 189, 248, 0.2)',
        color: '#7dd3fc',
      },
      '🌊 動態'
    );
    const privBadge = makeEl(
      'span',
      {
        padding: '2px 5px',
        borderRadius: '4px',
        fontSize: '11px',
        fontWeight: '700',
        background: 'rgba(255,255,255,0.1)',
        color: '#bbb',
      },
      '...'
    );
    const dlBadge = makeEl(
      'span',
      {
        display: 'none',
        padding: '2px 6px',
        borderRadius: '4px',
        fontSize: '11px',
        fontWeight: '700',
        background: 'rgba(34, 197, 94, 0.25)',
        color: '#86efac',
        border: '1px solid rgba(134, 239, 172, 0.45)',
        cursor: 'pointer',
      },
      '✓ 已下載'
    );
    dlBadge.addEventListener('click', (e) => {
      e.stopPropagation();
      if (confirm('要清除本篇的「✓ 已下載」標記嗎？')) handleClearCurrentDownloaded();
    });
    const badge = makeEl(
      'span',
      {
        padding: '2px 6px',
        borderRadius: '4px',
        fontSize: '11px',
        fontWeight: '700',
        background: 'rgba(255,255,255,0.12)',
        color: '#ccc',
      },
      '掃描中'
    );
    titleWrap.append(dragGrip, title, feedBadge, privBadge, dlBadge, badge);

    const hideBtn = makeBtn('—', 'transparent', () => setCollapsed(true, true));
    Object.assign(hideBtn.style, { padding: '1px 6px', border: 'none', color: '#aaa' });
    header.append(titleWrap, hideBtn);

    const info = makeEl(
      'div',
      {
        fontSize: '11px',
        color: '#c9c9d1',
        lineHeight: '1.35',
        wordBreak: 'break-all',
      },
      '等待偵測媒體...'
    );

    const hint = makeEl('div', {
      display: 'none',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: '6px',
      fontSize: '11px',
      lineHeight: '1.35',
      padding: '4px 6px',
      borderRadius: '5px',
      background: 'rgba(255,255,255,0.06)',
    });
    const hintText = makeEl('span', { flex: '1', wordBreak: 'break-word' });
    const unflagBtn = makeBtn('清除紀錄', 'rgba(255,255,255,0.12)', () => {
      if (!ui.currentRecordUsers.length) return;
      const users = [...ui.currentRecordUsers];
      removeAccountRecords(users);
      updateUi();
      showToast(`✓ 已清除 ${users.map((u) => '@' + u).join(', ')} 的本機狀態紀錄`);
    });
    Object.assign(unflagBtn.style, {
      display: 'none',
      padding: '2px 6px',
      fontSize: '10px',
      color: '#ddd',
      border: '1px solid rgba(255,255,255,0.28)',
    });
    unflagBtn.title = '忘記此處標記帳號的登入牆 / yt-dlp 成功紀錄';
    hint.append(hintText, unflagBtn);

    const btnRow = makeEl('div', { display: 'flex', gap: '5px', flexWrap: 'wrap' });
    const ffBtn = makeBtn('⬇ 複製 FFmpeg', '#0095f6', () => handleFfmpegCopy(false));
    ffBtn.title = '複製 PowerShell FFmpeg 下載指令（HDR優先 / 無HDR自動SDR最高畫質）';
    const urlBtn = makeBtn('🔗 複製網址', '#3a3a46', handleUrlCopy);
    urlBtn.title = '複製乾淨的 IG 貼文/Reel 網址，貼給未登入 yt-dlp 抓高畫質';
    const authorUrlBtn = makeBtn('👤 作者主頁', '#3a3a46', handleCopyAuthorUrl);
    authorUrlBtn.title = '複製創作者的乾淨 IG 主頁網址（共創時可選作者）';
    const taggedUrlBtn = makeBtn('🏷️ 被標記者', '#3a3a46', handleCopyTaggedUrl);
    taggedUrlBtn.style.display = 'none';
    taggedUrlBtn.title = '點擊複製被標記者乾淨主頁網址（多人時可選擇）';
    const okBtn = makeBtn('✓ yt-dlpOK', '#264032', handleMarkYtdlpSuccess);
    okBtn.title = '可選：未登入 yt-dlp 下載成功後點一下，記錄此帳號（含共創）成功時間戳';
    const markDlBtn = makeBtn('✓ 標記已下載', '#264032', handleMarkCurrentDownloaded);
    markDlBtn.title = '手動將本篇貼文或 Reel 記錄為「已下載」（重複滑到時顯示綠色已下載徽章）';
    const xheBtn = makeBtn('🎧 xHE-AAC', '#3a3a46', () => handleFfmpegCopy(true));
    const dumpBtn = makeBtn('📋 格式', '#3a3a46', handleDumpToClipboard);
    const apiBtn = makeBtn('⚠️ 查API', '#8a4b08', handleManualApiLookup);
    apiBtn.title = '手動單次查詢 Web Media API（非純被動，僅偶爾需要時點擊；內建冷卻與自動熔斷）';
    btnRow.append(ffBtn, urlBtn, authorUrlBtn, taggedUrlBtn, okBtn, markDlBtn, xheBtn, dumpBtn, apiBtn);

    const photoRow = makeEl('div', {
      display: 'none',
      gap: '5px',
      flexWrap: 'wrap',
      paddingTop: '4px',
      borderTop: '1px solid rgba(255,255,255,0.1)',
    });
    const openPhotosBtn = makeBtn('🖼️ 背景開原圖', '#2c5478', handleOpenAllPhotos);
    openPhotosBtn.title = '在背景分頁依序開啟本篇所有照片原圖（不切換目前分頁）';
    const savePhotosBtn = makeBtn('💾 另存全部照片', '#264032', handleDownloadAllPhotos);
    savePhotosBtn.title = '透過瀏覽器直接批次下載本篇所有原圖（5張以上自動亮燈推薦；含進度條與失敗重試）';
    photoRow.append(openPhotosBtn, savePhotosBtn);

    const toast = makeEl('div', {
      display: 'none',
      flexDirection: 'column',
      gap: '5px',
      fontSize: '11px',
      lineHeight: '1.35',
      paddingTop: '5px',
      borderTop: '1px solid rgba(255,255,255,0.12)',
    });
    const toastMsg = makeEl('div', { wordBreak: 'break-word' });
    const toastMeta = makeEl('div', {
      display: 'none',
      fontSize: '10.5px',
      color: '#9dd9ff',
      fontVariantNumeric: 'tabular-nums',
      wordBreak: 'break-word',
    });
    const toastBarWrap = makeEl('div', {
      display: 'none',
      width: '100%',
      height: '3px',
      borderRadius: '2px',
      background: 'rgba(255,255,255,0.12)',
      overflow: 'hidden',
    });
    const toastBarFill = makeEl('div', {
      height: '100%',
      width: '0%',
      background: '#0095f6',
      transition: 'width 0.12s linear',
    });
    toastBarWrap.appendChild(toastBarFill);
    const toastActions = makeEl('div', { display: 'none', gap: '5px', flexWrap: 'wrap', alignItems: 'center' });
    toast.append(toastMsg, toastMeta, toastBarWrap, toastActions);

    panel.append(header, info, hint, btnRow, photoRow, toast);
    root.append(miniBtn, panel);
    document.body.appendChild(root);

    Object.assign(ui, {
      root, panel, miniBtn, feedBadge, privBadge, dlBadge, badge,
      info, hint, hintText, unflagBtn,
      ffBtn, urlBtn, authorUrlBtn, taggedUrlBtn, okBtn, markDlBtn, xheBtn, apiBtn,
      photoRow, openPhotosBtn, savePhotosBtn,
      toast, toastMsg, toastMeta, toastBarWrap, toastBarFill, toastActions,
    });

    attachDrag(header, { isMini: false });
    attachDrag(miniBtn, { isMini: true });
    applySavedPos();
    updateUi();
  };

  const updatePhotoRow = (pagePhotos) => {
    const pCount = pagePhotos.length;
    if (!pCount) {
      ui.photoRow.style.display = 'none';
      return;
    }
    ui.photoRow.style.display = 'flex';
    const recommendBatchSave = pCount >= PHOTO_RECOMMEND_THRESHOLD;

    ui.openPhotosBtn.textContent = `🖼️ 背景開原圖 (${pCount}張)`;
    ui.openPhotosBtn.style.background = recommendBatchSave ? '#3a3a46' : '#1f6f8b';
    ui.openPhotosBtn.style.border = '1px solid rgba(255,255,255,0.18)';

    if (photoDlBusy) {
      ui.savePhotosBtn.textContent = '⏳ 另存中...';
      ui.savePhotosBtn.disabled = true;
      ui.savePhotosBtn.style.opacity = '0.75';
      ui.savePhotosBtn.style.cursor = 'wait';
    } else {
      ui.savePhotosBtn.disabled = false;
      ui.savePhotosBtn.style.opacity = '1';
      ui.savePhotosBtn.style.cursor = 'pointer';
      if (recommendBatchSave) {
        ui.savePhotosBtn.textContent = `⭐ 另存全部照片 (${pCount}張)`;
        ui.savePhotosBtn.style.background = '#16a34a';
        ui.savePhotosBtn.style.border = '1px solid #86efac';
        ui.savePhotosBtn.style.boxShadow = '0 0 8px rgba(22, 163, 74, 0.55)';
      } else {
        ui.savePhotosBtn.textContent = `💾 另存全部照片 (${pCount}張)`;
        ui.savePhotosBtn.style.background = '#2b593f';
        ui.savePhotosBtn.style.border = '1px solid rgba(255,255,255,0.18)';
        ui.savePhotosBtn.style.boxShadow = 'none';
      }
    }
  };

  let lastFeedActive = false;
  let lastFeedSig = '';
  let lastStoryDomSig = '';

  const updateUi = () => {
    if (!ui.root || !document.body?.contains(ui.root)) {
      mountUi();
      if (!ui.root) return;
    }

    const ctx = getCurrentCandidates();
    const ownerKey = getPostOwnerKey(ctx);
    if (ui.stickyToastOwnerKey && ownerKey !== ui.stickyToastOwnerKey && !photoDlBusy) hideToast();

    const {
      pageCode, activeCode, isFeed, isStory, storyId, storyDom, activeFeed,
      candidates, postMeta, pagePhotos, authors, createdAt, isDomFallbackPhoto,
    } = ctx;
    const isDetailPage = Boolean(pageCode) || isStory;
    const isFeedActive = Boolean(!isDetailPage && isFeed);
    const isModalFeed = Boolean(isFeedActive && activeFeed?.isModal);
    const hasTargetId = Boolean(activeCode || storyId);

    if (isModalFeed && !lastFeedActive) {
      ui.userCollapsed = false;
      setCollapsed(false, false);
    } else if (isFeedActive && !lastFeedActive && !ui.userCollapsed) {
      setCollapsed(false, false);
    } else if (!isFeedActive && lastFeedActive && !isDetailPage && !ui.userCollapsed) {
      setCollapsed(true, false);
    } else if (!ui.userCollapsed) {
      setCollapsed(!(isDetailPage || isFeedActive), false);
    }
    lastFeedActive = isFeedActive;
    lastFeedSig = isFeedActive ? `${isModalFeed ? 'md' : 'fd'}:${activeCode}` : '';
    lastStoryDomSig = isStory ? `${storyId}|${storyDom?.photo?.url || ''}|${storyDom?.hasVideo ? 1 : 0}` : '';

    if (ui.feedBadge) {
      if (isFeedActive) {
        ui.feedBadge.style.display = 'inline-block';
        ui.feedBadge.textContent = isModalFeed ? '📌 彈窗' : '🌊 動態';
        ui.feedBadge.title = isModalFeed
          ? '目前鎖定燈箱彈窗中的貼文'
          : '目前自動追蹤首頁瀑布流焦點／游標指向貼文（移入面板可暫鎖目標）';
      } else {
        ui.feedBadge.style.display = 'none';
      }
    }

    const dlRec = getDownloadedRecord(ctx);
    if (ui.dlBadge) {
      if (dlRec) {
        ui.dlBadge.style.display = 'inline-block';
        ui.dlBadge.textContent = '✓ 已下載';
        ui.dlBadge.title = `已於 ${fmtTime(dlRec.at)} 記錄（${dlRec.kind} ×${dlRec.count}）｜點擊可清除本篇已下載標記`;
      } else {
        ui.dlBadge.style.display = 'none';
      }
    }

    const authorList = resolveContextAuthors(ctx);
    if (ui.authorUrlBtn) {
      ui.authorUrlBtn.style.opacity = authorList.length ? '1' : '0.45';
      ui.authorUrlBtn.title = authorList.length
        ? `複製作者主頁乾淨網址 (${authorList.map((u) => '@' + u).join(', ')})`
        : '本頁尚未偵測到作者帳號名稱';
    }

    const taggedList = resolveContextTaggedUsers(ctx);
    if (ui.taggedUrlBtn) {
      if (taggedList.length) {
        ui.taggedUrlBtn.style.display = '';
        ui.taggedUrlBtn.textContent =
          taggedList.length > 1 ? `🏷️ 被標記者 (${taggedList.length})` : '🏷️ 被標記者';
        ui.taggedUrlBtn.title =
          taggedList.length > 1
            ? `點擊複製被標記者乾淨主頁網址（共 ${taggedList.length} 人，點擊可選擇：${taggedList.map((u) => '@' + u).join(', ')}）`
            : `點擊複製被標記者乾淨主頁網址 (@${taggedList[0]})`;
      } else {
        ui.taggedUrlBtn.style.display = 'none';
      }
    }

    if (ui.markDlBtn) {
      const hasDlKey = getTargetDownloadKeys(ctx).length > 0;
      const justCopied = Boolean(lastCopiedPostKey && lastCopiedPostKey === ownerKey && !dlRec);
      ui.markDlBtn.textContent = dlRec ? '✓ 已標記' : '✓ 標記已下載';
      ui.markDlBtn.style.opacity = hasDlKey ? '1' : '0.4';
      ui.markDlBtn.style.background = justCopied ? '#16a34a' : dlRec ? '#1f4d35' : '#264032';
      ui.markDlBtn.style.border = justCopied ? '1px solid #86efac' : '1px solid rgba(255,255,255,0.18)';
      ui.markDlBtn.style.boxShadow = justCopied ? '0 0 8px rgba(22, 163, 74, 0.55)' : 'none';
    }

    const { mediaId } = resolveCurrentMediaId(activeCode, storyId);
    if (apiState.blocked) {
      ui.apiBtn.textContent = '⛔ 已熔斷';
      ui.apiBtn.disabled = true;
      ui.apiBtn.style.background = '#5a1e1e';
      ui.apiBtn.style.opacity = '0.6';
      ui.apiBtn.style.cursor = 'not-allowed';
    } else if (apiState.busy) {
      ui.apiBtn.textContent = '⏳ 查詢中';
      ui.apiBtn.disabled = true;
      ui.apiBtn.style.background = '#8a4b08';
      ui.apiBtn.style.opacity = '0.8';
      ui.apiBtn.style.cursor = 'wait';
    } else if (mediaId && apiState.queriedIds.has(mediaId)) {
      ui.apiBtn.textContent = '✓ 已查API';
      ui.apiBtn.disabled = false;
      ui.apiBtn.style.background = '#2b593f';
      ui.apiBtn.style.opacity = '0.9';
      ui.apiBtn.style.cursor = 'pointer';
    } else {
      ui.apiBtn.textContent = '⚠️ 查API';
      ui.apiBtn.disabled = false;
      ui.apiBtn.style.background = '#8a4b08';
      ui.apiBtn.style.opacity = hasTargetId ? '1' : '0.5';
      ui.apiBtn.style.cursor = 'pointer';
    }

    if (ui.urlBtn) {
      ui.urlBtn.title = isStory
        ? '複製乾淨的 IG 限時動態網址'
        : '複製乾淨的 IG 貼文/Reel 網址，貼給未登入 yt-dlp 抓高畫質';
    }

    updatePhotoRow(pagePhotos);

    const dateTag = fmtDateCompact(createdAt);
    const dateSeg = dateTag ? ` · ${dateTag}` : '';

    // ====== 純圖片貼文／尚未載入軌道的貼文（無影片軌道） ======
    if (!candidates.length) {
      const pCount = pagePhotos.length;
      const authorTag = formatAuthorsBadge(authors);
      const isLocked = isStory || postMeta?.isPrivate === true || (activeCode && activeCode.length > 28);
      const targetLabel = activeCode || storyId || 'photo';

      ui.privBadge.title = authors.length ? `創作者：${authors.map((u) => '@' + u).join(', ')}` : '';
      if (isLocked) {
        ui.privBadge.textContent = `${isStory ? '🔒 限動' : '🔒 私密'}${authorTag}`;
        ui.privBadge.style.background = 'rgba(235, 87, 87, 0.22)';
        ui.privBadge.style.color = '#ff9c9c';
      } else if (postMeta?.isPrivate === false) {
        ui.privBadge.textContent = `🌐 公開${authorTag}`;
        ui.privBadge.style.background = 'rgba(46, 204, 113, 0.2)';
        ui.privBadge.style.color = '#7ef29d';
      } else {
        ui.privBadge.textContent = `${isStory ? '🔒 限動' : '—'}${authorTag}`;
        ui.privBadge.style.background = 'rgba(255,255,255,0.1)';
        ui.privBadge.style.color = '#aaa';
      }

      ui.ffBtn.style.background = '#3a3a46';
      ui.ffBtn.style.opacity = '0.45';
      const hasVideoHint = Boolean(activeFeed?.hasVideo || storyDom?.hasVideo);
      ui.urlBtn.style.background = hasVideoHint && activeCode && !isStory ? '#1e8e4e' : '#3a3a46';
      ui.urlBtn.style.opacity = hasTargetId || isStory ? '1' : '0.6';
      ui.okBtn.style.opacity = !activeCode || isLocked || !authors.length
        ? '0.4'
        : lastCopiedPostKey === ownerKey
        ? '1'
        : '0.78';
      ui.xheBtn.style.opacity = '0.4';
      ui.unflagBtn.style.display = 'none';
      ui.currentRecordUsers = [];

      if (pCount > 0) {
        const topPh = pagePhotos[0];
        ui.badge.textContent = `🖼️ 純圖片 (${pCount}張)`;
        ui.badge.style.background = 'rgba(22, 163, 74, 0.22)';
        ui.badge.style.color = '#86efac';
        ui.info.textContent = `[${targetLabel}${dateSeg}] 偵測到 ${pCount} 張原圖（首張 ${topPh.width || '?'}x${topPh.height || '?'}）`;
        ui.hint.style.display = 'flex';
        const domCarouselNote =
          isDomFallbackPhoto && isStory
            ? '（DOM 預覽圖，若需更高原圖解析度可點「⚠️ 查API」）'
            : isDomFallbackPhoto && activeFeed?.slideCountHint > pCount
            ? `｜DOM 預覽僅取得 ${pCount}/${activeFeed.slideCountHint} 張（完整輪播可按 F5 或點「⚠️ 查API」）`
            : isDomFallbackPhoto
            ? '（DOM 預覽圖，若畫質不足可點「⚠️ 查API」）'
            : '';
        if (pCount >= PHOTO_RECOMMEND_THRESHOLD) {
          ui.hintText.textContent = `💡 共 ${pCount} 張照片（達 ${PHOTO_RECOMMEND_THRESHOLD}+ 張）→ 推薦直接點「⭐ 另存全部照片」一次存檔${domCarouselNote}`;
          ui.hintText.style.color = '#86efac';
          ui.hint.style.background = 'rgba(22, 163, 74, 0.18)';
        } else {
          ui.hintText.textContent = `💡 共 ${pCount} 張照片 → 可點「🖼️ 背景開原圖」或「💾 另存全部照片」${domCarouselNote}`;
          ui.hintText.style.color = '#8cd0ff';
          ui.hint.style.background = 'rgba(0, 149, 246, 0.12)';
        }
      } else if (hasVideoHint && (hasTargetId || isStory)) {
        ui.badge.textContent = '🎬 偵測影片中';
        ui.badge.style.background = 'rgba(0, 149, 246, 0.22)';
        ui.badge.style.color = '#7cc8ff';
        if (isStory) {
          ui.info.textContent = `[${targetLabel}${dateSeg}] 限動含影片，尚未攔截到 DASH 軌道（可重播限動或點「⚠️ 查API」）`;
          ui.hintText.textContent = '💡 限時動態（必鎖登入）→ 重播或切換上一則後即可複製 FFmpeg，或點「⚠️ 查API」取得軌道';
        } else {
          ui.info.textContent = `[${activeCode}${dateSeg}] 尚未攔截到 DASH 軌道（可點播放、複製網址給 yt-dlp 或點「⚠️ 查API」）`;
          ui.hintText.textContent = '💡 可先點「🔗 複製網址」給未登入 yt-dlp，或播放影片後即自動抓出 FFmpeg 軌道';
        }
        ui.hint.style.display = 'flex';
        ui.hintText.style.color = '#8cd0ff';
        ui.hint.style.background = 'rgba(0, 149, 246, 0.12)';
      } else {
        ui.badge.textContent = '無媒體';
        ui.badge.style.background = 'rgba(255,255,255,0.12)';
        ui.badge.style.color = '#aaa';
        ui.info.textContent = isStory
          ? storyId
            ? `[${storyId}${dateSeg}] 未抓到限動媒體（切換上一則／下一則、按 F5 或點「⚠️ 查API」）`
            : '限時動態頁尚未偵測到媒體（切換下一則、等待載入或按 F5 重整）'
          : activeCode
          ? `[${activeCode}${dateSeg}] 未抓到資料（點播放、捲動或按 F5 重整）`
          : '請瀏覽動態瀑布流貼文，或打開單篇貼文／Reel／限時動態頁面';
        ui.hint.style.display = 'none';
      }
      return;
    }

    // ====== 含影片貼文（單影片 / 多影片 / 影音混合） ======
    ui.ffBtn.style.opacity = '1';
    ui.urlBtn.style.opacity = '1';
    const b = candidates[0];
    const v = b.videos[0];
    const { track: a } = pickAudio(b.audios, false);
    const authorTag = formatAuthorsBadge(authors);
    const isLocked = isStory || b.isPrivate === true || (activeCode && activeCode.length > 28);

    ui.privBadge.title = authors.length ? `創作者：${authors.map((u) => '@' + u).join(', ')}` : '';
    if (isLocked) {
      ui.privBadge.textContent = `${isStory ? '🔒 限動' : '🔒 私密'}${authorTag}`;
      ui.privBadge.style.background = 'rgba(235, 87, 87, 0.22)';
      ui.privBadge.style.color = '#ff9c9c';
    } else if (b.isPrivate === false) {
      ui.privBadge.textContent = `🌐 公開${authorTag}`;
      ui.privBadge.style.background = 'rgba(46, 204, 113, 0.2)';
      ui.privBadge.style.color = '#7ef29d';
    } else {
      ui.privBadge.textContent = `❓ 未知${authorTag}`;
      ui.privBadge.style.background = 'rgba(255,255,255,0.1)';
      ui.privBadge.style.color = '#ccc';
    }

    const rec = getRecommendation(candidates, activeCode, pagePhotos, authors);
    const compBadge = rec.comp?.short ? ` · ${rec.comp.short}` : '';
    if (b.hasHdr && v) {
      ui.badge.textContent = `★ HDR (${v.hdrKind})${compBadge}`;
      ui.badge.style.background = 'rgba(255, 179, 0, 0.22)';
      ui.badge.style.color = '#ffd166';
    } else {
      ui.badge.textContent = `無 HDR → SDR${compBadge}`;
      ui.badge.style.background = 'rgba(0, 149, 246, 0.22)';
      ui.badge.style.color = '#7cc8ff';
    }

    const photoHintSuffix =
      pagePhotos.length >= PHOTO_RECOMMEND_THRESHOLD
        ? `｜照片達 ${pagePhotos.length} 張，推薦點下方「⭐ 另存全部照片」`
        : rec.comp?.isMixed
        ? '｜照片可用下方按鈕開啟或另存'
        : '';

    ui.hint.style.display = 'flex';
    if (rec.mode === 'wall') {
      ui.currentRecordUsers = rec.recordUsers || [];
      ui.hintText.textContent = `⚠️ ${rec.reason} → 建議直接點「⬇ 複製 FFmpeg」${photoHintSuffix}`;
      ui.hintText.style.color = '#ffd166';
      ui.hint.style.background = 'rgba(255, 179, 0, 0.14)';
      ui.unflagBtn.style.display = 'inline-block';
      ui.ffBtn.style.background = '#0095f6';
      ui.urlBtn.style.background = '#3a3a46';
    } else if (rec.mode === 'verified_ok') {
      ui.currentRecordUsers = rec.recordUsers || [];
      ui.hintText.textContent = `✅ ${rec.reason} → 建議點「🔗 複製網址」進 yt-dlp${photoHintSuffix}`;
      ui.hintText.style.color = '#7ef29d';
      ui.hint.style.background = 'rgba(46, 204, 113, 0.16)';
      ui.unflagBtn.style.display = 'inline-block';
      ui.urlBtn.style.background = '#1e8e4e';
      ui.ffBtn.style.background = '#2c5478';
    } else if (rec.preferYtdlp) {
      ui.currentRecordUsers = [];
      ui.hintText.textContent = `💡 ${rec.reason} → 建議先點「🔗 複製網址」進未登入 yt-dlp${photoHintSuffix}`;
      ui.hintText.style.color = '#7ef29d';
      ui.hint.style.background = 'rgba(46, 204, 113, 0.12)';
      ui.unflagBtn.style.display = 'none';
      ui.urlBtn.style.background = '#1e8e4e';
      ui.ffBtn.style.background = '#2c5478';
    } else {
      ui.currentRecordUsers = [];
      ui.hintText.textContent = `💡 ${rec.reason} → 建議直接點「⬇ 複製 FFmpeg」${photoHintSuffix}`;
      ui.hintText.style.color = '#8cd0ff';
      ui.hint.style.background = 'rgba(0, 149, 246, 0.12)';
      ui.unflagBtn.style.display = 'none';
      ui.ffBtn.style.background = '#0095f6';
      ui.urlBtn.style.background = '#3a3a46';
    }

    const justCopiedUrl = Boolean(activeCode && lastUrlCopy.code === activeCode);
    ui.okBtn.style.opacity = isLocked || !authors.length ? '0.4' : justCopiedUrl ? '1' : '0.78';
    ui.okBtn.style.border = justCopiedUrl
      ? '1px solid #7ef29d'
      : '1px solid rgba(255,255,255,0.18)';
    ui.okBtn.style.background = justCopiedUrl ? '#1f6f43' : '#264032';

    if (v) {
      const codecShort = (v.codecs || '').split('.')[0] || 'video';
      const audioShort = a ? ` + ${Math.round(a.bandwidth / 1000)}k` : '';
      const slideTag = b.slideIndex && candidates.length > 1 ? ` 第${b.slideIndex}頁` : '';
      const compInfo = rec.comp?.text ? ` ｜ ${rec.comp.text}` : '';
      ui.info.textContent = `[${b.code || b.id}${slideTag}${dateSeg}] ${v.width}x${v.height} ${Math.round(v.bandwidth / 1000)}k ${codecShort}${audioShort}${compInfo}`;
    } else {
      const p = b.progressive[0];
      const compInfo = rec.comp?.text ? ` ｜ ${rec.comp.text}` : '';
      ui.info.textContent = `[${b.code || b.id}${dateSeg}] 單檔 MP4 ${p.width || '?'}x${p.height || '?'}${compInfo}`;
    }

    ui.xheBtn.style.opacity = b.hasXheAac ? '1' : '0.55';
    ui.xheBtn.style.background = b.hasXheAac ? '#6c47ff' : '#3a3a46';
    ui.xheBtn.title = b.hasXheAac ? '本片含 xHE-AAC 音訊' : '本片未偵測到 xHE-AAC（點擊會退回相容 AAC）';
  };

  // ====== 啟動、瀑布流焦點追蹤、視窗縮放防出界、SPA 與跨分頁同步 ======
  let lastHref = location.href;
  const startWatch = () => {
    scanScriptTags();
    mountUi();
    setTimeout(() => { scanScriptTags(); updateUi(); }, 500);

    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) updateUi();
    });
    window.addEventListener('resize', () => {
      const saved = loadSavedPos();
      if (saved) clampAndApplyPos(saved.left, saved.top);
    });
    window.addEventListener('scroll', () => {
      if (feedFocus.hoveredCard && !feedFocus.panelHovered && Math.abs(window.scrollY - feedFocus.hoveredScrollY) > 60) {
        feedFocus.hoveredCard = null;
      }
      if (!getPageCode() && !location.pathname.startsWith('/stories/')) {
        scheduleUiUpdate(150);
      }
    }, { passive: true });
    document.addEventListener('mouseover', (e) => {
      if (getPageCode() || location.pathname.startsWith('/stories/')) return;
      const t = e.target;
      if (!t || !(t instanceof Element)) return;
      if (t.closest(`#${PANEL_ROOT_ID}`)) return;
      const card = t.closest('article');
      if (card && card !== feedFocus.hoveredCard) {
        const meta = extractFeedArticleMeta(card, Boolean(card.closest('[role="dialog"]')));
        if (meta) {
          feedFocus.hoveredCard = card;
          feedFocus.hoveredScrollY = window.scrollY;
          scheduleUiUpdate(80);
        }
      }
    }, true);
    document.addEventListener('click', (e) => {
      const t = e.target;
      if (t instanceof Element && t.closest(`#${PANEL_ROOT_ID}`)) return;
      scheduleUiUpdate(150);
      setTimeout(updateUi, 480);
    }, true);
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' || e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        scheduleUiUpdate(120);
      }
    }, true);

    setInterval(() => {
      if (!ui.root || !document.body?.contains(ui.root)) mountUi();
      if (location.href !== lastHref) {
        lastHref = location.href;
        onSpaRouteChange();
        updateUi();
      } else {
        scanScriptTags();
        if (!getPageCode() && !location.pathname.startsWith('/stories/')) {
          const nowActive = detectActiveFeedPost();
          const nowSig = nowActive ? `${nowActive.isModal ? 'md' : 'fd'}:${nowActive.code}` : '';
          if (Boolean(nowActive) !== lastFeedActive || nowSig !== lastFeedSig) {
            updateUi();
          }
        } else if (location.pathname.startsWith('/stories/')) {
          const sInfo = getPageStory();
          const sDom = detectActiveStoryDom(sInfo);
          const nowSid = sInfo?.storyId || sDom?.storyId || '';
          const nowStorySig = `${nowSid}|${sDom?.photo?.url || ''}|${sDom?.hasVideo ? 1 : 0}`;
          if (nowStorySig !== lastStoryDomSig) {
            updateUi();
          }
        }
      }
    }, 800);
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', startWatch, { once: true });
  } else {
    startWatch();
  }

  GM_registerMenuCommand('⬇ 複製 FFmpeg 指令 (HDR優先 / 無HDR自動SDR)', () => handleFfmpegCopy(false));
  GM_registerMenuCommand('🔗 複製乾淨網址 (給未登入 yt-dlp 用)', handleUrlCopy);
  GM_registerMenuCommand('👤 複製作者主頁乾淨網址', handleCopyAuthorUrl);
  GM_registerMenuCommand('🏷️ 複製被標記者乾淨主頁網址', handleCopyTaggedUrl);
  GM_registerMenuCommand('✅ 標記本帳號(含共創)未登入 yt-dlp 成功', handleMarkYtdlpSuccess);
  GM_registerMenuCommand('✓ 手動標記本篇貼文為「已下載」', handleMarkCurrentDownloaded);
  GM_registerMenuCommand('↩️ 清除本篇「已下載」標記', handleClearCurrentDownloaded);
  GM_registerMenuCommand('⚙️ 切換「複製影片指令/網址時自動標記已下載」', handleToggleAutoMarkVideo);
  GM_registerMenuCommand('🖼️ 背景分頁開啟本頁所有照片原圖', handleOpenAllPhotos);
  GM_registerMenuCommand('💾 瀏覽器批次另存本頁所有照片原圖', handleDownloadAllPhotos);
  GM_registerMenuCommand('🎧 複製 FFmpeg 指令 (優先 xHE-AAC)', () => handleFfmpegCopy(true));
  GM_registerMenuCommand('📋 複製本頁所有格式報告 (含原圖直連)', handleDumpToClipboard);
  GM_registerMenuCommand('⚠️ 手動查一次高畫質 API（單篇・低頻使用）', handleManualApiLookup);
  GM_registerMenuCommand('📤 匯出帳號紀錄 JSON (備份/分享)', handleExportRecords);
  GM_registerMenuCommand('📥 匯入並合併帳號紀錄 JSON', handleImportRecords);
  GM_registerMenuCommand('🧹 檢視/清空本機帳號紀錄名單', handleManageRecords);
  GM_registerMenuCommand('📤 匯出「已下載」貼文紀錄 JSON (備份/分享)', handleExportDownloaded);
  GM_registerMenuCommand('📥 匯入並合併「已下載」貼文紀錄 JSON', handleImportDownloaded);
  GM_registerMenuCommand('🗂️ 檢視/清空本機「已下載」貼文紀錄名單', handleManageDownloadedRecords);
  GM_registerMenuCommand('📐 重置懸浮列位置 (回右上角)', resetPanelPos);
})();