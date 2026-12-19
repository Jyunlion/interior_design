# 支出進項發票與期別應納稅額（#299）

- 日期：2026-12-19
- 狀態：完成
- PR：[#351](https://github.com/Jyunlion/interior_design/pull/351)

## 目標
營業稅期別報表（#294）只算銷項。有統編的設計師報 401 還要扣掉進項稅額（建材行、工班開給工作室的發票），目前支出沒有地方記發票號碼，只能翻收據照片手算。

## 範圍
- 包含：支出表單加選填「進項發票號碼」（工作室勾「我會開立發票」時才出現；已填過的支出一律顯示）；支出明細顯示號碼；營業稅期別頁新增「進項發票」區塊（日期、案件、付款對象、發票號碼、含稅、未稅、稅額與合計）與「本期銷項稅額 − 進項稅額 = 估計應納（或留抵）」；CSV 在銷項後另起一段進項明細與估計應納列。
- 不包含：電子發票載具匯入、零稅率／免稅、一筆支出多張發票、不可扣抵進項（交際費等）的分類。

## 設計方向
- 表單欄位放在「收據／發票」照片下方；離開欄位時合格號碼自動轉成 `AB-12345678`。格式必須是 2 個英文字母加 8 個數字（#308 起，前後端都擋）：去掉空白與連字號、轉大寫（全形也接受）後不符就在欄位下方顯示「進項發票號碼要是 2 個英文字母加 8 個數字，例如 AB-12345678」並擋送出，後端回 400 同一句。說明文字：「有拿到開給工作室統編的發票才填，營業稅期別會算成可扣抵的進項」。
- 期別頁沿用 `report-table`、`report-section`、`report-summary`，不新增 CSS 類別。合計區加「進項稅額」與「估計應納」或「估計留抵」；進項區塊在銷項區塊之後、「還沒開發票」之前。
- 空狀態：該期沒有進項發票時顯示「這一期沒有填了進項發票號碼的支出。」，估計應納仍顯示（等於銷項稅額）。
- 保留「僅供申報參考」提示，並加註進項以支出日期歸期。

## 文件整理
- 無（`docs/plans/2026-12-19-tax-period-report.md` 與程式碼相符）。

## 假設與決策
- **一個欄位就好**：有號碼即視為可扣抵進項；不另加「可扣抵」勾選。不可扣抵的（例如沒寫統編的發票）就不填號碼，說明文字寫清楚。少一個勾選比較符合現場快速輸入。
- **進項以支出日期（`spent_on`）歸期**，不用付款日。月報的支出是現金基礎（依付款日），但進項稅額依發票日期申報、與是否已付款無關；支出日期就是拿到發票那天，最接近發票日期。所以「還沒付」但已拿到發票的支出也會算進來。畫面與 CSV 標題寫「支出日」。
- **代墊支出也算**：發票開工作室統編才會填號碼，填了就算進項；列上標「代墊」讓設計師自己判斷。
- **未稅與稅額**沿用 `domain.SplitTaxIncluded`（每筆各自四捨五入，未稅＋稅額＝含稅），合計是各筆加總。
- **估計應納 = 銷項稅額合計 − 進項稅額合計**；負數顯示為「估計留抵」與絕對值。
- 號碼用專屬的 `normalizeInputInvoiceNo`（#308）：進項一定是統一發票，格式不符就拒絕。收款的發票／收據號碼（#98）維持寬鬆（`normalizeReceiptNo`，最多 30 字），因為那個欄位也填收據號碼、沒開發票的工作室也會用。工作室沒開發票時後端仍接受並保存（後端不看開關）。

## 技術設計
- schema：`ALTER TABLE case_expenses ADD COLUMN IF NOT EXISTS invoice_no TEXT NOT NULL DEFAULT ''`（附加在 `schema.sql` 結尾；備份是整表傾印，不需改）。
- `store.ExpenseInput` 加 `InvoiceNo string json:"invoiceNo"`；`normalized()` 呼叫 `normalizeReceiptNo`；insert／update／scan 帶上欄位。押金、師傅請款建立的支出預設空白。
- `store.TaxPeriodReport` 加 `Inputs []TaxPeriodInput`（`expenseId, caseId, caseName, spentOn, payee, invoiceNo, advance, amount, net, tax`）、`InputTotals TaxPeriodTotals`、`EstimatedTax int64`（銷項稅額 − 進項稅額）。查詢 `TRIM(invoice_no) <> '' AND spent_on` 介於期別起訖，依 `spent_on, id` 排序。
- CSV：銷項合計後空一列，接「進項」標題列、欄位「支出日、案件、付款對象、發票號碼、含稅金額、未稅金額、稅額」、明細、合計，再空一列寫「估計應納」或「估計留抵」與金額。文字欄位經 `spreadsheetSafe`。
- 前端：`types.ts`（`ExpenseInput.invoiceNo`、`TaxPeriodReport` 新欄位）、`inputs.ts` 欄位清單、`receiptNo.ts` 匯出 `useIssuesInvoices`、`ExpensesTab.tsx` 表單與明細、`deposits.ts` 預設值、`TaxPeriodPage.tsx` 進項區塊與估計應納。

## 步驟
1. [x] schema、store 欄位與正規化、測試 — `schema.sql`、`expenses.go`、`httpapi/expense_invoice_test.go`
2. [x] 期別報表進項、估計應納、CSV 與測試 — `store/tax_period.go`、`httpapi/tax_period.go`、`httpapi/tax_period_test.go`
3. [x] 前端表單、明細、期別頁與測試 — `frontend/src/...`
4. [x] 文件：README 功能、計畫索引

## 驗證方式
- 測試：`httpapi` 支出發票號碼正規化與過長 400；期別報表只列有號碼、依支出日歸期（含未付、代墊）、合計與估計應納／留抵、CSV 進項段；`ExpensesTab.test.tsx`（開關開啟才出現欄位、送出正規化號碼）；`TaxPeriodPage.test.tsx`（進項表格、估計留抵）。
- 指令：wf-verify 相關測試、lint、typecheck、build、size。

## 風險
- 支出日期和發票日期不同時（先付訂金後拿發票），歸期可能和實際申報不同；畫面已註明以實際發票為準。
- 進項發票有限期內（10 年內）可延後扣抵，本報表只按支出日歸期，不處理延後申報。
