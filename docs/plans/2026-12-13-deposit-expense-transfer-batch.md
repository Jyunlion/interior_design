# 押金被扣記成支出、結算單匯款一次確認

- 日期：2026-12-13
- 狀態：完成
- PR：自主開發 #211

## 目標
押金退還時被扣的錢一鍵記成這案的支出，毛利才準；業主從結算單回報一筆匯款、被分到多期時，帳務分頁可一次確認收款，收尾款少按幾次。

## 範圍
- 包含：押金「記成支出」（沿用支出表單、預填、可改後再存）、押金與支出連結防重複、結算單回報分組與「全部確認收款」、舊資料回填分組、備份還原與案件匯出。
- 不包含：自動記支出、請款連結回報的合併確認、批次確認時產生收據連結（仍可在各期開收據）。

## 設計
- 資料：`case_deposits.expense_id`（FK `case_expenses`，`ON DELETE SET NULL`，唯一索引）。刪掉支出自動解除連結；刪押金不刪支出。
- `payment_transfer_reports.batch_id`：結算單一次回報的所有列設成第一列的 id；請款連結的回報維持 NULL。schema 啟動時把舊資料同案、同回報時間／回報人／匯款日／末五碼／備註、超過一列者回填同一個 batch。
- API：`POST /api/deposits/{id}/expense`（body 同 `ExpenseInput`；押金需已退且有被扣、尚未連結，否則 409）回傳押金；`POST /api/transfer-batches/{id}/record` 在同一個交易內把該 batch 還沒處理、該期未結清的回報各記一筆收款（金額＝回報金額、收款日＝匯款日、付款方式匯款、末五碼照回報），回傳 `{recorded}`；全部處理過 409、不存在 404。
- 前端：`DepositsTab` 被扣的押金顯示「記成支出」，開 `ExpenseForm`（由 `ExpensesTab` 匯出）預填（`depositExpenseDraft`）；已連結顯示「已記成支出」徽章。`PaymentsTab` 最上方 `TransferBatches` 依 `batchId` 把兩期以上的待確認回報合成一張卡（各期名稱與金額、合計），「全部確認收款」先出確認框再送出；各期原本的「確認收款」照舊。

## 驗證方式
- `deposit_expense_test.go`、`transfer_batch_test.go`、`transfer_batch_migration_test.go`、備份還原 seed 加入兩種新欄位；前端 `DepositsTab`、`PaymentsTab`、`lib/deposits`、`lib/payments` 測試；分享外洩掃描照舊通過；wf-verify 全套。

## 風險
- 批次確認不檢查回報金額是否超過該期尚差（與逐筆確認相同，多收顯示溢收）。
