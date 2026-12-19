# 年度收支總表（#304）

- 日期：2026-12-19
- 狀態：完成
- PR：[#355](https://github.com/Jyunlion/interior_design/pull/355)

## 目標
年底報稅或和記帳士對帳時，設計師要把 12 份月報加起來。新增一頁年度收支總表：每月收款、已付支出、現金毛利，全年合計、付款方式小計，以及全年有金流的各案合約、本年收款、本年已付支出、本年現金毛利，可列印與下載 CSV。

## 範圍
- 包含：收支頁「匯出給會計」加入口「年度收支總表」；新頁 `/money/year?year=YYYY`；年度選單；12 個月表格與全年合計（含代墊款收回、幫業主代墊附註）；收款依付款方式小計；各案表格；下載 CSV（UTF-8 BOM，兩個表格）；列印／存 PDF。
- 不包含：報稅表單、折舊、應收與未付（年度表只看實際金流）。

## 設計方向
- 沿用月報頁的 `report`、`report-summary`、`report-table`、`report-section` 樣式、`StudioHeader` 版頭與 `PageHeader` 的「列印／存 PDF」按鈕；不新增 CSS 類別。
- 年度用 `<select>`（44px 高）列今年起往前 5 年；網址帶 `?year=`，重新整理或返回仍停在同一年。
- 月份表在 390／360 寬下四欄（月份、收款、已付支出、現金毛利），數字靠右；負的現金毛利用 `text-danger`。今年尚未到的月份不列。
- 狀態：載入中不顯示表格；錯誤 `ErrorText`；整年沒有收款或支出時，各案表顯示空狀態文字，月份表照列 0。

## 文件整理
- 無（月報計畫與程式碼相符）。

## 假設與決策
- **規則與月報完全相同**：月份用台北時區；收款依收款日；支出只算已付、依付款日；年度合計 = 12 份月報的收款、支出、淨收、代墊款收回、幫業主代墊、付款方式小計相加（有測試比對）。月報的「支出」包含幫業主代墊、「收款」包含代墊款收回，年度表一樣，另以附註列出兩者，現金毛利 = 收款 − 已付支出，與月報「本月淨收」相同。
- **預設年度**：台北今天所在年度；1 月時預設去年（年初對帳通常是對去年，且 1 月資料很少），不用先查資料再決定。
- **各案範圍**：本年有收款或已付支出的案件（含已封存），依案件 id 排序；合約金額（含稅）= 最新已確認報價 `total` + 已核准變更單 `total`，與 #293 及月報驗收案件相同；沒有已確認報價時為 0。
- 未來年度回 400；年份須在 2000–2100。
- **查詢數固定**：讀工作室資料、整年收款、整年已付支出、各案合約各一次，共 4 次，與月份數、案件數無關；測試設預算。

## 技術設計
- `store.AnnualSummary(ctx, year string)`：重用 `reportCollections`、`reportPaidExpenses` 查整年，在記憶體依 `paidOn` 前 7 碼分月；合約一次查 `cases.id = ANY(?)`。
- 回應 `{ year, from, to, asOf, studio, months: [{ month, received, spent, net, advanceIn, advanceOut }], received, spent, net, advanceIn, advanceOut, receivedByMethod, cases: [{ caseId, caseName, contractTotal, received, spent, net }] }`。
- API（設計師登入）：`GET /api/reports/annual?year=YYYY`、`GET /api/reports/annual.csv?year=YYYY`（`annual-YYYY.csv`；月份表＋合計、代墊附註、付款方式小計、各案表＋合計；文字欄位經 `spreadsheetSafe`）。
- 前端：月報版頭抽成 `components/ReportStudioHeader.tsx` 兩頁共用；`pages/AnnualSummaryPage.tsx`、`lib/annualSummary.ts`（預設年度、年度選單）、路由、收支頁入口、`api/client.ts`／`types.ts`。沒有新的寫入型別，`inputs.ts` 不變。不新增資料表。

## 步驟
1. [x] store 與測試（與 12 份月報相等、查詢數預算）
2. [x] handler、CSV、路由與測試
3. [x] 前端工具、頁面、入口與測試
4. [x] 文件：README 功能、計畫索引

## 驗證方式
- 測試：`httpapi/annual_summary_test.go`（月份分界含台北跨日、只算已付、合計等於 12 份月報、各案合約含稅、CSV、400／401、查詢數）、`lib/annualSummary.test.ts`、`AnnualSummaryPage.test.tsx`、`ReceivablesPage.test.tsx` 入口。
- 指令：wf-verify 相關測試、lint、typecheck、build、size。

## 風險
- 案件很多年時整年收款與支出一次讀進記憶體；單一設計師一年筆數在數千以內，可接受。
