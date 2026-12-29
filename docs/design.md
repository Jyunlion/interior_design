# 設計方向

## 產品與使用者

單一室內設計師在工地與 LINE 之間切換時用的案件工具。設計師一手拿手機、一手可能拿著捲尺或材料樣板，常在戶外光線下、4G 網路、斷斷續續地操作，一次只有幾十秒空檔。最重要的任務依頻率排序：看哪個案子需要處理（逾期款、待簽變更單）、記日誌與拍照、在現場開變更單傳給業主、改報價、請款。業主與師傅只會從 LINE 點連結開啟分享頁，不登入、不會常用，每次只來做一件事。

- 平台：手機瀏覽器（網頁），設計師畫面以 390px 寬為基準；分享頁需能列印成 PDF。
- 內容：表單與流程為主，金額數字密集。
- 限制：zh-TW 介面、CJK 字體、戶外強光可讀、單手操作。

## 參考資料

Mobbin、Refero 需要登入，未瀏覽；下列使用體驗準則依公開內容與熟知產品整理，未逐頁重新查證。

| 類型 | 參考 | 連結 | 借鏡 | 避免 |
|------|------|------|------|------|
| 使用體驗 | NN/g 十大可用性原則、回應時間 | https://www.nngroup.com/articles/ten-usability-heuristics/ | 系統狀態看得到、復原優先於確認、看得到比要記得好 | — |
| 使用體驗 | GOV.UK Design System：錯誤訊息、一頁一件事 | https://design-system.service.gov.uk/components/error-message/ | 錯誤寫在欄位旁、說怎麼修；業主頁一頁只問一件事 | 政府服務的長流程分頁 |
| 使用體驗 | WCAG 2.2 AA、WebAIM | https://www.w3.org/TR/WCAG22/ | 觸控目標、焦點不被遮住、對比 | — |
| 使用體驗 | Procore 行動版 Daily Log | https://support.procore.com/products/procore-mobile | 日誌以日期為單位、照片緊跟內容、隱蔽工程要留證據 | 企業工地軟體的密集表格與多層選單 |
| 使用體驗 | Buildertrend 業主入口 | https://buildertrend.com/client-portal/ | 業主頁只看「要我做什麼」與付款進度 | 行銷式儀表板、圖表堆疊 |
| 視覺 | Apple HIG：Toolbars／Tab bars | https://developer.apple.com/design/human-interface-guidelines/toolbars | 主要動作放在畫面下緣拇指區；分頁不超過 5 個 | iOS 半透明毛玻璃在戶外對比不足 |
| 視覺 | Material 3：Bottom sheets | https://m3.material.io/components/bottom-sheets/overview | 項目庫用由下往上的面板挑選，不離開報價 | M3 的大圓角與色調系統太像通用 App |
| 視覺 | LINE App | https://line.me/ | 使用者熟悉的綠色＝LINE 動作，維持一致 | 不模仿 LINE 的介面風格 |

## 考慮過的方向

- A：施工圖風格。白底、墨線、尺寸標註線，像設計師的圖面；每個單據一個完整頁面，資訊一次攤開。精確但偏冷，強光下細線難讀。
- B：工地工具風格。單欄清單＋底部操作列，常用動作一個拇指點完；清水模灰底、墨綠主色，用「捲尺」黃色刻度條表示收款進度，重點狀態用警示黃。
- 選擇：B。設計師每天在工地看到的就是捲尺與警示標示，收款進度本來就是「量到哪裡了」，刻度條同時是資訊與識別。A 的細線在戶外與小螢幕上可讀性差。
- 檢查通用特徵：原版是 GitHub 風格的藍色按鈕＋一致圓角白卡片（通用 SaaS 卡片組）。改為墨綠主色、卡片改用分隔線清單、圓角依層級不同、不用陰影；沒有使用奶油底＋陶土色或全大寫標籤。

## 使用體驗

### 主要使用流程

1. 開工前看要處理的事：首頁「今天要做的事」最上面幾列 → 點一列直達那一案的那件事（多案時先展開「＋N 案」）→ 在分頁內處理 → 列消失。
2. 現場記日誌：任何頁面按「＋」→ 拍照記日誌 → 一句話 → 存到「案名」；今天已有日誌就加進去。本週進度打開就有照片和初稿，看過就能傳 LINE。
3. 報價：案件頁「報價變更」→ 空報價先選起點（最相近的舊案、丈量與各張表、套組、項目庫、從空白開始），之後按「＋ 加項目」或直接打名稱 → 填單價（未定價會標出並可跳過去）→ 送給業主確認 → 「傳到 LINE」→ 業主在連結手寫簽名 → 報價鎖定。
4. 現場變更單：案件頁「報價變更」› 變更單（或「＋」）→ 新增 → 項目（可切減項）→ 傳給業主簽認 → 業主簽名 → 自動併入下一期請款。
5. 請款與收款：「帳務」→ 底部按鈕只給現在可以請款的那期（兩期以上一起請款）→ 請款 → 畫面停在剛請款的那期，底部「傳到 LINE」→ 業主回報匯款 → 一鍵確認收款 → 收據連結傳 LINE。
6. 業主／師傅連結：從 LINE 打開 → 最上方說明現在的狀態 → 一個主要按鈕做那件事（確認、簽名、回報完工）→ 看到完成狀態。成功點都是「對方回覆出現在首頁最近的回覆」。

### 資訊架構與導覽

- 底部導覽（`AppNav`）：案件、收支、＋（快速新增）、素材庫（再切 報價項目／材料／靈感／作品集）、搜尋；洽談中的客人、還沒到場的料、業主回饋也有底部導覽。案件頁的「＋」在底部操作列右邊，沒有操作列的分頁是整條「＋ 快速新增」。其他頁（師傅通訊錄、工作室資料、洽談中的客人、行程）從這些頁進入。
- 寬螢幕改用左側導覽，每一頁都有，另列工班行程、還沒到場的料、洽談中的客人、設計中的案件、師傅通訊錄、工作室資料；底部導覽與案件頁的「＋」不出現。
- 案件頁固定分頁最多 5 個：設計（一頁總覽，分「見面與約定」「需求與提案」「圖面與定案」三組，每項一行寫狀態，點進去上方有「‹ 設計」返回）、報價變更（再切 報價單／變更單；最上面是目前合約怎麼從報價變成現在；最新一版報價是封面卡，之前的版本、工程合約書、概算依序在下面，還沒有報價時概算在最上面）、帳務（再切 業主請款／支出／押金）、工地（再切 施工日誌／工班排程，下方捷徑「圖面」「選材叫料」「定案總覽」）、驗收。沒指定分頁時，報價還沒簽開「設計」，其餘開「報價變更」。分頁內再切用 `.segmented`。
- 每頁固定頁首有返回；用設計師的話命名（「可以請款」「該提醒業主」「等業主處理」），不用系統名詞。
- 期別名稱用後端給的 `label`（「工程款（簽約）」「設計費（簽約）」；`store/installment_label.go`），前端一律走 `installmentLabel`；只有業主頁在「工程款」「設計費」標題底下的清單只寫期別名稱。變更單併入的期別寫「工程款第 N 期（…）」。
- 搜尋第一列直接回答（案・空間＋定了幾項、還差什麼），先列 6 列再收合；換字時保留上一次結果，打字前列最近找的與最近打開的案件。電腦按 `/` 或 Ctrl+K 開搜尋，↑↓ 選、Enter 開第一個（[call-lookup](plans/2026-12-24-call-lookup.md)）。
- 搜尋也列出功能名稱；新增全站頁面時在 `lib/appFeatures.ts` 加一行。
- 首頁的提醒直達那件事，案件卡打開案件最上面；開新頁面一律從最上面開始，返回時回到原位（`ScrollToTop`），工班行程例外，永遠從今天開始。切換分頁時收起全貌、從分頁最上面看起，分頁內容至少一個畫面高。

### 畫面狀態

- 載入：路由切換顯示 muted「載入中…」；資料很快回來，不做骨架畫面。
- 慢網路：提醒、警告、預設值或送出內容要靠另外載入的資料時，用 `useLoaded` 載入、`useWhenLoaded` 包住動作：載好就照常執行，還沒載好按鈕顯示「處理中…」，失敗或等超過 15 秒顯示 `LoadRetryNotice`（再試一次）。只是提醒的檢查另給「不檢查，照樣傳」，會改變送出內容的只能重試。表單邊打邊查的（撞期、上次工錢）用 `useSettledLoad`，欄位旁放 `LookupNote` 寫「正在查…」或沒查到什麼；按下送出後才查到的警告要停下來請她看過再按一次。LINE 按鈕的訊息缺資料時用 `LineShareLink`。純顯示、讀不到就藏起來的區塊才能 `.catch(() => …)`，並列入 `lib/silentLoads.test.ts`。
- 空資料：寫一句缺什麼，下面用 `EmptySketch` 畫出填好後的樣子（虛線框、標「會像這樣」、報讀器不唸），再底部操作列沒有時才放一顆開始的按鈕；不寫用途介紹。清單放 2～3 列寫實的範例，照片與材料用 `SketchTiles`，表單類直接從第一個選擇開始，常用的種類做成點了就填好的選項（[screens-that-guide](plans/2026-12-29-screens-that-guide.md)）。首頁區塊沒事就整塊不出現。
- 找不到頁面（`NotFoundPage`）：未知網址顯示「找不到這個頁面」與主按鈕「回首頁」；未知的 `/s/…` 路徑只說連結打不開、請向設計師索取新連結，不放任何設計師頁面的連結。案件已刪除（`useLoaded` 的 `missing`）顯示 `MissingCasePage`，不給重試。
- 錯誤：寫原因與解法，不道歉；離線時頁首橫幅說明用「＋」記的會自動補存、其他資料等連線再存；業主與師傅連結只說照片會自動上傳（`OfflineBanner`）。
- 部分資料：例如報價未確認時分期只列預計金額並註明以確認後為準。
- 成功：狀態顯示在底部操作列按鈕上方（`ActionBar status`），不被操作列擋住；按鈕放不下時文字在鈕內折成兩行，不能超出畫面（`e2e/action-bar-fit.spec.ts` 用 8 位數金額在 360px 檢查）；需要接著傳 LINE 的動作，成功後同一張卡變成「傳到 LINE／複製文字／完成」確認狀態。

