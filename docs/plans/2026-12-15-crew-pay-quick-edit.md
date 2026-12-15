# 首頁點「還沒講好工錢」就地填議定工錢（自主開發 #263）

- 日期：2026-12-15
- 狀態：完成
- 來源：自主開發 #263（接 #255 [crew-last-pay-contact](2026-12-15-crew-last-pay-contact.md)、#249 [crew-repeat-pay-reminder](2026-12-15-crew-repeat-pay-reminder.md)）

## 目標
首頁「明天」看到師傅「還沒講好工錢」，講好後當場填上，不用進案件排程找那一筆。

## 做法
- 後端新增 `PUT /api/schedule/{id}/agreed-pay`，body 只有 `{ agreedPay }`（`CrewAgreedPayInput`），只更新 `agreed_pay`；工種、師傅、日期、備註與師傅確認都不動。0 或 null 清掉，範圍與排程表單相同（1～`MaxCrewClaimAmount`）。
- 前端 `CrewPayQuickEdit`：「還沒講好工錢・填上 ›」移到師傅列下方成為按鈕（原本在列連結裡，不能巢狀互動元素）；點開後查 `crew-last-pay`，同工種有紀錄就帶入金額並顯示 `lastPayHint`（「上次 NT$ X（案名 M/D），已帶入，可以改」），不同工種只提示不帶入；沒名字的師傅不查。存了以後更新該列 `agreedPay`，標記消失。

## 假設（重大決策）
- 不改用既有 `PUT /api/schedule/{id}`：它是整筆取代，只送工錢會清掉其他欄位；從首頁資料組整筆再送又可能蓋掉別處剛改的內容。另開只改工錢的端點最安全。

## 驗證方式
- `crew_pay_quick_edit_test.go`：只改工錢、其他欄位與師傅確認保留、未知欄位 400、範圍與 404、明天提醒帶出新工錢、0 清掉。
- `TomorrowReminders.test.tsx`：點標記查上次工錢並帶入、送出 body 只有 `agreedPay`、存後標記消失；沒紀錄時欄位空白且不能存、取消回到標記。
