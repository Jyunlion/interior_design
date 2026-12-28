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
	{Space: guestBedSpace, Text: guestBedNeed, Priority: store.NeedIfBudget},
}

const (
	guestBedSpace   = "書房"
	guestBedNeed    = "想放一張可以收起來的客人床"
	guestBedSkipped = "這次預算先留給收納，之後放沙發床就好"
)

var itemSizes = map[string]store.ClientItemSpec{
	"冰箱":   {Plan: store.ClientItemBuy, WidthMm: 700, DepthMm: 700, HeightMm: 1820, Voltage: store.ClientItemVoltage110},
	"電視":   {Plan: store.ClientItemBuy, WidthMm: 1450, DepthMm: 80, HeightMm: 840, Voltage: store.ClientItemVoltage110},
	"沙發":   {Plan: store.ClientItemBuy, WidthMm: 2300, DepthMm: 900, HeightMm: 800},
	"主臥床墊": {Plan: store.ClientItemKeep, WidthMm: 1820, DepthMm: 1880, HeightMm: 250},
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

const quoteDiscount = 12_510

var quoteItems = []domain.LineItem{
	line("拆除", "", "地面保護工程", "坪", 26_000, 350, 230),
	line("拆除", "", "電梯及公共區域保護", "式", 1_000, 6_000, 4_000),
	line("拆除", "廚房", "舊櫥櫃拆除", "式", 1_000, 12_000, 8_000),
	line("拆除", "", "地坪磁磚打除", "坪", 12_000, 1_800, 1_250),
	line("拆除", "", "廢棄物清運", "車", 3_000, 8_000, 6_000),
	line("水電", "", "全室配電線路更新", "式", 1_000, 118_000, 84_000),
	line("水電", "", "冷熱水管更新", "式", 1_000, 36_000, 26_000),
	line("水電", "", "插座開關新增", "處", 26_000, 1_500, 1_000),
	line("水電", "", "燈具迴路配線", "處", 27_000, 1_200, 800),
	line("泥作", "浴室", "浴室地壁防水", "坪", 7_000, 2_800, 1_900),
	line("泥作", "浴室", "浴室地壁磁磚", "坪", 7_500, 6_800, 4_900),
	line("泥作", "廚房", "地坪木紋磚鋪設", "坪", 5_000, 6_200, 4_400),
	line("木作", "", "平釘天花板", "坪", 25_000, 3_600, 2_600),
	line("木作", "客廳", "間接照明燈溝", "尺", 32_000, 400, 270),
	line("木作", "客廳", "橡木格柵牆", "尺", 6_000, 2_800, 1_900),
	line("木作", "", "窗簾盒", "尺", 28_000, 380, 250),
	line("木作", "", "木作門片及門框", "樘", 4_000, 11_500, 8_200),
	line("油漆", "", "天花板乳膠漆", "坪", 25_000, 850, 580),
	line("油漆", "", "壁面乳膠漆", "坪", 62_000, 850, 580),
	line("系統櫃", "客廳", "系統電視櫃", "尺", 9_000, 5_000, 3_600),
	line("系統櫃", "玄關", "系統鞋櫃", "尺", 5_000, 5_800, 4_200),
	line("系統櫃", "主臥", "系統衣櫃", "尺", 10_000, 6_400, 4_700),
	line("系統櫃", "次臥", "系統衣櫃", "尺", 6_000, 6_200, 4_500),
	line("系統櫃", "廚房", "中島櫃體", "尺", 6_000, 6_500, 4_700),
	line("系統櫃", "廚房", "中島石英石檯面", "尺", 6_000, 4_000, 2_900),
	line("地板", "", "超耐磨木地板", "坪", 19_000, 3_900, 2_700),
	line("地板", "", "踢腳板", "尺", 197_000, 60, 40),
	line("燈具", "", "崁燈", "組", 22_000, 650, 400),
	line("燈具", "", "墨綠吊燈", "組", 5_000, 2_600, 1_800),
	line("清潔", "", "細清", "坪", 28_000, 400, 270),
}

var quoteExclusions = []string{"冷氣設備與配管", "廚具與三機", "衛浴設備與淋浴拉門", "窗簾", "家電與活動家具", "管委會保證金與清潔費"}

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
	outlet("客廳", "雙插", 3, 30, "電視櫃"), outlet("客廳", "網路", 1, 30, "電視櫃"), outlet("客廳", "雙插", 2, 30, "沙發兩側"), outlet("客廳", "雙切開關", 2, 120, "主燈"), outlet("客廳", "燈具出線", 8, 0, "天花崁燈"),
	outlet("廚房", "專用迴路", 1, 180, "冰箱"), outlet("廚房", "專用迴路", 1, 110, "電鍋、烤箱"), outlet("廚房", "雙插", 2, 110, "流理台"), outlet("廚房", "雙插", 1, 60, "中島"),
	outlet("廚房", "雙切開關", 1, 120, "入口"), outlet("廚房", "燈具出線", 4, 0, "天花崁燈"), outlet("廚房", "燈具出線", 3, 0, "中島吊燈"),
	outlet("主臥", "雙插", 2, 60, "床頭兩側"), outlet("主臥", "雙切開關", 2, 120, "門口、床頭各一"), outlet("主臥", "燈具出線", 4, 0, "天花崁燈"), outlet("主臥", "燈具出線", 2, 0, "床頭吊燈"),
	outlet("次臥", "雙插", 2, 30, "書桌"), outlet("次臥", "單切開關", 1, 120, "門口"), outlet("次臥", "燈具出線", 3, 0, "天花崁燈"),
	outlet("書房", "雙插", 1, 30, "書桌"), outlet("書房", "網路", 1, 30, "書桌"), outlet("書房", "單切開關", 1, 120, "門口"), outlet("書房", "燈具出線", 2, 0, "天花崁燈"),
	outlet("浴室", "單插", 1, 120, "吹風機"), outlet("浴室", "單切開關", 1, 120, "門口"), outlet("浴室", "燈具出線", 1, 0, "天花崁燈"),
}

