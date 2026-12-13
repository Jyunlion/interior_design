# 加入行事曆（師傅進場、業主到場）與「明天」列出叫料

- 日期：2026-12-13
- 狀態：完成
- PR：自主開發 #200

## 目標
師傅在進場連結、業主在進度連結「需要您到場」按「加入行事曆」，把行程存進手機行事曆；設計師首頁「明天」也列出明天要的叫料，不會忘記備料。

## 範圍
- 包含：兩個公開、只讀、以連結 token 限定的單一事件 `.ics` 下載；師傅連結進場資訊卡、進度連結每筆到場行程的「加入行事曆」小按鈕；`GET /api/day-reminders` 多回傳 `crewRequests`。
- 不包含：訂閱式行事曆（設計師已有）、推播、行程異動自動同步到對方手機。

## 設計方向
- 按鈕用 `button--secondary button--small`，放在師傅進場資訊卡導航下方、到場行程每筆的回覆按鈕下方；不搶主要大按鈕。
- 用一般 `<a href download>`，不用 fetch／blob，讓 iOS Safari、Android、LINE 內建瀏覽器自己處理 `.ics`（iOS 會跳「加入行事曆」，LINE 內建瀏覽器可能要先「用預設瀏覽器開啟」）。
- 「明天」區塊叫料列：標題「叫料：品項 數量」，副標「案名・工種・師傅」，連到案件頁（案件頁上方有「師傅要的東西」），不算在「還有 N 個沒提醒」內。

## 設計
- `GET /api/share/{token}/calendar.ics`：只限 `crew` 連結；標題「進場｜工種（案名）」，全天（多天就跨天），地點＝案場地址，說明＝工地須知前幾行＋師傅連結網址；不含金額、業主姓名、其他師傅電話。
- `GET /api/share/{token}/appointments/{id}/calendar.ics`：只限 `progress` 連結，行程要屬於該案件且今天以後（和進度頁顯示的一致），否則 404；有時間就用 UTC 時間、1 小時，沒時間就全天。
- 兩者用 `resolve`（失效／撤銷 404、`Cache-Control: no-store`），另加每個 IP 的讀取次數限制（同行事曆訂閱）；`Content-Type: text/calendar`、`Content-Disposition: attachment; filename="crew-visit-12.ics"`（ASCII）。
- `ical.Calendar` 加 `Download` 模式（不輸出訂閱用的 `X-WR-CALNAME`、`REFRESH-INTERVAL`），`Event.Busy` 輸出 `TRANSP:OPAQUE`。
- `DayReminders.CrewRequests`：一個查詢（`crew_requests` JOIN 排程、案件，`status = open AND needed_on = 日期`、未封存），沒有 N+1。

## 步驟
1. [x] `ical` Download／Busy 與測試
2. [x] 兩個 `.ics` 端點與測試（內容、跳脫、UTC、全天、token 範圍、不外洩）
3. [x] `day-reminders` 叫料與測試
4. [x] 前端按鈕、「明天」叫料列與測試

## 驗證方式
- `ical_test.go`、`share_calendar_test.go`、`day_reminders_test.go`；前端元件測試；wf-verify 全套。

## 風險
- LINE 內建瀏覽器對下載支援不一，按不下去時要改用外部瀏覽器開啟；行程改了不會自動更新已存進手機的事件（重新按一次會用同一個 UID 覆蓋，視行事曆 App 而定）。
