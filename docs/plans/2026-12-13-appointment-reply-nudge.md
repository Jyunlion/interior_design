# 業主到場行程標示回覆狀態、LINE 內建瀏覽器提示

- 日期：2026-12-13
- 狀態：完成
- PR：自主開發 #214

## 目標
到場前確定業主會來：首頁「明天」與案件「業主到場」每筆標示業主回覆狀態；還沒回覆時 LINE 提醒多一句請業主在連結按「可以到」；業主或師傅在 LINE 內建瀏覽器按加入行事曆時，提示改用預設瀏覽器開啟。

## 範圍
- 包含：回覆狀態徽章（業主可以到／業主想改時間／業主還沒回覆）、LINE 提醒文字加一行、LINE 內建瀏覽器提示（進度連結到場行程、師傅連結、師傅「我的行程」訂閱按鈕）。
- 不包含：自動催回覆、`openExternalBrowser` 參數自動跳出。

## 設計方向
- 徽章沿用 `.badge`：可以到 `badge--confirmed`、想改時間 `badge--overdue`（設計師要處理）、還沒回覆 `badge--attention`。案件列表只在今天以後的行程顯示，已過的不顯示。
- LINE 提示用 `.hint` 小字放在按鈕下方，按鈕照樣可點。

## 設計
- 後端：`/api/day-reminders` 的行程已用 `ListAppointmentsBetween` 一次帶出 `reply`（同一個查詢，沒有 N+1），只補測試。
- 前端：`lib/appointments.ts` 新增 `appointmentReplyState`；`appointmentMessage` 在有連結且 `reply` 為空時加「方便的話請在連結裡按「可以到」或「想改時間」回覆我，謝謝！」。`lib/lineBrowser.ts` 的 `isLineInAppBrowser`（UA 含 `Line/`）＋ `LineBrowserHint` 元件，放進 `AddToCalendarLink` 與 `CrewScheduleView`。

## 步驟
1. [x] 後端測試 — `httpapi/day_reminders_test.go`
2. [x] 前端徽章、提醒文字、LINE 提示與測試

## 驗證方式
- `go test ./...`、`npm test`、lint、typecheck、build、size。
