// ==UserScript==
// @name               IG 最高畫質下載列（影音圖全能・共創支援・時間戳記憶）
// @name:zh-CN         IG 最高画质下载栏（影音图全能・共创支持・时间戳记忆）
// @name:en            IG Passive FFmpeg Helper (HDR/SDR Video, Original Photos & Local Memory)
// @namespace          local.ig.ffmpeg
// @version            3.9.1
// @author             tsai82118
// @license            MIT
// @homepageURL        https://github.com/tsai82118/ig-passive-ffmpeg-helper
// @supportURL         https://github.com/tsai82118/ig-passive-ffmpeg-helper/issues
// @downloadURL        https://raw.githubusercontent.com/tsai82118/ig-passive-ffmpeg-helper/main/ig-passive-ffmpeg-helper.user.js
// @updateURL          https://raw.githubusercontent.com/tsai82118/ig-passive-ffmpeg-helper/main/ig-passive-ffmpeg-helper.user.js
// @description        純被動偵測單/多創作者、影片與圖片原圖、HDR/SDR，支援拖放記憶位置、登入牆/yt-dlp時間戳、以及照片批次背景開啟與瀏覽器批次另存
// @description:zh-CN  纯被动检测单/多创作者、视频与图片原图、HDR/SDR，支持拖放记忆位置、登录墙/yt-dlp时间戳、以及照片批量后台打开与浏览器批量另存
// @description:en     Passive-first Instagram helper for HDR/SDR videos & original photos — PowerShell FFmpeg commands, unauthenticated yt-dlp routing, co-author support, draggable UI, and local timestamp memory.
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
// @grant              unsafeWindow
// @connect            cdninstagram.com
// @connect            fbcdn.net
// @run-at             document-start
// ==/UserScript==

