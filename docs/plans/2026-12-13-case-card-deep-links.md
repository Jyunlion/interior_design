# 首頁案件卡直達對應分頁、叫料標示「已傳 LINE」

- 日期：2026-12-13
- 狀態：完成
- PR：自主開發 #217

## 目標
首頁案件卡的每個提醒點進去直接開對應分頁，少點一次；師傅叫料回覆傳過 LINE 會留下「✓ 已傳 LINE M/D」，不重複傳。

## 設計
- `caseCardPath`（`lib/attention.ts`）改成一張優先順序表，第一個成立的旗標決定 `?tab=`：
  1. 請款逾期 → `payments`
  2. 變更單超過回覆期限 → `changes`
  3. 業主已回報匯款待確認 → `payments`
  4. 業主想改到場時間 → `schedule`（工班排程內的業主約定）
  5. 師傅要的東西 → `logs`（工地；叫料清單在分頁上方，哪個分頁都看得到）
  6. 業主想調整 → `changes`
  7. 業主報修 → `punch`
  8. 押金到期未退／未填退還日 → `deposits`
  9. 保留款或可以請款 → `payments`
  10. 變更單待簽、追加減超過 20% → `changes`
  11. 驗收缺失 → `punch`
  12. 選材待確認 → `selections`
  - 沒有對應分頁的旗標（等業主、待辦逾期、超過預計完工、保固、裝修許可、報價未確認）開案件預設分頁：待辦與等業主在分頁上方，報價本來就是預設分頁。
- 叫料 LINE 紀錄：`crew_requests.line_sent_at`；設計師端點 `POST /api/crew-requests/{id}/line-sent` 記錄時間並回傳叫料。前端在「傳到 LINE」或「複製文字」（`ShareActions.onShared`）時呼叫，包含處理後確認、「LINE 回覆師傅」、「先回覆收到」。標記已處理或改回待處理會清掉 `line_sent_at`，因為之後要傳的是新訊息。
- 標記已處理後的確認畫面期間，該筆叫料的狀態徽章立即顯示「已處理」（用回傳的叫料暫時覆蓋清單資料，按「完成」才重新載入）。
- `lineSentAt` 只在設計師 API、案件匯出、完整備份與同業分享出現；師傅連結的 `shareCrewRequest` 不帶此欄，leak sweep 將 `lineSentAt` 列為禁止鍵。

## 決策
- 優先順序：先紅色（金額逾期、變更單逾期），再「有人在等設計師回」的事（匯款確認、改時間、師傅、業主調整、報修），再押金與可請款，最後一般待辦。
- 「先回覆收到」也記錄 LINE 傳送，處理後重設，避免已處理的回覆被誤標成已傳。

## 驗證方式
- `attention.test.ts`（每個旗標一例＋優先順序逐一拿掉）、`CaseCrewRequests.test.tsx`、`crewRequests.test.ts`、`crew_requests_test.go`、`backup_restore_test.go`、`share_leak_sweep_test.go`；wf-verify 全套。
