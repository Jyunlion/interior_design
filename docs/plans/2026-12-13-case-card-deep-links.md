# 首頁案件卡直達對應分頁、叫料標示「已傳 LINE」

- 日期：2026-12-13
- 狀態：完成
- PR：自主開發 #217

## 目標
首頁案件卡的每個提醒點進去直接開對應分頁，少點一次；師傅叫料回覆傳過 LINE 會留下「✓ 已傳 LINE M/D」，不重複傳。

## 設計
- `caseCardPath`（`lib/attention.ts`）依 `cardDestinations` 的順序，第一個成立的提醒決定 `?tab=` 或 `#錨點`；都不成立就開案件預設分頁。師傅停工排第一（[home-pending-followups](2026-12-22-home-pending-followups.md)）。從首頁某一列篩選後點卡，改為直達那件事（[case-page-alerts](2026-12-22-case-page-alerts.md)）。
- 叫料 LINE 紀錄：`crew_requests.line_sent_at`；設計師端點 `POST /api/crew-requests/{id}/line-sent` 記錄時間並回傳叫料。前端在「傳到 LINE」或「複製文字」（`ShareActions.onShared`）時呼叫，包含處理後確認、「LINE 回覆師傅」、「先回覆收到」。標記已處理或改回待處理會清掉 `line_sent_at`，因為之後要傳的是新訊息。
- 標記已處理後的確認畫面期間，該筆叫料的狀態徽章立即顯示「已處理」（用回傳的叫料暫時覆蓋清單資料，按「完成」才重新載入）。
- `lineSentAt` 只在設計師 API、案件匯出、完整備份與同業分享出現；師傅連結的 `shareCrewRequest` 不帶此欄，leak sweep 將 `lineSentAt` 列為禁止鍵。

## 決策
- 優先順序：先紅色（金額逾期、變更單逾期），再「有人在等設計師回」的事（匯款確認、改時間、師傅、業主調整、報修），再押金與可請款，最後一般待辦。
- 「先回覆收到」也記錄 LINE 傳送，處理後重設，避免已處理的回覆被誤標成已傳。
