# Project Agent Guidelines

## Mandatory Pre-Commit Audit (Anti-Drift Gate)
Before reporting a task as complete or creating a commit, you MUST perform all checks below:
1. Re-read every numbered requirement in the user's prompt one by one.
2. Run `git diff` (and `git status`) and map each requirement to the exact file and line range changed. If any requirement was skipped or only partially edited, fix it before proceeding.
3. Never weaken or bypass the core security & safety guardrails listed below.
4. Run syntax, encoding, and privacy checks before committing (e.g., `node --check .\ig-passive-ffmpeg-helper.user.js` when Node.js is available, UTF-8 without BOM + LF verification, and sensitive-string scan) and report exact pass/fail output.

## Repository-Specific Guardrails
- **Encoding & Line Endings:**
  - All text files (`.user.js`, `.md`, `.json`, `.gitignore`, `LICENSE`): **UTF-8 without BOM + LF**.
- **Passive-First & Account Safety:**
  - NEVER add automatic or background Instagram API requests on page load, scroll, or SPA navigation.
  - NEVER spoof mobile/iOS endpoints (`i.instagram.com`) or export/transmit user cookies.
  - Keep `⚠️ 查API` strictly manual-only with per-media deduplication, cooldown, and circuit-breaker protection on HTTP `401`/`403`/`404`/`429`, restricted redirects, and JSON challenge/rate-limit signals.
- **Zero Telemetry & Minimal `@connect`:**
  - NEVER add developer backends, analytics, or wildcard `@connect *`. Keep `@connect` strictly limited to `cdninstagram.com` and `fbcdn.net`.
- **Trusted Types CSP Compliance:**
  - NEVER introduce `DOMParser`, `innerHTML`, or `insertAdjacentHTML` in `ig-passive-ffmpeg-helper.user.js`.
- **PowerShell Safety & Privacy Hygiene:**
  - Keep URLs single-quoted (`psQuote`) and `$env:` output paths double-quoted (`psPathQuote`) for both Windows PowerShell 5.1 and PowerShell 7 compatibility.
  - Keep filenames sanitized and capped at `MAX_FILENAME_LEN` (160 chars, trimming co-authors to the first 2 when exceeded).
  - Keep Traditional Chinese wording consistent (`未登入`, not `免登入`).
  - NEVER commit personal Instagram handles, private shortcodes, exported record JSONs, cookies, or hardcoded local paths (`C:\Users\...`).

## Git Commit & Attribution Rules
- NEVER modify `git config user.name` or `git config user.email`.
- NEVER invent unverified `@users.noreply.github.com` addresses.
- Append ONLY the git trailer(s) matching the tool/harness actually contributing to that commit (separated by a blank line at the end of the commit message).
- NEVER copy unrelated tools' trailers from the reference table into a commit unless they actually contributed or the user explicitly specifies them.

### Approved Trailer Reference (Use ONLY Applicable Identities)
- **Gemini Code Assist / Web Architecture & Code Collaboration**:
  Co-authored-by: gemini-code-assist[bot] <176961590+gemini-code-assist[bot]@users.noreply.github.com>
- **Gemini CLI**:
  Co-authored-by: gemini-cli[bot] <218312386+gemini-cli[bot]@users.noreply.github.com>
- **OpenCode (Meta Muse Ember 1.1)**:
  Co-authored-by: opencode-agent[bot] <219766164+opencode-agent[bot]@users.noreply.github.com>
  Co-authored-by: Meta Muse Ember 1.1 <noreply@meta.ai>
- **Google Antigravity**:
  Co-authored-by: Antigravity (Google DeepMind) <noreply@google.com>
- **OpenAI Codex (Local CLI / Connector)**:
  Co-authored-by: chatgpt-codex-connector[bot] <199175422+chatgpt-codex-connector[bot]@users.noreply.github.com>