### 互動與回饋

- LINE 一律是使用者再點一次的連結，不在 API 回應後自動開視窗。
- 打到一半的字不能不見（[規則](plans/2026-12-23-keep-typing-between-rows.md)）：
  - 清單點另一列或收合：改好的自動存，原位顯示「✓ 已儲存「X」」與「復原」；填錯、存不成或沒有復原方法的留著並標「還沒存」。用 `useRowEditors`＋`RowEditor`。
  - 換分頁、上一頁、連結、收合表單：只在真的改過時問一次「儲存後離開／不存／留下」；會傳給別人或要花錢的表單不給 `save`，只問「不存／留下」。
  - 新表單一律用 `useKeepTyping` 登記，收合用 `useGuardedClose`；存完自己換頁包 `leaveQuietly`。`typingGuards.test.ts` 檢查漏掉的。
- 沒儲存的字不能默默傳出舊的：有自己儲存按鈕的欄位用 `useUnsavedEdit` 登記，傳送、確認、列印的按鈕用 `useGuardedSend` 或 `LineShareLink`／`ShareActions`，會先問「儲存後再傳／先不傳」。`lib/unsavedEdits.test.ts` 檢查漏掉的。
- 封存可隨時還原；永久刪除只限已封存案件，先說明會清掉什麼、建議先下載資料，並要輸入「刪除」才能按。舊版文件與刪除收在 `<details>` 裡避免誤刪。
- 報價還沒簽要改內容，用「改成第 N 版」（業主的連結照用、列出差異，含付款分期）；「收回來改」留給傳錯人或不想再給業主看的情況。
- 要再想一下的動作在原地展開，每個選擇都寫出動作。收回已送出的單據（按鈕寫「收回來改」，不寫「撤回修改」）先展開黃色說明與「先不收回／確定收回」，收回後用 `TakenBackNotice` 停在項目上方。還有缺失或缺照片就確認完工、缺照片就通知下一個工種或回報完工、還沒到請款時機（含保留款）就請款、工程沒做完就傳驗收連結，也用同一種做法。不能取消時，寫出先處理哪一項並附連結（[early-acceptance-sign](plans/2026-12-25-early-acceptance-sign.md)）。
- 刪除一定要能反悔（`oneTapDelete.test.ts` 檢查每一顆寫著移除、刪除、拿掉、清空、放棄的按鈕）：
  - 已存進資料庫的：原地展開 `DeleteConfirm`（「不刪除／確定刪除」），寫出會一起失去什麼、誰的連結會失效。
  - 還沒儲存的編輯列、照片、配色與日期：不詢問，用 `useUndoableRemoval`＋`UndoNotice` 在原處給「復原」。焦點會在「復原」與刪除鈕之間來回，所以刪除鈕的 `aria-label` 要以 `removal.remove` 給的名稱結尾。
  - 丟掉還原的草稿（「清空重寫」「放棄修改」）：用 `RestoredDraftNotice` 再問一次。
  - 送出後留著再填下一筆的元件要換 `key`，免得把上一筆的照片復原到新的一筆。
- 過期不能簽的單據（報價、委託單）：先給「延長 30 天」主按鈕，「LINE 提醒業主」退成次要；延長後提醒才變回主要按鈕。
- 提醒不擋畫面：用操作列上方的黃色提示，給「去處理」與「先不管，照樣傳」兩個選擇。報價的提醒都收在同一張卡「傳之前對一次，有 N 件」（`QuoteSendCheck`，[check-before-sending](plans/2026-12-28-check-before-sending.md)），可按「這案不用再提」；要加新的檢查就加進 `lib/quoteSendCheck.ts`，不另開提示。變更單、提案與概算仍各自提示。
- 動態只有兩個：底部面板由下滑入、明細列展開；`prefers-reduced-motion` 時關閉。

### 表單與輸入

- 業主／師傅簽認（`ConfirmForm`）：按鈕不先反灰（GOV.UK 與本條規則：不停用，按下才說缺什麼）；沒填姓名或沒簽名時，兩處錯誤各自顯示在姓名欄與簽名框正下方，焦點先到姓名、其次簽名框，補好該項錯誤即消失。只有「還差幾項」這類無法逐欄指出的阻擋才用停用＋`blocker`。
- 送出檢查不過時，錯誤顯示在該欄位正下方（`useFieldError`，紅框＋`aria-invalid`），欄位捲到畫面中間並聚焦；不屬於單一欄位的錯誤（`ErrorText reveal`）也捲到畫面內。
- 用預設值與 chip 減少打字：到期日「今天／明天／下週」、常用單位、工種沿用上一項、同工種同算法上次的工錢；業主姓名邊打邊記在手機（只給同一案）、師傅姓名依連結記住；進度頁與師傅頁整頁只問一次，之後顯示「署名：某某　不是我，改名」，各表單共用。
- 寬容輸入（forgiving format）：坪數與預算可寫「28坪」「120萬」「1,200,000」，統一發票自動轉成 `AB-12345678`。
- 金額欄一律用 `parseMoney`：收「30 萬」「1.5萬」、全形數字與逗號，欄位下方用 `MoneyReading` 寫出讀到的金額；看不懂時說明原因，自動儲存保留原本的金額，不存成 0。數量、百分比用 `parseWholeNumber`，不收「萬」。預算欄單位就是萬元，另用 `parseBudget`。
- 金額輸入用 `MoneyField`／`MoneyInput`：正在輸入且打了 1 到 4 位數時，欄位右側出現「萬」，按一下把 30 變成「30萬」（iPhone 數字鍵盤沒有「萬」）；按鈕縮短欄位寬度，不蓋住內容。整案總價用 `WanInput`（以萬為單位），單筆仍用 `MoneyField`。
- 差額（[clear-money-answers](plans/2026-12-26-clear-money-answers.md)）：同一頁有兩個差額時寫清楚各自和什麼比；未稅與含稅並列時，差額旁標「含稅」；窄表格把 NT$ 寫在標題。
- iPhone 數字鍵盤：可填小數（坪數、尺數、比例）用 `inputMode="decimal"`，整數用 `numeric`；兩種鍵盤都沒有負號，加或減一律用按鈕選（例：批次調價「調高／調低」），不要求打「-10」。
- 離開欄位才出現的提示（例如「是不是 180 公分？」）不可造成 layout shift，否則點擊會落空：延後約 0.25 秒再顯示（`useSizeDraft`），或放在不會推動按鈕的地方。
- 自動沿用的值在欄位下方寫從哪裡來（「天花高沿用客廳」），改了就不寫。
- 長表單保留本機草稿，重開頁面可還原或「清空重寫」；儲存時略過完全沒填的空白列。
- 選檔案用 `FileButton` 或同樣式的按鈕，不露出瀏覽器的檔案欄。

### 畫面文字

- 語氣：動詞開頭、說清楚會發生什麼（「傳給業主簽認」而非「送出」）。業主端稱呼用案件的業主姓名。
- 先用畫面引導，說明文字是最後手段（擁有者 2026-12-29 指定）。看不懂時依序試：改層次與 signifier（見下一節）→ 改順序（先問第一件事，其他選了才出現）→ 改名稱與預設值 → 用圖或狀態表示（`SpecPictures` 的開門方向、櫃型、排水）→ 才寫一句話。檢查方法：把說明文字遮住，第一次用的人還知道這頁做什麼、先看哪裡、下一步按什麼。不重複標題或標籤、不介紹功能、不寫操作理由。
- 誰看得到，用標籤旁的 `SeenBy` 標記（鎖＝只有你、眼睛＝業主或師傅看得到），不另寫一句；要連帶說「另一方看不到」或何時看得到才寫字。
- 說明只在少了它會填錯、花錢、失去資料，或不知道對方看不看得到時才留，一句話，放在相關欄位旁。常見的寫法：
  - 算不算錢：「不算進工程合約。」「折讓不帶過來。」
  - 後果：「簽收後就不能再改。」「業主手上的連結會失效。」
- 計算方式、備份內容這類偶爾才查的說明收進 `HelpFold`，用主題當標題（「坪數怎麼算」），點開才顯示；滑鼠停留會先浮出來，點了才固定展開。
- 錯誤、金額後果、必填格式、隱私與「僅供參考」等法律提醒一律直接顯示，不收合。
- 滑過才顯示（Hover Reveal，擁有者 2026-12-29 指定）：用滑鼠時，重複列上的次要動作滑到或聚焦到那一列才出現（`styles/hover-reveal.css`：列加 `reveal-row`，內容加 `reveal`；是唯一入口時外層加 `reveal-cue`，平常留一個 ⋯）。觸控與列印一律直接顯示。主要動作、金額、後果、錯誤和狀態不藏。

### 視覺層次與 signifier