func light(space, kind string, quantity, watts, kelvin int, purpose, hole string) store.LightSpec {
	return store.LightSpec{Space: space, Kind: kind, Quantity: quantity, Watts: &watts, Kelvin: &kelvin, Purpose: purpose, Hole: hole}
}

func lightStrip(space string, lengthCm, watts, kelvin int, purpose string) store.LightSpec {
	spec := light(space, "燈條", 1, watts, kelvin, purpose, "")
	spec.LengthCm = &lengthCm
	return spec
}

var lights = []store.LightSpec{
	light("客廳", "嵌燈", 8, 9, 3000, "天花", "9.5 公分"), light("客廳", "軌道燈", 3, 10, 3000, "臥榻上方", ""), lightStrip("客廳", 430, 10, 3000, "電視牆上方燈溝"),
	light("廚房", "嵌燈", 4, 18, 4000, "天花", "9.5 公分"), light("廚房", "吊燈", 3, 8, 3000, "中島", ""),
	light("主臥", "嵌燈", 4, 7, 3000, "天花", "7.5 公分"), light("主臥", "吊燈", 2, 5, 2700, "床頭", ""),
	light("次臥", "嵌燈", 3, 9, 3000, "天花", "9.5 公分"),
	light("書房", "嵌燈", 2, 12, 4000, "天花", "9.5 公分"),
	light("浴室", "嵌燈", 1, 18, 4000, "天花", "9.5 公分"),
}

func cabinet(space, name string, form store.CabinetForm, widthCm, depthCm, heightCm int, interior string, holds store.CabinetHolds) store.CabinetSpec {
	spec := store.CabinetSpec{Space: space, Name: name, Kind: store.CabinetSystem, Form: form, WidthCm: &widthCm, DepthCm: &depthCm, Door: "霧面橡木紋", Board: "塑合板 E0", Hardware: "緩衝鉸鏈", Interior: interior, Holds: holds}
	if heightCm > 0 {
		spec.HeightCm = &heightCm
	} else {
		spec.ToCeiling = true
	}
	return spec
}

