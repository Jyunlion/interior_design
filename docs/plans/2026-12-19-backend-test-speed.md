# 後端測試加速

- 日期：2026-12-19
- 狀態：完成
- PR：https://github.com/Jyunlion/interior_design/pull/375

## 目標
CI `backend` job 的 `go test ./...` 約 4 分鐘，是最慢的必要檢查，卡住每次合併。目標是 `go test` 牆鐘時間減少至少 40%，且不刪、不略過任何測試。

## 範圍
- 包含：`internal/httpapi` 測試平行化、用 `paralleltest` lint 防止新測試忘了平行。
- 不包含：改動測試內容、`ci.yml`、`store` 等其他套件（合計不到 3 秒）。

## 設計方向
- 不適用（沒有介面）。

## 文件整理
- `docs/architecture.md` 測試慣例補一句平行規則。

## 假設
- CI 的 `ubuntu-latest` 有 4 vCPU，`go test` 預設 `-parallel` = GOMAXPROCS。

## 技術設計
量測（本機 4 核、和其他工作共用）：
- 改前 `internal/httpapi` 441 個頂層測試全部循序，89.8 秒；中位數每個 0.19 秒，主要花在 `storetest` 建 schema、套用 `schema.sql`（約 120 ms）與結束時 `DROP SCHEMA ... CASCADE`（約 55 ms）。最慢的是登入鎖定測試（每次密碼錯誤 `time.Sleep(500ms)`，各 2.7 秒）。
- `storetest` 已經是「每個測試一個 schema + `search_path`」，測試之間沒有共用資料；`Store` 時鐘、限流器、快取都掛在各自的 `Store`／router 上，沒有套件全域可變狀態。唯一例外是 `captureLogs` 用 `slog.SetDefault` 換掉全域 logger。

決策：
- 頂層測試開頭加 `t.Parallel()`（用 go/ast 小工具一次加上 429 個）；12 個呼叫 `captureLogs` 的測試保持循序。Go 會先跑完所有循序測試才放行平行測試，所以換 logger 不會撈到別的測試的紀錄。
- 啟用 `paralleltest`，只套用在 `internal/httpapi/`（`exclusions.rules` 的 `path-except`），`ignore-missing-subtests: true`；循序的 12 個加 `//nolint:paralleltest` 並寫明原因。
- 不採用 `CREATE DATABASE ... TEMPLATE`：本機量到一次建立 430 ms、刪除 550 ms，比建 schema 還慢。
- 不採用 schema 池 + `TRUNCATE` 重用：`schema.sql` 內有只在建表時執行的種子資料與回填，重用會讓測試和正式環境的初始狀態不同。
- 試過連線加 `synchronous_commit=off`，在 fsync 開啟的叢集上沒有可量到的差別，不採用。
- 試過 `-parallel 8／16`，資料庫競爭反而更慢（43／59 秒），維持預設。
- `ci.yml` 不動：`setup-go` 已預設快取模組與建置快取；`go vet ./...` 是 AGENTS.md 指定的型別檢查指令，且其編譯結果會被後續 `go test` 重用，移除省不到 50 秒，保留。

## 步驟
1. [x] 量測每個測試耗時與資料庫建立方式
2. [x] `internal/httpapi/*_test.go` 頂層測試加 `t.Parallel()`
3. [x] `.golangci.yml` 啟用 `paralleltest`（只限 `internal/httpapi/`）
4. [x] `docs/architecture.md` 補規則

## 驗證方式
- `go test -json ./...` 改前改後都是 642 個 pass、0 fail。
- `go test -race ./internal/httpapi/` 通過（沒有資料競爭）。
- 本機（fsync 關閉）`internal/httpapi`：89.8 秒 → 36–38 秒（約 -58%）。
- 另起 fsync 開啟的 PostgreSQL 16 叢集模擬 CI：127.8 秒 → 43.3 秒（約 -66%）。
- `golangci-lint run ./...` 0 issues；刻意拿掉 `t.Parallel()` 時會報錯。

## 風險
- 新測試若改動全域狀態卻忘了循序，可能偶發失敗；`paralleltest` 會逼作者明確寫 `//nolint` 理由，`-race` 可協助抓出。
- 平行時同時連線數約 4 × 6，遠低於 PostgreSQL 預設 100。
