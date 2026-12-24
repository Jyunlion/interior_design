# 關鍵連結流程用 WebKit（iPhone）測試

- 日期：2026-12-23
- 狀態：完成
- 需求：#492

## 目標
業主和師傅多半在 iPhone 的 LINE 裡打開連結，瀏覽器核心是 WebKit，但端對端測試只跑 Chromium。關鍵流程在 WebKit 上壞掉時，PR 要變紅。

不做：整套測試都跑 WebKit；實機測試。

## 做法
- 沿用原本的測試，加上 `@iphone` 標記，不複製。`E2E_BROWSER=webkit` 時只跑有標記的測試，套用 iPhone 15 的裝置設定，畫面維持 390×844。
- CI 用 matrix 平行跑 Chromium 與 WebKit，各自有資料庫（後來再分份，見 [PR 檢查加速](2026-12-23-faster-pr-checks.md)）。`e2e` 改成彙總，全部都過才算過，所以合併規則和 Dependabot 自動合併都不用改名稱。`repocheck` 會檢查 `e2e-*` 有沒有漏接。

| 流程 | 測試 |
|------|------|
| 設計師建報價、填金額；業主手寫簽名確認；看請款通知 | `core-journey` |
| 業主分次確認選材 | `selection-partial-reply` |
| 業主進度頁 | `client-progress-order`（第一支） |
| 師傅確認進場、回報完工與叫料 | `crew-link`（第一支） |
| 師傅拍照後回報完工 | `concealed-photos` |
| 師傅附單據請款 | `crew-claim` |
| 設計師換列、換分頁、按上一頁不掉字（#516 加） | `keep-typing` |

## iPhone 檢查結果
| 項目 | 結果 |
|------|------|
| 數字鍵盤 | **有問題，已修**：批次調價要打「-10」，iPhone 數字鍵盤沒有負號，改成「調高／調低」按鈕。坪數、數量、比例已是 `decimal` |
| 輸入時畫面放大 | 沒問題：`.input` 固定 16px |
| `100vh` | 沒問題：整頁高度用 `dvh` |
| 複製、開 LINE | 沒問題：在點擊當下直接複製，失敗會說明；LINE 是一般連結 |
| 列印 | **有問題，已修**：LINE 內建瀏覽器按「列印／存成 PDF」沒有反應，改成提示用預設瀏覽器開啟（`PrintButton`） |
| 下載 | 沒問題：都是伺服器網址，不用 Blob |
| sticky、捲動、正規表示式、日期解析 | 沒問題：沒有 lookbehind，日期不用 Safari 不認得的格式 |

## 限制
Playwright 的 WebKit 跑在 Linux，不含 iOS 的鍵盤、日期選擇器與 LINE 內建瀏覽器，這些仍要用實機看。