var cabinets = []store.CabinetSpec{
	cabinet("客廳", "電視櫃", store.CabinetLow, 270, 40, 45, "三抽、中間放機上盒", store.HoldsOther),
	cabinet("玄關", "鞋櫃", store.CabinetTall, 150, 38, 0, "活動層板，中段留 30 公分放鑰匙", store.HoldsShoes),
	cabinet("主臥", "衣櫃", store.CabinetTall, 300, 60, 0, "吊桿兩段、最上層放棉被", store.HoldsClothes),
	cabinet("次臥", "衣櫃", store.CabinetTall, 180, 60, 0, "吊桿降低，孩子自己拿得到", store.HoldsClothes),
	cabinet("廚房", "中島", store.CabinetMid, 180, 90, 90, "靠走道側留 30 公分放腳，另一側三抽", store.HoldsOther),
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
	{trade: "拆除", crew: "阿國師傅（範例）", from: -26, to: -22, agreedPay: 48_000},
	{trade: "水電", crew: "阿明師傅（範例）", from: -21, to: -15, agreedPay: 140_000},
	{trade: "泥作", crew: "陳師傅（範例）", from: -14, to: -5, agreedPay: 62_000},
	{trade: "木作", crew: "阿昌師傅（範例）", from: -4, to: 4, agreedPay: 126_000, linked: true, note: "窗邊臥榻有加做，尺寸看變更單。",
		standards: []string{"天花板骨架間距 30 公分", "維修孔位置先跟我確認"}},
	{trade: "油漆", crew: "小林師傅（範例）", from: 6, to: 11, agreedPay: 46_000, linked: true, standards: []string{"批土兩次、面漆兩次", "主牆霧綠先試色給我看"}},
	{trade: "系統櫃", crew: "系統櫃廠商（範例）", from: 13, to: 15},
	{trade: "地板", crew: "地板廠商（範例）", from: 16, to: 17},
	{trade: "燈具", crew: "阿明師傅（範例）", from: 18, to: 18},
	{trade: "清潔", crew: "清潔班（範例）", from: 19, to: 19},
}

const (
	arrivedOnSite = "arrived"
	stillComing   = "coming"
	crewBrings    = "crew"
)

type material struct {
	picture string
	supply  string
	vendor  string
	arrives int
	choice  store.SelectionInput
}

var materials = []material{
	{picture: "swatch-tile", supply: arrivedOnSite, vendor: "磁磚行（範例）", arrives: -15, choice: store.SelectionInput{Location: "浴室", Item: "壁磚", Spec: "霧面米灰 30×60 公分", Trade: "泥作"}},
	{picture: "swatch-floor-tile", supply: arrivedOnSite, vendor: "磁磚行（範例）", arrives: -15, choice: store.SelectionInput{Location: "浴室", Item: "地磚", Spec: "霧綠止滑磚 20×20 公分", Trade: "泥作"}},
	{picture: "swatch-wood-tile", supply: arrivedOnSite, vendor: "磁磚行（範例）", arrives: -15, choice: store.SelectionInput{Location: "廚房", Item: "地磚", Spec: "橡木色木紋磚 20×120 公分", Trade: "泥作"}},
	{picture: "swatch-slat", supply: arrivedOnSite, vendor: "木料行（範例）", arrives: -5, choice: store.SelectionInput{Location: "客廳", Item: "格柵牆", Spec: "橡木實木皮，間距 2 公分", Trade: "木作"}},
	{picture: "swatch-paint", supply: crewBrings, choice: store.SelectionInput{Location: "客廳", Item: "主牆漆", Spec: "霧綠乳膠漆", Trade: "油漆"}},
	{picture: "swatch-white", supply: crewBrings, choice: store.SelectionInput{Location: "全室", Item: "牆面與天花漆", Spec: "暖白乳膠漆", Trade: "油漆"}},
	{picture: "swatch-door", supply: crewBrings, choice: store.SelectionInput{Location: "全室", Item: "系統櫃門板", Spec: "霧面橡木紋", Trade: "系統櫃"}},
	{picture: "swatch-oak", supply: stillComing, vendor: "地板廠商（範例）", arrives: 12, choice: store.SelectionInput{Location: "全室", Item: "木地板", Spec: "超耐磨橡木紋 8 mm", Trade: "地板"}},
	{picture: "swatch-skirting", supply: crewBrings, choice: store.SelectionInput{Location: "全室", Item: "踢腳板", Spec: "同地板橡木色，高 6 公分", Trade: "地板"}},
	{picture: "lamp-island", supply: stillComing, vendor: "燈具行（範例）", arrives: 14, choice: store.SelectionInput{Location: "廚房", Item: "中島吊燈", Spec: "墨綠金屬罩 直徑 30 公分，3 盞", Trade: "燈具"}},
	{picture: "lamp-bedside", supply: stillComing, vendor: "燈具行（範例）", arrives: 14, choice: store.SelectionInput{Location: "主臥", Item: "床頭吊燈", Spec: "墨綠金屬罩 直徑 25 公分，2 盞", Trade: "燈具"}},
}