- 每個畫面一個焦點：首頁是「今天要做的事」，清單頁是最急的那一列，報表是最前面那個大數字，表單是現在要答的那一題。
- 主要按鈕（墨綠實底）一個畫面一顆，正在填的表單以「加入／儲存」為主，底部列的「完成」與帶入退成次要；綠色只給 LINE。
- 看得出能做什麼：›＝換到另一頁，▾＝在原地展開，虛線圓角 chip 加「＋」＝新增，⋯＝更多動作，左右還有內容的列露出下一個的一部分；只是資訊的列不放箭頭、不用按鈕外框。`details > summary` 和 `.sheet-row__main[aria-expanded]` 已由全域樣式加上 ▾／▴，不要自己再放一個；用滑鼠時能點的都有滑過效果。
- 狀態不只靠顏色：選中＝實底，完成＝勾，換你處理＝黃色加粗體字，虛線＝還沒生效或範例，停用要看得出原因。
- 只有一個數字最重要的頁面（報價、結算單），把它放進底部操作列的 `action-bar__total`，後果寫在按鈕上方一行。要列印的頁面以列印為主要按鈕，LINE 用白底。
- 整頁都空著時，開始的按鈕放在示意圖上方，不留空的底部操作列。
- 有步驟的事畫成步驟並標出現在第幾步（交屋點交）；檢查類頁面先列各項還差幾筆，沒完成的在前，點開才看明細。

### 響應式與無障礙

- 手機以 390×844 為基準，360×640 也要能操作，不橫向捲動；分享頁可列印。1024px 以上是書桌版面：左側導覽（`SideNav`，176px），一般頁面維持 640px，`page--wide` 為 1200px，兩欄用 `desk`＋`desk__side`／`desk__main`；固定在畫面上的列要留 `--rail-width`，側欄在右邊再加 `desk--right`（[desk-layout](plans/2026-12-24-desk-layout.md)、[desk-money-library](plans/2026-12-24-desk-money-library.md)）。
- 窄於 600px 的報表明細用 `styles/report-phone.css` 把表格改成一筆兩行，長清單用 `LongList` 先列 10 筆、列印全部印出（`lib/usePrinting.ts`）。
- 768～1023px（直放平板）用手機的標記與底部導覽：頁寬 `--page-width` 最多 832px，面板是置中對話框；分享頁滿版區塊寫 `calc(-1 * var(--bleed))`，不要寫死 -16px。轉向時由 `lib/keepPlace.ts` 留在原位（[upright-tablet](plans/2026-12-24-upright-tablet.md)）。
- 所有觸控目標 ≥ 44px，小按鈕（`.button--small`）、chip（`.chip-link`）與分段切換（`.segmented__option`）也一樣；師傅頁主要按鈕 56px（`.button--large`）。
- 焦點外框 3px 墨綠；文字對比 ≥ 4.5:1；黃色只當底色或圖形，不當文字色；選單支援方向鍵與 Escape。
- `aria-label` 只放在有語意的元素：`p`、`div`、`span` 要加 `role`（一組內容用 `group`、星等或勾號這類圖形文字用 `img`）；按鈕的 `aria-label` 要包含畫面上看得到的字，再補對象（「刪除這個工種：油漆」），文字按下後會變（「已複製」「再傳」）時名稱要跟著變。
- 主要頁面與分享頁由 `e2e/accessibility.spec.ts` 用 axe 檢查 WCAG 2.2 AA，出現 serious 或 critical（含名稱沒有包含可見文字）就擋下 CI；新增主要頁面或分享頁時加進去。

### 本專案的使用體驗規則

- 拇指優先：每個畫面最常用的動作在底部操作列，危險動作（封存、刪除、收回）移到頁面最下方。
- 先看要處理的事：首頁、案件列表與案件頁把逾期、待簽、需許可等狀態放最前面。
- 分享頁右上角有「字放大」鈕，根字級 16→20px（[share-large-text](plans/2026-12-19-share-large-text.md)）：新 CSS 的字級一律用 `rem`，360／390 寬放大後不得橫向捲動，金額、日期、電話不得拆成兩行或互相重疊（`e2e/large-text.spec.ts` 用 8 位數金額檢查）；句子裡的金額用 `unbrokenMoney`／`wholeAmounts`。
- 對方的頁面只做一件事：業主與師傅連結最上方說明狀態，依狀態只放一個主要大按鈕，其他用漸進揭露（progressive disclosure）收合。分享頁沒有導覽，偏離「導覽一致」，因為對方只從 LINE 進來一次。
- 日期只有一個說法：「預計工期／預計開工／預計完工」一律用案件填的預計開工與完工日；排程（橫條圖、階段卡的「第一個工班 M/D 進場」）是實際安排，兩者不同時並列，不改寫預計日。驗收後不再說「預計」，改「已於 Y/M/D 驗收」。業主看得到的頁面也不再列預計完工、調整紀錄與自備品的送達期限。階段的說法與完成比例，業主頁（`StageCard`）與案件頁共用 `progressStage`；只有還有工種沒排時措辭不同，業主那邊不提缺哪些工種。
- 列印給業主的頁面：區塊卡片不拆頁、標題不留在頁尾；長清單可在列與列之間換頁；沒有資料的區塊整段不印，不寫「尚無…」。
- 報價輸入要比手寫快：項目名稱即時帶入項目庫、送出前對一次時，還是「式」的項目可一鍵套用，未定價不能送出。
- 報價與變更單的「＋ 加項目」和合計放在同一條不透明的列（`items-editor__foot`），貼在操作列上方。
- 業主可能在看的畫面（[fit-the-budget](plans/2026-12-26-fit-the-budget.md)）：開始調整後底部顯示整份毛利，「業主在旁邊」一點就收起所有成本與毛利並記在手機（[honest-trial-margin](plans/2026-12-28-honest-trial-margin.md)）。試算到預算內：虛線框＝還沒生效，捲尺黃尺＝現在總價，紅色掛勾＝業主目標，斜紋＝超出；差距大字只用在這一頁。
- 簽約前後的用詞（[before-signing-wording](plans/2026-12-26-before-signing-wording.md)）：簽約前談選材價差只說「報價」，簽約後才說「變更單」（`lib/selectionPrices.ts`）；超過業主上限，每個畫面只說一次。
- 要按儲存才寫進系統的長表單（報價、丈量），操作列上方常駐儲存狀態：儲存中／有變更尚未儲存（已自動暫存在這台裝置 HH:MM）／已儲存 HH:MM／儲存失敗。
- 草稿報價的操作列（`QuoteBarStatus`）最多佔手機畫面約 15%：按鈕上方只留一列，左邊一個提示（還有幾格要改 → 剛做完的事 → 未填單價 → 未填數量 → 可能漏項），右邊是短的儲存狀態，點開看全部；只有儲存失敗整句常駐（`e2e/quote-bar-compact.spec.ts`）。
- 案件頁「報價單」底部的主按鈕是簽名後的下一步（`caseNextStep`）：可以請的款 → 設定付款分期 → 排工班；「建立新版本報價」只是封面卡上的次要按鈕。

### 畫面慣例（依元件）

這裡只寫跨畫面要一致、或新增內容時要照著放的做法。單一畫面的版面與規則寫在各計畫，從 [plans 索引](plans/README.md) 找。

**首頁**（[simpler-home](plans/2026-12-22-simpler-home.md)、[home-today-first](plans/2026-12-23-home-today-first.md)）
- 區塊順序：第一天引導（`FirstDayGuide`，沒有任何報價與設計委託單時）→ 今天的行程（`TodayAgenda`：誰幾點來；沒有約人就寫一行，並寫兩週內的下一個約，[home-tomorrow](plans/2026-12-25-home-tomorrow.md)）→ 今天要做的事 → 洽談中的客人（`LeadsEntry`，固定一列：幾位、換你處理、下一步）→ 收合的列（`HomeFold`：明天、最近的回覆）→ 所有案件（搜尋與階段篩選在標題下，有事要先處理的在前）。第一個畫面只放今天的行程與最多三件事。
- 「剛回你的」（`FreshReplies`，[round-36-screens](plans/2026-12-26-round-36-screens.md)）：在「今天要做的事」標題下方一行，只列 24 小時內進來、還等設計師處理的回覆，處理完就消失，不改 `taskRank` 的順序。先列等你回答的，再列剛選好或維持原案的選材，最後才是回報與請款。新的回覆種類加進 `lib/recentActivity.ts` 的 `listedAbove` 與 `lib/freshReplies.ts` 的 `taskGroupsOf`。
- 一件接一件（`RoundBar`，[one-after-another](plans/2026-12-26-one-after-another.md)）：只有從「今天要做的事」點進去才出現，放在頁首上方並佔自己的高度，不疊在底部；順序沿用首頁。黏在上方的東西一律用 `--header-height` 計算位置，不要寫死 56px。首頁要多讀一種待辦清單時加在 `lib/homeSources.ts` 的 `loads`，首頁與這一列共用。
- 「今天要做的事」：先處理的列在左側 4px 捲尺黃邊的群組，先列三件，其餘收成最多五組，一組一行，原地展開。收合列的件數用灰字，不用紅色或色塊。首頁與案件頁的急迫順序只有一套：`lib/taskRank.ts`（停工等我 → 今天到後天工地會被卡住的（改期、日期沒告訴師傅、缺料、圖面沒看過、師傅要的東西）→ 到期的待辦 → 等我回答（含業主回報匯款、圈的缺失與師傅回覆能不能來；一週內進場的改期在前，其餘等越久越前）→ 已在場還缺的 → 今明天 → 錢 → 其他），不要在頁面裡另外排。一列有好幾案時標題寫總數、右邊寫「共 N 案」；標題講單獨一件事時寫「＋N 案」（[crew-reschedule-in-tasks](plans/2026-12-25-crew-reschedule-in-tasks.md)）。同一件事整頁只出現一次。
- 「今天收尾」（[wrap-up-the-day](plans/2026-12-26-wrap-up-the-day.md)）：下午四點後在「今天的行程」最下面多一行文字連結，不是卡片、不寫件數、不進「今天要做的事」。收尾清單把會影響明天的排前面；處理完收成「✓ 做了什麼＋復原」；略過只到當天，收在「今天略過的 N 件」，結論也要寫略過幾件；有資料讀不到時不說收好了。
- **新增提醒**：不要在首頁加新的一列或提醒卡。在 `taskPlaces`（`lib/homeTasks.ts`）指定它屬於先處理或哪一組，並在 `caseCountsAgree.test.tsx` 補一筆樣本，順序加在 `todayTaskOrder`（`lib/taskOrder.ts`；文字在 `lib/caseFocus.ts`；「先處理」的件數算種類不算筆數，首頁與案件頁共用 `lib/caseUrgency.ts`），有日期的加進 `lib/caseUrgency.ts` 的 `dueDay`，今明到期會自動移到先處理；會影響工地那一天的加進 `siteDay`；能不能延後見 [home-task-snooze](plans/2026-12-19-home-task-snooze.md)。同時登記在 `homeTaskAlerts`（`lib/caseSummaryAlerts.ts`），不列在案件頁就寫 `notOnCasePage` 原因；少寫會編譯失敗。只在案件頁出現的加到 `caseOnlyAlerts`。
- 案件卡：階段標籤固定四種樣式（設計中淺綠底實線框、報價中虛線框、待開工／施工中墨綠實底、已完工灰框），不只靠顏色分辨；已簽約但還沒有人進場寫「待開工」，篩選「施工」兩種都算。提醒只寫數字，不寫是哪一種。左側 56px 封面（自動挑選：選定方案 → 完成照 → 提案 → 第一張施工照；沒有照片放業主姓氏），只有設計師看得到。
- 等人回覆的事在案名前寫「等了 N 天」，多件寫「最久等了 N 天」，滿 7 天琥珀色；同一級裡等最久的在前（[home-waiting-days](plans/2026-12-24-home-waiting-days.md)）。

