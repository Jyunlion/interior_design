# 工種名稱寫法不同也對得上同一工種

- 日期：2026-12-20
- 狀態：完成
- PR：#443；#392 補確認完工前的未改善缺失數；#396 補工資未付

## 目標

工種是自由文字，排程寫「水電工程」、報價寫「水電」、材料寫「水電師傅」時，原本逐字比對對不上，材料晚到提醒、依工種請款時機、師傅連結的施工項目與缺失、工錢帶入、現金流預估與工種預算都會漏掉。改成用同一套規則把工種名稱正規化後再比。

## 範圍

- 包含：後端 `domain.TradeKey`／`SameTrade`、前端孿生函式 `lib/tradeKey.ts`、共用測試表；套用到下列比對點。
- 不包含：改寫已存的工種文字；報價與 Excel 的工種分段（照設計師寫的分，不合併）；項目庫、常用句、保固項目與保養須知的去重（各自是設計師自訂的清單）；排程橫條圖分列。

## 設計方向

不適用（沒有新畫面）。合併後顯示的工種名稱一律用「第一次出現的寫法」，不顯示正規化後的鍵。

## 文件整理

- 無需修正；`docs/architecture.md`「本專案的架構規則」補一行工種比對規則，README 功能補一行。

## 假設

- 正規化規則（前後端一致）：
  1. 全形英數符號轉半形、全形空白轉半形；前後空白去掉，中間連續空白縮成一個；英文轉小寫。
  2. 反覆去掉結尾的「工程、工班、師傅、師、工、類」，但去掉後必須還有字（「工程」本身不變）。
  3. 別名表（保守，只收台灣常見同義寫法）：水電配管→水電；漆→油漆（漆工）；木→木作（木工）；泥、泥水、土水→泥作；系統家具、系統傢俱→系統櫃；窗、鋁門窗→鋁窗；打除→拆除。
- 刻意不合併：電工 ≠ 水電、冷氣 ≠ 空調、窗簾 ≠ 鋁窗（可能是不同師傅）。
- 空白工種：`SameTrade` 不把兩個空白當同一工種（材料、請款時機、師傅推薦）；缺失分組與工錢帶入沿用原本「空白也是一組」的行為，直接比 `TradeKey`。

## 技術設計

- `backend/internal/domain/trade.go`：`TradeKey(string) string`、`SameTrade(a, b string) bool`。
- `frontend/src/lib/tradeKey.ts`：`tradeKey`、`sameTrade`。
- 共用測試表 `frontend/src/lib/tradeKey.cases.json`，Go（`domain/trade_test.go` 讀 `../../../frontend/...`，同 `frontend_contract_test.go` 的做法）與 Vitest 都跑同一份。
- 重大決策：SQL 的 `trade = ?` 改成在 Go 比。每案的排程、缺失、報價項目筆數都很少，撈出該案資料在 Go 比最簡單，不必在 PostgreSQL 再寫一份正規化函式或加儲存的正規化欄位（兩份規則容易不同步）。
- 套用點：

