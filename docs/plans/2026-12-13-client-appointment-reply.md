# 業主回覆到場行程

- 日期：2026-12-13
- 狀態：完成
- PR：自主開發 #194

## 目標
業主在進度連結「需要您到場」直接按「可以到」或「想改時間」（附想改的日期、選填時間與一句話），設計師在案件與首頁看到並一鍵改時間，不用另外回 LINE。

## 範圍
- 包含：業主頁每筆今天起的行程兩個按鈕與回覆狀態（可改回覆）；設計師案件「業主到場」顯示回覆，改期需求可「改成這個時間」「維持原時間」「LINE 回覆業主」；首頁「業主與師傅最近的回覆」與案件提醒標籤；設計師改日期／時間清除舊回覆；備份還原與案件下載。
- 不包含：自動提醒、多位受邀者。

## 設計方向
- 沿用 `CrewReschedule` 的改期表單：日期 chip（明天、後天、下週同一天）、原生 `date`/`time`、一句話 `maxLength=100`、姓名用 `useSignerName` 記住。
- 回覆狀態用 badge：已回覆可以到（綠）、已請求改時間（黃），下方顯示想改的時間與留言。

## 假設
- 只能回覆今天起的行程；想改的日期不可早於今天。
- 「改成這個時間」：業主沒填時間就保留原本的時間。
- 業主再回覆會覆蓋前一次回覆；設計師改日期或時間（標題、地點、備註不算）就清掉回覆。

## 設計
- `case_appointments` 加 `reply_status`（''/ok/reschedule）、`reply_by`、`reply_at`、`reply_starts_on`、`reply_starts_at`、`reply_message`；通用備份自動包含，還原測試種子加一筆回覆。
- API：`POST /api/share/{token}/appointments/{id}/reply`（`limitShareWrite`，只限進度連結且行程屬於該案）、`POST /api/appointments/{id}/reschedule/accept`、`/dismiss`。
- 進度連結行程多給 `id` 與 `reply`（狀態、想改時間、留言、姓名）；設計師 `Appointment.reply`。
- 首頁：活動 `appointment_ok`／`appointment_reschedule`，改期活動附 `appointment` 讓首頁直接按「改成這個時間」與「LINE 回覆業主」；案件摘要 `appointmentRequests` → 提醒標籤「業主想改到場時間 N 個」。

## 步驟
1. [x] schema、store、API 與測試
2. [x] 活動、摘要、備份與案件下載
3. [x] 前端：業主頁回覆、案件與首頁處理、LINE 文字

## 驗證方式
- `appointments_test.go`（回覆、改期接受／維持、改時間清除、跨案拒絕、限流連結種類）、活動與備份測試；前端 lib 與元件測試；wf-verify 全套。

## 風險
- 進度連結行程多露出 `id`（只是本案行程流水號，伺服器檢查屬於該案）。