**案件頁**
- 第一個畫面由上到下（[case-page-design-tab](plans/2026-12-24-case-page-design-tab.md)）：封面＋業主＋聯絡列 → 要處理的事最多三列，其餘收成「還有 N 件，M 件要先處理」 → 階段與收款，過期、停工、追加減、超預算的警示直接寫在「明細」那一行 → 待辦一行 → 分頁列。
- 點了分頁或從 `?tab=` 連結進來，上方整段收進頁首（`CaseBar`：封面、案名、「N 件先處理」、電話、地圖），按一下回全貌；從案件卡、沒有 `?tab=` 的連結或提醒錨點進來先看全貌（[case-tabs-content-first](plans/2026-12-24-case-tabs-content-first.md)）。
- 新增設計工作＝在 `lib/designOverview.ts` 加一行，不加分頁或入口卡。狀態圓圈四種：虛線＝還沒開始、綠框＝進行中、黃＝輪到你、綠底勾＝完成，右邊一定有文字說同一件事。
- 每個階段都會用到的入口放在頁首聯絡列：電話、地圖、業主進度連結（`useProgressLink`，整頁共用一個面板）。分頁內要再給入口時用不同名稱的次要文字按鈕打開同一個面板，同一畫面不放兩顆一樣的按鈕。
- 設計階段（[design-stage-checklist](plans/2026-12-24-design-stage-checklist.md)）：分頁列上方一張卡，只有進度條和下一步，不展開；「這案不用做的步驟」在設計總覽最下面；報價確認後消失，「要處理的事」已有的不重複。後天以後的見面寫在第二行「已約：…」；已開工但報價沒簽，同一張卡改寫「報價還沒簽：…」。
- 邊問邊記的頁面（第一次見面要問的）：一題一張卡，點選優先、補充才打字；已知答案收成一列「問題（來源）：答案　改」；答的當下不收合，下次進來才收。
- 同一件事只提醒一次：提醒寫在「要處理的事」（`CaseAlerts`，規則見 [case-page-alerts](plans/2026-12-22-case-page-alerts.md)），分頁內直接放處理它的內容，不再用提示框、標題或分頁上方的提醒卡重複；入口列與清單列可以標自己的狀態。360×640 下分頁列要在第一個畫面看到（`e2e/case-alerts.spec.ts`）。
- 要另外載入資料的區塊呼叫 `onAlerts(source, alerts)`，載入前先用摘要的一列頂著（`until`）；同名或同類很多筆的給 `line`，會合併成一列。
- 分頁上的圓點只有一種：黃色＝最急的三件事要去的分頁（`caseDots`），名稱寫是什麼事；其他的在分頁內看，不亮點。逾期或停工用「要處理的事」的紅字表示，圓點不變色。
- 案件待辦（`CaseTodos`）：分頁上方，平常只佔一行，按「看待辦」展開；勾選即完成，已完成預設收起；逾期 `--danger`、今天 `text-warning`、其他 muted。
- 長清單先收合（[case-page-landing](plans/2026-12-22-case-page-landing.md)）：等設計師處理的永遠打開，已結束或還早的收成一行；一行上要寫得出還缺什麼。連結要帶那一筆的 `#錨點`，並自動展開。使用中的卡片不會因為狀態改變而自己收起。
- 清單裡新增或編輯後，停在那一筆，並在上面顯示「✓ 已加入／已儲存」（`role="status"`）。
- 從提醒或 `#錨點` 進來、或儲存後要停在某一塊時用 `revealWhenSettled`：資料陸續載入把區塊往下推時再捲一次，使用者一碰畫面就停。
- 按了按鈕才出現的 LINE 面板用 `<ShareActions reveal>` 捲進畫面。

**項目編輯**（`LineItemsEditor`，報價與變更單共用）
- 依工種分組（[quote-edit-by-trade](plans/2026-12-24-quote-edit-by-trade.md)），順序和業主看到的一樣；10 項以內全部展開，超過只展開正在做的工種並可「找項目」。依工種調價、工種順序、存成套組收在清單右上「⋯」。
- 貼上師傅的報價（`components/crewPaste`，[paste-crew-quote](plans/2026-12-26-paste-crew-quote.md)）：先貼上，再一項一項看；只有要人決定的列標黃並放出選項，主按鈕「還有 N 項要確認」跳到那一項，沒當成項目的行一定列出來。二選一的分段切換共用 `components/Segmented.tsx`。
- 調價後的報價（[price-rise-check](plans/2026-12-26-price-rise-check.md)）：由調價後的底部深色列帶進來；毛利尺的捲尺黃是剩下的毛利、警示斜紋是少掉的、直線是目標；價錢被手動改過的項目另外框起來，沒勾就不動。
- 加項目只有一顆「＋ 加項目」（操作列上方，打開項目時讓位），所有來源都在 `AddItemsSheet`；新增來源加進 `sources`，不另開按鈕。
- 欄位順序：名稱（[項目庫建議](plans/2026-12-15-item-name-suggestions.md)）→ 數量、單位、單價（變更單再加減項）同一列 → 這項毛利（有成本才有）→ 帶入丈量與常用單位 chip → 工種 chip → 空間 chip →「更多（規格、備註、成本）」只寫摘要 →「完成這一項」「下一項」「⋯」。360×640 從名稱開始，先看得到數量與單價。
- 沒填單價的列加黃色「未定價」、沒填數量的加「未填數量」，操作列上方可跳到第一項（先單價、再數量）。系統建議加入、但不知道數量的項目，數量一律留空，不預設 1。
- 漏項提醒（`MissingItems`，[quote-missing-items](plans/2026-12-23-quote-missing-items.md)）：項目下方收合一行，送出前有別的事要看時才附一行，自己不擋送出。件數只算整個工種與前後不一致，已有工種的細項另外收合，補得越多數字只會越小。以前報少的工種（`lessons`）也收在這裡，不另開提示。
- 空的草稿報價顯示 `QuoteStart`，不自動產生空白列；舊案帶入（`PastQuoteSheet`）用捲尺黃底逐列寫「照坪數換算／照丈量 舊 → 新」與「改回」，帶入後可復原（[first-quote-faster](plans/2026-12-26-first-quote-faster.md)）。
- 師傅報價（`CrewPricePanel`，[crew-price-request](plans/2026-12-23-crew-price-request.md)）：草稿已有項目時放在項目上方並寫幾項還不知道成本，其餘放在毛利正上方。缺項、過期或含料基準不同的總價不標「最低」。

