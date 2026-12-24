package samplecase

import (
	"github.com/Jyunlion/interior_design/backend/internal/domain"
	"github.com/Jyunlion/interior_design/backend/internal/store"
)

const (
	clientName = "林小安（範例）"
	startsOn   = -26
	finishesOn = 21
)

func caseInput(days workDays) store.CaseInput {
	return store.CaseInput{
		Name:        store.SampleNamePrefix + "・信義區 28 坪老屋翻新",
		ClientName:  clientName,
		Address:     "台北市信義區（範例地址）5 樓",
		AreaPing:    28,
		Notes:       "屋齡 22 年的三房兩廳，夫妻加一個上小學的孩子。",
		StartOn:     days.on(startsOn),
		FinishOn:    days.on(finishesOn),
		SiteRules:   "材料走貨梯，電梯內要鋪保護。\n垃圾每天帶走，不放公共走道。",
		OffWeekdays: weekend,
		WorkHours:   "09:00–17:00",
		Budget:      1_200_000,
	}
}

var needs = []store.NeedInput{
	{Space: "客廳", Text: "沙發對面要有整排收納，電視線不外露", Priority: store.NeedMust},
	{Space: "廚房", Text: "想要中島，早餐可以坐著吃", Priority: store.NeedMust},
	{Space: "主臥", Text: "衣櫃做到頂，要放得下棉被", Priority: store.NeedMust},
	{Space: "次臥", Text: "小孩的書桌靠窗", Priority: store.NeedWant},
	{Space: "全室", Text: "喜歡木頭和綠色，不要太白太冷", Priority: store.NeedWant},
	{Space: "浴室", Text: "乾濕分離，地磚要止滑", Priority: store.NeedMust},
}

var measurements = []store.MeasurementInput{
	{Name: "客廳", LengthCm: 540, WidthCm: 420, HeightCm: 285, Openings: []store.MeasurementOpeningInput{{Kind: store.OpeningWindow, WidthCm: 270, HeightCm: 180, Count: 1}}},
	{Name: "廚房", LengthCm: 480, WidthCm: 330, HeightCm: 285, Openings: []store.MeasurementOpeningInput{{Kind: store.OpeningWindow, WidthCm: 120, HeightCm: 100, Count: 1}}},
	{Name: "主臥", LengthCm: 450, WidthCm: 390, HeightCm: 285, Openings: []store.MeasurementOpeningInput{{Kind: store.OpeningWindow, WidthCm: 180, HeightCm: 150, Count: 1}, {Kind: store.OpeningDoor, WidthCm: 90, HeightCm: 210, Count: 1}}},
	{Name: "次臥", LengthCm: 360, WidthCm: 330, HeightCm: 285, Openings: []store.MeasurementOpeningInput{{Kind: store.OpeningWindow, WidthCm: 150, HeightCm: 150, Count: 1}, {Kind: store.OpeningDoor, WidthCm: 90, HeightCm: 210, Count: 1}}},
	{Name: "書房", LengthCm: 330, WidthCm: 300, HeightCm: 285, Openings: []store.MeasurementOpeningInput{{Kind: store.OpeningDoor, WidthCm: 90, HeightCm: 210, Count: 1}}},
	{Name: "浴室", LengthCm: 250, WidthCm: 190, HeightCm: 240, Openings: []store.MeasurementOpeningInput{{Kind: store.OpeningDoor, WidthCm: 80, HeightCm: 210, Count: 1}}},
}

func line(trade, space, name, unit string, quantityMilli, price, cost int64) domain.LineItem {
	return domain.LineItem{Trade: trade, Space: space, Name: name, Unit: unit, QuantityMilli: quantityMilli, UnitPrice: price, UnitCost: cost}
}

const quoteDiscount = 7_840

