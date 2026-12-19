# 首頁「今天要做的事」納入本輪新事項

- 日期：2026-12-19
- 狀態：完成
- 來源：自主開發 #320（接 #281 [home-today-list](2026-12-15-home-today-list.md)；本輪 #295 圖面確認、#296／#307／#314 點工、#311 完工回饋、#317 業主發票資訊）

## 目標
本輪新增的幾件「設計師要主動追」的事，目前要點進各案各分頁才看得到。把它們放進首頁「今天要做的事」，點一下直達處理的地方。

## 現況盤點
- 業主自備品快到期：#297 已在清單（`clientItems`），不動。
- 圖面等業主確認滿 3 天：#295 已算進 `clientRemindsDue`（「該提醒業主」），但點進去是案件總覽的「等業主處理」，不是文件分頁。
- 點工記工資、驗收後回饋、可以開發票：首頁都沒有；收支頁有「N 筆收款還沒開發票」提示，但不分有沒有業主發票資訊。

## 範圍
- 包含：首頁新增四列「圖面等業主確認」「點工還沒記工資」「驗收滿 7 天還沒留回饋」「可以開發票了」；收支頁「還沒開發票」提示加上已有業主發票資訊的筆數；排程列與驗收分頁回饋卡支援錨點捲動。
- 不包含：點工「記工資」帶入金額扣掉已記支出（仍照 #307 只扣師傅已請）；首頁列的「不再提醒」按鈕。

## 設計方向
- 沿用 #281 的列樣式與規則（[design.md](../design.md) 首頁區塊）：0 的列不顯示；只牽涉一案時直接連到處理的位置，多案時在首頁篩出案件（再點或按「✕」取消）。
- 文案與順序：可以請款 → 該付款 → 該提醒業主 → 圖面等業主確認 N 份 → 業主自備品快到期 → 師傅請款待核對 → 點工還沒記工資 N 位（細節「案名・共 NT$ X」）→ 業主回覆待看 → 驗收滿 7 天還沒留回饋 N 案 → 可以開發票了：N 筆收款已有業主發票資訊。
- 連結：圖面 →`?tab=documents`（文件分頁已有 3 天的「LINE 提醒業主」，#295）；點工 →`?tab=schedule#schedule-<排程 id>`（捲到那一列，列上有「記工資」）；回饋 →`?tab=punch#case-feedback`（捲到回饋卡，卡上有「LINE 請業主留回饋」）；開發票 →`/money#uninvoiced`。
- 收支頁提示：「5 筆收款還沒開發票，其中 3 筆已有業主發票資訊」。

## 文件整理
- 無（#281 計畫、README 首頁段落與程式碼相符）。

## 假設（重大決策）
- **圖面另列、不重複算**：「該提醒業主」改為 `clientRemindsDue − drawingRemindsDue`，圖面單獨一列連到文件分頁；條件沿用 #295（最新版、等待滿 3 天、3 天內沒提醒過），按了 LINE 提醒就消失 3 天。案件卡的「等業主」與提醒按鈕不變。
- **點工還沒記工資**：同一案、同一位師傅（有填姓名）、同工種的點工排程合併算：未記＝Σ(出工人數×每工單價) − 師傅已請（未退回）− 已記支出（同案、付款對象＝師傅名、工種相同、且不是由師傅請款轉成的支出）。未記 > 0，且其中有排程已結束（結束日早於今天）或最近一次出工已滿 7 天，就列出；連到該組最後一筆排程。用付款對象比對是因為「記工資」本來就帶入師傅名與工種，設計師按記工資存檔後提醒就會消失；沒填師傅名的點工無法比對，不提醒。
- **驗收回饋一案只提醒一次**：驗收滿 7 天（依台北日期）、業主還沒送出回饋、且從沒傳過「LINE 請業主留回饋」。傳過一次就不再出現（首頁沒有其他「不再提醒」機制，傳 LINE 就是處理掉）。驗收超過 60 天的舊案不列，避免功能上線時舊案一次湧上來。
- **可以開發票**：首頁原本沒有「還沒開發票」的列，所以新增一列，只算「案件已有發票資訊（業主或設計師填的）且還沒填號碼、沒標不用開」的收款；工作室沒勾「我會開立發票」時不出現。收支頁原有提示合併成一句，不另加卡片。

## 技術設計
- `store.CaseSummary` 新增 `drawingRemindsDue`、`feedbackDue`、`invoiceReady`、`unpaidLabor`（組數）、`unpaidLaborAmount`、`unpaidLaborScheduleId`；業主進度連結的 `clientProgressSummary` 全部清 0。
- `feedbackDue`、`invoiceReady`：加在 `caseSummaryColumns` 的子查詢，不增加查詢次數。
- `unpaidLabor*`：`withUnpaidLabor` 一次查出這批案件所有點工排程（`case_id = ANY(?)`），在 Go 依（案件、師傅、工種）分組計算；只在有未封存案件時執行（同 `withRetentionDue`），案件列表查詢次數固定 +1、不隨案數成長。
- `drawingRemindsDue`：`countClientTodos` 從已建好的待辦算，不加查詢。
- 前端：`lib/todayTasks.ts` 新增 `drawings`、`unpaidLabor`、`feedback` 焦點與 `invoiceReady` 列；`CaseListPage` 焦點空白文案；`ScheduleTab` 列加 `id="schedule-<id>"` 與錨點捲動；`CaseFeedback` 加 `id="case-feedback"` 與錨點捲動；`ReceivablesPage` 提示文字；`UninvoicedPayments` 回報有發票資訊的筆數。
- API：不新增路由；`GET /api/cases` 每案 `summary` 多上述欄位（`omitempty`）。

## 步驟
1. [x] store：摘要欄位、點工未記計算、測試
2. [x] httpapi：圖面提醒數、進度連結清 0、查詢次數測試
3. [x] 前端：今天要做的事、錨點、收支頁提示與測試
4. [x] 文件：README 首頁段落、本計畫

## 驗證方式
- 測試：`store/unpaid_labor_test.go`（分組、7 天與結束日規則）、`httpapi/home_follow_ups_test.go`（點工未記扣請款與支出、回饋一案一次與 60 天、可開發票、圖面提醒數）、既有 `TestCaseListQueryCountDoesNotGrowWithCases`（1 案與 8 案都是 23 次查詢）；`todayTasks.test.ts`、`CaseListPage.test.tsx`、`ReceivablesPage.test.tsx`、`ScheduleTab.test.tsx`、`CaseFeedback.test.tsx`。
- 指令：相關 go test／vitest、golangci-lint、`npm run lint`、`npm run typecheck`、`npm run build && npm run size`。

## 風險
- 付款對象與師傅名不同（例如記成工班老闆名）時，點工提醒不會消失；細節文字顯示金額，設計師可對照。
- 同一師傅同工種在同案又有包工排程時，包工的工資支出也會被扣掉，可能少提醒。
