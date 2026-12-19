# 業主簽名確認圖面

- 日期：2026-12-19
- 狀態：完成
- PR：需求 #295

## 目標
設計師請業主用連結簽名確認某一版圖面（平面配置、立面、水電圖），之後配置有爭議時有憑有據：誰、何時、簽了哪一版。

## 範圍
- 包含：文件某一版「請業主確認這一版」產生連結與 LINE 文字；業主端連結看圖、打姓名、手寫簽名；簽完該版鎖定為已確認；新版上傳後舊連結顯示舊版提示；設計師文件列表顯示確認狀態、已讀與 3 天未確認的 LINE 提醒；業主進度連結「待您處理」與設計師「等業主處理」清單；完整備份與案件資料下載。
- 不包含：圖面標註或留言、多人簽名。

## 設計方向
- 文件分頁每組文件只看最新版狀態：已確認 →「業主已確認 v3（12/20）」；等待中 →「等業主確認」+ 已讀狀態，滿 3 天出現既有 `ClientWaitReminder`「LINE 提醒業主」；沒請過 →「尚未請業主確認」與「請業主確認這一版」按鈕（任何類別都可用，圖面最常用）。
- 業主端沿用結算單的 `ConfirmForm`（姓名 + `SignaturePad`）與 `SignatureImage`；圖片在卡片內直接預覽（最高 70vh，點圖放大），PDF 只給「開啟 PDF 圖面」按鈕與說明，不做內嵌預覽（#308）。
- 設計師端兩個連結分開命名（#308）：列上「傳檔案連結」（灰色按鈕，產生只能看圖的連結，「LINE 傳檔案連結」）；確認區「請業主確認這一版」產生「簽名確認連結」（「LINE 傳確認連結」）。
- 舊版連結：顯示「這是舊版，設計師已上傳新版」，未確認的舊版不能再簽。
- 依 [docs/design.md](../design.md) 使用體驗：按鈕 ≥44px、單手操作、zh-TW 文案。

## 文件整理
- 無（本次依賴的 `docs/architecture.md` 分享連結與簽名段落內容正確）。

## 假設
- 每一版（`case_documents.id`）最多一筆確認請求；同一版再次按「請業主確認」沿用同一連結。
- 已被業主確認的版本不能刪除（它是憑據）；未確認的版本刪除時一併撤銷確認連結。
- 確認連結不受「業主可在進度連結看到」限制：設計師主動傳出就代表要給業主看。
- 師傅連結的圖面不帶業主確認資訊（避免露出業主姓名）。

## 技術設計
- 資料表 `document_approvals`（新）：`document_id`（PK，FK `case_documents`）、`requested_at`、`confirmed_at`、`confirmed_by`、`confirmed_ip`、`confirmed_user_agent`、`last_reminded_at`、`remind_count`。簽名圖存既有 `signatures`（kind `drawing`，target 為文件版本 id）。備份自動涵蓋新表；還原測試補種子。
- 分享連結 kind `drawing_approval`，target 為文件版本 id。
- `CaseDocument` 加 `approval`（`requestedAt`、`confirmedAt`、`confirmedBy`、`signed`、`shareToken`、`lastRemindedAt`、`remindCount`），由 `LEFT JOIN document_approvals` 一併查出；給業主的版本用 `ForClient()` 去掉提醒欄位，師傅版本拿掉整個 `approval`。
- API：
  - `POST /api/documents/{id}/approval` → `{token}`：建立確認請求與連結（已確認仍回同一連結）。
  - `POST /api/documents/{id}/approval/reminded` → `CaseDocument`：記錄 LINE 提醒；只在最新版、未確認時可用。
  - `GET /api/share/{token}` kind `drawing_approval` → `drawingApproval: {document, latestVersion, superseded}`。
  - `POST /api/share/{token}/confirm`（姓名 + 必填簽名）→ 確認；舊版或已確認回 409。
  - `GET /api/share/{token}/document`、`/signature` 支援新 kind。
- 待您處理：`clientTodo` 新 kind `drawing`，來源為最新版、未確認、有有效連結的確認請求；列入 3 天等待提醒（`waitReminderKinds`）。
- 案件資料下載：`documents[].approval` 自動帶出。

## 步驟
1. [x] schema、store（請求、確認、提醒、待確認清單、刪除規則）與測試 — `backend/internal/store/`
2. [x] HTTP 路由、分享頁、待您處理、簽名圖、外洩掃描與備份還原測試 — `backend/internal/httpapi/`
3. [x] 前端型別、API、文件分頁狀態與提醒、業主端確認頁、待您處理文字 — `frontend/src/`
4. [x] README 功能、計畫索引

## 驗證方式
- 測試：`go test ./internal/httpapi/ -run 'DrawingApproval|ShareLeak|Backup'`、相關 vitest。
- 指令：lint、typecheck、`npm run build && npm run size`。

## 風險
- `documentColumns` 改為 JOIN，所有文件查詢都經過；以既有文件測試涵蓋。
