# 分享頁「字放大」

狀態：完成（需求 #349）

## 缺口
年長業主與師傅從 LINE 開連結，字級固定，看不清楚也無法自己調整。

## 規則
- 所有分享頁（報價、變更單、請款、進度、驗收、師傅進場、我的行程、師傅對帳單、需求調查等）頁首右上角有「aA」鈕（`LargeTextToggle`），無障礙名稱「字放大」、`aria-pressed`、44×44px，列印時隱藏。
- 開啟後在 `<html>` 加 `share-large`，根字級由 16px 改為 20px（×1.25）。字級以 `rem` 定義，13／14／15／16／18／22／28 因此等比放大，不動字級表；輸入框原本固定 16px，另設 `1.25rem`。分享頁加 `overflow-wrap: anywhere` 避免長字串撐出畫面。
- 記在 `localStorage`（`shareLargeText`，每台裝置），開啟時存、關閉時清除；存取與加／移除 class 在同一個 effect，卸載時移除 class，離開分享頁不影響設計師畫面。
- 不碰後端與資料。

## 驗證
- 元件測試：預設關、開關記憶、卸載移除 class。
- Playwright `e2e/large-text.spec.ts`：進度、報價確認、變更單簽認、師傅連結、我的行程，在 360 與 390 寬開啟後 `scrollWidth ≤ clientWidth`、根字級 20px、按鈕 ≥44px、重新整理後仍開啟。
