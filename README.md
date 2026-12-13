# 室內設計案件工具

給單一室內設計師使用的手機優先網頁工具，把案件、報價、變更單、請款和施工日誌集中管理。與業主、師傅的溝通仍在 LINE 一對一私訊，工具負責產生確認連結與訊息，設計師直接貼到私訊即可。

## 為什麼做

- 報價原本手寫，追加減與請款容易對不上
- 業主、師傅分散在各自的 LINE 私訊，沒有群組，確認紀錄不好找
- 第一版不開 LINE 官方帳號（官方帳號讀不到私訊，還得請業主和師傅加好友）

## 功能規劃

| 階段 | 功能 | 說明 |
|------|------|------|
| 第一版 | 工作室資料 | 工作室名稱、電話、LINE ID、統編、地址，顯示在業主連結的抬頭與頁尾（含列印）；報價目標毛利率只有設計師看得到；匯款帳號只顯示在未付款的請款通知；同頁可下載全部資料備份（JSON，不含照片檔案，可用 `backend/cmd/restore` 還原到空白資料庫）；設定每日排程後每天自動存一份壓縮備份到照片儲存空間的 `backups/`（保留 30 天，同頁顯示最近自動備份時間並可下載，失敗時顯示原因），超過 30 天沒有手動或自動備份且有新資料時首頁會提醒；自動備份 2 天沒成功或最近一次失敗時首頁也會警示 |
| 第一版 | 案件 | 業主、地址、坪數、預計開工與完工日（業主報價與進度連結會看到；超過還沒驗收會在案件列表提醒；之後調整完工日要寫原因，留下工期調整紀錄，業主進度連結也看得到）、是否需室內裝修許可與許可進度（尚未送審、審查中、已取得施工許可、已取得合格證明；施工中未取得許可、完工待竣工查驗會提醒）、合約與收款摘要；案件待辦（可設今天／明天／下週到期，一鍵加入開工前、完工前常用清單，首頁列出到期與逾期的）；可封存（隱藏、可還原），封存後才能永久刪除；可下載整個案件的資料（JSON）與照片（zip，依類別與日期整理，不含支出收據）留存 |
| 第一版 | 手機報價與項目庫 | 常用工項與單價存成項目庫（報價送出時自動學習，也可手動新增、改價），新案可複製舊案報價，常一起出現的項目可存成報價套組（例如浴室翻新）一次加入，現場用手機快速出報價，可給優惠折讓（抹零），業主用連結確認並手寫簽名；明細依工種分段並列小計；項目可記成本單價（項目庫會記住），報價頁與變更單頁顯示預估毛利，低於目標毛利率（預設 20%，可在工作室資料調整）提醒，成本不會出現在業主連結 |
| 第一版 | 變更單 | 追加減項目與金額，可註明工期增加幾天與請業主幾天內回覆（過期首頁紅字提醒），業主用連結手寫簽名同意（同時看到原報價、同意後的合約金額與延後的完工日，同意後預計完工日自動展延並留紀錄），確認後不可修改；報價或變更單等太久會在首頁提醒；報價、變更單、請款連結會顯示業主第一次開啟的時間（「已讀未確認」），設計師自己預覽不算；開啟次數以「來看幾次」計，同一連結 10 分鐘內重複開啟或重新整理只算一次（減少資料庫寫入），但記錄收款後業主再打開仍會立刻算作「已開啟收據」 |
| 第一版 | 請款 | 依合約分期請款、記錄收款；報價前的丈量費、設計費可另外一筆筆請款，不算進工程合約；業主簽認的變更單自動加到下一期（追減從最後幾期扣）；「收支」頁看本月與上月已收、支出與淨收、已請款未收（含逾期）、合約還沒請款的金額；業主付款後請款連結變成收款收據（大寫金額），收款後可一鍵把收據連結與致謝訊息傳 LINE 給業主（沒請款就直接記收款的也能產生收據連結）；請款按鈕送出中與切換到下一期後 0.8 秒內不能再按，連點也只請一期；還沒記錄收款的請款可「撤回請款」，舊請款連結改顯示「此請款已撤回」，該期回到未請款並記下撤回日期（代墊款撤回後明細仍歸在同一張請款單）；收款少於請款金額時該期變成「部分收款」，帳務顯示「已收 X，尚差 Y」，差額留在「已請款未收」、照樣算付款期限與逾期，可以再記後續收款（每筆收款各自記金額、收款日、付款方式（匯款／現金／支票／其他，預設匯款；舊資料顯示未記錄）、匯款的帳號末五碼（選填）與發票／收據號碼，記錄後可在收款紀錄按「修改」更正付款方式、末五碼與號碼（金額與收款日不能改；記錯時改用「刪除這筆收款」，確認畫面先列出該期已收、狀態、收據連結、月報與 CSV 會怎麼變，可填原因，刪除後重新記錄；刪掉的收款不再算進任何金額與業主連結，只在該期下方收合的「已刪除的收款」留紀錄；業主已確認的結算單包含的收款不能刪；從業主匯款回報確認的收款刪除後，回報回到待確認；已折讓的那期刪除收款後折讓一併取消）；記帳 CSV、月報與本月已收依實際收款日分筆計算，月報與「收支」頁另列本月收款依付款方式（匯款／現金／支票／其他／未記錄）的小計），或按「差額折讓／不再收」結清並記為折讓（結算單另列折讓）；多收時顯示「溢收」；業主的請款連結與款項總覽顯示已付與尚待付款，收據顯示實際收到的金額 |
| 第二階段 | 支出與毛利 | 案件「帳務」分頁記下付給工班、建材行的支出（可拍收據或發票留存），顯示合約、已收、支出與毛利率，各工種報價（含已簽變更單）與預估成本對照實際支出、超支或超過預估成本標紅，並依對象小計；可記成「還沒付」，已付的支出記下實際付款日（預設今天，可改），「收支」頁的本月支出依付款日計算；「收支」頁依對象列出應付款（可一鍵把對帳明細傳 LINE 給師傅，每筆附備註前 20 字方便師傅對照；付款後一次標記已付，可改成實際匯款日）與各案毛利；可匯出某個月所有收款與支出的 CSV（Excel 可開，含收款的發票／收據號碼與付款日，最後兩欄是付款方式與末五碼）交給記帳士；記錄收款時可填發票或收據號碼，之後也能補，號碼會印在業主的收款收據上；只有設計師看得到 |
| 第一版 | 施工日誌 | 每日照片與進度，可一鍵帶入排程上當天進場的工種與師傅當天的完工回報（說明與照片），也能點依工種分組的常用句（如「水電配管完成」「泥作打底」，可自行增刪、換手機也在）快速帶入，可產生給業主看的進度連結，一鍵把本週進度整理成 LINE 訊息；日誌可修改或刪除；新日誌、新變更單與報價沒存的修改會暫存在手機，斷線或誤按返回不會不見；設計師上傳的照片可直接畫圈、箭頭、手寫標註（日誌、變更單、驗收缺失、選材都能用） |
| 第一版 | LINE 對話整理 | 匯入 LINE 匯出的聊天記錄，每天早上用 AI 整理前一天的進度、問題、決議、待辦與可能的追加減，確認後存成日誌、轉成變更單，或把待辦一鍵加到案件待辦 |
| 第二階段 | 驗收缺失 | 點交時逐項記錄缺失與照片，改好打勾；業主用連結看進度，全部改好後在連結上手寫簽名驗收；依工種按「傳給油漆師傅」，有該工種排程就沿用最新那筆的師傅連結（師傅連結多一區「驗收缺失」），沒有就產生只列該工種缺失的連結（師傅名字取通訊錄中有該工種、最近合作的那位），LINE 訊息以師傅名字打招呼；師傅在連結上對單項按「已改善」，附最多 3 張照片與說明，缺失變成「師傅回報已改善，待確認」並出現在首頁近期動態；設計師按「確認已改善」才算改善（業主連結這時才看到已改善，看不到師傅的回報與照片），或按「退回請師傅再修」清掉回報；連結不含業主姓名、電話與金額 |
| 第二階段 | 保固提醒 | 從業主簽認驗收日（或手動填的點交日）起算，到期前 30 天在案件列表提醒回訪，可一鍵傳 LINE 約業主回訪 |
| 第二階段 | 業主待辦 | 業主進度連結最上面列出「待您處理」：待確認報價、待簽變更單（含回覆期限）、已請款未付的工程款與設計費（金額、付款期限、逾期標示）、待確認選材、待確認會議紀錄、缺失都改善後的驗收簽名；每項直接開原本的連結（只沿用設計師已產生的連結，不從業主端新建），沒有待辦時不顯示 |
| 第二階段 | 等業主處理 | 案件頁上方列出業主還沒處理的事（和業主進度連結的「待您處理」同一份）：每項顯示已等幾天、業主是否開過連結與最後開啟時間，逾期的排最前面並標紅，點下去直接到報價、變更單、帳務、選材、會議紀錄或驗收分頁追；沒有時不顯示 |
| 第二階段 | 業主報修 | 驗收後業主可在進度連結拍照報修（位置、狀況、最多 5 張照片），首頁與案件卡片提醒，設計師可一鍵傳給師傅、標記已處理 |
| 第二階段 | 會議紀錄 | 案件「變更單 › 會議紀錄」寫下現場或電話討論的決議，用連結請業主輸入姓名確認，確認後鎖定，首頁顯示業主已確認 |
| 第二階段 | 圖面與合約 | 案件「工地 › 圖面」上傳圖面、合約掃描檔（PDF 或照片），改版時上傳新版本、舊版保留；傳給師傅或業主的連結永遠開最新版，勾選「業主可看」的最新版也列在業主進度連結 |
| 第二階段 | 工班排程 | 排定各工種進場日與師傅（打名字會帶出以前用過的工種和電話，同一位師傅撞期會提醒），一鍵產生給師傅的 LINE 訊息並附上師傅連結（地址、日期、案件的工地須知（可施工時段、電梯停車、管理室電話、門禁，在編輯案件填一次，訊息與師傅連結都會帶上，業主連結不顯示）、注意事項、最新施工圖，師傅輸入名字按「確認可以進場」，改日期後要重新確認；做完可在同一個連結拍照（最多 10 張）回報完工，首頁與排程會顯示；排程上看得到師傅已讀或已確認，連結不含業主姓名與金額）；首頁顯示今明兩天進場的工班（「工班行程」頁可看所有案件兩週內的進場安排），可直接撥打或用 LINE 提醒明天進場的師傅；業主進度連結會以橫條圖顯示整案各工種的施工期間（不含師傅姓名電話） |
| 第二階段 | 選材確認 | 記錄各位置的磁磚、色號、木皮、五金等選材與樣品照片；用連結請業主一次確認全部待確認項目（同一位置、同一項目可給多個選項讓業主挑一個），確認後鎖定不可改，計入已簽認文件與首頁業主回覆；已確認的選材也會出現在業主進度連結 |
| 第二階段 | LINE 官方帳號 | 視第一版使用狀況再決定 |
| 第二階段 | 週報帶業主待辦 | 「本週進度傳 LINE 給業主」在業主有待確認的報價、變更單、待付款項、選材、會議紀錄或驗收簽名時，訊息會列出「待您處理（N 項）」（最多 5 行，多的寫「…等 N 項」）並附上業主進度連結（沿用既有連結，沒有才建立）；設計師端也可用 `GET /api/cases/{id}/client-todos` 取得與進度連結相同的待辦清單 |
| 第二階段 | 師傅要求改期 | 師傅在進場連結按「無法如期進場」，填可以進場的新日期（完成日不填就照原本天數）和原因（300 字內）；送出後原本的確認會取消，排程列顯示「師傅要求改期」與原因，首頁「今明兩天進場」與「業主與師傅最近的回覆」也會提醒；設計師可一鍵「改成師傅提的日期」（師傅要重新確認）或「維持原日期」；只保留最新一次需求，回報完工後不能再改期 |
| 第二階段 | 保固保留款 | 帳務分頁可把尚未請款的工程款設成「保留款」並選驗收後 1–24 個月；業主簽認驗收前顯示「驗收後 N 個月可請款」，驗收後顯示可請款日期，到期當天起首頁案件卡片與「收支」頁提醒「保留款可以請款了」；照常算在合約金額與「合約還沒請款」，請款後提醒消失；調整付款節點時同名的期數保留設定 |
| 第二階段 | 照進度請款 | 帳務分頁每期尚未請款的工程款可「設定請款時機」：某工種進場、某工種完工（從本案師傅排程的工種選）或驗收完成，也可不設定；條件為該工種最早一筆排程的開工日已到（台北日期，不需師傅確認，以該開工日為準）、該工種所有排程都回報完工（以最後一筆完工日為準）或業主簽認驗收；達成且還沒請款時，帳務分頁上方顯示「可以請款：期別（工種完工 M/D）」並可直接請款，首頁案件卡片提醒「可以請款」；「收支」頁「可以請款」區列出所有案件已達條件未請款的期別（案件、期別、金額、達成日與條件、合計），點了到該案帳務請款；訂閱行事曆在達成日加一筆全天「可以請款｜案件 期別 金額」；現金流預估把它算成今天請款、7 天後收（估計），不再依工期平均推算；請款後這三處都消失；請款後不能再改；保留款不能設請款時機（設成保留款會清掉原本的時機）；調整付款節點時同名的期數保留設定；業主與師傅連結都看不到 |
| 第二階段 | 業主保固卡 | 驗收後進度連結最上方顯示保固卡：起算日、到期日、保固月數、剩餘天數（到期前 30 天標「即將到期」，過期標「已過保固」）、本案施作工種，一鍵開啟報修表單並列出設計師電話與 LINE ID |
| 第二階段 | 收支月報 | 「收支」頁可開某個月的月報（`/money/report?month=YYYY-MM`，預設台北時間的本月）：工作室抬頭、本月收款（含發票／收據號碼）、本月付出的支出（依付款日，依對象與工種小計）、本月發生但月底前未付的支出、淨收、各案本月現金毛利、月底的已請款未收（含逾期）與到期保留款；版面可直接用瀏覽器「列印／儲存為 PDF」（A4）交給記帳士；只有設計師看得到 |
| 第二階段 | 分項保固 | 編輯案件的「保固」區可逐項設定各工種保固月數與說明（例如防水 60 個月、油漆 12 個月），一鍵「帶入常用保固」（防水 60、水電 24、系統櫃 24、木作 12、油漆 12 個月）；業主保固卡逐項列出到期日與剩餘天數，沒列到的工程以案件保固月數列為「其他工程」；到期提醒仍以案件保固月數為準 |
| 第二階段 | 保養與使用須知 | 工作室資料 →「編輯保養須知」維護各工種的保養重點（預設防水/浴室、水電、系統櫃、木作、油漆、地板、泥作/磁磚、鋁窗，可修改、刪除、新增或恢復預設）；業主驗收後，進度連結只列出本案工種（取自分項保固與排程，工種名稱含關鍵字即符合）的須知，每個工種預設收合；師傅連結不顯示；全部資料備份包含保養須知 |
| 第二階段 | 訂閱行事曆 | 工作室資料頁產生私密 `.ics` 訂閱網址，iPhone／Google 日曆自動同步師傅排程、預計開工與完工、請款到期（請款後 7 天）、保留款到期、照進度可以請款（條件達成日，請款後消失）、保固回訪（到期前 30 天）與有期限的待辦（過去 60 天到未來一年）；網址外流可重設或停止，舊網址立即失效。產生好的行事曆在伺服器記憶體快取 15 分鐘（附 ETag，沒變就回 304），快取命中時不查資料庫；任何會改資料的寫入（設計師操作或師傅確認、完工、改期；登入、登出與前端錯誤回報除外）都會讓快取立刻失效 |
| 第一版 | 工地網路不穩 | 離線時頁面上方顯示提示；照片逐張顯示上傳中／等待重試／上傳失敗，網路中斷或伺服器暫時錯誤會自動重試（2、5、15 秒後），恢復連線後自動續傳，也可手動重試或移除；照片還沒傳完或失敗時不能儲存表單，避免照片默默遺失；連線失敗時顯示「網路不穩，請稍後再試」。不會自動排隊送出表單資料 |
| 第二階段 | 業主想調整 | 驗收前業主可在進度連結提出想追加或修改的地方（位置、說明 500 字內、最多 5 張照片），首頁最近回覆與案件卡片提醒；設計師在「變更單」分頁一鍵轉成變更單草稿（帶入說明與照片）或填回覆不處理，業主在進度連結看到已收到／已轉變更單（送出後附連結）／設計師回覆 |
| 第二階段 | 完工結算單 | 帳務分頁「工程款」旁的「結算單」列出：最新已確認報價（小計、折扣、合約金額）、每張已簽認變更單的追加減與合計、結算工程總價、已收工程款（收款日、發票／收據號碼）、尚餘金額（保留款另列，日後再收）與本次應付尾款，設計費另計不混入工程款；產生連結傳給業主核對，業主填姓名並手寫簽名確認後內容鎖定成快照；之後金額或收款紀錄有變動時設計師端顯示「結算單已變動，需重新確認」並可產生新版（舊連結標示為舊版）；業主確認前有變動則先「更新結算單」、同一連結不能確認舊數字；不顯示成本與毛利，可列印成 PDF |
| 第二階段 | 付款通知師傅 | 付款給師傅後（「收支」頁一次標記已付，或案件帳務單筆標記已付）立刻可一鍵把付款通知傳 LINE 給師傅：案件、工種、金額、付款日，超過 8 筆只列前 8 筆再寫「…等 N 筆」；「收支」頁「最近已付」與師傅通訊錄的付款紀錄可重傳 30 天內的付款通知（依對象與付款日分批）；只是純文字，不含連結，也不會列出其他人的款項 |
| 第二階段 | 代墊款 | 記支出時可勾「代墊」（幫業主買的家電、業主自選材料）：不算進成本、毛利與各工種預算；帳務分頁「代墊款」勾選還沒請款的代墊、一鍵建立「代墊款」請款（和工程款、設計費分開，不影響合約金額），請款連結逐筆列出日期、對象、備註與金額（不含收據照片），收款與收據照舊；已請款的代墊不能改金額或刪除，刪掉那筆代墊款請款（未收款前）即可重選；結算單另列代墊款合計、已收與尚餘；「收支」頁提醒各案還沒請的代墊，待收款與已收標示代墊；月報列出其中代墊收回與代墊支出，記帳 CSV 的類型寫「代墊款收回」「代墊支出」 |
| 第二階段 | 搜尋所有紀錄 | 底部導覽「搜尋」（或首頁案件搜尋下方的連結）可一次搜尋所有案件（含已封存）的案件資料（案名、業主、電話不分格式、地址、備註）、施工日誌、報價項目（名稱、品牌型號、備註、工種；只找各案最新一版與最新已確認版，顯示第幾版與是否已確認，點開到報價單）、變更單（含明細項目名稱）、選材（位置、項目、選項、備註與狀態，點開到選材分頁）、待辦、會議紀錄、業主想調整、驗收缺失、報修、支出（付款對象、備註、工種；顯示金額，點開到該案帳務的支出；付款對象若是通訊錄師傅的名字或別名，搜師傅名字或任一別名都找得到）與師傅通訊錄；空白分開的關鍵字要全部出現，案件的案名、業主姓名、地址或電話也算數（如「王公館 浴室」「林小姐 天花」，但至少一個關鍵字要出現在該筆紀錄本身），每個關鍵字會連同常見同義詞一起找（如漏水／滲水／漏雨、磁磚／瓷磚、冷氣／空調、浴室／衛浴／廁所，共 18 組，清單在 `backend/internal/store/search_synonyms.go`），結果上方顯示「也找了：滲水、漏雨」，結果依類型分組、每類最多 20 筆（新的在前），標出符合的字並附前後文，點一下開到對應的頁面；只有設計師看得到 |
| 第二階段 | 師傅看前後工種 | 師傅進場連結多一塊「本案工程進度」：列出同一案件前後 30 天內其他工種的工種名稱、施工日期與狀態（已完工／進行中／已確認進場／未確認／過了完工日還沒回報的「未回報完工」），自己的工程標示「你的工程」，並在最上面提示「前一個工種：水電 12/10～12/12 已完工」；不顯示其他師傅的姓名、電話、備註與金額，也不會出現其他案件 |
| 第二階段 | 通知下一個工種進場 | 師傅回報完工後，首頁「業主與師傅最近的回覆」那則與工班排程那一列出現「通知下一個工種：木作」：同一案件中進場日在這個工種排定完成日當天或之後（且完成日更晚）、還沒回報完工的最早一個工種（同一天開始取完成日較早者），一鍵產生該師傅的進場連結與 LINE 訊息「阿明您好，王宅的水電已完工（12/10），您的木作可以照 12/12 進場，詳情與施工圖請看連結：…」；沒有下一個工種就不顯示 |
| 第二階段 | 師傅看施工項目 | 師傅進場連結多一塊「施工項目」：列出業主確認的最新版報價，以及業主已同意的變更單裡，工種與這次排程相同（去掉前後空白後完全相同）的項目品名、規格、數量與單位、備註；報價項目在前，變更單項目依編號分組標「變更單 #1 標題」，減項標「減項」並顯示數量；完全不含單價、成本、金額與總計；還沒有確認的報價就不顯示，確認報價裡沒有這個工種時提示去問設計師 |
| 第二階段 | 師傅完工勾選施工項目 | 師傅回報完工時，施工項目（不含減項）預設全部打勾，沒做完的取消勾選；設計師在案件排程那一列看到「完工回報：N 項未完成」與品名（變更單項目標編號），首頁近期動態標題顯示「水電完工（N 項未完成）」，全部做完就不多顯示；回報時會記下當時的品名，之後報價改版也不影響；施工項目在師傅開頁面後有變動時會請師傅重新整理再回報 |
| 第二階段 | 師傅補完回報 | 完工時有未完成項目，師傅連結出現「補完回報」：勾選已補完的項目、可加照片（與完工照片合計最多 10 張）與說明後送出，未完成清單隨之縮短，清空後師傅與設計師兩邊都不再多顯示；首頁近期動態顯示「水電補完 N 項」（完工那筆的「N 項未完成」也跟著更新）；設計師也可在排程那一列對單一項目按「改為已完成」（不列入近期動態） |
| 第二階段 | 師傅叫料與準備事項 | 師傅在進場連結收合區「叫料／要準備的東西」回報缺料或要業主、設計師先準備的事：快選（材料不夠、需要業主確認、需要先清場、需要先送料）加品名（100 字內）、數量（選填）、需要日期（今天／明天／後天快選或選日期，選填）與 1 張照片（選填）；每個連結待處理最多 20 筆；師傅只看得到自己這筆排程的需求、狀態與設計師回覆，業主連結完全看不到；設計師在案件頁上方「師傅要的東西」標記已處理（可附 200 字內回覆，會顯示在師傅連結）、改回待處理，按「LINE 回覆師傅」產生「阿明師傅您好，您要的「PVC 管（20 支）」：明天早上送到…」並附師傅連結；首頁案件卡片提醒「師傅要的東西 N 項」，待處理的需求出現在「業主與師傅最近的回覆」；全部備份、還原與單案匯出都包含；不做叫貨與成本 |
| 第二階段 | 現金流預估 | 「收支」頁「未來 60 天現金流」（`/money/cash-flow`，`GET /api/cash-flow?days=60`）：依台北時間週一到週日分週列出預計收付與週末結餘，結餘轉負的週標紅並提醒；**確定**＝已請款未收（請款後 7 天，逾期算本週）、到期保留款、記了還沒付的支出（算本週）；**估計**＝有預計開工／完工日的案件，還沒請款的工程期款依順序平均排在工期內、請款後 7 天收（不含保固金；已達請款條件的期別改算今天請款、7 天後收，沒有工期日期也算），以及報價有成本單價的工種，扣掉已記支出後依工班排程天數分配、在排程結束日付；可切「只看確定」；可填目前帳上現金（只存在這支手機）；另列沒有日期可推算的未請款金額與沒有成本資料的排程筆數 |
| 第二階段 | 業主款項總覽 | 業主進度連結的「款項」卡片取代原本的付款進度與設計費列表：最上面是已付合計與還要付合計；工程款列出合約與追加減後總額（和結算單同一套算法）、已付、還要付（未到期的保留款另列、不算進還要付），以及每期名稱、金額與狀態（未請款、已請款與付款期限、已逾期、已付日期與收據號碼，保留款顯示保固期滿日）；設計費、代墊款各自列總額、已付、還要付；已請款或逾期的款項直接開原本的請款連結（只沿用已產生的連結）；代墊款只顯示已請款的請款單，不列明細、成本或毛利 |
| 第二階段 | 師傅對帳單 | 師傅通訊錄的師傅頁「師傅對帳單」可產生私密連結，一鍵附說明傳 LINE 給師傅；師傅打開看到工作室名稱與電話、各案（只有案名）付給他的每筆款項：支出日期、工種與備註、金額、已付（付款日）或未付，以及各案與全部的已付合計、未付合計；只列付款對象與通訊錄名字或別名完全相同的支出（代墊款也算），之後新增或標記已付會自動更新；不顯示地址、業主、報價、成本、收據照片或其他人的款項；可重新產生（舊連結失效）或停用，刪除師傅也會讓連結失效；師傅頁顯示「師傅 M/D HH:mm 看過」（10 分鐘內重複開只算一次，設計師預覽不算，換新連結重新計算）；師傅可回覆「對帳無誤」或「有疑問」（必填說明，300 字內）並留名字，回覆會記下當時的已付、未付合計，對帳單與師傅頁顯示最新一筆，首頁「業主與師傅最近的回覆」列出並連到師傅頁，換新連結不清除回覆紀錄（每位師傅保留最近 50 筆） |
| 第二階段 | 師傅別名與付款對象對照 | 通訊錄師傅可設別名（最多 10 個，例如「阿明」也叫「水電阿明」），名字與別名在所有師傅之間不能重複；付款對象等於名字或任一別名（完全相同）的支出都算這位師傅：師傅頁付款紀錄、最近付款、對帳單、「收支」應付款連結，排程也用別名對到師傅；師傅頁列出「支出裡有這些付款對象可能是他」（還沒對到任何師傅、且與名字或別名互相包含的付款對象與筆數），一鍵「設為別名」；對帳單沒有任何款項時顯示「這張對帳單目前沒有款項」，要按「仍要傳對帳單」才能產生或傳連結；通訊錄「匯入師傅」除了從排程匯入，也列出支出裡還沒在通訊錄的付款對象（筆數與工種）可逐一「加入」；首頁與「收支」頁有「師傅通訊錄」入口，「收支」應付款的付款對象連到對應師傅，沒有就可「加入通訊錄」；記支出時「付給誰」也建議通訊錄名字與別名，輸入的付款對象跟某一位師傅的名字或別名互相包含（至少 2 個字、只對到一位）但不完全相同時，提示「是不是阿明？」，可一鍵「改成阿明」或把輸入的名字設為他的別名；傳給師傅的 LINE 訊息（進場通知、下一個工種可進場、改期回覆、對帳單、應付明細、付款通知）與對帳單頁一律用同一套稱呼：名字後加「師傅您好」，名字已帶「師傅」或是行號公司（行、公司、工程、工作室等）只加「您好」，沒有名字或名字含空白符號時用「師傅您好」（應付明細與付款通知仍用「您好」） |
| 第二階段 | 分享給其他設計師 | 案件編輯頁「分享給其他設計師」產生唯讀連結給同事或合作設計師，不用登入就能看整個案件：業主資料、合約與收款、支出與收據照片、毛利、每版報價與變更單（含成本與估計毛利）、請款、排程、施工日誌、選材、驗收缺失、會議紀錄與最新版圖面；連結不能做任何修改（所有寫入都回 403），也不含業主的確認連結與簽名圖檔；可「重新產生連結」（舊連結立即失效）或「停用連結」 |
| 第二階段 | 現場丈量 | 報價分頁「丈量尺寸」逐一記下各空間長、寬（公分）、選填天花高與備註，快選客廳、餐廳、主臥、次臥、廚房、浴室、陽台、玄關；即時算出坪數（m² ÷ 3.3058）、m²、周長（台尺 30.3 cm）與牆面積（有天花高才算），都取小數一位；報價編輯展開項目時可「帶入丈量」，依單位帶坪數（坪）、周長（尺）或面積與牆面（m²），其他單位列出全部選項並改成對應單位，數量取小數一位；只有設計師看得到，不出現在任何分享連結；包含在全部備份與案件資料下載，複製舊案報價不會帶丈量 |

