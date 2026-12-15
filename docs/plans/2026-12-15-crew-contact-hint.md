# 排程師傅持續提示加入通訊錄

- 日期：2026-12-15
- 狀態：完成
- PR：[#272](https://github.com/Jyunlion/interior_design/pull/272)

## 目標
新增排程後的「加入師傅通訊錄」提示只存在畫面上，設計師去傳 LINE 回來（重新整理）就不見了，師傅也沒進通訊錄。

## 範圍
- 包含：案件「工班排程」區塊依排程計算還沒在通訊錄的師傅（名字、別名、電話都對不上），每位一列精簡提示「阿忠 還沒在師傅通訊錄」，按「加入」用排程的名字、工種、電話建立聯絡人；按「不用」記在伺服器，換手機也不再提示。
- 不包含：師傅通訊錄頁（已有「匯入師傅」）、取消「不用」的介面、公司名稱自動判斷。

## 設計方向
沿用 `notice` 淺色底，改為清單、每位一列、按鈕靠右可換行，手機單手可按；取代原本一次性的大提示框。

## 文件整理
README 功能列補一句。

## 假設
- 「不用」以正規化後的名字（去頭尾、合併空白）為準，全工作室共用；之後同名排程也不提示。
- 同一案同名師傅只出一列，工種合併（最多 5 個）、電話取第一個有填的。

## 技術設計
- `crew_name_dismissals (name PK, dismissed_at)`，自動納入備份。
- `GET /api/crew-name-dismissals` 回名字陣列；`POST /api/crew-name-dismissals {name}` 回 204，重複不報錯，200 字上限。
- 前端 `unlistedCrews()` 用既有 `missingFromDirectory()` 比對，扣掉已略過的名字。

## 步驟
1. [x] schema、store、handler、錯誤訊息、契約與還原測試 seed
2. [x] 前端 API、`unlistedCrews`、`ScheduleTab` 提示清單與樣式
3. [x] 測試

## 驗證方式
- `crew_name_dismissals_test.go`、`crews.test.ts`、`ScheduleTab.test.tsx`；wf-verify 全套

## 風險
- 按錯「不用」目前只能直接到通訊錄新增該師傅（新增後提示本來就不會出現）。
