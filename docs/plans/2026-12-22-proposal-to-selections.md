# 設計提案轉成選材

- 日期：2026-12-22
- 狀態：完成，待合併
- 需求：#413
- PR：[#492](https://github.com/Jyunlion/interior_design/pull/492)

## 目標

業主選定方案後，設計師不用重打，就能把喜歡的材料變成選材請業主確認；做提案時也能直接從材料庫加照片。

## 範圍

- 做：已選定的提案一次轉多項選材、標示已轉過的、存到材料庫、編輯提案時從材料庫加入。
- 不做：自動傳給業主（沿用選材確認連結）、改動已鎖定的提案。

## 設計方向

見 [design.md](../design.md)「設計提案」。

## 業務規則

1. 只有業主選定、且沒有更新版本送出的提案可以轉，只列業主選的那個方案。
2. 業主喜歡且有品名的先勾好；不要的不勾，但設計師可以自己勾。沒寫品名的要補品名才能轉，補的品名只寫進選材。
3. 位置＝區塊名稱，項目＝品名，規格照帶；沒寫規格填「同提案照片」，因為選材的規格必填。工種沿用 `suggestedTrade`。照片複製一份。
4. 同一份提案的各版本裡，區塊、照片、品名、規格都一樣就算同一項，不會重複建立；改了其中一樣視為新材料。刪掉選材後可以再轉。
5. 存到材料庫沿用選材的規則；「同提案照片」不當成型號存進去。
6. 從材料庫加入只帶第一張照片、名稱與型號，不帶廠商、價格與備註；沒有照片的材料不能加入。

## 重大決策（已照建議處理）

- **來源記在選材上**（`material_selections.proposal_item_id`），不寫回提案，鎖定的提案完全不變。
- **轉選材不呼叫 `prefillSelection`**，改用它底下的 `copyPhotoFiles`、`insertCasePhotoCopies`，讓整批在同一個交易完成；連點或中途失敗不會留下多的選材或照片。從材料庫加入則直接用 `prefillSelection`。

## 技術設計

| 方法 | 路徑 | 說明 |
|------|------|------|
| GET | `/api/proposals/{id}/selections` | 已轉過的 `[{itemId, selectionId}]` |
| POST | `/api/proposals/{id}/selections` | `items[]`：`itemId`、`name`、`trade`；回傳同上 |
| POST | `/api/proposal-items/{id}/material` | `trade`；存到材料庫，回 `{material, created}` |
| POST | `/api/cases/{id}/proposal-item-from-material/{materialId}` | 複製照片到案件，回傳可放進草稿的項目 |

## 驗證方式

`proposal_selections_test.go`（重複、連點、改版、刪除案件、廠商與價格不外流）、備份還原、`ProposalPage.test.tsx`、`e2e/design-proposal.spec.ts`；390×844、360×640 截圖。
