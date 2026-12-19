# 業主進度連結與業主待辦的查詢減量（自主開發 #310）

## 目的

這一輪多了圖面確認、業主自備品、工班出工日、施工前後對照、停工日，業主進度連結第一次開啟已到 53 次查詢、`GET /api/cases/{id}/client-todos` 24 次。先列出實際 SQL、依功能分組找重複，再減少；回應 JSON 一個欄位都不變，也不改資料表。

## 量測（`TestCasePaymentPagesLoadTheCaseOnceAndStayUnderQueryBudgets` 的案件）

進度連結 53 次裡的重複：

- **代碼解析依序試 4 張表**：工班對帳單、工班我的排程、需求調查表都查完才查 `share_links`；進度連結是最常開的，卻排最後（3 次白查）。
- **案件摘要算了業主看不到的欄位**：摘要後面還有應收逾期（1 次）與可請款條件（1 次），進度連結把這些欄位歸零；請款條件之後收款資訊又再查一次。
- **分享連結依種類各查一次**：變更單、請款、報價各一次 `share_links`；選材與驗收連結又各一次。
- **照片依擁有者各查一次**：施工日誌、變更單、選材、排程、報修、業主需求各一次 `photos`。
- **報價與變更單項目各查一次 `line_items`**。

## 做法

- **先查分享連結**：`getShare` 先用 `ResolveShareLink`，找不到才依序試工班對帳單、我的排程、需求調查表，最後回 404／已撤回（`serveOtherShare`）。代碼是 32 位元組亂數，四張表不會撞號，結果不變；工班與需求調查連結多 1 次查詢。
- **請求內共用的案件讀取**：`store.WithCaseReads(ctx, caseID)` 在 context 放一份只屬於這次請求的暫存；`activeShareTokensForCase`、`photoIDsByOwner`、`loadItemsForCase` 遇到同一案件時改為各只查一次（全部種類的分享代碼、全部擁有者欄位的照片、報價＋變更單項目用 `UNION ALL`，各走原本索引），之後依種類取用。只在唯讀路徑設定：分享連結組畫面（`buildShareView`）與業主待辦。
- **業主用摘要**：`store.ClientCaseSummary` 只跑摘要主查詢與保留款，不跑應收逾期與可請款條件；進度連結原本就把那些欄位歸零（歸零邏輯抽成 `clientProgressSummary`）。
- **選材與驗收連結一次查**：`store.CaseClientShares` 重用列表用的批次查詢，一次取得兩種連結與提醒次數；已驗收時仍不使用驗收連結。

## 回應不變的驗證

- `TestCaseReadsKeepProgressAndClientTodosUnchanged`：用分享外洩掃描的完整案件（報價、變更單、施工日誌照片、選材、排程、業主待辦…），同一份資料分別在有、無 `WithCaseReads` 下組進度畫面與業主待辦，JSON 與結構完全相同；並確認業主用摘要經 `clientProgressSummary` 後與設計師摘要相同。把照片暫存故意改壞時測試會失敗。
- 既有分享外洩掃描、分享、業主待辦、工班連結、需求調查測試全過。

## 測試與預算

- 進度連結預算 53 → 39、業主待辦 24 → 20（`share_payments_query_count_test.go`）。
- `TestProgressLinkReadsQuotesAndSelectionsOnce` 另檢查 `line_items`、`photos`、依案件的 `share_links` 各只查一次。

## 結果（seedbig 200 案，本機 Postgres，各跑 3 次，機器同時有其他工作）

| 端點 | 前查詢 | 後查詢 | 前 ms（第一次／中位數） | 後 ms（第一次／中位數） |
|---|---|---|---|---|
| 業主進度連結 | 52 | 38 | 8.8–11.7 | 7.8–9.4 |
| `/api/cases/{id}/client-todos` | 23 | 19 | 4.0–5.3／3.4–4.3 | 4.7–6.1／3.7–3.8 |

本機每次查詢不到 0.1 ms，所以毫秒差異不大；正式環境 Cloud Run 到 Neon 每次來回約數毫秒，省下的 14 次來回才是主要效益。第一版把項目合成 `OR` 條件時 Postgres 改走整表掃描（3 ms），業主待辦反而變慢，改成 `UNION ALL` 後回到原本速度。工班對帳單、我的排程、需求調查連結各多 1 次查詢（7→8、5→6、6→7）。
