# 修正端對端測試偶發失敗（自主開發 #203）

## 現象
- PR 233、235 的 CI `e2e` 第一次跑失敗、重跑才綠：`core-journey` 編輯案件後看不到新地址。
- 本機曾在登入後 `seedConfirmedQuote` 的 `POST /api/cases` 拿到 401。
- 加壓（`--repeat-each 20 --workers 4`）時另外抓到：新變更單按「送給業主簽認」後，畫面偶爾跳回可編輯的草稿、沒有業主連結。

## 根因
1. **產品：編輯案件表單在資料載入前就能輸入。** `CaseFormPage` 一進頁就顯示空表單，`getCase` 回來後 `setForm` 整份覆蓋，先打的地址被蓋掉；若在保固項目載入前按儲存，還會送出空的保固清單把原本的保固項目清掉。手機網路慢時設計師一樣會遇到。
2. **產品：新變更單建立後重新讀取的回應晚到。** `save()` 建立後設定 `orderId`，觸發載入 effect 去 `GET /change-orders/:id`，同時 `send()` 已送出；若 GET（草稿）比送出晚回來，就把已送出的狀態蓋回草稿。
3. **測試：登入等待條件會提早通過。** `logIn` 等 `heading { name: '案件', level: 1 }`，Playwright 名稱預設是子字串比對，登入頁自己的標題「室內設計案件管理」就符合，所以登入 API 還沒回來（cookie 還沒設）測試就往下打 API。
4. **加壓專屬：業主連結寫入的每 IP 限流。** 所有測試都從 127.0.0.1 來，連跑幾十輪會超過每 IP 60 次額度回 429；CI 一次只有 3 支測試不會碰到，但會讓加壓驗證失真。

## 做法
- `CaseFormPage`：編輯模式用 `Promise.all` 一起等案件與保固項目，載入完成前只顯示「載入中…」（失敗顯示錯誤），不渲染表單。
- `ChangeOrderPage`：記住本頁剛建立的變更單 id，`orderId` 變成它時不再重新讀取。
- `e2e/designer.ts`：等 `POST /api/auth/login` 回應並斷言 200，標題改 `exact: true`。
- `core-journey` 編輯步驟：等 `PUT /api/cases/:id` 回應並斷言 200 再檢查畫面。
- 新增 `e2e/fixtures.ts`：每支測試帶一個隨機 `X-Forwarded-For`，模擬不同手機，避免加壓時共用同一個限流額度；限流本身不改。
- 不加固定等待、不開 retries。

## 驗證
- 單元測試：兩個競態各一個先失敗後通過的測試。
- 以 route 延遲 `GET /api/cases/:id` 800ms、`POST /api/auth/login` 1.5s 可穩定重現 CI 與本機的錯誤；修正後通過。
- 全套 `--repeat-each 20 --workers 4`（60 次）全過；兩套同時跑在不同資料庫（各 60 次、8 個 worker 搶 4 核）全過。
