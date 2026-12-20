# 溢收待退提示與已收扣掉退款（#386）

- 日期：2026-12-20
- 狀態：完成
- PR：見 PR 說明

## 目標
第 17 輪使用者測試：減價變更單後已收超過合約，只有點進結算單才看得到溢收；全數退款後案件頁仍顯示退款前的已收，和收支頁（退款當負的收入）對不起來。讓設計師在首頁、案件卡、案件頁與收支頁就看到「溢收 NT$ N 待退」，案件頁的「已收」扣掉已退款。

## 範圍
- 包含：
  - 案件摘要（`CaseSummary`）加 `refundedTotal`（已退款合計）與 `overpaymentDue`（尚未退的溢收），未封存與封存清單、單一案件都算。
  - 新 API `GET /api/overpayments`：所有案件（含封存）還沒退的溢收，`{ total, items: [{ caseId, caseName, amount, archived }] }`。
  - 首頁「今天要做的事」：「溢收待退 N 案」（明細：案名・共 NT$ X），一案時連到該案結算單的退款卡（`/cases/{id}/settlement#client-refunds`），多案時連到收支頁「溢收待退」區（`/money#overpayments`）；排在「可以請款」之後。
  - 案件卡旗標「溢收 NT$ N 待退」（需要處理）。
  - 案件頁頁首：「已收」皮尺用扣掉退款後的金額，有退款時下方註明「已收已扣掉退給業主的 NT$ Y」；還有溢收時顯示「溢收 NT$ N 待退」與「記錄退款」鈕。帳務分頁的皮尺與支出分頁的「業主已付」同樣扣掉退款。
  - 收支頁新增「溢收待退」區（在押金待退之前），逐案列金額，封存案件標「已封存」。
  - 結算單頁退款卡加錨點 `client-refunds`，從提示點進來會捲到卡片。
- 不包含：業主分享頁（進度連結、同業參考）的已收金額；設計費、代墊款的溢收。

## 設計方向
- 沿用既有元件：首頁待辦列、`badge--attention` 案件旗標、`notice notice--action`（文字＋小按鈕 ≥ 44px）、收支頁的 `group__link` 清單（同押金待退）；不新增 CSS（見 [design.md](../design.md) 使用體驗）。
- 錨點捲動沿用材料下訂的寫法（`useLocation().hash` + `scrollIntoView`）。

## 文件整理
- 無（[client-refund-record](2026-12-19-client-refund-record.md) 與程式碼相符）。

## 假設與決策
- **已收顯示淨額**：案件頁、案件卡、帳務與支出分頁的「已收／業主已付」一律是「已收 − 已退款」，和收支頁把退款當負的收入一致；退款金額另以一行小字註明，不另開「已退」欄。`paidTotal` 欄位本身不改（業主分享頁與其他報表沿用），前端用 `netReceived` 計算。
- **同一條規則**：溢收待退沿用退款功能的 `domain.RefundableAmount(結算餘額, 已退款)`；`caseRefundStates` 批次算（`computeSettlements` 4 次＋退款合計 1 次），案件清單、`openOverpayments`（現金流、年底檢查、新 API）共用，不重寫計算。
- **封存與已驗收案件**：錢還欠業主，退完之前都提示；首頁資料改從 `GET /api/overpayments` 取，才包含封存案件（首頁案件清單只有未封存案件）。
- **查詢預算**：案件清單固定多 5 次查詢，不隨案件數增加；首頁查詢數測試加入 `/api/overpayments`。

## 技術設計
- `store/client_refunds.go`：`caseRefundStates`、`withRefunds`（掛在 `queryCasesWithSummary`，封存清單也跑）、`OpenOverpayments`；`OpenOverpayment` 加 `archived`。
- `httpapi/settlements.go`：`GET /api/overpayments`（設計師登入）。
- 前端：`lib/settlement.ts`（`netReceived`、`refundedNote`、`overpaymentLabel`、`clientRefundsPath`）、`lib/todayTasks.ts`（`overpayments` 任務）、`lib/attention.ts`（旗標）、`components/case/CaseRefundLine.tsx`、`ReceivablesPage` 溢收待退區、`ClientRefunds` 錨點。

## 步驟
1. [x] store、API 與測試（含查詢預算）
2. [x] 首頁待辦、案件卡、案件頁、收支頁與測試
3. [x] e2e 退款流程加案件頁提示與淨額
4. [x] 文件：README 功能、計畫

## 驗證方式
- 測試：`httpapi/overpayment_alerts_test.go`（部分退款、封存仍顯示、全數退款歸零、未登入 401、清單與 `/api/overpayments` 查詢數不隨案件增加）、`home_query_count_test.go`；`todayTasks.test.ts`、`attention.test.ts`、`settlement.test.ts`、`CaseRefundLine.test.tsx`、`CaseListPage.test.tsx`、`ReceivablesPage.test.tsx`、`ClientRefunds.test.tsx`；`e2e/client-refund.spec.ts`。
- 指令：wf-verify 相關測試、golangci-lint、typecheck、lint、build、size。

## 風險
- 退款後又刪掉減價變更單時業主反而欠款：溢收待退歸零，已收淨額低於合約，照一般待收處理。