(() => {
  'use strict';

  // ====== 基本設定 ======
  const OUT_DIR = '$env:USERPROFILE\\Downloads';
  // false = 直接由瀏覽器存進預設下載資料夾（批次多圖推薦）；true = 每張都彈出「另存新檔」對話框
  const PHOTO_SAVE_AS_DIALOG = false;
  const PHOTO_RECOMMEND_THRESHOLD = 5; // 達 5 張以上亮燈推薦批次另存
  const MAX_FILENAME_LEN = 160;        // 檔名超過此長度時，多共創自動縮減為前兩位作者

  const LEGACY_WALL_KEY = 'ig_suspected_wall_accounts_v1';
  const HISTORY_STORE_KEY = 'ig_account_history_v2';
  const POS_STORE_KEY = 'ig_panel_pos_v1';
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

  // ====== 統一檔名產生器：Instagram_作者(+共創)_短碼[_p頁碼].ext ======
  const sanitizeToken = (s) => String(s || '').replace(/[^a-zA-Z0-9._-]/g, '');

  const buildMediaFilename = (authors, codeOrId, suffix = '', ext = 'mp4') => {
    const cleanCode = sanitizeToken(codeOrId) || 'media';
    const cleanSuffix = sanitizeToken(suffix);
    const cleanExt = sanitizeToken(ext) || 'mp4';
    const tail = `_${cleanCode}${cleanSuffix}.${cleanExt}`;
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
  const isShortcode = (s) => typeof s === 'string' && /^[A-Za-z0-9_-]{8,64}$/.test(s) && /[A-Za-z]/.test(s);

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

  let uiUpdateTimer = null;
  const scheduleUiUpdate = () => {
    if (uiUpdateTimer) return;
    uiUpdateTimer = setTimeout(() => {
      uiUpdateTimer = null;
      updateUi();
    }, 200);
  };

  const getPostMeta = (code) => {
    if (!code) return null;
    if (!cache.postMetaByCode.has(code)) {
      cache.postMetaByCode.set(code, {
        authors: [],
        isPrivate: code.length > 28 ? true : null,
        isCarousel: false,
        photos: [],
      });
    }
    return cache.postMetaByCode.get(code);
  };

  const RESERVED_ROUTES = new Set([
    'p', 'reel', 'reels', 'tv', 'stories', 'explore', 'direct', 'accounts', 'api', 'graphql',
  ]);

  const pushAuthor = (arr, rawName) => {
    const u = normalizeUser(rawName);
    if (u && !RESERVED_ROUTES.has(u) && !arr.includes(u)) arr.push(u);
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
        for (const [k, v] of cache.buckets) {
          if (v.code !== pageCode) {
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
        isPrivate: code && code.length > 28 ? true : null,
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

  const walk = (node, source, ctxCode = '', ctxId = '', ctxSlide = 0) => {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) {
      for (const item of node) walk(item, source, ctxCode, ctxId, ctxSlide);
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

    const isMediaNode = Boolean(
      ownCode ||
        node.video_versions ||
        node.video_dash_manifest ||
        node.dash_info ||
        node.carousel_media ||
        node.edge_sidecar_to_children ||
        node.coauthor_producers
    );

    if (isMediaNode) {
      const meta = curCode ? getPostMeta(curCode) : null;
      const key = curId || (curCode ? `code_${curCode}` : '');
      const targetBucket =
        key && !node.carousel_media && !node.edge_sidecar_to_children
          ? getBucket(key, curCode, ctxSlide)
          : null;

      const primaryCandidates = [node.user, node.owner].filter((o) => o && typeof o === 'object');
      for (const obj of primaryCandidates) {
        if (typeof obj.username === 'string') {
          if (meta) pushAuthor(meta.authors, obj.username);
          if (targetBucket) pushAuthor(targetBucket.authors, obj.username);
        }
        if (typeof obj.is_private === 'boolean') {
          if (meta) {
            if (obj.is_private === true) meta.isPrivate = true;
            else if (meta.isPrivate === null) meta.isPrivate = false;
          }
          if (targetBucket) {
            if (obj.is_private === true) targetBucket.isPrivate = true;
            else if (targetBucket.isPrivate === null) targetBucket.isPrivate = false;
          }
        }
      }

      for (const co of extractCoauthors(node)) {
        if (meta) pushAuthor(meta.authors, co.username);
        if (targetBucket) pushAuthor(targetBucket.authors, co.username);
      }

      const capUser = node.caption?.user?.username;
      if (typeof capUser === 'string') {
        if (meta && !meta.authors.length) pushAuthor(meta.authors, capUser);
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
        if (isItemVideo(slide)) {
          walk(slide, source, curCode, slideNumId || `slide_${curCode}_${slideIndex}`, slideIndex);
        } else {
          const img = extractBestImage(slide);
          if (img) addPhotoToMeta(meta, { ...img, slideIndex });
        }
      });
    } else if (
      ownCode &&
      !ctxSlide &&
      !isItemVideo(node) &&
      (node.media_type === 1 ||
        node.is_video === false ||
        node.__typename === 'GraphImage' ||
        node.__typename === 'XDTGraphImage')
    ) {
      const meta = getPostMeta(ownCode);
      const img = extractBestImage(node);
      if (img) addPhotoToMeta(meta, { ...img, slideIndex: 1 });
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
      if (k === 'carousel_media' || k === 'edge_sidecar_to_children') continue;
      if (val && typeof val === 'object') walk(val, source, curCode, curId, ctxSlide);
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
          txt.includes('display_resources'))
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

  // ====== 純被動旁聽 IG 自身的 fetch / XHR 回應 ======
  const hookNetworkPassive = () => {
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
  };
  hookNetworkPassive();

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

  const resolveCurrentMediaId = () => {
    const pageCode = getPageCode();
    if (!pageCode) return { pageCode: '', mediaId: '' };
    scanScriptTags();
    const cachedId = cache.codeToId.get(pageCode);
    if (cachedId && /^\d{6,}$/.test(cachedId)) return { pageCode, mediaId: cachedId };
    return { pageCode, mediaId: shortcodeToPk(pageCode) };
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

    const { pageCode, mediaId } = resolveCurrentMediaId();
    if (!pageCode || !mediaId) {
      showToast('請先打開單篇貼文或 Reel 頁面（/p/ 或 /reel/）再點「⚠️ 查API」', true);
      return;
    }
    if (apiState.queriedIds.has(mediaId)) {
      showToast(`本片 [${pageCode}] 已查過 API，直接點下載按鈕即可`);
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

    const isLoggedIn = /^\d+$/.test(getCookie('ds_user_id'));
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
      cache.idToCode.set(mediaId, pageCode);
      cache.codeToId.set(pageCode, mediaId);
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

  // ====== 彙整、共創備援、輪播分桶與照片提取 ======
  const getPageCode = () =>
    (location.pathname.match(/\/(?:p|reel|reels|tv)\/([A-Za-z0-9_-]{6,})/) || [])[1] || '';

  const getUrlUsername = () => {
    const m = location.pathname.match(/^\/([A-Za-z0-9._]{1,30})\/(?:p|reel|reels|tv)\//);
    if (m && !RESERVED_ROUTES.has(m[1].toLowerCase())) return m[1].toLowerCase();
    const s = location.pathname.match(/^\/stories\/([A-Za-z0-9._]{1,30})\//);
    if (s && s[1].toLowerCase() !== 'highlights') return s[1].toLowerCase();
    return '';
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

  const getCleanUrl = (pageCode) => {
    if (pageCode) {
      const kind = location.pathname.includes('/reel')
        ? 'reel'
        : location.pathname.includes('/tv/')
        ? 'tv'
        : 'p';
      return `https://www.instagram.com/${kind}/${pageCode}/`;
    }
    return `${location.origin}${location.pathname}`;
  };

  const getMergedBuckets = () => {
    scanScriptTags();
    const grouped = new Map();
    const standalone = [];

    const mergeInto = (target, src) => {
      if (src.isPrivate === true) target.isPrivate = true;
      else if (target.isPrivate === null && src.isPrivate === false) target.isPrivate = false;
      (src.authors || []).forEach((u) => pushAuthor(target.authors, u));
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
            isPrivate: code.length > 28 ? true : null,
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
          isPrivate: raw.isPrivate ?? null,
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
      const meta = b.code ? cache.postMetaByCode.get(b.code) : null;
      if (meta) {
        meta.authors.forEach((u) => pushAuthor(b.authors, u));
        if (meta.isPrivate === true) b.isPrivate = true;
        else if (b.isPrivate === null && meta.isPrivate === false) b.isPrivate = false;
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
    const all = getMergedBuckets();
    const postMeta = pageCode ? cache.postMetaByCode.get(pageCode) || null : null;
    const matched = pageCode ? all.filter((b) => b.code === pageCode) : all;
    const candidates = pageCode ? matched : all;
    const pagePhotos =
      postMeta?.photos?.length && (postMeta.isCarousel || candidates.length === 0)
        ? postMeta.photos
        : [];
    return { pageCode, candidates, all, postMeta, pagePhotos };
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

  const getRecommendation = (candidates, pageCode, pagePhotos) => {
    const b = candidates[0];
    const isStory = location.pathname.startsWith('/stories/');
    const comp = getCompositionText(candidates, pagePhotos);
    const authors = b.authors || [];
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

  const buildFfmpegCommand = (b, { preferXheAac = false, idxSuffix = '' } = {}) => {
    const authors = b.authors?.length ? b.authors : getFallbackAuthors(b.code);
    const outFile = buildMediaFilename(authors, b.code || b.id, idxSuffix, 'mp4');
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

  // ====== 照片批次開啟背景分頁 & 批次瀏覽器另存 ======
  const handleOpenAllPhotos = async () => {
    const { pagePhotos } = getCurrentCandidates();
    if (!pagePhotos.length) {
      showToast('本頁未偵測到照片原圖（若是剛滑進來的貼文，可按 F5 重整）', true);
      return;
    }
    const hasGmTab = typeof GM_openInTab === 'function';
    showToast(`🖼️ 正在於背景依序開啟 ${pagePhotos.length} 張原圖分頁...`);

    for (let i = pagePhotos.length - 1; i >= 0; i--) {
      const ph = pagePhotos[i];
      if (hasGmTab) {
        GM_openInTab(ph.url, { active: false, insert: true, setParent: true });
      } else {
        window.open(ph.url, '_blank', 'noopener');
      }
      if (i > 0) await sleep(60);
    }
    showToast(`✓ 已於背景開啟 ${pagePhotos.length} 張照片原圖分頁`);
  };

  const downloadOnePhoto = (url, filename) =>
    new Promise((resolve, reject) => {
      if (typeof GM_download !== 'function') {
        reject(new Error('目前的腳本管理器不支援 GM_download'));
        return;
      }
      let settled = false;
      const done = (fn, arg) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        fn(arg);
      };
      const timer = setTimeout(() => done(reject, new Error('逾時')), 20000);
      try {
        GM_download({
          url,
          name: filename,
          saveAs: PHOTO_SAVE_AS_DIALOG,
          headers: { Referer: 'https://www.instagram.com/' },
          onload: () => done(resolve),
          onerror: (err) => done(reject, new Error(err?.error || err?.details || '下載失敗')),
          ontimeout: () => done(reject, new Error('連線逾時')),
        });
      } catch (e) {
        done(reject, e);
      }
    });

  const handleDownloadAllPhotos = async () => {
    if (photoDlBusy) {
      showToast('照片批次另存進行中，請稍候...', true);
      return;
    }
    const { pageCode, candidates, postMeta, pagePhotos } = getCurrentCandidates();
    if (!pagePhotos.length) {
      showToast('本頁未偵測到照片原圖', true);
      return;
    }
    if (typeof GM_download !== 'function') {
      showToast('目前腳本管理器未啟用 GM_download，請改點「🖼️ 背景開原圖」', true);
      return;
    }

    const authors = candidates[0]?.authors?.length
      ? candidates[0].authors
      : postMeta?.authors?.length
      ? postMeta.authors
      : getFallbackAuthors(pageCode);

    photoDlBusy = true;
    updateUi();
    let ok = 0;
    let failed = 0;
    let lastSavedName = '';

    try {
      for (let i = 0; i < pagePhotos.length; i++) {
        const ph = pagePhotos[i];
        const ext = guessImageExt(ph.url);
        const needIndex = pagePhotos.length > 1 || Boolean(postMeta?.isCarousel) || (ph.slideIndex || 0) > 1;
        const suffix = needIndex ? `_p${ph.slideIndex || i + 1}` : '';
        const filename = buildMediaFilename(authors, pageCode || 'photo', suffix, ext);
        showToast(`⏳ 正在另存照片 (${i + 1}/${pagePhotos.length})：${filename}`, false, 15000);
        try {
          await downloadOnePhoto(ph.url, filename);
          ok++;
          lastSavedName = filename;
        } catch {
          failed++;
        }
        if (i < pagePhotos.length - 1) await sleep(180);
      }
      if (failed === 0) {
        showToast(`✓ 已完成另存全部 ${ok} 張原圖！（末檔：${lastSavedName}）`, false, 6000);
      } else {
        showToast(`⚠️ 照片另存完成：成功 ${ok} 張、失敗 ${failed} 張（可改點「🖼️ 背景開原圖」補存）`, true, 7000);
      }
    } finally {
      photoDlBusy = false;
      updateUi();
    }
  };

  // ====== 影片與帳號記憶操作 ======
  const handleUrlCopy = () => {
    const { pageCode, candidates, postMeta } = getCurrentCandidates();
    const url = getCleanUrl(pageCode);
    copyText(url);

    const b = candidates[0];
    const isPrivatePost = b?.isPrivate === true || postMeta?.isPrivate === true || (pageCode && pageCode.length > 28);
    if (pageCode && !isPrivatePost && !location.pathname.startsWith('/stories/')) {
      const authors = b?.authors?.length
        ? [...b.authors]
        : postMeta?.authors?.length
        ? [...postMeta.authors]
        : getFallbackAuthors(pageCode);
      lastUrlCopy.code = pageCode;
      lastUrlCopy.authors = authors;
      lastUrlCopy.at = Date.now();
      updateUi();
    }

    showToast(`✓ 已複製乾淨網址（給未登入 yt-dlp）：${url}`);
  };

  const handleMarkYtdlpSuccess = () => {
    const { pageCode, candidates, postMeta } = getCurrentCandidates();
    const b = candidates[0];
    if (
      b?.isPrivate === true ||
      postMeta?.isPrivate === true ||
      location.pathname.startsWith('/stories/') ||
      (pageCode && pageCode.length > 28)
    ) {
      showToast('此頁為私密帳號或限動，不需記錄未登入 yt-dlp 成功', true);
      return;
    }
    const authors = b?.authors?.length
      ? b.authors
      : postMeta?.authors?.length
      ? postMeta.authors
      : lastUrlCopy.authors?.length
      ? lastUrlCopy.authors
      : getFallbackAuthors(pageCode);

    if (!authors.length) {
      showToast('本頁未偵測到作者帳號名稱，無法記錄', true);
      return;
    }
    const logged = [];
    let ts = 0;
    for (const u of authors.slice(0, 5)) {
      const rec = markYtdlpOkAccount(u, pageCode);
      if (rec) {
        logged.push(`@${u}`);
        ts = rec.lastOkAt;
      }
    }
    if (lastUrlCopy.code === pageCode) lastUrlCopy.code = '';
    updateUi();
    showToast(`✅ 已記錄 ${logged.join(', ')} yt-dlp 成功（${fmtTime(ts)}）`);
  };

  const handleFfmpegCopy = (preferXheAac) => {
    const { pageCode, candidates, postMeta } = getCurrentCandidates();
    if (!candidates.length) {
      showToast('本頁沒有影片軌道（若為純照片貼文請用下方照片按鈕）', true);
      return;
    }
    const picked = chooseBucket(candidates, pageCode);
    if (!picked) return;

    const chosen = picked.chosen;
    const { cmd, summary, outFile } = buildFfmpegCommand(chosen, {
      preferXheAac,
      idxSuffix: picked.suffix,
    });
    copyText(cmd);

    let learnedNote = '';
    const isFallbackAfterUrl =
      Boolean(pageCode) &&
      lastUrlCopy.code === pageCode &&
      Date.now() - lastUrlCopy.at <= FALLBACK_WINDOW_MS &&
      chosen.isPrivate !== true &&
      pageCode.length <= 28;

    if (isFallbackAfterUrl) {
      const authors = chosen.authors?.length
        ? chosen.authors
        : postMeta?.authors?.length
        ? postMeta.authors
        : lastUrlCopy.authors?.length
        ? lastUrlCopy.authors
        : getFallbackAuthors(pageCode);

      if (authors.length) {
        const recorded = [];
        let ts = 0;
        for (const u of authors.slice(0, 5)) {
          const rec = markWallAccount(u, pageCode);
          if (rec) {
            recorded.push(`@${u}`);
            ts = rec.lastWallAt;
          }
        }
        if (recorded.length) {
          learnedNote = `｜📝 已記錄 ${recorded.join(', ')} 疑似遇登入牆 (${fmtShortTime(ts)})`;
          lastUrlCopy.code = '';
          updateUi();
        }
      } else {
        learnedNote = '｜⚠️ 未偵測到作者帳號，未能自動記錄登入牆';
      }
    }

    showToast(
      `✓ 已複製 FFmpeg (Downloads\\${outFile})：${summary}${learnedNote}`,
      false,
      learnedNote ? 6500 : 4500
    );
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
    const { pageCode, candidates, all, postMeta, pagePhotos } = getCurrentCandidates();
    if (!all.length && !pagePhotos.length) {
      showToast('本頁尚未偵測到任何影片或圖片格式（可按 F5 重整或播放後再試）', true);
      return;
    }

    const lines = [];
    lines.push(`=== IG 格式偵測報告 ===`);
    lines.push(`頁面網址: ${location.href}`);
    lines.push(`乾淨網址: ${getCleanUrl(pageCode)}`);
    lines.push(`目前短碼: ${pageCode || '(非單篇貼文/Reel頁)'}`);
    const comp = getCompositionText(candidates, pagePhotos);
    if (comp.text) lines.push(`貼文組成: ${comp.text}`);
    lines.push(`偵測桶數: 本頁匹配影片 ${candidates.length} / 圖片 ${pagePhotos.length} / 快取總計 ${all.length}`);
    lines.push('');

    const map = loadAccountMap();
    const targetList = pageCode && candidates.length ? candidates : all;
    const allAuthors = targetList[0]?.authors?.length
      ? targetList[0].authors
      : postMeta?.authors?.length
      ? postMeta.authors
      : getFallbackAuthors(pageCode);

    lines.push(
      `作者帳號: ${allAuthors.length ? allAuthors.map((u) => '@' + u).join(', ') + (allAuthors.length > 1 ? `（共 ${allAuthors.length} 人共創）` : '') : '(未知)'}`
    );
    for (const u of allAuthors) {
      const r = map[u];
      if (!r) continue;
      lines.push(
        `  紀錄 @${u}: 狀態=${r.status} | 登入牆=${r.wallCount || 0}次(${fmtTime(r.lastWallAt)}) | yt-dlpOK=${r.okCount || 0}次(${fmtTime(r.lastOkAt)})`
      );
    }
    if (targetList.length) {
      const rec = getRecommendation(targetList, pageCode, pagePhotos);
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
        const fname = buildMediaFilename(allAuthors, pageCode || 'photo', needIdx ? `_p${ph.slideIndex || i + 1}` : '', ext);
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

  // ====== 頁面懸浮下載列（可拖放＋記憶位置＋照片專屬列＋100% Trusted Types 安全）======
  const ui = {
    root: null,
    panel: null,
    miniBtn: null,
    privBadge: null,
    badge: null,
    info: null,
    hint: null,
    hintText: null,
    unflagBtn: null,
    currentRecordUsers: [],
    ffBtn: null,
    urlBtn: null,
    okBtn: null,
    xheBtn: null,
    apiBtn: null,
    photoRow: null,
    openPhotosBtn: null,
    savePhotosBtn: null,
    toast: null,
    toastTimer: null,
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

  const showToast = (msg, isWarn = false, duration = 4500) => {
    if (!ui.toast) {
      console.log('[IG FFmpeg]', msg);
      return;
    }
    if (ui.panel && ui.panel.style.display === 'none') {
      ui.panel.style.display = 'flex';
      ui.miniBtn.style.display = 'none';
      applySavedPos();
    }
    ui.toast.textContent = msg;
    ui.toast.style.color = isWarn ? '#ffd166' : '#7ef29d';
    ui.toast.style.display = 'block';
    clearTimeout(ui.toastTimer);
    ui.toastTimer = setTimeout(() => {
      if (ui.toast) ui.toast.style.display = 'none';
    }, duration);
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
      maxWidth: '445px',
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
    titleWrap.append(dragGrip, title, privBadge, badge);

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
    const okBtn = makeBtn('✓ yt-dlpOK', '#264032', handleMarkYtdlpSuccess);
    okBtn.title = '可選：未登入 yt-dlp 下載成功後點一下，記錄此帳號（含共創）成功時間戳';
    const xheBtn = makeBtn('🎧 xHE-AAC', '#3a3a46', () => handleFfmpegCopy(true));
    const dumpBtn = makeBtn('📋 格式', '#3a3a46', handleDumpToClipboard);
    const apiBtn = makeBtn('⚠️ 查API', '#8a4b08', handleManualApiLookup);
    apiBtn.title = '手動單次查詢 Web Media API（非純被動，僅偶爾需要時點擊；內建冷卻與自動熔斷）';
    btnRow.append(ffBtn, urlBtn, okBtn, xheBtn, dumpBtn, apiBtn);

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
    savePhotosBtn.title = '透過瀏覽器直接批次下載本篇所有原圖（5張以上自動亮燈推薦）';
    photoRow.append(openPhotosBtn, savePhotosBtn);

    const toast = makeEl('div', {
      display: 'none',
      fontSize: '11px',
      lineHeight: '1.35',
      paddingTop: '4px',
      borderTop: '1px solid rgba(255,255,255,0.12)',
      wordBreak: 'break-all',
    });

    panel.append(header, info, hint, btnRow, photoRow, toast);
    root.append(miniBtn, panel);
    document.body.appendChild(root);

    ui.root = root;
    ui.panel = panel;
    ui.miniBtn = miniBtn;
    ui.privBadge = privBadge;
    ui.badge = badge;
    ui.info = info;
    ui.hint = hint;
    ui.hintText = hintText;
    ui.unflagBtn = unflagBtn;
    ui.ffBtn = ffBtn;
    ui.urlBtn = urlBtn;
    ui.okBtn = okBtn;
    ui.xheBtn = xheBtn;
    ui.apiBtn = apiBtn;
    ui.photoRow = photoRow;
    ui.openPhotosBtn = openPhotosBtn;
    ui.savePhotosBtn = savePhotosBtn;
    ui.toast = toast;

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

  const updateUi = () => {
    if (!ui.root || !document.body?.contains(ui.root)) {
      mountUi();
      if (!ui.root) return;
    }

    const pageCode = getPageCode();
    const isStory = location.pathname.startsWith('/stories/');
    const isMediaPage = Boolean(pageCode) || isStory;
    if (!ui.userCollapsed) {
      setCollapsed(!isMediaPage, false);
    }

    const { mediaId } = resolveCurrentMediaId();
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
      ui.apiBtn.style.opacity = pageCode ? '1' : '0.5';
      ui.apiBtn.style.cursor = 'pointer';
    }

    const { candidates, postMeta, pagePhotos } = getCurrentCandidates();
    updatePhotoRow(pagePhotos);

    // ====== 純圖片貼文（無影片） ======
    if (!candidates.length) {
      const pCount = pagePhotos.length;
      const authors = postMeta?.authors?.length ? postMeta.authors : getFallbackAuthors(pageCode);
      const authorTag = formatAuthorsBadge(authors);
      const isLocked = isStory || postMeta?.isPrivate === true || (pageCode && pageCode.length > 28);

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
      ui.urlBtn.style.background = '#3a3a46';
      ui.okBtn.style.opacity = '0.4';
      ui.xheBtn.style.opacity = '0.4';
      ui.unflagBtn.style.display = 'none';
      ui.currentRecordUsers = [];

      if (pCount > 0) {
        const topPh = pagePhotos[0];
        ui.badge.textContent = `🖼️ 純圖片 (${pCount}張)`;
        ui.badge.style.background = 'rgba(22, 163, 74, 0.22)';
        ui.badge.style.color = '#86efac';
        ui.info.textContent = `[${pageCode || 'photo'}] 偵測到 ${pCount} 張原圖（首張 ${topPh.width || '?'}x${topPh.height || '?'}）`;
        ui.hint.style.display = 'flex';
        if (pCount >= PHOTO_RECOMMEND_THRESHOLD) {
          ui.hintText.textContent = `💡 共 ${pCount} 張照片（達 ${PHOTO_RECOMMEND_THRESHOLD}+ 張）→ 推薦直接點「⭐ 另存全部照片」一次存檔`;
          ui.hintText.style.color = '#86efac';
          ui.hint.style.background = 'rgba(22, 163, 74, 0.18)';
        } else {
          ui.hintText.textContent = `💡 共 ${pCount} 張照片 → 可點「🖼️ 背景開原圖」或「💾 另存全部照片」`;
          ui.hintText.style.color = '#8cd0ff';
          ui.hint.style.background = 'rgba(0, 149, 246, 0.12)';
        }
      } else {
        ui.badge.textContent = '無媒體';
        ui.badge.style.background = 'rgba(255,255,255,0.12)';
        ui.badge.style.color = '#aaa';
        ui.info.textContent = pageCode
          ? `[${pageCode}] 未抓到資料（點播放或按 F5 重整）`
          : '請打開單篇貼文或 Reel 頁面';
        ui.hint.style.display = 'none';
      }
      return;
    }

    // ====== 含影片貼文（單影片 / 多影片 / 影音混合） ======
    ui.ffBtn.style.opacity = '1';
    const b = candidates[0];
    const v = b.videos[0];
    const { track: a } = pickAudio(b.audios, false);
    const authors = b.authors || [];
    const authorTag = formatAuthorsBadge(authors);
    const isLocked = isStory || b.isPrivate === true || (pageCode && pageCode.length > 28);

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

    const rec = getRecommendation(candidates, pageCode, pagePhotos);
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

    const justCopiedUrl = Boolean(pageCode && lastUrlCopy.code === pageCode);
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
      ui.info.textContent = `[${b.code || b.id}${slideTag}] ${v.width}x${v.height} ${Math.round(v.bandwidth / 1000)}k ${codecShort}${audioShort}${compInfo}`;
    } else {
      const p = b.progressive[0];
      const compInfo = rec.comp?.text ? ` ｜ ${rec.comp.text}` : '';
      ui.info.textContent = `[${b.code || b.id}] 單檔 MP4 ${p.width || '?'}x${p.height || '?'}${compInfo}`;
    }

    ui.xheBtn.style.opacity = b.hasXheAac ? '1' : '0.55';
    ui.xheBtn.style.background = b.hasXheAac ? '#6c47ff' : '#3a3a46';
    ui.xheBtn.title = b.hasXheAac ? '本片含 xHE-AAC 音訊' : '本片未偵測到 xHE-AAC（點擊會退回相容 AAC）';
  };

  // ====== 啟動、視窗縮放防出界、SPA 與跨分頁同步 ======
  let lastHref = location.href;
  const startWatch = () => {
    mountUi();
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) updateUi();
    });
    window.addEventListener('resize', () => {
      const saved = loadSavedPos();
      if (saved) clampAndApplyPos(saved.left, saved.top);
    });
    setInterval(() => {
      if (!ui.root || !document.body?.contains(ui.root)) mountUi();
      if (location.href !== lastHref) {
        lastHref = location.href;
        updateUi();
      } else {
        scanScriptTags();
      }
    }, 900);
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', startWatch, { once: true });
  } else {
    startWatch();
  }

  GM_registerMenuCommand('⬇ 複製 FFmpeg 指令 (HDR優先 / 無HDR自動SDR)', () => handleFfmpegCopy(false));
  GM_registerMenuCommand('🔗 複製乾淨網址 (給未登入 yt-dlp 用)', handleUrlCopy);
  GM_registerMenuCommand('✅ 標記本帳號(含共創)未登入 yt-dlp 成功', handleMarkYtdlpSuccess);
  GM_registerMenuCommand('🖼️ 背景分頁開啟本頁所有照片原圖', handleOpenAllPhotos);
  GM_registerMenuCommand('💾 瀏覽器批次另存本頁所有照片原圖', handleDownloadAllPhotos);
  GM_registerMenuCommand('🎧 複製 FFmpeg 指令 (優先 xHE-AAC)', () => handleFfmpegCopy(true));
  GM_registerMenuCommand('📋 複製本頁所有格式報告 (含原圖直連)', handleDumpToClipboard);
  GM_registerMenuCommand('⚠️ 手動查一次高畫質 API（單篇・低頻使用）', handleManualApiLookup);
  GM_registerMenuCommand('📤 匯出帳號紀錄 JSON (備份/分享)', handleExportRecords);
  GM_registerMenuCommand('📥 匯入並合併帳號紀錄 JSON', handleImportRecords);
  GM_registerMenuCommand('🧹 檢視/清空本機帳號紀錄名單', handleManageRecords);
  GM_registerMenuCommand('📐 重置懸浮列位置 (回右上角)', resetPanelPos);
})();