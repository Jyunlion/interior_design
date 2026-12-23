# 前端單元測試偶發失敗（自主開發 #269）

- 狀態：完成

## 問題

機器負載高時，約 950 個 vitest 測試偶爾有 1 個失敗、重跑就過。

## 重現方式

- 全套：`taskset -c 0 npx vitest run --sequence.shuffle`、`taskset -c 0,1 ... --pool=threads`、`--maxWorkers=8`，三種同時跑，JSON reporter 每次輸出一個檔。
- 單檔：`taskset -c 3 npx vitest run src/components/case/WaitingOnClient.test.tsx` 連跑 15 次失敗 1 次。

## 原因

`WaitingOnClient` 與 `ReceivablesPage` 在資料載入後由 `useEffect` 捲到網址 hash 指定的區塊。資料是 fetch 回來後才 render，不在 `act` 內，React 把 passive effect 排到之後的 scheduler task；`findByRole` 一看到 DOM 出現就繼續，負載高時 effect 還沒跑，`expect(scrolled).toHaveBeenCalled…` 就失敗。程式本身沒有競態，effect 一定會執行。

## 修正

這兩個斷言改用 `waitFor` 等 effect 跑完，斷言內容不變。其餘 focus／scroll 斷言都在 `fireEvent` 觸發的同步流程（`act` 內 effect 會同步 flush），不受影響。
