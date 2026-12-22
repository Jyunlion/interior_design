# 變更單帶入丈量、丈量合計設為案件坪數（自主開發 #197）

狀態：完成

## 目的

追加減的數量和案件坪數跟現場丈量一致，不用再手算或兩邊各打一次。

## 變更單

- `ChangeOrderPage` 草稿時讀 `GET /api/cases/{id}/measurements`，傳給 `LineItemsEditor` 的 `spaces`；「帶入丈量」沿用報價的 `MeasurementPicker`（同一個元件，不複製），單位對應與四捨五入到小數一位都相同。
- 減項：挑選只填正的數量，「減項」切換維持原狀，送出時仍由 `deduction` 轉成負的 `quantityMilli`。
- 已送出或已簽認的變更單不讀丈量（不可編輯）。

## 丈量頁設為案件坪數

- 合計列顯示「地坪合計 X 坪」與「案件登記 Y 坪／案件還沒填坪數」，旁邊「設為案件坪數」按鈕；合計為 0 或兩者相同時不顯示按鈕。
- 案件已有不同坪數時，先出現行內確認（「把案件坪數從 Y 改成 X？」），按「確定更新」才送出；空白時直接更新。
- `PUT /api/cases/{id}` 是整筆取代，前端用 GET 回來的案件經 `inputs.ts` 新增的 `caseInput` 欄位清單過濾後，只改 `areaPing`（`X/10`，小數一位）送出；`finishOn` 不變，不需要展延原因。`createCase`／`updateCase` 一律走 `caseInput`，`frontend_contract_test.go` 對應 `store.CaseInput`。
- 合計用畫面上目前有效的空間（含尚未儲存的），與合計文字一致。

扣門窗面積與一次帶入多項見 [quote-from-measurements](2026-12-22-quote-from-measurements.md)。
