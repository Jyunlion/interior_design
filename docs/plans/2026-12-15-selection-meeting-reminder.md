# 會議紀錄、選材等太久 LINE 提醒業主

- 日期：2026-12-15
- 狀態：完成
- PR：[#286](https://github.com/Jyunlion/interior_design/pull/286)

## 目標
會議紀錄與選材也會卡在業主那邊。傳出後業主遲遲沒確認時，跟報價、變更單一樣能一鍵開 LINE 帶好禮貌的提醒與確認連結，並記下提醒次數。

## 範圍
- 包含：會議紀錄分頁、選材分頁與案件「等業主處理」的會議紀錄、選材列顯示「LINE 提醒業主」與「上次提醒 M/D・共 N 次」。
- 不包含：自動排程提醒、首頁卡片按鈕、回覆期限（兩者都沒有期限欄位）。

## 設計方向
沿用 #240 變更單提醒：分頁用 `notice--warning` 區塊（「傳出 N 天，業主還沒確認」）＋ `button--line button--small`；等業主處理列沿用既有按鈕列。共用元件 `components/ClientWaitReminder.tsx`。

## 文件整理
無

## 假設
- 「等太久」沿用首頁的 `followUpDays`（3 天）：會議紀錄從送出日、選材從「選材連結建立」與「最早一筆待選項目建立」兩者較晚的時間起算（以台北日期計）。後端只檢查狀態，與報價提醒一樣不擋未滿 3 天。
- 會議紀錄只限「已傳給業主」；修改已傳出的會議紀錄會回到草稿，清掉提醒紀錄與次數。
- 選材是整案一個連結：提醒紀錄記在 `cases`；業主確認選材、或設計師刪到沒有待選項目時清掉，下一批選材從 0 次開始。
- 訊息：會議紀錄「（稱呼）您好，之前傳給您 M/D（週）「主題」的會議紀錄，不知道您看過了嗎？…確認沒問題的話麻煩點連結按確認…」；選材「…之前傳給您的選材還有 N 項等您確認…材料需要提早訂貨…」，都附連結。

## 技術設計
- `meeting_notes.last_reminded_at`、`remind_count`；`cases.selections_reminded_at`、`selections_remind_count`（不新增資料表，備份照舊涵蓋）。
- `POST /api/meetings/{id}/reminded`（只限已傳出）、`POST /api/cases/{id}/selections-reminded`（要有有效選材連結且有待選項目，回 `{lastRemindedAt, remindCount}`）。
- `MeetingNote.ForClient()` 清掉提醒資料，會議紀錄連結用它；`ClientTodoSources.SelectionsShare` 帶連結、建立時間與提醒；等業主處理的選材列現在有 `since`／`waitingDays`。
- 選材分頁從 `client-todos` 取得選材列的等待天數與提醒紀錄。

## 步驟
1. [x] schema、store、handler、業主端清除
2. [x] 前端訊息、按鈕與次數
3. [x] 前後端測試、README

## 驗證方式
- 測試：`selection_meeting_reminders_test.go`（次數、等待起算、修改／確認／刪除清除、業主連結與進度頁不外流）、外流掃描加入已提醒會議紀錄與選材、`clientReminders.test.ts`、`MeetingsTab`／`SelectionsTab`／`WaitingOnClient` 元件測試
- 指令：wf-verify 全套

## 風險
- 提醒紀錄是「按了按鈕」不是「真的傳出」，與其他提醒相同。
