# 收款總覽頁

狀態：完成（自主開發 #15，PR #35）。之後擴充成「收支」頁（支出、應付款、各案毛利、記帳 CSV），見 [case-expenses](2026-12-10-case-expenses.md)。

## 目標
設計師同時跑好幾個案子，要一頁看到現金流：這個月收了多少、誰請款了還沒付、逾期多少、合約還有多少沒請。

## API
`GET /api/receivables`（需登入）回傳：
- `month`：台北時間的本月（`YYYY-MM`）
- `collectedThisMonth`、`collectedLastMonth`：`paid_at` 落在該月的 `paid_amount` 合計（收款日是設計師填的日期，所有案件含封存）
- `outstanding`、`overdue`：未封存案件中已請款未收的分期金額；逾期依付款期限（預設 `domain.PaymentDueDays` 7 天，可改）
- `unbilled`：未封存案件的合約金額（確認報價＋已同意變更單）扣掉已請款或已收的分期（已收算實收金額），每案最低 0
- `receivables`：待收分期，依請款時間由舊到新，含請款天數與狀態
- `collections`：本月收款明細，新到舊

## 畫面
底部導覽「收支」（`/money`），現況見 [home-today-first](2026-12-23-home-today-first.md)；月報、年度總表與匯出後來另外加上。
