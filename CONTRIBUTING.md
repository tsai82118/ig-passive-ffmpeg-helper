# Contributing to `ig-passive-ffmpeg-helper`

感謝你對本專案的興趣！在開立 Issue 或提交 Pull Request 前，請先閱讀本文件，確認問題與變更是否符合本專案的維護範圍與安全原則。

Thank you for your interest in this project! Before opening an issue or submitting a pull request, please read this document to make sure your contribution aligns with the project's scope and safety principles.

## 1. 維護範圍 / Project Scope

本倉庫**僅維護單檔純文字瀏覽器 UserScript (`ig-passive-ffmpeg-helper.user.js`) 與相關文件**，包含：

This repository maintains **the single-file plain-text UserScript (`ig-passive-ffmpeg-helper.user.js`) and its documentation only**, including:

- 純被動讀取頁面 JSON、GraphQL 回應與 DASH MPD XML 解析（含 10-bit HDR / xHE-AAC 偵測）。
  - Passive extraction of page JSON, GraphQL responses, and DASH MPD XML parsing (including 10-bit HDR and xHE-AAC detection).
- 共創者解析、多媒體輪播分桶與圖片原圖提取／批次處理。
  - Co-author parsing, per-slide carousel bucketing, and original photo extraction / batch saving.
- 懸浮操作面板 UI、拖放記憶位置、本機帳號時間戳記憶與 JSON 匯出／匯入合併。
  - Floating panel UI, draggable position persistence, local account timestamp history, and JSON export/import merging.
- Windows PowerShell（5.1 / 7）無損 `ffmpeg` 指令與安全檔名產生邏輯。
  - Windows PowerShell (5.1 / 7) lossless `ffmpeg` command generation and safe filename formatting.

### Upstream software issues / 上游軟體問題

本專案**不負責修復 Instagram 平台端限制、FFmpeg、yt-dlp 或瀏覽器腳本管理器本身的問題**。若問題源於上游工具，請向對應專案回報：

This project does **not** maintain or fix bugs in Instagram's servers, FFmpeg, yt-dlp, or userscript managers themselves. Please report upstream issues directly to the relevant project:

- yt-dlp: https://github.com/yt-dlp/yt-dlp/issues
- FFmpeg: https://code.ffmpeg.org/FFmpeg/FFmpeg/issues
- Violentmonkey: https://github.com/violentmonkey/violentmonkey/issues

## 2. Pull Request 規範 / Pull Request Guidelines

提交 PR 前，請確認符合以下所有核心守則：

Before submitting a pull request, please ensure all core principles below are preserved:

1. **堅守預設純被動與帳號安全原則。**
   不得在頁面載入、捲動或 SPA 切換時新增任何自動主動呼叫 Instagram API 的行為；不得偽裝行動端／iOS API（`i.instagram.com`），亦不得匯出或外傳使用者 Cookie。可選的 `⚠️ 查API` 功能必須維持 100% 手動觸發、單片去重、冷卻間隔與異常自動熔斷保護。

   **Preserve passive-first defaults and account safety.**
   Do not introduce automatic or background Instagram API calls on page load, scrolling, or SPA navigation. Never spoof mobile/iOS endpoints (`i.instagram.com`) and never export or transmit user cookies. The optional `⚠️ 查API` button must remain strictly manual, with per-media deduplication, cooldown pacing, and automatic circuit-breaker protection.

2. **維持零遙測與最小 `@connect` 權限。**
   本腳本不得引入任何開發者後端、分析統計或雲端上傳功能，亦不得宣告萬用字元 `@connect *`。`@connect` 必須嚴格限制於 Meta 官方媒體 CDN（`cdninstagram.com`、`fbcdn.net`）。

   **Maintain zero telemetry and minimal `@connect` permissions.**
   Do not add developer backends, analytics, cloud uploaders, or wildcard `@connect *`. Keep `@connect` strictly restricted to Meta's official media CDNs (`cdninstagram.com`, `fbcdn.net`).

3. **維持 Trusted Types CSP 相容性。**
   Instagram 強制啟用 Trusted Types CSP，請勿使用 `DOMParser`、`innerHTML` 或 `insertAdjacentHTML`。所有 UI 須使用 `document.createElement` 與 `textContent` 建構，MPD XML 須維持純字串／正則解析。

   **Maintain Trusted Types CSP compatibility.**
   Instagram enforces Trusted Types CSP. Do not introduce `DOMParser`, `innerHTML`, or `insertAdjacentHTML`. Build all UI elements using `document.createElement` and `textContent`, and keep MPD XML parsing pure string/regex-based.

4. **確保指令引號與檔名安全，且不外洩個人資料。**
   任何產出的 PowerShell 指令都必須安全轉義網址與輸出路徑（防範命令注入與特殊字元斷裂）；提交前請確認未在程式碼、文件或截圖中混入個人帳號名、私人短碼、Cookie 或硬編碼本機路徑（如 `C:\Users\...`）。

   **Ensure shell quoting safety and no personal data leaks.**
   Generated PowerShell commands must safely quote URLs and output paths against shell injection or metacharacter breakage. Never commit personal handles, private shortcodes, cookies, or hardcoded local paths (`C:\Users\...`).

5. **通過基本語法與編碼檢查。**
   所有文字檔案須為 UTF-8（無 BOM）＋ LF 換行；若本機有安裝 Node.js，提交前請執行：

   **Pass basic syntax and encoding checks.**
   All text files must use UTF-8 (without BOM) and LF line endings. If Node.js is installed, verify syntax before committing:

   ```powershell
   node --check .\ig-passive-ffmpeg-helper.user.js
   ```

## 3. 授權與第三方參考 / Licensing and Third-Party References

本專案採用 MIT License。若 PR 參考或改寫了外部開源程式碼，請確認其授權與 MIT 相容並保留必要的版權與出處聲明。

This project is licensed under the MIT License. If your PR adapts external open-source code, ensure MIT compatibility and preserve required copyright and attribution notices.

---

感謝所有協助改善本專案的貢獻者！

Thank you for helping improve this project!
