# 「我的行程」直接確認進場、設計師看到師傅何時看過

- 日期：2026-12-13
- 狀態：完成
- PR：自主開發 #215

## 目標
師傅在「我的行程」就能確認會到，不用再點進每一筆進場連結；設計師在通訊錄師傅頁看到師傅最後一次看行程的時間。

## 範圍
- 包含：行程頁每筆未確認、已傳進場連結、沒在申請改期的卡片加大按鈕「確認會到」；設計師「我的行程連結」卡顯示「師傅 M/D HH:MM 看過行程」。
- 不包含：在行程頁改期或回報完工（仍走各筆進場連結）、開啟次數。

## 設計
- 資料：`crew_contacts.schedule_last_opened_at`（只記最後一次）。整表備份自動包含；重新產生或停用行程連結時清空（同對帳單）。
- 開啟紀錄：`RecordShareOpen` 依序試 `share_links`、對帳單、行程連結；同一連結 10 分鐘內只算一次（`LinkVisitWindow`），設計師登入預覽不算；分享頁快取命中時同樣補記。
- 確認：`POST /api/share/{token}/visits/{id}/confirm`（`limitShareWrite`，body `{name}`，未知欄位 400）。只有在 token 對應的師傅清單裡的那筆才可確認：同 `crewContactMatch`、案件未封存、未回報完工、`ends_on` ≥ 台北今天，且該筆有未撤銷的進場連結；否則 404 `visit_not_found`，token 不存在 404 `link_not_found`。確認沿用 `ConfirmCrewAssignment`（同進場連結的確認，記名字、清掉改期申請旗標），回傳新的行程頁資料。
- 行程頁 `visits[]` 多回傳 `id`（排程 id，用來指定要確認哪筆；只能確認自己清單裡的）。
- 名字：直接用通訊錄名字（行程連結本來就綁定這位師傅），按鈕下方寫「會以「X」確認」。
- 師傅頁版面：可確認的卡片主要大按鈕改為「確認會到」，「打開進場連結」降為次要；其他卡片不變。

## 步驟
1. [x] schema、store、API 與測試（比對、他人排程、未傳連結、封存、已完工、過去、撤銷、開啟去重）
2. [x] 外洩總掃描與備份還原種子
3. [x] 前端行程頁、設計師卡與測試、文件

## 驗證方式
- `crew_schedule_confirm_test.go`、`share_leak_sweep_test.go`、`backup_restore_test.go`；前端 `SharePage.test.tsx`、`CrewsPage.test.tsx`；wf-verify 全套。

## 風險
- 一鍵確認沒有再問一次；誤按時師傅可到進場連結申請改期，設計師也看得到確認時間。
