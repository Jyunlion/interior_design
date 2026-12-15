# 就地填工錢擴到今天與案件排程，存好後 LINE 給師傅確認（自主開發 #267）

- 日期：2026-12-15
- 狀態：完成
- 來源：自主開發 #267（接 #263 [crew-pay-quick-edit](2026-12-15-crew-pay-quick-edit.md)）

## 目標
工錢講好的當下就填上並傳 LINE 留底，不只首頁「明天」能做。

## 做法
- `CrewPayQuickEdit` 也放在首頁「今天進場」與案件「工班排程」沒填議定工錢的列。
- 存好後元件不立刻消失，改顯示「✓ 工錢講好 NT$ X」與「LINE 給師傅確認工錢」連結（存檔與開 LINE 分兩次點，連結由使用者直接點開）；按「完成」才收起並更新該列。
- 訊息 `agreedPayMessage`：「<稱呼>，王宅 水電 12/16–12/18 工錢講好 NT$ 65,000，有問題再跟我說」，稱呼沿用 `crewGreeting`（#176/#183），單日只寫一天；有有效師傅連結時換行附上。
- `PUT /api/schedule/{id}/agreed-pay` 回應多帶 `shareToken`（該排程目前有效的師傅連結，沒有則空字串），不新建連結。

## 假設（重大決策）
- 沒有師傅連結時訊息不附連結，也不為此自動產生（產生連結會讓師傅看到進場資訊，屬「傳給師傅」的動作）。
- 排程表單編輯工錢不加 LINE 按鈕（選配，留待需要時再做）。

## 驗證方式
- `crew_pay_quick_edit_test.go`：回應在沒連結時 `shareToken` 為空、產生連結後帶出同一個 token。
- `crewPay.test.ts`：訊息稱呼、日期區間、單日與附連結。
- `UpcomingCrews.test.tsx`、`ScheduleTab.test.tsx`、`TomorrowReminders.test.tsx`：就地填工錢、LINE 連結內容、按完成後收起並顯示議定工錢。
