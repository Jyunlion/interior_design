# 完工回報留「給下一個工種的話」

- 日期：2026-12-19
- 狀態：完成
- 需求：#368

## 目標
師傅回報完工時可以留管線位置、注意事項與照片，下一個工種打開自己的進場連結就看得到，交接不漏。

## 範圍
- 包含：完工回報表單的選填文字（≤500 字）與最多 3 張照片；同案後續工種的師傅連結顯示留言卡；設計師在排程分頁看留言並可隱藏或重新顯示；備份還原、分享洩漏檢查、no-login 寫入範圍測試。
- 不包含：LINE 推播通知、跨案顯示、師傅自己隱藏或刪除留言（重送完工回報即覆蓋）。

## 設計方向
- 師傅端：完工回報表單在「說明」下方加一組「給下一個工種的話（選填）」，文字框與「拍管線位置（最多 3 張）」上傳；回報後的完工區塊顯示自己留的話。
- 後續工種：在「設計師交代」下方顯示卡片「上一個工種留言：水電（阿水）・12/20」，內含文字與照片，最近的工種在前，最多 5 張卡。不顯示師傅電話。
- 設計師端：排程分頁該筆工班下方顯示「給下一個工種的話」，按「隱藏（資訊有誤）」後標「已隱藏，師傅看不到」，可「重新給下一個工種看」。
- 版面依 `docs/design.md` 使用體驗：手機單手、按鈕 ≥44px，沿用 `notice`、`photo-grid`。

## 文件整理
- README 師傅連結「完工回報」一行補上交接留言。

## 假設
- 「下一個工種」= 同案、已回報完工的工班 P 對工班 V：V 開始日 ≥ P 結束日，或與 P 重疊但開始得比 P 晚。所有符合的前面工種都顯示（不只最近一個），依 P 結束日由近到遠排序，最多 5 筆。
- 留言日期用完工回報時間（台北日期）。
- 師傅重送完工回報會覆蓋留言與照片；設計師的隱藏狀態保留。

## 技術設計
- 資料：`crew_assignments.handoff_note`、`handoff_hidden_at`；`photos.crew_handoff_assignment_id`（新 photo owner `photoOwnerCrewHandoff`）。不新增資料表，備份照既有通用匯出。
- 上傳沿用 `POST /api/share/{token}/crew-photos`（同一個 blob 路徑），上限改為 `MaxCrewUploads = 10 + 3`；`POST /api/share/{token}/done` 新增 `handoffNote`、`handoffPhotoIds`，只能指定這個連結自己上傳的照片，與完工照片不可重複，完工照片 ≤10、交接照片 ≤3。送出時交接照片改掛 `crew_handoff_assignment_id`、移出完工照片。
- 分享：`shareCrew.handoff`（自己的留言）與 `previousHandoffs`（`trade`、`crewName`、`doneOn`、`note`、`photoIds`）；照片可見性：自己的交接照片，或同案且符合上面規則、未隱藏的前面工種的交接照片。
- 設計師：`CrewAssignment.handoff`（`note`、`photoIds`、`hiddenAt`）；`PUT /api/schedule/{id}/handoff-hidden` `{hidden}`。
- 7 天未掛載的分享上傳清理排除 `crew_handoff_assignment_id`。

## 步驟
1. [x] schema、store（`crew_schedule.go`、`photos.go`、`case_reads.go`、`share_upload_cleanup.go`）
2. [x] httpapi：`crew_handoff.go`、`share.go`、`progress_docs.go`、`schedule.go`
3. [x] 前端：`CrewDone.tsx`、`CrewHandoffs.tsx`、`CrewView.tsx`、`CrewHandoffReview.tsx`、`ScheduleTab.tsx`、`inputs.ts`、`types.ts`、`client.ts`
4. [x] 測試與文件

## 驗證方式
- 測試：`crew_handoff_test.go`（同案後續可見、前面工種與別案看不到、排序、隱藏、寫入範圍與上限）、`share_leak_sweep_test.go`（丙師傅留言只在甲師傅連結與同業連結出現，別案留言任何連結都不出現）、`backup_restore_test.go`、`share_upload_cleanup_test.go`、`share_limit_test.go`；前端 `CrewHandoffs.test.tsx`、`CrewHandoffReview.test.tsx`、`SharePage.test.tsx`。
- 指令：`go test ./internal/httpapi/ ./internal/store/`、`npx vitest run`、lint、typecheck、`npm run build && npm run size`。

## 風險
- 同案很多工種時卡片變多：限 5 筆。
- 完工照片上傳上限從 10 張變成 13 張（含交接照片），送出時仍各自檢查。

## 後續
- 2026-12-19（#374，第 16 輪測試）：
  - 完工照片重複：用真實伺服器重現，原因是交接照片上傳時跟完工照片一樣掛在 `crew_assignment_id`，表單重新掛載（未確認時打開表單、中途按「可以進場，確認」，或重新整理）就把所有已上傳照片預填成完工照片，交接照片清空，師傅只好再上傳，結果完工照片變多。修正：交接照片改用 `POST /api/share/{token}/crew-photos?for=handoff` 上傳，直接掛 `crew_handoff_assignment_id`（完工前後面工種看不到，設計師排程分頁也等完工後才顯示）；已回報完工後不能再上傳交接照片（409）；上傳上限 13 張含兩種；送出時兩張清單可互換。表單預填交接照片，且 `CrewDone` 在未確認與已確認之間保持同一個元件，不會因確認進場而關閉、清空。
  - 上一個工種留言移到進場資訊卡正下方（「可以進場，確認」之上），改成黃底 `notice--warning`。
  - 提早回報完工（進場日前）後，點工「出工回報」不再顯示「進場日起才能回報出工」；沒有任何出工紀錄時整張卡不顯示。
  - 測試：`crew_handoff_test.go`（`TestCrewHandoffUploadsStayOutOfCompletionPhotos`、`TestCrewUploadLimitCountsHandoffUploads`）、`CrewHandoffs.test.tsx`、`CrewLabor.test.tsx`、`CrewHandoffReview.test.tsx`。
