# 業主自備品清單（自主開發 #297）

- 日期：2026-12-19
- 狀態：完成
- PR：[#350](https://github.com/Jyunlion/interior_design/pull/350)

## 目標
燈具、家電、衛浴、窗簾等業主自己買的東西常常到了進場日才發現沒送到，師傅只好停工。設計師在案件列出自備品、送到工地的期限與規格提醒，業主在進度連結看到並回報「已買」「已送到工地」，快到期還沒送到的項目在首頁與案件頁提醒，並能一鍵 LINE 提醒業主。

## 範圍
- 包含：案件「工地 › 選材」下方「業主自備品」區塊（新增、編輯、刪除、改狀態）；依排程工種進場日建議需送達日；進度連結「您自備的物品」清單與回報按鈕；3 天內到期未送到的項目進「待您處理」「等業主處理」、案件卡旗標、首頁「今天要做的事」與 LINE 提醒文字；整案匯出、全部備份與還原。
- 不包含：購買連結、自備品價格、業主回報進「最近的回覆」動態、搜尋。

## 設計方向
- 延續 [design.md](../design.md) 的手機單手操作：區塊放在「選材」分段（同屬材料），不再加第五個分段以免 360 寬擠不下；表單一欄排列，狀態用分段按鈕，刪除要點第二次確認。
- 工種欄有排程時出現「帶入 水電 進場前 2 天（12/20（日））」一鍵帶入，不自動覆蓋設計師填的日期。
- 業主端每項一張卡：品名 ×數量、狀態徽章、「規格提醒：…」、期限（3 天內黃字、過期紅字）；按鈕「已買」「已送到工地」全寬、高度 ≥ 44px。

## 文件整理
- `docs/architecture.md` 資料表數改為 52。

## 假設（重大決策）
- **另開資料表 `client_supplied_items`，不沿用「給業主」待辦**：欄位明顯不同（數量、規格提醒、配合工種、三段狀態 未買／已買／已送到），而且「已買」不等於完成，硬塞進待辦會讓待辦語意變複雜。
- 業主只能改成「已買」或「已送到工地」；已送到後業主不能再改（409），要改回只能由設計師編輯（設計師可覆寫任何狀態，記錄 `status_by`）。業主回報不必填姓名，只記「業主」與時間。
- 「快到期」＝未送到、有需送達日、且日期在今天起 3 天內（含已過期）；已買但未送到仍算，因為工地還是缺料。設計師端已過期的項目另外寫「已逾期 N 天」（列上與提醒框），不和「3 天內要送到」混在一起；LINE 提醒在過期項目後加「（已過期限）」（#308）。
- 需送達日建議值＝該工種最早進場日前 2 天，只是按鈕帶入，不強制。
- 業主端（#316）：清單依需送達日（無日期排最後）再依 id 固定排序，不隨狀態跳動；已送到的項目留在原位、淡化並標「✓ 已送到」。每項只放一顆下一步主按鈕（未買「我買好了」、已買「已送到工地」），未買項目另有文字連結「已直接送到工地」，觸控區 ≥44px。
- 快到期項目算進「等業主處理」數與案件卡「等業主 N 項」，但不算進「該提醒業主」（那是報價、變更單等文件的催簽規則）；改用獨立的 `clientItemsDue` 旗標與首頁任務。

## 技術設計
- 資料表 `client_supplied_items (id, case_id, name, quantity, spec_note, needed_by, trade, status pending|bought|delivered, status_by ''|client|designer, status_at, created_at, updated_at)`；刪案一併刪除；自動納入全部備份，還原工具中文表名「業主自備品」；單案匯出加 `clientItems`。
- API（設計師）：`GET /api/cases/{id}/client-items` → `{items, progressToken, trades:[{trade, startsOn}]}`；`POST /api/cases/{id}/client-items`、`PUT /api/client-items/{id}`（`ClientItemInput{name, quantity, specNote, neededBy, trade, status}`）、`DELETE /api/client-items/{id}`。
- API（進度連結，走 `limitShareWrite`）：`POST /api/share/{token}/client-items/{id}/status`（`ClientItemStatusInput{status}`），回傳更新後的分享畫面；他案項目 404、`pending` 400、已送到 409。
- 進度連結 `progress.clientItems`：只有 `id, name, quantity, specNote, neededBy, trade, status, dueSoon, overdue`，沒有任何金額。`todos` 新增 `kind: "client_item"`（`title` 品名、`count` 數量、`dueOn` 需送達日）。
- 案件摘要 `clientItemsDue`（由 `buildClientTodos` 結果計算，進度連結歸零）。案件列表多一個批次查詢；單案查詢預算：等業主處理 22→23、進度連結 49→50。

## 驗證方式
- `client_supplied_items_test.go`：建立驗證、列表排序、工種最早進場日、案件卡與等業主處理計數、進度連結欄位白名單、業主回報與狀態限制、設計師覆寫與刪除。
- 洩漏掃描加自備品規格提醒標記（只出現在進度連結）；備份還原測試加業主回報過的自備品。
- 前端：`clientItems.test.ts`、`CaseClientItems.test.tsx`、`ClientSuppliedItems.test.tsx`、`ClientTodos.test.tsx`、`todayTasks.test.ts`、`CaseDetailPage.test.tsx`。

## 風險
- 與平行分支同時改 `schema.sql`、`inputs.ts`、`index.css` 與查詢預算數字，合併時可能衝突，只追加在檔尾。
