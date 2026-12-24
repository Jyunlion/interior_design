# 工班排程與傳給師傅

狀態：完成（自主開發 #7）

## 問題
設計師與每位師傅都是一對一 LINE 私訊，每次都要手打日期、地址、注意事項；同時跑多個案子時也看不到「今天、明天誰在哪裡」。

## 資料
`crew_assignments (case_id, trade, crew_name, crew_phone, starts_on, ends_on, note)`，日期為 YYYY-MM-DD；刪除案件時一併刪除。

## API
| 方法 | 路徑 | 說明 |
|------|------|------|
| GET | `/api/cases/{id}/schedule` | 案件排程，依進場日排序 |
| POST | `/api/cases/{id}/schedule` | 工種、進場日必填；完成日留空 = 當天；完成日不可早於進場日 |
| PUT / DELETE | `/api/schedule/{id}` | 修改／刪除 |
| GET | `/api/schedule?from=&to=` | 跨案件、期間內在場的排程（不含封存案件），期間最多 62 天 |

## 畫面
案件「工地」分頁的「工班排程」；師傅卡、「傳給師傅」與首頁的現況見 [simpler-case-page](2026-12-22-simpler-case-page.md) 與 [home-today-first](2026-12-23-home-today-first.md)。

## 不包含
師傅端帳號、自動提醒。撞期檢查後來加上，規則見 [real-working-days](2026-12-23-real-working-days.md)。
