package httpapi

import (
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"strconv"
	"strings"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

const (
	maxJSONBytes            = 1 << 20
	maxRequesterHeaderBytes = 500
)

type errorResponse struct {
	Error   string `json:"error"`
	Message string `json:"message"`

	Studio *store.Studio `json:"studio,omitempty"`
}

func writeError(w http.ResponseWriter, status int, code, message string) {
	writeJSON(w, status, errorResponse{Error: code, Message: message})
}

func writeStoreError(w http.ResponseWriter, err error) {
	switch {
	case errors.Is(err, store.ErrNotFound):
		writeError(w, http.StatusNotFound, "not_found", "找不到資料")
	case errors.Is(err, store.ErrWrongState):
		writeError(w, http.StatusConflict, "wrong_state", stateMessage(err))
	case errors.Is(err, store.ErrContentChanged):
		writeError(w, http.StatusConflict, "content_changed", stateMessage(err))
	case errors.Is(err, store.ErrInvalid):
		writeError(w, http.StatusBadRequest, "invalid", invalidMessage(err))
	case store.IsUnstorableText(err):
		writeError(w, http.StatusBadRequest, "invalid", "文字裡有無法儲存的字元，請刪掉後重新輸入")
	default:
		if !noteRequestError(w, err) {
			slog.Error("request failed", "error", err)
		}
		writeError(w, http.StatusInternalServerError, "internal", "系統發生錯誤，請稍後再試")
	}
}

var messages = map[string]string{
	"a quick record needs a key":                              "這筆還沒存進去，請重新整理後再存一次",
	"a quick record holds exactly one thing":                  "這筆還沒存進去，請重新整理後再存一次",
	"the inspiration library is full":                         "靈感圖庫最多 1000 張，先刪掉用不到的再加",
	"too many unsaved inspiration photos":                     "太多照片上傳後還沒存，先按「存到圖庫」再繼續加",
	"inspiration text is too long":                            "備註最多 300 字，出處最多 100 字",
	"inspiration photo is missing":                            "照片找不到了，請重新選照片",
	"add 1 to 60 inspiration photos":                          "一次請加 1 到 60 張照片",
	"pick 1 to 30 inspirations":                               "一次請選 1 到 30 張照片",
	"pick photos and a tag":                                   "請先選照片，再選空間或風格",
	"portfolio text names the client or the address":          "作品文字不能出現客戶姓名、電話、地址或案名，請換個寫法",
	"a portfolio work needs a title":                          "請先寫作品名稱",
	"a portfolio work needs a photo":                          "請至少放一張照片",
	"a published work needs a title and photos":               "請先寫作品名稱並放照片",
	"portfolio text is too long":                              "作品名稱最多 30 字，介紹最多 300 字，空間最多 20 字",
	"pick up to three styles":                                 "風格最多選 3 個",
	"portfolio area is out of range":                          "請重新輸入坪數",
	"a portfolio location stops at the district":              "地區只能寫到行政區，例如「台北市信義區」",
	"a portfolio photo is missing":                            "有照片找不到了，請重新選照片",
	"a portfolio photo is not from this case":                 "只能放這個案件的照片，或圖庫裡自己完工的照片",
	"a portfolio photo cannot be read":                        "這張照片無法處理，請改用 JPG 或 PNG",
	"too many portfolio photos":                               "一個作品最多 30 張照片",
	"a portfolio work needs a finished photo":                 "請至少放一張完工照片，不能全部都是施工前",
	"a before photo cannot be a cover or a pair":              "施工前的照片不能當封面，請改選完工照片",
	"the agreement draft cannot be kept":                      "同意人最多 40 字，請重新選怎麼同意的",
	"the agreement draft has no valid day":                    "請重新選業主同意的日期",
	"pick one portfolio cover":                                "封面只能選一張",
	"too many portfolio works":                                "作品集最多 40 個作品，先刪掉用不到的再加",
	"too many unsaved portfolio photos":                       "太多照片上傳後還沒存，請先儲存作品",
	"the portfolio changed, reload before ordering":           "作品集已更新，請重新整理後再排順序",
	"the client did not agree to publish this case":           "業主不同意公開，不能發布",
	"record who agreed before publishing":                     "請先記下誰同意公開、哪天、怎麼同意",
	"record who agreed and how":                               "請填同意的人和同意方式",
	"the day the client agreed cannot be in the future":       "同意日期不能晚於今天",
	"the client declined after this day":                      "業主之後表示不同意，請填後來再同意的日期",
	"no published portfolio works to send":                    "還沒有已發布的作品",
	"a picked work is not published":                          "選到的作品沒有發布，請重新選",
	"unknown inspiration room":                                "請重新選空間",
	"unknown inspiration style":                               "請重新選風格",
	"mark 1 to 100 photos":                                    "還沒有喜歡或不喜歡的照片",
	"mark each photo once":                                    "照片的回答不對，請重新整理後再存一次",
	"a photo chat writes only style needs":                    "風格沒存成，請重新整理後再存一次",
	"a work order needs 1 to 100 lines":                       "發包單請列 1 到 100 個項目",
	"unknown work order mode":                                 "請選「每項單價」或「一個總價」",
	"a work order line needs a name of reasonable length":     "每個項目都要有名稱，最多 200 字；空間最多 20 字",
	"a work order line needs a unit and a quantity":           "每個項目都要有單位和數量",
	"a work order price is out of range":                      "單價請填 99,999,999 以內的整數",
	"every work order line needs a unit price":                "還有項目沒填單價，或改成「一個總價」",
	"a work order total is out of range":                      "發包單合計要大於 0，最多 99,999,999",
	"write how the installments are split":                    "請寫怎麼分次，例如「進場 3 成、完工 7 成」",
	"unknown work order payment":                              "請重新選付款方式",
	"work order text is too long":                             "分次說明最多 100 字，備註最多 500 字",
	"too many work order extras":                              "追加太多次了，請改原本的發包單",
	"the work order has no changes":                           "內容沒有改，不用再請師傅確認一次",
	"the work order changed":                                  "發包單剛更新過，這次沒有送出。請看過新的內容再按一次",
	"the crew already confirmed this work order":              "這份發包單師傅已經確認了，請重新整理",
	"the crew has not confirmed the work order":               "師傅還沒確認原本的發包單，請直接改那一份",
	"the work order decides the agreed pay":                   "工錢寫在發包單裡，請改發包單，師傅會再確認一次",
	"say what is wrong with the work order":                   "請寫哪裡不對，最多 300 字",
	"ask a price for 1 to 60 lines":                           "請勾 1 到 60 個項目",
	"a price line needs a name of reasonable length":          "項目名稱最多 200 字、規格最多 500 字",
	"a price line needs a unit and a quantity":                "每個項目都要有單位和數量",
	"a price request needs a trade":                           "請選工種",
	"price request text is too long":                          "地點最多 40 字，備註最多 300 字",
	"a price request must not reveal the client":              "內容寫到業主姓名、電話或門牌了，請改掉再傳給師傅",
	"too many price requests":                                 "這個案件的詢價最多 30 次，請先刪掉用不到的",
	"ask 1 to 10 crews":                                       "一次詢價請選 1 到 10 位師傅",
	"unknown price line":                                      "這份詢價剛有更新，請重新整理",
	"the crew has not answered yet":                           "師傅還沒報價",
	"the crew price changed":                                  "師傅剛改了報價，請看過新的價錢再帶入",
	"unknown crew price mode":                                 "請選「每項單價」或「一個總價」",
	"crew price remark is too long":                           "備註最多 300 字",
	"crew price valid-until must be YYYY-MM-DD":               "請選報價有效日期",
	"crew price valid-until is in the past":                   "有效日期不能早於今天",
	"crew price is out of range":                              "金額請填 1 億元以內的整數",
	"choose whether materials are included":                   "請選「含料」或「不含料」",
	"fill in at least one crew price":                         "請至少填一個價錢，或勾「這項不做」",
	"the crew already reported work on this schedule":         "原本的師傅已經在連結回報過（出工、完工、請款、叫料或現場問題），這筆要留給他。換人請另外新增一筆排程；只是改名字，請勾「同一個人，只是改名字」",
	"design step date must be YYYY-MM-DD":                     "請選設計步驟的日期",
	"design step date is too far away":                        "日期要在過去一年到未來兩年內",
	"design step name is required":                            "請填步驟名稱",
	"design step name is too long":                            "步驟名稱最多 30 字",
	"unknown design step kind":                                "請重新整理後再新增步驟",
	"too many design steps":                                   "設計步驟最多 20 項",
	"choose the design dates the client saw":                  "請重新整理後再按一次",
	"the design dates changed again":                          "日期剛又調整過，請看新的日期",
	"choose design steps to mark":                             "請選要標記的步驟",
	"this case already has a design schedule":                 "這個案件已經有設計時程，請重新整理",
	"unknown design fee mode":                                 "設計費要選「每坪單價」或「總價」",
	"unknown design fee deduction mode":                       "折抵要選「不折抵」「比例」或「金額」",
	"design fee deduction is out of range":                    "折抵比例要在 0 到 100% 之間，金額也不能超出範圍",
	"design fee deduction must be positive":                   "請填折抵的比例或金額，或改成「不折抵」",
	"design fee deduction cannot exceed the fee":              "折抵不能超過未稅設計費",
	"the agreed design fee deduction has changed":             "設計委託單的折抵約定已改變，和這份報價的金額不同，要由設計師更新報價後重新傳",
	"design fee is out of range":                              "坪數或金額超出範圍，請檢查有沒有多打 0",
	"unknown estimate level or house type":                    "請選屋況與等級",
	"estimate area is out of range":                           "坪數請填 10,000 以下的數字",
	"estimate note is too long":                               "說明最多 500 字",
	"need text is required":                                   "請填寫需求",
	"need is too long":                                        "需求與原因最多 200 字，空間最多 20 字",
	"unknown need priority":                                   "請選擇一定要、想要或有預算再做",
	"unknown need status":                                     "請選擇需求的處理狀態",
	"this space already lists the same need":                  "這個空間已經有同樣的需求",
	"a fact about the home has nothing to plan":               "這是家裡的狀況，不用排進設計",
	"a skipped need needs a reason":                           "請寫下這次不做的原因，業主會看到",
	"outlet kind is required":                                 "請選擇種類，例如雙插",
	"outlet purpose is required":                              "請寫想用在哪裡，例如沙發旁充電",
	"outlet text is too long":                                 "空間與種類最多 20 字，用途最多 40 字，備註最多 100 字",
	"outlet quantity is out of range":                         "數量請填 1 到 99",
	"outlet height is out of range":                           "離地高度請填 0 到 400 公分，還沒決定就留空",
	"cabinet name is required":                                "請寫櫃體名稱，例如鞋櫃",
	"requested cabinet is required":                           "請寫想加什麼櫃子，例如放吸塵器的櫃子",
	"unknown cabinet kind":                                    "請選做法：系統櫃、木作或廚具",
	"unknown cabinet form":                                    "請選櫃型：高櫃、半高櫃、矮櫃或吊櫃",
	"cabinet text is too long":                                "空間最多 20 字，名稱最多 30 字，門板、板材、五金與內部最多 60 字，備註最多 100 字",
	"cabinet size is out of range":                            "寬請填 1 到 2000 公分、深 1 到 300 公分、高 1 到 400 公分，還沒決定就留空",
	"this space already lists the same cabinet":               "這個空間已經有同名的櫃體，請換個名稱，例如床頭櫃（左）",
	"this space already lists the same outlet":                "這個空間已經有同樣的一項，請直接改那一項的數量",
	"a surface needs a space":                                 "空間名稱請填 1 到 20 字",
	"unknown surface":                                         "請選地板、牆面、天花或踢腳",
	"surface text is too long":                                "材料最多 60 字，分出來的那一塊名稱最多 20 字",
	"surface waste is out of range":                           "損耗請填 0 到 50%",
	"surface part size is out of range":                       "分出來的那一塊，寬和高請填 1 到 10000 公分",
	"too many surface parts":                                  "一個面最多分出 6 塊，整個案件最多 600 筆",
	"a surface part is listed twice":                          "同一個面有兩塊名稱一樣，請換個名稱",
	"a surface is listed twice":                               "同一個面重複了，請重新整理後再試",
	"save 1 to 200 surfaces at once":                          "一次最多存 200 個面",
	"the selection for this surface is gone":                  "這個選材已經刪除，請重新選",
	"add at least one list item":                              "請先加入至少一項",
	"too many list items":                                     "一次最多補充 20 項，整張清單最多 150 項",
	"list note is too long":                                   "備註最多 200 字",
	"the list is not waiting for confirmation":                "這份清單沒有在等業主確認",
	"the list page is out of date":                            "這一頁是舊的，所以沒有送出。請重新整理頁面，看過再確認",
	"the list changed since the client opened it":             "清單剛改過，這次沒有送出。請看過新的內容再確認",
	"this list is already confirmed":                          "這份清單已經確認過了，沒有新的內容要送出",
	"this list was confirmed too many times":                  "確認次數太多，請直接跟設計師說",
	"too many estimate lines":                                 "概算最多 40 個項目",
	"estimate line name is too long":                          "項目名稱最多 40 字",
	"estimate amount is out of range":                         "金額請填 0 到 10 億的整數",
	"unknown estimate line basis":                             "概算資料有誤，請重新整理後再試",
	"estimate needs an area and a house type":                 "請先填坪數並選屋況",
	"every estimate line needs a name":                        "每個項目都要填名稱，不需要就刪除",
	"estimate lists the same group twice":                     "有兩個項目是同一個工種，請合併或刪除一個",
	"included estimate lines need low and high amounts":       "包含的項目都要填最低和最高金額，最高不能比最低少",
	"include at least one estimate line":                      "至少要有一個包含的項目",
	"a sent estimate cannot be edited":                        "這份概算已鎖定，請改成新版本",
	"a sent estimate cannot be deleted":                       "這份概算已鎖定，請先收回再刪除",
	"a newer estimate version exists":                         "這份概算已有較新的版本，請到最新版操作",
	"only a sent estimate can be withdrawn":                   "這份概算還是草稿，不用收回",
	"design agreement count is out of range":                  "數量、次數與天數請填 0 到 999",
	"design agreement line is too long":                       "名稱最多 40 字，單位最多 10 字",
	"too many design agreement lines":                         "交付項目最多 15 項，付款最多 8 期",
	"installment percent is out of range":                     "每期比例要在 0 到 100% 之間",
	"milestone percent is out of range":                       "每期比例要在 0 到 100% 之間",
	"design fee must be positive":                             "請先填設計費，再傳給業主",
	"list at least one deliverable":                           "請至少列一項交付項目",
	"every deliverable needs a name and a count":              "每一項交付項目都要有名稱和數量，用不到的請刪除",
	"every installment needs a name and a positive amount":    "每一期都要有名稱，金額也要大於 0",
	"installments must add up to 100 percent":                 "各期比例加起來要剛好 100%",
	"a sent design agreement cannot be edited":                "已傳給業主的委託單不能直接修改，請改成新版本",
	"design agreement has expired":                            "設計委託單已過期，請聯絡設計師更新",
	"only an unsigned agreement has a valid-until date":       "只有已傳給業主、還沒簽名的委託單可以改期限",
	"a signed installment only changes with a new version":    "這是業主簽過的委託單期別，不能刪除；要改名稱或金額，請改成新版委託單給業主簽",
	"no agreed price for extra revisions":                     "業主簽過的委託單沒有寫每多改一次的加收金額",
	"this extra revision is already billed":                   "這次修改已經加過了，要再加一次請再按一次",
	"too many extra revisions":                                "超過次數的修改最多加 30 次",
	"design agreement is already signed":                      "這份委託單已經簽過了",
	"a newer design agreement version exists":                 "這份委託單已有較新的版本，請到最新版操作",
	"a newer design agreement version has been sent":          "設計師已經傳了新版委託單，請重新整理後看新版",
	"a signed design agreement cannot be deleted":             "業主已簽名的委託單不能刪除",
	"only an unsigned design agreement can be withdrawn":      "只有已傳給業主、還沒簽名的委託單可以收回",
	"only an unsigned design agreement can be stopped":        "這一版已經不能簽了，不用再停用",
	"design agreement is no longer open for signing":          "設計師已停用這份委託單，請等新版或聯絡設計師",
	"only an unsigned design agreement can be reminded":       "只有已傳給業主、還沒簽名的委託單可以提醒",
	"proposal title is required":                              "請填寫提案名稱",
	"a proposal needs 1 to 5 options":                         "一份提案要有 1 到 5 個方案",
	"proposal text is too long":                               "文字太長：名稱最多 60 字、規格 200 字、說明 1000 字、內部備註 2000 字",
	"too many proposal sections":                              "每個方案最多 12 個空間或主題",
	"too many proposal photos":                                "一份提案最多 150 張照片",
	"too many proposal colors":                                "每個空間最多 12 個色票",
	"proposal color must be #rrggbb":                          "色票格式不對，請重新選顏色",
	"photo cannot be used in a proposal":                      "這張照片不能放進提案，請重新上傳",
	"every proposal option needs content":                     "每個方案至少要有一張照片、一個色票或一段說明才能傳給業主",
	"a sent proposal cannot be edited":                        "已傳給業主的提案不能直接修改，請改成新版本",
	"proposal is already answered":                            "這份提案已經回覆過了",
	"a newer proposal version exists":                         "這份提案已有較新的版本，請到最新版操作",
	"a newer proposal version has been sent":                  "設計師已經傳了新版提案，請重新整理後看新版",
	"an answered proposal cannot be deleted":                  "業主已回覆的提案不能刪除",
	"only an unanswered proposal can be reminded":             "只有已傳給業主、還沒回覆的提案可以提醒",
	"an answered proposal takes no in-person notes":           "業主已經用連結回覆這份提案，不能再記當面的決定",
	"choose one proposal option":                              "請選一個方案",
	"say what to change in the proposal":                      "請點一個想調整的地方，或寫幾個字",
	"pick a proposal option or ask for changes, not both":     "請選一個方案，或選「都不要，想再調整」",
	"unknown proposal reaction":                               "照片只能標「喜歡」或「不要」",
	"unknown proposal photo":                                  "提案內容已更新，請重新整理後再送出",
	"pick at least one proposal photo":                        "請至少勾一項材料",
	"photo is not in the chosen proposal option":              "業主選的方案裡沒有這張照片，請重新整理",
	"proposal photo needs a name to become a selection":       "沒有品名的照片要先寫品名，才能轉成選材",
	"only the latest answered proposal can become selections": "只有選定方案的最新版提案可以轉成選材",
	"material has no photo for a proposal":                    "這項材料還沒有照片，請先到材料庫補一張",
	"proposal comment is too long":                            "留言最多 1000 字",
	"receipt number is too long":                              "發票／收據號碼請在 30 字以內",
	"input invoice number must be 2 letters and 8 digits":     "進項發票號碼要是 2 個英文字母加 8 個數字，例如 AB-12345678",
	"milestone is not paid yet":                               "記錄收款後才能填發票／收據號碼",
	"unsupported logo type":                                   "標誌只能用 PNG、JPG 或 WebP 圖片",
	"logo is larger than 5 MB":                                "圖片超過 5 MB，請換小一點的圖",
	"logo cannot be read":                                     "這張圖片讀不出來，請另存成 PNG 或 JPG 再上傳",
	"target margin must be between 0 and 80 percent":          "目標毛利率請填 0 到 80 之間的整數",
	"studio color must be a six digit hex":                    "主色請填 6 碼色號，例如 #0E5E57",
	"quote valid days must be between 7 and 90":               "報價有效天數請填 7 到 90 之間的整數",
	"design fee needs a name and a positive amount":           "請填寫設計費名稱與金額",
	"too many design fees":                                    "設計費最多 10 筆",
	"a requested design fee cannot be deleted":                "已請款的設計費不能刪除",
	"only design fees can be deleted one by one":              "工程款請用「調整分期」修改",
	"agenda line needs a title of reasonable length":          "要談的事請寫 1 到 200 字",
	"agenda decision is too long":                             "決定的內容最多 300 字",
	"unknown agenda line change":                              "請重新整理後再試一次",
	"too many agenda lines":                                   "自己加的最多 50 件，請先拿掉用不到的",
	"this option is not open for an in-person choice":         "這個選項已經有回覆，不能再記當面選定，請重新整理",
	"work was arranged from this in-person choice":            "已經下訂、變更單已傳出或師傅已確認進場，不能改回。要換請加新選項再選一次",
	"changes of the meeting are too long":                     "會議中改的清單太長，請重新整理後再試一次",
	"nothing on the agenda was discussed":                     "還沒有談過的事，請先按「談過了」或「下次再談」",
	"meeting date must be YYYY-MM-DD":                         "請選擇會議日期",
	"meeting title and decisions are required":                "請填寫會議主題與決議事項",
	"meeting note is too long":                                "會議紀錄太長，主題最多 200 字、內容最多 5000 字",
	"a confirmed meeting note cannot be edited":               "業主已確認的會議紀錄不能修改",
	"a confirmed meeting note cannot be deleted":              "業主已確認的會議紀錄不能刪除",
	"meeting note is already confirmed":                       "業主已確認這份會議紀錄",
	"meeting note is not awaiting confirmation":               "這份會議紀錄目前不需要確認",
	"extra days must be between 0 and 365":                    "工期增加天數請填 0 到 365 天",
	"reply days must be between 0 and 30":                     "回覆期限最多 30 天",
	"todo title is required":                                  "請填寫待辦事項",
	"todo title is too long":                                  "待辦事項最多 200 字",
	"todo due date must be YYYY-MM-DD":                        "到期日格式錯誤",
	"choose exactly one option for each item":                 "每一項請只選一個，或選不喜歡",
	"answer at least one item":                                "請至少回覆一項選材",
	"selection comment is too long":                           "留言最多 500 字",
	"selections changed since the client opened them":         "設計師剛改過您選的項目，這次沒有送出。請重新整理頁面，看過新的內容再送出",
	"the selections page is out of date":                      "這一頁是舊的，設計師可能改過選項，所以沒有送出。請重新整理頁面，看過再送出",
	"this selection has no answer to take back":               "這一項已經收回，或還沒有回覆，請重新整理頁面",
	"the time to take back this answer is over":               "回覆超過 24 小時，不能在這裡收回，要更改請用 LINE 傳訊息給設計師",
	"the designer already works with this answer":             "設計師已經照這個回覆往下安排，不能在這裡收回，請直接跟設計師說",
	"the change order for this answer was already sent":       "這一項的變更單已經傳給您，不能在這裡收回，要更改請直接跟設計師說",
	"a selection line no longer matches the client's answer":  "草稿裡有選材價差被業主收回，或已經開在別張變更單，所以沒有儲存。請重新整理，看過再改",
	"too many taken back answers":                             "收回的次數太多，請直接跟設計師說要改哪一項",
	"a selection is already in a change order":                "這些選材有一部分已經做成變更單，請重新整理再看一次",
	"only a confirmed price difference can be billed":         "只有業主最後確認、而且有價差的選材可以做成變更單",
	"choose between 1 and 500 expenses":                       "請選擇 1 到 500 筆支出",
	"month must be YYYY-MM":                                   "月份格式錯誤",
	"case name is required":                                   "請填寫案件名稱",
	"area must not be negative":                               "坪數不可為負數",
	"unknown permit stage":                                    "裝修許可進度不正確",
	"name and unit are required":                              "請填寫項目名稱與單位",
	"unit price must not be negative":                         "單價不可為負數",
	"catalog item already exists":                             "項目庫已有相同項目",
	"catalog item conflicts with an existing one":             "項目庫已有相同項目",
	"bundle name is required":                                 "請填寫套組名稱",
	"bundle name is too long":                                 "套組名稱最多 30 字",
	"bundle name already exists":                              "已有同名的套組，請換個名稱",
	"bundle has no items":                                     "套組至少要有一個項目",
	"too many bundle items":                                   "一個套組最多 60 項",
	"too many bundles":                                        "套組最多 50 組，請先刪掉不用的",
	"terms are too long":                                      "備註與條款最多 2000 字",
	"case already has quotes":                                 "這個案件已經有報價，請從既有報價建立新版本",
	"source quote not found":                                  "找不到要複製的報價",
	"finish or withdraw the open quote first":                 "已有尚未確認的報價，請先完成或收回",
	"only a draft quote can be edited":                        "只有草稿報價可以修改，已確認的報價請建立新版本",
	"quote is already confirmed":                              "報價已確認",
	"a newer quote version exists":                            "這一版已經換成新版，請打開最新的一版",
	"only a sent quote can become the next version":           "只有已傳給業主、還沒簽的報價可以改成下一版",
	"only an unsent new version can be dropped":               "只有還沒傳給業主的新版可以取消",
	"the quote is being replaced by a newer version":          "設計師正在改這份報價，剛才沒有送出",
	"quote has no items":                                      "報價沒有任何項目",
	"only a sent quote can be withdrawn":                      "只有已送出的報價可以收回",
	"quote is not awaiting confirmation":                      "這份報價目前不需要確認",
	"quote has expired":                                       "報價已過期，請聯絡設計師更新",
	"only a sent quote has a valid-until date":                "送出後才能設定報價有效期限",
	"only a sent quote can be reminded":                       "只有已送出、還沒確認的報價可以提醒",
	"only a sent meeting note can be reminded":                "只有已傳給業主、還沒確認的會議紀錄可以提醒",
	"acceptance is not waiting for the client":                "缺失都改善完、傳出驗收連結後，業主還沒簽才能提醒",
	"only a sent settlement can be reminded":                  "只有已傳給業主、還沒簽的最新版結算單可以提醒",
	"valid until must be YYYY-MM-DD":                          "請選擇有效期限",
	"valid until is in the past":                              "有效期限不能早於今天",
	"valid until is too far away":                             "有效期限最多一年",
	"name is required":                                        "請輸入姓名",
	"name is too long":                                        "姓名請在 40 字以內",
	"change message is too long":                              "要改的地方請在 500 字以內",
	"say what to change":                                      "請寫下哪裡要改，設計師才知道怎麼改",
	"reject reason is too long":                               "不同意的原因請在 500 字以內",
	"reply is too long":                                       "回覆請在 200 字以內",
	"the crew withdrew this claim":                            "師傅剛撤回或修改了這筆請款，請看最新的請款",
	"this claim is already handled":                           "這筆請款已經處理過了，請重新整理",
	"the designer already handled this claim":                 "設計師已經處理這筆請款，請重新整理看結果；要改請直接 LINE 設計師",
	"crew claim was already resubmitted":                      "這筆請款已經改好重送了，請重新整理",
	"claim description is too long":                           "請款說明請在 200 字以內",
	"crew request text is too long":                           "材料請在 100 字以內，數量請在 30 字以內",
	"feedback comment is too long":                            "回饋請在 500 字以內",
	"feedback display name is too long":                       "顯示名稱請在 30 字以內",
	"handoff note is too long":                                "交接說明請在 500 字以內",
	"insurance note is too long":                              "保險備註請在 100 字以內",
	"needed-by date must be YYYY-MM-DD":                       "請選擇需要的日期",
	"work date must be YYYY-MM-DD":                            "請選擇施工日期",
	"insurance expiry must be a YYYY-MM-DD date":              "請選擇保險到期日",
	"labor note is too long":                                  "備註請在 100 字以內",
	"signature must be a PNG data URL":                        "簽名格式錯誤，請重新簽名",
	"repair description is required":                          "請說明要修理的狀況",
	"repair text is too long":                                 "內容太長，請精簡到 1000 字以內",
	"too many repair photos":                                  "照片最多 5 張",
	"too many client todo photos":                             "照片最多 3 張",
	"crew issue description is required":                      "請寫發生什麼事",
	"crew issue description is too long":                      "說明最多 500 字",
	"too many photos on a crew issue":                         "一次最多附 5 張照片",
	"too many crew issue photos":                              "照片傳太多了，請直接 LINE 設計師",
	"too many open crew issues":                               "還沒處理的回報太多了，請直接 LINE 設計師",
	"too many crew issues on this link":                       "這個連結的回報次數已達上限，請直接 LINE 設計師",
	"crew issue is already handled":                           "設計師已經處理這則回報，請重新整理",
	"crew issue was withdrawn":                                "師傅已撤回這則回報",
	"crew issue reply is required":                            "請寫給師傅的回覆",
	"crew issue reply is too long":                            "回覆最多 300 字",
	"photo list trade is required":                            "拍照清單請填工種",
	"photo list trade is too long":                            "工種請在 20 字以內",
	"photo list needs at least one item":                      "每個工種至少寫一項要拍的",
	"photo list trade is duplicated":                          "拍照清單的工種重複了",
	"too many photo lists":                                    "拍照清單最多 20 個工種",
	"photo item name is too long":                             "要拍的項目每項請在 30 字以內",
	"too many photo items":                                    "要拍的項目最多 12 項",
	"a photo spot needs a short name":                         "請寫這個角度的名稱，最多 20 字",
	"this photo already belongs to another photo spot":        "這張照片已經在另一個角度裡了",
	"a before-after pair needs two photos of the spot":        "這個角度要有兩張以上的照片，才能做前後對照",
	"cannot be used at a photo spot":                          "這張照片不能用，請重新選照片",
	"a case can have at most 30 photo spots":                  "一個案件最多 30 個角度，先刪掉用不到的再加",
	"a photo spot can have at most 200 photos":                "這個角度已經有 200 張照片，先移除用不到的再加",
	"too many photos on a photo item":                         "每一項最多 10 張照片",
	"the designer already relies on this photo":               "設計師已經確認或用了這張照片，不能刪除。拍錯的話請 LINE 設計師",
	"concealed work photos are missing":                       "還有項目沒拍照，請補拍，或寫原因再回報",
	"missing photos reason is too long":                       "原因請在 100 字以內",
	"too many crew photos":                                    "完工照片最多 10 張",
	"note is too long":                                        "說明請在 500 字以內",
	"too many open repairs":                                   "目前還有很多報修尚未處理，請直接 LINE 聯絡設計師",
	"unknown document category":                               "檔案類別不正確",
	"unsupported document type":                               "只能上傳 PDF 或圖片（JPG、PNG、WebP）",
	"document title is required":                              "請填寫檔案名稱，例如「平面配置圖」",
	"document text is too long":                               "名稱最多 100 字、說明最多 500 字",
	"document is larger than 20 MB":                           "檔案超過 20 MB，請壓縮後再上傳",
	"document content does not match its type":                "這個檔案的內容和格式不符，請上傳 PDF 或圖片（JPG、PNG、WebP）",
	"only drawings can be tagged with trades":                 "只有圖面可以標工種",
	"document group does not belong to this case":             "找不到要更新的檔案",
	"only drawings can be reviewed":                           "只有類別是「圖面」的檔案可以用 AI 檢查",
	"only the latest drawing version can be reviewed":         "這是舊版圖面，請檢查最新版",
	"review focus is too long":                                "想特別看的地方請在 200 字以內",
	"drawing PDF is larger than 10 MB":                        "AI 檢查的 PDF 請在 10 MB 以內，可以只匯出要看的那幾頁",
	"drawing image cannot be prepared for review":             "這張圖太大或格式讀不懂，請另存成長邊 5000 px 以內的 JPG 或 PNG 再上傳新版本",
	"choose review items to add":                              "請先勾選要加入待辦的項目",
	"signature is too large":                                  "簽名檔太大，請清除後重新簽名",
	"title is required":                                       "請填寫變更單標題",
	"only a draft change order can be deleted":                "只有草稿變更單可以刪除，已經傳出的請先收回",
	"only a draft change order can be edited":                 "只有草稿變更單可以修改",
	"change order is already decided":                         "變更單已經簽認",
	"change order has no items":                               "變更單沒有任何項目",
	"only a sent change order can be withdrawn":               "只有已送出的變更單可以收回",
	"only a sent change order can be reminded":                "只有已送出、業主還沒回覆的變更單可以提醒",
	"change order is not awaiting a decision":                 "這份變更單目前不需要簽認",
	"log date must be YYYY-MM-DD":                             "日期格式錯誤",
	"summary is required":                                     "請填寫今日施工內容",
	"concealed work needs at least one photo":                 "隱蔽工程請至少上傳一張照片",
	"milestones cannot be replaced after billing has started": "已開始請款，不能整批修改付款節點",
	"payment due date must be YYYY-MM-DD":                     "請選擇付款期限",
	"payment due date is in the past":                         "付款期限不能早於今天",
	"payment due date is too far away":                        "付款期限最多一年",
	"only requested unpaid milestones have a due date":        "已請款、還沒收款的才能改付款期限",
	"milestone is already paid":                               "這個節點已收款",
	"payment is part of a confirmed settlement":               "業主已確認的結算單包含這筆收款，不能刪除",
	"delete reason is too long":                               "刪除原因請在 100 字以內",
	"milestone is not requested":                              "這筆款項還沒請款，不用撤回",
	"quote is not confirmed yet":                              "報價還沒確認，業主簽名後才能請款",
	"milestone already has a recorded payment":                "已記錄部分收款，不能撤回請款；差額可以繼續收或設為折讓",
	"only a partly paid milestone can waive its shortfall":    "只有部分收款的款項可以把差額設為折讓",
	"paid date must be YYYY-MM-DD":                            "收款日期格式錯誤",
	"paid amount must be positive":                            "收款金額必須大於 0",
	"unsupported photo type":                                  "只接受 JPEG、PNG、WebP、HEIC 照片",
	"photo is larger than 15 MB":                              "照片不可超過 15 MB",
	"photo content does not match its type":                   "這個檔案不是可讀取的照片，請重新選擇",
	"archive the case before deleting it":                     "請先封存案件，才能永久刪除",
	"date must be YYYY-MM-DD":                                 "日期格式錯誤",
	"no LINE messages on this date":                           "這一天沒有 LINE 訊息",
	"digest is already saved as a site log":                   "這天的整理已經存成施工日誌",
	"warranty start must be YYYY-MM-DD":                       "保固起算日格式錯誤",
	"warranty months must be between 1 and 120":               "保固月數請填 1 到 120",
	"planned dates must be YYYY-MM-DD":                        "預計開工、完工日格式錯誤",
	"planned finish must not be before start":                 "預計完工日不能早於開工日",
	"finish change reason is required":                        "調整預計完工日請寫原因",
	"finish change reason is too long":                        "調整原因請在 500 字以內",
	"trade is required":                                       "請填寫工種",
	"start date must be YYYY-MM-DD":                           "請選擇進場日期",
	"no working day in the proposed dates":                    "這段期間都不能施工，請改選可以施工的日子",
	"end date must not be before start date":                  "完工日期不能早於進場日期",
	"the visit does not end later":                            "這樣改沒有比原本晚做完，後面的不用順延",
	"a finished visit cannot be moved":                        "師傅已經回報完工，不能再改日期",
	"text for the client page is too long":                    "標題與照片說明最多 30 字，想說的話最多 80 字",
	"this photo cannot have its own caption":                  "這張照片不能自己寫說明，請重新整理再試一次",
	"the schedule changed since the preview":                  "排程剛剛改過，日期都還沒改。請看過最新的內容再按一次",
	"the schedule changed since the shift":                    "順延之後排程又改過，不能一次復原，請個別改回日期",
	"schedule range must be YYYY-MM-DD and at most 62 days":   "查詢期間格式錯誤",
	"punch item description is required":                      "請填寫缺失說明",
	"expense date must be YYYY-MM-DD":                         "請選擇支出日期",
	"expense payee is required":                               "請填寫付款對象",
	"expense amount must be positive":                         "支出金額要大於 0",
	"selection item and spec are required":                    "請填寫項目與規格（品牌、型號或色號）",
	"no selections are waiting for confirmation":              "目前沒有待確認的選材",
	"a confirmed selection cannot be changed":                 "業主已確認的選材不能修改或刪除，要更換請新增一筆",
	"case is already accepted":                                "業主已經簽認驗收",
	"punch items are still open":                              "還有缺失尚未改善，全部完成後才能簽認驗收",
	"receipt link needs a recorded payment":                   "記錄收款後才能傳收據給業主",
	"phrase is required":                                      "請輸入常用句",
	"phrase is too long":                                      "常用句最多 60 字、工種最多 20 字",
	"phrase already exists":                                   "這句常用句已經有了",
	"too many phrases":                                        "常用句最多 300 句，請先刪掉不用的",
	"site rules must be at most 1000 characters":              "工地須知請在 1000 字以內",
	"too many share writes":                                   "操作太頻繁，請稍後再試",
	"too many pending client photos":                          "今天上傳但還沒送出的照片太多了，請先送出報修，或直接 LINE 聯絡設計師",
	"too many client photos":                                  "這個案件的報修照片已達上限，請直接 LINE 聯絡設計師",
	"crew already reported done":                              "已經回報完工，不能再改期；有問題請直接 LINE 設計師",
	"reschedule reason is required":                           "請寫無法如期進場的原因",
	"reschedule reason is too long":                           "原因請在 300 字以內",
	"statement reply must be ok or question":                  "請選擇「對帳無誤」或「有疑問」",
	"statement question needs a note":                         "請寫哪裡有疑問",
	"statement note is too long":                              "說明請在 300 字以內",
	"proposed start date must be YYYY-MM-DD":                  "請選擇可以進場的新日期",
	"proposed start date is in the past":                      "新的進場日期不能早於今天",
	"proposed end date is in the past":                        "新的完成日不能早於今天",
	"proposed dates are unchanged":                            "新日期和原本一樣，可以直接按「確認可以進場」",
	"no reschedule request":                                   "師傅沒有提出改期，或已經處理過了",
	"crew work items changed":                                 "施工項目剛有更新，請重新整理頁面再回報完工",
	"no added work of this trade is waiting for a visit":      "這個追加已經排好或處理過了",
	"some crews are not confirmed done":                       "還有工班沒確認完工，請先確認",
	"crew has not reported done":                              "還沒回報完工，請先回報完工",
	"unfinished items changed":                                "未完成項目剛有更新，請重新整理頁面再試一次",
	"choose finished items":                                   "請勾選已經補完的項目",

	"retention months must be between 1 and 24":                   "保留款請設定驗收後 1 到 24 個月",
	"only construction milestones can be held as retention":       "只有工程款可以設成保留款",
	"retention can only change before the milestone is requested": "已請款的款項不能再改保留款設定",

	"unknown billing trigger":                                           "請款時機只能選「某工種完工」、「驗收完成」或不設定",
	"billing trigger needs a scheduled trade":                           "請選擇要等哪個工種完工",
	"trade is not scheduled for this case":                              "這個工種不在本案的師傅排程裡",
	"only construction milestones can have a billing trigger":           "只有工程款可以設定請款時機",
	"billing trigger can only change before the milestone is requested": "已請款的款項不能再改請款時機",
	"retention milestones follow their own billing rule":                "保留款依驗收後月數提醒，不能再設請款時機",

	"warranty item trade is required":                   "分項保固請填工種",
	"warranty item trade must be at most 20 characters": "分項保固的工種請在 20 字以內",
	"warranty item note must be at most 100 characters": "分項保固的說明請在 100 字以內",
	"warranty item trade is duplicated":                 "分項保固的工種重複了",
	"at most 20 warranty items":                         "分項保固最多 20 項",
	"calendar feed not found":                           "行事曆網址已失效，請到工作室資料重新複製訂閱網址",

	"crew name is required":             "請填師傅名字",
	"crew contact already exists":       "通訊錄已經有同名的師傅",
	"crew contact is too long":          "名字 40 字、電話 30 字、LINE ID 50 字、備註 500 字以內",
	"too many crew trades":              "工種最多 5 個，每個 20 字以內",
	"too many crew contacts":            "通訊錄最多 500 位師傅",
	"too many crew aliases":             "別名最多 10 個，每個 40 字以內",
	"crew alias is required":            "請填別名",
	"crew alias is already used":        "別名已經是其他師傅的名字或別名",
	"crew name is another crew's alias": "這個名字已經是其他師傅的別名",
	"dismissed crew name is too long":   "師傅名字請在 200 字以內",

	"month is in the future": "還沒到的月份不能產生月報",

	"client request description is required":                 "請寫下想問或想調整的地方",
	"a question about a document cannot carry photos":        "這裡只能寫文字，照片請直接 LINE 給設計師",
	"a question before signing cannot become a change order": "業主還沒簽約，這是簽名前的提問，請直接回覆",
	"client request text is too long":                        "說明請在 500 字以內，位置請在 50 字以內",
	"too many open client requests":                          "目前還有很多調整需求尚未回覆，請直接 LINE 聯絡設計師",
	"client request is already resolved":                     "這筆需求已經處理過了",
	"client request reply is required":                       "請填寫給業主的回覆",
	"client request reply is too long":                       "回覆請在 200 字以內",

	"expense paid date must be YYYY-MM-DD":      "請選擇付款日",
	"expense paid date cannot be in the future": "付款日不能晚於今天",

	"settlement needs a confirmed quote":       "業主確認報價後才能產生結算單",
	"settlement is already confirmed":          "業主已確認這份結算單",
	"settlement has changed since it was sent": "結算單內容已更新，請等設計師傳新版連結後再確認",

	"only a declined client request can be reopened": "只有「不處理」的需求可以改回待回覆",

	"advance request name is too long":                  "代墊款請款名稱請在 40 字以內",
	"choose the advances to bill":                       "請選擇要請款的代墊款",
	"too many advance requests":                         "代墊款請款最多 50 筆",
	"only unbilled advances of this case can be billed": "只能請這個案子還沒請過的代墊款",
	"a paid advance request cannot be deleted":          "已收款的代墊款不能刪除",
	"a billed advance cannot be deleted":                "這筆代墊款已請款，請先刪除那筆代墊款請款",
	"a billed advance cannot change its amount":         "這筆代墊款已請款，金額與代墊設定不能改；請先刪除那筆代墊款請款",

	"search query is too long": "搜尋文字請在 100 字以內",

	"cash flow days must be between 14 and 120": "預估天數請填 14 到 120 天",

	"care guide trade is required":                     "保養須知請填工種",
	"care guide trade must be at most 20 characters":   "保養須知的工種請在 20 字以內",
	"care guide tip must be at most 80 characters":     "保養須知每一行請在 80 字以內",
	"care guide needs at least one tip":                "每個工種至少寫一行保養須知",
	"care guide has at most 8 tips":                    "每個工種的保養須知最多 8 行",
	"care guide trade is duplicated":                   "保養須知的工種重複了",
	"at most 20 care guides":                           "保養須知最多 20 個工種",
	"todo template name is required":                   "待辦範本請填名稱",
	"todo template name must be at most 20 characters": "待辦範本名稱請在 20 字以內",
	"todo template needs at least one item":            "每個待辦範本至少寫一項",
	"todo template has at most 20 items":               "每個待辦範本最多 20 項",
	"todo template name is duplicated":                 "待辦範本名稱重複了",
	"at most 20 todo templates":                        "待辦範本最多 20 個",
	"choose at least one todo":                         "請至少勾選一項待辦",
	"at most 30 todos at once":                         "一次最多加入 30 項待辦",
	"todo due offset is invalid":                       "到期日設定請選開工前或完工前 0 到 60 天",
	"todo due dates must match titles":                 "每一項待辦的到期日數量不對，請重新整理再試",

	"transfer date must be YYYY-MM-DD":               "請選擇匯款日期",
	"transfer date cannot be in the future":          "匯款日期不能晚於今天",
	"transfer date is too old":                       "匯款日期超過一年，請確認日期",
	"account last 5 digits must be 5 digits":         "帳號末五碼請填 5 位數字",
	"transfer note is too long":                      "備註請在 200 字以內",
	"transfer amount must not exceed the amount due": "匯款金額請填 1 元到本期尚待付款的金額",
	"transfer split does not add up":                 "分到各期的金額加起來要等於匯款金額，請重新整理頁面再送一次",
	"the bills changed since the page was opened":    "款項剛更新過，這次沒有送出。請看過新的金額再送一次",
	"the transfer changed since the page was opened": "這筆匯款回報剛更新過，請重新整理後再確認",
	"payment is not awaiting a transfer":             "這筆款項目前不需要付款",
	"too many pending transfer reports":              "您已回報 3 筆匯款，請等設計師確認後再回報",
	"transfer report is already handled":             "這筆匯款回報已經處理過了",
	"client has reported a transfer":                 "業主已回報匯款，請先確認收款或刪除回報後再撤回",

	"appointment reply message is too long":         "想說的話請在 100 字以內",
	"appointment reply status is invalid":           "請選擇可以到或想改時間",
	"preferred appointment date must be YYYY-MM-DD": "請選擇想改的日期",
	"preferred appointment date is in the past":     "想改的日期不能早於今天",
	"appointment time must be HH:MM":                "時間格式不正確",
	"appointment is over":                           "這個行程已經過了，請直接和設計師聯絡",
	"no appointment reschedule request":             "業主沒有請求改時間，或已經處理過了",

	"intake label or note is too long":        "稱呼請在 40 字以內，備註請在 500 字以內",
	"too many client intakes":                 "需求調查連結最多 500 份",
	"intake contact name is required":         "請填寫怎麼稱呼您",
	"intake answer is too long":               "稱呼 40 字、電話 30 字、地址 200 字、空間需求 1000 字以內",
	"intake area is out of range":             "坪數請填 0 到 10000 之間的數字",
	"intake budget is out of range":           "預算請填合理的金額",
	"intake house type is unknown":            "請選擇新成屋、中古屋或老屋翻新",
	"intake finish month must be YYYY-MM":     "請選擇希望完工的月份",
	"too many intake photos":                  "照片最多 10 張",
	"too many intake reference photos":        "參考照片最多 6 張",
	"intake photo is in both groups":          "同一張照片只能放在現況或參考其中一組",
	"intake household is out of range":        "同住人數請填 0 到 20",
	"intake choice is unknown":                "選項已更新，請重新整理頁面後再選一次",
	"intake lifestyle note is too long":       "補充說明請在 300 字以內",
	"too many intake uploads":                 "上傳的照片太多了，其他照片請直接 LINE 傳給設計師",
	"intake is already a case":                "設計師已經依這份需求建立案件，要修改請直接 LINE 告訴設計師",
	"intake is not submitted yet":             "對方還沒填好需求調查",
	"pause reason is too long":                "原因請在 100 字以內",
	"this lead can no longer change":          "這位客人的狀態已經改變，請重新整理頁面",
	"only an unfilled intake can be reminded": "對方已經填好或連結已停用，不用再提醒",
	"agreed pay changed":                      "工錢剛改過，請重新整理後再確認",
	"no agreed pay to acknowledge":            "設計師還沒填工錢，有問題請直接 LINE 設計師",

	"clients can only mark an item bought or delivered":      "只能回報「已買」或「已送到工地」",
	"brand and model is too long":                            "品牌與型號最多 60 字",
	"unknown client item plan":                               "請選沿用舊的、要新買或還沒決定",
	"unknown client item voltage":                            "電壓請選 110V、220V 或不知道",
	"client item size is out of range":                       "尺寸請用公分填，每一邊在 1 到 500 公分之間",
	"choose client items to ask about":                       "請挑 1 到 20 項要問的",
	"choose client items to mark":                            "請選要標記的項目",
	"the size of this item is not asked for":                 "設計師已經不用這項的尺寸了，請重新整理頁面",
	"the client item size changed since the page was opened": "這一項剛被改過，這次沒有儲存。請看過現在的尺寸，要改就再儲存一次",
	"too many client item photos":                            "每一項最多 1 張照片",
	"only an item with all three sizes can be used":          "寬、深、高都填好，才能標記已用在圖上",
	"no client item size is missing":                         "尺寸都填好了，不用再問",
	"client item is already delivered":                       "這項已經送到工地，要改請直接 LINE 設計師",
	"the designer has set this labor day":                    "設計師已經改過這天的出工人數，有問題請直接 LINE 設計師",
	"work date cannot be in the future":                      "出工日期不能是未來的日子",
	"work date must be within the last 7 days":               "只能回報今天與前 7 天的出工",
	"work date is before the start date":                     "進場日之前不能回報出工，日期不對請 LINE 設計師",
	"workers must be between 1 and 20":                       "出工人數請填 1 到 20 人",
	"schedule is not paid by the day":                        "這個排程不是點工，不用回報出工",
	"document version is already confirmed":                  "這一版圖面已經確認過了",
	"a newer drawing has been uploaded":                      "設計師剛上傳更新的版本，請重新整理後看最新版",
	"this drawing needs no confirmation":                     "這張圖不用確認，請重新整理",
	"a crew has confirmed this drawing version":              "師傅已經確認看過這一版，要留著當紀錄，不能刪除",
	"a newer document version has been uploaded":             "設計師已上傳新版圖面，這一版不能再確認",
	"price adjustment is out of range":                       "調幅請填 -50% 到 +100%，或正負 100 萬元以內的整數金額",
	"no catalog prices to adjust":                            "選到的工種沒有要調整的單價",

	"company invoice needs a buyer name":             "請填寫發票抬頭",
	"buyer name must be at most 60 characters":       "發票抬頭請在 60 字以內",
	"buyer name must be at most 30 characters":       "買受人姓名請在 30 字以內",
	"tax id is not a valid business id":              "統一編號不正確，請確認 8 位數字",
	"carrier must be a mobile barcode like /ABC1234": "手機條碼載具是「/」加 7 碼英數字，例：/ABC1234",
	"unknown invoice buyer type":                     "請選擇個人或公司",

	"material name is required":                                   "請填寫材料名稱",
	"material price must not be negative":                         "參考價不可為負數",
	"material text is too long":                                   "文字太長：名稱最多 60 字、型號 200 字、廠商 50 字、聯絡方式 100 字、備註 500 字",
	"too many material photos":                                    "一項材料最多 10 張照片",
	"selection lead days are out of range":                        "交期請填 0 到 365 天",
	"material lead days are out of range":                         "交期請填 1 到 365 天",
	"choose at least one selection to order":                      "請至少勾一項，或標成師傅自備",
	"too many selections to order at once":                        "一次最多處理 200 項，請分次建立",
	"the ordered selection is not in this case":                   "找不到對應的選材，請重新整理",
	"only the selection the client last confirmed can be ordered": "業主剛改了選材，請重新整理再下訂",
	"material photo is missing":                                   "找不到這張照片，請移除後重新上傳",
	"material already exists":                                     "材料庫已經有同廠商、同型號的這項材料",

	"handover item name is required":          "請填寫要交給業主的品項",
	"handover item name is too long":          "品項名稱最多 50 字",
	"handover item note is too long":          "備註最多 200 字",
	"handover item quantity must be 1 to 999": "數量請填 1 到 999",
	"photo does not belong to this case":      "找不到這張照片，請重新上傳",
	"handover is already signed":              "業主已簽收點交清單，不能再修改",
	"handover list is empty":                  "點交清單還沒有任何品項",
	"handover items are not all received":     "還有品項沒勾「已收到」，全部確認後才能簽收",
	"signature is required":                   "請在框內簽名",
	"shared content differs from the page":    "內容剛更新過，這次沒有送出。請重新整理頁面，看過新的內容再決定",
	"handover is not waiting for the client":  "傳出點交連結、業主還沒簽收時才能提醒",

	"a construction contract needs a confirmed quote":           "業主簽回報價後才能做工程合約書",
	"contract days are out of range":                            "審閱期最多 60 天，付款期限最多 90 天",
	"contract delay penalty is out of range":                    "違約金每天最多千分之 100，上限最多 100%",
	"contract address is too long":                              "地址最多 200 字",
	"too many contract clauses":                                 "條款最多 20 條",
	"contract clause is too long":                               "條款標題最多 30 字，內容最多 1000 字",
	"contract needs payment days":                               "請先填請款後幾天內付款",
	"contract needs at least one clause":                        "至少要有一條條款",
	"every contract clause needs a title and a body":            "每一條都要有標題和內容，用不到的請刪除",
	"contract needs the studio name":                            "請先到「工作室資料」填名稱",
	"contract needs the client name":                            "請先到案件資料填業主姓名",
	"contract needs installments":                               "請先到「帳務」排好付款分期",
	"contract installments must add up to the total":            "各期加起來和合約總價不同，請先到「帳務」調整",
	"a sent construction contract cannot be edited":             "已傳給業主的合約不能直接修改，請收回或建立新版本",
	"construction contract is already signed":                   "這份合約已經簽過了",
	"a newer construction contract version exists":              "這份合約已有較新的版本，請到最新版操作",
	"a newer construction contract version has been sent":       "設計師已經傳了新版合約，請重新整理後看新版",
	"a signed construction contract cannot be deleted":          "業主已簽名的合約不能刪除",
	"only an unsigned construction contract can be withdrawn":   "只有已傳給業主、還沒簽名的合約可以收回",
	"only an unsigned construction contract can be stopped":     "這一版已經不能簽了，不用再停用",
	"only an unsigned construction contract can be reminded":    "只有已傳給業主、還沒簽名的合約可以提醒",
	"construction contract is no longer open for signing":       "設計師已停用這份合約，請等新版或聯絡設計師",
	"construction contract is still in its review period":       "還在審閱期，時間到了就可以簽名",
	"a newer quote was signed after this construction contract": "報價已經更新，請設計師傳新版合約",
}

func translate(err error, fallback string) string {
	text := err.Error()
	if _, detail, found := strings.Cut(text, ": "); found {
		text = detail
	}
	if message, ok := messages[text]; ok {
		return message
	}
	if strings.Contains(text, "photo") && strings.Contains(text, "does not belong") {
		return "照片不屬於這個案件"
	}
	if strings.Contains(text, "item ") {
		return "項目資料不完整：名稱、單位、數量、單價都要填"
	}
	if strings.Contains(text, "milestone ") {
		return "付款節點需要名稱，金額不可為負數"
	}
	return fallback
}

func stateMessage(err error) string {
	return translate(err, "目前狀態不能執行這個動作")
}

func invalidMessage(err error) string {
	return translate(err, "資料格式錯誤")
}

func decodeJSON(w http.ResponseWriter, r *http.Request, target any) bool {
	return decodeJSONLimit(w, r, target, maxJSONBytes)
}

func decodeJSONLimit(w http.ResponseWriter, r *http.Request, target any, limit int64) bool {
	r.Body = http.MaxBytesReader(w, r.Body, limit)
	decoder := json.NewDecoder(r.Body)
	decoder.DisallowUnknownFields()
	if err := decoder.Decode(target); err != nil {
		writeError(w, http.StatusBadRequest, "invalid_json", "資料格式錯誤")
		return false
	}
	return true
}

func pathID(w http.ResponseWriter, r *http.Request, name string) (int64, bool) {
	id, err := strconv.ParseInt(r.PathValue(name), 10, 64)
	if err != nil || id <= 0 {
		writeError(w, http.StatusNotFound, "not_found", "找不到資料")
		return 0, false
	}
	return id, true
}

func requester(r *http.Request, name string) store.Requester {
	ip := r.RemoteAddr
	if forwarded := r.Header.Get("X-Forwarded-For"); forwarded != "" {
		ip = forwarded + ", " + ip
	}
	agent := r.UserAgent()
	return store.Requester{
		Name:      name,
		IP:        strings.ToValidUTF8(ip[max(0, len(ip)-maxRequesterHeaderBytes):], ""),
		UserAgent: strings.ToValidUTF8(agent[:min(len(agent), maxRequesterHeaderBytes)], ""),
	}
}

func inlineDisposition(fileName string) string {
	var encoded strings.Builder
	for _, b := range []byte(fileName) {
		if isAttrChar(b) {
			encoded.WriteByte(b)
		} else {
			fmt.Fprintf(&encoded, "%%%02X", b)
		}
	}
	return "inline; filename*=UTF-8''" + encoded.String()
}

func isAttrChar(b byte) bool {
	switch {
	case 'a' <= b && b <= 'z', 'A' <= b && b <= 'Z', '0' <= b && b <= '9':
		return true
	default:
		return strings.IndexByte("!#$&+-.^_`|~", b) >= 0
	}
}
