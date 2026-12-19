# 營業稅期別報表（#294）

- 日期：2026-12-19
- 狀態：完成
- PR：[#347](https://github.com/Jyunlion/interior_design/pull/347)

## 目標
有開發票的設計師每兩個月報一次 401。收款紀錄已有發票號碼（#98）、「不用開發票」（#226）與未開發票追蹤（#261），報價也能含 5% 營業稅（#293），但沒有地方依申報期別一次算出已開發票的銷售額與稅額。

## 範圍
- 包含：收支頁「匯出給會計」區塊加入口「營業稅期別」（只在工作室勾「我會開立發票」時出現）；新頁 `/money/tax` 選兩個月一期，列出該期有發票號碼的收款（收款日、案件・款項、發票號碼、含稅、未稅、稅額）與合計；另列該期還沒開發票（號碼空白、未標不用開）的筆數與金額，連到收支頁「還沒開發票」清單；下載該期 CSV（UTF-8 BOM）；畫面註明「僅供申報參考，以實際開立發票為準」。
- 不包含：電子發票串接、401 表單產生、進項稅額（支出）。

## 設計方向
- 沿用月報頁（`MonthlyReportPage`）的 `report-table`、`report-section`、`section-title` 樣式與 `PageHeader backTo="/money"`；不新增 CSS 類別（見 `docs/design.md` 使用體驗）。
- 期別用 `<select>`（44px 高），列近兩年的期別，進行中那期標「（進行中）」；預設最近一個已結束的期別（台北日期）。選擇後寫進網址 `?period=YYYY-MM`（期別起始月，奇數月），重新整理或返回仍停在同一期。
- 狀態：載入中不顯示表格；錯誤顯示 `ErrorText`；該期沒有已開發票收款時顯示空狀態文字；全部開好發票時「還沒開發票」區塊顯示已完成文字。
- 工作室沒勾「我會開立發票」時：收支頁不出現入口；直接打開網址則提示到工作室資料開啟，不顯示報表。

## 文件整理
- 無（`README.md` 收支項目與 `docs/plans/2026-12-15-uninvoiced-payments.md` 與程式碼相符）。

## 假設與決策
- **期別日期用收款日**（`milestone_payments.paid_at`，台北時區）。目前沒有發票開立日期欄位，收款日是最接近的日期；畫面與 CSV 標題寫「收款日」，並提示以實際開立發票為準。
- **未稅與稅額的算法**：每筆收款各自算，`未稅 = round(含稅 × 100 ÷ 105)`（四捨五入到元，與 `domain.Tax` 同一個 `roundDiv`），`稅額 = 含稅 − 未稅`，所以未稅＋稅額永遠等於含稅。合計是各筆加總，與 CSV 一致。
- **所有有發票號碼的收款都算**（工程款、設計費、代墊款收回），與「還沒開發票」清單的範圍一致；代墊款收回在列上標註，讓設計師自己判斷。
- **不看報價是否含稅**：有開發票就視為含稅金額（報 401 的銷售額本來就由發票決定）。
- 期別以起始月表示（`2026-11` = 11–12 月）；偶數月或格式錯回 400。
- 後端不看「我會開立發票」開關（與 `uninvoiced-payments` 相同），回應帶 `issuesInvoices` 讓前端決定是否顯示。
- 「還沒開發票」連結到 `/money#uninvoiced`，收支頁載入後捲到該區塊。

## 技術設計
- `domain.SplitTaxIncluded(amount int64) (net, tax int64)`：5% 含稅拆未稅與稅額。
- `store.ParseTaxPeriod(period string) (time.Time, error)`；`store.TaxPeriodReport(ctx, start)` 一次查詢該期所有收款（`paid_at` 介於期別起訖），依收款日、id 排序，分成有號碼列（含 `net`、`tax`）與未開發票計數；另讀 `studio_profile.issues_invoices`。
- API（設計師登入）：
  - `GET /api/reports/tax-period?period=YYYY-MM` →
    `{ period, from, to, issuesInvoices, invoiced: [{ paymentId, caseId, caseName, name, kind, paidOn, receiptNo, amount, net, tax }], totals: { count, amount, net, tax }, uninvoicedCount, uninvoicedTotal }`（`from`、`to` 是期別第一天與最後一天，`YYYY-MM-DD`）
  - `GET /api/reports/tax-period.csv?period=YYYY-MM` → `tax-period-YYYY-MM.csv`，欄位「收款日、案件、款項、發票號碼、含稅金額、未稅金額、稅額」，最後一列「合計」；文字欄位經 `spreadsheetSafe`。
- 前端：`lib/taxPeriod.ts`（期別清單、預設期別、標題）、`pages/TaxPeriodPage.tsx`、`App.tsx` 路由、`ReceivablesPage` 入口與 `#uninvoiced` 捲動、`api/client.ts`／`types.ts`。沒有新的寫入型別，`inputs.ts` 不變。
- 不新增資料表或欄位。

## 步驟
1. [x] `domain.SplitTaxIncluded` 與測試 — `backend/internal/domain/tax.go`
2. [x] store 查詢、handler、CSV、路由與測試 — `backend/internal/store/tax_period.go`、`backend/internal/httpapi/tax_period.go`、`designer.go`
3. [x] 前端期別工具、頁面、路由、收支頁入口與測試 — `frontend/src/...`
4. [x] 文件：README 功能、計畫索引

## 驗證方式
- 測試：`domain/tax_test.go`、`httpapi/tax_period_test.go`（期別界線含台北跨日、只列有號碼、不用開不算未開、合計、CSV、400／401）、`lib/taxPeriod.test.ts`、`TaxPeriodPage.test.tsx`、`ReceivablesPage.test.tsx`（入口只在開關開啟時出現）
- 指令：wf-verify 相關測試、lint、typecheck、build、size

## 風險
- 收款日與發票開立日不同時（先開發票後收款或跨期），期別可能和實際申報不同；畫面已註明以實際發票為準。
- 一筆收款填多張發票號碼時，只能整筆計算。
