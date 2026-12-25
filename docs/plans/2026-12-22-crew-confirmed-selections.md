# 師傅連結顯示業主確認過的選材

- 日期：2026-12-22
- 狀態：完成
- 需求：#419
- PR：[#488](https://github.com/Jyunlion/interior_design/pull/488)

## 目標
師傅打開進場連結就看得到業主確認過的磁磚、油漆、五金，不會裝錯；還沒確認的先不要動。

不做：「我的行程」連結、材料下訂自動帶工種、伺服器端猜工種。

## 規則
- 工種選填，用 chip 選或自己打；依項目名稱預填：先沿用同名選材（同位置優先）的工種，再看關鍵字，有排程的工種優先並用排程的寫法。設計師改過後就不再跟著項目變。
- 只有同工種（`domain.SameTrade`）看得到；沒設工種、業主沒選的都不給。
- 已確認：位置、項目、規格、備註、照片，以及[面材表](2026-12-23-surface-schedule.md)寫的用在哪一面（價差還沒簽的不寫）。備註在業主的選材頁一律看得到，所以也給師傅。
- 待確認：只有位置、項目，每個位置＋項目一列；API 不回傳規格、備註與照片。
- 業主都不喜歡、或有價差而變更單還沒簽的，也算先不要施作，見 [selection-price-difference](2026-12-22-selection-price-difference.md)。
- 不回傳金額、業主姓名、確認人。
- 選材頁的一行提醒：沒設工種、且猜得到的工種有未完工排程時，寫項數，展開後逐項「設為泥作」一鍵設定。

## 畫面

- 「業主選定的材料」（`CrewSelections`）收合並寫項數，不能做的另外列在「先不要做」（[crew-link-priority](2026-12-22-crew-link-priority.md)）；展開後待業主確認的排最前面，只寫位置、項目與紅字「還在等業主確認，先不要施作」；再來是有價差、變更單還沒簽的，紅字「款式定了，價錢還沒簽，先等設計師通知」，不寫金額。

## 重大決策
- 同一「位置＋項目」重新選材時，師傅只看最新的：業主想換已定的那項時顯示原本那款並請師傅暫停（[swap-decided-material](2026-12-25-swap-decided-material.md)），確認後只顯示最後確認的那筆。舊的照列會讓師傅裝到舊款。
- 補工種走獨立路由，只動 `trade`，業主確認的內容與確認紀錄不變。

## 技術設計
- `material_selections.trade TEXT NOT NULL DEFAULT ''`；`SelectionInput.trade`。
- `PUT /api/selections/{id}/trade`：`{trade}`，任何狀態可改。
- `GET /api/share/{token}`（`crew`）加 `crew.selections[]{location, item, spec?, note?, surfaces?, photoIds, waiting}`；`POST /api/schedule/{id}/link` 與 `GET /api/day-reminders` 的師傅加 `selections{confirmed, waiting}` 給 LINE 文字用。
- 篩選集中在 `store/crew_selections.go`；照片權限 `CrewSelectionPhotoVisible` 用同一份結果，看得到的照片與畫面列出的完全一致。
- 分享快取沿用全站資料版本，任何寫入都會失效。
- 前端：`lib/selectionTrades.ts`（猜工種、chip、提示）、`SelectionTradeField`、`share/CrewSelections`。

## 風險
- 關鍵字猜測可能不準，畫面上看得到也改得掉。
- 位置空白的同名項目視為同一處（與業主確認時的選項規則一致），不同處要填位置。
