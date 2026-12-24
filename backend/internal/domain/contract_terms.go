package domain

import "time"

type ContractClause struct {
	Title string `json:"title"`
	Body  string `json:"body"`
}

const (
	DefaultContractReviewDays       = 7
	DefaultContractPayDays          = 7
	DefaultContractDelayBasisPoints = 10
	DefaultContractDelayCapPercent  = 10
)

var DefaultContractClauses = []ContractClause{
	{Title: "工程範圍", Body: "依附件的報價單、圖面和已確認的清單施工。附件寫的不一樣時，雙方先確認再施工。附件沒有列的項目不在合約內。"},
	{Title: "付款", Body: "設計師依「付款方式」的時點請款，業主在約定的天數內付款。對請款的項目有疑問時，先付沒有爭議的部分，其餘雙方確認後再付。"},
	{Title: "工期", Body: "依約定的日期開工和完工。業主要求變更、等業主確認或付款、天災、停水停電、管委會或政府機關要求停工，影響的天數順延，設計師會在發生時告知業主。"},
	{Title: "變更與追加減", Body: "任何變更都先寫成變更單，寫明金額和增減的天數，業主簽名後才施工。合約裡已有的項目照原單價計算。"},
	{Title: "業主自備的材料與設備", Body: "業主自備的東西要在約定的日期送到工地，品質和保固由業主找原廠處理，安裝由設計師負責。晚到影響的天數順延；晚到超過 30 天，雙方重新約定工期或取消該項。"},
	{Title: "許可與規費", Body: "室內裝修許可和管委會的申請由設計師協助辦理。政府規費和管委會費用由業主負擔，設計師代墊的部分憑收據結算。"},
	{Title: "工地管理", Body: "設計師負責工地安全、進度和施工品質，工程不會全部轉包給別人。施工前保護好公共區域，每天整理工地，並投保工地需要的保險。施工造成鄰居或公共設施損壞，由設計師負責處理。"},
	{Title: "驗收", Body: "完工後設計師通知業主驗收，雙方在 10 天內一起驗收。要改善的項目列成清單，約好日期改好再複驗。設計師用文字提醒兩次，業主仍然沒有驗收，視為驗收通過。"},
	{Title: "晚完工與晚付款", Body: "因為設計師的原因晚完工，每晚一天依約定的比例付違約金給業主。業主晚付款，也依同樣的比例計算。兩邊都以約定的上限為止。"},
	{Title: "提前終止", Body: "因為設計師的原因，超過約定開工日 30 天還沒開工，業主可以解除合約，並拿回已付的款項。業主也可以提前終止合約，支付已完成的工作和已訂購材料的費用。任一方違約，收到書面通知後仍沒有改善，另一方可以終止合約。終止後依報價單的單價結算，多退少補。"},
	{Title: "保固", Body: "驗收通過後開始保固。保固期間因施工或材料造成的問題，設計師免費修好。正常耗損、使用不當和業主自備的東西不在保固範圍。驗收時看不出來的瑕疵，不因為已經驗收而免除責任。"},
	{Title: "通知、個資與爭議", Body: "通知以本合約的電話、地址或雙方的 LINE 對話為準，有變更要告訴對方。雙方的個人資料只用在這個工程。有爭議先協商，談不成可以申請調解，或向工地所在地的法院提起訴訟。本合約雙方各存一份。"},
}

func ContractSignableFrom(sentAt time.Time, reviewDays int64) string {
	day := calendarDay(sentAt.In(Taipei))
	if reviewDays > 0 {
		day = day.AddDate(0, 0, int(reviewDays)+1)
	}
	return day.Format(time.DateOnly)
}
