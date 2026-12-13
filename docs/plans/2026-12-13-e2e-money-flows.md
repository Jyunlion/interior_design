# 端對端測試涵蓋變更單簽認與匯款回報（自主開發 #198）

## 目標

在 #193 的核心流程之外，讓 Playwright 也守住兩條金流關鍵流程，並讓 CI 失敗時能下載紀錄、瀏覽器不用每次重新下載。

## 做法

- `frontend/e2e/journey.ts`：從 `core-journey.spec.ts` 抽出 `failedApiCalls`、`signOnPad`，加上 `openClient`（另開未登入的手機 context）、`uniqueSuffix`（每支測試自己的案件名稱）與 `seedConfirmedQuote`（用設計師登入後的 `page.request` 呼叫 API 建案、存報價、送出、業主確認，省下重複的畫面操作；報價畫面已由核心流程涵蓋）。
- `change-order.spec.ts`：報價 NT$ 80,000 → 開變更單（追加「更換老舊給水管」12,000、減項「取消主臥線板」3,000，淨額 9,000）→ 送出 → 業主連結看到「同意後合約金額 NT$ 89,000」、簽名同意 → 設計師看到同意與簽名、案件頁合約變成 NT$ 89,000、追加減 NT$ 9,000。
- `payment-report.spec.ts`：套用 3 期分期並請第一期 24,000 → 業主連結按「我已匯款」填末五碼 → 設計師看到匯款回報、按「確認收款」帶入金額並記錄 → 帳務顯示已收款與收款紀錄 → 業主連結顯示已收款、不再有「我已匯款」。
- 每支測試自己建案，`playwright.config.ts` 改 `fullyParallel: true`，CI 用 2 個 worker（本機預設）；CI 加 HTML reporter。
- `ci.yml` `e2e` job：以 `package-lock.json` 的 `@playwright/test` 版本為 key 用 `actions/cache@v6` 快取 `~/.cache/ms-playwright`（命中時只裝系統套件 `install-deps`）；失敗時用 `actions/upload-artifact@v7` 上傳 `playwright-report` 與 `test-results`（保留 7 天）。

## 驗證

- 本機 3 支測試約 15–25 秒；`--repeat-each 6 --workers 6` 連跑多輪沒有互相干擾。
- actionlint 1.7.12、zizmor 1.33.1 本機通過。
