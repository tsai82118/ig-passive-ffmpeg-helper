# 法律聲明、使用責任與免責條款 / Legal Notice, User Responsibilities and Disclaimer

## 1. 獨立開源專案 / Independent Open-Source Project

本專案為獨立開發及維護的第三方開源工具，與 Meta Platforms, Inc.、Instagram 或其任何關係企業、子公司及授權合作夥伴均無任何隸屬、贊助、認可或官方合作關係。

Instagram、Meta 及其相關商標與服務名稱均屬其各自權利人所有。

This is an independently developed and maintained third-party open-source project. It is not affiliated with, sponsored, endorsed by, or officially associated with Meta Platforms, Inc., Instagram, or any of their affiliates, subsidiaries, or authorized partners.

Instagram, Meta, and related trademarks and service names remain the property of their respective owners.

## 2. 平台規範與存取限制 / Platform Terms and Access Restrictions

本工具採用預設被動讀取架構，主要解析 Instagram 頁面已載入的資料及瀏覽器自身發出的網路回應，目的在於減少不必要的額外網路請求。

但被動讀取、瀏覽器原生請求或使用者手動觸發的操作，均不代表已取得 Meta 或 Instagram 的明示授權，亦不保證符合其所有服務條款、技術限制或其他適用政策。

使用者應自行確認並遵守當地法律、Instagram Terms of Use、Meta 相關政策及其他適用規範。

The tool follows a passive-first architecture, primarily parsing data already loaded by Instagram and responses to requests initiated by the browser, with the intention of minimizing unnecessary additional network requests.

However, passive extraction, browser-native requests, and user-initiated operations do not constitute authorization from Meta or Instagram, nor do they guarantee compliance with all applicable platform terms, technical restrictions, or policies.

Users are solely responsible for ensuring that their use complies with applicable laws, Instagram's Terms of Use, Meta policies, and other relevant requirements.

## 3. 著作權與內容使用責任 / Copyright and Content Usage

本工具僅提供媒體資料提取及本機下載輔助功能，不授予使用者任何第三方圖片、影片、音訊或其他媒體內容的著作權、授權或其他智慧財產權。

使用者必須自行確認其下載、複製、保存、修改、公開展示、散布或其他利用行為具有適當的權利依據或法律授權。

未經著作權人或其他相關權利人授權，不得將下載內容用於侵權散布、未經許可的商業利用或其他違法用途。

個人備份、研究或教育用途本身，不當然代表所有複製及使用行為均符合適用法律。

This tool provides media extraction and local downloading assistance only. It does not grant users any copyright, license, or other intellectual property rights in third-party images, videos, audio, or other media.

Users are solely responsible for ensuring that their downloading, copying, storage, modification, public display, distribution, or other use of media is supported by appropriate rights, permissions, or applicable legal exceptions.

Unauthorized redistribution, commercial exploitation, or other infringing uses are not permitted.

Personal backup, research, or educational purposes do not automatically make every act of reproduction or use lawful.

## 4. 帳號安全與使用風險 / Account Security and Usage Risks

本專案不保證 Instagram 帳號不會因使用本工具而受到風控、功能限制、驗證要求、暫時或永久停權或其他平台執行措施。

預設被動模式旨在減少額外的主動 API 請求，但無法控制 Instagram 平台本身的風控系統、瀏覽器行為或平台政策變更。

特別是使用者手動觸發 `⚠️ 查API` 功能時，腳本會發出額外的同網域 API 請求，該操作可能受到平台監控或限制。

使用者應自行評估相關風險，並對其帳號及操作行為負責。

This project does not guarantee that an Instagram account will remain free from automated security checks, feature restrictions, verification challenges, temporary or permanent suspension, or other platform enforcement actions.

The passive-first design aims to minimize additional active API requests, but cannot control Instagram's enforcement systems, browser behavior, or future platform policy changes.

In particular, manually activating the `⚠️ 查API` feature generates additional same-origin API requests that may be subject to platform monitoring or restrictions.

Users are responsible for evaluating these risks and for their own account activity.

## 5. 隱私與資料處理 / Privacy and Data Handling

本工具不使用開發者自有伺服器進行遙測、分析統計或雲端資料收集。

本機帳號歷史紀錄、時間戳記、視窗位置等資料儲存在使用者的瀏覽器腳本管理器空間。

但使用者應注意：

- 媒體資料及下載網址可能包含私人或敏感資訊。
- `📋 格式` 報告可能包含帳號名稱、貼文識別碼及媒體直連網址。
- JSON 備份檔案可能包含本機保存的帳號歷史紀錄。
- 使用者自行複製、匯出、上傳或分享上述資料時，應先移除敏感資訊。

本工具不保證使用者的瀏覽器、腳本管理器、作業系統或其他第三方軟體不會存取相關資料。

The tool does not use developer-operated servers for telemetry, analytics, or cloud-based data collection.

Local account history, timestamps, and interface positions are stored within the user's browser userscript manager.

However, users should be aware that:

- Media information and download URLs may contain private or sensitive information.
- `📋 格式` reports may contain usernames, post identifiers, and direct media URLs.
- JSON backups may contain locally stored account history.
- Users should remove sensitive information before copying, exporting, uploading, or sharing these materials.

This project does not guarantee the security of the user's browser, userscript manager, operating system, or other third-party software.

## 6. 免責與責任限制 / Disclaimer and Limitation of Liability

本軟體依 MIT License 以「現狀」（AS IS）提供，不提供任何明示或默示的保證，包括但不限於適售性、特定用途適用性、正確性、持續可用性及不侵權保證。

開發者不保證本工具能持續相容於 Instagram 未來的網頁結構、API、媒體格式、瀏覽器或第三方軟體版本。

在適用法律允許的最大範圍內，開發者不對因使用、無法使用或不當使用本工具所產生的直接、間接、附帶、特殊或衍生性損害承擔責任。

本條款不排除或限制適用法律明確規定不得排除或限制的責任。

The software is provided under the MIT License on an "AS IS" basis, without warranties of any kind, express or implied, including but not limited to merchantability, fitness for a particular purpose, accuracy, continuous availability, and non-infringement.

The developer does not guarantee continued compatibility with future changes to Instagram's website structure, APIs, media formats, browsers, or third-party software.

To the maximum extent permitted by applicable law, the developer shall not be liable for direct, indirect, incidental, special, or consequential damages arising from the use, inability to use, or misuse of this software.

Nothing in this section excludes or limits liability that cannot lawfully be excluded or limited under applicable law.

## 7. 授權範圍 / License Scope

本專案原始碼採用 MIT License。

MIT License 僅適用於本專案依法有權授權的程式碼及文件，不包含 Instagram、Meta 或其他第三方所擁有的商標、圖片、影片、音訊、媒體資料及其他智慧財產權。

The source code of this project is distributed under the MIT License.

The MIT License applies only to the code and documentation that this project is legally entitled to license. It does not cover trademarks, images, videos, audio, media data, or other intellectual property owned by Instagram, Meta, or other third parties.