研究背景（台灣與國外設計師流程、法規、常見糾紛、LINE 能力、競品）：[設計師流程研究文件](https://claude.ai/artifact/4ZfgYZWpAUc7pWCD5u1cq5)

## 技術架構

| 部分 | 技術 | 目錄 |
|------|------|------|
| 後端 | Go，HTTP/JSON API | `backend/` |
| 前端 | React + TypeScript + Vite | `frontend/` |
| 文件 | Markdown | `docs/`（索引見 [docs/README.md](docs/README.md)） |

安裝、執行、測試等指令見 [AGENTS.md](AGENTS.md) 的 Commands 表。端對端測試（`frontend/e2e/`）用 Playwright 在手機尺寸畫面上，透過真的 Go 後端與 PostgreSQL 跑一遍「登入→項目庫→建案→報價→業主簽名確認→設定付款節點並請款→業主連結看到應付金額→編輯案件」，並要求過程中沒有任何 API 回 4xx/5xx；本機執行 `cd frontend && E2E_DATABASE_URL=<可丟棄的資料庫> npm run e2e`。

## 部署與設定

後端是單一執行檔，資料存在 PostgreSQL，照片存在 Google Cloud Storage（本機開發時存在資料夾）。

| 環境變數 | 預設 | 說明 |
|----------|------|------|
| `DATABASE_URL` | （必填） | PostgreSQL 連線字串 |
| `DESIGNER_PASSWORD` | （無） | 設計師登入密碼，沒設定就無法登入 |
| `PHOTO_BUCKET` | （無） | Cloud Storage bucket 名稱；沒設定時照片存在 `DATA_DIR/uploads` |
| `DATA_DIR` | `./data` | 本機照片資料夾的上層目錄 |
| `ADDR` / `PORT` | `:8080` | 監聽位址（Cloud Run 會自動給 `PORT`） |
| `COOKIE_SECURE` | `false` | 走 HTTPS 時設為 `true` |
| `STATIC_DIR` | （無） | 指向 `frontend/dist`，由後端直接提供前端頁面（文字檔自動 gzip；`assets/` 雜湊檔快取一年，其餘每次重新驗證） |
| `GEMINI_API_KEY` | （無） | Google Gemini API 金鑰（免費層）；有設定時 LINE 對話整理優先用 Gemini |
| `ANTHROPIC_API_KEY` | （無） | Claude API 金鑰（付費）；沒設 Gemini 時才用。兩個都沒設時只依時間列出訊息，不用 AI |
| `DIGEST_MODEL` | Gemini：`gemini-3.5-flash-lite`；Claude：`claude-haiku-5-5` | LINE 對話整理用的模型 |
| `PHOTO_PREFIX` | （無） | 照片物件名稱前綴；測試站用 `dev/`，和正式照片分開 |
| `SITE_LABEL` | （無） | 有設定時每頁頂端顯示提示條、分頁標題加上標記（測試站用「測試站」） |
| `JOB_TOKEN` | （無） | 每日排程呼叫 `/api/jobs/daily-digest`、`/api/jobs/daily-backup` 用的密語；沒設定時排程 API 關閉 |

本機開發指令見 [AGENTS.md](AGENTS.md)。也可以用根目錄的 `Dockerfile` 建置映像：`docker build -t interior-design .`。

### 正式上線（免費方案）

| 部分 | 服務 | 免費額度 |
|------|------|----------|
| 網站與 API | Google Cloud Run（`us-central1`） | 每月 200 萬次請求、18 萬 vCPU 秒，閒置時不計費 |
| 資料庫 | [Neon](https://neon.com) PostgreSQL（AWS US East 2） | 每個專案 1GB、每月 100 CU 小時，免綁卡 |
| 照片 | Google Cloud Storage（`us-central1`） | 5GB |
| 映像檔 | Artifact Registry（`us-central1`） | 0.5GB，只保留最新 3 版 |

全部放在美國機房是為了吃免費額度，從台灣連線每次操作大約多 0.2 秒。Google Cloud 一定要綁卡才能開通，正常用量不會產生費用，建議設定預算提醒。Cloud Run 閒置時會關機，隔一段時間第一次打開會慢 1～2 秒。

分支：每個變更開自己的分支、PR 到 `develop`，在本機跑完整檢查、GitHub CI 也通過後由 AI 合併（會自動部署到測試站）。要上線時跟 AI 說「上線」或「發布」，AI 會開一個「發布 PR」到 `main`，來源是從 `develop` 切出的暫時分支 `release/<日期>`（不直接用 `develop`：repo 開了「合併後自動刪除來源分支」，用 `develop` 當來源容易被刪掉；repo 公開後 `protect-develop` ruleset 也會擋下刪除）。發布 PR 列出尚未上線的變更，由擁有者審查後用「Create a merge commit」合併（不要 squash），合併後自動刪掉的只有 `release/*`。`main` 有新 commit 且 CI 通過後，`.github/workflows/deploy.yml` 會自動部署；也可以在 Actions → Deploy → Run workflow 手動執行。GitHub secrets 沒設齊時會自動跳過部署。

`develop` 有新 commit 時，`.github/workflows/deploy-dev.yml` 直接部署到測試站（見下方「測試站」）。repo 自 2026-12-11 起公開，Actions 不限分鐘數，所以每個 PR（功能 PR 到 `develop`、發布 PR 到 `main`）都跑完整 CI（後端、前端、端對端測試、漏洞掃描、workflow 檢查、Docker 建置），只改文件的 PR 不跑；PR 合併進 `main` 後只再跑後端與前端檢查，通過才部署正式站。需要時可在 Actions → CI → Run workflow 手動跑任一分支。

套件更新：`.github/dependabot.yml` 讓 Dependabot 每週一 09:00（台北時間）對 `develop` 開更新 PR，涵蓋 Go 模組、npm、`Dockerfile` 基底映像與 GitHub Actions；各類的 minor/patch 合成一個 PR，每類最多同時 3 個。Go 與 Node 的大版本（`golang:1.26-alpine`、`node:24-alpine`）要連同 `go.mod`、`ci.yml`、golangci-lint 一起手動升級，所以 Dependabot 不提。後端測試 `internal/repocheck` 會檢查 `go.mod`（`go`、`toolchain`）、`Dockerfile`、`ci.yml` 與 `AGENTS.md` 寫的 Go 小版本和 golangci-lint 版本一致，也檢查 `Dockerfile` 的 `node:<N>-alpine` 與各 workflow 的 `node-version` 大版本一致，漏改一處 CI 就會失敗；CI 的 `workflows` job 用 actionlint 檢查 `.github/workflows/`、用 zizmor 做 GitHub Actions 安全檢查（設定在 `.github/zizmor.yml`），並用 check-jsonschema 檢查 `dependabot.yml`。Dependabot 對新版本有 7 天冷卻期，避開剛發布就被撤回或遭植入惡意程式的版本。這些 PR 的標題是英文 `chore(deps): ...`，不受中文 commit 標題規則限制；CI 通過後由 AI 合併。

repo 保護與安全設定（repo 公開後才生效）：

| 設定 | 作用 |
|------|------|
| Ruleset `protect-develop` | 禁止刪除 `develop`、禁止 force push |
| Ruleset `protect-main` | 禁止刪除與 force push；只能透過 PR 合併，且 `backend`、`frontend` 檢查要通過 |
| Fork PR 核准 | 外部人士從 fork 開的 PR 要你核准後才會跑 Actions，避免別人用你的 CI 跑惡意程式 |
| CodeQL、Secret scanning、Dependabot alerts | 自動掃程式碼弱點、不小心提交的金鑰、有漏洞的套件；有警示時 AI 會當成待修的問題處理 |

`.gitignore` 排除本機資料目錄 `data/`、`.env`、本機資料庫檔、匯出的 zip 與 CSV，避免把測試照片或金鑰提交進公開 repo。

第一次上線的設定（只做一次）：

1. **Neon**：到 [neon.com](https://console.neon.tech/signup) 註冊，建立專案（Region 選 AWS US East 2 (Ohio)，Postgres 版本用預設），在 Connect 視窗複製連線字串（`postgresql://...?sslmode=require`）。
2. **Google Cloud**：到 [console.cloud.google.com](https://console.cloud.google.com) 建立新專案並綁定帳單帳戶（Billing），記下專案 ID。
3. 在 Google Cloud 控制台右上角開啟 Cloud Shell，把第一行的專案 ID 換成自己的，整段貼上執行：

   ```bash
   export PROJECT_ID=你的專案ID
   gcloud config set project "$PROJECT_ID"
   gcloud services enable run.googleapis.com artifactregistry.googleapis.com iam.googleapis.com storage.googleapis.com
   gcloud artifacts repositories create app --repository-format=docker --location=us-central1
   printf '%s' '[{"name":"keep-recent","action":{"type":"Keep"},"mostRecentVersions":{"keepCount":3}},{"name":"delete-old","action":{"type":"Delete"},"condition":{"tagState":"any"}}]' > policy.json
   gcloud artifacts repositories set-cleanup-policies app --location=us-central1 --policy=policy.json --no-dry-run
   gcloud storage buckets create "gs://$PROJECT_ID-photos" --location=us-central1 --uniform-bucket-level-access --public-access-prevention
   gcloud iam service-accounts create app-runtime --display-name="Interior design app"
   gcloud iam service-accounts create github-deploy --display-name="GitHub deploy"
   gcloud storage buckets add-iam-policy-binding "gs://$PROJECT_ID-photos" --member="serviceAccount:app-runtime@$PROJECT_ID.iam.gserviceaccount.com" --role=roles/storage.objectAdmin
   for role in roles/run.admin roles/artifactregistry.writer; do
     gcloud projects add-iam-policy-binding "$PROJECT_ID" --member="serviceAccount:github-deploy@$PROJECT_ID.iam.gserviceaccount.com" --role="$role" --condition=None
   done
   gcloud iam service-accounts add-iam-policy-binding "app-runtime@$PROJECT_ID.iam.gserviceaccount.com" --member="serviceAccount:github-deploy@$PROJECT_ID.iam.gserviceaccount.com" --role=roles/iam.serviceAccountUser
   gcloud iam service-accounts keys create key.json --iam-account="github-deploy@$PROJECT_ID.iam.gserviceaccount.com"
   base64 -w0 key.json; echo
   rm key.json
   ```

4. 到 GitHub repo 的 Settings → Secrets and variables → Actions，新增四個 repository secret：
   - `GCP_PROJECT_ID`：專案 ID
   - `GCP_SA_KEY`：上一步最後印出的那一長串英數字（一整行，從頭複製到尾，不要包含指令提示字元）
   - `DATABASE_URL`：Neon 的連線字串
   - `DESIGNER_PASSWORD`：設計師登入密碼（建議 12 字以上）
5. 到 Actions → Deploy → Run workflow，跑完後在該次執行的 Summary 會看到網址（`https://interior-design-....run.app`）。

要改密碼：更新 `DESIGNER_PASSWORD` secret，再手動執行一次 Deploy。

要重新產生部署金鑰（例如 `GCP_SA_KEY` 貼錯）：在 Cloud Shell 執行下面三行，把印出的一整行貼到 `GCP_SA_KEY`。

```bash
gcloud iam service-accounts keys create key.json --iam-account="github-deploy@$(gcloud config get-value project).iam.gserviceaccount.com"
base64 -w0 key.json; echo
rm key.json
```

備份：Neon 免費方案可還原到 1 天內任一時間點；要自己留一份，可在電腦上執行 `pg_dump "<DATABASE_URL>" > backup.sql`。照片在 Cloud Storage，可用 `gcloud storage cp -r gs://<專案ID>-photos ./photos` 下載。

每日自動備份：

- 內容和「下載全部資料備份」相同，gzip 壓縮後存到照片的儲存空間（`PHOTO_BUCKET`，沒設時 `DATA_DIR/uploads`）的 `backups/interior-design-backup-YYYYMMDD.json.gz`（台灣日期，同一天重跑會覆蓋），每次執行後刪除 30 天以前的檔案。照片、文件、分享連結的網址都讀不到 `backups/` 底下的檔案；只有登入後在「工作室資料」按「下載最近的自動備份」能下載。
- 觸發：`POST /api/jobs/daily-digest`（LINE 每日整理的排程）會先做備份；沒有設定那個排程的話，另建一個只呼叫 `POST /api/jobs/daily-backup` 的排程（同樣帶 `X-Job-Token`）。兩個都設也沒關係，同一天只留一份。
- 免費額度估算：壓縮後一個案件約 3～40 KB（簽名圖、LINE 對話占最多），50 個案件約 0.2～2 MB，30 份約 6～60 MB；Cloud Storage 免費層（US 區域）5 GB、每月 5,000 次寫入，每天 1 次寫入、1 次刪除遠低於額度。
- 還沒設定 LINE 每日整理的排程時，在 Cloud Shell 執行（`JOB_TOKEN` 換成 GitHub secret 的值；Cloud Scheduler 每個帳單帳戶每月 3 個工作免費）：

  ```bash
  export JOB_TOKEN=GitHub_secret_JOB_TOKEN的值
  URL=$(gcloud run services describe interior-design --region us-central1 --format 'value(status.url)')
  gcloud services enable cloudscheduler.googleapis.com
  gcloud scheduler jobs create http daily-backup \
    --location=us-central1 \
    --schedule="0 3 * * *" --time-zone="Asia/Taipei" \
    --uri="$URL/api/jobs/daily-backup" --http-method=POST \
    --headers="X-Job-Token=$JOB_TOKEN" \
    --attempt-deadline=300s
  gcloud scheduler jobs run daily-backup --location=us-central1
  ```

- 失敗警示：每次失敗都記下時間與錯誤摘要（`auto_backup_failures`，只留最近一次，網址中的帳密會遮掉），並寫一行 `severity=ERROR`、`event=auto_backup_failed` 的結構化 log，可在 Cloud Logging 用 `jsonPayload.event="auto_backup_failed"` 篩選或建立通知。自動備份成功過之後，若台灣日期已 2 天沒有成功（例如排程被停掉）或最近一次執行失敗，首頁會顯示「自動備份已經 N 天沒有成功」警示並連到「工作室資料」，該頁顯示最近一次失敗的原因；從沒設定排程的安裝不會被提醒。
- 自動備份檔可直接還原：`go run ./cmd/restore --dry-run interior-design-backup-YYYYMMDD.json.gz`（還原工具會自動解壓縮）。

從「下載全部資料備份」的 JSON 還原（`backend/cmd/restore`）：

- 備份涵蓋：`tables` 區塊是資料庫每張資料表的完整內容（保留 id 與關聯、分享連結 token、簽名圖、LINE 對話等），另附給人看的整理版（工作室、項目庫、各案件）。不含：登入狀態（`sessions`）、登入失敗紀錄（`login_failures`）、自動備份清單與失敗紀錄（`auto_backups`、`auto_backup_failures`），以及照片與文件「檔案本身」；照片／文件只有紀錄，檔案要另外保留 bucket 或 `DATA_DIR/uploads`（用同一個 `PHOTO_BUCKET`／`PHOTO_PREFIX` 就能接回）。
- 只能還原到空白資料庫（已有任何資料就拒絕，預設的日誌常用片語除外），整個還原在同一個交易內，完成後把 id 序號接續到最大值。
- 先檢查：`cd backend && go run ./cmd/restore --dry-run backup.json`（沒設 `DATABASE_URL` 只檢查檔案；有設則在交易內試還原後復原）。
- 還原：`DATABASE_URL=<新的空白資料庫> go run ./cmd/restore backup.json`，結束會列出各資料表筆數。舊版備份檔（沒有 `tables`）無法還原，請重新下載。

### 測試站（`develop`）

測試站是第二個 Cloud Run 服務 `interior-design-dev`，跑 `develop` 分支最新的版本，可以在手機上直接操作還沒上線的功能。每頁頂端有橘色「測試站」提示條。

| 部分 | 和正式站的差別 |
|------|----------------|
| 資料庫 | 同一個 Neon 專案裡另開的資料庫（`DEV_DATABASE_URL`），共用運算額度，不會碰到正式資料；和正式站一樣是同一組 secret 就拒絕部署 |
| 照片 | 同一個 bucket 的 `dev/` 資料夾 |
| 映像檔 | Artifact Registry 的 `server-dev`，和正式站一樣只留最新 3 版 |
| 登入密碼 | 預設和正式站相同；想分開就另設 `DEV_DESIGNER_PASSWORD` |
| AI 整理 | 只用免費的 `GEMINI_API_KEY`，不帶 Claude 金鑰與排程密語 |

設定（只做一次，正式站設定好之後）：

1. 到 [Neon 控制台](https://console.neon.tech) → 你的專案 → Branches → 主分支（`main` / `production`）→ Roles & Databases 分頁 → Add database，名稱填 `interior_dev`，Owner 選預設角色（`neondb_owner`）。
2. 按右上 Connect，Database 下拉選 `interior_dev`，複製連線字串（結尾應該是 `/interior_dev?sslmode=require...`）。
3. 到 GitHub repo 的 Settings → Secrets and variables → Actions，新增 repository secret `DEV_DATABASE_URL`，貼上第 2 步的字串。
4. 到 Actions → Deploy dev → Run workflow（Branch 選 `develop`），或等下一次 `develop` 有新 commit。跑完在該次執行的 Summary 看網址（`https://interior-design-dev-....run.app`）。

資料表會在第一次啟動時自動建立，測試站一開始是空的。沒設 `DEV_DATABASE_URL` 時跳過部署。

### LINE 對話每日整理（選用）

LINE 沒有 API 能讀個人帳號的私訊，所以要由設計師把對話匯入：聊天室右上角選單 →「其他設定」→「傳送聊天記錄」存成 `.txt`，到案件「工地」分頁的「施工日誌」→「LINE 對話整理」匯入。整份重複匯入沒關係，舊訊息會自動略過。

1. 申請 AI 金鑰（選用，沒設定也能用，只是不會有 AI 重點整理）：
   - 免費（預設建議）：到 [Google AI Studio](https://aistudio.google.com/apikey) 用 Google 帳號登入，按「Create API key」，不要綁帳單就會維持免費層。免費層每天的次數足夠每個案件每天整理一次。注意：免費層送出的內容可能被 Google 用來改進產品，業主與工班的對話會被看到；介意的話改用下面的 Claude，或之後在 AI Studio 綁帳單改成付費層。
   - 付費：到 [Claude Console](https://platform.claude.com/) 儲值並建立 API key。預設的 Claude Haiku 5.5 每個案件每天約 US$0.002，5 個施工中案件每月約 US$0.3，內容不會被拿去訓練。Claude 訂閱（Pro/Max）的額度不能用在這裡，API 是另外計費。
   - 模型名稱會隨 Google、Anthropic 更新而變動；整理失敗且錯誤是找不到模型時，到 GitHub repo 的 Settings → Secrets and variables → Actions → Variables 新增 `DIGEST_MODEL` 指定新的模型名稱（Gemini 可在 AI Studio 的模型清單查到）。
2. 到 GitHub repo 的 Settings → Secrets and variables → Actions，新增 repository secret：
   - `GEMINI_API_KEY` 或 `ANTHROPIC_API_KEY`：上一步的金鑰（兩個都設時用 Gemini）
   - `JOB_TOKEN`：自己設一串 32 字以上的隨機英數字（可在 Cloud Shell 執行 `openssl rand -hex 24` 產生）
3. 到 Actions → Deploy → Run workflow 重新部署。
4. 在 Cloud Shell 建立每天早上 7 點（台灣時間）的排程（Cloud Scheduler 每個帳單帳戶每月 3 個工作免費）。把 `JOB_TOKEN` 換成第 2 步的值：

   ```bash
   export JOB_TOKEN=第2步的值
   PROJECT_ID=$(gcloud config get-value project)
   gcloud services enable cloudscheduler.googleapis.com
   URL=$(gcloud run services describe interior-design --region us-central1 --format 'value(status.url)')
   gcloud scheduler jobs create http line-daily-digest \
     --location=us-central1 \
     --schedule="0 7 * * *" --time-zone="Asia/Taipei" \
     --uri="$URL/api/jobs/daily-digest" --http-method=POST \
     --headers="X-Job-Token=$JOB_TOKEN" \
     --attempt-deadline=900s
   gcloud scheduler jobs run line-daily-digest --location=us-central1
   ```

   最後一行會立刻試跑一次；到 Cloud Scheduler 頁面看到「成功」就完成了。之後改了 `JOB_TOKEN`，要用 `gcloud scheduler jobs update http line-daily-digest --location=us-central1 --update-headers="X-Job-Token=新的值"` 同步更新。

### 查錯誤日誌

後端日誌是 Cloud Logging 能直接解析的 JSON（`severity`、`message`、`httpRequest`）。只記錄 5xx 錯誤（含錯誤原因與 panic 堆疊）、超過 2 秒的慢請求，以及單一請求跑超過 100 次 SQL 查詢的請求（`message="many queries"`，附查詢次數與路由樣式如 `GET /api/cases/{id}/export`，用來及早發現 N+1），正常請求不記錄；網址中的分享連結 token、行事曆私密網址會換成 `***`，查詢字串與請求內容一律不記錄。手機或瀏覽器上的畫面錯誤會送到 `POST /api/client-errors`，記成 `message="client error"`（每個 IP 每分鐘最多 5 筆、每頁最多 5 筆）。

在 Cloud Shell 查最近一天的錯誤：

```bash
gcloud logging read 'resource.type="cloud_run_revision" AND resource.labels.service_name="interior-design" AND severity>=WARNING' --freshness=1d --limit=50
```

## AI 協作

本專案用 [ai-workflow](https://github.com/Jyunlion/ai-workflow) 範本，Claude Code、Codex、Gemini CLI 共用 `AGENTS.md` 的規則與 `.agents/skills/` 的流程。範本更新後，在 ai-workflow 執行 `./scripts/bootstrap.sh <本專案路徑>` 同步（只更新共用區塊與 skills，不動 Project 區塊和 `docs/`），再執行 `.agents/doctor.sh` 檢查設定。

| 模式 | 怎麼啟動 | AI 會做到哪 |
|------|----------|-------------|
| 全授權（本專案預設） | 直接交代任務 | 照建議處理決策，本機檢查與 GitHub CI 都通過後合併到 `develop`（測試站） |
| 參與 | 說「我要看計畫」 | 計畫完成與交付前停下來讓你確認，確認後同樣合併到 `develop` |
| 自主開發 | 說「開始自主開發」；說任何有結束意思的話（「結束」「收尾」「先上線結束」）才收尾 | 自己規劃功能，依類別並行開發、一批接一批合併到 `develop`；說「先上線結束」會先開發布 PR |

要上線時說「上線」，AI 會開發布 PR 給你審查合併。想從使用者角度找問題，說「使用者測試」，結果記在 `docs/user-feedback.md`。不論哪種模式，上線、動到正式資料、花錢、建立金鑰都要你核准。所有文件的用途與目前的協作規則摘要見 [docs/README.md](docs/README.md)。