const counterLeadDays = 10

var counterOptions = []material{
	{picture: "counter-white", choice: store.SelectionInput{Location: "廚房", Item: "中島檯面", Spec: "雪白細紋石英石", Trade: "系統櫃"}},
	{picture: "counter-grey", choice: store.SelectionInput{Location: "廚房", Item: "中島檯面", Spec: "暖灰石英石", Note: "比較耐髒，配橡木櫃體顏色會重一點", Trade: "系統櫃"}},
}

type surfaceFinish struct {
	space    string
	surface  store.SurfaceKind
	material string
	parts    []surfacePart
}

type surfacePart struct {
	name              string
	widthCm, heightCm int
	material          string
}

var surfaces = []surfaceFinish{
	{space: "客廳", surface: store.SurfaceFloor, material: "swatch-oak"},
	{space: "客廳", surface: store.SurfaceWall, material: "swatch-white", parts: []surfacePart{{"主牆", 370, 285, "swatch-paint"}, {"格柵牆", 170, 285, "swatch-slat"}}},
	{space: "客廳", surface: store.SurfaceCeiling, material: "swatch-white"},
	{space: "客廳", surface: store.SurfaceSkirting, material: "swatch-skirting"},
	{space: "廚房", surface: store.SurfaceFloor, material: "swatch-wood-tile"},
	{space: "廚房", surface: store.SurfaceWall, material: "swatch-white"},
	{space: "廚房", surface: store.SurfaceCeiling, material: "swatch-white"},
	{space: "廚房", surface: store.SurfaceSkirting},
	{space: "主臥", surface: store.SurfaceFloor, material: "swatch-oak"},
	{space: "主臥", surface: store.SurfaceWall, material: "swatch-white"},
	{space: "主臥", surface: store.SurfaceCeiling, material: "swatch-white"},
	{space: "主臥", surface: store.SurfaceSkirting, material: "swatch-skirting"},
	{space: "次臥", surface: store.SurfaceFloor, material: "swatch-oak"},
	{space: "次臥", surface: store.SurfaceWall, material: "swatch-white"},
	{space: "次臥", surface: store.SurfaceCeiling, material: "swatch-white"},
	{space: "次臥", surface: store.SurfaceSkirting, material: "swatch-skirting"},
	{space: "書房", surface: store.SurfaceFloor, material: "swatch-oak"},
	{space: "書房", surface: store.SurfaceWall, material: "swatch-white"},
	{space: "書房", surface: store.SurfaceCeiling, material: "swatch-white"},
	{space: "書房", surface: store.SurfaceSkirting, material: "swatch-skirting"},
	{space: "浴室", surface: store.SurfaceFloor, material: "swatch-floor-tile"},
	{space: "浴室", surface: store.SurfaceWall, material: "swatch-tile"},
	{space: "浴室", surface: store.SurfaceCeiling, material: "swatch-white"},
	{space: "浴室", surface: store.SurfaceSkirting},
}

type planSpot struct {
	xCm, yCm float64
}

type planItem struct {
	kind                 store.PlanPinKind
	space, name, purpose string
}

type planMark struct {
	planSpot
	planItem
}

func (spot planSpot) onSheet() (x, y float64) {
	const sheetWidth, sheetHeight, left, top, pixelsPerCm = 1600, 1200, 150, 170, 1.05
	return (left + spot.xCm*pixelsPerCm) / sheetWidth, (top + spot.yCm*pixelsPerCm) / sheetHeight
}

var layoutMarks = []planMark{
	{planSpot{190, 445}, planItem{store.PlanCabinet, "客廳", "電視櫃", ""}},
	{planSpot{420, 130}, planItem{store.PlanCabinet, "主臥", "衣櫃", ""}},
	{planSpot{832, 100}, planItem{store.PlanCabinet, "次臥", "衣櫃", ""}},
	{planSpot{1110, 355}, planItem{store.PlanCabinet, "玄關", "鞋櫃", ""}},
	{planSpot{675, 655}, planItem{store.PlanCabinet, "廚房", "中島", ""}},
	{planSpot{455, 800}, planItem{store.PlanSelection, "客廳", "格柵牆", ""}},
	{planSpot{640, 725}, planItem{store.PlanSelection, "廚房", "地磚", ""}},
	{planSpot{1205, 795}, planItem{store.PlanSelection, "浴室", "地磚", ""}},
	{planSpot{600, 350}, planItem{store.PlanSelection, "全室", "木地板", ""}},
	{planSpot{1035, 30}, planItem{store.PlanNote, "", "需求：書桌靠窗", ""}},
	{planSpot{1100, 735}, planItem{store.PlanNote, "", "需求：乾濕分離，拉門業主自己買", ""}},
}

