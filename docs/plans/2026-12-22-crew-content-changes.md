# 改了施工要求、交代或開關插座：告訴師傅，師傅看得到改了哪裡

- 日期：2026-12-22
- 狀態：完成
- 需求：#474；接 [trade-work-standards](2026-12-22-trade-work-standards.md)、[switch-outlet-list](2026-12-22-switch-outlet-list.md)、[crew-date-change](2026-12-22-crew-date-change.md)、[drawing-revision-notes](2026-12-22-drawing-revision-notes.md)
- PR：[#545](https://github.com/Jyunlion/interior_design/pull/545)

## 目標
師傅看過或確認過連結後，設計師改施工要求、設計師交代或開關插座，兩邊都不會知道：設計師沒有被提醒要通知，也看不到師傅看過了沒；拿掉的條目沒人說；師傅在「我的行程」按確認，「新」標示就消失，其實沒看過內容。

## 規則
1. 施工要求、設計師交代、開關插座、櫃體與圖釘用同一套紀錄（圖釘的規則見 [pin-changes-tell-crew](2026-12-24-pin-changes-tell-crew.md)，#550）。師傅第一次打開進場連結時記下當時的內容；在那之前怎麼改都不提醒。
2. **設計師看到的**：和師傅連結上次顯示的內容比對，不同就在排程列寫「改了施工要求、開關插座，師傅還沒看過」，直到師傅打開進場連結；之後寫「師傅 12/10 14:05 看過修改的內容」。設計師自己預覽不算。
3. **師傅看到的**：和他上次按「知道改了哪裡」時的內容比對，在主要按鈕下面列出新增、改成、拿掉哪些。按「知道改了哪裡」，或回報完工、補做完成後消失；確認進場、在「我的行程」確認、回報出工都不算。按的時候內容又變了回 409，換成最新的再看一次。
4. 日期或圖面也還沒看過時，合併成一行：「日期改成 12/22，也改了施工要求、圖面，師傅還沒看過」；同一張圖不再列在「進場前還缺」。只有日期或只有圖面時，畫面維持原本的樣子。
5. LINE 文字一份；日期也改了就只寫新舊日期與一行最要緊的事（[schedule-after-signing](2026-12-24-schedule-after-signing.md)），日期沒改才列出圖面、施工要求、交代、開關插座各改了什麼，最多 8 行，其餘寫「還有 N 項」。編輯排程儲存後直接出現；開關插座表頁上方寫哪位水電還沒看過，下方固定列有「告訴水電改了」。
6. 施工要求只換順序不算改；改回師傅看過的樣子就不再提醒。改過的條目以文字相近程度配對成「A 改成 B」，配不起來的寫成新增與拿掉。整份新增或整份拿掉超過 3 條時只寫條數。
7. 開關插座只看工種和「水電」相同的排程（`domain.SameTrade`）。
8. 案件已驗收或封存的不提醒。師傅回報完工後又改的，改用「補做」提醒，見 [unsent-list-edits](2026-12-22-unsent-list-edits.md)（#479）；開關插座只比對傳給業主的內容。
   補做期間，改了哪裡併進「設計師請您補做」同一框，補做說明已寫到的不重複，也不用再按「知道改了哪裡」（#485）。
9. 首頁不加新種類，沿用「圖面更新，師傅還沒看過」那一列：只有施工內容時寫「施工內容改了，師傅還沒看過」，兩種都有時寫「圖面或施工內容改了，師傅還沒看過」，同一位師傅只算一次。範圍和圖面相同：7 天內進場或施工中，預定完工超過 14 天的不算。
10. 換師傅時當成新的師傅，重新從第一次打開算起（規則見 [crew-date-change](2026-12-22-crew-date-change.md)）。

## 重大決策（已照建議處理）
- **打開進場連結就算設計師那邊「看過」，師傅那邊要按按鈕才清掉。** 設計師要知道訊息有沒有傳到；師傅可能只是滑過，標示留著比較安全。
- **一張表取代原本的 `crew_outlet_views` 與 `confirmed_standards`**，不留兩套；兩者沒上過正式站，`schema.sql` 啟動時直接移除。`crew_outlet_views` 這個名稱後來用來放結構版本的記號（[schema-start-locks](2026-12-24-schema-start-locks.md)）。
- **升級前已開過連結的師傅，當成看過現在的內容**，避免一更新就跳出一堆提醒。
- 師傅打開連結之後才建立的開關插座表也算修改，會提醒。

## 技術設計
- 新表 `crew_content_views`（每個排程一列，欄位用途見 [architecture.md](../architecture.md)「資料模型」），納入刪案、單案匯出與還原。`store/crew_content.go` 用一段 SQL 組出目前內容，寫入和連結開啟紀錄同一句，不多來回；內容改過時，10 分鐘內重開也算一次。
- API：排程多 `contentChange`、`contentSeenAt`、`drawingUpdates`；案件摘要多 `unseenCrewChanges`；師傅連結多 `contentUpdate`；`POST /api/share/{token}/changes-seen`（`{seen}`）。
- 前端：`lib/{crewChanges,crewSections}.ts`、`components/{CrewNewsNotice,ListCrewNews}.tsx`、`components/share/CrewContentUpdate.tsx`、`styles/crew-changes.css`；位置由 `lib/crewFocus.ts` 的 `contentUpdate` 區塊決定。

## 風險
- 「我的行程」只寫改了哪幾種內容，細節要打開進場連結才看得到。
