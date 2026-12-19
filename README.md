[繁體中文](https://github.com/tsai82118/ig-passive-ffmpeg-helper/blob/main/README.md) | [English](https://github.com/tsai82118/ig-passive-ffmpeg-helper/blob/main/README.en.md)

# IG Passive FFmpeg Helper

一個**純本機、預設純被動讀取、零第三方伺服器外連**的 Instagram 影音／圖片原圖下載輔助 UserScript。

設計初衷是解決直接將 Instagram 主帳號 Cookie 交給外部爬蟲工具時容易觸發風控甚至封號的問題——預設不發送任何額外 API 請求，僅讀取瀏覽器頁面上原本就已載入的資料，並自動產生可直接貼進 Windows PowerShell 執行的無損 `ffmpeg` 混流指令，或提供乾淨網址交給未登入的 `yt-dlp`。

---

## 一鍵安裝

建議搭配 MIT 開源腳本管理器 **[Violentmonkey（暴力猴）](https://github.com/violentmonkey/violentmonkey)** 使用（亦相容 Tampermonkey）：

👉 **[點此一鍵安裝最新版本 (`ig-passive-ffmpeg-helper.user.js`)](https://raw.githubusercontent.com/tsai82118/ig-passive-ffmpeg-helper/main/ig-passive-ffmpeg-helper.user.js)**

> 單一純文字 `.user.js` 檔案、無任何二進位執行檔或外部編譯依賴，安裝前可直接逐行檢視原始碼。

---

## 環境需求

- **瀏覽器**：Firefox / Chrome / Edge（已安裝 Violentmonkey 或 Tampermonkey）。
- **FFmpeg**（影片下載與無損合併必備）：需將 `ffmpeg` 加入系統 `PATH`。Windows 可用 WinGet 安裝：
  ```powershell
  winget install yt-dlp.FFmpeg
  ```
- **yt-dlp**（公開貼文取得更高畫質時可選搭配）：於**未登入狀態**使用，完全不需要提供 Instagram Cookie。
- **Shell 相容性**：產生的 FFmpeg 指令預設輸出至 `"$env:USERPROFILE\Downloads"`，同時相容 **Windows PowerShell 5.1** 與 **PowerShell 7**。

---

## 核心功能

- **預設零額外 API 請求（純被動）**：僅解析頁面已載入的 `<script type="application/json">` 並被動旁聽瀏覽器自身的 `/api/graphql`（含 Relay NDJSON）回應；結合 `history` SPA 路由鉤子即時同步切換，不偽裝行動端點，不將 Cookie 交給外部程式。
- **首頁瀑布流／燈箱自動彈出 ＋ 限時動態（Stories）完整支援**：瀏覽 `https://www.instagram.com/` 首頁瀑布流、開啟貼文燈箱（`🌊 動態` / `📌 彈窗`），或觀看**純圖片／影片限時動態與精選動態**時自動顯示面板；支援解析 `/stories/<user>/<storyId>/` 乾淨網址與 `ig_cache_key` 數字 `pk`、被動 `reels_media` 1440p 原圖、限動中央卡片 DOM 安全備援（自動略過隱藏背景頁、頭像與左右預覽），並避免舊影片快取污染純圖片限動。
- **HDR / SDR 智慧選軌與音訊分流**：支援 10-bit VP9 Profile 2 與 AV1 10-bit HDR（HLG / HDR10，結合編碼字串與 CICP 色彩描述）偵測；無 HDR 時自動依解析度 → 碼率 → FPS 挑選最高畫質 SDR。預設搭配相容 AAC，偵測到 `xHE-AAC (mp4a.40.42)` 時亮燈提供獨立按鈕選取。
- **未登入 `yt-dlp`、`ffmpeg` 與作者主頁分流**：
  - 公開帳號且網頁僅提供 720p SDR（含多影片與影音混合貼文）→ 亮綠燈建議點 **`🔗 複製網址`** 交給未登入 `yt-dlp`。
  - 私密帳號、限時動態（純圖片可直接存圖，影片需於登入瀏覽器擷取軌道）、瀏覽器已取得 1080p / HDR、或曾記錄疑似登入牆 → 亮藍燈建議直接點 **`⬇ 複製 FFmpeg`**。
  - 新增 **`👤 作者主頁`** 按鈕：一鍵複製創作者乾淨主頁網址（`https://www.instagram.com/<username>/`），遇多人共創時可選取指定作者。
- **帳號狀態記憶 + 單篇「✓ 已下載」貼文記憶**：
  - 完整解析主作者與 `coauthor_producers` 共創名單；若在同一篇公開貼文上**先點 `🔗 複製網址`，15 分鐘內又回來點 `⬇ 複製 FFmpeg`**，自動記錄疑似登入牆與時間戳。
  - 新增單篇貼文／短碼「**`✓ 已下載`**」本機記憶（上限 `3000` 筆，自動淘汰最舊；支援 JSON 匯出／合併匯入）：批次存圖成功自動標記，影片亦可手動點 **`✓ 標記已下載`** 或於選單切換複製後自動標記，重複滑到時立即顯示綠色 `✓ 已下載` 徽章（點擊可清除）。
- **輪播獨立分桶與進階批次原圖另存引擎**：
  - 多影片輪播依真實頁碼獨立分桶，不會將不同頁的影音混軌；新增發文日期解析（含 DOM `<time>` 與被動 JSON `taken_at`）。
  - 支援純圖片與影音混合貼文原圖提取，提供 **`🖼️ 背景開原圖`**（依序於背景分頁開啟）與升級版 **`💾 另存全部照片`**（常駐進度條、自適應容量與即時網速顯示、魔術位元組檔頭驗證、嚴格保護 Meta CDN 簽名參數絕不附帶破快取參數，以及部分失敗時提供 **`🔄 僅重試失敗項目`** 與 **`🖼️ 僅在背景開啟失敗項目`** 雙恢復按鈕；達 5 張以上自動亮綠燈推薦）。
- **可拖放懸浮介面與安全實作**：
  - 100% 透過 `document.createElement` 與手寫 XML 解析建構，完全相容 Instagram 的 Trusted Types CSP；面板事件隔離不誤關燈箱彈窗。
  - 標題列與收合按鈕皆可自由拖放並記憶位置（視窗縮放自動防出界，雙擊標題列重置回右上角）。
- **可選進階按鈕（`⚠️ 查API`）**：100% 需手動點擊觸發，支援單篇頁與首頁瀑布流聚焦貼文；使用當前瀏覽器原生 `fetch` 與同網域指紋查詢 Web API，內建單片去重、5 秒冷卻，以及遇到 HTTP 401/403/404/429、登入/驗證重導向或限流 JSON 時立即**自動熔斷停用**。

---

## 按鈕速查表

| 按鈕 | 功能說明 |
| :--- | :--- |
| **`⬇ 複製 FFmpeg`** | 複製 PowerShell 無損混流指令（視訊：HDR 優先 → SDR 最高；音訊：相容 AAC 優先）。 |
| **`🔗 複製網址`** | 複製去除追蹤參數的乾淨 IG 貼文／Reel／限時動態網址（貼文與 Reel 可供未登入 `yt-dlp` 使用）。 |
| **`👤 作者主頁`** | 複製創作者乾淨主頁網址（`https://www.instagram.com/<username>/`；多人共創時提供編號選擇）。 |
| **`🏷️ 被標記者`** | 複製被標記者乾淨主頁網址（自動排除作者／共創者；無被標記者時隱藏、多人時提供編號選擇）。 |
| **`✓ yt-dlpOK`** | *可選*：未登入 `yt-dlp` 成功後點一下，記錄本帳號（含共創）成功時間戳。 |
| **`✓ 標記已下載`** / **`✓ 已標記`** | 手動將目前貼文／Reel／限時動態記錄為「已下載」（供瀑布流與限動防重複辨識；亦可在選單切換複製影片後自動標記）。 |
| **`🎧 xHE-AAC`** | 視訊同上（HDR 優先 → SDR 最高），音訊改為優先選擇 `xHE-AAC (mp4a.40.42)`（偵測到時亮紫燈）。 |
| **`📋 格式`** | 將本篇偵測到的影音串流、原圖直連、發文日期、帳號與已下載紀錄及建議指令整理為報告複製到剪貼簿。 |
| **`⚠️ 查API`** | *進階手動*：單次查詢同域 Web Media API（支援單篇頁、首頁鎖定貼文與已登入限時動態；內建冷卻與自動熔斷，請低頻謹慎使用）。 |
| **`🖼️ 背景開原圖`** | 僅於含照片貼文出現；在背景分頁依 `1 → N` 順序開啟所有最高解析度原圖。 |
| **`💾 另存全部照片`** | 僅於含照片貼文出現；透過瀏覽器批次另存全部原圖（達 5 張以上亮燈變成 `⭐` 推薦；附常駐進度條、檔頭驗證與失敗單項重試）。 |

---

## 檔名規則與頂部設定

影片與照片統一採用含發文日期的歸檔檔名格式，方便按創作者與日期歸檔搜尋（若來源未提供日期則自動略過日期段）：

```text
單一作者：Instagram_example_user_20261215_SHORTCODE123.mp4
多人共創：Instagram_coauthor_a+coauthor_b_20261215_SHORTCODE123.mp4
輪播頁碼：Instagram_example_user_20261215_SHORTCODE123_p1.jpg / _p2.mp4
限時動態：Instagram_example_user_20261215_9001234567890123456.webp / .mp4
```

- 多位共創者以 `+` 分隔（避開 Windows 禁用字元 `/` 並與帳號內的 `_` 區分）。
- 若總檔名超過 `160` 字元且共創人數大於 2 人，自動縮減為僅保留前兩位共創者。

可在腳本頂部直接調整 5 個常數：

```javascript
const OUT_DIR = '$env:USERPROFILE\\Downloads'; // FFmpeg 輸出資料夾（PowerShell 路徑）
const PHOTO_SAVE_AS_DIALOG = false;            // false = 直接存預設下載夾；true = 每張彈出另存新檔視窗
const PHOTO_RECOMMEND_THRESHOLD = 5;           // 照片達幾張以上亮燈推薦批次另存
const MAX_FILENAME_LEN = 160;                  // 檔名長度上限門檻
const MAX_DOWNLOADED_RECORDS = 3000;           // 已下載貼文記憶上限（自動淘汰最舊）
```

---

## 權限與隱私透明說明

本腳本**沒有任何開發者伺服器、遙測統計或雲端上傳行為**，所有記憶名單與視窗位置皆僅儲存在你本機的腳本管理器空間：

- `GM_getValue` / `GM_setValue`：儲存本機帳號狀態時間戳、單篇已下載貼文記憶（`ig_downloaded_posts_v1`）、自動標記偏好與懸浮列座標。
- `GM_setClipboard`：複製 FFmpeg 指令、乾淨網址、作者主頁網址、格式報告與備份 JSON。
- `GM_registerMenuCommand`：註冊擴充圖示右鍵／下拉選單項目。
- `GM_openInTab`：背景分頁開啟原圖／失敗項目補開。
- `GM_download` / `GM_xmlhttpRequest`＋`@connect cdninstagram.com` / `fbcdn.net`：僅用於向 Meta 官方圖床下載照片原圖並即時顯示進度與驗證圖片檔頭，絕不連線至任何第三方網域。
- `unsafeWindow`：純被動旁聽頁面自身的 GraphQL / API 回應及 SPA 路由切換。

---

## 風險提示與免責聲明

- 本專案為獨立第三方開源工具，與 Meta Platforms, Inc. 或 Instagram 無任何隸屬或授權關係；被動讀取架構亦不代表已取得平台授權或必然符合所有服務條款。
- 本工具不授予任何第三方媒體之著作權或利用權限，使用者應自行確認所有下載與利用行為均符合適用法律及平台規範（個人備份或研究用途本身不當然代表所有行為均屬合法）。
- 本專案不保證帳號免於風控、限制或停權（特別是手動點擊 **`⚠️ 查API`** 會發出額外同網域請求）；分享 `📋 格式` 報告或匯出 JSON 前請務必移除敏感資訊。
- 完整法律聲明、使用責任與責任限制條款請詳閱 **[LEGAL_NOTICE.md](https://github.com/tsai82118/ig-passive-ffmpeg-helper/blob/main/LEGAL_NOTICE.md)**。

---

## 貢獻者與致謝

詳細貢獻分工請參閱 [CONTRIBUTORS.md](https://github.com/tsai82118/ig-passive-ffmpeg-helper/blob/main/CONTRIBUTORS.md)：

- **[@tsai82118](https://github.com/tsai82118)** — 專案作者、需求設計、實測除錯與維護。
- **Google Gemini** — 架構剖析、UserScript 核心程式碼實作、文檔與發佈規劃協助。
- **OpenCode / Meta Muse Ember 1.1** — 專案倉庫初始化、Metadata 補完、文件建置與發佈檢核協助。

### 致謝（Acknowledgements）
- [yt-dlp](https://github.com/yt-dlp/yt-dlp) — 公開媒體解析架構參考與未登入高畫質下載搭配工具。
- [yt-dlp-instagram-hdr](https://github.com/viniciusron7/yt-dlp-instagram-hdr)（MIT License, © 2026 Vinicius Roncetti）— 本腳本的 10-bit VP9/AV1 HDR CICP 偵測、MPD 註解／自閉合標籤防護、xHE-AAC 分流與熔斷保護設計深受其啟發。

---

## License

本專案採用 [MIT License](https://github.com/tsai82118/ig-passive-ffmpeg-helper/blob/main/LICENSE) 授權。
