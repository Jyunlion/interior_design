# 「不該捲動」測試等 effect 跑完；案件頁各區塊變更後立即更新案件摘要（自主開發 #277）

- 狀態：完成

## 問題

1. #269 只修了「該捲動」的斷言。「不該捲動」的斷言（`WaitingOnClient`、`CaseDetailPage`）在 `findBy*` 看到 DOM 就立刻檢查，此時資料載入後的 passive effect 可能還沒跑，晚到的捲動不會被抓到。實測：把 `WaitingOnClient` 的捲動改成無條件且延後一個 `setTimeout`／`requestAnimationFrame`，原測試照樣通過。
2. #271 讓待辦變更後重新載入案件。其他案件頁區塊做完會改變「等業主處理」或分頁提示點的動作，仍要重新整理頁面才更新。

## 修正

- 新增 `frontend/src/test/settle.ts` 的 `settleEffects()`：在 `act` 內等一個 macrotask，再等一個 animation frame 加 macrotask，讓已排程的 effect 和它延後的工作都跑完。「不該捲動」的測試先等到跟「該捲動」測試同樣的畫面（區塊出現），再 `settleEffects()`，最後才斷言沒捲動。套用到 `WaitingOnClient`、`CaseDetailPage`，並為 `ReceivablesPage` 補「沒帶 `#payables` 不捲動」的測試。三者都以暫時加入的延後捲動驗證新測試會失敗（未提交）。
- 盤點案件頁區塊，做完會影響案件頁顯示的動作改為呼叫 `onChanged`（案件頁傳入 `reload`，`WaitingOnClient` 跟著重抓）：
  - `SelectionsTab`：新增、修改、刪除選材，記錄選材提醒（影響「工地」與「選材」提示點、等業主處理）。
  - `MeetingsTab`：新增、修改、傳出、刪除會議紀錄，記錄提醒（等業主處理）。
  - `PunchTab`：記錄驗收提醒（等業主處理的「上次提醒」）；其餘動作原本就會呼叫。
  - `CaseClientRequests`（經 `ChangeOrdersTab`）：轉成變更單草稿、不處理、改回待回覆（`openClientRequests`）。
- 不改：`ScheduleTab` 已在 #276 接上（工程階段）；`QuotesTab`（新增報價後直接換頁）、`ClientAppointments`、`DocumentsTab`、`SiteLogsTab` 的動作不影響案件頁顯示的數字。
