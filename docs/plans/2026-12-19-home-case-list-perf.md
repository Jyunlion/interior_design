# 首頁與案件列表在案件多時仍然快（需求 #351）

- 日期：2026-12-19
- 狀態：完成
- PR：[#406](https://github.com/Jyunlion/interior_design/pull/406)

## 目標

設計師在工地打開首頁不用等。先量測再最佳化：找出首頁載入與案件列表真正花時間的地方，只改量到的大成本，行為完全不變，並用「查詢次數不隨案件數成長」的測試鎖住。

## 範圍

- 包含：首頁 12 個 API 請求的總等待時間、`GET /api/cases`（含封存）、`GET /api/day-reminders`、資料庫 JIT、連線池設定、`seedbig` 新增首頁同時載入量測。
- 不包含：改寫案件摘要的 40 多個相關子查詢（每案約 0.15 ms，線性成長，目前不是瓶頸）、前端請求合併（量測沒有重複請求）、完整備份 `/api/export`。

## 設計方向

不適用（沒有介面改動）。

## 文件整理

- 無（模式 A 檢查 `docs/architecture.md` 資料庫規範與 `seedbig` 說明，內容正確）。

## 假設

- 正式站 Cloud Run（us-central1）到 Neon（us-east-2）每句 SQL 約多 10 ms 來回；本機量測用 `-db-latency 10ms` 在每句查詢前等 10 ms 模擬。
- Neon 是否啟用 JIT 不確定；關掉 JIT 在沒有 JIT 的環境也無害。

## 量測（改之前）

資料：`seedbig -seed -cases 60 -site-logs 4`（15 個進行中案件）與 `-cases 400`（100 個進行中、300 個封存）。本機 PostgreSQL 16，4 核心與其他工作共用，數字有雜訊，取中位數。

前端（Playwright 對真的伺服器 `STATIC_DIR` 重新整理首頁）：共 13 個 `/api` 請求，全部同時送出、沒有重複：`/api/health`、`auth/me`、`studio`、`todos/due`、`client-intakes`、今天的 `appointments` 與 `schedule`、明天的 `day-reminders`、`backup-status`、`activity`、`cases`、`payables/due`、`stop-notices`。

每個請求的 SQL 次數（不隨案件數成長，既有 `TestCaseListQueryCountDoesNotGrowWithCases` 已鎖住案件列表）：`/api/cases` 19、封存列表 16、`day-reminders` 6、`stop-notices` 2、`payables/due` 2，其餘 2～3。

| 量測 | 60 案 | 400 案 |
|------|------|------|
| 首頁 12 請求同時送出，全部完成（本機） | 28 ms | 64 ms |
| 首頁同上，模擬 10 ms 資料庫來回 | 249 ms | 285 ms |
| `GET /api/cases` 中位數 | 12 ms | 40 ms |
| `GET /api/cases?archived=true` 中位數 | 18 ms | 227 ms（第一次 323 ms） |
| `GET /api/day-reminders` | 1.7 ms | 2.3 ms |
| `GET /api/stop-notices` | 0.3 ms | 0.3 ms |

找到的成本：

1. **JIT**：400 案的封存列表 `EXPLAIN ANALYZE` 顯示 JIT 編譯 419 個函式花 160 ms（執行總共 229 ms）。案件摘要查詢的估計成本每案約 790，約 130 案就超過 `jit_above_cost`（100000），之後每次都編譯。行事曆訂閱、完整備份也受影響。
2. **來回次數**：模擬 10 ms 來回時首頁要 250 ms，幾乎全卡在 `/api/cases` 的 19 句依序執行（另有 `day-reminders` 6 句依序）。
3. **連線池**：最多 5 條、`database/sql` 預設只留 2 條閒置；首頁 12 個請求同時進來時會排隊，用完又關掉重連（正式站每次重連要 TLS 與認證）。
4. 索引：相關子查詢都走 `case_id` 索引（`quotes_case_id_version_key`、`change_orders_case_id_number_key` 等），沒有缺。

## 技術設計

- `store.Store.concurrently(ctx, steps...)`：用 `errgroup` 同時跑互不相依的讀取；`Store` 包著 `ReadSnapshot` 的單一交易時改成逐一執行（同一條連線不能同時查）。考慮過把多句併成一句大 SQL，改動大、難維護，且不會比並行少多少時間，不採用。
- 套用處：
  - `queryCasesWithSummary`：主查詢之後的保留款、逾期收款、點工未付、可請款四個補充查詢一起跑。
  - `ClientTodoSourcesForCases`：11 個業主待辦來源一起跑（案件列表、案件頁都用到）。
  - `DayReminders`：分兩輪（工班／行程／叫料，接著連結／業主聯絡／工作項目）。
  - 並行步驟只寫各自欄位；`withBillingReady` 原本整個複製 `CaseWithSummary` 取 `ID`，改成只讀 `cases[i].ID`，避免 data race。
- 連線池：`SetMaxOpenConns(10)` 加 `SetMaxIdleConns(10)`。正式與測試站各最多 1 個 Cloud Run 執行個體，共 20 條，遠低於 Neon 免費方案上限，不增加費用。
- JIT：`schema.sql` 末尾冪等 `DO` 區塊，`jit` 不是 off 時 `ALTER DATABASE <目前資料庫> SET jit = off`，並把當下連線也設為 off。用資料庫層設定而不是連線參數，是因為 Neon 連線池（PgBouncer 交易模式）會拒絕不認得的啟動參數、也不保證 session `SET`；沒有權限（不是資料庫擁有者）或多個測試同時改設定時略過，不擋啟動。
- `seedbig`：新增 `-home`（首頁 12 個請求同時送出，印每個請求與全部完成的中位數）與 `-db-latency`（每句 SQL 前等待，模擬遠端資料庫）；端點清單補 `stop-notices`、`payables/due`。
- 前端不改：沒有重複請求，全部同時送出。

## 步驟

1. [x] 量測並記錄改之前的數字 — `seedbig -measure`、`-trace`、Playwright、`EXPLAIN ANALYZE`
2. [x] `concurrently` 與單元測試 — `backend/internal/store/concurrent.go`、`concurrent_test.go`
3. [x] 案件列表、業主待辦來源、明日提醒改並行 — `cases.go`、`client_todo_sources.go`、`day_reminders.go`、`payment_triggers.go`
4. [x] 連線池 10 條（含閒置） — `store.go`
5. [x] 關閉 JIT 與測試 — `schema.sql`、`jit_test.go`
6. [x] 首頁查詢次數不隨案件數成長的測試 — `backend/internal/httpapi/home_query_count_test.go`
7. [x] `seedbig -home -db-latency` — `backend/cmd/seedbig/`
8. [x] 量測改之後的數字、更新文件 — `docs/architecture.md`、`README.md`

## 量測（改之後）

| 量測 | 60 案 | 400 案 |
|------|------|------|
| 首頁 12 請求同時送出，全部完成（本機） | 28 → 17 ms | 64 → 36 ms |
| 首頁同上，模擬 10 ms 資料庫來回 | 249 → 90 ms | 285 → 101 ms |
| `GET /api/cases` 中位數 | 12 → 17 ms（雜訊範圍） | 40 → 36 ms |
| `GET /api/cases?archived=true` 中位數 | 18 → 19 ms | 227 → 71 ms |
| `GET /api/day-reminders` | 1.7 → 1.8 ms | 2.3 → 1.8 ms |

SQL 次數完全不變（並行不減少句數，只減少依序等待）；新測試確認首頁 12 個請求在 1 個與 6 個忙碌案件時句數相同。

## 驗證方式

- 測試：`TestConcurrently*`（並行、快照內逐一執行、回傳錯誤）、`TestOpenTurnsOffJITForTheDatabase`（拿掉 schema 語句時會失敗）、`TestHomePageQueryCountDoesNotGrowWithCases`、`TestHomePathsUseTaipeiTodayAndTomorrow`；案件、明日提醒、匯出（快照路徑）相關測試加 `-race` 跑兩輪無 data race。
- 指令：`go test ./internal/store/ ./cmd/seedbig/`、`go test ./internal/httpapi/ -run 'Case|Day|Home|Export|Schedule|Share|Snapshot|Settlement|Billing'`、`golangci-lint run ./...`、`go vet ./...`。
- 量測：`go run ./cmd/seedbig -database-url <可丟棄的資料庫> -measure -home -db-latency 10ms`。

## 風險

- CI 的 `go test` 沒開 `-race`；之後在並行步驟裡整個複製共用結構會造成 data race 而 CI 不會發現。已在 `docs/architecture.md` 寫明規則。
- 正式資料庫若不是用擁有者角色連線，`ALTER DATABASE` 會被略過，JIT 維持原狀（行為不變，只是沒變快）。
- 模擬延遲是在每句查詢前等待，和真實網路來回近似但不完全相同；正式站實際改善需上線後看 Cloud Run 延遲確認。