**傳 LINE 與狀態**
- 師傅排程卡只有一顆「傳給師傅」（[simpler-case-page](plans/2026-12-22-simpler-case-page.md)），一次帶上師傅還沒看過、還沒同意的全部內容。新增要告訴師傅的內容，加進 `crewMessage`／`crewNewsMessage`，不另開按鈕；存好發包單也是打開同一個傳送面板。會影響師傅工錢的提醒要在面板打開之前問完。
- 日期改了給師傅的訊息最多四行，只留最要緊的一件（`lib/crewChanges.ts` 的 `whatElseMatters`）；新舊日期一起寫。期限過了不寫「最好在…前」，寫「要先訂貨，麻煩您先選這項」。
- 面板的關閉鈕一律寫「關閉」（`ShareActions onClose`）；「完成」只用在真的把一件事標成做完。
- 帳務頁同一時間只有一顆綠色的傳送按鈕（`lib/activeSend`、`ShareActions lineTone`）：剛請款的那期、剛開的收據，或剛做的多期合併訊息；重新整理後是今天最後請款、業主還沒開的那期。其他期是白底的「再傳一次」「提醒」。每顆都寫期別與金額，或緊鄰著寫（`e2e/one-send-after-request.spec.ts`）。
- 已送出等回覆的單據（`SentShareCard`＋`WithdrawSent`）：頁首下方綠邊小卡（狀態徽章、是否已讀、「複製連結」「預覽業主畫面」），底部主按鈕換成「傳到 LINE」。報價與變更單的小卡不再放「傳到 LINE」（`sentFromBar`），其他單據照舊。
- 處理完的卡片（`CaseCrewRequests`、`CaseCrewIssues`、一筆匯款付多期等）：同一張卡變成確認狀態（`ShareActions` 傳到 LINE＋複製文字＋完成），不直接消失。清單列按完成後原地變狀態並可復原，重新整理才消失。
- 同一位業主有兩件以上在等，用 `useCombinedReminder` 合成一則訊息，只附進度連結，並替每一件記一次提醒；間隔規則只有 `lib/combinedReminder.ts` 一套。
- 訊息口氣（[my-own-wording](plans/2026-12-26-my-own-wording.md)）：設計師傳的訊息一律用 `toCaseClient`、`toClient`、`toCrew`、`toVendor` 組，不自己寫「您好」（有測試擋）；催款類傳 `'paymentReminder'`，固定用「您」。`ShareActions` 標題旁有「改我的口氣」。

**清單、卡片與按鈕**
- 列上的動作最多留主要動作、撥打與「更多」（`ItemActionsMenu text="更多"`）。撥打用次要按鈕，綠色只給 LINE。
- 清單在前（[lists-before-forms](plans/2026-12-24-lists-before-forms.md)）：分頁先列現況，新增是底部一顆按鈕，按了才在原地打開表單；連續記的表單按「完成」才關。
- 卡片最多一顆主要、一顆次要按鈕，其他（含刪除）用 `useRowMenu` 收進「更多」；沒有外露按鈕時 ⋯ 放標題右邊。每段清單只有最該傳的一筆用綠色 LINE 按鈕。
- 帶著目標打開的頁面直接到位，使用者碰過畫面以後才滑過去；一律用 `lib/reveal.ts` 的 `glideTo`，不用瀏覽器的 smooth，返回時才不會跑位。
- 儲存或傳送的錯誤寫在按鈕旁，並捲到有問題的欄位；每按一次都要有看得到的反應。
- 還不能存時，按鈕寫「還缺…」並跳到那一格，不要只變灰。有現成選項的短欄位用 `ChipField`（點選，「其他」才打字）。表單先問當下知道的，之後才用到的欄位收在一個標題下（`.form-fold`），裡面有錯自動打開。編輯既有資料時依用途分段收合（`FormFold`），收合時寫目前的值，連到某一段用 `caseFormPath`。
- 底部列按鈕最多兩行，金額一定完整；期名放進無障礙名稱或截短。報價編輯只有一列固定列，「＋ 加項目」、提示與復原都放進去（`LineItemsEditor` 的 `bar`），總額只在這裡出現。
- 好幾位師傅共用的狀態句子放 `lib/sharedNotes.ts`，在那一組標題下說一次，不寫在每張卡片。
- 設計師畫面的日期用 `formatNearDate`／`formatNearDateTime`（今年不寫年、不寫秒）；簽名、合約、業主與師傅頁面寫完整年月日與時分。長文字用 `ClampedNote`（超過 3 行或 80 字先收起）。
- 一件一件處理的清單（`AgendaTalk`，[meeting-wrap-up](plans/2026-12-24-meeting-wrap-up.md)）：同類放一起，一次只開一件，做完收成一行寫結果；有寫字的狀態再按一次只收起，不取消。加清單項目不先選空間（`useListSpace`）：文字有空間名稱就建議，加入後寫出加到哪裡。
- 自動建議（例如網銀對帳）：一筆一按確認，不自動記錄；分不清是哪一筆就不預選；可略過也可復原。
- 一位一位處理的流程（[pay-crews-in-one-go](plans/2026-12-26-pay-crews-in-one-go.md)）：目前這位放一張大卡，底部「先跳過」加主按鈕（小字寫對象與金額），換人後 0.7 秒內主按鈕按不到，進度存伺服器。要貼到別的 App 的值用 `CopyRows`：整列可點，顯示分段、複製純數字。
- 不是每天要處理的長清單（收支頁的還沒開發票、最近已付、本月已收、匯出給會計）用 `MoneyFold` 預設收合，標題列寫筆數與合計；從提醒或 `#錨點` 進來時自動展開。
- 各工種的範本共用 `TradeTemplates`（[trade-templates-list](plans/2026-12-25-trade-templates-list.md)）：一個工種一列、點開一條一格，換列自動存。
- 工作室資料（[studio-settings-in-sections](plans/2026-12-25-studio-settings-in-sections.md)）：新設定加成 `StudioPartList` 的一列，寫一行現況；只有會讓業主看不到的才標黃點。
- 空間選項一律用 `lib/roomOffers.ts` 與 `useCaseRooms`，這案的空間在前。補寫以前的日誌不寫「今日」，只預先勾選當天有回報的師傅。
- 快速新增（[quick-capture](plans/2026-12-24-quick-capture.md)）：儲存按鈕一定寫案名；表單用 `kept` 把草稿留在手機，不詢問就能關；新增一種可以記的內容時加進 `quickKinds`，顯示它的清單用 `useWhenRecorded` 重讀。按過儲存的草稿離線也會自動補存（[quick-capture-offline-send](plans/2026-12-24-quick-capture-offline-send.md)），結果用下方的 `QuickSender` 通知。
- 離線（[open-offline](plans/2026-12-24-open-offline.md)）：離線資料一律在頂端標「12/24 14:05 的資料」，有網路時旁邊放「更新」；不能離線看的地方顯示「這裡要連線才看得到」（灰字，不是紅色錯誤）。
- 範例案件（[sample-case](plans/2026-12-24-sample-case.md)）：首頁排最後、不計件數、不寫提醒；案件頁最上面是虛線框 `SampleCaseStrip`，分享頁最上面一行說明。設計師端的虛線框只用來表示「不是真的」（範例、試算）；列出可選案件用 `listRealCases`。入口：第一天引導（還沒報過價時）、搜尋「範例」、工作室資料；做過報價的首頁不放。

**電腦表格**
- 電腦上的報價與變更單草稿（[desk-quote-table](plans/2026-12-24-desk-quote-table.md)）用 `components/desk/ItemsGrid`：一張表、標題固定、缺漏標黃、看不懂標紅；金額欄不寫 NT$，只有總計寫。鍵盤行為集中在 `lib/gridKeys.ts` 的 `gridAction`，新的表格沿用；照片或卡片格的方向鍵用 `lib/tileGrid.ts` 的 `useTileGrid`；處理按鍵前一律用 `lib/keyPress.ts` 的 `isComposing` 檢查輸入法。復原與重做用 `lib/itemHistory.ts`，格子裡的算式用 `lib/cellSum.ts`，要改的格子一律由 `lib/itemIssues.ts` 的 `wrongCells` 列出；短訊放底部操作列（`DeskNote`），不蓋住表格（[quote-table-fixes](plans/2026-12-24-quote-table-fixes.md)）。

**照片與圖面**
- 照片牆 `InspirationBoard`：三欄滿版方格、間距 3px，最愛放大成 2×2，挑選時全部同大小並標順序；篩選用可橫滑的 `.chip-strip`，只列有用到的標籤。案件照片右上角的書籤（`KeepPhoto`）一點就存進靈感圖庫。
- 照片上的尺寸線用 `DimensionedImage` 傳 `photoId`；縮圖只寫數字（[dimensions-on-photos](plans/2026-12-25-dimensions-on-photos.md)）。
- 圖釘用顏色加形狀分種類：插座圓藍、櫃體方棕、選材菱綠、缺失八角紅、照片六角紫、備註旗黑；重疊時合成黃色「N 個」；全螢幕圖面一定有清單可以代替點圖，縮放鈕放在圖的下方。業主與師傅各自從 1 連號，設計師用自己的號碼並可切換（[pin-changes-tell-crew](plans/2026-12-24-pin-changes-tell-crew.md)）。
- 圖面（[drawing-cabinet](plans/2026-12-24-drawing-cabinet.md)）是大縮圖圖櫃：每張下面寫名稱、版本和一個狀態，要處理的用黃點加粗體、做完的打勾灰字，提醒只在最上面說一次。點開是一頁大圖，下方只有一顆主要按鈕，其他收在「更多」。圖上直接顯示小圖釘（`SheetDots`），點了才出標籤，超過 6 個可依種類開關；比較兩版時空心是舊位置、黃框是新位置（[drawing-pins-at-a-glance](plans/2026-12-25-drawing-pins-at-a-glance.md)）。
- 圖面最上面是「師傅進場前要有的圖」（[drawing-set-check](plans/2026-12-26-drawing-set-check.md)）：缺的先列三張，7 天內進場的加黃點並加粗，已有與不需要的收成一列；App 內有表（插座、燈具、櫃體、面材；室內門表、冷氣配置表不算圖）就算有，寫「師傅照表做，可以不另外畫」。
- 同角度拍照（[same-angle-photos](plans/2026-12-24-same-angle-photos.md)）：相機頁用 `--ink` 深色全螢幕、快門 76px，疊圖與捲尺用 `--tape`；相機不能用時同一版面改成選照片。
- 驗收走一圈（[punch-walk](plans/2026-12-24-punch-walk.md)）：深色全螢幕相機，黃色捲尺是空間；深色畫面的主要按鈕白底、次要白框。照片上標的位置一律用 `MarkedPhoto`；現場一張一張做的紀錄用 `lib/keptRecord.ts` 先存在手機再補送。沒有照片的缺失排成一列，不佔照片格。業主在通過前只看到原本的照片，通過後「原本／改好」並排；師傅回報但還沒檢查的不算待改善，也不給看照片。

