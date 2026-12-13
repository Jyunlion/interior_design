# 首頁「明天」前一晚一次提醒

- 日期：2026-12-13
- 狀態：完成
- PR：自主開發 #195

## 目標
設計師前一晚在首頁一次把明天要進場的師傅和要到場的業主都用 LINE 提醒完，知道還剩誰沒提醒；案件有師傅叫料待處理時「工地」分頁看得到紅點。

## 範圍
- 包含：首頁「明天」區塊（取代原本今明進場工班與業主到場的「明天」列）、一鍵 LINE 提醒（師傅附師傅連結、業主附進度連結）、沒連結時先產生、已提醒標記（localStorage）、案件「工地」分頁紅點。
- 不包含：自動發送、簡訊。

## 設計方向
- 沿用 `.crew-row`（左邊連到案件排程、右邊小按鈕）；按鈕用 LINE 綠，提醒過改灰色「再傳」，列內綠字「✓ 今天已提醒」；標題「明天 還有 N 個沒提醒」。

## 假設
- 「明天要進場」只列明天開始（`starts_on = 明天`）且未完工的排程；連續施工中的師傅已在「今天進場」看得到，不需要每晚提醒。
- 已提醒紀錄以今天（台北日期）＋列 id 存在這台手機，隔天自動清掉；跨裝置不同步。

## 設計
- API：`GET /api/day-reminders?day=YYYY-MM-DD` 一次回傳 `crews`（排程＋現有師傅連結 `shareToken`）與 `appointments`（行程＋業主姓名、案場地址、現有進度連結 `progressToken`）；固定 5 個查詢（排程、行程、兩種連結、業主姓名，用 `ANY(?)`），沒有 N+1；只讀，不建立連結。
- 前端：`TomorrowReminders` 呼叫一次；沒連結時沿用 `POST /api/schedule/{id}/link`／`POST /api/cases/{id}/progress-link`；文字沿用 `crewMessage`、`appointmentMessage`。`UpcomingCrews`、`UpcomingAppointments` 改為只查今天。
- 分頁紅點：`summary.openCrewRequests > 0` 時「工地」顯示紅點，`aria-label`「師傅要的東西 N 項待處理」。

## 步驟
1. [x] 後端 store／API 與測試 — `store/day_reminders.go`、`httpapi/day_reminders.go`
2. [x] 前端區塊、首頁今天區塊調整、分頁紅點與測試 — `TomorrowReminders.tsx`、`lib/dayReminders.ts`、`CaseDetailPage.tsx`

## 驗證方式
- `day_reminders_test.go`（只列明天開始且未完工、封存案件不列、帶現有連結、未登入 401、日期錯 400）；前端元件與 lib 測試；wf-verify 全套。

## 風險
- 已提醒只記在這台手機；換手機或清瀏覽資料會重來。
