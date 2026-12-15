# 驗收案件毛利 CSV 與各案毛利連到成本對照

- 日期：2026-12-15
- 狀態：完成
- 來源：自主開發 #275（金流），接續 #270（[trade-cost-variance](2026-12-15-trade-cost-variance.md)）

## 目標
記帳士或設計師自己想把當月驗收案件的毛利放進 Excel；在收支頁看到某案毛利不如預期時，一點就看到是哪個工種超支。

## 假設（重大決策）
- 不改記帳 CSV：它是「一列一筆收支」、欄位順序固定（最後是「發票狀態」），塞進案件層級的毛利欄會讓每列重複、記帳士的匯入範本也會壞。改成月報「本月驗收案件毛利」段落下方另一個「下載驗收案件毛利 CSV」（`GET /api/reports/accepted-margins.csv?month=YYYY-MM`，列印時隱藏；沒有驗收案件時不顯示）。
- 欄位：案件、驗收日、合約、預估成本、實際支出、預估毛利、實際毛利、備註。數字和月報同一份資料（`reportAcceptedCases`）：毛利＝合約 − 成本（或支出），只填金額不填 %。報價完全沒填成本時預估成本與預估毛利留白、備註「報價沒填成本」；部分沒填時照列並在備註寫「N 項沒填成本」。不加合計列（Excel 自己加總）。沿用記帳 CSV 的 UTF-8 BOM 與防公式注入。
- 收支頁「各案毛利」：已完工（驗收或封存）的案件連到 `/cases/:id?tab=expenses#cost-variance`，多一行「看各工種預估成本對照」，支出分頁的對照表載入後捲到該處；未完工維持原本連到支出分頁。

## 技術設計
- 後端：`store.AcceptedCasesInMonth`、`httpapi/accepted_margins_csv.go`。
- 前端：`acceptedMarginsExportUrl`、`caseMarginPath`／`costVarianceAnchor`（`lib/expenses.ts`），`TradeCostVariance` 依 hash 捲動（同 `WaitingOnClient`）。

## 驗證方式
- `accepted_margins_csv_test.go`（未登入 401、月份錯誤 400、欄位與留白、代墊不算、未驗收不列、空月份只有表頭）；`MonthlyReportPage.test.tsx`、`ReceivablesPage.test.tsx`、`ExpensesTab.test.tsx`；wf-verify 全套。
