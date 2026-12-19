# 首頁提醒快延誤的案件（需求 #358）

- 日期：2026-12-19
- 狀態：完成
- 來源：自主開發 #358（設計師日常）；接 #281 [home-today-list](2026-12-15-home-today-list.md)、#300／#306 停工與完工日調整、既有「師傅沒回報完工」案件卡提示（`overdueCrewReports`）

## 目標
設計師在首頁就看到哪幾案快延誤、為什麼，點一下到排程分頁看原因，就地調整完工日或 LINE 提醒師傅，提早跟業主說明。

## 現況盤點
- 案件頁頭 `planStatus`：已超過完工日才變警示色，事前沒提醒。
- 案件卡 `overdueCrewReports`：排程結束 14 天內、有師傅連結、沒回報完工，只在案件卡標「師傅沒回報完工 N 組」，首頁「今天要做的事」沒有。
- 調整完工日要寫原因（`CaseFormPage`，記進工期調整紀錄）；師傅連結可回報完工、申請改期。

## 範圍
- 包含：案件摘要多 `delayRisks`（原因清單）；首頁「今天要做的事」一列；排程分頁最上方「可能延誤」區塊與快捷動作。
- 不包含：自動改完工日、通知業主的訊息範本、「不再提醒」按鈕。

## 規則（重大決策已照建議處理）
只看未封存、未驗收的案件；工作天一律用該案可施工日（不施工星期、國定假日、社區不施工日、停工公告）。
1. **完工日快到**（`finishSoon`）：有預計完工日，從今天到完工日（含兩端）的可施工日 ≤ 7（已過完工日算 0），且還有未完成的排程。「未完成」＝沒回報完工且結束日在今天之後（含今天），或符合下面第 3 點。
2. **排到完工日之後**（`afterFinish`）：沒回報完工、結束日在今天之後的排程，結束日晚於完工日。不受 7 天限制（已確定會超過）。
3. **師傅沒回報完工**（`unreported`）：排程結束日之後、今天之前至少有 1 個可施工日，仍沒回報完工；沿用 `overdueCrewReports` 的條件：要有有效的師傅連結（沒連結師傅無從回報），結束超過 14 天的舊排程不列。
- 首頁：只有一案時「林宅可能延誤」，細節是第一個原因（多個加「（共 N 項）」），連到 `?tab=schedule#delay-risk`；多案時「可能延誤 N 案」，在首頁篩出案件。排在停工公告／復工之後、保固之前。
- 排程分頁：`.notice--warning` 區塊列每個原因；有完工日風險時「調整完工日」（到編輯頁，原因必填）；沒回報的排程「LINE 提醒師傅」（產生師傅連結，`ShareActions` 傳「做完請回報完工，還要幾天請在連結申請改日期」）；有排程的原因附「看這筆排程」捲到那一列。

## 技術設計
- `store/delay_risk.go`：`caseSummaryColumns` 末尾加一個子查詢，以 `json_agg` 帶出該案沒回報完工、結束日在 14 天內或之後的排程（含是否有有效連結）；在 Go 用 `Case.Calendar()` 算原因。**不增加查詢次數**，案件列表、案件頁、首頁的查詢次數測試不變。
- `clientProgressSummary` 清掉 `delayRisks`，業主進度連結不外洩。
- 前端：`lib/delayRisk.ts`（文字與師傅訊息）、`lib/todayTasks.ts` 新焦點 `delayRisk`、`CaseListPage` 篩選空白文案、`components/case/CaseDelayRisks.tsx` 放在 `ScheduleTab` 最上方並處理 `#delay-risk` 捲動。
- API：不新增路由；`GET /api/cases`、`GET /api/cases/{id}` 的 `summary.delayRisks`（`omitempty`）。

## 步驟
1. [x] store：原因計算與單元測試
2. [x] httpapi：摘要整合測試（含封存、已回報、進度連結不外洩）
3. [x] 前端：首頁列、排程分頁區塊與測試
4. [x] 文件：README、design.md、本計畫

## 驗證方式
- 測試：`store/delay_risk_test.go`、`httpapi/case_delay_risk_test.go`、既有查詢次數測試（`TestCaseListQueryCountDoesNotGrowWithCases`、`TestHomePageQueryCountDoesNotGrowWithCases`）不改仍通過；`lib/delayRisk.test.ts`、`lib/todayTasks.test.ts`、`CaseDelayRisks.test.tsx`。
- 指令：相關 go test／vitest、golangci-lint、`npm run lint`、`npm run typecheck`、`npm run build && npm run size`。

## 風險
- 師傅做完但沒按回報（例如口頭說），會一直列到結束後 14 天；設計師可改排程結束日或請師傅補回報。
- 沒用師傅連結的排程，過了結束日就視為完成，不會提醒。

## 後續：調整完工日後一鍵傳延期說明給業主（#361）

- 現況：原本「不包含通知業主的訊息範本」；設計師改完工日後得自己打字解釋。
- 變更：案件頁「工期調整過 N 次」展開後，最新一筆有新日期的調整下方多「傳延期說明給業主」（提前則為「傳提前完工說明給業主」）；剛儲存完工日調整回到案件頁時，同一個按鈕以提示區塊直接顯示（`CaseFormPage` 導向時帶 `state.finishChangeSaved`，重新整理後就不再顯示）。按下才產生業主進度連結並備好 LINE 文字，沿用 `ShareActions`、`clientGreeting`。
- 文字（`lib/finishNotice.ts`）：「X 您好，「案名」預計完工從 A 改到 B（多 N 個工作天），原因：…。」＋「接下來：M/D（週） 工種、…」（未完成且未結束的排程，依開始日取前 3 筆，沒有就省略）＋「進度隨時看：」＋連結。提前改「提前到 B（少 N 個工作天）」。
- 重大決策（已照建議處理）：工作天用該案可施工日（不施工星期、國定假日、社區不施工日）算 A、B 之間的差，差 0 天時不寫括號；完工日被清空（未定）的調整不提供說明；不記錄「已傳送」時間（沒有現成的低成本提醒欄位，只產生文字）；不改後端，原因沿用調整紀錄、業主進度連結本來就看得到。
- 測試：`lib/finishNotice.test.ts`、`components/case/CaseFinishChanges.test.tsx`、`pages/CaseFormPage.test.tsx`。
