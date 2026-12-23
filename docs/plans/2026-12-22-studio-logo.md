# 工作室標誌

- 日期：2026-12-22
- 狀態：完成
- 需求：#438
- PR：[#507](https://github.com/Jyunlion/interior_design/pull/507)

## 目標
業主收到的報價看起來像設計師工作室開的，而不是某個 App 產生的。

不做：SVG、多張標誌、師傅與同業連結、「這個連結已停用」頁、設計師自己的月報與年度報表、LINE 預覽圖。

## 規則與決策
- 接受 PNG、JPG、WebP，上傳上限 5 MB。手機先縮到最長邊 512px（PNG、WebP 轉 PNG 保留透明），伺服器再解碼、縮圖、重新編碼一次：確認真的是圖片、去掉拍照位置等中繼資料，WebP 也因此變成 Excel 能放的 PNG。不透明的圖存 PNG 或 JPG 中較小的。
- 選好圖就存，不用按「儲存」；移除要再按一次確認。
- 版本是 32 bytes 隨機 token，每次上傳都換；網址只有版本，看不出案件或工作室。舊版本立刻 404，不快取。
- LINE 預覽維持靜態圖，理由見 [line-link-preview](2026-12-22-line-link-preview.md)。
- 沒有標誌、或圖片載入失敗時，頁首和原本完全一樣。

## 畫面

- 工作室標誌（`ShareTopBar`）：業主分享頁與結案資料頁首，和「字放大」同一列、靠左，最高 2.75rem、最寬 11rem，跟著字放大；列印也出現。師傅與同業連結、沒有標誌或圖片載入失敗時只有「字放大」鈕，版面不變。

## 技術設計
- `studio_logo`（單列）：`version`、`content_type`、`width`、`height`、`content BYTEA`。放資料庫而不是照片儲存空間，完整備份與還原自動包含，分享上傳清理也碰不到。
- API：`GET`／`PUT`（multipart `logo`）／`DELETE /api/studio/logo` 需登入，回 `{"logo": {version, width, height} | null}`；公開的 `GET /api/studio-logo/{version}` 回圖檔，`Cache-Control: public, max-age=31536000, immutable`。
- 分享資料多一個 `logo` 欄位，與 `studio` 分開，所以 `PUT /api/studio` 的欄位不變；`shareKindsWithoutLogo` 列出不顯示的種類。
- 上傳與移除會讓 `dataVersion` 加一，分享頁快取立刻失效。
- 前端在 `StudioLogoField` 與 `ShareTopBar`，都在延後載入的頁面裡；entry JS 只多 API 呼叫。

## 風險
- 白色去背標誌在淺色頁面上看不到；設定頁的預覽是白底，上傳時就看得出來。
- 標誌四周留白太多時會顯得小，不自動裁切。
