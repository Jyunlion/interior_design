# 排程可設「週日也上工」

- 日期：2026-12-16
- 狀態：完成
- 來源：自主開發 #290

## 目標
#283 讓兩週工班行程與首頁「今天進場」預設不列週日；趕工時師傅週日也會進場，設計師需要能標出來。

## 範圍
- 包含：排程新增／編輯表單的「週日也上工」勾選（預設不勾）；勾了之後排程區間內每個週日照常列在兩週工班行程與「今天進場」（完工日之後仍不列）；師傅進場連結的進場資訊在日期下方寫「週日也上工」。
- 不包含：施工日誌帶入工班、師傅「我的行程」、行事曆檔、LINE 進場訊息文字。

## 假設（重大決策）
- 這是每筆排程的設定，不是全域設定；不勾時沿用 #283 規則（進場日、結束日或完工日剛好是週日才列）。
- 師傅連結只多一個布林值，不含其他新資料。

## 技術設計
- `crew_assignments.sunday_work BOOLEAN NOT NULL DEFAULT false`（schema.sql 末尾）；`CrewAssignmentInput.SundayWork`、`shareCrew.SundayWork`；備份沿用整表匯出，還原測試種子勾一筆。
- 前端 `crewAssignmentInput` 加 `sundayWork`；`scheduledCrewsOnDay` 的週日判斷改為 `isSunday && !sundayWork`。

## 驗證方式
- `schedule_sunday_work_test.go`、`backup_restore_test.go`、`frontend_contract_test.go`；`schedule.test.ts`、`ScheduleTab.test.tsx`、`SharePage.test.tsx`；wf-verify 全套。
