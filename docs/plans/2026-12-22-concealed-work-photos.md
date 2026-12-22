# 隱蔽工程封起來前的照片清單

- 日期：2026-12-22
- 狀態：完成
- 需求：#447；接 #430 [crew-entry-readiness](2026-12-22-crew-entry-readiness.md)、#380 [crew-done-confirmation](2026-12-19-crew-done-confirmation.md)
- PR：[#516](https://github.com/Jyunlion/interior_design/pull/516)

## 目標
管線、電線與防水貼磚封板後就看不到，沒拍照的話，日後維修與爭議都沒有依據。排工班時就講好要拍哪幾項，師傅在完工前逐項拍，下一個工種蓋上去之前還缺的會提醒設計師。

不做：新的連結種類、AI 判讀照片、讓業主直接看師傅照片。

## 規則
**清單**
- 內建預設：水電、弱電、防水／泥作、空調／冷氣、輕隔間、木作；設定頁「封起來前要拍的照片」可改、可恢復預設。不在清單的工種不會出現任何拍照畫面。最多 20 個工種，每個 12 項、每項 30 字。
- 新排程依工種帶入（`SameTrade`，「水電、防水」這種合併寫法兩份都帶），設計師在表單按 chip 取消或加一項。同案其他排程已經列過的項目不再重複帶入（例如水電第二次進場）。
- 既有排程不會自動長出清單，編輯時可以自己選。改工作室預設不影響已排好的工班。
- 已有照片的項目不能從清單拿掉。改工種且還沒有照片時，換成新工種的項目。

**師傅**
- 每項最多 10 張。剛拍的可以移除，回報完工後只能再加、不能移除。
- 還有項目沒拍就送出完工回報，會問一次，選或寫一個原因（100 字內）後照常送出；伺服器也會檢查。補齊或標成不用拍後就不算缺。
- 設計師標成「不用拍」的項目，師傅看不到。

**進場前檢查**
- 後一組「會蓋住」前一組時才提醒：水管、電線、冷媒管會被泥作、磁磚、木作、隔間、系統櫃、油漆等蓋住；防水與泥作只被泥作、磁磚、石材、地板蓋住；隔間與木作被面材蓋住。對照表在 `domain/concealed.go`。
- 前一組已回報完工、已到預定完成日，或後一組明天（含）前進場，才列「前面的防水還有 2 項沒拍」。還在施工、時間還夠的不催。
- 設計師補照片或標「不用拍」就消失。

**之後找得到**
- 施工日誌分頁與「業主報修」區都有「隱蔽工程照片」，依工種與項目分組；勾了「隱蔽工程」的日誌照片也列在後面。
- 下載全部照片時放在 `隱蔽工程/<工種>_<項目>_NN.jpg`。
- 刪除排程時，沒照片的項目一起刪，有照片的留在案件裡，保留工種與師傅名字。

**誰看得到**
- 師傅只看得到自己這筆排程的照片。
- 業主看不到，和現有的師傅照片規則相同：設計師寫日誌時按「＋ 水電（阿明）隱蔽工程・N 張照片」帶入，那篇日誌出現在進度連結才看得到。
- 同業交接連結看的是整案資料，匯出內容含拍照項目。

## 畫面

- 封起來前要拍的照片：排程表單用 chip 依工種帶入（`PhotoListField`，按一下取消，已有照片的不能取消），沒有清單的工種不出現；排程列用一行 `<details>`「封起來前要拍 3/5・還缺…」（`CrewPhotoChecklist`），展開後每項右側是「不用拍」「加照片」。施工日誌與業主報修區用同一個依項目分組的收合區（`ConcealedPhotos`）。
- 「封起來前要拍」（`CrewPhotoList`）：施工中放在「做完了，回報完工」正上方並展開，進場前放在灰字完工回報上方並收合；一項一列，左邊項目與「還沒拍／✓ 已拍 N 張」，右邊一顆「拍照」。少拍時送出完工回報會問一次（同一個黃底確認框），點一個原因就能送出，「先去拍」會捲回清單。

## 重大決策（已照建議處理）
- 完工回報缺照片時必須有原因，而不是只提醒：日後爭議要知道為什麼沒有照片。點一個 chip 就好。
- 清單由表單帶入、API 不自動加：設計師存檔前看得到，也不會讓既有案件突然多出要求。
- 刪除排程保留照片：這些照片是證據，不跟著排程消失。

## 技術設計
- 資料表：`crew_photo_items`、`studio_photo_lists`；欄位 `photos.crew_photo_item_id`、`crew_assignments.photo_missing_reason`。
- API（設計師）：`GET/PUT/DELETE /api/photo-lists`、`GET /api/cases/{id}/concealed-photos`、`POST /api/photo-items/{id}/photos`、`DELETE /api/photo-items/{id}/photos/{photoId}`、`PUT /api/photo-items/{id}/waived`；排程新增與更新多 `photoList`（省略代表不變，`[]` 代表清空）。
- API（師傅連結）：`POST /api/share/{token}/photo-items/{id}/photos`、`POST …/photos/{photoId}/remove`；`/done` 多 `photosMissingReason`。
- 前端：`lib/photoLists.ts`、`components/case/{PhotoListField,CrewPhotoChecklist,ConcealedPhotos}.tsx`、`components/share/{CrewPhotoList,CrewMissingPhotos}.tsx`、`pages/PhotoListsPage.tsx`。

## 風險
- 工種名稱自由填寫，寫成清單沒有的名字（例如「鑽孔」）不會帶入，也不會提醒。
