[繁體中文](https://github.com/tsai82118/ig-passive-ffmpeg-helper/blob/main/README.md) | [English](https://github.com/tsai82118/ig-passive-ffmpeg-helper/blob/main/README.en.md)

# IG Passive FFmpeg Helper

A **100% local, passive-by-default, zero-telemetry** Instagram video & original photo helper UserScript.

Built to avoid the account-flagging and suspension risks of handing your main Instagram session cookies to external CLI scrapers. By default, it sends **zero extra API requests**—it passively reads metadata already loaded by your browser and generates lossless `ffmpeg` commands ready to paste into Windows PowerShell, or copies clean URLs for unauthenticated `yt-dlp`.

---

## One-Click Install

Recommended with the open-source MIT userscript manager **[Violentmonkey](https://github.com/violentmonkey/violentmonkey)** (also compatible with Tampermonkey):

👉 **[Install Latest (`ig-passive-ffmpeg-helper.user.js`)](https://raw.githubusercontent.com/tsai82118/ig-passive-ffmpeg-helper/main/ig-passive-ffmpeg-helper.user.js)**

> Single plain-text `.user.js` file with zero compiled binaries or external dependencies—easy to audit line by line before installing.

---

## Requirements

- **Browser**: Firefox / Chrome / Edge with Violentmonkey or Tampermonkey installed.
- **FFmpeg** (required for lossless video+audio muxing): `ffmpeg` must be available on your system `PATH`. On Windows via WinGet:
  ```powershell
  winget install yt-dlp.FFmpeg
  ```
- **yt-dlp** (optional, for higher-resolution public posts): run **without login / without cookies** to keep your account completely isolated.
- **Shell Compatibility**: Generated FFmpeg commands output to `"$env:USERPROFILE\Downloads"` by default and work identically in both **Windows PowerShell 5.1** and **PowerShell 7**.

---

## Features

- **Zero Extra API Requests by Default (Passive)**: Passively reads already-loaded `<script type="application/json">` blobs and listens to Instagram's own `/api/graphql` (including Relay NDJSON) responses, paired with `history` SPA route hooks. Never spoofs mobile/iOS endpoints and never exports your cookies.
- **Home Feed Waterfall, Modal Auto-Popup & Story Support**: Automatically opens when browsing the `https://www.instagram.com/` feed waterfall (`🌊 Feed`), opening post modals (`📌 Modal`), or viewing **photo/video Stories and Highlights**—parses clean `/stories/<user>/<storyId>/` URLs (including `ig_cache_key` numeric `pk` fallback), indexes passive `reels_media` 1440p original photos, uses a visible-only Story DOM fallback (skipping hidden background profile pages, avatars, and side previews), and prevents stale cached videos from polluting photo Stories.
- **Smart HDR / SDR Selection & Audio Splitting**: Detects 10-bit VP9 Profile 2 and AV1 10-bit HDR (HLG / HDR10 via codec strings and CICP properties), falling back automatically to the highest-resolution and highest-bitrate SDR track. Selects compatible AAC by default and lights up a dedicated button when `xHE-AAC (mp4a.40.42)` is present.
- **Unauthenticated `yt-dlp`, `ffmpeg` & Clean Author URL Routing**:
  - Public accounts where the web page only delivers 720p SDR (including multi-video and mixed video+photo carousels) → highlights **`🔗 Copy URL`** in green for unauthenticated `yt-dlp`.
  - Private accounts, Stories (photo Stories can be opened/saved directly; video Stories use logged-in browser streams), pages where the browser already received 1080p / HDR, or accounts remembered as suspected login-walled → highlights **`⬇ Copy FFmpeg`** in blue.
  - Added **`👤 作者主頁` (Author Profile)** button: one-click copy of the clean creator profile URL (`https://www.instagram.com/<username>/`), with a picker prompt for co-authored posts.
- **Account Status Memory + Per-Post "✓ Downloaded" Memory**:
  - Parses primary authors and `coauthor_producers` for collaborative posts; clicking **`🔗 Copy URL`** then **`⬇ Copy FFmpeg`** on the same public post within 15 minutes logs suspected login-wall status locally with timestamps.
  - Added per-post local **`✓ Downloaded`** memory (capped at `3000` posts with oldest eviction, plus JSON export/merge-import): automatically marks posts on successful batch photo saving, supports manual **`✓ 標記已下載`** or opt-in auto-mark on video copy, and shows a green `✓ 已下載` badge whenever you scroll past or revisit a saved post (click badge to clear).
- **Per-Slide Carousel Bucketing & Upgraded Original Photo Engine**:
  - Separates multi-video carousel slides by index so audio and video tracks never mix, and parses post publish dates (`taken_at` / `<time datetime>`).
  - Extracts highest-resolution original photos with **`🖼️ 背景開原圖`** (ordered `1 → N` background tabs) and an upgraded **`💾 另存全部照片`** engine featuring a sticky progress bar, adaptive byte/speed readout, magic-byte header validation, strict signed-URL protection (never appends cache-busting query params to Meta CDN tokens), and selective **`🔄 Retry Failed`** / **`🖼️ Open Failed in BG`** recovery buttons (automatically highlighted at 5+ photos).
- **Draggable Floating UI & CSP-Safe Implementation**:
  - Built purely with `document.createElement` and a custom regex MPD XML parser (no `innerHTML` or `DOMParser`) for full compatibility with Instagram's Trusted Types CSP, with click/mousedown event isolation so clicking buttons never dismisses IG modals.
  - Draggable via header or minimized pill with persisted position, viewport-resize clamping, and double-click reset.
- **Optional Manual Button (`⚠️ 查API`)**: 100% opt-in manual trigger supporting both standalone post pages and focused feed posts via same-origin native `fetch`—protected by per-media deduplication, a 5-second cooldown, and an automatic session circuit breaker on HTTP 401/403/404/429, login/challenge redirects, or restriction JSON signals.

---

## Button Reference

| Button | Description |
| :--- | :--- |
| **`⬇ 複製 FFmpeg`** | Copies a PowerShell lossless FFmpeg mux command (Video: HDR first → highest SDR; Audio: compatible AAC first). |
| **`🔗 複製網址`** | Copies a clean tracking-free Instagram post, Reel, or Story URL (post & Reel links can be passed to unauthenticated `yt-dlp`). |
| **`👤 作者主頁`** | Copies a clean creator profile URL (`https://www.instagram.com/<username>/`; prompts to choose when co-authored). |
| **`✓ yt-dlpOK`** | *Optional*: Marks the current creator(s) with a timestamp after unauthenticated `yt-dlp` succeeds. |
| **`✓ 標記已下載`** / **`✓ 已標記`** | Marks the current post, Reel, or Story as downloaded locally (with optional auto-mark on video copy via menu command). |
| **`🎧 xHE-AAC`** | Same video priority (HDR → highest SDR), but prefers `xHE-AAC (mp4a.40.42)` audio (lights up purple when available). |
| **`📋 格式`** | Copies a full diagnostic report of detected streams, original photo URLs, publish date, and local records to clipboard. |
| **`⚠️ 查API`** | *Advanced / Manual*: Single same-origin Web Media API lookup (supports detail pages, focused feed posts, and logged-in Stories) with cooldown and automatic circuit breaker. |
| **`🖼️ 背景開原圖`** | Shown when photos exist; opens all full-resolution photo URLs in ordered background tabs (`1 → N`). |
| **`💾 另存全部照片`** | Shown when photos exist; batch-downloads original photos with sticky progress bar, magic-byte validation, and failed-item retry (`⭐` highlighted at 5+ photos). |

---

## Filename Convention & Configuration

Both videos and photos share a unified date-stamped filename format for easy archiving by creator and publish date (date segment is omitted gracefully when unavailable):

```text
Single creator : Instagram_example_user_20261215_SHORTCODE123.mp4
Co-authored    : Instagram_coauthor_a+coauthor_b_20261215_SHORTCODE123.mp4
Carousel slide : Instagram_example_user_20261215_SHORTCODE123_p1.jpg / _p2.mp4
Story media    : Instagram_example_user_20261215_9001234567890123456.webp / .mp4
```

- Multiple co-authors are joined with `+` (Windows-safe and visually distinct from `_` inside Instagram handles).
- If a full filename exceeds `160` characters with more than 2 co-authors, it automatically trims to the first 2 co-authors.

Editable constants at the top of the script:

```javascript
const OUT_DIR = '$env:USERPROFILE\\Downloads'; // FFmpeg output folder (PowerShell syntax)
const PHOTO_SAVE_AS_DIALOG = false;            // false = save to default Downloads; true = prompt per photo
const PHOTO_RECOMMEND_THRESHOLD = 5;           // Photo count threshold to highlight batch save
const MAX_FILENAME_LEN = 160;                  // Max filename length before trimming co-authors
const MAX_DOWNLOADED_RECORDS = 3000;           // Max remembered downloaded posts (oldest evicted)
```

---

## Permissions & Privacy Transparency

This script has **no developer backend, no analytics, and no telemetry**. All saved account history, downloaded post records, and UI coordinates remain strictly in your local userscript manager storage:

- `GM_getValue` / `GM_setValue`: Stores local account status timestamps, downloaded post memory (`ig_downloaded_posts_v1`), auto-mark preference, and floating panel coordinates.
- `GM_setClipboard`: Copies FFmpeg commands, clean post/author URLs, format reports, and JSON backups.
- `GM_registerMenuCommand`: Adds actions and record-management tools to the userscript manager menu.
- `GM_openInTab`: Opens original photo URLs in background tabs.
- `GM_download` / `GM_xmlhttpRequest` + `@connect cdninstagram.com` / `fbcdn.net`: Strictly whitelisted to Meta's official media CDNs for batch photo saving with progress reporting and magic-byte image validation—no third-party domains.
- `unsafeWindow`: Passively listens to Instagram's own GraphQL / API responses and SPA route changes.

---

## Risk Notice & Disclaimer

- This is an independent third-party open-source project unaffiliated with Meta Platforms, Inc. or Instagram; passive extraction does not constitute platform authorization or guarantee compliance with all platform terms.
- This tool grants no copyright or license in third-party media. Users are solely responsible for ensuring lawful rights and compliance (personal backup or research purposes do not automatically make every use lawful).
- No guarantee is made against account challenges, restrictions, or suspension—especially when manually triggering **`⚠️ 查API`**, which issues an additional same-origin API request. Always redact sensitive details before sharing `📋 格式` reports or exported JSON files.
- Please read the complete legal notice, user responsibilities, and limitation of liability in **[LEGAL_NOTICE.md](https://github.com/tsai82118/ig-passive-ffmpeg-helper/blob/main/LEGAL_NOTICE.md)**.

---

## Contributors & Acknowledgements

See [CONTRIBUTORS.md](https://github.com/tsai82118/ig-passive-ffmpeg-helper/blob/main/CONTRIBUTORS.md) for detailed roles:

- **[@tsai82118](https://github.com/tsai82118)** — Project author, product design, real-world testing, bug reporting, and maintenance.
- **Google Gemini** — Technical architecture analysis, core UserScript implementation, documentation, and release planning.
- **OpenCode / Meta Muse Ember 1.1** — Repository scaffolding, metadata updates, documentation file assembly, and release pre-flight verification.

### Acknowledgements
- [yt-dlp](https://github.com/yt-dlp/yt-dlp) — Media extraction reference and companion tool for unauthenticated public downloads.
- [yt-dlp-instagram-hdr](https://github.com/viniciusron7/yt-dlp-instagram-hdr) (MIT License, © 2026 Vinicius Roncetti) — Inspired the 10-bit VP9/AV1 CICP HDR detection, MPD comment/self-closing element safeguards, xHE-AAC handling, and session circuit-breaker design.

---

## License

Licensed under the [MIT License](https://github.com/tsai82118/ig-passive-ffmpeg-helper/blob/main/LICENSE).
