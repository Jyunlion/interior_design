# 師傅通訊錄列各工種上次議定工錢、明天提醒標「還沒講好工錢」（自主開發 #255）

- 日期：2026-12-15
- 狀態：完成
- 來源：自主開發 #255（接 #249 [crew-repeat-pay-reminder](2026-12-15-crew-repeat-pay-reminder.md)）

## 目標
打電話給師傅談價前，在通訊錄就看得到他每個工種上次談好的工錢；明天要進場但還沒講好工錢的師傅，在首頁提醒列就看得出來。

## 做法
- `GET /api/crew-contacts/{id}` 多回 `lastPays`：用通訊錄師傅比對排程的同一規則（名字、別名、電話，`crewContactMatch`），只算有填議定工錢的排程，每個工種（去頭尾空白）取進場日最新的一筆；一次 `DISTINCT ON` 查詢，工種變多查詢數不變。依進場日新到舊排。
- `CrewContactPage` 聯絡資料卡列「水電 上次議定 NT$ 65,000（王宅 11/1）」。
- 首頁「明天」師傅列：`agreedPay` 是 null 時顯示「還沒講好工錢」（`text-warning`）。只在畫面上，LINE 提醒文字不變。`day-reminders` 原本就帶 `agreedPay`，後端不用改。

## 假設（重大決策）
- 通訊錄每工種只列最新一筆，不列歷史或平均（要看全部去各案排程）。
- 「還沒講好工錢」只看該筆排程有沒有填議定工錢，不管同工種過去有沒有談過。

## 驗證方式
- `crew_contact_last_pay_test.go`：每工種最新、跳過沒填工錢、別名與電話比對、查詢數不隨工種增加、明天提醒帶 `agreedPay`。
- `CrewsPage.test.tsx`、`crewPay.test.ts`、`TomorrowReminders.test.tsx`（只標沒工錢的列、LINE 文字不含「工錢」）。
