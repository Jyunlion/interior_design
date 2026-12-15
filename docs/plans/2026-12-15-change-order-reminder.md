# 變更單逾期 LINE 提醒業主、提醒記次數

- 日期：2026-12-15
- 狀態：完成
- PR：

## 目標
變更單送出後超過回覆期限業主還沒簽，設計師一鍵開 LINE 帶好禮貌的提醒（附簽名連結與這張單對金額、完工日的影響）；報價、需求調查、變更單的提醒都記下次數，催了幾次一眼看得到。

## 範圍
- 包含：變更單頁（已送出、回覆期限已過）與案件「等業主處理」的變更單逾期列顯示「LINE 提醒業主」；三種提醒都顯示「上次提醒 M/D・共 N 次」。
- 不包含：自動排程提醒、首頁卡片上的按鈕、沒設回覆期限的變更單（沒有逾期可言）。

## 設計方向
沿用 #236 報價提醒：`button--line button--small`、`muted` 小字。變更單頁逾期時用 `notice--warning` 區塊「回覆期限 M/D 已過，業主還沒簽」取代原本「請業主於 M/D 前回覆」。

## 文件整理
無

## 假設
- 訊息：「（稱呼）您好，之前傳給您的變更單「#N 標題」回覆期限是 M/D（週），不知道您看過了嗎？這張變更單追加／減少 NT$ X（，完工日會延後 N 天）。有任何疑問或想調整的地方都歡迎跟我說，確認沒問題的話可以點連結簽名：」＋連結；金額 0 時說「金額不變」，工期 0 天不提完工日。稱呼沿用 `clientGreeting`。
- 「逾期」= 回覆期限早於今天（與「變更單超過回覆期限」一致）；後端只檢查「已送出」，跟報價提醒一樣不擋還沒逾期的單。
- 撤回變更單（回到草稿）時清掉提醒紀錄與次數，與報價相同。
- #236 已記過提醒日但沒有次數的報價、需求調查，部署時補成 1 次；次數為 0 時畫面只顯示日期。

## 技術設計
- `change_orders.last_reminded_at TEXT`、`remind_count`；`quotes`、`client_intakes` 加 `remind_count`，記錄提醒時 +1。
- `POST /api/change-orders/{id}/reminded`（只限已送出）。
- `ChangeOrder.lastRemindedAt/remindCount`、`Quote.remindCount`、`ClientIntake.remindCount`；`ChangeOrder.ForClient()` 清掉成本與提醒，業主單張連結與進度頁都用它；等業主處理列帶 `remindCount`、`extraDays`（只給設計師）。
- 前端訊息在 `lib/clientReminders.ts`，變更單頁按鈕在 `components/ChangeOrderReminder.tsx`。

## 步驟
1. [x] schema、store、handler、業主端清除
2. [x] 前端訊息、按鈕與次數
3. [x] 前後端測試、README

## 驗證方式
- 測試：`client_reminders_test.go`（變更單提醒、次數、撤回清除、業主連結與進度頁不外流）、外流掃描加入已提醒變更單、`clientReminders.test.ts`、`ChangeOrderPage`／`WaitingOnClient`／`QuotePage`／`ClientIntakesPage` 元件測試
- 指令：wf-verify 全套

## 風險
- 提醒紀錄是「按了按鈕」不是「真的傳出」，與其他提醒相同。
