# 師傅用進場連結回報請款（自主開發 #220）

- 日期：2026-12-15
- 狀態：完成
- PR：見 `develop` 合併紀錄

## 目標

師傅請款常是 LINE 一段文字加單據照片，設計師要手抄成支出。改成師傅在自己的進場連結填金額、明細、附單據；設計師核對後一鍵「記成支出」或「退回」，師傅在連結看到狀態。

## 範圍

- 包含：進場連結「請款」表單與狀態清單；案件頁「師傅請款」區塊；首頁案件旗標與近期動態；備份還原、單案匯出。
- 不包含：自動付款、勞務報酬單、退回後重新開啟（改為重送新請款，見 [crew-claim-resubmit](2026-12-15-crew-claim-resubmit.md)）。

## 設計方向

沿用叫料（`crew_requests`）的版面：師傅端 `ShareFold` 收合區＋大按鈕表單；設計師端分頁上方區塊，待核對在前、已處理收合。金額用 `Money`，主要動作一顆主按鈕（`docs/design.md`）。

## 文件整理

無。

## 假設

- 每筆請款一個進場連結（排程）；付款人預填排程的師傅名稱，沒有就用填單姓名，工種用排程工種。
- 師傅只看到自己這筆請款的金額，不顯示設計師記帳時調整後的金額與支出編號。

## 技術設計

- 新表 `crew_claims`：`case_id`、`crew_assignment_id`（排程刪除一併刪除）、`amount`（整數 NT$，1～99,999,999）、`description`（必填 ≤ 200 字）、`claimant`、`status`（`pending`／`recorded`／`returned`）、`return_reason`、`expense_id`（唯一，支出刪除時清空）、`created_at`、`resolved_at`。`photos` 加 `crew_claim_assignment_id`、`crew_claim_id`。每筆最多 3 張；上傳上限沿用叫料（每連結 30 張、暫存 5 張）；每連結待核對最多 20 筆。
- 師傅連結（走 `limitShareWrite`）：`POST /api/share/{token}/crew-claim-photos`、`POST /api/share/{token}/crew-claims`（`name`、`amount`、`description`、`photoIds`）。`shareCrew.claims` 狀態：`pending` 待核對、`recorded` 已記帳、`paid`（連結的支出已付）已付款、`returned` 退回＋原因。師傅自己的單據照片記成支出後仍可在該連結看到。
- 設計師：`GET /api/cases/{id}/crew-claims`、`POST /api/crew-claims/{id}/record`（`amount`、`spentOn`、`payee`、`note`，在同一交易建支出、單據轉成支出照片、連結請款；只有待核對可記，不會重複）、`POST /api/crew-claims/{id}/return`（`reason` 必填 ≤ 200 字）。刪除支出時請款改回待核對。
- 案件摘要 `pendingCrewClaims`（進度連結歸零）；近期動態 `crew_claim`；單案匯出 `crewClaims`（同業連結本來就看得到成本與支出，所以也看得到請款）。

## 步驟

1. [x] schema、store、API 與測試 — `backend/internal/store/crew_claims.go`、`backend/internal/httpapi/crew_claims.go`
2. [x] 摘要、動態、匯出、備份還原、分享外洩檢查 — `cases.go`、`activity.go`、`case_records.go`、`cmd/restore`
3. [x] 前端：師傅端表單、設計師端區塊、首頁旗標與動態 — `frontend/src/components/share/CrewClaims.tsx`、`frontend/src/components/case/CaseCrewClaims.tsx`

## 驗證方式

- 測試：後端請款流程（上限、記帳、退回、重複、刪支出、照片可見）、外洩掃描、備份還原；前端元件測試。
- 指令：`wf-verify` 全部檢查。

## 風險

- 記成支出後單據同時屬於請款與支出；師傅連結只依 `crew_claim_assignment_id` 開放自己的單據。
