# 高畫素照片依像素縮小（自主開發 #242）

## 問題

上傳前縮小（`frontend/src/lib/photoResize.ts`）原本只看檔案大小（超過 1.5 MB）。手機 48–50MP 照片用 HEIC/JPEG 壓縮後可能不到 1.5 MB，但像素很大：原圖直接上傳，後端估算解碼超過 96 MB 就不產生縮圖（#239），清單只能載原圖，很慢。

## 做法

- 所有照片上傳（設計師、業主、師傅、需求調查）都走 `PhotoUploader` → `shrinkPhoto`。
- JPEG/PNG/WebP/HEIC/HEIF 一律先用 `createImageBitmap(..., { imageOrientation: 'from-image' })` 解碼，照 EXIF 方向轉正後判斷：
  - 長邊超過 2400 px：縮到長邊 2400 px 的 JPEG，即使位元組沒有變小也用縮小後的檔（像素才是縮圖失敗的原因）。
  - 長邊不超過 2400 px 但檔案超過 1.5 MB：照舊重新壓成 JPEG，變小才用。
  - 其他：原檔不動，不放大。
- 瀏覽器無法解碼（例如部分瀏覽器的 HEIC）或沒有 canvas：維持原檔上傳。
- 解碼後一律 `close()` 釋放記憶體。

## 測試

`photoResize.test.ts` 用假的 `createImageBitmap` 與 canvas：50MP 小檔會縮到 2400×1800、縮小後較大仍採用、小圖不動、大檔不放大、壓縮沒變小保留原檔、解碼失敗保留原檔。
