# 驗收缺失清單與業主簽認驗收

狀態：完成（自主開發 #3）

## 問題
點交時的缺失（裂縫、門關不緊）目前靠口頭或 LINE 照片，改好沒有、業主是否同意點交都沒有紀錄；驗收是收尾款與保固起算的關鍵。

## 資料
- `punch_items (case_id, location, description, trade, status open|fixed, created_at, fixed_at)`
- `photos.punch_item_id`：缺失照片
- `cases.accepted_at / accepted_by / accepted_ip / accepted_user_agent`：業主簽認驗收紀錄（與報價、變更單簽認相同的存證欄位）
- 分享連結新種類 `acceptance`（target = 案件）

## API
| 方法 | 路徑 | 說明 |
|------|------|------|
| GET | `/api/cases/{id}/punch-items` | 列表，待改善在前 |
| POST | `/api/cases/{id}/punch-items` | `{location, description, trade, photoIds}`，說明必填 |
| PUT | `/api/punch-items/{id}` | 同上；照片以傳入清單為準 |
| POST | `/api/punch-items/{id}/fixed`、`/reopen` | 標記改善／重新列為待改善 |
| DELETE | `/api/punch-items/{id}` | 刪除（照片保留在案件中） |
| POST | `/api/cases/{id}/acceptance-link` | 產生驗收連結 |
| GET/POST | `/api/share/{token}`、`/confirm` | 業主看清單；全部改善後輸入姓名簽認驗收 |

## 規則
- 還有待改善項目時，業主不能簽認（409）；簽認只能一次，之後不能撤銷。
- 簽認後仍可新增缺失（保固期間的維修追蹤）。
- 簽認計入「已簽認文件」數，永久刪除案件時會提醒。
- 案件摘要新增 `openPunchItems`；案件列表顯示「驗收缺失 N 項」，案件頁「驗收」分頁亮點。

## 畫面
- 案件頁第 5 個分頁「驗收」：清單、走一圈與複驗見 [punch-walk](2026-12-24-punch-walk.md)；「新增缺失」的表單有位置、工種、說明、照片。
- 業主連結：清單與改善狀態；全部改好後顯示「我確認驗收完成」。
