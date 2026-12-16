# Contributors / 貢獻者名單

## Project Maintainer / 專案作者與維護者

- **Peter Tsai ([`@tsai82118`](https://github.com/tsai82118))**
  - 專案發起人與維護者；定義純被動防封號架構理念、雙按鈕分流（未登入 `yt-dlp` vs. 本機 `ffmpeg`）、透過點擊順序自動記憶疑似登入牆帳號、照片原圖批次處理、統一檔名規則與文案規範，並完成跨瀏覽器（Firefox / Edge）實測、共創貼文與輪播邊界情境驗證與 GitHub 倉庫維運。
  - Project originator and maintainer; defined the passive-first anti-ban workflow, dual-button routing (unauthenticated `yt-dlp` vs. local `ffmpeg`), click-sequence login-wall learning, batch photo saving UX, naming convention, and copy polish; conducted cross-browser (Firefox / Edge) testing, co-author & carousel edge-case verification, and GitHub repository operations.

## AI Co-Author & Engineering Assistant / AI 共同開發者

- **Gemini (Google)**
  - 負責 Instagram 網頁 SSR HTML / GraphQL / DASH MPD 與 Trusted Types CSP 技術分析、UserScript v1.0 至 v4.0+ 核心程式碼實作與迭代（含 MPD 容錯解析、10-bit VP9/AV1 HDR 與 xHE-AAC 偵測、共創者與輪播分桶修復、首頁瀑布流／限時動態影音圖支援、可拖放介面、雙時間戳／單篇已下載記憶與 JSON 匯出匯入、進度條照片批次處理與失敗重試、手動 API 熔斷機制），以及雙語文件、治理規範與發佈計畫撰寫。
  - Technical analysis of Instagram SSR HTML, GraphQL, DASH MPD, and Trusted Types CSP; core UserScript design and implementation from v1.0 through v4.0+ (fault-tolerant MPD parsing, 10-bit VP9/AV1 HDR & xHE-AAC detection, co-author and per-slide carousel bucketing, feed waterfall & Story photo/video support, draggable UI, timestamped local history & downloaded memory with JSON export/import, progress/retry batch photo saving, manual API circuit breaker); bilingual documentation, governance docs, and release planning.

- **OpenCode / Meta Muse Ember 1.1**
  - 透過 OpenCode 執行本機 Git 倉庫初始化、補完 `.user.js` 頂部發佈 Metadata、落地建置專案說明與治理文件（`README.md`、`README.en.md`、`LICENSE`、`CHANGELOG.md`、`CONTRIBUTORS.md`、`CODE_OF_CONDUCT.md`、`CONTRIBUTING.md`、`SECURITY.md`、`AGENTS.md`、`.github/pull_request_template.md`、`.gitignore`）、執行編碼與隱私安全自檢及 Git 推送作業。
  - Executed local Git repository initialization via OpenCode, updated `.user.js` release metadata headers, assembled documentation and governance files (`README.md`, `README.en.md`, `LICENSE`, `CHANGELOG.md`, `CONTRIBUTORS.md`, `CODE_OF_CONDUCT.md`, `CONTRIBUTING.md`, `SECURITY.md`, `AGENTS.md`, `.github/pull_request_template.md`, `.gitignore`), and ran encoding/privacy pre-commit verification and Git push workflows.

> **Attribution Note:** AI-assisted commits in this repository may include the following trailers for transparent attribution and GitHub UI recognition (only trailers matching the tools that actually contributed to a given commit are used):
> - `Co-authored-by: gemini-code-assist[bot] <176961590+gemini-code-assist[bot]@users.noreply.github.com>`
> - `Co-authored-by: gemini-cli[bot] <218312386+gemini-cli[bot]@users.noreply.github.com>`
> - `Co-authored-by: opencode-agent[bot] <219766164+opencode-agent[bot]@users.noreply.github.com>`
> - `Co-authored-by: Meta Muse Ember 1.1 <noreply@meta.ai>`
> - `Co-authored-by: Antigravity (Google DeepMind) <noreply@google.com>`

## Upstream Foundations & Acknowledgements / 上游專案致謝

- **[`yt-dlp/yt-dlp`](https://github.com/yt-dlp/yt-dlp)** — 公開端點格式分析參考與未登入高畫質下載搭配生態。
- **[`viniciusron7/yt-dlp-instagram-hdr`](https://github.com/viniciusron7/yt-dlp-instagram-hdr)**（MIT License, © 2026 Vinicius Roncetti）— 啟發本專案於 10-bit VP9/AV1 CICP HDR 判斷、MPD XML 註解與自閉合標籤防護、xHE-AAC 預設分流與 API 異常熔斷保護等設計。
