# 業主需要到場的行程

- 日期：2026-12-13
- 狀態：完成
- PR：自主開發 #189

## 目標
丈量、選材、水電／木作確認、驗收、點交、家電進場這些日子業主一定要親自到，現在只能靠設計師私訊提醒，業主容易忘。讓設計師在案件記下「需要業主到場」的行程，業主進度連結最上面看得到，設計師一鍵傳 LINE 提醒。

## 範圍
- 包含：案件「工地 → 排程」最上方的「業主到場」區塊（新增、修改、刪除、傳 LINE 提醒）；進度連結最上方「需要您到場」（今天起，台北日期）；設計師行事曆訂閱（.ics）；工班行程頁與首頁今明兩天；全部備份、還原、案件資料下載。
- 不包含：業主回覆是否能到、自動提醒。

## 設計方向
- 沿用 `docs/design.md` 的清單與 chip 樣式：快速標題用 `chip-link`，日期／時間用原生 `date`／`time` 輸入，單手可操作。
- 業主頁：卡片放在最上面（比待辦還前面），大字日期＋星期＋時間，下面是地點與備註；過去的行程不出現。

## 文件整理
- 無

## 假設
- 時間選填（`HH:MM` 24 小時制），沒填代表整天；地點沒填就是案場地址。
- 備註是寫給業主看的（例：請帶印章），會出現在業主頁；設計師內部事項請用待辦。

## 設計
- 新表 `case_appointments`（`starts_on`、`starts_at`、`title`、`place`、`note`），case 刪除時一併刪除；備份為通用全表匯出，加入還原中文名稱與還原測試種子資料，`CaseRecords.appointments` 帶進案件下載與全部備份。
- API：`GET/POST /api/cases/{id}/appointments`（GET 一併回傳現有進度連結 token，有就讓「傳 LINE 提醒」一鍵直接開 LINE，沒有才先產生連結）、`PUT/DELETE /api/appointments/{id}`、`GET /api/appointments?from&to`（未封存案件，給行程頁與首頁）。
- 進度連結 `progress.appointments`：只給日期、時間、標題、地點、備註。
- 行事曆：有時間的行程輸出成 UTC 時間的 1 小時事件，沒時間的照原本全天事件。

## 步驟
1. [x] schema、store、API 與測試 — `backend/internal/store/appointments.go`、`backend/internal/httpapi/appointments.go`
2. [x] 進度連結、行事曆、備份還原、案件下載 — `share.go`、`calendar.go`、`ical.go`、`case_records.go`
3. [x] 前端：案件排程區塊、業主頁、行程頁與首頁、LINE 文字 — `ClientAppointments.tsx`、`ProgressView.tsx`、`lib/appointments.ts`

## 驗證方式
- 測試：`appointments_test.go`（CRUD、驗證、進度連結只顯示今天起、不外洩）、行事曆、備份還原；前端 `appointments.test.ts`、元件測試。
- 指令：wf-verify 全套。

## 風險
- 業主頁多一個區塊；沒有行程時完全不顯示。
