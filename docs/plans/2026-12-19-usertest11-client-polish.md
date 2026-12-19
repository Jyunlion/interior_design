# 第 11 輪使用者測試小修：圖面確認、自備品逾期、進項發票格式

- 日期：2026-12-19
- 狀態：完成
- 需求：#308

## 目標
第 11 輪模擬使用者測試（`/tmp/usertest11/` 截圖 14、15、30、35）提出的三個小問題：圖面列上兩個「傳到 LINE」分不清；業主確認頁只看到「開啟原圖」；過期的業主自備品在設計師端仍寫「3 天內要送到」；進項發票號碼 `AB-1234567`（少一碼）被當成可扣抵進項存下來。

## 範圍
- 包含：
  - 圖面（#295）：設計師端列上按鈕改成「傳檔案連結」（灰色），檔案連結與簽名確認連結各自的標題與 LINE 按鈕文字不同（「LINE 傳檔案連結」／「LINE 傳確認連結」）；業主確認頁圖片預覽移進卡片、可點放大，PDF 給「開啟 PDF 圖面」與說明；簽名提示依檔案類型改寫。
  - 自備品（#297）：設計師端列上已過期的項目寫「12/18（五）前送到・已逾期 N 天」；提醒框分成「冰箱已逾期 1 天，還沒送到工地。」與「N 項自備品 3 天內要送到工地」；LINE 提醒在過期項目後加「（已過期限）」、開頭改「已到或快到」。
  - 進項發票（#299）：前後端驗證格式（2 個英文字母 + 8 個數字），去空白與連字號、轉大寫、全形轉半形後存成 `AB-12345678`；不符時欄位下方錯誤、擋送出，後端回 400 與同一句 zh-TW 訊息。
- 不包含：PDF 第一頁內嵌預覽；收款發票／收據號碼（#98）的驗證；已存的不合格進項號碼的批次清理。

## 設計方向
- 依 [docs/design.md](../design.md) 使用體驗：錯誤寫在欄位正下方（`useFieldError`，紅框＋`aria-invalid`，捲到畫面並聚焦），送出時檢查，不在離開欄位時跳錯誤搶焦點；合格號碼離開欄位就自動整理格式。
- 圖面列只留一個綠色 LINE 動作的來源：檔案連結按鈕改成灰色次要按鈕，綠色只出現在產生後的分享卡；兩張分享卡標題開頭分別是「檔案連結：」與「簽名確認連結：」。
- 業主確認頁的圖片限制最高 70vh（`object-fit: contain`），直式平面圖不會把簽名區推得太遠。

## 文件整理
- 無（三份相關計畫的規則與程式碼相符，本次直接更新其中規則）。

## 假設與決策
- **PDF 不做內嵌預覽**：LINE 內建瀏覽器（尤其 Android）的 `<iframe>`／`<object>` 多半不顯示 PDF，用 pdf.js 會超過 250 kB 入口預算、後端轉圖要另加相依套件；維持明確的開啟按鈕並說明「看完回到這頁簽名」。
- **收款發票號碼維持寬鬆**：收款欄位（#98）同時記收據號碼，且沒有統編的工作室也會填，語意不同；進項欄位填了就算可扣抵進項，只可能是統一發票，因此只對進項嚴格驗證。前端另寫 `parseInputInvoiceNo`，後端 `normalizeInputInvoiceNo`，不改 `normalizeReceiptNo`。
- 已存的不合格進項號碼不自動清掉；下次編輯那筆支出時會被要求改正或清空。
- 「已逾期 N 天」以台北日期計算，期限當天不算逾期（與既有 `clientItemOverdue` 一致）。

## 技術設計
- 後端：`store/input_invoice.go` `normalizeInputInvoiceNo`（`ExpenseInput.normalized()` 使用）；`httpapi/helpers.go` 新增錯誤訊息對照。不改 schema、API 欄位。
- 前端：`ShareActions` 加選填 `lineLabel`；`DocumentsTab.tsx`、`DrawingApprovalView.tsx`；`lib/clientItems.ts` 新增 `clientItemOverdueDays`、`clientItemDeadlineText`、`clientItemsDueSummary`，`clientItemsReminder` 加選填 `today`；`lib/receiptNo.ts` 新增 `parseInputInvoiceNo`、`inputInvoiceError`；`ExpensesTab.tsx` 改用 `useFieldError`；`index.css` 結尾加 `.document-preview-link`。

## 步驟
1. [x] 進項發票號碼前後端驗證與測試 — `backend/internal/store/input_invoice*.go`、`httpapi/expense_invoice_test.go`、`frontend/src/lib/receiptNo*`、`ExpensesTab*`
2. [x] 自備品逾期天數與測試 — `frontend/src/lib/clientItems*`、`CaseClientItems*`
3. [x] 圖面連結命名、業主確認頁預覽與測試 — `ShareActions.tsx`、`DocumentsTab*`、`DrawingApprovalView*`、`index.css`
4. [x] 文件：三份相關計畫規則、本計畫

## 驗證方式
- 測試：`go test ./internal/store -run TestNormalizeInputInvoiceNo`、`./internal/httpapi -run 'Expense|TaxPeriod'`；vitest `receiptNo`、`ExpensesTab`、`clientItems`、`CaseClientItems`、`DocumentsTab`、`DrawingApprovalView`。
- 指令：lint、typecheck、`npm run build && npm run size`、`golangci-lint run ./...`。

## 風險
- 有人把收據號碼填在進項欄位，現在會被擋下；錯誤訊息已說明格式，沒有統一發票就留空。
