# 跨案件還沒到的材料總表（自主開發 #389）

- 日期：2026-12-20
- 狀態：完成
- PR：https://github.com/Jyunlion/interior_design/pull/446

## 目標
第 17 輪使用者測試：設計師每天早上要一案一案點進選材分頁才知道哪些料還沒到。做一頁總表列出所有進行中案件還沒到的材料，急的在前，可依廠商篩選，一通 LINE 問完同一家廠商的多個案件。

## 範圍
設計師頁 `/materials` 與首頁連結。頁名、分組、篩選、每列的動作與「問過廠商」後來重做，現在的規則見 [materials-at-risk](2026-12-25-materials-at-risk.md)；仍適用的：
- 不在總表新增或編輯下訂，回案件頁做。只列未封存案件，不列已到貨歷史。
- 標「已到貨」後留在原位，可復原或[記成支出](2026-12-20-material-arrival-expense.md)，重新整理後才消失，避免誤觸找不到。
- 廠商以去空白後完全相同視為同一家。
- 首頁列的計數只算有警示的項目，與案件卡一致。

## 重大決策
- 首頁列在多案時展開各案，最下面一個連結到總表（[simpler-home](2026-12-22-simpler-home.md)）；單案直接開案件。
- 「LINE 一次問某某（N 項）」只含篩選中且未標記到貨的項目，送貨地址不放（跨多案會太長，單筆「LINE 問廠商」仍附地址）。

## 技術設計
- store：`OpenMaterialOrders(ctx)` 一次 JOIN `cases` 查詢（帶案名、地址），Go 端 `sortOpenMaterialOrders` 排序；抽出 `scanMaterialOrder` 與既有查詢共用。
- API：`GET /api/material-orders` → `{orders: OpenMaterialOrder[]}`（`MaterialOrder` 欄位＋`caseName`、`caseAddress`），設計師專用；查詢數固定（測試保證不隨案件數成長）。
- 前端：`lib/materialOrders.ts` 新增 `vendorBatchMessage`、`materialOrderCasePath`、`materialOrdersPagePath`；`todayTasks.ts` 多案改 `to: '/materials'`；`CaseListPage` 加連結。不新增輸入型別、不改 schema。