var quoteItems = []domain.LineItem{
	line("拆除", "", "地面保護工程", "坪", 26_000, 350, 230),
	line("拆除", "", "電梯及公共區域保護", "式", 1_000, 6_000, 4_000),
	line("拆除", "廚房", "舊櫥櫃拆除", "式", 1_000, 12_000, 8_000),
	line("拆除", "", "地坪磁磚打除", "坪", 12_000, 2_200, 1_600),
	line("拆除", "", "廢棄物清運", "車", 3_000, 9_000, 7_000),
	line("水電", "", "全室配電線路更新", "式", 1_000, 138_000, 98_000),
	line("水電", "", "冷熱水管更新", "式", 1_000, 42_000, 30_000),
	line("水電", "", "插座開關新增", "處", 24_000, 1_500, 1_000),
	line("水電", "", "燈具迴路配線", "處", 22_000, 1_200, 800),
	line("泥作", "浴室", "浴室地壁防水", "坪", 7_000, 2_800, 1_900),
	line("泥作", "浴室", "浴室地壁磁磚", "坪", 7_500, 7_800, 5_600),
	line("泥作", "廚房", "地坪磁磚鋪設", "坪", 12_000, 6_800, 4_900),
	line("木作", "", "平釘天花板", "坪", 18_000, 4_200, 3_000),
	line("木作", "客廳", "間接照明燈溝", "尺", 32_000, 450, 300),
	line("木作", "", "窗簾盒", "尺", 28_000, 380, 250),
	line("木作", "", "木作門片及門框", "樘", 4_000, 13_500, 9_500),
	line("油漆", "", "天花板乳膠漆", "坪", 18_000, 1_100, 750),
	line("油漆", "", "壁面乳膠漆", "坪", 62_000, 950, 640),
	line("系統櫃", "客廳", "系統電視櫃", "尺", 9_000, 5_800, 4_100),
	line("系統櫃", "玄關", "系統鞋櫃", "尺", 5_000, 6_500, 4_600),
	line("系統櫃", "主臥", "系統衣櫃", "尺", 10_000, 7_200, 5_200),
	line("系統櫃", "次臥", "系統衣櫃", "尺", 6_000, 6_800, 4_900),
	line("地板", "", "超耐磨木地板", "坪", 15_000, 4_500, 3_100),
	line("燈具", "", "崁燈", "組", 22_000, 650, 400),
	line("清潔", "", "細清", "坪", 28_000, 450, 300),
}

var quoteExclusions = []string{"冷氣設備與配管", "廚具與三機", "窗簾", "家電與活動家具", "管委會保證金與清潔費"}

var changeOrderItems = []domain.LineItem{
	line("木作", "客廳", "窗邊收納臥榻", "式", 1_000, 24_600, 17_500),
	line("木作", "客廳", "臥榻抽屜", "組", 3_000, 1_000, 700),
	line("燈具", "客廳", "臥榻上方軌道燈", "組", 3_000, 2_800, 1_900),
}

var installments = []struct {
	name    string
	percent int64
	trigger store.MilestoneTriggerInput
}{
	{name: "簽約", percent: 30},
	{name: "木作進場", percent: 40, trigger: store.MilestoneTriggerInput{Kind: domain.BillingTriggerTradeStart, Trade: "木作"}},
	{name: "油漆進場", percent: 20, trigger: store.MilestoneTriggerInput{Kind: domain.BillingTriggerTradeStart, Trade: "油漆"}},
	{name: "驗收", percent: 10, trigger: store.MilestoneTriggerInput{Kind: domain.BillingTriggerAccepted}},
}

func outlet(space, kind string, quantity, heightCm int, purpose string) store.OutletSpec {
	spec := store.OutletSpec{Space: space, Kind: kind, Quantity: quantity, Purpose: purpose}
	if heightCm > 0 {
		spec.HeightCm = &heightCm
	}
	return spec
}

var outlets = []store.OutletSpec{
	outlet("客廳", "雙插", 3, 30, "電視櫃"), outlet("客廳", "網路", 1, 30, "電視櫃"), outlet("客廳", "雙切開關", 2, 120, "主燈"), outlet("客廳", "燈具出線", 8, 0, "天花"),
	outlet("廚房", "專用迴路", 2, 110, "電鍋、烤箱"), outlet("廚房", "雙插", 1, 110, "中島"), outlet("廚房", "燈具出線", 5, 0, "天花、中島吊燈"),
	outlet("主臥", "雙插", 2, 60, "床頭兩側"), outlet("主臥", "雙切開關", 2, 120, "門口、床頭各一"), outlet("主臥", "燈具出線", 4, 0, "天花、床頭吊燈"),
	outlet("次臥", "雙插", 2, 30, "書桌"), outlet("浴室", "單插", 1, 120, "吹風機"),
}

