# 設計師日常小修：牆面坪數、空白項自動消失、逾期直達帳務、明天業主可撥打

- 日期：2026-12-13
- 狀態：完成
- PR：自主開發 #210（第 6 輪使用者測試 #3、#4、#5、#7）

## 目標
現場操作少一步：壁磚、防水以坪計價時能直接帶入牆面坪數；從項目庫加入時不留「未命名 0 元」；首頁點「請款逾期」的案件直接到帳務；明天業主到場列可以直接撥電話。

## 設計
- 帶入丈量（報價、變更單共用 `MeasurementPicker`）：單位「坪」且空間有天花高時，選項為「地坪 X 坪」與「牆面 Y 坪」；牆面坪 = 牆面 cm² ÷ 33058，四捨五入到一位小數（`measurementMetrics.wallPingTenths`）。地坪排第一個；原本的「坪數」標籤改為「地坪」。
- 空白項：`appendReplacingBlanks`（`lib/items.ts`）由「加入套組」與「從項目庫加入」共用，沿用 `isUntouchedBlank` 判斷。送出驗證只列真正缺的欄位：「第 N 項缺名稱」「第 N 項缺單位」「第 N 項缺名稱與單位」。
- 首頁案件卡：`caseCardPath` — 有請款逾期就開 `?tab=payments`，其餘維持開案件預設分頁。
- 明天業主到場列：`/api/day-reminders` 的 `appointments` 多帶 `clientPhone`（設計師專用端點），列上顯示「撥打」`tel:` 連結，跟師傅列一樣。

## 決策
- 優先順序：卡片上只有「請款逾期」對應單一分頁且排在其他紅色旗標（變更單超過回覆期限）前面；「等業主 N 項逾期」顯示在案件頁分頁上方的待辦區，哪個分頁都看得到，所以有請款逾期就一律開帳務。業主已回報匯款而不算逾期時維持原行為。

## 驗證方式
- `measurements.test.ts`、`items.test.ts`、`attention.test.ts`、`LineItemsEditor.test.tsx`、`ChangeOrderPage.test.tsx`、`TomorrowReminders.test.tsx`、`day_reminders_test.go`；wf-verify 全套。
