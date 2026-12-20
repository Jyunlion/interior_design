# 材料到貨一鍵記成支出（自主開發 #394）

- 日期：2026-12-20
- 狀態：完成

## 目標
材料標記到貨後，設計師常忘了把進貨款記成支出，毛利就算高了。在已到貨的下訂上提供「記成支出」，打開既有的支出表單並帶入廠商、品項、工種與到貨日，設計師只要填金額；記過的下訂顯示「已記支出 NT$ N」。

## 範圍
- 包含：案件「選材」分頁「材料下訂」與「材料未到貨」頁的已到貨列「記成支出」按鈕；沿用 `ExpenseForm`；下訂與支出關聯；刪除支出自動解除關聯；全部備份還原與單案匯出。
- 不包含：下訂本身的成本欄位、一筆支出對多筆下訂、師傅與業主分享頁（不顯示金額）。

## 設計方向
- 案件頁已到貨列、總表「今天到貨」列：沒有關聯支出時動作列多一顆「記成支出」（主要按鈕，44px，排第一）；按下在該列下方展開 `ExpenseForm`（送出鈕「記成支出」），上方灰字一句「進貨款記成這案的支出，會算進成本與毛利。填金額後再存。」取消收回。
- 已記：列內一行徽章「已記支出 NT$ 12,000」（`badge`），按鈕消失。
- 案件頁按「已到貨」後列直接變成已到貨列，「記成支出」就在原位，不另跳提示（減少一步，和押金被扣的提示不同，因為這裡每筆都該記）。

## 文件整理
- 無。

## 假設
- 只有已到貨的下訂可以記成支出（未到貨 409）；已記過的再記 409。
- 帶入：日期＝到貨日、付給誰＝廠商、工種＝下訂工種、備註＝「品項（數量／備註）」，已付款、付款日＝到貨日；金額空白由設計師填。
- 「改回未到」不解除關聯（錢已記了）；刪除下訂不刪支出（成本仍真實存在）。
- 刪除支出：外鍵 `ON DELETE SET NULL` 自動清除關聯，下訂又出現「記成支出」。

## 重大決策
- 關聯欄位放 `material_orders.expense_id`（外鍵 `case_expenses(id) ON DELETE SET NULL`，唯一索引），與 `case_deposits.expense_id`、`crew_claims.expense_id` 同一做法；支出表不需知道來源。
- 新端點 `POST /api/material-orders/{id}/expense` 收 `ExpenseInput`，在同一交易建立支出並寫回關聯（同押金被扣 `POST /api/deposits/{id}/expense`），不新增輸入型別。

## 技術設計
- schema 末尾追加：`ALTER TABLE material_orders ADD COLUMN IF NOT EXISTS expense_id BIGINT REFERENCES case_expenses(id) ON DELETE SET NULL`、`CREATE UNIQUE INDEX IF NOT EXISTS material_orders_expense ON material_orders (expense_id)`。
- store：`MaterialOrder` 加 `expenseId`（可空）、`expenseAmount`（欄位子查詢讀支出金額，0＝沒有）；`CreateMaterialOrderExpense(ctx, id, ExpenseInput)` 鎖下訂列、檢查已到貨與未關聯、`insertExpense`、寫回 `expense_id`、`touchCase`。單案匯出透過 `CaseRecords.materialOrders` 自動帶出；全部備份自動含新欄位，還原依外鍵排序。
- 師傅分享頁 `shareCrewMaterial` 只挑欄位，不會露出金額；另一位設計師的唯讀分享本來就看得到支出。
- API：
  | 方法 | 路徑 | 說明 |
  |---|---|---|
  | POST | `/api/material-orders/{id}/expense` | `ExpenseInput` → 201 `MaterialOrder`；未到貨或已記 409、輸入錯 400 |
- 前端：`api.createMaterialOrderExpense`、`lib/materialOrders.ts` 的 `materialOrderExpenseDraft`；共用元件 `MaterialOrderExpense.tsx`（按鈕＋展開 `ExpenseForm`／已記徽章），案件頁與總表都用。
- 考慮過：`case_expenses.material_order_id`（支出表多一欄，刪除下訂要處理；押金與請款已採下訂側欄位）；前端先建支出再呼叫連結端點（兩次請求，中途失敗會留下沒關聯的支出）。

## 步驟
1. [x] schema、store 建立關聯與讀取、store 測試 — `backend/internal/store/material_orders.go`
2. [x] httpapi 路由與測試（201、409、刪除支出解除關聯、匯出含欄位）、備份還原種子 — `backend/internal/httpapi/material_orders.go`
3. [x] 前端 API、草稿函式、共用元件、案件頁與總表接上、測試
4. [x] 文件：README 功能、`docs/design.md`

## 驗證方式
- `go test ./internal/store/ ./internal/httpapi/ -run 'MaterialOrder|Backup|Restore'`
- `npx vitest run src/lib/materialOrders.test.ts src/components/case/CaseMaterialOrders.test.tsx src/pages/MaterialOrdersPage.test.tsx`、lint、typecheck、`npm run build && npm run size`、golangci-lint

## 風險
- `schema.sql`、`index.css` 常被平行分支修改，只在檔尾追加。