| 位置 | 原本 | 改成 |
|------|------|------|
| `store/material_orders.go` 材料對應的師傅進場日 | 子查詢 `ka.trade = mo.trade` | 子查詢回傳該案未完工排程 JSON，Go 用 `SameTrade` 取最早進場日 |
| `store/payment_triggers.go` 依工種請款時機進度 | `LATERAL ... a.trade = m.trigger_trade` | 回傳該案排程 JSON，`tradeProgress` 在 Go 彙總 |
| `store/payment_triggers.go` 設定請款時機檢查、可選工種清單 | `trade = ?`、`GROUP BY trade` | `scheduledTrades` 依 `TradeKey` 去重，檢查用 `SameTrade` |
| `store/crew_work_items.go` 師傅連結施工項目、明日提醒 | `TRIM(li.trade) = ANY(?)` | 撈該案全部有工種的項目，Go 依 `TradeKey` 分組 |
| `store/punch_fix.go` 缺失派工、師傅連結缺失 | `btrim(trade) = ?`、`k.trades` 陣列比對 | `openPunchTrades`、`latestAssignmentForTrade`、`crewContactForTrade` 在 Go 比；範圍檢查比 `TradeKey` |
| `store/crew_last_pay.go` 上次工錢帶入、通訊錄各工種上次工錢 | `ORDER BY TRIM(a.trade) = ?`、`DISTINCT ON (TRIM(trade))` | Go 先找同工種，沒有再取第一筆；依 `TradeKey` 去重 |
| `store/cash_flow.go` 現金流師傅工錢預估 | 依 `TRIM(trade)` 對排程、成本、支出 | 依 `TradeKey` 對，標籤用排程原文 |
| `store/crew_contacts.go` 通訊錄工種去重 | 逐字 | `SameTrade` |
| `httpapi/client_supplied_items.go` `firstTradeStarts`（自備品、材料的工種進場日） | 逐字 | `TradeKey` |
| `store/crew_done_review.go` 確認完工前的未改善缺失數（#392 補，#388 後加的） | 子查詢 `BTRIM(p.trade) = BTRIM(a.trade)` | 排程查詢欄位回傳該案待改善且未回報缺失的工種 JSON，`countSameTrade` 在 Go 用 `SameTrade` 計數，查詢數不變 |
| `store/unpaid_labor.go` 首頁「工資未付」比對已記的工錢（#396 補） | 子查詢 `TRIM(e.trade) = a.trade` | 子查詢回傳該師傅在該案的未歸帳支出 JSON（工種、金額），`recordedLabor` 在 Go 用 `SameTrade` 加總；同師傅的「水電」「水電工程」排程併成一組，不重複扣已記工錢 |
| 前端 `lib/crews.ts` 依工種推薦師傅 | `===` | `sameTrade` |
| 前端 `lib/crewPay.ts` 上次工錢是否同工種 | `trim() ===` | `tradeKey` |
| 前端 `CaseClientItems.tsx` 建議送達日 | `===` | `sameTrade` |
| 前端 `lib/phrases.ts` 日誌常用句預選在場工種 | `===` | `sameTrade` |
| 前端 `lib/punch.ts` 缺失依工種分組 | `trim()` | `tradeKey`，傳給後端的仍是原文 |
| 前端 `lib/expenses.ts` 各工種預算對照 | `trim()` | `tradeKey`，顯示第一次出現的寫法 |

- 查過不需改的：項目庫（`catalog_items`）、常用句（`site_log_phrases`）的 SQL `trade = ?` 是自訂清單的去重，依範圍刻意保留；師傅交接留言（#368 `previousHandoffs`／`nextTrade`）與首頁可能延誤（#365 `delayRisks`）都只看排程日期，不比工種；材料晚到的首頁提醒走 `queryMaterialOrders`，已含在第一列。

## 步驟

1. [x] `domain.TradeKey`／`SameTrade` 與共用測試表 — `backend/internal/domain/trade.go`、`frontend/src/lib/tradeKey.cases.json`
2. [x] 前端孿生函式與測試 — `frontend/src/lib/tradeKey.ts`
3. [x] 後端各比對點改用 `TradeKey` — 見上表
4. [x] 前端各比對點改用 `tradeKey`／`sameTrade` — 見上表
5. [x] 文件：README 功能、`docs/architecture.md`

## 驗證方式

- 測試：`domain` 表格測試（共用 JSON）；每個套用點至少一個「水電 vs 水電工程」測試（材料、請款時機、施工項目、缺失派工與通訊錄、上次工錢、通訊錄上次工錢、現金流、自備品進場日、通訊錄去重；前端師傅推薦、工錢、自備品、常用句、缺失分組、工種預算）。
- 指令：`go test ./internal/domain/ ./internal/store/`、`go test ./internal/httpapi/ -run '...'`、`golangci-lint run ./...`、`npx vitest run <相關檔案>`、`npm run lint`、`npm run typecheck`、`npm run build && npm run size`。

## 風險

- 別名可能誤合併：清單保守，要加別名時改 `trade.go`、`tradeKey.ts` 與共用測試表。
- 去掉「工」結尾會讓「電工」變「電」，這只是比對鍵，不影響顯示。
- 請款時機的子查詢改成回傳整案排程 JSON，案件多時資料量稍增，每案排程筆數少，可接受。