**設計與選材**
- 設計表單（丈量、需求、開關插座、燈具、室內門、冷氣、櫃體、面材，[compact-design-sheets](plans/2026-12-24-compact-design-sheets.md)）用 `components/sheet/*`：依空間分組的摘要列加數量，點列在原地展開；超過一半的列相同的規格只在上方寫一次；先寫狀態，再用一張提醒卡（`SheetNotices`）：最急的一件附動作，其他一件一行，順序只定義在 `lib/sheetNotices.ts`；新增提醒加進去，不另開黃卡。底部列左邊是「更多」，次要動作用 `SheetActionItem` 登記；告訴師傅在提醒卡上。丈量底部是「下一格／下一個空間」，跟著鍵盤上移。
- 定案總覽、空間總覽與會議紀錄（[final-and-spaces](plans/2026-12-24-final-and-spaces.md)）：沒定的分「等業主」「換你」；空間用照片認，沒有就用平面外框、再沒有用名稱色塊，完成度用小捲尺加「定了 N／M」（`SpaceTape`）；會議依時間排，決定在前。
- 空間總覽（[one-page-per-space](plans/2026-12-24-one-page-per-space.md)）：設計分頁「圖面與定案」第一列，一間一頁集中所有清單；從空間頁點出去的網址帶 `space=`（`lib/spacePaths.ts`），返回回到那一間。還沒定的事用黃點加粗字（`.space-open`），已定的不標；沒照片的空間用照比例的平面外框（`RoomOutline`），不用捲尺刻度。
- 選材頁（[material-wall](plans/2026-12-24-material-wall.md)）：照片牆在前，每格一個狀態；沒有照片的畫成樣品卡，不用虛線框；待處理收成一行。手機上選項蓋滿畫面並可切上下一項，1024px 以上開在牆的右邊。沒有照片用文字卡或一行，不留空位；沒傳過的寫「還沒請業主選」，傳了才寫「業主還在選」。放進報價前先列出要改的行、前後金額與含稅總額（[selection-price-to-quote](plans/2026-12-26-selection-price-to-quote.md)）。
- 材料庫與「從材料庫帶入」面板（[material-library-photos](plans/2026-12-25-material-library-photos.md)）：照片格在前，沒有照片畫成樣品卡；看完回到清單，搜尋、篩選與位置不變。素材庫各頁的搜尋與新增用 `.library-find` 放同一列，篩選用一列 `.chip-strip`。
- 材料下訂的列一律用 `MaterialOrderRow`（[late-materials-first](plans/2026-12-25-late-materials-first.md)），晚到的說法只用 `materialOrderAlert`。跨案的「還沒到場的料」（[materials-at-risk](plans/2026-12-25-materials-at-risk.md)）分「會拖到師傅」（紅）與「快來不及」（琥珀），整頁只有一件標「先處理這件」並用主要按鈕（`FirstMark`）。
- 今天去挑（[showroom-trip](plans/2026-12-26-showroom-trip.md)）：每項右側一顆相機鈕，主按鈕是「存好，再拍一款」；候選兩欄並排、左上標 A／B／C。
- 借來的樣品（[borrowed-samples](plans/2026-12-26-borrowed-samples.md)）：依廠商分組，最早該還的在前，逾期或兩天內到期的左側加黃邊；按「還了」後留在原位可復原。
- 材質板（[material-board](plans/2026-12-24-material-board.md)）：入口一律用 `BoardLink`，放在頁首或標題旁。預覽與輸出是同一張 canvas，版面只改 `lib/boardLayout.ts`；不放價格、廠商、業主與地址。
- 當面簡報（[proposal-present-mode](plans/2026-12-24-proposal-present-mode.md)）只放業主可以看的內容，照片在上、按鈕在拇指區，橫式改左右排。設計師替業主記的決定一律寫「當面」，不寫成業主已確認，不算簽認文件。
- 提案草稿編輯（[proposal-from-liked-photos](plans/2026-12-24-proposal-from-liked-photos.md)）：照業主頁的節奏排大照片，點照片才出現動作與文字；文字欄用只有底線的 `ink-input`。1024px 以上左欄是業主看到的即時預覽，可拖曳照片與圖檔，每種拖曳都要有按鈕的做法。
- 一起看照片（`PhotoDeck`，[style-chat-with-photos](plans/2026-12-24-style-chat-with-photos.md)）：業主拿著手機用的全螢幕，一次一張，右滑喜歡、左滑不喜歡，兩顆 68px 按鈕寫字加圖示，略過與回上一張在下面，捲尺寫看到第幾張。從一張照片不替業主下結論，結果先列張數再讓設計師改。
- 洽談中的客人（[leads-next-step](plans/2026-12-24-leads-next-step.md)）：一人一列、一個下一步。階段文字只在 `lib/prospects.ts`，按鈕只在 `useProspectActions`。

**工地與師傅**
- 工地排程（[site-schedule-tab](plans/2026-12-24-site-schedule-tab.md)）：現場問題一次一件，照片在前、一個主要動作。新增提醒加進 `lib/siteReminders.ts`，不另開黃框；一行提醒的樣式共用 `styles/reminders.css`。
- 工班看板（[crew-week-board](plans/2026-12-24-crew-week-board.md)、[desk-crew-board](plans/2026-12-24-desk-crew-board.md)）：實線淺綠＝師傅已確認、虛線＝還沒確認、斜線＝不能施工、紅框加底線＝撞期、直角灰框＝材料到貨、點狀格加「不在」＝設計師不在。拖曳只帶入新日期，放開後一律在面板確認才存，並且要有鍵盤與按鈕的做法；存後可復原（[schedule-after-signing](plans/2026-12-24-schedule-after-signing.md)）。「傳下週行程」見 [next-week-to-crews](plans/2026-12-25-next-week-to-crews.md)。
- 師傅通訊錄（[crew-book](plans/2026-12-24-crew-book.md)）：一人一列加兩週捲尺（`WeeksTape`：黃＝已確認、淺黃框＝還沒確認、灰＝沒排、黑線＝星期一）；師傅頁是名片，「撥打」是主要按鈕。
- 選師傅的地方用 `CrewGlance` 顯示一個重點和最近記的一句話，最多兩行，沒有紀錄不佔位置。師傅沒有排程時寫「這幾天沒排」，不寫「有空」。
- 電話確認（`PhoneConfirm`，[confirmed-by-phone](plans/2026-12-26-confirmed-by-phone.md)）：左邊寫狀態，右邊是「電話確認了」或「復原」，標示文字一律「電話確認」；別人代班的日子用斜線。
- 打給師傅的 `tel:` 連結加 `data-call="visit:<id>"` 或 `"contact:<id>"`，回來才會問講了什麼；程式直接撥號用 `rememberCall`，打給業主、廠商的不加。回來那一行在底部導覽上方，有對話框時移到頂端，45 秒後自己消失（[phone-agreements](plans/2026-12-26-phone-agreements.md)）。
- 撞期只有一種算法（`crewClashes`，[stand-in-by-phone](plans/2026-12-26-stand-in-by-phone.md)）：同一位師傅、不同案子、同一天兩邊都要施工、未完工、今天以後，手機和電腦都看四週。選人時先問、可以照樣選，選好後在替手頁、案件排程與工班行程都看得到（`ClashLines`、`useVisitClashes`）。
- 鑰匙卡片（[who-has-the-keys](plans/2026-12-26-who-has-the-keys.md)）在排程清單下方，拿的人用吊牌樣式（`.key-tag`），黃色代表該收回或約好還沒拿到；沒登記鑰匙的案子不出現任何提醒。
- 到場清單（[site-visit-list](plans/2026-12-26-site-visit-list.md)、[what-to-photograph](plans/2026-12-26-what-to-photograph.md)）：左欄一個大字（拍、看、問、量、辦）分組，右側整列可勾、方框 36px；只有今天或明天會被蓋住的照片與停工的問題用黃色左邊線。能從資料看出做完的不放勾選格，只放動作按鈕。
- 施工日誌（[photo-first-log](plans/2026-12-24-photo-first-log.md)）：主要按鈕只有「寫今日日誌」，工具排成一列，下面是依月份收合的相片日記；工地分頁與快速新增共用 `components/sitelog/`。後面日子的大圖捲進畫面才下載（`lib/useCameIntoView.ts`）。

