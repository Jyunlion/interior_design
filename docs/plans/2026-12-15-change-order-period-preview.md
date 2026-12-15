# 變更單草稿即時顯示併入哪一期

自主開發 #266（設計師日常）。延續 #258：送出後的變更單會寫「同意後這筆追加會併入第 N 期請款」，但設計師在現場邊改項目邊估時看不到。

## 做法

- 後端新增 `GET /api/cases/{id}/change-order-billing-preview?amount=&title=&changeOrderId=`，回 `{ "billing": ChangeOrderBilling | null }`。
- 規則只有一份：`store/milestone_plan.go` 把原本草稿／已送出變更單的分期判斷抽成 `pendingBilling(milestones, total, newPeriodName)`，變更單本身的 `billing` 與預覽都走它。
- 新期名稱「追加 #N 標題」：帶 `changeOrderId`（須屬於該案件）用該單編號，否則用下一個編號；標題用編輯中的標題。
- `amount=0` 或案件沒有工程款分期 → `billing: null`；`amount` 不是整數、`changeOrderId` 格式錯 → 400；變更單不屬於該案件或案件不存在 → 404。
- 前端 `useChangeOrderBillingPreview`：草稿淨額或標題停止變動 400 ms 後查一次，句子沿用 `changeOrderBillingText`（狀態當作 `draft`），顯示在項目編輯器下方；淨額正負號改變時先隱藏舊句子，等新結果。

## 重大決策

- 選後端預覽端點而非前端自算：前端只載得到分期金額，判斷「沒請款的期」「從最後幾期往前扣」的規則已在後端，複製一份容易日後不一致。

## 測試

- 後端：`change_order_billing_preview_test.go`（追加、減少跨兩期、已全部請款新增一期／結算時扣、與存檔後 `billing` 相同、錯誤輸入、未登入）。
- 前端：hook 的延遲查詢與正負號切換、`ChangeOrderPage` 草稿顯示句子。
