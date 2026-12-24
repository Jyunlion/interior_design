# 設計提案（風格與材質）

- 日期：2026-12-22
- 狀態：完成
- 需求：#412
- PR：[#486](https://github.com/Jyunlion/interior_design/pull/486)

## 目標

設計師把參考照片、材質說明與配色整理成一頁，用 LINE 傳給業主挑方向，風格定了再報價。

不做：AI 生圖、3D。修改次數與委託單對照見 [design-fee-clarity](2026-12-22-design-fee-clarity.md)，轉成選材與材料庫帶入見 [proposal-to-selections](2026-12-22-proposal-to-selections.md)，從靈感圖庫挑照片見 [inspiration-library](2026-12-24-inspiration-library.md)，當面簡報與當面選定見 [proposal-present-mode](2026-12-24-proposal-present-mode.md)。

## 畫面

- 設計提案（`ProposalEditor`、`ProposalBoard`）：放在「報價」分頁，因為還沒報價的案件一打開就在這裡，也不用在已有 4 段的「工地」再加一段。編輯頁自動儲存、狀態寫在底部操作列；照片一次選多張、點照片才出現品名、規格與搬動（排版見[提案初稿](2026-12-24-proposal-from-liked-photos.md)）；刪除方案或區塊用「復原」，不先問。改版時最上面是業主對上一個有回覆版本的選擇、留言與標記照片（`ProposalPreviousReply`，預設展開；業主說都不要時也一樣），再來是收合的「業主需求與備註」（`ClientBrief`）；預覽時都不出現。業主頁由上到下是封面 → 狀態 → 跳到方案 → 照片與配色（版面見 [portfolio-like-proposal](2026-12-24-portfolio-like-proposal.md)）→ 選方案、留言與送出，選方案放最後，因為要看完才選。修改次數的提示（`ProposalRevisionNotice`）見 [design-fee-clarity](2026-12-22-design-fee-clarity.md)。

## 規則

1. 狀態：`draft` → `sent` → `confirmed`（選了方案）或 `asked`（都不要，想再調整）。只有草稿能改；每個方案至少要有一張照片、一個配色或一段說明才能送出，空的區塊送出時移除。
2. 業主選一個方案，或選「都不要，想再調整」，並填姓名，不需手寫簽名（與選材同級）；標照片與留言都是選填。只有一個方案時問「可以，照這個方向」或「還要再調整」，不預選。想再調整的規則見 [proposal-none-fits](2026-12-24-proposal-none-fits.md)。
3. 送出後鎖定，重複送出會被拒絕。
4. 內部備註不出現在任何分享連結；業主只能讀這份提案裡的照片。
5. 未回覆的已送出提案可刪除（連結失效）；已回覆的不可刪除。
6. 未回覆、沒有當面選定且沒有較新送出版本的提案，列入「等業主處理」與「LINE 提醒業主」。

## 重大決策（已照建議處理）

- **改版採圖面文件的做法**：每版各一列，「改成新版本」複製成草稿。業主手上的舊連結內容不變、仍可回覆，直到新版真的送出，才改說「這是舊版」、停止收回覆並連到新版。不採會議紀錄的「撤回再改」，因為業主可能正在看。
- **業主可以都不要**（#519，取代原本「都不喜歡時仍要選一個」）：硬選的方案會被當成定案，拿去報價和轉選材。
- **同業唯讀連結不含提案內容**，因為有業主的偏好與留言。
- **編輯頁自動儲存**，不放「儲存」按鈕；挑照片時常被打斷。

## 技術設計

資料表 `design_proposals`、`design_proposal_options`、`design_proposal_sections`（`colors` 為 JSON）、`design_proposal_items`（指向 `photos`）。分享種類 `proposal`。

| 方法 | 路徑 | 說明 |
|------|------|------|
| GET、POST | `/api/cases/{id}/proposals` | 列表、新增草稿 |
| GET、PUT、DELETE | `/api/proposals/{id}` | 讀取、整份更新草稿、刪除 |
| POST | `/api/proposals/{id}/send` | 鎖定並產生連結 |
| POST | `/api/proposals/{id}/revise` | 複製成下一版草稿；已有草稿就回傳那份 |
| POST | `/api/proposals/{id}/reminded` | 記錄已提醒 |
| POST | `/api/share/{token}/proposal-reply` | `name`、`optionId` 或 `asksChange`、`comment`、`reactions[]` |

- 提醒與進度連結的摘要併入既有的分享連結查詢，不增加查詢次數。
- 自動儲存由 `lib/autosave.ts` 依序送出，一次只有一個請求；失敗會保留並重試，離開頁面或切到 LINE 時立即存。
- `PhotoUploader` 新增 `onUploaded`，逐張回報，邊上傳邊打字也不會漏掉照片。
