# 單一案件摘要只查該案、進度連結不重讀報價與選材（自主開發 #257）

- 日期：2026-12-15
- 狀態：完成
- PR：[#298](https://github.com/Jyunlion/interior_design/pull/298)

## 目標

#253 之後還有兩處多做的事：
- `GetCaseWithSummary`（案件頁、業主待辦、單案匯出、進度連結、變更單分享連結都用）為了填「應收逾期」「匯款回報」「保留款到期」，每次都讀全站的應收款與保留款再挑出這一案。
- 進度連結第一次開啟時，業主待辦和「已確認報價」各讀一次報價（含項目、分享連結 token），業主待辦和「已確認選材」各讀一次選材（有選材連結時）。

## 範圍

- 包含：單一案件摘要只查該案；封存案件列表不查應收與保留款（只算未封存案件，封存案件一定是 0）；進度連結報價、項目、選材各只讀一次；收緊查詢次數測試。
- 不包含：回應內容任何改變；索引；其他端點。

## 設計方向

不適用（無介面變更）。

## 文件整理

無。

## 技術設計

- `listReceivables`、`listPendingRetention`、`listRetentionDue` 接受 `caseScope`（`everyCase` 或 `oneCase(id)`），條件加在 `c.id`。收支頁、行事曆訂閱、現金流量照舊用 `everyCase`。
- `queryCasesWithSummary` 帶 scope：`GetCaseWithSummary` 用 `oneCase`，`ListCases` 用 `everyCase`；結果裡沒有未封存案件時跳過應收與保留款兩句查詢（原本兩句都有 `c.archived_at IS NULL`，結果一定是空的）。
- `buildProgress` 先讀一次報價與選材，交給 `clientTodos`（`sources.Quotes`／`sources.Selections` 已給就不再讀）；`confirmedQuoteForClient`、`confirmedSelections` 改成純函式。

## 回應不變的驗證

改前、改後兩版伺服器各接一份由同一個 seedbig（200 案）資料庫複製出的資料庫，依同樣順序抓每一案的案件頁、請款分頁、業主待辦、單案匯出、變更單、報價，所有未撤銷分享連結（進度、報價、變更單、請款、師傅），案件列表（含封存）、收支頁、現金流量，共 6105 個回應：狀態碼全部 200，除了單案匯出的 `exportedAt`，全部逐位元相同。

## 測試

- `TestSingleCaseSummaryReadsOnlyThatCaseAndMatchesTheList`：兩個都有逾期款的案件，案件頁與進度連結不再跑沒限定案件的應收／保留款查詢，案件頁摘要與列表摘要完全相同；封存列表不查應收與保留款。改前失敗。
- `TestProgressLinkReadsQuotesAndSelectionsOnce`：有選材連結的案件，進度連結的報價、報價項目、選材各查一次，且已確認報價與選材待辦都還在。改前各 2 次，總查詢 53 → 48。
- `TestCasePaymentPagesLoadTheCaseOnceAndStayUnderQueryBudgets`：進度連結預算 51 → 48。

## 結果（seedbig 200 案，50 案未封存，本機 Postgres）

| 端點 | 前查詢 | 後查詢 | 備註 |
|---|---|---|---|
| `/api/share/{進度}` 第一次 | 50 | 47 | 有選材連結時共少 5 句（測試案例 53 → 48） |
| `/api/cases?archived=true` | 15 | 13 | 不查應收與保留款 |
| `/api/export` | 105 | 103 | 內含封存列表 |
| `/api/cases/{id}`、`/client-todos`、`/export`、變更單分享連結 | 不變 | 不變 | 查詢句數相同，但應收查詢從 50 筆（全站）變 1 筆（該案） |

- 應收查詢單獨跑：全站 0.40 ms、限定一案 0.20 ms；保留款兩者都約 0.2 ms（seedbig 沒有到期保留款）。資料量小，端點總時間的差距被機器上其他工作的雜訊蓋過（同一端點三輪中位數差到 2 倍），毫秒不列；差距會隨未封存案件與應收款筆數變大。
