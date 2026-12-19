# 師傅「我的行程」直接回報今天出工（自主開發 #321）

- 日期：2026-12-19
- 狀態：完成
- 需求：#321

## 目標
同時跑好幾個工地的點工師傅，在「我的行程」連結（跨案列表）就能回報今天在哪個工地出工幾人，不用找每一案各自的進場連結。

## 範圍
- 包含：行程頁每筆「點工、今天在工期內（開始日 ≤ 今天 ≤ 結束日）、還沒完工」的卡片放精簡出工回報（－／＋ 人數、送出）；已回報顯示「今天已回報 N 人」，可改；設計師改過或補登的今天只顯示人數與「要改請 LINE 設計師」。
- 不包含：回報前幾天（仍到各自進場連結，前 7 天）、備註、任何金額（每工單價、應計、已請）；工期已過但還沒完工的點工（仍到進場連結回報）。

## 設計方向
- 依 [docs/design.md](../design.md) 師傅連結規則：卡片內在地址下方一個小區塊「今天出工」，大字人數步進器（按鈕 ≥ 44px，沿用 `.crew-labor__stepper`），主按鈕「回報今天出工 N 人」／已回報時「今天改成 N 人」；下方提示「會以「X」回報；更早的日子請打開進場連結」。
- 步進器抽成 `LaborStepper` 元件，進場連結的出工回報與行程頁共用。

## 文件整理
- 無需修正。

## 假設（重大決策，已照建議處理）
- **署名**：沿用「確認會到」做法，直接用通訊錄師傅名字（行程連結綁定這位師傅），前端送 `name`。
- **不需要已傳進場連結**：「確認會到」要求設計師已傳進場連結（設計師決定何時通知日期）；出工回報是師傅已經在現場，不需要這個前提。
- **只回報今天**：行程頁是跨案總覽，日期固定台北今天，伺服器端決定，前端不送日期。
- **有出工回報的卡片不放「確認會到」**：回報即確認進場，一張卡只留一個主要按鈕；「打開進場連結」降為次要。
- 所有規則沿用同一個 `ReportCrewLaborDay`：1–20 人、不早於開始日、設計師改過的日子 409、回報即確認進場。

## 技術設計
- store `crew_my_schedule.go`：
  - `CrewScheduleVisit.Labor *CrewScheduleLabor`（`todayWorkers`、`designerSet`，`omitempty`，只在點工且今天在工期內時出現）；查詢多帶 `day_rate IS NOT NULL` 與今天的 `crew_labor_days`（不回傳單價）。
  - `crewScheduleAssignmentID`：行程 token 範圍查詢（`crewContactMatch`、未封存、未完工、`ends_on` ≥ 今天），「確認會到」與出工回報共用。
  - `ReportCrewScheduleLabor(token, id, CrewScheduleLaborInput{name, workers})`：範圍外（別的師傅、包工、還沒開始）一律 `ErrNotFound`，再呼叫 `ReportCrewLaborDay`。
- API：`POST /api/share/{token}/visits/{id}/labor`（`limitShareWrite`）→ 行程頁資料；token 錯 404 `link_not_found`，排程不在範圍 404 `visit_not_found`，設計師已改 409。與確認共用 `scheduleVisitAction`。
- 前端：`CrewScheduleLaborInput` 加到 `types.ts`、`inputs.ts` 與合約測試；`api.reportCrewScheduleLabor`；`share/CrewScheduleLabor.tsx`；`share/LaborStepper.tsx`。

## 步驟
1. [x] store 與 API、測試 — `crew_my_schedule.go`、`httpapi/crew_my_schedule.go`、`crew_schedule_labor_test.go`
2. [x] 外洩總掃描加「甲師傅點工單價」canary 與行程頁回報 — `share_leak_sweep_test.go`
3. [x] 前端型別、client、步進器、行程頁卡片與測試 — `CrewScheduleLabor*`、`LaborStepper.tsx`、`CrewLabor.tsx`
4. [x] 文件：README、design.md、本計畫

## 驗證方式
- 測試：`go test ./internal/httpapi -run 'TestCrewSchedule|TestShareLeak|TestFrontendContract'`；vitest `CrewScheduleView`、`CrewScheduleLabor`、`CrewLabor`。
- 指令：lint、typecheck、`npm run build && npm run size`、`golangci-lint run ./...`。

## 風險
- 別名比對到同名不同人時，也能替對方回報出工（與確認會到相同風險）；設計師看得到回報者並可更正刪除。
