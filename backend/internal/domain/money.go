package domain

const (
	ChangeOrderWarningPercent = 20
	PaymentDueDays            = 7
	quantityScale             = 1000
)

type LineItem struct {
	Trade         string `json:"trade"`
	Name          string `json:"name"`
	Unit          string `json:"unit"`
	QuantityMilli int64  `json:"quantityMilli"`
	UnitPrice     int64  `json:"unitPrice"`
	BrandModel    string `json:"brandModel"`
	Note          string `json:"note"`
	UnitCost      int64  `json:"unitCost,omitempty"`
	SelectionID   int64  `json:"selectionId,omitempty"`
	Space         string `json:"space,omitempty"`
	OutletKind    string `json:"outletKind,omitempty"`
	OutletCount   int64  `json:"outletCount,omitempty"`

	CabinetKind    string `json:"cabinetKind,omitempty"`
	CabinetWidthCm int64  `json:"cabinetWidthCm,omitempty"`
	SurfaceKind    string `json:"surfaceKind,omitempty"`
	SurfaceAmount  int64  `json:"surfaceAmount,omitempty"`
	LightKind      string `json:"lightKind,omitempty"`
	LightAmount    int64  `json:"lightAmount,omitempty"`
	DoorKind       string `json:"doorKind,omitempty"`
	DoorCount      int64  `json:"doorCount,omitempty"`
	AirconKind     string `json:"airconKind,omitempty"`
	AirconCount    int64  `json:"airconCount,omitempty"`
	ListDetail     string `json:"listDetail,omitempty"`

	SelectionDelta      int64  `json:"selectionDelta,omitempty"`
	SelectionUnitDelta  int64  `json:"selectionUnitDelta,omitempty"`
	SelectionSpecBefore string `json:"selectionSpecBefore,omitempty"`

	UsualPrice int64 `json:"usualPrice,omitempty"`
	UsualCost  int64 `json:"usualCost,omitempty"`
}

func (item LineItem) IsSelectionDifference() bool {
	return item.SelectionDelta != 0 && item.SelectionUnitDelta == 0
}

func (item LineItem) WithoutSelection() LineItem {
	item.SelectionID = 0
	return item.withoutSelectionPrice()
}

func (item LineItem) withoutSelectionPrice() LineItem {
	item.SelectionDelta, item.SelectionUnitDelta, item.SelectionSpecBefore = 0, 0, ""
	return item
}

func (item LineItem) WithQuoteSelection() LineItem {
	if item.SelectionID == 0 || item.SelectionDelta == 0 {
		return item.WithoutSelection()
	}
	return item
}

func (item LineItem) WithChangeOrderSelection() LineItem {
	return item.withoutSelectionPrice()
}

func (item LineItem) WithoutListSource() LineItem {
	item.OutletKind, item.OutletCount = "", 0
	item.CabinetKind, item.CabinetWidthCm = "", 0
	item.SurfaceKind, item.SurfaceAmount = "", 0
	item.LightKind, item.LightAmount = "", 0
	item.DoorKind, item.DoorCount = "", 0
	item.AirconKind, item.AirconCount = "", 0
	item.ListDetail = ""
	return item
}

func (item LineItem) Amount() int64 {
	product := item.QuantityMilli * item.UnitPrice
	return roundDiv(product, quantityScale)
}

func Total(items []LineItem) int64 {
	var sum int64
	for _, item := range items {
		sum += item.Amount()
	}
	return sum
}

func ChangeOrderPercent(changeNet, baseTotal int64) float64 {
	if baseTotal <= 0 {
		return 0
	}
	return float64(changeNet) * 100 / float64(baseTotal)
}

func ExceedsChangeOrderWarning(changeNet, baseTotal int64) bool {
	if baseTotal <= 0 {
		return changeNet != 0
	}
	return abs(changeNet)*100 > baseTotal*ChangeOrderWarningPercent
}

func roundDiv(numerator, denominator int64) int64 {
	if numerator < 0 {
		return -roundDiv(-numerator, denominator)
	}
	return (numerator + denominator/2) / denominator
}

func abs(value int64) int64 {
	if value < 0 {
		return -value
	}
	return value
}
