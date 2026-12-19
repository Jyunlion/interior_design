# 師傅與廠商年度付款彙總（#312）

- 日期：2026-12-19
- 狀態：完成
- PR：[#364](https://github.com/Jyunlion/interior_design/pull/364)

## 目標
每年 1 月要開各類所得扣繳／免扣繳憑單、和記帳士對帳時，設計師要翻整年支出才知道付給每位師傅多少。新增一頁依付款對象彙總全年已付金額、筆數、單筆超過 2 萬的次數，可展開明細並下載 CSV。

## 範圍
- 包含：新頁 `/money/payees?year=YYYY`；收支頁「匯出給會計」與年度收支總表各加一個入口；年度選單；每個付款對象一列（師傅依通訊錄合併別名）；點一列展開該對象的支出明細；下載 CSV（UTF-8 BOM）；頁面附註「僅供準備扣繳憑單參考，所得類別與扣繳請洽記帳士」。
- 不包含：扣繳稅額或補充保費計算、電子申報、身分證字號與地址（不存）。

## 設計方向
- 沿用年度收支總表的 `report` 版頭（`ReportStudioHeader`）、`report-summary`、年度 `<select>`（44px）與「列印／存 PDF」；付款對象清單用既有 `.group` + `.list__button`（≥ 56px）手風琴（`aria-expanded`），展開後是 `report-table` 明細（日期、案件・備註、金額）。不新增 CSS 類別。
- 每列：左側名稱（師傅另以 muted 列出合併的其他寫法與工種）、右側已付總額與「N 筆」；有單筆超過 2 萬時加中性 `badge`「單筆超過 2 萬 ×N」，不用警示色。
- 狀態：載入中不顯示；錯誤 `ErrorText`；整年沒有已付支出時顯示空狀態文字。

## 文件整理
- 無（年度收支總表計畫與程式碼相符）。

## 假設與決策
- **金額規則與年度收支總表相同**：只算已付、依付款日落在台北年度；全部付款對象合計 = 年度收支總表「全年已付支出」（有測試比對）。
- **代墊照樣計入、另列「其中代墊」**：年度收支總表的已付支出含幫業主代墊，為了兩頁總額一致不排除；代墊多半是代買材料、不是付給對方的所得，另欄列出方便記帳士扣除。
- **合併規則**：付款對象與通訊錄師傅本名或別名完全相同就併到該師傅（與 #115／#174 一致）；本名比別名優先，多位師傅同名時取 id 最小者；其他依付款對象原字併列（付款對象為必填，不會空白）。
- **門檻 NT$20,010**：依需求以單筆 ≥ 20,010 計次（執行業務所得扣繳起扣點），文案只寫中性的「單筆超過 2 萬」，不算扣繳或補充保費。
- **工種**：依支出記錄的工種去重（依出現順序）；師傅沒有記工種時用通訊錄工種。
- **排序**：已付總額由大到小，同額依名稱。
- **查詢數固定**：讀工作室、讀通訊錄、讀整年已付支出各一次，共 3 次；測試設預算。
- 明細隨彙總一起回傳（單一設計師一年數千筆以內），點開不再發請求。

## 技術設計
- `store.PayeeAnnual(ctx, year)`：重用 `ParseAnnualYear`；`SELECT ... FROM case_expenses e JOIN cases c` 篩選與 `reportPaidExpenses` 相同，多帶 `e.note`；在記憶體依師傅本名／別名對照表分組。
- 回應 `{ year, from, to, asOf, studio, largeThreshold, paid, count, largeCount, advance, payees: [{ key, crewId, name, aliases, trades, paid, count, largeCount, advance, expenses: [{ expenseId, caseId, caseName, paidOn, payee, trade, note, amount, advance }] }] }`。
- API（設計師登入）：`GET /api/reports/payees?year=YYYY`、`GET /api/reports/payees.csv?year=YYYY`（`payees-YYYY.csv`；彙總表＋合計，空一列後明細表；文字欄位經 `spreadsheetSafe`）。
- 前端：`pages/PayeeAnnualPage.tsx`、路由、`api/client.ts`／`types.ts`、收支頁與年度總表入口。沒有寫入型別，`inputs.ts` 不變；不新增資料表。

## 步驟
1. [x] store、handler、CSV、路由與測試（合併別名、只算已付、台北跨年、門檻、代墊、合計等於年度總表、查詢數）
2. [x] 前端頁面、入口與測試
3. [x] 文件：README 功能

## 驗證方式
- 測試：`httpapi/payee_annual_test.go`、`PayeeAnnualPage.test.tsx`、`ReceivablesPage.test.tsx`／`AnnualSummaryPage.test.tsx` 入口。
- 指令：wf-verify 相關測試、lint、typecheck、build、size。

## 風險
- 付款對象寫法不一（例如「陳師傅」與「陳大明」）而未設別名時會分成兩列；頁面提示到師傅頁加別名即可合併。
