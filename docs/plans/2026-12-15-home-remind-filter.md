# 首頁「該提醒業主」篩選與一鍵 LINE 提醒

- 日期：2026-12-15
- 狀態：完成
- PR：[#299](https://github.com/Jyunlion/interior_design/pull/299)

## 目標
#256 讓案件卡標出「該提醒業主（N 份）」，但設計師還是要一案一案點進去。首頁加一個快速篩選，只看該提醒的案件；只有一份要提醒時直接在卡片上傳 LINE。

## 範圍
- 包含：首頁快速篩選 chip「該提醒業主（N）」、只有一份到期時案件卡下方「LINE 提醒業主」兩步驟按鈕、提醒判斷搬到共用模組。
- 不包含：後端改動、一次提醒多份文件。

## 設計方向
沿用 `chip-link`／`chip-link--active` 當篩選鈕，放在搜尋與階段篩選下方；LINE 按鈕在卡片連結外（避免巢狀可點元素），靠右小按鈕，與「等業主處理」的「LINE 提醒業主」同樣式。

## 文件整理
無

## 假設
- N 是「有該提醒文件的案件數」，不是文件數；N 為 0 且沒開啟篩選時不顯示 chip；封存列表不顯示。
- 開啟篩選時跟選了階段一樣，首頁其他提醒區塊收起，只留案件卡。
- 卡片的 LINE 按鈕只在 `clientRemindsDue` 剛好 1 時出現；點了才讀該案業主待辦（不在摘要放分享 token，也不在首頁一次讀所有案件），讀完換成「準備好了，傳 LINE 提醒業主」，第二下直接開 LINE（使用者直接點擊，手機不會擋）並記錄提醒，與「等業主處理」按鈕同一支 API。
- 讀回來後若到期文件不是剛好一份（資料已變），直接開案件並捲到「等業主處理」。
- 記錄成功後首頁把該案 `clientRemindsDue` 減 1，標示、按鈕與 chip 數字立即更新。

## 技術設計
- `lib/clientTodoReminders.ts`：`canRemindTodo`、`remindedRecently`（3 個台北日，與後端 `countRemindsDue` 一致）、`remindersDue`、`todoReminderMessage`、`recordTodoReminder`；`WaitingOnClient` 改用它。
- `components/CaseRemindButton.tsx`：兩步驟按鈕；`CaseListPage` 加 `remindOnly` 篩選與 `markReminded`。

## 步驟
1. [x] 抽出共用提醒模組
2. [x] 首頁篩選與卡片 LINE 按鈕
3. [x] 測試、README

## 驗證方式
- 測試：`clientTodoReminders.test.ts`（可提醒、3 天內提醒過、請款不算）、`CaseListPage.test.tsx`（篩選、無到期不顯示、兩步驟開 LINE 並記錄、到期不是一份時導向、2 份不顯示按鈕）、既有 `WaitingOnClient.test.tsx`
- 指令：wf-verify 全套

## 風險
- 記錄的是「按了按鈕」不是「真的傳出」，與其他提醒相同。
