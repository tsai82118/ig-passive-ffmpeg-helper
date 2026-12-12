# Contributors / 貢獻者名單

本專案由人類作者與 AI 協作工具共同完成，以下依實際分工如實記錄貢獻內容：
This project was built through human-AI collaboration. Actual roles and contributions are transparently recorded below:

## Core Contributors / 核心貢獻者

### [@tsai82118](https://github.com/tsai82118) — Project Author & Maintainer
- **中文**：專案發起人與維護者；提出以「純被動防封號」為核心的工具設計理念、雙按鈕分流工作流、透過點擊順序自動記憶疑似登入牆帳號之機制、照片原圖批次處理需求、統一檔名規則與文案規範，並完成跨瀏覽器（Firefox / Edge）實測、共創貼文與多媒體輪播等真實邊界情境驗證與回饋。
- **English**: Project initiator and maintainer. Designed the passive-first anti-ban workflow, dual-button routing (`yt-dlp` vs. `ffmpeg`), click-sequence login-wall learning mechanism, batch photo saving UX, naming convention, and copy polish; conducted cross-browser (Firefox / Edge) real-world testing and edge-case verification (co-authored posts, mixed carousels, login-walled accounts).

### Google Gemini — Architecture & Code Co-Author (AI)
- **中文**：負責 Instagram 網頁 SSR HTML / GraphQL / DASH MPD 與 Trusted Types CSP 技術分析、UserScript v1.0 至 v3.9 核心程式碼實作與迭代（含 MPD 容錯解析、10-bit HDR / xHE-AAC 偵測、共創者與輪播分桶修復、拖放介面、時間戳紀錄與本機 JSON 匯出匯入、手動 API 熔斷機制），以及中英文文件與發佈計畫撰寫。
- **English**: Conducted technical analysis of Instagram SSR HTML, GraphQL, DASH MPD, and Trusted Types CSP; implemented and iterated the core UserScript from v1.0 through v3.9 (fault-tolerant MPD parsing, 10-bit HDR / xHE-AAC detection, co-author & per-slide carousel fixes, draggable UI, timestamped local memory & JSON import/export, manual API circuit breaker); authored bilingual documentation and release plan.

### OpenCode / Meta Muse Ember 1.1 — Release & Scaffolding Assistant (AI)
- **中文**：透過 OpenCode 執行本機 Git 倉庫初始化、補完 `.user.js` 頂部發佈 Metadata、落地建立專案文件（`README.md`、`README.en.md`、`LICENSE`、`CHANGELOG.md`、`CONTRIBUTORS.md`、`.gitignore`）、執行發佈前安全與完整性自檢及 Git 推送作業。
- **English**: Executed local Git repository initialization via OpenCode, updated `.user.js` release metadata headers, assembled project documentation files (`README.md`, `README.en.md`, `LICENSE`, `CHANGELOG.md`, `CONTRIBUTORS.md`, `.gitignore`), and ran pre-release integrity/privacy checks and Git push workflows.

---

## Upstream Inspirations & Acknowledgements / 上游啟發與致謝

- **[yt-dlp](https://github.com/yt-dlp/yt-dlp)** — 公開端點格式參考與未登入下載搭配生態。
- **[yt-dlp-instagram-hdr](https://github.com/viniciusron7/yt-dlp-instagram-hdr)**（MIT License, © 2026 Vinicius Roncetti）— 啟發本專案於 10-bit VP9/AV1 CICP HDR 判斷、MPD XML 防呆解析、xHE-AAC 預設分流與 API 異常熔斷保護等設計。
