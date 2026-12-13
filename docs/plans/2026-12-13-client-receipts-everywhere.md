# 每一期付清後業主都能開收據、請款頁列出變更單加減

- 日期：2026-12-13
- 狀態：完成
- PR：自主開發 #212

## 目標
業主在進度頁點任何已收款的期數都能打開收據（包括設計師沒請款就直接記收款的期數）；請款連結頁的金額下方用跟進度頁一樣的字句列出本期含的變更單加減。

## 設計
- 寫入時建連結：`store.recordPayment`（`POST /api/payments/{id}/paid`、確認業主回報匯款、結算單匯款都經過這裡）每記一筆收款就 `ensureShareLink(SharePayment)`，已有有效連結就沿用，不另建。部分收款也建，因為收據連結（#100）本來就允許部分收款。
- 舊資料補連結：`schema.sql` 最後加一段 `INSERT ... SELECT`，替 `paid_amount > 0` 且**從沒有任何付款連結**（含已撤銷）的期數補一條連結。token 用兩個 `gen_random_uuid()` 組成 32 bytes 再轉 base64url（43 字元，與 Go `randomToken` 同格式）；`created_at` 用收款記錄時間。條件看「曾有連結」，所以設計師撤銷過的連結不會在每次啟動時被補回來；跑過一次後就不再插入，啟動成本是一次有索引的 `NOT EXISTS` 掃描。
- 不在 GET 補：GET 不寫資料。
- 前端：`changeOrderNotes` 從 `PaymentOverview` 移到 `lib/payments.ts`，加 `changeOrderDeltas` 依變更單編號加總 `adjustments`（加總為 0 不列）；`PaymentView` 改用這組字句（「含變更單 #1 減 NT$ 6,900」，超過三張合成一行），設計師端 `PaymentsTab` 仍用 `AdjustmentList`（含標題與正負號）。

## 驗證方式
- `TestProgressOpensReceiptForMilestonePaidWithoutRequest`、`TestPaidMilestonesBackfillReceiptLinksOnce`；更新 `TestReceiptLinkForMilestonePaidWithoutRequest`、`TestProgressShowsPaymentOverview`；`PaymentView.test.tsx` 新增案例；外洩總掃描照跑；wf-verify 全套。
