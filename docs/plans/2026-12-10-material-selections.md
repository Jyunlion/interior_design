# 選材確認

狀態：完成（自主開發 #43 設計師端、#44 業主確認）

## 問題
磁磚花色、油漆色號、木皮、五金型號常在 LINE 裡口頭決定，施工後業主說「不是這個顏色」就變成糾紛、重做的錢誰出也說不清。需要一份業主看得到、親自確認過的選材紀錄。

## 資料
- `material_selections (case_id, location, item, spec, note, status draft|confirmed, confirmed_at, confirmed_by, confirmed_ip, confirmed_user_agent, created_at)`
  - `location` 位置（主臥、客浴），`item` 項目（地磚、牆面漆），`spec` 品牌／型號／色號，`note` 備註
- `photos.selection_id`：樣品、色卡、型錄照片
- 分享連結新種類 `selections`（target = 案件）（#44）

## API
| 方法 | 路徑 | 說明 |
|------|------|------|
| GET | `/api/cases/{id}/selections` | 列表，待確認在前，其次依建立順序 |
| POST | `/api/cases/{id}/selections` | `{location, item, spec, note, photoIds}`，項目與規格必填 |
| PUT | `/api/selections/{id}` | 只有待確認可改；照片以傳入清單為準 |
| DELETE | `/api/selections/{id}` | 只有待確認可刪 |
| POST | `/api/cases/{id}/selections-link` | 產生選材確認連結（#44） |
| GET/POST | `/api/share/{token}`、`/confirm` | 業主看全部選材，輸入姓名一次確認所有待確認項目（#44） |

## 規則
- 價差、都不喜歡與留言見 `2026-12-22-selection-price-difference.md`。
- 已確認的選材不能修改或刪除（409），只有給師傅看的工種可以改（`2026-12-22-crew-confirmed-selections.md`）；要換就新增一筆；與報價、變更單「確認後不可改」一致。
- 業主確認時記錄姓名、時間、IP、User-Agent（與其他簽認相同的存證欄位）；確認後計入「已簽認文件」數。
- 介面放在「工地」分頁，與施工日誌、工班排程並列為「選材」。
- 案件刪除、整案匯出要包含選材。

## 追加：讓業主從選項中挑一個（#64）
- 同一案件中，「位置＋項目」相同的待確認選材視為同一項的多個選項（不另加欄位）。
- 業主確認時，`POST /api/share/{token}/confirm` 帶 `choices`（每組多選項各選一個的選材 id）；被選的變成已確認，同組其他變成 `declined`（業主沒選，鎖定不可改）。只有單一選項的項目照舊直接確認。少選、一組選兩個、或帶了不在待確認名單的 id 都回 400。
- 待確認數（首頁提醒、分頁紅點）以「項目」計，不以選項數計。
- 設計師端在待確認選材上按「＋ 加一個選項」，會帶入同樣的位置與項目。
