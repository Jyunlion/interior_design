# 從過去案件複製報價

狀態：完成（自主開發 #6；#154 加上「含已同意變更單的最終項目」）

## 問題
AGENTS.md 要求報價輸入要快（項目庫、從過去案件複製），但目前只有項目庫；新案件的第一版報價只能一項一項加。同類型案件（例如 30 坪老屋翻修）的工項幾乎一樣，複製舊案再改數量最快。

## API
| 方法 | 路徑 | 說明 |
|------|------|------|
| GET | `/api/cases/{id}/quote-sources` | 其他案件（含封存）各自最新一版、至少 1 個項目的報價，新到舊最多 30 筆：`{quoteId, caseId, caseName, areaPing, version, status, total, itemCount, createdAt, approvedChangeOrders, finalTotal, finalItemCount}`（後三個只在有已同意變更單時有值） |
| POST | `/api/cases/{id}/quotes` | body 可選 `{copyFromQuoteId, includeApprovedChanges}`；不帶 body 時行為不變（複製本案最新版） |

## 規則
- 只有案件還沒有任何報價時才能從其他案件複製（否則 409，請從既有報價建立新版本），避免版本來源混亂。
- 複製的是項目（工種、名稱、單位、數量、單價、規格、備註），新報價是草稿，第 1 版。
- 來源報價不存在 → 400；`includeApprovedChanges` 沒有 `copyFromQuoteId` → 400。
- 條款跟著來源報價；折讓不複製（新報價折讓 0）。
- 最終項目（#154）：以來源案件最新一版**已確認**報價為底（沒有已確認版就用所選報價），依變更單編號順序套用已同意的變更單：正數量項目加在最後；負數量（減項）扣掉第一個工種＋名稱＋單位＋規格都相同的項目，扣到 ≤ 0 就整項拿掉；找不到對應項目的減項直接略過。後面的變更單也能扣掉前面變更單追加的項目。條款取自作為底的已確認版。

## 畫面
已由 [first-quote-faster](2026-12-26-first-quote-faster.md) 取代：在報價頁的起點畫面選舊案，數量會換算，條款用新案的預設。`copyFromQuoteId` 只留給還開著舊畫面的裝置。
