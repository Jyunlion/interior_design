# 發票提醒置頂與號碼格式

- 日期：2026-12-15
- 狀態：完成
- 來源：自主開發 #230（使用者測試）

## 目標
「還沒開發票」區塊在收支頁很下面，要滑過好幾張卡才看到；發票號碼小寫、沒加「-」也照存，沒檢查格式。

## 範圍
- 包含：開啟「我會開立發票」且有未開發票的收款時，收支頁最上面一行「N 筆收款還沒開發票」＋「去填號碼」捲到清單；填好或標「不用開」時數字跟著減。所有輸入發票／收據號碼的地方（收支頁清單、記錄收款、補填號碼、修改收款紀錄）離開欄位時把統一發票號碼轉成標準格式；開立發票時號碼不像統一發票，欄位下方提示「統一發票號碼是 2 個英文字母加 8 個數字」，不擋儲存。
- 不包含：改寫既有資料、檢查發票字軌是否有效。

## 設計方向
沿用 `.notice.notice--warning.notice--action`（左文字、右 quiet 小按鈕），放在收款總覽上方；提示用既有 `.hint`，輸入中不顯示，離開欄位才出現。

## 文件整理
無

## 假設
- 標準格式為大寫加連字號 `AB-12345678`（發票上常見的印法）。
- 可接受的寫法：前後空白、大小寫、字母與數字間零或一個 `-`、全形「－」、半形或全形空白。其他內容（收據、多張號碼）只去頭尾空白、照原樣存。

## 技術設計
- 後端 `store.normalizeReceiptNo` 是單一來源：所有寫入 `receipt_no` 的 API（記錄收款、`PUT /api/payments/{id}/receipt-no`、`PUT /api/payment-records/{id}`）都經過它，再轉一次標準格式。
- 前端 `lib/receiptNo.ts`：同一規則的 `normalizeReceiptNo`、`useReceiptNoInput`（離開欄位轉格式、送出用轉好的值、提示文字）；「是否開立發票」用 `rememberIssuesInvoices` 記住（工作室頁、收支頁、`useStudioGate` 載入時寫入），沒記住時讀一次 `/api/studio`。
- `UninvoicedPayments` 回報不分月份時的筆數與每次填好，收支頁據此顯示頁首提示。

## 步驟
1. [x] 後端標準化與測試 — `backend/internal/store/payments.go`
2. [x] 前端共用輸入邏輯、三處號碼欄位、收支頁頁首提示
3. [x] 前後端測試、README

## 驗證方式
- 測試：`store/receipt_no_test.go`、`httpapi/receipt_no_format_test.go`、`lib/receiptNo.test.ts`、`ReceivablesPage.test.tsx`、`PaymentsTab.test.tsx`
- 指令：wf-verify 全套

## 風險
- 既有小寫或沒有「-」的號碼不會被改寫，下次修改該筆時才轉成標準格式。
