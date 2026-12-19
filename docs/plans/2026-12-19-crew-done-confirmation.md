# 師傅完工「確認完工／請師傅補做」

- 日期：2026-12-19
- 狀態：完成
- 需求：#380

## 目標
師傅回報完工後，設計師在排程上「確認完工」或「請師傅補做」（附說明與照片），師傅連結看得到結果並可回報「補做完成」，工種交接前品質有把關。

## 範圍
- 包含：排程分頁每筆已回報完工的工班「確認完工」（可取消）與「請師傅補做」（必填說明 ≤300 字、選填最多 3 張照片）；師傅連結顯示「設計師請您補做」黃框（說明與照片）與「補做完成回報」表單，送出後回到待確認；確認後師傅連結顯示「設計師已確認完工」；兩個動作各有 LINE 文字；首頁「今天要做的事」「師傅完工待確認 N 項」；最近動態「補做完成」；分享洩漏檢查、備份還原。
- 不包含：LINE 推播、補做多輪歷史（只留最近一次）、業主端任何顯示、下一個工種通知規則變更。

## 設計方向
- 設計師（排程分頁該筆工班完工照片與交接留言下方，`crew-review` 區塊）：
  - 待確認：狀態「完工待確認」，按鈕「確認完工」（主要）與「請師傅補做」（次要）。若師傅已回報補做完成，先顯示「X 12/20 14:00 回報補做完成」與說明。
  - 請補做表單：說明文字框（必填、`maxLength` 300）、`PhotoUploader` 最多 3 張、「送出補做要求」與「取消」。
  - 補做中：黃底「已請師傅補做・時間」、說明與照片；按鈕「確認完工」（現場看過沒問題可直接確認）。
  - 已確認：綠字「已確認完工・時間」與「取消確認」。
  - 確認或送出補做後出現 `ShareActions`（「傳到 LINE」「複製文字」「預覽師傅畫面」），文字以 `crewGreeting` 開頭。
- 師傅連結：補做中在進場資訊卡正下方顯示 `notice--warning`「設計師請您補做」（說明、照片、「補做完成回報」表單）；已確認時完工區塊上方顯示 `notice--done`「設計師已確認完工」。進場資訊卡徽章：補做中「請補做」（warning）、已確認「已確認完工」。
- 首頁：`todayTasks` 新增 focus `crewDone`，標籤「師傅完工待確認 N 項」；單一案件直接連到排程分頁，多案用篩選。
- 手機單手、按鈕 ≥44px，沿用 `notice`、`photo-grid`、`button-row`。

## 假設（重大決策）
- 「完工待確認」= 已回報完工、未確認、不在補做中（還沒要求補做，或師傅已回報補做完成）；只算未驗收（`accepted_at IS NULL`）且未封存的案件，避免上線時把已驗收舊案的完工回報全部列成待確認。
- 補做中也可以直接「確認完工」（設計師現場看過沒問題），確認後師傅連結顯示已確認、不再顯示補做框。已確認的工班不能請補做（先取消確認）。
- 再次請補做覆蓋上一次的說明與照片，並清掉師傅的補做完成回報；只保留最近一次。
- 師傅重送完工回報會清掉確認（內容變了要重看），補做狀態不變。
- 補做完成照片沿用補完回報的做法：掛在完工照片（`crew_assignment_id`），計入每個連結 13 張上傳上限；師傅端可再加的張數 = 10 − 現有完工照片。
- 補做說明與照片只給這位師傅自己的連結（和同業連結，它本來就看得到整案）；業主與其他師傅連結看不到。

## 技術設計
- 資料：`crew_assignments.done_confirmed_at`、`rework_requested_at`、`rework_note`、`rework_done_at`、`rework_done_by`、`rework_done_note`；`photos.crew_rework_assignment_id`（新 photo owner `photoOwnerCrewRework`，加入 `casePhotoOwners`）。不新增資料表，備份走既有通用匯出。
- API（設計師）：`PUT /api/schedule/{id}/done-confirmed` `{confirmed}`；`POST /api/schedule/{id}/rework` `{note, photoIds}`（照片用 `POST /api/cases/{id}/photos` 上傳）。未回報完工 → 409；已確認再請補做 → 409。
- API（師傅）：`POST /api/share/{token}/rework-done` `{name, note, photoIds}`，只在補做中可送（否則 409）；照片限送出補做要求後這個連結上傳的完工照片。補完回報與補做完成的照片時間界線互相考慮，避免彼此卸下照片。
- `CrewAssignment.doneConfirmedAt`、`rework`（`requestedAt`、`note`、`photoIds`、`doneAt`、`doneBy`、`doneNote`）；`shareCrew` 帶同樣兩個欄位。分享照片可見性：師傅連結可看自己工班的補做照片。
- 首頁：`CaseSummary.crewDoneToConfirm`，在既有案件摘要 SQL 多一個子查詢（不增加查詢數）；業主進度連結的摘要清為 0。
- 最近動態：`crew_rework_done`「水電補做完成」。
- 前端：`CrewDoneReview.tsx`（設計師）、`CrewRework.tsx`（師傅）、`lib/crewDoneReview.ts`（狀態與 LINE 文字）、`todayTasks.ts`、`CaseListPage.tsx`、`RecentActivity.tsx`、`inputs.ts`、`types.ts`、`client.ts`。

## 步驟
1. [x] schema、store（`crew_done_review.go`、`crew_schedule.go`、`crew_leftover.go`、`photos.go`、`case_reads.go`、`cases.go`、`activity.go`）
2. [x] httpapi：路由、`shareCrew`、照片可見性、業主摘要
3. [x] 前端元件、首頁待辦、最近動態
4. [x] 測試與文件

## 驗證方式
- 測試：`crew_done_review_test.go`（確認／取消、請補做驗證與 409、補做完成回到待確認、照片可見性、首頁計數與已驗收不算、重送完工清掉確認、最近動態）、`share_leak_sweep_test.go`（補做說明與照片只在同業連結出現）、`backup_restore_test.go`；首頁計數放在既有摘要 SQL，`home_query_count_test.go` 不變照樣通過；前端 `crewDoneReview.test.ts`、`CrewDoneReview.test.tsx`、`SharePage.test.tsx`（補做框與補做完成、已確認完工）、`todayTasks.test.ts`、`RecentActivity.test.tsx`；e2e `crew-done-review.spec.ts`（請補做 → 師傅補做完成 → 確認完工，首頁出現待確認）。
- 指令：`go test ./internal/httpapi/ ./internal/store/`（相關測試）、`npx vitest run`（相關檔案）、lint、typecheck、`npm run build && npm run size`。

## 風險
- 上線後未驗收案件裡已回報完工的工班都會列成待確認：可逐筆確認或用「稍後」。
- 補做完成照片與完工照片混在一起：設計師以補做完成時間與說明判斷。
