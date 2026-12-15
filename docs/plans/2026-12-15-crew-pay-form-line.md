# 排程表單存好工錢後 LINE 給師傅確認，可產生連結附上（自主開發 #272）

- 日期：2026-12-15
- 狀態：完成
- 來源：自主開發 #272（接 #267 [crew-pay-inline-line](2026-12-15-crew-pay-inline-line.md)）

## 目標
不論在哪裡填工錢，講好的當下都能傳 LINE 給師傅留底；沒傳過師傅連結時也能順手附上。

## 做法
- 共用元件 `AgreedPayConfirm`（「✓ 工錢講好 NT$ X」、「LINE 給師傅確認工錢」、「完成」），`CrewPayQuickEdit` 與排程表單都用它。
- 案件「工班排程」：新增時填了工錢、或編輯時工錢有新填或改動（`agreedPayChanged`），存好後顯示這一步；新增的出現在表單下方，編輯的出現在該列。工錢沒動或清空不顯示。
- `PUT /api/schedule/{id}` 回應多帶 `shareToken`（同 agreed-pay，只回現有有效師傅連結，不新建）；新增的排程一定沒有連結。
- 沒有連結時多一個「產生連結並附上」：呼叫「傳給師傅」用的 `POST /api/schedule/{id}/link` 產生連結，訊息改附連結，再由使用者直接點 LINE 按鈕開啟（產生與開 LINE 分兩次點，避免瀏覽器擋彈出視窗）。首頁就地填工錢也因共用元件一併有這個選項。

## 假設（重大決策）
- 產生連結仍要使用者明確按下，不自動產生（沿用 #267：師傅看得到進場資訊屬「傳給師傅」的動作）。

## 驗證方式
- `crew_pay_quick_edit_test.go`：編輯排程回應沒連結時 `shareToken` 為空、產生連結後帶出同一個 token、不存在的排程 404。
- `crewPay.test.ts`：`agreedPayChanged`。
- `ScheduleTab.test.tsx`：新增帶工錢→LINE 訊息→產生連結後訊息附連結；不填工錢不出現；編輯工錢沒動不出現、改動後附現有連結。
