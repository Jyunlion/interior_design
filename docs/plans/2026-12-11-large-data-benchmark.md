# 大量資料效能量測（自主開發 #178）

- 狀態：完成

## 目的

先量測再最佳化：用接近實際多年使用量的資料，量主要設計師 API 與業主進度連結的時間和 SQL 查詢次數，只處理慢的（本機 > ~200 ms）或有 N+1 的地方。

## 工具：`backend/cmd/seedbig`

只在本機、拋棄式資料庫使用，CI 不會執行。

```sh
createdb wt178_big
cd backend
go run ./cmd/seedbig -database-url "postgres://postgres@localhost:5432/wt178_big?sslmode=disable" -seed -measure
go run ./cmd/seedbig -database-url ... -measure -trace '/api/cases/{case}/export'
```

- `-seed`：只接受空資料庫，用 SQL `generate_series` 一次塞入（約 1 秒）：200 案（150 已封存）、每案 3 版已確認報價 × 30 項（未封存案件另有一版等待確認的第 4 版）、5 張變更單、6 期請款與收款、50 篇施工日誌（共 1 萬篇、2 萬筆照片資料列，沒有實際檔案）、10 筆排程、30 筆支出、5 筆待辦、5 筆缺失、5 筆選材、20 則 LINE 訊息、各種分享連結；#248 起另有代墊請款、需求調查、約見、提醒次數等（見 [new-feature-query-counts](2026-12-15-new-feature-query-counts.md)）。
- `-measure`：在程式內啟動 API，登入後逐一 GET 主要端點（`-runs` 次），輸出第一次與中位數耗時、回應大小與查詢次數（pgx tracer 計數）。
- `-trace <path>`：列出單一請求執行的 SQL，依次數排序，用來找 N+1（`{case}`、`{quote}` 會換成量測用案件與報價）。
- `-today YYYY-MM-DD`：以該日 00:00 UTC 為「現在」灌資料（含 migration 建的常用語時間與固定的行事曆訂閱 token），兩個資料庫用同一天灌出來會完全相同。

## 結果（本機 Postgres 16，機器同時有其他工作，毫秒數僅供相對比較）

| 端點 | 前 ms | 前查詢 | 後 ms | 後查詢 |
|---|---|---|---|---|
| `/api/cases` | 47 | 13 | 16 | 13 |
| `/api/cases?archived=true` | 96 | 13 | 35 | 13 |
| `/api/receivables` | 101 | 18 | 27 | 18 |
| `/api/cash-flow?days=60` | 47 | 9 | 21 | 9 |
| `/api/search?q=水電` | 73 | 12 | 60 | 12 |
| `/api/export`（全部備份） | 6355 | 13949 | 2716 | 11049 |
| `/api/cases/{id}/quotes` | 2.0 | 12 | 1.4 | 5 |
| `/api/cases/{id}/payments` | 7.1 | 27 | 4.6 | 24 |
| `/api/cases/{id}/client-todos` | 8.6 | 42 | 4.6 | 32 |
| `/api/cases/{id}/export` | 23.5 | 69 | 9.8 | 59 |
| 業主進度連結（第一次，未快取） | 34 | 82 | 12 | 65 |

其餘端點（動態、待辦、月報、排程、行事曆、各分頁）前後都在 15 ms 內。

## 改了什麼

- 索引（`schema.sql` 末端，`CREATE INDEX IF NOT EXISTS`）：`photos (case_id)`、`site_logs (case_id, log_date)`、`payment_milestones (case_id, position)`、`share_links (case_id, kind)`。量測前 `photos` 被全表掃描 4,854 次、讀了 9,700 萬列。這份資料量下四個索引合計約 700 KB（資料庫 24 MB），Neon 免費方案 0.5 GB 影響很小。
- 報價列表改成整案一次讀項目與分享連結（每版 3 次查詢 → 固定 4 次）；請款列表與會議紀錄列表的分享連結也改成整案一次讀。
- 全部備份重用案件列表已算好的摘要，並以 3 個 worker 平行組各案內容（連線池 5 條，留 2 條給其他請求）。輸出格式與順序不變。
- 測試：`TestCaseTabQueryCountsDoNotGrowWithRows` 確認報價與請款列表的查詢次數不隨版本與請款期數增加。