func cabinet(space, name string, form store.CabinetForm, widthCm, depthCm, heightCm int, interior string) store.CabinetSpec {
	spec := store.CabinetSpec{Space: space, Name: name, Kind: store.CabinetSystem, Form: form, WidthCm: &widthCm, DepthCm: &depthCm, Door: "霧面橡木紋", Board: "塑合板 E0", Hardware: "緩衝鉸鏈", Interior: interior}
	if heightCm > 0 {
		spec.HeightCm = &heightCm
	} else {
		spec.ToCeiling = true
	}
	return spec
}

var cabinets = []store.CabinetSpec{
	cabinet("客廳", "電視櫃", store.CabinetLow, 270, 40, 45, "三抽、中間放機上盒"),
	cabinet("玄關", "鞋櫃", store.CabinetTall, 150, 38, 0, "活動層板，中段留 30 公分放鑰匙"),
	cabinet("主臥", "衣櫃", store.CabinetTall, 300, 60, 0, "吊桿兩段、最上層放棉被"),
	cabinet("次臥", "衣櫃", store.CabinetTall, 180, 60, 0, "吊桿降低，孩子自己拿得到"),
}

type crewVisit struct {
	trade, crew string
	from, to    int
	agreedPay   int64
	linked      bool
	note        string
	standards   []string
}

var crewVisits = []crewVisit{
	{trade: "拆除", crew: "阿國師傅（範例）", from: -26, to: -22, agreedPay: 58_000},
	{trade: "水電", crew: "阿明師傅（範例）", from: -21, to: -15, agreedPay: 170_000},
	{trade: "泥作", crew: "陳師傅（範例）", from: -14, to: -5, agreedPay: 114_000},
	{trade: "木作", crew: "阿昌師傅（範例）", from: -4, to: 4, agreedPay: 126_000, linked: true, note: "窗邊臥榻有加做，尺寸看變更單。",
		standards: []string{"天花板骨架間距 30 公分", "維修孔位置先跟我確認"}},
	{trade: "油漆", crew: "小林師傅（範例）", from: 6, to: 11, agreedPay: 53_000, linked: true, standards: []string{"批土兩次、面漆兩次", "主牆霧綠先試色給我看"}},
	{trade: "系統櫃", crew: "系統櫃廠商（範例）", from: 13, to: 15},
	{trade: "地板", crew: "地板廠商（範例）", from: 16, to: 17},
	{trade: "燈具", crew: "阿明師傅（範例）", from: 18, to: 18},
	{trade: "清潔", crew: "清潔班（範例）", from: 19, to: 19},
}

var materials = []struct {
	picture string
	choice  store.SelectionInput
}{
	{"swatch-tile", store.SelectionInput{Location: "浴室", Item: "壁磚", Spec: "霧面米灰 30×60 公分", Trade: "泥作"}},
	{"swatch-oak", store.SelectionInput{Location: "全室", Item: "木地板", Spec: "超耐磨橡木紋 8 mm", Trade: "地板"}},
	{"swatch-paint", store.SelectionInput{Location: "客廳", Item: "牆面漆", Spec: "主牆霧綠，其他暖白", Trade: "油漆"}},
}

var siteLogs = []struct {
	day     int
	summary string
	picture string
	covered bool
}{
	{-22, "舊櫃和地磚拆除完成，廢棄物清走 3 車。", "demolition", false},
	{-16, "電線、水管配完，插座高度照圖。封牆前拍照留底。", "wiring", true},
	{-6, "浴室壁磚貼到窗邊，地磚坡度試水沒有積水。", "bath-tiles", false},
	{-3, "木作進場，客廳天花骨架完成。", "carpentry-frame", false},
	{-1, "客廳天花封板，電視牆木料到場。", "carpentry-board", false},
}

var pictureDays = []struct {
	name string
	day  int
}{
	{"living-oak", -51}, {"kitchen", -51}, {"bedroom", -51}, {"living-grey", -51},
	{"swatch-tile", -31}, {"swatch-oak", -31}, {"swatch-paint", -31},
	{"demolition", -22}, {"wiring", -16}, {"bath-tiles", -6}, {"carpentry-frame", -3}, {"carpentry-board", -1}, {"tile-chip", -1},
}
