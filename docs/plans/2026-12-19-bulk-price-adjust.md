# 依工種批次調價（需求 #305）

- 日期：2026-12-19
- 狀態：完成；項目庫的調價方式已改成先選調成本或調售價、可勾項目、可復原，見[批次調價不會誤以為多賺](2026-12-28-price-adjust-by-purpose.md)（#683），報價草稿的「依工種調價」照下面的規則
- PR：[#357](https://github.com/Jyunlion/interior_design/pull/357)

報價草稿調低的單價只算那位客人，傳出後不會改項目庫，見[殺價只算那位客人](2026-12-28-one-client-discount.md)（#712）。

## 目標
材料、工資漲價時（例如年初），設計師要能對項目庫或一份報價草稿「依工種一次調整單價 N% 或固定金額」，不用一項一項改。

## 範圍
- 包含：項目庫「批次調價」（選工種、百分比或固定金額、可一併調成本、預覽後確認、單一交易）；報價草稿編輯頁同樣動作（只改畫面上的未儲存草稿，可復原這一次）。
- 不包含：排程調價、供應商價目表；已確認報價、已簽變更單（永遠不動）。

## 設計方向
- 項目庫：搜尋框上方一顆次要按鈕「批次調價」，展開面板：工種 chip 多選（第一顆「全部」）、`.segmented` 切「百分比／固定金額」與「調高／調低」、數值輸入（不用打負號，iPhone 數字鍵盤沒有）、「成本單價也一起調」勾選；下方即時預覽「N 項會調整」與前 30 筆「舊價 → 新價」，其餘顯示「另 N 項」；被壓到 0 的列標示並出現警告。按「確定調整 N 項」才寫入，完成後顯示「已調整 N 項」。
- 報價草稿：項目編輯區上方同一個面板，按「套用到草稿」後只改草稿，畫面顯示「已調整 N 項」與「復原」按鈕；設計師照常檢查、按「儲存」。
- 觸控目標 ≥ 44px，沿用 `.chip-link`、`.segmented`、`.notice`，見 `docs/design.md` 使用體驗。

## 假設
- 進位規則（重大決策）：百分比調整後，新價 ≥ NT$1,000 時四捨五入到十元，未滿 NT$1,000 四捨五入到元；固定金額調整不進位（原本就是整數）。
- 單價或成本為 0（未定價、沒填成本）的項目不調整，避免固定金額把「未定價」變成有價。
- 固定金額調降後低於 0 時壓到 0，預覽與結果都標示並警告；百分比下限 −50% 不會變負。
- 百分比範圍 −50%～+100%；固定金額範圍 ±NT$1,000,000，不可為 0。
- 「全部」= 不限工種，包含沒填工種的項目（顯示為「未分工種」）。
- 草稿中的減項（扣除）也一起調，因為單價同樣代表行情。

## 技術設計
- `domain.PriceAdjustment{Mode, Value}` 與 `PriceAdjustment.Apply(price) (adjusted, clamped)`：進位與壓 0 規則放 `domain`；前端 `lib/priceAdjust.ts` 同規則，兩邊用同一組案例測試。
- `store.PreviewCatalogPriceAdjust` / `AdjustCatalogPrices`（`catalog_price_adjust.go`）：讀全部項目庫（不受列表 200 筆上限影響），依工種篩選後計算；套用在 `inTx` 裡 `SELECT ... FOR UPDATE` 重新計算再逐筆 `UPDATE`，只動 `catalog_items`，不碰 `quotes`／`change_orders`。不改 `use_count`。
- API：`POST /api/catalog/price-adjust/preview`（數值 0 也可，用來取得工種清單）與 `POST /api/catalog/price-adjust`（沒有要調整的項目回 400）。輸入 `CatalogPriceAdjustInput{trades, mode, value, includeCost}`，加進 `inputs.ts` 與 `frontend_contract_test.go`。
- 前端：`components/PriceAdjustForm.tsx`（共用表單與預覽）、`CatalogPriceAdjust.tsx`（項目庫面板，呼叫預覽 API）、`QuotePriceAdjust.tsx`（草稿面板，前端計算）。
- 沒有新資料表。

## 風險
- 預覽與確認之間項目庫若被改，確認會被擋下並重新預覽，見[批次調價不會誤以為多賺](2026-12-28-price-adjust-by-purpose.md)。

## 規則位置
- 進位與壓 0：`domain/price_adjust.go`、`lib/priceAdjust.ts`。
- 直接打 `-10` 會切到「調低」：`lib/priceAdjust.ts` 的 `typedAdjustment`、`parseRule`。
- 項目庫調價只更新 `catalog_items`，已確認報價與已簽變更單不受影響。
