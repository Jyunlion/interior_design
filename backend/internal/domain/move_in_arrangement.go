package domain

import "slices"

type ArrangementKind string

const (
	ArrangeMovers     ArrangementKind = "movers"
	ArrangeGas        ArrangementKind = "gas"
	ArrangeInternet   ArrangementKind = "internet"
	ArrangeCleaning   ArrangementKind = "cleaning"
	ArrangeAppliances ArrangementKind = "appliances"
	ArrangeBuilding   ArrangementKind = "building"
	ArrangeDeposit    ArrangementKind = "deposit"
	ArrangeUtilities  ArrangementKind = "utilities"
)

type ArrangementRule struct {
	Kind      ArrangementKind
	Name      string
	Why       string
	DaysAhead int
	Step      MoveInKind
	AnyDay    bool
}

var arrangementRules = []ArrangementRule{
	{Kind: ArrangeMovers, Name: "約搬家公司", DaysAhead: 21, Step: MoveInMoving, Why: "月底、假日和過年前常常約滿。"},
	{Kind: ArrangeGas, Name: "申請開通瓦斯", DaysAhead: 21, Why: "瓦斯公司要派人到家裡檢查才會開通，常要幾天到兩三週。沒用天然瓦斯就不用辦。"},
	{Kind: ArrangeInternet, Name: "申請網路和電視", DaysAhead: 14, Step: MoveInInternet, Why: "電信公司要排時間來裝，常要等一到兩週。"},
	{Kind: ArrangeCleaning, Name: "約入住前打掃", DaysAhead: 14, Step: MoveInCleaning, Why: "清潔公司多半要一到兩週前約，過年前要更早。"},
	{Kind: ArrangeAppliances, Name: "約家電送到家", DaysAhead: 14, Step: MoveInAppliances, Why: "冰箱、洗衣機要約送貨和安裝的日子，大樓也可能要先登記。"},
	{Kind: ArrangeBuilding, Name: "跟管委會登記搬家", DaysAhead: 14, Why: "很多大樓要一到兩週前登記電梯，有的還要先付押金。"},
	{Kind: ArrangeDeposit, Name: "跟管委會約檢查、退裝潢保證金", DaysAhead: 7, AnyDay: true, Why: "工程結束後，管委會看過電梯和走道沒有損壞才會退錢，常要再等一到兩週。"},
	{Kind: ArrangeUtilities, Name: "水費、電費改成您的名字", DaysAhead: 7, AnyDay: true, Why: "帳單和停水停電通知才會寄給您。已經是您的名字就不用辦。"},
}

func ArrangementRules() []ArrangementRule {
	return slices.Clone(arrangementRules)
}

func ArrangementRuleOf(kind ArrangementKind) (ArrangementRule, bool) {
	index := slices.IndexFunc(arrangementRules, func(rule ArrangementRule) bool { return rule.Kind == kind })
	if index < 0 {
		return ArrangementRule{}, false
	}
	return arrangementRules[index], true
}

func ArrangeBy(movingOn string, daysAhead int, bookBy string) string {
	by := addDays(movingOn, -daysAhead)
	if bookBy != "" && bookBy < by {
		return bookBy
	}
	return by
}
