# 後端資料庫測試少用一點 CPU

- 日期：2026-12-24
- 狀態：完成
- 需求：#525
- 前作：[backend-test-speed](2026-12-19-backend-test-speed.md)

## 目標
縮短 `go test ./...`，不減少測試、不讓測試變得不穩定。

## 原因
不是在等鎖或睡眠：Go 的 CPU 時間約 50 秒，另外約 340 秒花在 PostgreSQL，之前沒算進去，4 核一直是滿的。能省的有兩塊：
- 每個測試複製已套用 `schema.sql` 的範本後，`store.Open` 又整份再套一次。
- 頁面平行讀取會把連線池開滿，幾乎每個測試都開 10 條連線；每條新連線都要從頭載入目錄、解析並規劃同樣的 SQL。

## 規則
- `storetest.Open` 用 `store.OpenMigrated` 開範本複本，不再套 schema；重複套用 schema 由既有的 `storetest.SchemaURL` 遷移測試驗證。
- 測試的連線池上限是 2 條，仍會平行讀取。
- 同時送出多個請求的測試先呼叫 `tc.useProductionPool()`，改用正式環境的 10 條連線。新增這類測試時照做。
- 正式環境的 `store.Open` 行為不變。

## 重大決策（已照建議處理）
- 不改 CI 流程：`-parallel 8` 只快幾秒，PostgreSQL 的 CPU 反而較多。
- 不採用 `STRATEGY FILE_COPY`（約省 2 秒 CPU／130 個測試，fsync 開啟時可能更慢）與 `plan_cache_mode=force_generic_plan`（約省 5%，但和正式環境設定不同）。

## 量測
`internal/httpapi` 全部測試，獨立的 PostgreSQL 16，旗標和 CI 相同，機器同時有其他工作（load 5–8），新舊交錯執行：

| | 牆鐘時間 | PostgreSQL CPU | Go CPU |
|---|---|---|---|
| 之前 | 124、128、135 秒 | 333、347、368 秒 | 約 52 秒 |
| 之後 | 95、93、97 秒 | 243、239、254 秒 | 約 47 秒 |

## 風險與取捨
- 需要 3 條以上連線才會出現的並行問題，只有呼叫 `useProductionPool` 的測試抓得到。
