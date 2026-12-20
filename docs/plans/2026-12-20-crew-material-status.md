# 師傅連結顯示材料到貨狀態（自主開發 #382）

- 日期：2026-12-20
- 狀態：完成
- PR：https://github.com/Jyunlion/interior_design/pull/441

## 目標
師傅進場前最常問「料到了沒」。#377 的材料下訂只有設計師看得到；讓進場連結列出同工種的材料下訂狀態，師傅自己就能看到料到了沒、會不會晚於進場。

## 範圍
- 包含：師傅進場連結（`crew`）收合區「材料」：品項、數量／備註、到貨狀態、晚於本人進場日的紅字提醒；沒有符合的下訂就不顯示。
- 不包含：師傅任何寫入動作（叫料維持既有「叫料」區）、廠商、業主連結（仍看不到材料下訂）、「我的行程」連結、模糊工種比對（#384）。

## 設計方向
- 位置：設計師交代與待改善缺失之後、「叫料／要準備的東西」之前，`ShareFold` 標題「材料」。
- 右側 meta：有晚到時紅字「N 項晚於您進場」並預設展開；否則「N 項未到」或「都已到貨」。
- 每筆：品項（粗）＋徽章「已到貨 12/19（六）」（confirmed）／「預計 12/25（五）到貨」（requested；晚到時 warning）／「到貨日未定」；第二行灰字數量／備註；晚到時 `text-danger`「預計到貨晚於您進場日」。底部提示「料沒到請直接 LINE 設計師」。

## 文件整理
- 無。

## 假設
- 工種比對：`domain.SameTrade`（去空白後完全相同，空白不比對）；#384 加模糊比對時只要換這個函式。
- 「您進場日」= 這筆派工自己的 `starts_on`（不是同工種最早一筆），與 `domain.MaterialOrderWarnings` 同規則：預計到貨日晚於進場日才提醒，同一天不算。
- 已回報完工的派工不再顯示晚到提醒；未下訂預計日或已到貨不提醒。
- 已到貨的也列出（讓師傅確認料在現場），排序沿用設計師清單：未到貨在前（預計日早的在前，空白最後），已到貨新到舊。

## 重大決策
- 不顯示廠商：廠商與進價關係是設計師的，師傅有問題找設計師；回應的 JSON 根本沒有 `vendor` 欄位，分享外洩掃描新增 `vendor` 禁用鍵。
- 顯示數量／備註（需求要求）；設計師若在備註寫敏感資訊會被師傅看到，表單文字維持「數量／備註」。

## 技術設計
- store：`CrewMaterialOrders(ctx, caseID, trade, crewStartsOn)` 一次查詢該案有工種的下訂，Go 端用 `domain.SameTrade` 過濾，並以本人進場日重算警示。
- httpapi：`shareCrew.materials []shareCrewMaterial{item, note, expectedOn, arrivedOn, lateForCrew}`（`crew_materials.go`），`buildCrew` 多一次查詢，不隨筆數增加。
- 前端：`ShareCrewMaterial` 型別、`components/share/CrewMaterials.tsx`，`CrewView` 放在叫料之前。
- 不需 schema 變更、不新增輸入型別。

## 步驟
1. [x] `domain.SameTrade` 與測試
2. [x] store 查詢與 httpapi 分享欄位、測試（內容、排序、無廠商、完工後不提醒、查詢數不隨筆數成長）
3. [x] 分享外洩掃描：材料備註只給師傅 A 與同行唯讀，廠商只給同行唯讀，`vendor` 鍵禁止
4. [x] 前端元件與測試
5. [x] 文件：README 師傅連結、`docs/design.md` 師傅連結收合區

## 驗證方式
- `go test ./internal/domain/ ./internal/httpapi/ -run 'TestSameTrade|TestCrewLink|TestEveryShareLinkHidesDesignerOnlyData|TestMaterialOrders'`
- `npx vitest run src/components/share/CrewMaterials.test.tsx`、lint、typecheck、`npm run build && npm run size`

## 風險
- 工種文字不一致時師傅看不到料（#384 模糊比對會改善）。
