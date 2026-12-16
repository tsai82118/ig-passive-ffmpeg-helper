# Security Policy

# 安全性政策

## 1. Scope of This Repository / 本專案的安全維護範圍

本專案僅維護 **`ig-passive-ffmpeg-helper.user.js` 瀏覽器腳本本體與相關文件**。本專案不負責修復 Instagram 平台、瀏覽器、腳本管理器（Violentmonkey / Tampermonkey）、FFmpeg 或 yt-dlp 本身的安全漏洞。

This repository maintains **the `ig-passive-ffmpeg-helper.user.js` userscript and its documentation only**. It is not responsible for fixing security vulnerabilities in Instagram, web browsers, userscript managers (Violentmonkey / Tampermonkey), FFmpeg, or yt-dlp.

### 1.1 請回報給本專案的安全性問題 / Report to This Repository

以下類型的安全問題屬於本專案的維護範圍：

The following security issues fall within the scope of this repository:

- **PowerShell 命令注入與跳脫漏洞：** 惡意或異常的 URL、短碼、作者名稱或 XML 屬性未能正確清理／引號包覆，導致使用者貼入 PowerShell 執行時產生非預期指令執行的風險。
  - **PowerShell command injection and quoting flaws:** Malformed or adversarial URLs, shortcodes, usernames, or XML attributes bypassing sanitization/quoting and causing unintended command execution when pasted into PowerShell.
- **DOM / XSS 與 Trusted Types 風險：** 網頁內容（例如帳號名、貼文標題或 XML 欄位）未以純文字處理而可能引發指令碼注入或 CSP 違規。
  - **DOM / XSS and Trusted Types risks:** Untrusted page data (such as usernames, metadata, or XML fields) handled unsafely in the DOM.
- **權限越界與資料外洩：** 非預期的外部網路連線、`@connect` 白名單繞過、非預期攜帶認證 Cookie 至非同網域目標，或本機敏感資料外洩。
  - **Privilege or data leakage:** Unexpected outbound requests, `@connect` scope violations, unintended credential/cookie transmission, or exposure of local stored data.
- **手動 API 熔斷失效：** `⚠️ 查API` 按鈕在未經使用者主動點擊下自動觸發，或遇 HTTP 401/403/404/429、登入／驗證重導向與限流訊號時未能正確熔斷。
  - **Manual API guardrail bypasses:** `⚠️ 查API` firing without explicit user action, or failing to trip the circuit breaker on HTTP 401/403/404/429, login/challenge redirects, or restriction responses.

### 1.2 請直接回報上游的安全性問題 / Report Upstream Vulnerabilities

若漏洞源自上游工具或平台本身，請優先通報對應上游安全團隊：

Security vulnerabilities originating in upstream tools or platforms should be reported to their respective security teams:

- **Meta / Instagram Security:** https://www.facebook.com/whitehat
- **FFmpeg Security:** https://ffmpeg.org/security.html
- **yt-dlp Security:** https://github.com/yt-dlp/yt-dlp/security
- **Violentmonkey Security:** https://github.com/violentmonkey/violentmonkey/security

## 2. Reporting a Vulnerability / 漏洞回報方式

**請勿在公開 Issues、Discussions 或 Pull Requests 揭露尚未修復的安全漏洞細節、概念驗證程式碼或可直接利用的攻擊方式。**

**Please do not disclose details of unpatched security vulnerabilities, proof-of-concept exploits, or directly exploitable payloads in public Issues, Discussions, or Pull Requests.**

本專案使用 GitHub Private Vulnerability Reporting 接收私下漏洞回報：

This project uses GitHub Private Vulnerability Reporting for confidential disclosures:

1. 前往本倉庫的 **Security → Advisories**。
2. 選擇 **Report a vulnerability**。
3. 提供漏洞影響範圍、受影響版本、重現步驟與建議修補方向。

1. Navigate to this repository's **Security → Advisories** page.
2. Select **Report a vulnerability**.
3. Include the vulnerability's impact, affected versions, reproduction steps, and suggested remediation if available.

**請務必從回報內容與日誌中移除所有 Instagram Cookie、`sessionid`、私人貼文 URL 及個人敏感資訊。**

**Always redact all Instagram cookies, `sessionid` values, private post URLs, and personal data from reports and logs.**

所有回報均會由維護者盡力審查與調查，但本專案不保證特定的回應或修復時限。

All reports will be reviewed and investigated by the maintainer on a best-effort basis. No specific response or remediation timeframe is guaranteed.

## 3. Supported Versions / 支援版本

本專案僅以 `main` 分支最新發佈版本作為安全修復支援目標：

Security fixes are provided on a best-effort basis for the latest released version on `main` only:

| Version | Support status |
| --- | --- |
| Latest (`4.0.1` / `main`) | Supported on a best-effort basis |
| Older versions | Not supported |

建議使用者始終透過最新版本的 `ig-passive-ffmpeg-helper.user.js` 保持更新。

Users are encouraged to stay updated with the latest release of `ig-passive-ffmpeg-helper.user.js`.

---

Thank you for helping keep this project and its users safe.

感謝你協助維護本專案及使用者的安全。
