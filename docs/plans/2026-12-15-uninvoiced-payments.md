# 收款未開發票追蹤

- 日期：2026-12-15
- 狀態：完成
- PR：[#261](https://github.com/Jyunlion/interior_design/pull/261)

## 目標
有開發票的設計師報稅前要確認每筆收款都開了發票。收款紀錄已有「發票／收據號碼」欄位，但沒有地方一次看出哪些還沒填。

## 範圍
- 包含：工作室資料加開關「我會開立發票」（預設關）；開啟後收支頁顯示「還沒開發票」區塊，列出號碼空白的收款紀錄（工程款、設計費、代墊款都算），最舊在上，可當場填號碼，標題有筆數；可依月份篩選。
- 不包含：電子發票平台串接、發票金額或稅額計算。

## 設計方向
沿用收支頁既有 `section-title` + `group` 列表樣式；每列下方一個輸入框與「儲存」小按鈕，手機單手可操作。

## 文件整理
無

## 假設
- 號碼欄沿用 `milestone_payments.receipt_no`（每筆收款紀錄一個號碼），不另開欄位。
- 已刪除的收款紀錄不列。封存案件仍列出（報稅仍需要）。

## 技術設計
- `studio_profile.issues_invoices BOOLEAN DEFAULT false`；`Studio.IssuesInvoices`，不出現在業主／工班看到的工作室資料（`ForClients` 清掉）。
- `GET /api/uninvoiced-payments?month=YYYY-MM`（月份選填）：回傳 `paymentId, milestoneId, caseId, caseName, name, kind, amount, paidOn, method, accountLast5`，依收款日、id 由舊到新。後端不看開關，開關只決定前端是否顯示。
- 填號碼沿用 `PUT /api/payment-records/{id}`，帶回原本的付款方式與末五碼。

## 步驟
1. [x] schema、`Studio`、store 查詢與 handler — `backend/internal/store/{schema.sql,studio.go,uninvoiced.go}`、`backend/internal/httpapi/uninvoiced.go`
2. [x] 前端型別、API、工作室開關、收支頁區塊 — `frontend/src/...`
3. [x] 前後端測試

## 驗證方式
- 測試：`uninvoiced_test.go`（排序、月份篩選、填號碼後消失、開關不外流）、`ReceivablesPage.test.tsx`、`StudioPage.test.tsx`
- 指令：wf-verify 全套

## 風險
- 一筆收款開多張發票時只能填一個號碼（30 字內可用逗號分隔）。