**金流**
- 業主請款（[case-money-tab](plans/2026-12-24-case-money-tab.md)）：最上面 `PaymentStory` 一條捲尺畫出整份合約各期；每期一列（`InstallmentFoldHead`：期號、名稱、金額、一個狀態），只展開現在要處理的（`stageToOpen`），底部按鈕已有的動作列裡不重複，少用的放「更多」；連到某一期用 `installmentPath`（`#payment-<id>`），會打開並捲到那一期。
- 收支頁（[who-owes-me](plans/2026-12-24-who-owes-me.md)）：最上面兩張卡「已請款未收」「還沒付師傅」切換兩邊並記住選擇；在列上處理，記完由下方深色列提供復原。合計一律連到明細；收到減付出不叫「淨收」或「賺」。
- 數字卡（`.figures`）：兩欄並排，金額 18px、可在「NT$」後換行，360 寬下七位數也不被切掉；整列卡（`.figure--wide`）金額 22px。
- 現金流（[cash-flow-picture](plans/2026-12-25-cash-flow-picture.md)、[cash-flow-same-basis](plans/2026-12-25-cash-flow-same-basis.md)）：先一句答案再一張圖；黃色只標收款日，含估計一律虛線；沒填帳上現金時不寫「不夠」；沒算進 60 天的每一筆都列出金額與原因。會受案件紀錄影響的收支頁面用 `useMoneyLoad` 載入。
- 試算（[cash-flow-what-if](plans/2026-12-25-cash-flow-what-if.md)、[trial-whole-case](plans/2026-12-26-trial-whole-case.md)）：整張卡用虛線框，底部導覽換成試算操作列，灰實線是原本；超過 60 天的部分畫淡並標「以後只看大概」。
- 結案檢討（[case-lookback](plans/2026-12-26-case-lookback.md)）：先一句結論，再用同一條報價線對齊各工種；黃色是花掉的、警示斜紋是超過的、虛線是沒花到或沒記。支出沒記齊一律寫「還看不準」，不寫省多少。
- 今年賺到哪了（[year-goal](plans/2026-12-28-year-goal.md)）：一條捲尺，黃實底＝已經留下、淺黃虛線＝手上的、灰虛線＝還差的（一格是平常一案）、警示斜紋＝年底前還要付的開銷。
- 材料行對帳單（[vendor-monthly-check](plans/2026-12-26-vendor-monthly-check.md)）：像一張紙本帳單，整列可點；底部固定列寫「勾了、帳單、差」，差額用黃底，不用紅色。
- 支出清單（`ExpenseList`）：還沒付的在前，已付依月份分組、只展開最近一個月，6 筆以上可篩選；「標記已付」一點就記今天並可復原；收據是縮圖。
- 師傅請款核對（`ClaimPay`、`ClaimAmountChoice`，[crew-agreed-pay](plans/2026-12-15-crew-agreed-pay.md)）：議定、已付、還剩三個數字放在按鈕上方，發包單有分期 % 時下面寫這筆是哪一期。超過議定時金額先留空，兩個選項一樣重，由設計師選要記多少，不預選也不擋。
- 毛利名稱：照報價成本算的叫「報價毛利」（變更單頁叫「變更單毛利」），施工中的預期叫「預估毛利」，完工後扣已記支出叫「實際毛利」，收付差額叫「現金毛利」。成本沒填完一律寫「最多」並列出缺哪些工種（[margin-wording-match](plans/2026-12-24-margin-wording-match.md)），報價頁另寫「只算填了成本的 N 項」的毛利；單價還沒填時不算毛利。
- 預估毛利（`CaseProfit`，[expected-case-profit](plans/2026-12-23-expected-case-profit.md)）：還有工種不知道成本或材料費時寫「最多」，並用一行列出是哪個工種、缺什麼，不寫成確定的數字。
- 變更單依等誰分組（`lib/changeOrderGroups.ts`，[quote-change-tab](plans/2026-12-24-quote-change-tab.md)）；目前合約用 `ContractNow`，數字只取案件摘要，不另外算。

**丈量**（[measure-from-photo](plans/2026-12-26-measure-from-photo.md)）
- 從「＋」拍照 → 空間 → 拖線 → 完成，停在丈量頁那個空間；自動帶入的結果與「復原」放在底部操作列上方，數字不同時逐條問要留哪個。
- 缺一邊的門窗寫「還缺高度」，用到牆面或踢腳的地方寫「還沒扣」。

**給業主確認的清單**（需求清單、開關插座表、燈具表、室內門表、冷氣配置表、櫃體表；[unsent-list-edits](plans/2026-12-22-unsent-list-edits.md)）
- 業主端一間一段（`ClientListRooms`，[shorter-client-checklists](plans/2026-12-25-shorter-client-checklists.md)）：第一版一間一間看，改版只開有改的；整列可點寫備註，不放每列按鈕；沒打開過的房間在確認鈕上方列名，不擋確認；列印時全部印出。
- 改了還沒傳：狀態寫「有修改還沒傳」，黃框列出改了什麼，固定列一顆「把修改傳給業主」。設計師打開連結時寫明是預覽，不放確認表單。
- 要業主確認的內容都要有不同意的出口：清單是「這份還要改，請設計師修改」，設計提案是「都不要，想再調整」，變更單是「我不同意」，選材是「不喜歡，請設計師再找」，報價是「簽名前先問設計師」，圖面寫明有要改的先不要簽。業主寫了備註時，按鈕要說清楚是照做還是修改，不把備註當成同意（[client-ask-for-change](plans/2026-12-23-client-ask-for-change.md)）。
- 定案總覽（[final-design-summary](plans/2026-12-23-final-design-summary.md)）：新增一種「開工前要定」的內容時，加進 `store/final_design.go` 與進場準備，案件頁不再多一列；[開會前準備單](plans/2026-12-23-meeting-agenda.md)會自動帶到，只要在 `agendaLine` 給它一個業主看得懂的名稱；屬於新的一類時，在 `agendaGroupLabels` 加一組。
- 從長清單挑幾件（`AgendaPicker`，[meeting-topic-picks](plans/2026-12-23-meeting-topic-picks.md)）：整列可點，右側寫「＋ 加入／✓ 要談」，不用意思不清的勾選框；同類放一組可整組加入，超過 5 件先收合並寫出已挑的；位置不因點選而移動。
- 估算類的判斷（燈具表的亮度，[lighting-schedule](plans/2026-12-26-lighting-schedule.md)）：用「大概夠亮／可能偏暗」這種字，數字取整並寫「約」，算法收在「怎麼算的」，缺資料時說要補什麼；只給設計師看。

**給人看的紙**
- 設計定案說明書（[design-handbook](plans/2026-12-28-design-handbook.md)）：左側 26mm 主色書背，標籤欄對齊，主色只用在紙上，畫面控制項維持產品色。
- 勞務報酬單（`components/labor/`，[labor-receipt](plans/2026-12-26-labor-receipt.md)）沿用 `PaperPreview`、`FittedSheet` 與 `usePrintPage`，只用黑白細線；左邊填、右邊預覽，手機上預覽在下面。個資欄一律空白手寫，不問也不存。超商列印說明共用 `PrintAtStore`。
- 貼牆的紙（`components/wall/`，[site-wall-sheet](plans/2026-12-26-site-wall-sheet.md)）：只用黑白、警示帶、大標題與粗框；字級由 `FittedSheet` 取能放進一張 A4 的最大一級，放不下才分頁。單一頁面的 `@page` 用 `usePrintPage` 套用，不寫在共用 CSS（具名 `@page` 會多印空白頁）。
- 確認紀錄的列印版不印師傅姓名與設計師私下的字；畫面上有簽名的列用綠邊加簽名縮圖。

**輸入元件**
- 公分尺寸一律走 `useCmFields`＋`SizeQuestions`（判斷在 `lib/sizeCheck.ts`）：超出常見範圍先問「是不是 180 公分？」，一鍵改正，也能按「沒錯」保留；只有存不進去的值才擋。不要悄悄截成上限。
- 業主多選一（`.selection-option`）：每個選項一張可點的框，選中墨綠框線；不預選，只有一個選項也要業主自己點。沒有照片的選項用 `.text-warning` 說明。
- 要簽名的長文件（工程合約書）：金額、日期與違約金等重點放最上面，條款可收合但預設全部展開；設計師的檢查清單只提醒不擋，並註明業主看不到。
- 手寫簽名（`SignaturePad`）：白底虛線框、高 160px、`touch-action: none`，右上「清除重簽」；簽好後顯示簽名圖（`SignatureImage`），列印一起印出。

