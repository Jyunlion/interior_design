# LINE 提醒業主簽報價、提醒新客填需求調查

- 日期：2026-12-15
- 狀態：完成

## 目標
報價快到期或已過期、需求調查傳出去好幾天還沒填時，設計師不必自己想措辭，一鍵開 LINE 帶好禮貌的提醒文字與連結，並記下上次提醒日。

## 範圍
- 包含：報價頁有效期限區塊與案件「等業主處理」的報價列，在已送出且 0–3 天內到期或已過期時顯示「LINE 提醒業主」；[洽談中的客人](2026-12-22-lead-pipeline.md)頁未填（含已看過、未填）且產生滿 2 天的連結顯示「LINE 提醒填寫」；兩者都記錄並顯示「上次提醒 M/D」。
- 不包含：自動排程提醒、LINE 官方帳號推播、首頁卡片上的按鈕（首頁仍只顯示到期提示）。

## 設計方向
沿用逾期請款提醒（`button--line` 小按鈕、按下即開 LINE 分享並記錄）與 `muted` 小字「上次提醒 M/D」。

## 假設
- 快到期的訊息：「（稱呼）您好，之前傳給您的報價有效到 12/31（四），如果有任何想調整的地方歡迎跟我說，確認沒問題的話可以點連結簽名：」＋連結。
- 已過期的報價業主不能簽，訊息不附連結，改問要不要更新報價或延長期限；「延長 30 天」是主按鈕，提醒退成次要（[payment-request-clarity](2026-12-22-payment-request-clarity.md)）。
- 稱呼規則沿用 `toCaseClient`（[my-own-wording](2026-12-26-my-own-wording.md)）（案名已含業主姓名只說「您好」），需求調查用建立時填的稱呼。
- 撤回報價（回到草稿）時清掉提醒紀錄。

## 技術設計
- `quotes.last_reminded_at TEXT`、`client_intakes.last_reminded_at TEXT`。
- `POST /api/quotes/{id}/reminded`（只限已送出）、`POST /api/client-intakes/{id}/reminded`（只限未填）。
- `Quote.lastRemindedAt`、`ClientIntake.lastRemindedAt`；業主連結看到的報價清掉（分享外流掃描已禁止 `lastRemindedAt`）。等業主處理的報價列帶 `lastRemindedAt`。
- 前端訊息在 `lib/clientReminders.ts`。

## 風險
- 提醒紀錄是「按了按鈕」不是「真的傳出」，與逾期請款提醒相同。
