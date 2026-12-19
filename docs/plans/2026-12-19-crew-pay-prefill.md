# 包工記工資帶金額、就地填工錢支援點工（自主開發 #314）

- 日期：2026-12-19
- 狀態：完成
- 來源：自主開發 #314（接 #307 [crew-labor-followup](2026-12-19-crew-labor-followup.md)、#303 [crew-day-rate-ack](2026-12-19-crew-day-rate-ack.md)、#263 [crew-pay-quick-edit](2026-12-15-crew-pay-quick-edit.md)）

## 目標
#307 只讓點工「記工資」帶金額；首頁今天／明天與案件排程的「還沒講好工錢・填上」只能填包工。補齊後兩種算法在這兩個入口行為一致。

## 範圍
- 包含：包工排程「記工資」帶入 議定工錢－師傅已請；就地填工錢加「包工／點工（每工）」切換並存成 `dayRate`；`PUT /api/schedule/{id}/agreed-pay` 多收 `dayRate`。
- 不包含：兩週工班行程頁（`/schedule`）沒有就地填工錢，維持原狀；支出與排程的關聯。

## 設計方向
- 「記工資」包工備註：「包工 議定 NT$ 65,000，已扣師傅請款 NT$ 20,000」（沒請過款不寫後半句），與 #307 點工備註同一句型；0 以下不帶，表單可改。
- 就地填工錢表單最上方一列兩個 chip「包工」「點工（每工）」（沿用排程表單的 `chip-link`），欄位標題跟著換成「議定工錢（工種）」或「每工單價（工種）」，上限分別為 `maxClaimAmount`、`maxDayRate`。切換時沿用排程表單規則：自動帶入的金額依新算法重帶，手打的保留。存好後的確認卡與 LINE 訊息沿用 #303（「點工每工 NT$ X」）。

## 文件整理
- 無需修正。

## 假設（重大決策，已照建議處理）
- **包工記工資只扣師傅已請**：支出沒有連到排程（同 #307），用付款對象比對不可靠，師傅請款記成支出後也已包含在 `claimedPay` 內。
- **預設算法**：同師傅同工種上次是點工就預設點工並帶入單價，否則（含工種不同、沒有紀錄、沒填師傅名）預設包工，維持原本行為。
- **點工走只改工錢的端點**：不改用整筆取代的 `PUT /api/schedule/{id}`（#263 的理由：從首頁資料組整筆會蓋掉別處剛改的內容）。`agreed-pay` 端點多收 `dayRate`：有值時檢查 1～`MaxCrewDayRate`、清掉 `agreed_pay` 並寫入 `day_rate`；同時帶非 0 的 `agreedPay` 回 400。只送 `agreedPay` 時行為與 body 不變。

## 技術設計
- 後端：`store.CrewAgreedPayInput.DayRate`、`setCrewDayRate`；`crew_pay_quick_edit_test.go`。
- 前端：`types.ts`／`inputs.ts` 的 `CrewAgreedPayInput` 加 `dayRate`；`api.setCrewAgreedPay(id, agreedPay, dayRate?)`；`lib/expensePrefill.ts` `crewPayExpense`（`ScheduleTab` 的 `expenseLink` 改用）；`lib/crewLabor.ts` `parseDayRate`；`lib/crewPay.ts` `lastPayPerDay`；`CrewPayQuickEdit` 加切換；`TomorrowReminders`、`UpcomingCrews` 存後同步 `dayRate`。

## 步驟
1. [x] 後端 `dayRate` 與測試
2. [x] 記工資包工帶金額與測試
3. [x] 就地填工錢切換與測試
4. [x] 文件 — README、本計畫

## 驗證方式
- 測試：`crew_pay_quick_edit_test.go`、`frontend_contract_test.go`；`expensePrefill.test.ts`、`crewLabor.test.ts`、`crewPay.test.ts`、`TomorrowReminders.test.tsx`、`ScheduleTab.test.tsx`、`UpcomingCrews.test.tsx`。
- 指令：相關 go test／vitest、lint、typecheck、build＋size。

## 風險
- 包工分期付款時「記工資」帶的是剩餘全額，設計師需改成這期金額；金額欄可改，備註寫明議定與已扣。
