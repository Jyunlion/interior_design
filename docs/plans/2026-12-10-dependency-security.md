# 相依套件漏洞檢查與 Go 升級

狀態：完成（自主開發 #5）

## 發現
CI 新增 `govulncheck` 後，正式映像（`golang:1.24-alpine`，最新為 1.24.13）被找出 33 個程式實際會呼叫到的漏洞：多數在標準函式庫 `net/http`、`crypto/tls`、`crypto/x509`（只修在 Go 1.25／1.26），另有 `pgx/v5`（修在 v5.9.2）與 `golang.org/x/text`（修在 v0.41.0）。Go 1.24 已停止維護，不會再修。

## 決策（重大決策，已照建議處理）
原規則「`go.mod` 維持在 lint 工具支援的 1.24，不升級會拉高版本的套件」是為了 golangci-lint v2.5.0（以 Go 1.25 建置）能跑。改為同時升級（以下是當時版本，現在的看 `go.mod`，之後的升級規則見 `AGENTS.md`）：
- `go.mod`：`go 1.26.0`、`toolchain go1.26.11`；Dockerfile 改 `golang:1.26-alpine`
- golangci-lint v2.5.0 → v2.16.0（以 Go 1.26 建置）
- `pgx/v5` v5.8.0 → v5.13.0、`golang.org/x/text` v0.29.0 → v0.45.0

替代方案：只把正式映像改用 Go 1.26 建置、`go.mod` 不動。可修掉標準函式庫漏洞，但 pgx、x/text 的修正版本都要求 Go ≥ 1.25，仍會留下 2 個漏洞，所以不採用。

## 新版 golangci-lint 多抓到的問題
- `G703` 前端靜態檔路徑：改用 `os.OpenRoot` 限制在 `STATIC_DIR` 內（新增 `spa_test.go`）
- `G124` session cookie 的 `Secure` 由 `COOKIE_SECURE` 決定：保留（本機 http 開發要能登入，正式映像固定為 true），加 `nolint` 說明
- `G602` 測試中的索引：改為比對整個切片

## CI
新增 `security` job：`govulncheck`（最新 Go 1.26 修補版）與 `npm audit --audit-level=high`。
