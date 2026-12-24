# LINE 連結預覽

- 日期：2026-12-22
- 狀態：完成
- 需求：#435
- PR：[#501](https://github.com/Jyunlion/interior_design/pull/501)

## 目標
貼到 LINE 的分享連結，預覽直接寫出文件種類與工作室名稱（「報價單｜某某設計」），業主才敢點。

不做：LINE 官方帳號、設計師頁面的預覽。

## 規則與決策
- 只加 `og:title`、`og:description`、`og:image`：[LINE 只讀這三個](https://developers.line.biz/en/faq/tags/line-app/)，沒有才退回 `<title>`、`description`。
- 預覽會[留在使用者裝置](https://linecorp.com/en/security/article/436)，也會被 LINE 快取，所以不放個資，也不寫會變的狀態（已簽名、已付款）。
- 預覽圖 `frontend/public/share-preview.png` 是 1200×630 靜態圖，無文字、主體置中，裁成正方形也看得懂。有設定[主色](2026-12-24-studio-look.md)時業主連結換成同圖不同底色。
- 標題是「種類｜工作室名稱」；沒填工作室名稱就只有種類。說明是固定的一句話。不放案名、業主、地址、金額、師傅名字。
- 請款連結付款後會變成收據，標題固定用「請款與收據」，避免收據連結顯示成「請款通知」。
- `/s/<token>/closing` 顯示「結案資料」，只限進度連結。
- 停用、不存在、格式不對的 token，以及查詢失敗，HTML 與 ETag 完全相同：「室內設計文件」，不帶工作室名稱。
- 有工作室標誌（[studio-logo](2026-12-22-studio-logo.md)）時預覽圖仍一律用靜態圖：標誌比例不定、最長邊只有 512px，又常是去背圖，會被裁掉、補黑底或太小。
- 抓 HTML 只做讀取，不記為業主已讀；也不佔用分享頁的寫入次數限制（目前 GET 沒有限制）。

## 技術設計
- `store.SharePreview`：一句 SQL 查 `share_links`、`crew_contacts`、`client_intakes` 的有效 token 並帶出工作室名稱；token 不是 32 bytes base64url 就不查資料庫。
- `httpapi/share_meta.go`：`shareMetaByKind` 列出每種連結的文字；所有動態值經 `html.EscapeString`。查詢逾時 2 秒，失敗就用通用預覽，頁面照常打開。
- `share_preload.go`：含預載標籤的 `index.html` 仍依檔案時間與大小快取，每次請求再插入預覽標籤。`Cache-Control: no-cache` 不變；`/s/` 改用內容 ETag 取代 `Last-Modified`，否則停用連結或改工作室名稱後，瀏覽器會拿到 304 而留著舊標題。
- noindex 同時放在 `X-Robots-Tag` 與 meta。

## 風險
- 每次開分享頁的 HTML 多一次資料庫查詢（主鍵與唯一索引）；資料庫剛喚醒時 HTML 最多多等 2 秒。
- 沒有在真的 LINE 上試貼；上測試站後可貼一個連結確認。
