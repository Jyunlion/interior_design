# 報價單與變更單匯出 Excel

- 日期：2026-12-19
- 狀態：完成
- PR：https://github.com/Jyunlion/interior_design/pull/370

## 目標

需求 #318：有些業主或公司客戶要 Excel 報價單（比價、給公司會計），設計師不想再手打一份。報價頁與變更單頁一鍵下載 `.xlsx`，版面像傳統手寫報價單，絕不含成本與毛利。

## 範圍

- 包含：`GET /api/quotes/{id}/quote.xlsx`、`GET /api/change-orders/{id}/change-order.xlsx`；報價頁（任何狀態）與已送出／已回覆的變更單頁加「下載 Excel」按鈕。
- 不包含：從 Excel 匯入、自訂範本、分享連結（業主端）下載。

## 設計方向

- 按鈕是一般 `<a download>` 連結（`button--secondary button--block`，≥44px），放在條款／付款分期下方；不進入 JS bundle 的 Excel 程式庫。
- 報價草稿有未儲存修改時，按鈕下方提示「Excel 只會有已儲存的內容，先按儲存再下載。」（下載的是伺服器上的版本）。
- 變更單只在已送出後顯示（草稿編輯畫面沒有「已儲存」狀態可依據）。

## 文件整理

- 無（相關文件內容正確）。

## 假設

- 項次每個工種段落從 1 重新編號；工種分段順序與 `ItemsTable` 一樣依項目出現順序，空白工種歸「其他」。
- 只有一個工種時也照樣顯示段落標題與段落小計，維持傳統報價單格式。
- 數量整數顯示 `#,##0`，有小數時顯示到三位（`quantityMilli`）；金額 `#,##0`、負數（減項、折讓）顯示負號。
- 報價日期：已送出用送出時間，否則用建立時間（台北日期）；有效期限為空時留白。
- 付款方式列出未撤回的工程款分期（名稱與金額）；報價草稿也列，方便先給業主看。
- 檔名：`報價單-<案名>-v<版本>.xlsx`、`變更單-<案名>-<號碼>.xlsx`，去掉檔名不允許字元；`Content-Disposition` 同時給 ASCII `filename` 與 RFC 5987 `filename*`。

## 技術設計

- 新葉套件 `backend/internal/quotexlsx`：`Document`（工作室、欄位、項目、金額、條款、分期）→ `Write(io.Writer)`。`Line` 結構只有業主看得到的欄位，沒有成本欄位，從型別上就不可能寫出成本。加入 `.golangci.yml` depguard 葉套件清單與 `docs/architecture.md` 依賴表。
- 依賴：`github.com/xuri/excelize/v2` v2.11.1（BSD-3-Clause，Go 最常用、持續維護的 xlsx 程式庫）；可設數字格式、合併儲存格、A4 直式「寬度符合一頁」與每頁重複表頭列。考慮過前端 SheetJS（加大 bundle、授權變更）與 CSV（無法排版）。
- `httpapi/quote_xlsx.go`：讀報價（`ForClient()` 去成本）、案件、工作室、付款分期，組成 `Document`；變更單用 `WithoutCosts`，條款區改標「變更原因」。
- 版面：工作室名稱、電話／統編／地址、標題、案件與單據欄位（左右兩欄）、表頭「項次、工種、品名、規格、單位、數量、單價、複價、備註」、工種段落與小計、小計／優惠折讓／營業稅／合計（含稅）、備註與條款、付款方式、業主簽名與日期。

## 步驟

1. [x] `quotexlsx` 套件與單元測試 — `backend/internal/quotexlsx/`
2. [x] 匯出端點與 DB 測試 — `backend/internal/httpapi/quote_xlsx.go`、`designer.go`
3. [x] 前端下載按鈕與測試 — `frontend/src/api/client.ts`、`QuotePage.tsx`、`ChangeOrderPage.tsx`
4. [x] depguard 與文件 — `backend/.golangci.yml`、`docs/architecture.md`、`README.md`

## 驗證方式

- 測試：`quotexlsx_test.go` 用固定資料產生活頁簿再讀回（欄位、段落、小計、合計、列印設定、千分位格式）；`quote_xlsx_test.go` 經 API 下載，合計等於報價金額、檔名標頭、未登入 401、不存在 404，解壓整個檔案確認沒有成本數字；前端測試按鈕連結與未儲存提示。
- 指令：`go test ./internal/quotexlsx/ ./internal/httpapi/ -run XLSX`、`golangci-lint run ./...`、`npx vitest run`（兩個頁面）、`npm run build && npm run size`。

## 風險

- excelize 帶入 `golang.org/x/crypto`、`x/net` 升版與數個間接依賴，伺服器執行檔變大約數 MB。
- 儲存格合併後長地址不會自動加高列高，極長文字在 Excel 需手動調整。
