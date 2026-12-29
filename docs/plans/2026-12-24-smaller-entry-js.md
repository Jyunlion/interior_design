# 業主請款分頁延遲載入，入口 JS 變小

- 日期：2026-12-24
- 狀態：完成
- 需求：#525
- 前作：[case-page-lazy-tabs](2026-12-22-case-page-lazy-tabs.md)、[share-page-preload](2026-12-16-share-page-preload.md)

## 目標
入口 JS（gzip）從 248.3 kB 降到 236 kB 以下，首頁與案件頁不變慢、不多閃一次「載入中…」。結果：231.0 kB。現在的大小上限見 `frontend/scripts/check-bundle-size.mjs`。

## 規則
- 「業主請款」和支出、押金一樣延遲載入，眼前畫面到齊後第一個預載。
- 直接開 `/cases/:id?tab=payments` 時，伺服器在 HTML 加上這個分頁程式檔的 `modulepreload`，和入口 JS 一起下載。其他頁面的預載見 [first-load-by-page](2026-12-24-first-load-by-page.md)（#536）。
- manifest 缺少或壞掉時照舊回原本的 `index.html`；舊程式檔不見時照舊自動重新整理一次。

## 重大決策（已照建議處理）
- 拆「業主請款」而不是拆很多小分頁：入口裡除了 React 以外它最大（連同只有它用到的模組共 17.4 kB），一次就夠。
- 只延遲載入不預載會讓直接開請款分頁慢 0.5 秒，而且每次都閃「載入中…」，所以加伺服器預載。

## 技術設計
- `share_preload.go` 的 `caseTabSources` 記分頁參數對應的原始檔；`loadPreloadIndex` 由分享頁與案件分頁共用同一份 manifest 與快取。測試確認原始檔存在。

## 量測
Playwright，模擬 4G（延遲 150 ms、下載 9 Mbps），7 次中位數，直接開網址到內容出現：

| 畫面 | 之前 | 只延遲載入 | 加上預載 |
|---|---|---|---|
| 首頁 | 2464 ms | 2462 ms | 2466 ms |
| 案件頁 | 963 ms | 960 ms | 962 ms |
| 帳務分頁 | 1967 ms | 2464 ms，7 次都閃 | 1977 ms，0 次閃 |

## 風險與取捨
- 慢網路下登入後還沒預載完就點「帳務」，會短暫看到「載入中…」，和其他延遲載入的分頁一樣。
