# 收款標記「不用開發票」與月報未開發票合計

- 日期：2026-12-15
- 狀態：完成
- 延續：[uninvoiced-payments](2026-12-15-uninvoiced-payments.md)（#221）

## 目標
有些收款本來就不開發票（代墊款、已併在另一張發票），卻一直留在「還沒開發票」清單。讓設計師標記「不用開」，月報與記帳 CSV 也看得出發票狀態。

## 範圍
- 包含：每筆收款紀錄可標「不用開發票」，可取消；「還沒開發票」每列多一個「不用開」按鈕；案件收款紀錄「修改」裡有勾選框；月報（工作室開啟「我會開立發票」時）顯示當月還沒開發票的筆數與金額；記帳 CSV 最後加一欄「發票狀態」。
- 不包含：發票金額、稅額、電子發票串接。

## 假設
- 發票狀態優先序：有號碼＝已開；沒號碼且標了＝不用開；其他＝未開。填了號碼時標記保留但不影響狀態。
- 「不用開」只給設計師看：業主收據連結與進度連結的收款紀錄不帶這個欄位。
- CSV「發票狀態」只填收入列；支出、押金列留空。不看工作室開關（欄位固定，記帳士好對）。
- 月報合計算當月收款日（台北時區）的收款紀錄。

## 技術設計
- `milestone_payments.invoice_not_needed BOOLEAN NOT NULL DEFAULT false`（備份還原自動帶，還原測試加種子資料與檢查）。
- `PUT /api/payment-records/{id}` 的 `PaymentRecordUpdateInput` 加 `invoiceNotNeeded`；`MilestonePayment.invoiceNotNeeded`（omitempty，`WithoutReminder` 清掉）。
- `GET /api/uninvoiced-payments` 排除標記列；`MonthlyReport.uninvoicedCount/uninvoicedTotal`；`ReportCollection`、`LedgerEntry` 帶 `invoiceNotNeeded`。

## 驗證方式
- `invoice_not_needed_test.go`、`ledger_test.go`、`backup_restore_test.go`；`PaymentsTab.test.tsx`、`ReceivablesPage.test.tsx`、`MonthlyReportPage.test.tsx`；wf-verify 全套。

## 風險
- 舊前端送 PUT 不帶 `invoiceNotNeeded` 會把標記清掉；前後端同版部署，無影響。