**業主連結**
- 進度頁（[progress-page-hero](plans/2026-12-24-progress-page-hero.md)、[progress-page-like-home](plans/2026-12-24-progress-page-like-home.md)）：第一眼是新家照片、標題與一句話，急件最多 2 件；驗收後換成完工頁（[signed-off-client-page](plans/2026-12-25-signed-off-client-page.md)）。沒有合適照片時用一般頁首。封面照片面板分「業主看到的／只有我看到的」，兩者互不影響。
- 週報（[weekly-home-report](plans/2026-12-24-weekly-home-report.md)）：設計師編輯頁與業主看到的用同一個 `WeekPhotos` 與版面，照片滿版橫滑、一句話當標題；付款、缺失與責任不進故事。
- 報價連結（[quote-book](plans/2026-12-24-quote-book.md)）：封面（家的照片，沒有就用主色配大字案名）→ 總額與現在要做什麼 → 錢花在哪裡（小計與明細同一張表，每段一條捲尺）→ 條款、分期、簽名。超過 10 項手機先收合，不含與另計只列一次，集中在總額下方的「不含這些」（虛線框），開場一行可跳過去；版本比較每列右邊寫正負差額，加起來等於總計差額（[included-excluded](plans/2026-12-24-included-excluded.md)）。業主文件列印共用 `styles/print-document.css`、`PrintSignatures`、`usePrintFooter`。
- 提案內容（[portfolio-like-proposal](plans/2026-12-24-portfolio-like-proposal.md)）：業主連結、草稿預覽與提案頁共用 `ProposalBoard`。照片滿版、不加卡片與圓角，配色用滿版色帶（`PaintBand`）；喜歡／不要是照片下方的線條圖示，選了才變實心加文字。看大圖用 `PhotoViewer`，手機返回鍵關閉並回到原位。
- 作品集公開頁（[portfolio-link](plans/2026-12-24-portfolio-link.md)、[portfolio-follow-ups](plans/2026-12-24-portfolio-follow-ups.md)）：沿用提案封面與 `ProposalBoard`，前後對照用 `BeforeAfterCompare`；沒有配對的施工前照片集中在最後一區，不混進空間。
- 分享頁：「aA」與「工作室・文件」同一列。清單底部只有「確認」是實心按鈕，接著是「請設計師修改」，最後是文字按鈕「先問設計師，不退回清單」；能寫備註的列右側標「＋ 備註」。要先看再簽的 PDF，打開前「開啟」是主要按鈕，打開後換成簽名，但不擋簽名。選項卡照片在上、整張可點，選中要有「✓ 已選」。
- 師傅頁只有「先不要做」用整塊黃底，須知與異動用白底。改動超過 8 項時每段先列 3 項，全部打開才出現「知道改了哪裡」。
- 家人意見（[family-choose-together](plans/2026-12-25-family-choose-together.md)）用愛心和稱呼，與決定的單選鈕分開；送出前意見不同用黃底說明，不擋送出。
- 進度頁待辦：急件（`lib/todoGroups.ts`，最多 2 件）在照片上方，其餘在現場照片下方收成一行；新增要業主回覆的事加進 `clientTodoEntries`，會擋住工地的加進 `holdsUpWork`，不另開區塊；只能等設計師的放「等設計師」，不計數（例如正在改版的報價）。在這裡回覆後結果留在原位（`lib/answeredEntries.ts`），不移到最上面。其他新區塊一律用 `ShareFold`，右側寫一行摘要，標題 `id` 就是可以連過來的錨點。姓名用 `useSignerField`，要送出時才問，整頁只問一次；不記得時先帶入案件的業主稱呼。
- 「哪天可以搬進來」（[when-can-i-move-in](plans/2026-12-26-when-can-i-move-in.md)）在「接下來 7 天」下方收成一行，先答搬家日期；設計師的卡片在工班排程「業主到場」下面。推算給業主的日期，預設要設計師看過才顯示。
- 業主文件頁（[client-next-step](plans/2026-12-22-client-next-step.md)）：連到別的文件一律用 `DocumentLink`，回覆完成的訊息後面放 `NextStep`；不要把進度 token 放進網址或文件連結的回應（驗收、點交簽名後除外）。頁內跳轉用 `FoldLink`，`#錨點` 會弄丟「從進度頁來」的狀態。
- 業主待辦的順序只定義在 `lib/clientTodoList.ts`：今天要到場 → 今天到期 → 已過期與 7 天內 → 沒有日期 → 更晚 → 選填回饋。進度連結、下一件、本週進度與案件頁「等業主處理」共用（案件頁把過期、要設計師先延長的報價放最前面）；首頁的設計師工作仍先列逾期（`lib/taskRank.ts`）。
- 報價總計與各期合計不同時，用一行算式說明（`domain/installment_reconciliation.go`），報價頁、報價連結與 Excel 共用，兩者並列的新畫面也要用。
- 業主看得到的板材與櫃子行話，在 `lib/plainTerms.ts` 加一句白話，頁面放 `PlainTerms`；設計師與師傅的畫面不放。
- 業主的期限不寫「逾期」的，分享給其他設計師的案件也不寫（逾期的請款顯示「已請款」或「部分收款」，由後端換掉）：過了寫「請儘快…」或「要先訂貨，麻煩您先選這項」；進度頁只有日期提前才寫原本哪天，選材頁照寫。付款期限照寫。
- 業主看到的請款時間只寫到旬（`roughTime`：「大約 1 月下旬」），不寫確切日期；日期一律來自後端 `EstimateBillingDays`（[client-payment-outlook](plans/2026-12-23-client-payment-outlook.md)），說明只寫一次。
- 狀態標籤用 `ClientStatusBadge`（等您確認／您已確認），設計師頁用 `StatusBadge`（等待業主確認）。

**師傅連結（`.share-page--crew`）**
- 順序與主要動作只定義在 `lib/crewFocus.ts`（[crew-link-priority](plans/2026-12-22-crew-link-priority.md)）：進場資訊 →「先不要做」（`CrewHolds`）→ 這個階段唯一的綠色大按鈕（進場當天先是「開工前先看一眼」，回答後收合）→ 今天施工要看的 → 其餘收合並寫項數。新增內容先選一個位置，不另開區塊；收合時要讓師傅知道的寫在標題右側，要處理的用紅字。
- 缺失訊息用 `shareUrlAt(token, defectsPlace)`，缺失排在進場資訊前（`crewDefectsFirst`）；一般連結順序不變（[crew-defect-link](plans/2026-12-25-crew-defect-link.md)）。
- 設計師改了師傅看過的內容（[crew-content-changes](plans/2026-12-22-crew-content-changes.md)）：師傅看 `CrewContentUpdate`（回報完工後才改的移到最上面），設計師在「傳給師傅」的面板看到（`crewNewsMessage`），完工後看 `CrewDoneChangeNotice`。再多一種會改的內容，加進這幾處，不另開提示。
- 提示字 15px；單據與完工照片 3:4 不裁切（`.photo-grid--whole`）；對帳單未付合計放最上面大字，下面一行寫待核對幾筆、共多少。
- 回報完工或補做後捲到頁面最上面的狀態；補做時改過的內容寫在同一個「設計師請您補做」框裡，不另開一框。
- 「我的行程」最上面是日期過了還沒回報完工的進場，再來是完工後還有事要處理的案件，一行寫完要做什麼；只剩可以請款的、最近完工的各收在一個摺疊區。

**業主與師傅連結共用**
- 頁面開著時內容被改（`ContentChangedNotice`）：同意的按鈕收到 409 `content_changed` 就用 `useReloadWhenChanged` 換成新內容，最上方黃框說明剛才沒有送出並把焦點移過去；打過的姓名與簽名留著，不自動重送。
- 停用的連結（`ClosedLink`）：標題「這個連結已停用」、黃色說明、工作室名稱與聯絡方式；報價、變更單、會議紀錄收回或請款撤回後已重傳時說明有新的一份，但不給新連結。亂打的網址只顯示一行錯誤。

## 視覺設計

- 配色
  - `--ink #1C2B2D` 文字與標題（墨色，帶一點綠）
  - `--paper #F1F3F1` 背景（清水模淺灰）
  - `--surface #FFFFFF` 清單與表單底色
  - `--rule #D3DAD6` 分隔線、框線
  - `--primary #0E5E57` 主要操作（墨綠），白字對比 7.6:1
  - 業主連結與作品集可換成工作室主色（[studio-look](plans/2026-12-24-studio-look.md)）：`lib/studioLook.ts` 算出 `--primary*`、`--cover`、`--on-cover`，對比保證 4.5:1；設計師畫面、師傅連結、警告、完成、捲尺黃與 LINE 綠不變。新的業主畫面用這些變數，不寫死墨綠
  - `--tape #F5B800` 捲尺黃：收款刻度條、需要處理的提示底色與分頁圓點（文字一律用 `--ink`）
  - `--danger #B42318` 逾期、刪除；`--ok #1F7A4D` 已確認／已收款；`--line #06C755` 只用在「傳到 LINE」，按鈕文字用 `--ink`（白字對比只有 2.3:1，不到 WCAG AA）
  - 不做深色模式：主要在戶外強光與列印情境使用，淺色可讀性較好。
- 字體：系統字體（PingFang TC／Noto Sans TC／微軟正黑體），不載入網路字型以免工地 4G 等待。字級 13／14／15／16／18／22／28px（13 狀態標籤與小字、14 次要文字與小按鈕、16 內文、18 區塊標題、22 頁面與分享頁標題、28 大金額與師傅進場前的日期；‹ › ▾ 等圖示字元不在此限）；金額一律 `tabular-nums`、粗體 700；標題 700，內文 400。
- 版面
  - 手機與一般頁面單欄、左對齊、最大寬 640px；寬螢幕的面板（`.sheet`）是置中對話框，看資料的面板可開在內容旁邊、不鎖住頁面（`VisitSheet beside`），有沒存內容的才鎖住；面板換一筆只改查詢參數時標 `data-tab-content`，沒存的內容才會先問；水平留白 16px，垂直間距 8／12／20px 三級。
  - 頁首固定（返回、標題、次要動作）；主要動作固定在畫面底部操作列（拇指區）。
  - 清單用「白底＋分隔線」群組，不再每列一張卡片。
  - 圓角分層：群組 14px、按鈕與輸入框 10px、狀態標籤全圓。
  ```
  ┌ ‹  王先生 信義區住宅          編輯 ┐  固定頁首
  │ 王大明 ☎  ⌖ 地圖                    │
  │ ▓▓▓▓▓▓░░░|░░░|░░░|░░  已收 20%      │  捲尺刻度條
  │ [報價][變更單•][帳務][工地][驗收]   │  固定分頁（最多 5 個）
  │ ─ 清單 ─────────────────────────── │
  └ [      主要動作（依分頁）         ] ┘  固定底部操作列
  ```
- 元件：沿用純 CSS（不改 shadcn/ui + Tailwind）。共用元件 `ActionBar`（底部操作列）、`TapeMeasure`（收款刻度條）、`AppNav`、可收合的明細列編輯器、底部面板（加項目、加入套組、存成套組、工種順序）、`.notice`／`.notice--action`（提示＋一個不換行的小按鈕）。手機寬度的明細表只有品名與金額兩欄，數量寫在品名下（`styles/items-table.css`）。業主連結的單據元件放在 `components/share/`；明細超過一個工種時依工種分段（一、木作工程…）並列小計，與台灣報價單習慣一致，有標空間時可切換成[依空間](plans/2026-12-22-quote-by-space.md)。

## 原則

- 捲尺是唯一的裝飾，也是資訊：只用來表示「量到哪裡了」（金額、進度、完成度、期間），其他地方保持安靜。
- 業主頁像一份文件：清楚的標題、金額與要他做的一件事。設計提案例外，像作品集：第一眼是照片。
