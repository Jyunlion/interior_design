# 點工後續：記工資帶金額、出工日期不早於進場日、記住師傅姓名（自主開發 #307）

- 日期：2026-12-19
- 狀態：完成
- PR：https://github.com/Jyunlion/interior_design/pull/363

## 目標
第 11 輪使用者測試發現點工流程三個摩擦：設計師按「記工資」只帶師傅與工種、金額要自己算；師傅出工回報可選進場日之前的日子；師傅每次回報都要重打姓名，頁面上還同時出現兩個姓名欄。

## 範圍
- 包含：點工排程「記工資」帶入金額與備註；師傅出工日期限制在 max(進場日, 今天−7)…今天（前端＋後端 400）；師傅連結依連結記住姓名，記得時只顯示署名不顯示姓名欄；擴充 `crew-day-labor.spec.ts`（工錢我同意、設計師看到已同意、記工資帶金額）。
- 不包含：包工「記工資」帶議定工錢（包工常分期付，帶全額容易記錯）；支出與排程的關聯（支出沒有排程欄位，無法扣掉手動記過的工資）。

## 設計方向
- 「記工資」連結多帶 `amount`、`note`：金額＝工數×每工單價－師傅已請（未退回的請款），0 以下不帶；備註「點工 5 工 × 每工 NT$ 2,500，已扣師傅請款 NT$ 5,000」。表單金額可改。
- 出工回報日期 chip 只列進場日起的日子；進場日在未來時改顯示「進場日 12/3 起才能回報出工。」不顯示表單。
- 師傅姓名：同一個師傅連結在這台手機記住最後一次送出的姓名（`localStorage` 鍵 `crewSignerName:<token>`），沒記過時依序用完工回報人、確認進場人、改期人、工錢同意人、排程的師傅名。頁面最上方只顯示一次「署名：阿明　不是我，改名」，所有師傅表單共用、不再各自有姓名欄（#315，見 [usertest12-crew-polish](2026-12-19-usertest12-crew-polish.md)）。
- 依 `docs/design.md` 表單規則（預設值減少打字）；新元件 `SignerNameField` 只有一行文字加 44px 小按鈕。

## 文件整理
- 無需修正。

## 假設（重大決策，已照建議處理）
- **記工資扣「師傅已請」而非「已記支出」**：支出沒有連到排程，用付款對象比對不可靠，且請款記成支出後會重複扣。師傅已請（`claimedPay`）已包含記成支出的請款。
- **姓名依連結記住**，不沿用業主端「同案件／最後一位業主」的記憶，避免師傅名字跑進業主簽名欄；連結 token 作為本機 `localStorage` 鍵，只存在師傅自己的手機。
- **進場日之前回 400**（「進場日之前不能回報出工，日期不對請 LINE 設計師」），設計師補登不受進場日限制（排程日期可能晚於實際開工）。

## 技術設計
- 後端：`store.ReportCrewLaborDay` 在確認點工後比對 `WorkOn < StartsOn` 回 `ErrInvalid`；`helpers.go` 加 zh-TW 訊息。
- 前端：`lib/crewLabor.ts` `laborReportDates(today, startsOn)`、`laborPayDue`；`lib/expensePrefill.ts`（自 `CaseDetailPage` 移出並加 `amount`、`note`）；`lib/signerName.ts` `useCrewSignerMemory`、`useSignerField`；`share/CrewSignerProvider.tsx`、`share/SignerNameField.tsx`；`ConfirmForm` `compactName`；各師傅表單改用 `useSignerName()` 並在送出後記住。

## 步驟
1. [x] 後端日期限制與測試 — `crew_labor.go`、`helpers.go`、`crew_labor_test.go`
2. [x] 記工資帶金額 — `ScheduleTab.tsx`、`expensePrefill.ts`、`ExpensesTab.tsx`、`CaseDetailPage.tsx`
3. [x] 出工日期與姓名記憶 — `CrewLabor.tsx`、`CrewView.tsx`、`CrewSignerProvider.tsx`、`SignerNameField.tsx`、`ConfirmForm.tsx`、`CrewPayAck.tsx` 等師傅表單
4. [x] E2E 與文件 — `crew-day-labor.spec.ts`、README、`docs/design.md`、本計畫

## 驗證方式
- 測試：`crew_labor_test.go`；`crewLabor.test.ts`、`expensePrefill.test.ts`、`ScheduleTab.test.tsx`、`ExpensesTab.test.tsx`、`CrewLabor.test.tsx`、`CrewPayAck.test.tsx`、`SharePage.test.tsx`；`crew-day-labor.spec.ts --repeat-each 3`。
- 指令：相關 go test／vitest、lint、typecheck、build＋size。

## 風險
- 同一支手機給兩位師傅輪流用時會帶上一位的名字；用「不是我，改名」更正。
