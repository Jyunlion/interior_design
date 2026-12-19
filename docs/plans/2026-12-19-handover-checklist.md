# 交屋點交清單與業主簽收（需求 #325）

- 日期：2026-12-19
- 狀態：完成

## 目標
驗收後交屋時，鑰匙、遙控器、保固書、說明書、剩料交給業主，目前只有口頭交代，事後「有沒有給」「給了幾把」沒有紀錄。設計師在案件「驗收」分頁列點交清單，業主在連結上逐項勾「已收到」後手寫簽名，簽收時間與簽名留存。

## 範圍
- 包含：驗收分頁「交屋點交」卡（品項、數量、備註、一張照片；常用品項一鍵加入：大門鑰匙、信箱鑰匙、遙控器、保固書、家電說明書、剩餘材料）；業主簽收前可新增、修改、刪除，簽收後鎖定；新分享連結種類 `handover`（點交連結）：逐項勾收到、全部勾完後輸入姓名並手寫簽名；設計師看簽收狀態與簽名、LINE 傳點交連結、等太久時 LINE 提醒並記次數；「等業主處理」、案件卡等業主數與進度連結「待您處理」列出「交屋點交簽收」；整案匯出、全部備份與還原；簽收計入「已簽認文件」數。
- 不包含：瀏覽器列印以外的 PDF；保固卡與保養須知（已有，卡片上用連結帶過去，不重做）；業主簽收後的追加或修改（要改請設計師另外記在日誌）。

## 設計方向
- 延續 [design.md](../design.md) 手機單手操作與既有驗收簽名畫面：設計師卡片放在驗收簽名紀錄與缺失清單之後、完工回饋之前（`PunchTab` 下方的獨立元件 `CaseHandover`）。
- 常用品項是一排 44px 高的晶片按鈕，點一下直接加一項（數量 1），已在清單上的品項晶片不顯示；下方是自訂表單（品項、數量、備註、照片），送出按鈕全寬。
- 清單每列：品項 ×數量、備註、照片縮圖、業主是否已勾收到；簽收前每列有「編輯」「刪除」。
- 狀態：空清單提示「交屋時要交給業主的東西列在這裡」；有品項未傳連結時顯示「點交連結給業主」；已傳顯示 `ShareActions`；等超過 3 天顯示 `ClientWaitReminder`；簽收後顯示「王小姐 已於 … 簽收」與簽名圖、鎖定說明。
- 業主點交頁：每項整列可點的勾選框（沿用 `.checkbox`：整列 ≥48px，方塊 24px），上方「已收到 3／5 項」；全部勾完才出現 `ConfirmForm`（姓名＋`SignaturePad`，必簽）；簽收後全部只讀並顯示簽名。

## 文件整理
- `docs/architecture.md` 資料表數改為 56，列出 `handover_items`。

## 假設（重大決策）
- **用獨立的點交連結（`handover`），不放進進度連結**：報價、變更單、驗收、結算單、圖面這些要簽名的都是獨立連結，簽名圖片（`/api/share/{token}/signature`）、業主是否開過連結（`link_opens`）、「等業主處理」的 token 都以連結種類為單位；照做最一致。進度連結的「待您處理」會列出「交屋點交簽收」並連到點交連結。
- **不必先驗收才能列清單或簽收**：實務上常先交鑰匙再收尾，硬擋反而要繞路；卡片放在驗收分頁、文案寫「驗收後交屋時」。
- **簽收條件：至少 1 項且每項都勾了收到；必須手寫簽名**（驗收簽名後端允許空簽名是舊相容，點交是新功能，直接要求）。
- **簽收前設計師改了某項（品項、數量），業主已勾的「收到」會清掉**，避免業主勾的是舊內容；只改備註或照片不清。
- **業主可以取消勾選**（手滑），簽收後不能。
- 提醒門檻與其他等業主簽名的項目相同（傳出 3 天後才出現 LINE 提醒），次數存在 `cases.handover_reminded_at／handover_remind_count`，簽收時清掉。
- 照片一項一張（`handover_items.photo_id`），只能用同一案的照片；點交連結只看得到清單上的照片。