## 後續：全部備份改成按資料表一次讀（自主開發 #181）

- 各分頁列表的讀取改成可指定「單一案件」或「全部案件」範圍（`store/case_scope.go`），全部備份在同一個讀取快照裡每 25 案一批，每批每張表只讀一次再在 Go 依案件分組（`store/case_records.go`），寫完一批才讀下一批，200 案的每日備份記憶體最高約 234 MB → 80 MB；單案匯出也走同一段程式，不再每個列表重查案件是否存在。結算單只在有結算紀錄時才一次算出相關案件的目前結算。
- 輸出格式與順序不變：用 seedbig 資料比對改前與改後的 `/api/export` 與單案匯出，去掉 `exportedAt` 與 `backup_log` 後完全相同；`TestFullExportMatchesPerCaseExports` 確認全部備份裡每案內容與單案匯出一致，`TestFullExportQueryCountDoesNotGrowWithCases` 確認查詢次數不隨案件數增加。
- 每個請求計算 SQL 查詢次數（pgx tracer + request context），超過 100 次記一筆 `WARN "many queries"`。

| 端點 | 前 ms | 前查詢 | 後 ms | 後查詢 |
|---|---|---|---|---|
| `/api/export`（全部備份，200 案） | 3314–3606 | 11049 | 1038–1159 | 86 |
| `/api/cases/{id}/export` | 13.4 | 59 | 10.0 | 41 |

剩下的時間主要是 `tables` 原始資料表傾印與 27 MB JSON 編碼，與查詢次數無關。

## 回應快照比對：`backend/cmd/snapshot`（自主開發 #264）

最佳化查詢時，用來證明改前、改後的 API 回應完全相同（#253、#257 原本用沒提交的臨時腳本做）。

```sh
for db in snap_old snap_new; do createdb $db; go run ./cmd/seedbig -database-url "postgres://…/$db" -seed -today 2026-12-15; done
# 兩版伺服器各接一個資料庫（例如 :18085 舊版、:18086 新版），DESIGNER_PASSWORD=dev
go run ./cmd/snapshot fetch -base-url http://localhost:18085 -password dev -database-url "postgres://…/snap_old" -today 2026-12-15 -out /tmp/snap-old
go run ./cmd/snapshot fetch -base-url http://localhost:18086 -password dev -database-url "postgres://…/snap_new" -today 2026-12-15 -out /tmp/snap-new
go run ./cmd/snapshot compare /tmp/snap-old /tmp/snap-new   # 有差異時列出「檔案 JSON 路徑: 舊 -> 新」並以 1 結束
```

- `fetch` 依固定順序抓：全站列表（案件含封存、動態、待辦、收支、現金流量、應付、搜尋、排程、師傅、通訊錄、品項庫、行事曆等）、每位師傅與每份需求調查、每一案的案件頁與 28 個分頁（含單案匯出）、每版報價與每張變更單、每天 LINE 訊息，再抓 `ledger.csv` 與全部備份；最後以未登入身分開每個分享連結（回應裡的 `token`／`*Token` 欄位，加上 `-database-url` 時資料庫裡所有分享、對帳、排程、需求調查 token）、師傅排程 `.ics` 與行事曆訂閱。分享連結最後才開，因為開啟會更新開啟次數。
- 每個回應存成一個 `{"status":…, "body":…}` JSON 檔（物件鍵排序、數字不失真，非 JSON 回應逐行存）。正規化會去掉 `exportedAt`、連結開啟時間、`lastExportAt`、`backup_log` 等易變欄位（`-drop` 可改）、`.ics` 的 `DTSTAMP`，並把伺服器網址換成 `{base-url}`。
- 兩邊要接「同一天灌出來的兩個資料庫」：分享連結開啟會寫入資料庫，同一個資料庫抓兩次開啟次數會不同。兩次 `fetch` 也要在同一天跑（逾期天數等依伺服器當天計算）。
- 驗證：同一 commit 的兩台伺服器、各自用 `-today 2026-12-15` 灌的 200 案資料庫，各抓 16,613 個回應（約 187 MB、每份約 1.5 分鐘），`compare` 結果 0 差異；改一個數字即列出該路徑並以 1 結束。
