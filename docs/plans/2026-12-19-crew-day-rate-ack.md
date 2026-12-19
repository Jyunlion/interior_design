# 點工單價也能「工錢我同意」並帶進 LINE 訊息（自主開發 #303）

- 日期：2026-12-19
- 狀態：完成
- PR：https://github.com/Jyunlion/interior_design/pull/356

## 目標
#296 加了點工（每工單價），但議定工錢的周邊流程只看包工：點工師傅不能按「工錢我同意」，設計師傳的 LINE 確認工錢、派工訊息不會寫單價，上次工錢與通訊錄也看不到點工。補齊後，點工與包工一樣能留下「師傅同意了哪個價錢」的紀錄。

## 範圍
- 包含：師傅連結點工「工錢我同意」（單價改了要再確認）、設計師排程列的同意狀態與「LINE 確認工錢」、存檔後的確認工錢卡、派工訊息「附上議定工錢」、最近的回覆標題、新增排程的上次工錢提示、師傅通訊錄的上次工錢。
- 不包含：點工應付總額的同意（每天出工數會變，只同意單價）、明天提醒與兩週行程的「還沒講好工錢」快速填寫（仍只填包工；點工已視為講好，#296 已處理）。

## 設計方向
- 師傅連結：點工排程在出工卡片上方顯示「點工 每工 NT$ X」與「工錢我同意」，與包工的同一個區塊、同樣文案與狀態（已同意／單價改了請再確認）。
- 設計師排程列：點工的出工摘要上方顯示同意狀態 chip 與「LINE 確認工錢」按鈕。
- 文字一律寫「點工每工 NT$ X」。無新視覺元件，依 `docs/design.md` 師傅連結與表單規則。

## 文件整理
- 無需修正。

## 假設（重大決策，已照建議處理）
- **同意紀錄沿用同一組欄位**，多一個 `pay_acked_per_day` 記錄當初同意的是點工還是包工。金額相同但算法改了（包工 2,500 改成點工每工 2,500）也算「改過，請再確認」。理由：一列排程只有一種算法，不必另開表。
- **同意 API 多帶 `perDay`**：師傅按下時連同算法一起送，和目前排程不符回 409，避免設計師剛好切換算法時同意錯對象。
- **上次工錢**：取包工或點工中最近的一筆，標出是哪種。新增排程時只有「同工種且同算法」才帶入金額；算法不同只顯示提示「算法不同沒帶入」。切換包工／點工時重新判斷是否帶入。
- 「LINE 確認工錢」訊息：「…工錢講好 點工每工 NT$ 2,500，有問題再跟我說」；派工訊息：「工錢：點工每工 NT$ 2,500（已講好）」；最近的回覆：「水電點工每工 NT$ 2,500」。

## 技術設計
- schema：`ALTER TABLE crew_assignments ADD COLUMN IF NOT EXISTS pay_acked_per_day BOOLEAN NOT NULL DEFAULT FALSE`（附加在最後）。
- store：`CrewPayAck.PerDay`、`CrewPayAckInput.PerDay`；`AcknowledgeCrewPay` 依 `perDay` 比對 `day_rate` 或 `agreed_pay`；`CrewLastPay.PerDay`，`LastCrewAgreedPay` 與通訊錄上次工錢改用 `COALESCE(agreed_pay, day_rate)`。
- API：`POST /api/share/{token}/pay-ack` `{name, amount, perDay}`；師傅連結 `crew.labor.ack`；`crew.pay.ack`／`payAck`／`lastPays`／`last` 多 `perDay`。
- 前端：`lib/crewPay.ts` 加 `PayTerms`（`amount`、`perDay`）與 `payTermsOf`、`payTermsText`，`payAckState`、`designerPayAckLine`、`agreedPayMessage`、`lastPayHint`、`contactLastPayLine` 改吃算法；`AgreedPayConfirm`、`CrewPayAck`、`ScheduleTab`、`lib/schedule.ts` 跟著改。

## 步驟
1. [x] schema、store、API 與測試 — `schema.sql`、`crew_pay_ack.go`、`crew_last_pay.go`、`activity.go`、`share.go`、`crew_pay_ack_test.go`、`crew_repeat_pay_test.go`、`crew_contact_last_pay_test.go`
2. [x] 前端型別、inputs、lib 與測試 — `api/types.ts`、`api/inputs.ts`、`lib/crewPay.ts`、`lib/schedule.ts`
3. [x] 師傅連結與設計師排程列 — `share/CrewPayAck.tsx`、`AgreedPayConfirm.tsx`、`case/ScheduleTab.tsx`
4. [x] 文件 — README、plans README、本計畫

## 驗證方式
- 測試：上述 Go 測試、`frontend_contract_test.go`；`crewPay.test.ts`、`schedule.test.ts`、`CrewPayAck.test.tsx`、`ScheduleTab.test.tsx`。
- 指令：相關 go test／vitest、lint、typecheck、build＋size。

## 風險
- 舊的同意紀錄 `pay_acked_per_day` 預設 false，都是包工，正確。
