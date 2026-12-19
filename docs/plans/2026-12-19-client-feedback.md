# 完工回饋與作品授權（自主開發 #311）

- 日期：2026-12-19
- 狀態：完成

## 目標
案子驗收後，設計師想知道業主滿不滿意、哪裡做得好，累積口碑；也想把前後對照照片放進作品集，但需要業主同意的紀錄。業主在進度連結留下星等與想說的話，分開勾選「同意使用前後對照照片」與「同意引用回饋文字」；設計師在案件驗收分頁與工作室「業主回饋」頁看到所有回饋與授權。

## 範圍
- 包含：進度連結「完工回饋」卡（驗收簽名後出現，也列在「待您處理」最後一項）；1–5 星、回饋文字（≤ 500 字）、稱呼（≤ 30 字）、兩個同意勾選；送出後 7 天內可修改；案件「驗收」分頁的回饋卡（星等、文字、稱呼、授權與日期、「LINE 請業主留回饋」與提醒次數）；「業主回饋」列表頁（平均星等、新到舊、連到案件）；整案匯出、全部備份與還原。
- 不包含：公開作品集頁、Google 評論連結（工作室資料多一欄要改輸入合約與畫面，不算「順手」，留給之後有公開頁時一起做）、設計師代填或修改業主回饋、回饋進「最近的回覆」動態。

## 設計方向
- 延續 [design.md](../design.md) 手機單手操作：星星是 5 顆各 48px 的按鈕（`aria-pressed`、`aria-label="4 星"`），選了之後下方寫「4 星・滿意」；勾選框整列可點、高度 ≥ 44px；送出按鈕全寬。
- 業主端卡片放在「待您處理」與前後對照相簿之後、保固卡之前（有前後對照時剛好看完照片再請同意）。已送出：顯示自己的星等、文字與授權，7 天內有「修改回饋」按鈕並寫「可修改到 12/26（六）」，之後只讀。
- 設計師驗收分頁：在簽名紀錄下方一張卡；沒回饋時寫「業主還沒留回饋」與 LINE 按鈕（沿用 `ClientWaitReminder` 樣式的提醒次數文字）。列表頁上方一行「平均 4.6 星・共 5 則」，每列：案件名、星等、文字、稱呼、兩個授權徽章（同意／未同意）、日期。

## 文件整理
- `docs/architecture.md` 資料表數改為 55，列出 `client_feedback`。

## 假設（重大決策）
- **修改期限：第一次送出後 7 天內可改，之後只讀（409）**。授權紀錄要穩定，7 天足夠業主反悔或補充；之後要撤回授權請業主直接跟設計師說（不在本項）。
- **「完工回饋」待辦只在業主端出現**，不算進設計師的「等業主處理」、案件卡「等業主 N 項」與「該提醒業主」：每個驗收完的案子都會永遠多一項，會淹沒真正卡關的事。沒有期限、不會逾期，排在待辦最後。
- **LINE 請業主留回饋**：驗收後、業主還沒送出前隨時可傳（不等「等太久」門檻），沿用驗收提醒的次數與最後提醒時間（存在 `cases.feedback_reminded_at／feedback_remind_count`）；訊息附進度連結，沒有進度連結時先建立。送出後不再提供按鈕。
- 兩個授權勾選框尺寸一致（方塊 24px、整列高 ≥44px、頂端對齊，方塊不被長文字壓縮；#316）。
- 設計師不能代改業主的回饋文字與授權（那是業主的意思表示）；稱呼可留白，列表顯示「未填稱呼」。
- 封存案件的回饋仍列在「業主回饋」頁；刪案一併刪除。

## 技術設計
- 資料表 `client_feedback (id, case_id UNIQUE, rating 1–5, comment, display_name, consent_photos, consent_quote, submitted_at, updated_at)`；`cases` 加 `feedback_reminded_at`、`feedback_remind_count`。自動納入全部備份，還原工具中文表名「業主回饋」；單案匯出加 `clientFeedback`。
- API（設計師）：`GET /api/cases/{id}/feedback` → `{feedback|null, accepted, progressToken, lastRemindedAt, remindCount}`；`POST /api/cases/{id}/feedback-reminded`（未驗收或已回饋 409）；`GET /api/feedback` → 全部回饋（含 `caseName`、`caseArchived`），新到舊。
- API（進度連結，走 `limitShareWrite`）：`POST /api/share/{token}/feedback`（`ClientFeedbackInput{rating, comment, displayName, consentPhotos, consentQuote}`）→ 更新後的分享畫面；未驗收或過了修改期限 409，星等或字數不對 400。
- 進度連結 `progress.feedback`：未驗收為 `null`；否則 `{submitted, rating, comment, displayName, consentPhotos, consentQuote, submittedAt, editableUntil, editable}`，不含提醒次數。`todos` 新增 `kind: "feedback"`（驗收後未送出才有）。只有已驗收的案件多一次查詢，未驗收案件查詢數不變。

## 驗證方式
- `client_feedback_test.go`：未驗收不能送出與提醒、星等與字數驗證、送出後待辦消失、7 天內修改、過期 409、他案連結看不到、設計師端與列表、提醒次數、刪案連動。
- 洩漏掃描：種子案件驗收後留回饋，回饋文字只出現在進度連結，提醒次數不外流；備份還原測試加一筆業主回饋與回饋提醒。
- 前端：`clientFeedback.test.ts`、`ClientFeedbackCard.test.tsx`、`CaseFeedback.test.tsx`、`FeedbackPage.test.tsx`、`ClientTodos.test.tsx`。

## 風險
- 與平行分支同時改 `schema.sql`、`inputs.ts`、`index.css`，只追加在檔尾。
