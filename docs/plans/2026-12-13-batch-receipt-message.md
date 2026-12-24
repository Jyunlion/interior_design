# 多期一次收款後傳合併收款確認、押金被扣直接提示記支出（自主開發 #216）

- 狀態：完成

## 目的

結算單匯款按「全部確認收款」後，設計師還要逐期按「傳收據給業主」傳好幾則 LINE；押金標記已退時少退，還要再找「記成支出」按鈕。讓收款與押金流程一次做完。

## 做法

- 後端 `POST /api/transfer-batches/{id}/record`（只限設計師）回應多帶 `receipts`：每期 `milestoneId`、`milestoneName`、`amount`、`paidOn`、`shareToken`（該期付款連結，PR 249 已確保入帳即有，這裡用 `ensureShareLink` 取回）。
- 前端 `TransferBatches` 把回應的收據放在上層狀態（批次卡片入帳後會消失），顯示確認狀態「已記 N 期收款，傳一則收款確認給業主」：`ShareActions` 的「傳到 LINE」、複製文字，「完成」收起。LINE 由使用者再點一次，不自動開視窗。
- 文字 `batchReceiptMessage`：問候、「「案名」以下 N 期共 NT$ X 已於 日期 收到：」（各期日期不同時寫「都已收到」）、每期「・名稱款 金額，收據：」加連結、「謝謝您！」。沿用 `receiptMessage` 的口吻。
- 押金：`RefundForm` 存好且實退少於押金時，該筆顯示「被扣 NT$x，記成支出？」，「記成支出」開啟 PR 250 的預填支出表單，「不用」略過；提示顯示時不重複出現一般的「記成支出」按鈕。
