# 首頁案件卡「該提醒業主」

- 日期：2026-12-15
- 狀態：完成
- PR：[#297](https://github.com/Jyunlion/interior_design/pull/297)

## 目標
#236／#240／#247／#252 讓等太久的文件可以「LINE 提醒業主」，但設計師要點進每個案件才看得到。首頁案件卡直接標出「該提醒業主（N 份）」，點了就到「等業主處理」清單。

## 範圍
- 包含：案件摘要新增 `clientRemindsDue`、首頁案件卡標示與直達、`等業主處理` 區塊捲動定位。
- 不包含：自動排程提醒、在首頁直接開 LINE。

## 設計方向
沿用案件卡既有 `attention` 標示（黃色），不新增元件；直達用 `#waiting-client` 錨點，`scroll-margin-top` 避開固定頁首。

## 文件整理
無

## 假設
- 「可以提醒」與「等業主處理」顯示「LINE 提醒業主」按鈕完全一致：報價快到期（0–3 天）或已過期、變更單超過回覆期限、會議紀錄／選材／驗收／結算單等滿 3 個台北日；請款不算（請款逾期已有紅色標示與自己的提醒）。
- 「最近提醒過」＝上次提醒距今未滿 3 個台北日（當天、隔天、第二天不算，第三天起再算）。
- 排序：紅色（請款逾期、變更單超過回覆期限）→「報價快到期」→「該提醒業主」→ 有人在等設計師回 → 其他。案件卡直達同順序；只有提醒時開案件並捲到「等業主處理」（區塊在分頁上方，不切分頁）。
- 只給設計師：進度連結的摘要清成 0。

## 技術設計
- `httpapi/client_reminds_due.go`：`countRemindsDue` 用既有 `buildClientTodos` 結果計算，`countClientTodos`（案件列表與單一案件）一起填入，不多查詢。
- `store.batchCaseShareTokens` 改為一次讀出選材／驗收連結的建立時間與提醒紀錄（原本只讀 token），讓列表與單一案件頁的待辦一致。
- 前端：`caseFlags` 加標示、`caseCardPath` 回傳 `/cases/{id}#waiting-client`、`WaitingOnClient` 有錨點時載入後 `scrollIntoView`。

## 步驟
1. [x] 後端計算與批次讀取提醒紀錄
2. [x] 前端標示、直達與捲動
3. [x] 測試、README

## 驗證方式
- 測試：`client_reminds_due_test.go`（第 0／2／3／5／6／27 天、提醒後 3 天內不算、列表與單一案件一致）、`TestCaseListQueryCountDoesNotGrowWithCases` 加入已提醒資料、進度連結不外流、`attention.test.ts`、`WaitingOnClient.test.tsx`
- 指令：wf-verify 全套

## 風險
- 提醒紀錄是「按了按鈕」不是「真的傳出」，與其他提醒相同。
