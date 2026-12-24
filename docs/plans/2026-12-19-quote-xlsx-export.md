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
- 下載的是伺服器上的版本，所以報價草稿有未儲存修改時，按下載會先自動儲存；存不成就不下載（[home-today-first](2026-12-23-home-today-first.md)）。
- 變更單只在已送出後顯示（草稿編輯畫面沒有「已儲存」狀態可依據）。

## 假設

- 項次每個工種段落從 1 重新編號；工種分段順序與 `ItemsTable` 一樣依項目出現順序，空白工種歸「其他」。
- 只有一個工種時也照樣顯示段落標題與段落小計，維持傳統報價單格式。
- 數量整數顯示 `#,##0`，有小數時顯示到三位（`quantityMilli`）；金額 `#,##0`、負數（減項、折讓）顯示負號。
- 報價日期：已送出用送出時間，否則用建立時間（台北日期）；草稿的有效期限寫「送出後起算 N 天」。
- 複價、小計、營業稅與合計是公式，檔案裡同時留著系統算好的數字（[quote-table-fixes](2026-12-24-quote-table-fixes.md)）。
- 付款方式列出未撤回的工程款分期（名稱與金額）；報價草稿也列，方便先給業主看。
- 檔名：`報價單-<案名>-v<版本>.xlsx`、`變更單-<案名>-<號碼>.xlsx`，去掉檔名不允許字元；`Content-Disposition` 同時給 ASCII `filename` 與 RFC 5987 `filename*`。

## 技術設計

- 新葉套件 `backend/internal/quotexlsx`：`Document`（工作室、欄位、項目、金額、條款、分期）→ `Write(io.Writer)`。`Line` 結構只有業主看得到的欄位，沒有成本欄位，從型別上就不可能寫出成本。加入 `.golangci.yml` depguard 葉套件清單與 `docs/architecture.md` 依賴表。
- 依賴：`github.com/xuri/excelize/v2` v2.11.1（BSD-3-Clause，Go 最常用、持續維護的 xlsx 程式庫）；可設數字格式、合併儲存格、A4 直式「寬度符合一頁」與每頁重複表頭列。考慮過前端 SheetJS（加大 bundle、授權變更）與 CSV（無法排版）。
- `httpapi/quote_xlsx.go`：讀報價（`ForClient()` 去成本）、案件、工作室、付款分期，組成 `Document`；變更單用 `WithoutCosts`，條款區改標「變更原因」。
- 版面：工作室名稱、電話／統編／地址、標題、案件與單據欄位（左右兩欄）、表頭「項次、工種、品名、規格、單位、數量、單價、複價、備註」、工種段落與小計、小計／優惠折讓／營業稅／合計（含稅）、備註與條款、付款方式、業主簽名與日期。

## 風險

- excelize 帶入 `golang.org/x/crypto`、`x/net` 升版與數個間接依賴，伺服器執行檔變大約數 MB。
- 儲存格合併後長地址不會自動加高列高，極長文字在 Excel 需手動調整。
