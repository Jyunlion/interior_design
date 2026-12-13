# 業主端看懂變更單對款項與工期的影響

- 日期：2026-12-13
- 狀態：完成
- PR：自主開發 #204（使用者測試第 5 輪 #5～#7）

## 目標
業主在進度頁看得出哪一期因變更單加減了多少、已付的期數能點開收據；簽完或退回變更單後馬上知道已送出與新的預計完工日。

## 範圍
- 包含：進度頁款項每期列出「含變更單 #N 加／減 NT$ X」、已付期數連到收據、變更單連結決定後的頁首提示、時間與「同意／退回」之間補空格。
- 不包含：設計師端畫面、請款頁本身的變更單明細（已有 `AdjustmentList`）。

## 設計
- 後端 `share_money.go`：`shareMoneyLine.changeOrders` 由 `PaymentMilestone.Adjustments`（`payment_adjustments`，PR 21 起變更單同意時記錄）依變更單編號加總，只帶編號與金額，不帶成本；加總為 0 的不列。已付期數帶 `token`（`ListPayments` 已只回傳現有的付款連結）。
- 前端 `PaymentOverview`：三張以內每張一行，超過三張合成一行「含變更單 #3、#4、#5、#6 合計減 NT$ X」；已付且有連結的期數可點，提示文字「查看收據」。
- `ChangeOrderView`：本次在頁面上同意或退回後，區塊最上方顯示綠色提示「已送出，設計師會收到通知」，同意且有增加工期時加一行「預計完工日改為 M/D（週）」，用回傳的 `case.finishOn`（後端同意時已延後）；並捲到區塊頂端。

## 假設
- 已付但從沒請款也沒產生收據連結的期數不在 GET 時自動建立連結（GET 不寫資料）；後來由 #212 改成記收款時就建立連結，見 [client-receipts-everywhere](2026-12-13-client-receipts-everywhere.md)。

## 驗證方式
- `TestShareMoneyShowsChangeOrderDeltasAndReceiptLinks`；`PaymentOverview.test.tsx`、`ProgressDocuments.test.tsx` 新增案例；wf-verify 全套。
