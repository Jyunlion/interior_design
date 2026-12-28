# 端對端測試更穩（需求 #662）

- 日期：2026-12-26
- 狀態：完成
- 前作：[e2e-flaky-steps](2026-12-13-e2e-flaky-steps.md)、[case-page-landing](2026-12-22-case-page-landing.md)

## 目標
端對端測試失敗就代表真的壞掉，不是機器慢、日子特別，或別支測試留下的資料。

## 規則
1. 不加 `retries`、不略過、不刪測試。
2. 每支測試共用同一個資料庫，首頁與工班行程會列出其他測試的案件：不檢查「會被別支測試的資料推開」的位置，改檢查順序與自己的資料。
3. 用日期找畫面上的東西時帶後面的「（」，例如 `1/1（`；只寫 `1/1` 會連 1/10、1/11 一起找到。
4. 首頁縮圖被別支測試刪掉的 404，依「發出請求的頁面」判斷要不要略過，不看回應到達時停在哪一頁。

## 決策
- **`openHome` 在頁面內一次展開所有提醒**：原本一組一組點，組數隨整輪測試的資料變多，忙碌時會用光 60 秒。真的用點的展開與收起改由 `case-alerts-complete` 檢查。
- **沒有改產品**：`quote-next-version` 重現不出失敗，沒有證據就不改捲動程式。
- **固定等待都留著**：`tablet` 等的是轉向後 200～400 毫秒的產品計時，`drawing-revision-notes` 等的是以秒記錄的先後順序，縮短反而不穩。

## 設計
- `e2e/designer.ts` `openHome`、`e2e/journey.ts` `failedApiCalls`（看 `Referer`，沒有時才看目前頁面）。
- `crew-date-change` 兩處日期比對、`case-page-landing` 兩週行程改查「第一天是今天」。

## 量測
| 項目 | 結果 |
|------|------|
| 修改前，機器忙碌（負載約 30） | 180 支有 2 支失敗，都是在 `openHome` 逐組點開時超過 60 秒 |
| 修改後，機器較閒 | 180 支全過，8.7 分鐘；同條件換回舊的 `openHome` 為 9.0 分鐘 |
| 把時間撥到 2027-02-03（春節連假前） | 有用到日期的 111 支全過 |
| 把時間撥到 12/27 週日清晨（UTC 還是前一天） | 找到 `crew-date-change` 的 1/1 比對錯誤，修正後同一天重跑通過 |
| `quote-next-version` 重跑 | 一般 30、CPU 放慢 5 倍 56、API 與程式檔隨機延遲 24，共 110 次沒有失敗 |

- 撥時間的做法：Go 標準庫 `time.Now` 加位移後編譯伺服器，瀏覽器與 Node 的 `Date` 加同樣位移；只在本機用，沒有收進專案。
- CI 最近 200 次執行有 11 個端對端工作失敗，都在功能分支上，看了其中 10 個的紀錄，沒有同一個原因重複出現。確定是測試本身的問題有兩個，當時已修：`selection-orders` 遇到假日、`payment-report` 遇到被刪的封面。`quote-next-version` 那次是捲動被打斷，當時已在產品修正。
- 最慢的 10 支（秒）：accessibility 77、open-offline 50、warranty-prebreak 43、meeting-agenda 41、crew-date-change 26、case-page-landing 25、design-proposal 24、crew-site-issues 20、request-due-installment 19、desk-shell 18。

## 風險
- `quote-next-version` 先前 41 次失敗 3 次的原因仍然不明，也可能只存在當時還沒定稿的版本；再發生時先留下 trace。
- 測試執行中剛好跨過台灣午夜仍可能失敗，機率很低，沒有處理。
