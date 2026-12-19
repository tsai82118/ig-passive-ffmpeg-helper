# Changelog

## [4.1.0] - 2026-12-19

### Added
- 純被動偵測貼文／輪播（逐頁記錄頁碼）／影片／Reel 正式人物標籤（`usertags`、`edge_media_to_tagged_user`、`fb_user_tags`）及限時動態 `@提及貼紙`（`story_bloks_stickers`、`reel_mentions`、`story_mentions`、`tappable_elements`），並提供系統 `accessibility_caption` 與限定範圍之 DOM 備援。
- 在懸浮列「👤 作者主頁」按鈕右側新增「🏷️ 被標記者」按鈕：自動排除作者／共創者、無被標記者時自動隱藏、單人點擊直接複製乾淨主頁網址、多人時顯示人數並彈出編號選單（輪播附頁碼）。
- 新增油猴選單指令「🏷️ 複製被標記者乾淨主頁網址」，並於「📋 格式」偵測報告補上 `被標記者` 與 `被標記者主頁` 欄位。

### Fixed
- 修正燈箱彈窗（`[role="dialog"]`）內 `extractFeedArticleMeta` 可能誤將照片標籤連結（`a._aa1q` / `._aa1z`）視為貼文作者的問題。
- 強化 `walk()` 遞迴隔離，跳過 `usertags`、限動提及與 `facepile_top_likers` 等子樹，並確保不混入貼文 `caption`、留言區或下方「更多貼文」網格。
- 修正解析系統 `alt` 文字（`tagging @...`）時可能誤含尾端句點或漏抓牛津逗號（`, and`）多人的邊界情況。

## [4.0.1] - 2026-12-16
### Fixed
- **限時動態（Stories）乾淨網址與數字 ID 解析**：新增 `parseIgStoryUrl` 與 `extractMediaPkFromCacheKey`（由 Meta CDN 圖片 `ig_cache_key` 的 Base64 編碼反解純數字 `pk`），支援 `/stories/<user>/<storyId>/` 與 `/stories/highlights/<id>/` 網址解析（自動去除 `?reel_id=` 等追蹤參數），並使單篇「`✓ 已下載`」標記、限動日期檔名、格式報告與登入狀態下的手動 `⚠️ 查API` 完整支援限時動態。
- **純圖片限時動態偵測與被動 JSON 索引**：擴充 `cache.postMetaById` 與 `walk()` 對無短碼但具純數字 `pk` 之限動項目的被動索引（含自父層 `reels_media[].user` 繼承作者與私密狀態），並新增限動專屬可見 DOM 備援 `detectActiveStoryDom`——精準鎖定中央可視限動卡片的圖片與 `<time datetime>`，安全排除背景隱藏的個人主頁貼文縮圖、32×32 空 `alt` 頭像與兩側預覽圖。
- **修正限時動態影片軌混入／誤判**：修復過去在 `/stories/` 頁面會將快取中所有影片桶倒出導致純圖片限動或不同限動片段被誤判的問題；現已改為依 `storyId` 精準配對（未取得 `storyId` 時依限動卡片是否有 `<video>` 與作者過濾），並在影片限動同時存在 `<video>` 與封面 `<img>` 時正確判定為影片而非純圖片。
### Changed
- **限動輪詢即時同步與按鈕狀態細化**：於背景 800ms 監聽加入限動 DOM／圖片切換比對，點擊 `🔗 複製網址` 時區分限動乾淨網址提示（不誤導流向未登入 `yt-dlp`），未登入瀏覽限動時點擊 `⚠️ 查API` 將提前提示而不發出請求。

## [4.0.0] - 2026-12-15
### Added
- **首頁瀑布流／燈箱彈窗自動彈出**：瀏覽 `https://www.instagram.com/` 首頁瀑布流或開啟 `[role="dialog"]` 貼文燈箱時自動彈出下載面板（顯示 `🌊 動態` / `📌 彈窗` 徽章），採混合聚焦模式（捲動鎖定視野焦點卡片、滑鼠懸停切換目標、移入面板暫鎖目標不亂跳），並自動過濾贊助廣告、正確區分 `/reels/audio/` 音訊連結與 `<time>` 前的共創作者邊界。
- **單篇「✓ 已下載」貼文記憶（上限 3000 筆）**：批次存圖自動記錄、影片支援手動 `✓ 標記已下載` 或於選單開啟複製後自動標記，提供點擊徽章清除與獨立 JSON 匯出／合併匯入。
- **作者主頁乾淨網址按鈕（`👤 作者主頁`）**：一鍵複製 `https://www.instagram.com/<username>/`（支援多人共創選擇與個人主頁）。
- **升級版照片批次另存引擎**：整合 `GM_xmlhttpRequest` 常駐進度條（`%`、自適應容量、滑動視窗網速、CDN 等待計時與完成摘要）、魔術位元組圖片檔頭驗證、嚴格簽名 URL 防破快取保護，以及部分失敗時的 `🔄 僅重試失敗項目` 與 `🖼️ 僅在背景開啟失敗項目` 恢復按鈕。
- **SPA 路由掛鉤與面板防誤觸隔離**：攔截 `history.pushState`／`replaceState`／`popstate`，加上 `@noframes` 與面板 `click`／`mousedown` 事件隔離。
### Changed
- 統一檔名規則改為含發文日期：`Instagram_作者(+共創)_YYYYMMDD_短碼[_p頁碼].ext`（支援被動 JSON `taken_at` 與 DOM `<time datetime>`；無日期時自動略過日期段）。
- 放寬被動單圖 `XDTMediaDict` 解析條件並讓手動 `⚠️ 查API`、乾淨網址與格式報告完整支援首頁瀑布流鎖定貼文。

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
