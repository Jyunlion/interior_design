# 案件支出與毛利

狀態：完成（自主開發 #47）

## 問題
設計師要付工班款、材料款，但工具只記業主付了多少。每個案子賺多少、還欠哪個師傅多少，只能翻記帳本或 LINE。

## 資料
- `case_expenses (case_id, spent_on YYYY-MM-DD, payee, trade, amount, note, created_at)`；`amount` 為正整數 NT$。
- `CaseSummary.expenseTotal`：支出合計。毛利＝合約金額（確認報價＋已同意追加減）－支出合計，只在設計師畫面計算顯示。

## API（只限設計師登入）
| 方法 | 路徑 | 說明 |
|------|------|------|
| GET | `/api/cases/{id}/expenses` | 依日期新到舊 |
| POST | `/api/cases/{id}/expenses` | `{spentOn, payee, trade, amount, note}`；日期、對象、金額必填，金額 > 0 |
| PUT | `/api/expenses/{id}` | 同上 |
| DELETE | `/api/expenses/{id}` | 刪除 |

## 規則
- 支出只給設計師看：不進任何分享連結（獨立資料表，分享檢視不讀它）。
- 案件永久刪除會刪除支出；整案匯出與全部備份包含支出。
- 介面：案件「請款」分頁改名「帳務」，內分「業主請款／支出」兩段；支出頁上方顯示合約、已收、支出、毛利與毛利率。
