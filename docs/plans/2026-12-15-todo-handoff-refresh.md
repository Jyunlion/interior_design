# 業主想調整轉變更單的分期預覽、待辦給業主後即時更新

- 日期：2026-12-15
- 狀態：完成
- 來源：自主開發 #271（接續 #266 變更單分期預覽、#260 待辦給業主）

## 目標
- 業主「有問題或想調整」按「轉成變更單草稿」後，補上金額時也要即時看到「同意後會併入第 N 期」。
- 案件待辦按「給業主／收回」（或勾完成、刪除、新增）後，「等業主處理」清單與案件頁上方摘要立刻更新，不必重新整理。

## 結論與做法
- 轉單後直接進入 `ChangeOrderPage`（`/change-orders/{id}`），既有草稿也會呼叫 `useChangeOrderBillingPreview`（帶 `changeOrderId`），原本就會顯示；只補測試，不改程式。
- `CaseTodos` 加選填 `onChanged`，每次成功變更後呼叫；`CaseDetailPage` 傳入 `reload`（同 `CaseCrewRequests`），重新取得案件後 `WaitingOnClient` 依 `caseData` 重新載入。
