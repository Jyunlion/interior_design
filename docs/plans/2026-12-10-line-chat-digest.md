# LINE 對話匯入與每日 AI 重點整理

- 日期：2026-12-10
- 狀態：完成（PR #8）

## 背景

俊廷希望自動整理 LINE 訊息，每天固定把前一天的重點整理成施工日誌。設計師和業主、每位工班都是 1 對 1 私訊，沒有群組。

## 限制與取捨

- LINE 沒有 API 可以讀取個人帳號的私訊，所以「自動讀取設計師手機上的 LINE」做不到。
- LINE 官方帳號（OA）的 Messaging API 只收得到「對方傳給 OA」的訊息：
  - 業主、工班要先加 OA 好友，之後改傳訊息給 OA，設計師也要改用 OA 回覆（LINE OA Manager App 或本系統）。這等於改變所有人的溝通習慣。
  - 接收 webhook 免費；台灣 OA 免費方案每月有固定的主動推播則數，回覆訊息不計費，單人設計師用量大致在免費範圍內。
  - 結論：OA 是真正全自動的唯一做法，但要所有人改加 OA，列為第二階段。v1 採「匯入 LINE 匯出檔」。
- 選定 v1：設計師在 LINE 聊天室用內建「傳送聊天記錄」匯出 `.txt`（或複製貼上），匯入到案件。重複匯入會自動略過已存在的訊息，所以每次匯出整份也沒關係。

## 流程

1. 案件 →「施工日誌」分頁 →「LINE 對話整理」。
2. 選 `.txt` 檔或貼上文字 → 匯入。系統解析日期、時間、發話者，依日期分組存起來。
3. 每天早上 7:00（台灣時間）Cloud Scheduler 呼叫 `/api/jobs/daily-digest`，替「最近 7 天內有訊息、還沒整理或整理後又有新訊息」的每個案件每一天產生重點草稿。設計師前一晚或當天早上匯入的都會被整理到；當天才匯入的，也可以在畫面上按「整理」立即產生。
4. 草稿內容：進度、問題、決議、待辦、可能的追加減，以及一段日誌草稿文字。
5. 設計師按「存成施工日誌」→ 進入日誌表單（已帶入日期與內容，可再修改、加照片）→ 儲存後草稿標記為已存。
6. 「可能的追加減」每一項可按「轉成變更單草稿」，帶入標題與原因，設計師補上項目與金額。

## AI

- Claude API，因為俊廷要求盡量免費，模型預設 `claude-haiku-5-5`（US$0.10 / US$0.50 每百萬 token），可用 `DIGEST_MODEL` 改成 `claude-opus-5-5`（US$4 / US$20）。
- 粗估一個案件一天約 4 千 token 輸入、2 千 token 輸出（含思考）：Haiku 5.5 每案每天約 US$0.0015，5 個案件每月約 US$0.2 至 0.3；Opus 5.5 每案每天約 US$0.056，每月約 US$8。
- Claude 訂閱額度不涵蓋 API。俊廷選擇加上 Gemini API 免費層：設了 `GEMINI_API_KEY` 就優先用 Gemini（預設 `gemini-3.5-flash-lite`），完全免費，但條款允許 Google 用免費層內容改進產品，業主與工班對話隱私較差，說明見 [deploy.md](../deploy.md)。
- Gemini 用 REST 呼叫（官方 Go SDK `google.golang.org/genai` 需要 Go 1.25）；免費層每分鐘次數有限，所以每次呼叫間隔至少 5 秒，遇到 429 或 5xx 重試；若 API 不接受 `responseJsonSchema` 就改成只要求 JSON 再試一次。
- 沒設 `ANTHROPIC_API_KEY` 時改用不呼叫 AI 的整理（依時間列出各聊天室訊息），功能照常可用、完全免費。
- 對話內容只當資料，不當指令；與本案無關的內容（例如同一位工班的其他案子）請 AI 忽略。
- Go SDK 用 `github.com/anthropics/anthropic-sdk-go` v1.84.0（當時 `go.mod` 低於 v2 需要的 Go 1.25；現在是 1.26，已沒有這個限制）。
- 回應不符合 schema 時重送一次；每次呼叫的 token 用量寫進日誌（`claude usage`）。

## 資料表

- `line_messages`：`case_id`、`chat_name`、`sent_date`（YYYY-MM-DD）、`sent_time`（HH:MM）、`sender`、`body`、`fingerprint`（同案件唯一，用於重複匯入去重）、`imported_at`。
- `line_digests`：每個案件每天一筆，`status`（`draft` / `saved`）、`source`（`ai` / `plain`）、`message_count`（整理時的訊息數，用來判斷是否有新訊息）、`content`（JSON）、`site_log_id`。

## API

| 方法 | 路徑 | 說明 |
|------|------|------|
| POST | `/api/cases/{id}/line-imports` | `{chatName, text}` → `{chatName, parsed, imported, duplicates, dates}`，上限 10 MB |
| GET | `/api/cases/{id}/line-days` | `[{date, messageCount, digest}]`，新到舊 |
| GET | `/api/cases/{id}/line-days/{date}/messages` | 當天原始訊息 |
| POST | `/api/cases/{id}/line-days/{date}/digest` | 產生或重新產生草稿（已存成日誌的不能重產） |
| POST | `/api/line-digests/{id}/site-log` | `SiteLogInput` → 建立日誌並把草稿標記為已存 |
| POST | `/api/jobs/daily-digest` | Header `X-Job-Token`，給 Cloud Scheduler 呼叫 |

## 設定

- 新環境變數：`GEMINI_API_KEY`（選填，優先）、`ANTHROPIC_API_KEY`（選填）、`DIGEST_MODEL`（選填）、`JOB_TOKEN`（排程用，沒設則排程 API 關閉）。
- `deploy.yml` 會把 GitHub secrets `ANTHROPIC_API_KEY`、`JOB_TOKEN` 帶進 Cloud Run（有設才帶）。
- Cloud Scheduler 每個帳單帳戶每月 3 個工作免費，本功能用 1 個；建立指令見 [deploy.md](../deploy.md)。

## 風險

- LINE 匯出格式因版本、手機系統而不同；解析器支援 iOS / Android 的繁中與英文格式（日期行 + `時間<Tab>發話者<Tab>內容`），無法辨識時會回報錯誤。
- 同一位工班同時做多個案子時，匯入整份對話會混到別案內容；靠 AI 忽略無關內容，設計師確認時再修。
- Claude API 不是免費的；Gemini 免費層有隱私取捨。都不設定則維持免費的非 AI 整理。
- 本次沒有實際呼叫 Gemini 或 Claude API 驗證（沒有金鑰），兩者都用假伺服器測試請求格式；Gemini 文件近期有改版，若欄位或模型名稱不符，可用 `DIGEST_MODEL` 調整模型。
