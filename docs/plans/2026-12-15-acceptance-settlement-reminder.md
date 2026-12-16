# 驗收簽名、完工結算單等太久 LINE 提醒業主

- 日期：2026-12-15
- 狀態：完成
- PR：[#293](https://github.com/Jyunlion/interior_design/pull/293)

## 目標
驗收簽名與完工結算單也會卡在業主那邊。傳出後業主遲遲沒簽時，跟報價、變更單、會議紀錄一樣一鍵開 LINE 帶好禮貌的提醒與連結，並記下提醒次數。

## 範圍
- 包含：缺失分頁、結算單頁與案件「等業主處理」的驗收、結算單列顯示「LINE 提醒業主」與「上次提醒 M/D・共 N 次」。
- 不包含：自動排程提醒、首頁卡片按鈕。

## 設計方向
沿用 #247：頁面用共用 `ClientWaitReminder`（`notice--warning`＋`button--line button--small`），等業主處理列沿用既有按鈕列。

## 文件整理
無

## 假設
- 「等太久」沿用 `followUpDays`（3 天，以台北日期計）；後端只檢查狀態，不擋未滿 3 天。
- 驗收：要有有效驗收連結、還沒簽、沒有待改善缺失（與「等業主處理」列一致）。等待從「驗收連結建立」與「最後一項缺失改善完」兩者較晚的時間起算。新增缺失或把缺失改回待改善時清掉提醒紀錄（驗收又回到等設計師），業主簽認時也清掉。
- 結算單：只限最新版、還沒簽、內容沒變動、連結有效。從產生（更新）時間起算；金額變動後按「更新結算單」會重新整理同一版並清掉提醒紀錄，業主簽名時也清掉；新版從 0 次開始。
- 訊息：驗收「（稱呼）您好，「案名」驗收時提到的 N 項缺失都已經改善完成（沒有缺失時：已經完工，驗收連結之前傳給您了），不知道您看過了嗎？…麻煩在連結上簽認驗收…」；結算單「…之前傳給您「案名」的完工結算單（本次尾款 NT$ X），不知道您看過了嗎？…麻煩在連結上簽名確認…」，尾款 0 以下不提金額，都附連結。

## 技術設計
- `cases.acceptance_reminded_at`、`acceptance_remind_count`；`settlements.last_reminded_at`、`remind_count`（不新增資料表，備份照舊涵蓋）。
- `POST /api/cases/{id}/acceptance-reminded`（回 `{lastRemindedAt, remindCount}`）、`POST /api/settlements/{id}/reminded`（回結算單）。
- `ClientTodoSources.AcceptanceShare` 帶連結、建立時間與提醒；驗收列帶 `since` 與只給設計師的 `fixedCount`；結算單列帶提醒紀錄。`SettlementRecord.lastRemindedAt/remindCount` 只給設計師，業主連結用 `ForClient()` 清掉。
- 缺失分頁從 `client-todos` 取得驗收列；結算單頁用 `issuedAt` 算等待天數。

## 步驟
1. [x] schema、store、handler、清除時機
2. [x] 前端訊息、按鈕與次數
3. [x] 前後端測試、README

## 驗證方式
- 測試：`acceptance_settlement_reminders_test.go`（次數、等待起算、改回待改善／新增缺失／簽認／更新結算單／簽名清除、業主連結與進度頁不外流）、外流掃描加入已提醒結算單、備份還原種子加入兩種提醒、`clientReminders.test.ts`、`PunchTab`／`SettlementPage`／`WaitingOnClient` 元件測試
- 指令：wf-verify 全套

## 風險
- 提醒紀錄是「按了按鈕」不是「真的傳出」，與其他提醒相同。
