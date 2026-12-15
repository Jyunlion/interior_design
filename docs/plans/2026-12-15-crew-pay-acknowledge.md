# 工錢確認常駐與師傅「工錢我同意」（自主開發 #279）

- 日期：2026-12-15
- 狀態：完成
- 來源：第 10 輪使用者測試；接 #245 [crew-agreed-pay](2026-12-15-crew-agreed-pay.md)、#267 [crew-pay-inline-line](2026-12-15-crew-pay-inline-line.md)、#272 [crew-pay-form-line](2026-12-15-crew-pay-form-line.md)、#274 [crew-dispatch-pay-overdue](2026-12-15-crew-dispatch-pay-overdue.md)

## 目標
「LINE 給師傅確認工錢」只在剛存好時出現一次，師傅端工錢藏在收起的「請款」裡且沒有同意按鈕，事後吵起來沒有憑據。

## 做法
- 案件「工班排程」每一列有議定工錢時常駐小按鈕「LINE 確認工錢」，點了展開既有 `AgreedPayConfirm`（含「產生連結並附上」），按「完成」收起。
- `crew_assignments` 新增 `pay_acked_at`、`pay_acked_by`、`pay_acked_amount`；師傅連結 `POST /api/share/{token}/pay-ack {name, amount}` 記下同意的時間、姓名與金額。
- 送出的 `amount` 必須等於目前議定工錢，否則 409「工錢剛改過，請重新整理後再確認」；沒有議定工錢也是 409。
- 師傅連結在進場資訊下方顯示「議定工錢 NT$ X」與「工錢我同意」（`ConfirmForm`，姓名帶入上次同意者／確認進場者／排程師傅名）；已同意顯示「✓ 名字 M/D 已同意這個工錢」。
- 同意紀錄不在改金額時刪除：金額不同就視為未同意，師傅看到「工錢已改為 X，請再確認（之前同意的是 Y）」，設計師排程列標「工錢改過，師傅 M/D 同意的是 Y，待再確認」；金額相同標「師傅已同意 M/D」。
- 最近回覆新增 `crew_pay_ack`：「阿明 同意 水電工錢 NT$ 65,000」，連到排程分頁。

## 假設（重大決策）
- 金額改回與師傅同意過的相同時，視為已同意（同意的就是這個金額）。
- 同意只存最後一次，不保留歷次紀錄；最近回覆在 14 天內仍可看到。
- 業主連結看不到議定工錢與同意紀錄（`payAck` 列入 leak sweep 共同禁用欄位，同意者姓名加 canary）。

## 驗證方式
- `crew_pay_ack_test.go`：沒工錢 409、姓名必填、金額不符 409、同意後師傅與設計師都看到、最近回覆、改金額後保留舊紀錄可比較並可再同意、業主連結不能用。
- `share_leak_sweep_test.go`、`backup_restore_test.go`：新欄位不外洩、備份還原含同意紀錄。
- `CrewPayAck.test.tsx`、`ScheduleTab.test.tsx`、`RecentActivity.test.tsx`。