const chairNote = "窗邊留空，想放一張單椅"

var (
	mainWallMark     = planMark{planSpot{60, 800}, planItem{store.PlanSelection, "客廳", "主牆漆", ""}}
	laterLayoutMarks = []planMark{{planSpot{805, 620}, planItem{store.PlanSelection, "廚房", "中島檯面", ""}}, {planSpot{30, 610}, planItem{store.PlanNote, "", "需求：窗邊坐臥，下面收玩具", ""}}}
	firstLayoutMarks = append([]planMark{{planSpot{250, 800}, mainWallMark.planItem}, {planSpot{45, 610}, planItem{store.PlanNote, "", chairNote, ""}}}, layoutMarks...)
)

var electricMarks = []planMark{
	{planSpot{105, 456}, planItem{store.PlanOutlet, "客廳", "雙插", "電視櫃"}},
	{planSpot{330, 456}, planItem{store.PlanOutlet, "客廳", "網路", "電視櫃"}},
	{planSpot{130, 712}, planItem{store.PlanOutlet, "客廳", "雙插", "沙發兩側"}},
	{planSpot{400, 712}, planItem{store.PlanOutlet, "客廳", "雙插", "沙發兩側"}},
	{planSpot{370, 420}, planItem{store.PlanOutlet, "客廳", "雙切開關", "主燈"}},
	{planSpot{275, 490}, planItem{store.PlanOutlet, "客廳", "燈具出線", "天花崁燈"}},
	{planSpot{75, 58}, planItem{store.PlanOutlet, "主臥", "雙插", "床頭兩側"}},
	{planSpot{320, 376}, planItem{store.PlanOutlet, "主臥", "雙切開關", "門口、床頭各一"}},
	{planSpot{310, 55}, planItem{store.PlanOutlet, "主臥", "燈具出線", "床頭吊燈"}},
	{planSpot{975, 75}, planItem{store.PlanOutlet, "次臥", "雙插", "書桌"}},
	{planSpot{535, 80}, planItem{store.PlanOutlet, "書房", "雙插", "書桌"}},
	{planSpot{660, 80}, planItem{store.PlanOutlet, "書房", "網路", "書桌"}},
	{planSpot{700, 600}, planItem{store.PlanOutlet, "廚房", "雙插", "中島"}},
	{planSpot{790, 635}, planItem{store.PlanOutlet, "廚房", "燈具出線", "中島吊燈"}},
	{planSpot{700, 748}, planItem{store.PlanOutlet, "廚房", "雙插", "流理台"}},
	{planSpot{920, 748}, planItem{store.PlanOutlet, "廚房", "專用迴路", "電鍋、烤箱"}},
	{planSpot{1000, 738}, planItem{store.PlanOutlet, "廚房", "專用迴路", "冰箱"}},
	{planSpot{1070, 628}, planItem{store.PlanOutlet, "浴室", "單插", "吹風機"}},
}

var handoverItems = []store.HandoverItemInput{
	{Name: "大門鑰匙", Quantity: 3},
	{Name: "社區感應扣", Quantity: 2},
	{Name: "備用木地板", Quantity: 1, Note: "一箱，放主臥衣櫃上層"},
	{Name: "備用壁磚", Quantity: 4, Note: "浴室霧面米灰"},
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
	{"swatch-floor-tile", -31}, {"swatch-wood-tile", -31}, {"swatch-slat", -31}, {"swatch-white", -31}, {"swatch-door", -31}, {"swatch-skirting", -31}, {"lamp-island", -31}, {"lamp-bedside", -31},
	{"counter-white", -6}, {"counter-grey", -6},
	{"demolition", -22}, {"wiring", -16}, {"bath-tiles", -6}, {"carpentry-frame", -3}, {"carpentry-board", -1}, {"tile-chip", -1},
}
