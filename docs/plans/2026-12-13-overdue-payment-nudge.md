# 逾期請款催款提醒（自主開發 #196）

狀態：完成

## 目的

收支頁與首頁直接列出逾期未付的請款與逾期天數，一鍵傳語氣客氣的催款 LINE，並記下最後提醒時間，讓催款不尷尬也不漏。

## 規則

- 付款期限用 `domain.PaymentDeadline`：預設請款日（台北日期）+ 7 天，設計師可改（[payment-request-clarity](2026-12-22-payment-request-clarity.md)）。逾期天數 = 台北今天 − 付款期限（`domain.PaymentDaysOverdue`，到期當天為 0）。
- 只列已請款、未收清的期數（施工款、設計費、代墊款都算）；部分收款以「尚差」金額計。封存案件不列。
- 業主已回報匯款（#160）且還沒確認的期數不催款：收支頁顯示「業主已回報匯款，待確認」，首頁旗標也改成同一句，不算進「請款逾期」。
- 首頁案件旗標：「請款逾期 N 天」（N 取該案最久的那筆，多筆時加「（M 筆）」），取代原本的「逾期未付 N 筆」。資料在案件列表時一次查完（`withOverduePayments`，不隨案件數增加查詢）。

## 資料與 API

- `payment_milestones` 加 `last_reminded_at`、`remind_count`（`schema.sql` 末端）。全部備份自動含新欄位，還原測試種子加一筆提醒；單案匯出的 `payments` 帶 `lastRemindedAt`、`remindCount`。
- `POST /api/payments/{id}/reminded`（設計師專用、無 body）：只接受已請款未收清的期數，否則 409。撤回請款時清空提醒紀錄。
- `GET /api/receivables` 的每筆待收款多帶 `clientName`、`dueOn`、`daysOverdue`、`transferReported`、`lastRemindedAt`、`remindCount`、`shareToken`。
- 分享連結（付款、進度）把提醒欄位與新的摘要欄位清掉，業主看不到。

## 畫面

- 收支頁總覽下方新增「逾期未付」區塊（逾期越久越上面）：案件・期別、原訂付款日與逾期天數、尚差、上次提醒時間，以及「傳催款訊息」LINE 按鈕（提醒過則顯示「再傳催款訊息」）。點按鈕先記錄提醒再開 LINE 分享。
- 催款文字兩段語氣：第一次「打擾了～…方便時再麻煩您安排，如果已經匯款請忽略」；提醒過後「再跟您確認一下…已超過 N 天，想麻煩您這幾天協助安排」，仍保持客氣。都附尚差金額、原訂付款期限、工作室匯款帳號（有填才附）與付款連結。
- 案件「帳務」分頁的期數顯示「上次提醒 M/D HH:MM（共 N 次）」。

## 不做

自動發送、滯納金。