## 技術設計
- 資料表 `handover_items (id, case_id, position, name, quantity, note, photo_id → photos ON DELETE SET NULL, received_at, created_at)`；`cases` 加 `handover_signed_at、handover_signed_by、handover_signed_ip、handover_signed_user_agent、handover_reminded_at、handover_remind_count`；簽名存 `signatures`（`kind = 'handover'`, `target_id = case_id`）。自動納入全部備份，還原工具中文表名「交屋點交」；單案匯出加 `handoverItems`；刪案一併刪除。
- API（設計師）：`GET /api/cases/{id}/handover` → `{items, signedAt, signedBy, signed, token, sharedAt, lastRemindedAt, remindCount}`；`POST /api/cases/{id}/handover-items`、`PUT /api/handover-items/{id}`、`DELETE /api/handover-items/{id}`（`HandoverItemInput{name, quantity, note, photoId}`，簽收後 409）；`POST /api/cases/{id}/handover-link`（沒有品項 409）；`POST /api/cases/{id}/handover-reminded`（已簽收、沒連結或沒品項 409）。
- API（點交連結，走 `limitShareWrite`）：`POST /api/share/{token}/handover-items/{id}/received`（`{received}`）只接受 `handover` 種類連結，品項必須屬於該連結的案件（他案品項 404），簽收後 409；`POST /api/share/{token}/confirm` 加 `handover` 分支 → `SignHandover`。`GET /api/share/{token}` 回 `handover: {items, signedAt, signedBy, signed}`，`/signature` 加 `handover`。
- 等業主處理：`todoHandover`（`kind: "handover"`，title「交屋點交簽收」，`count` = 未勾項數），有連結、有品項、未簽收才有；資料併進既有 `batchCaseShareTokens` 那一句 SQL（多一個 LATERAL 與兩個子查詢），案件列表、案件頁與進度連結的查詢數不變。`todoShareKinds` 對應 `handover` 以顯示「業主看過」。
- 替代方案：放進進度連結（像完工回饋）——要另做簽名圖片路徑與開啟紀錄，且進度連結已很長，不採用。

## 步驟
1. [x] schema、store（品項 CRUD、勾收到、簽收、提醒、匯出、刪案）— `backend/internal/store/handover.go`
2. [x] httpapi 路由、分享畫面、簽名、待辦 — `backend/internal/httpapi/handover.go`、`share.go`、`share_todos.go`
3. [x] 測試：`handover_test.go`、洩漏掃描、備份還原種子
4. [x] 前端：型別、API、`CaseHandover`、`HandoverView`、待辦文案與提醒
5. [x] 文件：README 功能、architecture

## 驗證方式
- 測試：`handover_test.go`（建立、常用品項、驗證、改內容清勾、他案連結碰不到、未勾完不能簽、必簽名、簽收後鎖定、待辦出現與消失、提醒次數、刪案）；`share_leak_sweep_test.go` 加 `handover` 連結與點交備註標記；`backup_restore_test.go` 加一筆已簽收的點交；`share_payments_query_count_test.go` 原預算不變。
- 前端：`CaseHandover.test.tsx`、`HandoverView.test.tsx`、`lib/handover.test.ts`。
- 指令：`go test ./internal/httpapi -run 'Handover|ShareLeak|Backup|QueryBudget|ClientTodos'`、`npx vitest run <相關檔>`、lint、typecheck、build、size。

## 風險
- 與平行分支同時改 `schema.sql`、`inputs.ts`、`index.css`，只追加在檔尾。
- `batchCaseShareTokens` 那句 SQL 變長，但仍是一次查詢。

## 後續（需求 #329）
- 業主簽收交屋補進首頁「最近的回覆」：`store/activity.go` 新增 `handover_signed`（讀 `cases.handover_signed_*`），沿用 `case_accepted` 的做法，連到案件「驗收」分頁（`?tab=punch`），並帶業主姓名。
- 測試：`handover_test.go` 簽收後確認 `/api/activity` 第一筆；`RecentActivity.test.tsx`。

## 後續（需求 #333）
- 業主點交連結一打開就能勾：原本勾選框要等伺服器回應才打勾，雲端冷啟動時一秒內看起來「沒反應」，且請求進行中其他項被停用。`HandoverView` 改為先在畫面打勾（樂觀更新），請求依序排隊送出，失敗時還原並顯示錯誤；請求未完成前不顯示簽名表單，避免簽收早於勾選存檔。
- 簽收後在進度連結（`progress.handoverSignedAt`，進度連結頁首階段卡下方）與案件頁（`Case.handoverSignedAt`，案件頁首階段行下方）顯示「已簽收交屋（日期）」；資料來自既有 `cases` 欄位，併入 `caseColumns`，不增加查詢，進度連結查詢預算不變。
- 測試：`HandoverView.test.tsx`（立即打勾、請求中可再勾、失敗還原）、`handover_test.go`（案件與進度連結的簽收時間）、`SharePageClientPolish.test.tsx`、`CaseDetailPage.test.tsx`。

## 後續（需求 #353，使用者測試第 14 輪）
- 點交連結勾選框原為 24px：可見方框改 32px，整列 label 寬度 100%、高度至少 48px 都可點。
- 簽收後原本是死路：點交連結的 `shareView` 新增 `progressToken`（僅點交連結、該案件有啟用中的進度連結才有，沒有就省略），簽收後顯示「查看保固卡與保養須知」按鈕連到進度連結；未簽收或沒有進度連結時不顯示。
- 測試：`HandoverView.test.tsx`（簽收後下一步連結、未簽收／無進度連結不顯示）、`handover_test.go`（`progressToken` 空值與對應進度連結）。
