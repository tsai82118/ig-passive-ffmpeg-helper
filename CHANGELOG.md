# Changelog

## [3.9.1] - 2026-12-12
### Changed
- 新增 Greasy Fork 多語系 Metadata（`@name:zh-CN`、`@name:en`、`@description:zh-CN`、`@description:en`）與瀏覽器相容宣告（`@compatible`）。
- 將 `README.md` 與 `README.en.md` 內的相對連結全面改為完整 GitHub 網址，並調整一鍵安裝文字為最新版本，確保於 Greasy Fork 同步頁面正常跳轉。
### Fixed
- 將 `parseMpd` 的 XML 註解清除改為固定點迴圈，消除 CodeQL `js/incomplete-multi-character-sanitization` 警告。

## [3.9] - 2026-12-12
### Added
- 初始公開發佈版本（純被動讀取 HTML JSON 與瀏覽器自身 GraphQL 回應，零第三方後端外連）。
- 支援 10-bit VP9 Profile 2 / AV1 HDR（HLG / HDR10）與 xHE-AAC (`mp4a.40.42`) 偵測與獨立選軌。
- 雙按鈕分流與智慧高亮提示（未登入 `yt-dlp` 乾淨網址 vs. 本機 PowerShell `ffmpeg` 無損混流）。
- 支援 2+ 人共創（`coauthor_producers`）、多影片輪播與影音混合貼文頁碼獨立分桶。
- 本機時間戳記憶：透過「先複製網址 → 回點 FFmpeg」自動記憶疑似登入牆帳號，並支援可選 `✓ yt-dlpOK` 手動記錄、跨分頁即時同步與本機 JSON 匯出／合併匯入。
- 照片原圖支援：背景分頁依序開啟（`1 → N`）與瀏覽器批次另存（5+ 張亮燈推薦）。
- 可拖放並記憶位置的懸浮面板（100% 相容 IG Trusted Types CSP，視窗縮放防出界、雙擊重置）。
- 統一檔名規則 `Instagram_作者(+共創)_短碼[_p頁碼].ext`（超過 160 字元自動縮為前 2 位共創者）。
- 可選純手動 `⚠️ 查API` 按鈕（含 5 秒冷卻、單片去重與 HTTP 401/403/404/429 自動熔斷保護）。
- 提供完整中英文文件（`README.md`、`README.en.md`）與貢獻者說明（`CONTRIBUTORS.md`）。
