# 材料下訂與到貨追蹤（自主開發 #377）

- 日期：2026-12-19
- 狀態：完成
- PR：https://github.com/Jyunlion/interior_design/pull/438

## 目標
設計師自己向廠商訂的材料（磁磚、木皮、衛浴）沒有地方記，常常師傅進場了料還沒到，白跑一趟。案件頁記下每筆下訂與到貨，預計到貨晚於該工種進場或逾期未到時，首頁與案件卡提醒，並一鍵 LINE 問廠商到貨日。

## 範圍
- 包含：案件「選材」分頁新區塊「材料下訂」（新增、編輯、刪除、標記已到貨與復原）、從已確認選材帶入品項、兩種警示（到貨晚於進場、逾期未到）、首頁「今天要做的事」一列與案件卡旗標、LINE 問廠商文字、全部備份還原與單案匯出。
- 不包含：金額與成本（支出已有）、業主與師傅連結（不改任何分享頁）、廠商通訊錄、師傅叫料（`crew_requests` 維持原樣）。

## 設計方向
- 位置：工地 → 選材，放在「業主自備品」下方，錨點 `#material-orders`（首頁只牽涉一案時直接捲到這裡）。沿用 `CaseClientItems` 的版面：標題「材料下訂」＋灰字「N 項未到」、右側「＋ 新增下訂」、空狀態一句說明。
- 每筆：品項（粗）＋徽章 已下訂（`badge--requested`）／已到貨（`badge--confirmed`）；第二行 廠商・數量備註；第三行「12/18 下訂・預計 12/25 到・水電用」或「12/26 到貨」；警示用 `text-danger` 一行「逾期未到 3 天」／「到貨晚於進場：水電 12/23 進場」。動作列：「已到貨」（主要，44px）、「LINE 問廠商」（LINE 綠，未到貨才有）、「編輯」；已到貨列只有「改回未到」與「編輯」。
- 有警示時區塊上方 `.notice--warning` 一句總結（「2 項材料逾期未到、1 項到貨晚於進場」）。
- 表單：品項（必填，可從「從已確認選材帶入」下拉選，帶入「項目 規格」並把位置放進數量／備註）、廠商、數量／備註、工種（`datalist` 快選案件排程的工種）、下訂日（預設今天）、預計到貨日；刪除要再按一次「確定刪除『品項』」。
- 首頁：「今天要做的事」新列「材料到貨要追 N 項」，排在「業主自備品快到期」後；案件卡旗標「材料逾期未到 N 項」「材料到貨晚於進場 N 項」（需注意），點案件卡到選材分頁；工地分頁與「選材」小圓點。

## 文件整理
- 無（`README.md` 功能、`docs/design.md` 首頁排序與本功能相關段落已和程式碼一致）。

## 假設
- 「進場日」= 同工種、尚未完工（`done_at IS NULL`）的排程中最早的 `starts_on`；工種以文字完全相同比對，沒填工種就不比對。
- 預計到貨日晚於進場日才算「到貨晚於進場」（同一天到不警示）；預計到貨日早於今天（台北日期）且未到貨才算「逾期未到」。兩者可同時成立，案件區塊兩個都顯示；首頁與案件卡每筆只算一次，逾期優先。
- 封存案件不顯示區塊、不計提醒（和業主自備品一致）。
- 預計到貨日不可早於下訂日；下訂日空白時後端用今天。
- 「已到貨」記今天；「改回未到」清除到貨日。

## 技術設計
- 資料表 `material_orders`：`case_id`、`item`（≤100）、`vendor`（≤50）、`note`（≤200）、`trade`（≤30）、`ordered_on`、`expected_on`（可空）、`arrived_on`（空＝已下訂）、`created_at`、`updated_at`；索引 `(case_id, arrived_on)`。刪除案件一併刪除；備份自動涵蓋（還原工具中文表名「材料下訂」）；`CaseRecords.materialOrders` 進單案匯出。
- 規則：`domain.MaterialOrderWarnings(expectedOn, arrivedOn, crewStartsOn, today)` 回傳 `late_for_crew`、`overdue`，store 與摘要共用。
- 摘要：`withMaterialOrderWarnings` 併入 `queryCasesWithSummary` 的並行步驟，`CaseSummary` 加 `materialOrdersOverdue`、`materialOrdersLate`（只算未逾期的晚到）；業主進度連結的 `clientProgressSummary` 歸零。
- API（設計師專用）：
  | 方法 | 路徑 | 說明 |
  |---|---|---|
  | GET | `/api/cases/{id}/material-orders` | `{orders, trades}`；`orders[]` 含 `crewStartsOn`、`warnings`；未到貨在前（預計日早的在前，空白最後），已到貨依到貨日新到舊 |
  | POST | `/api/cases/{id}/material-orders` | `MaterialOrderInput {item, vendor, note, trade, orderedOn, expectedOn}` → 201 |
  | PUT | `/api/material-orders/{id}` | 同上 → 200 |
  | POST | `/api/material-orders/{id}/arrived` | 記今天到貨；已到貨 409 |
  | POST | `/api/material-orders/{id}/reopen` | 清除到貨日；未到貨 409 |
  | DELETE | `/api/material-orders/{id}` | 204 |
- 前端：`CaseMaterialOrders.tsx`、`lib/materialOrders.ts`（標籤、警示文字、LINE 文字），`todayTasks.ts` 新 focus `materialOrders`，`attention.ts` 旗標與案件卡去處，`inputs.ts` 加 `materialOrderInput`（`frontend_contract_test.go` 對照）。
- 考慮過：把警示算在 SQL 裡（少一次查詢，但規則分散在 SQL 與前端）；選材加 `selection_id` 外鍵（只是帶入文字，不需要關聯）。

## 步驟
1. [x] domain 警示規則與測試 — `backend/internal/domain/material_order.go`
2. [x] schema、store CRUD、摘要計數、案件刪除、單案匯出、還原表名 — `backend/internal/store/material_orders.go`、`schema.sql`、`cases.go`、`case_records.go`、`case_lifecycle.go`、`cmd/restore/main.go`
3. [x] httpapi 路由與測試、備份還原種子、進度連結歸零、契約測試 — `backend/internal/httpapi/material_orders.go`
4. [x] 前端 API、元件與首頁／案件卡提醒與測試 — `frontend/src/...`
5. [x] e2e：新增下訂、首頁提醒、標記到貨 — `frontend/e2e/material-orders.spec.ts`
6. [x] 文件：README 功能、`docs/design.md`、`docs/architecture.md`

## 驗證方式
- 測試：domain 表格測試；store 輸入正規化；httpapi 流程（CRUD、409、警示、摘要計數、不出現在進度連結）、備份還原；前端 `materialOrders.test.ts`、`CaseMaterialOrders.test.tsx`、`todayTasks.test.ts`、`attention.test.ts`；e2e 一支。
- 指令：`go test ./internal/domain/ ./internal/store/ ./internal/httpapi/ -run ...`、`npx vitest run <檔案>`、lint、typecheck、`npm run build && npm run size`。

## 實作差異
- 業主進度連結歸零摘要；另一位設計師的唯讀分享（`peer`）沿用單案匯出，看得到材料下訂（與支出、廠商一致），已加進分享外洩掃描。
- 「已到貨」「改回未到」在請求進行中停用，避免連按出現 409。

## 風險
- 工種文字不一致（「水電」vs「水電工程」）就比不到進場日：表單用排程工種快選降低機率。
- `cases.go` 摘要與 `todayTasks.ts` 是多個平行分支常改的檔案，可能有合併衝突。
