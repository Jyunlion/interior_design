# 確認的選材一鍵下訂

- 日期：2026-12-22
- 狀態：完成
- 需求：#450
- PR：[#519](https://github.com/Jyunlion/interior_design/pull/519)

## 目標

業主確認選材後，設計師要逐項重打成材料下訂，還要心算哪天前要訂。磁磚晚到是師傅空等最常見的原因。讓他一次建好全部下訂，並在來得及的時候提醒。

不做：數量計算、廠商報價、自動傳送、扣掉假日的交期。

## 畫面

還沒下訂幾項、最早哪天前要訂寫在選材頁的一行提醒，清單（`SelectionsToOrder`）從提醒的「去下訂」、下方「一次下訂」或 `#selections-to-order` 打開（[material-wall](2026-12-24-material-wall.md)）；依廠商分組，最急的在前。建立後捲到「材料下訂」，最上面是今天下訂的各家廠商與 LINE 按鈕。

## 規則

1. 還沒下訂：同一位置＋項目業主最後一次確認、沒有新選項在等、也沒有對應下訂的選材。業主自己買的不算（[軟裝採購](2026-12-28-soft-furnishing-list.md)）。
2. 廠商、交期從材料庫帶：名稱＋型號相同（忽略大小寫、全半形、空白），或規格就是「材料名稱 型號」（從材料庫帶入時的寫法）。多筆相同取最近更新的。工種以選材為準，沒設才用材料庫的。
3. 最晚下訂日＝同工種最早還沒完工的進場日（沒排工班的軟裝用[擺場日](2026-12-28-soft-furnishing-deadlines.md)）減交期，用日曆天，和「到貨晚於進場」的比法一致（進場當天到算來得及）。沒填交期就不猜，當場可以填，存回材料庫；材料庫沒有這項就順便存進去。
4. 預設全部勾選，兩種例外不勾：價差還沒簽、同一項以前訂過別款（先跟廠商改單比較對）。
5. 取消勾選預設是「師傅自備」，可以改成「之後再訂」（還會提醒）。師傅自備記在位置＋項目上，業主改選也不再問，可以改回要訂。
6. 提醒：最晚下訂日在 3 天內或已過；沒填交期的，7 天內進場就提醒。沒排同工種進場、已驗收、已封存、師傅自備都不提醒。價差還沒簽的照算，因為時間不等人。
7. 不會重複建立：建立時鎖住這案的選材，已有對應下訂的直接回傳那筆。業主剛改選的回 409。
8. 預計到貨日留空：交期只是平常值，等廠商回覆才填。留空時進場前檢查照舊列「還沒有到貨日」。
9. 下訂對應的選材被改選或重開時，下訂列寫出現在的狀況（到貨後也寫）；編輯下訂可以改成對應新的選擇。
10. 給廠商的文字只有品項、數量／備註、要用的日期與送貨地點，不放案名（多半是業主姓氏）、業主姓名與價格。

## 重大決策（已照建議處理）

- 首頁自成一列「選材該下訂」，不併進進場前檢查，因為最晚下訂日常在進場前好幾週。「稍後」只能延到明天。
- 舊的下訂若是從選材帶入的（品項文字相同、備註以位置開頭）在加欄位那次自動對應，只做一次，之後手動解除的不會被連回去；自己打的不猜，可以在編輯裡選對應的選材。

## 技術設計

- 欄位：`materials.lead_days`（0＝沒填，最多 365）、`material_selections.crew_supplied_at`、`material_orders.selection_id`（選材刪除時清空）。
- `store/selection_orders.go`：清單與摘要共用一個查詢，並把摘要原本的「材料到貨」查詢併進來（`GET /api/cases` 的查詢與來回次數不變；另開一句會用滿 10 條連線、多一次來回），工種與材料在 Go 比對。摘要 `selectionsToOrder` 只列到期的，業主進度連結會清掉。
- `MaterialOrder` 多 `selectionId`、`selectionState`（`changed`／`reopened`）、`selectionNow`，沿用 `selectionProgressByPlace` 判斷。

| 方法 | 路徑 | 說明 |
|---|---|---|
| GET | `/api/cases/{id}/selection-orders` | `{toOrder, crewSupplied}`，最晚下訂日早的在前 |
| POST | `/api/cases/{id}/selection-orders` | `{orders: [{selectionId, vendor, note}], crewSupplied: [id]}` → `{orders}` |
| PUT | `/api/cases/{id}/selection-crew-supplied` | `{selectionIds, supplied}` → 204 |
| PUT | `/api/selections/{id}/lead-days` | `{leadDays, vendor}` → `Material`；廠商只補空白的 |

`MaterialOrderInput` 多 `selectionId`，`MaterialInput` 多 `leadDays`。
