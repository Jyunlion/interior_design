# 清理分享連結的閒置上傳照片

- 日期：2026-12-15
- 狀態：完成

## 目標
業主、師傅、預約表單從分享連結「先上傳、送出時才附上」的照片，沒送出就一直留在資料庫和 Cloud Storage。每日排程在備份後清掉上傳 7 天以上仍沒附到任何紀錄的照片。

## 範圍
- 包含：`photos` 新增 `link_upload` 標記（分享連結上傳一律標記，既有資料依舊欄位回填）；`client_intake_photos` 未保留（`NOT kept`）的照片；每日備份成功後清理；結構化 log 與回應摘要。
- 不包含：設計師上傳的照片（含沒附上的）；介面。

## 設計方向
不適用（無介面）。

## 假設
- 「已附上」＝任一歸屬欄位（施工日誌、變更單、缺失、修繕回報、選材、支出、報修、師傅排程、業主需求、師傅需求／請款、業主待辦）有值，或被轉帳回報（`payment_transfer_reports.photo_id`）引用。師傅排程照片（`crew_assignment_id`）與缺失修好照片（`punch_fix_item_id`）在送出前設計師就看得到，視為已附上；回報完工時沒勾選而被拆下的才算閒置。補修回報沒附上的照片改為回報後立刻刪除（見 [第十三輪檢查](2026-12-28-public-write-hardening-r13.md)）。
- 設計師在別處用到的照片（前後對照、案件封面、業主首頁照片、週報、圖面標記、提案、點交項目、作品集來源、照片尺寸、缺失圈位置與再改善照片）也算已附上：立刻刪除、每日清理都不動它，師傅也不能自己拿掉，只隨刪案一起刪。清單是 `store/photo_references.go`，新增指向 `photos` 的欄位要加進去（`TestPhotoCleanupKnowsEveryUseOfAPhoto` 會檢查）。
- 預約表單照片：送出時沒勾的會立即刪除，所以 `NOT kept` 且 7 天以上＝從沒送出（或之後修改表單時新傳但沒勾）。

## 技術設計
- 各流程原本的「待附上」表示：業主照片 `client_upload` 且無歸屬；轉帳截圖 `transfer_milestone_id` 且沒被回報引用；師傅需求／請款 `crew_*_assignment_id` 標記但 `crew_request_id`／`crew_claim_id` 為空；師傅排程與缺失修好照片送出時把沒選的歸屬設成 NULL，之後與設計師的閒置照片無法分辨，所以新增 `link_upload`。
- `store.PruneStaleShareUploads`：先列出候選 id（每類最多 500），逐張開交易 `SELECT ... FOR UPDATE`（再次確認條件）→ 刪 blob → 刪資料列。刪 blob 失敗就回滾，資料列保留、隔天重試，計入 `failedFiles`（決定：寧可多留，不留下指向不存在檔案的資料列）。blob 不存在視為成功（`Dir`／`GCS` 的 `Delete` 已忽略 not found）。
- `runAutoBackup` 成功後才清理（`daily-backup` 與 `daily-digest` 都會跑）；備份失敗就不清。清理失敗只記 log，不讓備份工作回錯誤。
- 冪等：條件含 `created_at < now-7d` 與未附上，重跑找不到就是 0。

## 風險
- 部署後第一次排程會刪除正式資料中符合條件的照片列與檔案（設計中的產品行為）。
- 此版之前已在完工回報被拆下的師傅照片無法辨識，不會被清理。
