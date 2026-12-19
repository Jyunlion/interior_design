# 網銀入帳明細對帳

- 日期：2026-12-19
- 狀態：完成
- PR：[#405](https://github.com/Jyunlion/interior_design/pull/405)

## 目標

需求 #348：設計師月底對帳要逐筆翻網銀明細、再一案一案找是哪一期。讓設計師把網銀入帳明細貼上（或選網銀下載的 CSV），系統依金額與末五碼找出對應的待收款，設計師每筆按一下就記成收款。

## 範圍

- 包含：收支頁「對帳」入口與 `/money/reconcile` 頁；貼上文字或選 CSV（UTF-8 或 Big5）；純 Go 解析日期（西元、民國、`YYYYMMDD`、`115年12月15日`）、含千分位的金額、備註或帳號欄裡的末五碼；每筆存入顯示「建議對應」與信心（金額＋末五碼／只有金額／找不到／已記錄）；一鍵確認走既有記收款路徑。
- 不包含：自動記帳（一定要按）、金額不同的部分收款配對（請到案件帳務記錄）、跨多筆存入合併成一期、支出（提款）對帳、保存貼上的明細。

## 原本就有的

- 業主在請款／結算連結回報匯款（金額、日期、末五碼、截圖），設計師在案件帳務一鍵確認（`POST /api/transfer-reports/{id}/record`、結算單多期一起的 `POST /api/transfer-batches/{id}/record`）。
- 直接記收款（`POST /api/payments/{id}/paid`，可記付款方式與末五碼、部分收款）。
- 這次不新增寫入路徑，對帳只負責「找出是哪一筆」，確認時呼叫上面三個既有 API。

## 設計方向

- 依 [docs/design.md](../design.md)：收支頁加一列 `.group` 連結「對帳」（在現金流預估上方）。對帳頁：上方貼上欄＋「選 CSV 檔」「開始對帳」兩顆並排；下方一行統計，接著每筆存入一張 `.card`：日期＋金額＋信心徽章（金額＋末五碼 綠、只有金額 黃、找不到 灰、已記錄 綠灰），灰字原文與末五碼，「建議對應：案名・業主 第 N 期」與來源（業主回報匯款或已請款未收），金額相同的其他待收款用下拉選單改對應，主按鈕「確認收款 NT$X」。確認後同一張卡變成綠字「✓ 已記收款：…」，並重新比對其他列。
- 狀態：沒找到存入金額時說明要貼含日期與存入金額的明細或改用 CSV；找不到對應的列說明部分收款請到案件帳務記錄；錯誤顯示在該卡。
- 按鈕都是一般 `.button`（≥ 44px），390／360 寬單欄；長原文 `overflow-wrap: anywhere` 不撐寬。

## 文件整理

- 無（README 金流與相關計畫內容正確）。

## 假設

- 台灣網銀明細的共通欄位：交易日期、摘要、支出、存入、餘額、備註（帳號或末五碼）。有表頭時依表頭找「存入／收入／存款／貸方」欄；沒有表頭（直接複製網頁、欄位被空白壓縮）時，第一個金額就是這筆交易金額，摘要含「提款、轉出、扣款、手續費…」且沒有「轉入、匯入、存入…」的列當支出略過，負數也略過。
- 末五碼：備註或帳號欄裡 5 位以上數字（可含 `*`、`-` 遮罩）的最後 5 碼；沒有千分位金額可對照時，單獨的純數字當金額。
- 民國年：年份小於 1911 的加 1911；年份要在 2000–2100 之間、日期要真的存在。
- 有小數且不是 `.00` 的金額（利息）略過；金額一律整數新台幣。

## 技術設計

- `domain/bank_statement.go`：`ParseBankStatement(text) BankStatement`（存入列：行號、日期、金額、末五碼、截短 60 字的原文；略過列數）。每行依 tab → CSV（有引號或非千分位逗號）→ 空白切欄。
- `domain/bank_match.go`：`MatchDeposits(deposits, candidates, recorded)`，貪婪配對且同一筆待收款只配一次：
  1. 同一天、同金額、末五碼不衝突的既有收款紀錄 →「已記錄」（每筆紀錄只算一次，讓整個月重貼時已記過的不再建議）。
  2. 金額相同且末五碼在候選的已知末五碼裡 →「金額＋末五碼」。
  3. 金額相同 →「只有金額」。
  4. 其他 →「找不到」。候選順序：業主回報匯款（依回報時間）在前，再來已請款未收（請款越早越前）。每列另附金額相同的其他候選供改對應。
- 候選的已知末五碼：該案業主回報過的末五碼與該案收款紀錄的末五碼。
- `store/bank_statement.go`：`MatchBankStatement`，查詢固定 4 次（案件末五碼、待確認匯款回報、待收款、明細日期範圍內的收款紀錄），不隨明細行數或待收款數增加。有待確認回報的那期只以回報出現；結算單多期一起回報的合成一筆（金額加總，名稱「第 2 期、第 3 期」）。
- API：`POST /api/bank-statements/match`，body `{"text": string}`（≤ 200 KB，空白或過長回 400），回 `{"lines":[{line,date,amount,tail,text,confidence,suggestion,alternatives}], "ignoredLines": n}`。用 POST 是因為明細可能很長且含帳號，不放在網址與日誌裡。
- 隱私：貼上的明細只在這次請求的記憶體裡解析，不寫資料庫、不寫日誌（日誌只記路徑）；前端只放在頁面狀態，離開就清掉。確認收款時只記金額、日期、末五碼（與手動記收款相同）。
- 前端：`lib/bankStatement.ts`（Big5 後備解碼、候選文字、記收款內容）、`pages/BankReconcilePage.tsx`；`inputs.ts` 加 `bankStatementInput`，契約測試加 `BankStatementInput`。
- 考慮過：把明細存起來做「本月已對帳」紀錄——違反隱私要求且用不到；用日期接近度排序——匯款日與請款日沒有固定關係，改用請款先後。

## 步驟

1. [x] domain 解析與配對＋表格測試（含民國年、CSV、Big5 以外的全形字） — `backend/internal/domain/bank_statement*.go`、`bank_match.go`
2. [x] store 候選與已記錄查詢、API 路由＋測試與查詢預算 — `backend/internal/store/bank_statement.go`、`backend/internal/httpapi/bank_statement*.go`
3. [x] 前端對帳頁、收支頁入口、型別與 inputs — `frontend/src/pages/BankReconcilePage.tsx`、`frontend/src/lib/bankStatement.ts`
4. [x] 文件 — README 金流、`docs/design.md` 畫面慣例、本計畫與索引

## 驗證方式

- 測試：`domain` 表格測試（日期格式、tab／CSV／空白三種明細、支出與手續費略過、末五碼抽取、配對優先順序與不重複）；`httpapi`（回報與待收款建議、確認後重貼變「已記錄」、過去收款末五碼、結算單合併回報、空白／過長／未知欄位、未登入、查詢次數不隨資料增加且 ≤ 5）；前端 Vitest（逐筆建議、改對應、一鍵走 `/payments/{id}/paid` 與 `/transfer-reports/{id}/record`、空結果、Big5 解碼）。
- 指令：`go test ./internal/domain/ ./internal/httpapi/`、`golangci-lint run ./...`、`npx vitest run`（相關檔案）、`npm run typecheck`、`npm run lint`、`npm run build && npm run size`。

## 風險

- 各家網銀格式不同：沒有表頭時欄位被壓縮，若同一列有 6 位以上的交易時間或序號可能被誤認成末五碼，最多讓信心降成「只有金額」，不會自動記錄。
- 同金額多筆待收款時只能靠末五碼或請款先後猜，所以保留改對應下拉選單，確認權在設計師。
