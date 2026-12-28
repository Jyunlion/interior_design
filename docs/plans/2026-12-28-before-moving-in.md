# 搬進來之前要辦的事

- 日期：2026-12-28
- 狀態：完成
- 需求：#710；接 [什麼時候可以搬進來](2026-12-26-when-can-i-move-in.md)

## 目標
業主在進度頁看得到搬家前自己要先辦什麼、建議最晚哪天辦，不會搬進去才發現沒瓦斯、沒網路。

不做：替業主申請或預約、通知設計師「業主打勾了」、放進「待您處理」（那裡是設計師在等的事）。

## 規則
從「搬家」那天往前推，寫「建議最晚」，不寫成規定；已經過了就寫「建議現在就辦」。

| 事項 | 搬家前 | 依據 |
|------|--------|------|
| 約搬家公司 | 21 天 | 沿用「哪天可以搬進來」的先約天數 |
| 申請開通瓦斯 | 21 天 | 申請到開通約數個工作天到兩三週 [1] |
| 申請網路和電視 | 14 天 | 排期常要一到兩週 [2]；大樓已有光纖約 7–14 個工作天 [3] |
| 約入住前打掃 | 14 天 | 完工前一至兩週聯絡 [4]；旺季至少提前兩週 [5] |
| 約家電送到家 | 14 天 | 沒找到可引用的一般天數，自訂；部分通路有隔日送裝 [6] |
| 跟管委會登記搬家 | 14 天 | 建議搬家前一到兩週申請 [7]；另一家建議一週前 [8] |
| 跟管委會約檢查、退裝潢保證金 | 7 天 | 會同檢查後才退；申請後約 14 天內 [9]，或作業 7–15 日 [10] |
| 水費、電費改成您的名字 | 7 天 | 可線上或臨櫃辦 [11]；沒讀到官方的處理天數，自訂 |

1. 只有搬家那天給業主看（已開啟、沒有拿掉、推得出日期、還沒驗收）才出現；那天改了，全部跟著改。
2. 「哪天可以搬進來」已寫「先約」的（搬家、網路），取較早的那天，兩張清單寫同一天；業主打勾後那裡就不再催。
3. 業主逐項打勾，存在伺服器，同一個連結的家人都看得到，可以取消。設計師在案件 › 工地 › 工班排程的「業主哪天可以搬進來」看到哪天打勾。
4. 打勾之後搬家日又改，提醒「約好的日子要不要跟著改」，按「已經確認過了」就收起。保證金和水電過戶不提醒。
5. 設計師可以改「搬家前幾天」、按「這案不用辦這件」、加回，自己加最多 10 件（用搬家前幾天算，日期一樣會跟著改）。
6. 已在別處記的不重複：
   - 工班排程有排清潔或家電，預設不列，設計師會安排；「哪天可以搬進來」拿掉的也不列。
   - 案件押金有記錄，保證金由設計師去退，預設不列；設計師端附連結到押金分頁。
   - 業主自備品裡還沒送到的家電，連到「您自備的物品」，在那裡按送到；這裡只勾其他家電。
7. LINE 訊息還有沒辦的事時，多一句說清單也在同一個連結。

## 重大決策（已照建議處理）
- 多列「約搬家公司」：需求沒寫，但原本就請業主先約，不列反而像漏掉。
- 打勾不問是誰：家人共用，問名字會讓人不想按。
- 設計師在排程、押金那邊有記就預設不列；設計師仍可加回，加回後以設計師的選擇為準。

## 設計
- `domain/move_in_arrangement.go` 放事項與天數；`store/move_in_arrangements.go` 存在 `cases.move_in_plan` 的 `arranging`，不改資料表。
- 進度頁沿用 `ClientCover` 同一句 SQL，只多一個「有沒有押金」，不增加查詢。
- API：`POST /api/cases/{id}/move-in/arrangements`、`PUT／DELETE …/arrangements/{key}`；`POST /api/share/{token}/move-in-arrangements` 只收事項、打勾與看到的搬家日，沿用公開寫入次數限制，驗收後不收。進度連結多 `progress.arrangements`，設計師的 `move-in` 多 `arrangements`。
- 前端：`share/MoveInArrangements.tsx`、`case/ArrangementRows.tsx`、`case/ArrangementForm.tsx`、`lib/arrangements.ts`。

## 風險
- 各瓦斯公司、電信公司、管委會規定不同，天數多半來自業者與部落格文章；瓦斯公司、台水、臺北自來水的官方頁面這次讀不到，沒有核對。
- 押金有記錄就當成是管委會的保證金；若記的是別的押金，設計師要按一下加回。

## 來源（2026-12-28 查）
1. [新成屋瓦斯怎麼開通](https://www.openworld.tv/blog/new-home-gas-meter-installation-guide.html)
2. [搬家待辦清單](https://vocus.cc/article/6b288fc2fd897800010de021)
3. [中華電信多久來安裝](https://uptogo.com.tw/%e7%a7%91%e6%8a%80/%e7%b6%b2%e8%b7%af/%e4%b8%ad%e8%8f%af%e9%9b%bb%e4%bf%a1-%e5%a4%9a%e4%b9%85%e4%be%86%e5%ae%89%e8%a3%9d%ef%bc%9f/)
4. [潔管家常見問題](https://www.jiehousekeeper.com/faq/service01/)
5. [台中裝潢細清費用](https://vocus.cc/article/6b18ca43fd8978000153b20a)
6. [momo 大家電隔日送裝](https://money.udn.com/money/story/5612/9739588)（只看到標題）
7. [大樓搬家要申請嗎](https://annangolife.com/blog/condo-moving-rules-guide.html)
8. [社區大樓搬家要注意哪些事](https://www.ifu-move.com/article/pre-moving-work/4-points-to-note-for-community-residents-moving)
9. [昇陽交屋服務手冊](https://www.sunty.com.tw/service/common/page3_3_2.html)
10. [遠雄社區裝潢管理辦法](https://www.farglory-realty.com.tw/wp-content/uploads/2022/05/%E7%A4%BE%E5%8D%80%E8%A3%9D%E6%BD%A2%E7%AE%A1%E7%90%86%E8%BE%A6%E6%B3%95_compressed-1.pdf)
11. [如何申請水電費過戶](https://taishu945.tw/17632/)
