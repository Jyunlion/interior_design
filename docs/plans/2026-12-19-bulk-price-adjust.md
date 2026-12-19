# 依工種批次調價（需求 #305）

- 日期：2026-12-19
- 狀態：完成
- PR：[#357](https://github.com/Jyunlion/interior_design/pull/357)

## 目標
材料、工資漲價時（例如年初），設計師要能對項目庫或一份報價草稿「依工種一次調整單價 N% 或固定金額」，不用一項一項改。

## 範圍
- 包含：項目庫「批次調價」（選工種、百分比或固定金額、可一併調成本、預覽後確認、單一交易）；報價草稿編輯頁同樣動作（只改畫面上的未儲存草稿，可復原這一次）。
- 不包含：排程調價、供應商價目表；已確認報價、已簽變更單（永遠不動）。

## 設計方向
- 項目庫：搜尋框上方一顆次要按鈕「批次調價」，展開面板：工種 chip 多選（第一顆「全部」）、`.segmented` 切「百分比／固定金額」、數值輸入、「成本單價也一起調」勾選；下方即時預覽「N 項會調整」與前 30 筆「舊價 → 新價」，其餘顯示「另 N 項」；被壓到 0 的列標示並出現警告。按「確定調整 N 項」才寫入，完成後顯示「已調整 N 項」。
- 報價草稿：項目編輯區上方同一個面板，按「套用到草稿」後只改草稿，畫面顯示「已調整 N 項」與「復原」按鈕；設計師照常檢查、按「儲存」。
- 觸控目標 ≥ 44px，沿用 `.chip-link`、`.segmented`、`.notice`，見 `docs/design.md` 使用體驗。

## 文件整理
- 無需修正：`docs/architecture.md` API 與金額規則、`backend/internal/store/catalog.go` 行為與文件一致。

## 假設
- 進位規則（重大決策）：百分比調整後，新價 ≥ NT$1,000 時四捨五入到十元，未滿 NT$1,000 四捨五入到元；固定金額調整不進位（原本就是整數）。
- 單價或成本為 0（未定價、沒填成本）的項目不調整，避免固定金額把「未定價」變成有價。
- 固定金額調降後低於 0 時壓到 0，預覽與結果都標示並警告；百分比下限 −50% 不會變負。
- 百分比範圍 −50%～+100%；固定金額範圍 ±NT$1,000,000，不可為 0。
- 「全部」= 不限工種，包含沒填工種的項目（顯示為「未分工種」）。
- 草稿中的減項（扣除）也一起調，因為單價同樣代表行情。

## 技術設計
- `domain.PriceAdjustment{Mode, Value}` 與 `AdjustPrice(price) (adjusted, clamped)`：進位與壓 0 規則放 `domain`；前端 `lib/priceAdjust.ts` 同規則，兩邊用同一組案例測試。
- `store.PreviewCatalogPriceAdjust` / `AdjustCatalogPrices`（`catalog_price_adjust.go`）：讀全部項目庫（不受列表 200 筆上限影響），依工種篩選後計算；套用在 `inTx` 裡 `SELECT ... FOR UPDATE` 重新計算再逐筆 `UPDATE`，只動 `catalog_items`，不碰 `quotes`／`change_orders`。不改 `use_count`。
- API：`POST /api/catalog/price-adjust/preview`（數值 0 也可，用來取得工種清單）與 `POST /api/catalog/price-adjust`（沒有要調整的項目回 400）。輸入 `CatalogPriceAdjustInput{trades, mode, value, includeCost}`，加進 `inputs.ts` 與 `frontend_contract_test.go`。
- 前端：`components/PriceAdjustForm.tsx`（共用表單與預覽）、`CatalogPriceAdjust.tsx`（項目庫面板，呼叫預覽 API）、`QuotePriceAdjust.tsx`（草稿面板，前端計算）。
- 沒有新資料表。

## 步驟
1. [x] `domain` 調價規則與測試 — `backend/internal/domain/price_adjust.go`
2. [x] store 預覽／套用與 API 路由、錯誤訊息、測試（含確認報價不受影響）— `backend/internal/store/catalog_price_adjust.go`、`backend/internal/httpapi/`
3. [x] 前端規則、API、輸入欄位 — `frontend/src/lib/priceAdjust.ts`、`frontend/src/api/`
4. [x] 項目庫面板與報價草稿面板、測試 — `frontend/src/components/`、`frontend/src/pages/`

## 驗證方式
- 測試：`go test ./internal/domain/ ./internal/httpapi/ -run 'PriceAdjust|FrontendContract'`；`npx vitest run` 相關檔案。
- 指令：lint、typecheck、`npm run build && npm run size`。

## 風險
- 預覽與確認之間項目庫若被改，確認時以當下資料重新計算，數字可能與預覽略有差異（單一使用者，機率低）。

## 交付說明

### 重大決策（已照建議處理）
- 進位規則：百分比調整後滿 NT$1,000 四捨五入到十元、未滿到元；固定金額不進位。規則放 `domain.PriceAdjustment.Apply` 與 `frontend/src/lib/priceAdjust.ts`，兩邊同一組案例測試。
- 單價或成本為 0 的項目不調（避免把未定價變成有價）；固定金額調到負數壓成 0 並警告。
- 草稿的減項也一起調；項目庫調價不改 `use_count`，只更新 `updated_at`。

### 需要你執行或核准
無

### 一、摘要
設計師在項目庫或報價草稿依工種一次調整單價（百分比或固定金額，可連成本一起），先看預覽再套用；已確認報價與已簽變更單完全不動。

### 二、流程
1. 項目庫「批次調價」→ 選工種、方式、數值 → 前端（250ms 防抖）呼叫 `POST /api/catalog/price-adjust/preview`，後端讀全部項目庫計算，回傳工種清單與變動列。
2. 按「確定調整 N 項」→ `POST /api/catalog/price-adjust`，後端在單一交易內 `SELECT ... FOR UPDATE` 重新計算並逐筆更新 `catalog_items`；沒有可調項目回 400。
3. 報價草稿「依工種調價」→ 前端直接算出新草稿與預覽 →「套用到草稿」只改未儲存的草稿並顯示「已調整 N 項　復原」，設計師照常按「儲存」。

### 三、商業邏輯
| # | 規則 | 實作位置 | 測試 |
|---|------|----------|------|
| 1 | 百分比 −50～+100，金額 ±100 萬 | `backend/internal/domain/price_adjust.go` | `TestPriceAdjustmentValidate`、`priceAdjust.test.ts` |
| 2 | 進位：滿千到十元、未滿到元；金額不進位 | 同上 | `TestPriceAdjustmentApply`、`adjustPrice` |
| 3 | 低於 0 壓成 0 並計數警告 | 同上、`PriceAdjustForm.tsx` | 同上、`QuotePriceAdjust.test.tsx` |
| 4 | 只調選到的工種（空 = 全部，含未分工種），0 元不調 | `backend/internal/store/catalog_price_adjust.go` | `TestCatalogPriceAdjustPreviewsThenAppliesByTrade` |
| 5 | 已確認報價與已簽變更單不受影響 | 只更新 `catalog_items` | `TestCatalogPriceAdjustLeavesQuotesAndChangeOrdersAlone` |
| 6 | 草稿調整不送出、可復原 | `frontend/src/components/QuotePriceAdjust.tsx` | `QuotePriceAdjust.test.tsx` |

### 四、風險與限制
- 預覽與確認之間項目庫被改時，以確認當下資料重算，結果訊息顯示實際筆數。
- 沒有在瀏覽器實機截圖檢查 360／390 寬度，只有元件測試。
