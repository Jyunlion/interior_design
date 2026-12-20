# 簽約前先排分期、分期比例維持約定

- 日期：2026-12-15
- 狀態：完成
- PR：自主開發 #258

## 目標
第 9 輪使用者測試（業主角色）：「要先簽名才知道分 3 期、第一期多少？」「不是說簽約付 30% 嗎？怎麼變 39%？」。讓設計師在報價確認前就能排分期、業主簽名前就看到；分期表比例維持約定、追加另外標；變更單寫明會併入哪一期。

## 範圍
- 包含：報價草稿／已送出時依報價金額排分期（沿用常用分期）；報價改價時分期照比例調整；報價、請款、進度連結與設計師帳務的分期表顯示約定比例並標追加減；變更單頁（設計師、業主）寫明併入或扣除的期別。
- 不包含：改變變更單併入規則本身、分期資料表結構。

## 設計方向
沿用既有卡片與 `muted` 說明列、`notice` 提示，不新增樣式（`docs/design.md`）。

## 文件整理
無。

## 技術設計
- 分期基準 `MilestoneSplitBase`（一個查詢）：有確認報價＝合約（確認報價＋已同意變更單，`basis=contract`）；否則＝最新報價金額（`basis=quote`）；沒報價＝0。`GET/PUT /api/cases/{id}/payments` 回傳 `splitBase`，`suggested` 改依它計算（`SuggestedPayments`，原 `DefaultPayments`/`contractTotal` 合併）。
- 報價草稿改價（`UpdateQuoteItems`）時，若案件沒有確認報價且工程款沒有任何一期請過款或收過款，各期依「新金額 ÷ 舊金額」等比例換算、四捨五入，尾數算在最後一期（`scaleAmounts`）。
- 約定比例：每期約定金額＝目前金額 − 該期變更單調整（`payment_adjustments`），比例＝約定金額 ÷ 各期約定金額合計；有追加減時顯示「30%：NT$ 108,900＋追加 NT$ 52,000」（前端 `agreedBreakdowns`），只由變更單組成的期別顯示「變更單追加 NT$ X」。
- 變更單 `billing`（`GetChangeOrder` 單筆、含分享連結）：草稿／已送出時預估——追加併入第一個還沒請款的期別、都請過就新增一期「追加 #N 標題」；減少從最後幾期依序扣；已同意時依 `payment_adjustments` 列出實際期別；退回、金額 0、沒分期不給。期別編號＝工程款依 position 排序的序號。

## 重大決策
- 報價改價時「金額型」分期也和比例型一樣等比例換算（系統只存金額，無從分辨；等比例能保住設計師排的比例）。
- 報價未確認時帳務頁不顯示請款按鈕與「該請款了」提示，也不顯示合約捲尺；後端自 #265 起也擋工程款請款（[block-billing-before-confirm](2026-12-15-block-billing-before-confirm.md)）。一旦有任一期請款或收款，分期就不再跟著報價變動。
- 變更單減少而各期都已請款時，寫「同意後這筆減少會在結算時扣除」（與既有結算單算法一致）；簽後已收超過結算工程總價時改寫多付金額（#387，見 [client-refund-record](2026-12-19-client-refund-record.md)）。

## 驗證方式
- 後端 `milestone_plan_test.go`（分期基準三種情況、改價跟著調整與請款後凍結、確認後新草稿不動分期、變更單追加／減少／已同意／全部請過的期別）；分享外洩掃描要求變更單連結含 `billing`。
- 前端 `changeOrderBilling.test.ts`、`moneyLineState.test.ts`、`InstallmentSchedule`、`PaymentOverview`、`PaymentsTab`、`ChangeOrderPage`、`SharePage` 測試；wf-verify 全套。
