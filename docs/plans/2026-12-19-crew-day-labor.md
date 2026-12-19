# 點工出工回報（自主開發 #296）

- 日期：2026-12-19
- 狀態：完成
- PR：https://github.com/Jyunlion/interior_design/pull/349

## 目標
點工（以「工」計，一人一天一工）的師傅每天在進場連結回報出工人數，設計師看到出工日數、累計工數與應付工錢，請款時雙方都對得起來，不用月底憑記憶算。

## 範圍
- 包含：排程可設「點工・每工單價」；師傅連結回報今天與前 7 天出工人數（同一天覆蓋）；設計師逐日更正／刪除；請款區顯示已出工與應計；最近的回覆；備份與外洩檢查。
- 不包含：依出工自動記成支出（師傅照舊請款）、GPS 打卡、半工、點工的「工錢我同意」。

## 設計方向
- 排程表單「議定工錢」改為「工錢」：兩顆切換鈕「包工（講好總價）／點工（每工單價）」，下方一個金額欄；預設包工，與原本一樣。
- 師傅連結：點工排程在進場資訊下方放「今天出工」卡片：大字人數步進器（－／＋，44px 以上）、日期 chip（今天＋前 7 天）、選填備註、姓名、主按鈕「回報今天出工 N 人」；已回報的日子在 chip 上標 ✓人數並列在下方，點 chip 帶入可改。請款區顯示「已出工 N 工、應計 NT$ X、已請 Y、還可請 Z」。
- 設計師排程列：「點工 每工 NT$ 2,500・出工 4 天・共 7 工・應付 NT$ 17,500・師傅已請 Y」，下方收合「出工紀錄」逐日列，可改人數或刪除，也可補一天。
- 依 `docs/design.md` 師傅連結與表單規則；無新視覺元件。

## 文件整理
- 無需修正（README 功能、design.md 師傅連結段落與現況相符）。

## 假設（重大決策，已照建議處理）
- **計價模型**：`crew_assignments.day_rate`（可空），與 `agreed_pay` 互斥（兩者都填回 400）。有 `day_rate` 就是點工；議定工錢相關提醒（補填工錢、LINE 確認工錢、工錢我同意）只看包工。理由：最少欄位，舊資料與既有流程完全不變。
- **只收整數 1–20 人**，不做半工：工錢＝工數×單價永遠是整數元，不必處理四捨五入。
- 師傅只能回報台北時間今天與前 7 天；設計師可補任何過去日期，不能記未來（#302）。同一排程同一天只有一筆（覆蓋）。
- 師傅不能刪除，只能改自己回報且設計師沒改過的日子；刪除由設計師做。設計師改過或補登的日子師傅再回報回 409（#302）。
- 設計師更正保留原回報者，標「設計師改過」；設計師補的日子沒有回報者，不進最近的回覆。
- 改成包工後出工紀錄保留但不顯示，改回點工又會出現。

## 技術設計
- 資料表 `crew_labor_days`（id、crew_assignment_id FK cascade、work_on、workers、note、reported_by、reported_at、corrected_at，UNIQUE(crew_assignment_id, work_on)）；`crew_assignments.day_rate BIGINT`。
- `store/crew_labor.go`：`ReportCrewLaborDay`（師傅）、`SetCrewLaborDay`／`DeleteCrewLaborDay`（設計師）、批次載入到 `CrewAssignment.LaborDays`。
- API：
  - `POST /api/share/{token}/labor-days` `{name, workOn, workers, note}` → share view；非點工 409、日期超出範圍 400。
  - `PUT /api/schedule/{id}/labor-days/{date}` `{workers, note}` → CrewAssignment；`DELETE /api/schedule/{id}/labor-days/{date}` → CrewAssignment。
  - `CrewAssignment` 多 `dayRate`（也在 input）與 `laborDays`；師傅連結 `crew.labor = {dayRate, claimed, days:[{workOn, workers, note}]}`，只在點工時出現。
- 最近的回覆 `crew_labor_day`：「阿明 回報 水電出工 12/18 3 人」，連到排程分頁。

## 步驟
1. [x] schema、store、單元測試 — `schema.sql`、`crew_labor.go`、`crew_schedule.go`、`activity.go`
2. [x] API 與測試 — `httpapi/crew_share.go`、`schedule.go`、`share.go`、`crew_labor_test.go`、leak sweep、備份還原
3. [x] 前端型別、inputs、client、計算 lib 與測試 — `api/*`、`lib/crewLabor.ts`
4. [x] 師傅連結卡片與請款區 — `share/CrewLabor.tsx`、`CrewClaims.tsx`、`CrewView.tsx`
5. [x] 排程表單與列 — `ScheduleTab.tsx`、`case/CrewLaborDays.tsx`；最近的回覆
6. [x] 文件 — README、plans README、本計畫

## 驗證方式
- 測試：`crew_labor_test.go`（回報、覆蓋、範圍、非點工、設計師更正刪除、活動、業主連結不能用）、`share_leak_sweep_test.go`、`backup_restore_test.go`、`frontend_contract_test.go`；`crewLabor.test.ts`、`CrewLabor.test.tsx`、`ScheduleTab.test.tsx`、`RecentActivity.test.tsx`。
- 指令：相關 go test／vitest、lint、typecheck、build＋size。

## 風險
- 排程查詢多一次批次查詢（每次列表一次，不隨列數成長）。
