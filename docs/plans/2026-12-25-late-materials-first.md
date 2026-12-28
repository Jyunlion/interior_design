# 會耽誤進場的料先看到（#608）

- 日期：2026-12-25
- 狀態：完成
- 接 [material-orders-overview](2026-12-20-material-orders-overview.md)、[material-order-tracking](2026-12-19-material-order-tracking.md)

## 目標
一眼就知道哪一項料會讓哪個師傅空等、晚幾天，並能直接問廠商；其他的收成一列。

## 規則
總表的分組、排序、篩選與「問過廠商」已改見 [materials-at-risk](2026-12-25-materials-at-risk.md)。下面是總表與案件「選材叫料」的「材料下訂」共用的列：
- **會耽誤進場**：沿用後端的「到貨晚於進場」（`late_for_crew`），再加上兩種同樣來不及準備的：預計進場當天才到；師傅已經進場（含今天）而料還沒到，不管有沒有預計日。
- 列上寫哪個工種、哪天進場、晚幾天：「泥作 1/6（三）進場，晚 2 天到」「…，當天才到」「…，已經晚 3 天」「…，還沒到」。已過預計日的，天數從進場日算到今天。逾期但師傅還沒進場的，寫逾期幾天和哪天進場。
- 會耽誤進場與逾期的右側直接有「問廠商」；其他要點開才有動作。到貨日的填寫與修改見 [arrival-day](2026-12-25-arrival-day-and-round-33.md)。
- 標成已到貨的留在原位，可復原或記成支出；在案件裡，已到貨還沒記帳的直接有「記成支出」。
- 對應的選材有照片就顯示第一張小圖，沒有就不留空位。

## 決策
- 不改 `late_for_crew` 本身：當天到在進場準備、首頁件數與師傅頁仍算來得及，只在總表與「材料下訂」先提醒，首頁數字不變。
- 「材料到貨晚於進場」的說法改成一句（含天數），行程、選材提醒與選材面板共用。
- 移除列上的案名連結與案件頁的「已下訂」標籤；到案件改內容在「更多」。

## 設計
- `lib/materialOrders.ts`：`materialOrderHoldsUpCrew`、`materialOrderAlert`；元件 `MaterialOrderRow`、`AskVendorLink`、`MaterialOrderAlert`，樣式 `styles/material-order-row.css`。
- `GET /api/material-orders` 每筆多一個選填的 `photoId`（下訂對應選材的第一張照片），同一個查詢取得，不改 schema。
