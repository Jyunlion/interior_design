package domain

import (
	"slices"
	"strings"
)

type FurnishingFit string

const (
	FurnishingYes     FurnishingFit = "yes"
	FurnishingNo      FurnishingFit = "no"
	FurnishingUnknown FurnishingFit = "unknown"

	FurnishingTrade = "軟裝"
)

var (
	furnishingTrades = []string{"軟裝", "軟件", "擺場", "家具", "傢俱", "窗簾", "地毯", "寢具", "燈飾", "飾品", "家飾"}
	curtainNames     = []string{"窗簾", "捲簾", "百葉簾", "百葉窗", "木百葉", "羅馬簾", "風琴簾", "調光簾", "斑馬簾", "蜂巢簾", "紗簾", "布簾", "窗紗", "遮光簾", "直立簾", "垂直簾", "電動簾"}
	lampNames        = []string{"吊燈", "落地燈", "立燈", "釣魚燈", "檯燈", "台燈", "桌燈", "床頭燈", "夜燈", "壁燈", "閱讀燈", "夾燈"}
	furnitureNames   = []string{"沙發", "沙發床", "沙發組", "貴妃椅", "躺椅", "單椅", "餐椅", "書椅", "吧台椅", "吧檯椅", "椅", "椅子", "椅凳", "腳凳", "矮凳", "凳", "凳子", "長凳", "床尾凳", "懶骨頭", "茶几", "邊几", "角几", "床邊几", "餐桌", "書桌", "桌子", "圓桌", "桌", "梳妝台", "化妝台",
		"床", "床架", "床墊", "床組", "屏風", "衣帽架", "地毯", "地墊", "踏墊", "地毯墊", "寢具", "床單", "床包", "床包組", "床罩", "被套", "棉被", "羽絨被", "涼被", "枕頭", "枕套", "保潔墊", "毯子", "蓋毯", "抱枕", "靠枕", "坐墊", "椅墊", "桌巾",
		"掛畫", "畫", "畫作", "裝飾畫", "掛毯", "海報", "相框", "花器", "花瓶", "花盆", "盆栽", "植栽", "植物", "綠植", "盆景", "乾燥花", "擺飾", "擺件", "飾品", "掛鐘", "時鐘"}
	mirrorNames  = []string{"全身鏡", "連身鏡", "穿衣鏡", "立鏡", "落地鏡", "掛鏡", "圓鏡", "化妝鏡", "桌鏡", "裝飾鏡", "鏡子"}
	storageNames = []string{"床頭櫃", "斗櫃", "五斗櫃", "邊櫃", "餐邊櫃", "電視櫃", "書架", "層架", "置物架", "收納架", "掛衣架", "吊衣架", "活動衣架", "酒架", "衣櫥", "收納櫃"}
	looseWords   = []string{"活動", "獨立", "現成", "移動"}
	builtInWords = []string{"系統", "木作", "木工", "嵌入", "崁入", "內嵌", "入牆", "固定"}
	fittedWords  = []string{"訂製", "訂做", "客製", "懸空", "懸吊", "到頂", "鐵件", "浴", "衛", "廚"}
	lampTrades   = []string{"燈", "水電"}
)

func furnishingName(name string) string {
	plain := plainSpace(name)
	for _, bracket := range []string{"(", "[", "「"} {
		if at := strings.Index(plain, bracket); at > 0 {
			plain = plain[:at]
		}
	}
	return strings.TrimRight(plain, "0123456789abcdefgx×*一二三四五六")
}

func namedLike(name string, words []string) bool {
	return slices.ContainsFunc(words, func(word string) bool { return strings.HasSuffix(name, word) })
}

func looseFurniture(name string) bool {
	switch {
	case containsAny(name, builtInWords):
		return false
	case namedLike(name, furnitureNames):
		return true
	case containsAny(name, fittedWords):
		return false
	}
	return namedLike(name, mirrorNames) || namedLike(name, storageNames) || strings.HasSuffix(name, "櫃") && containsAny(name, looseWords)
}

func IsCurtain(trade, name string) bool {
	return tradeHas(trade, curtainWords) || namedLike(furnishingName(name), curtainNames)
}

func IsLooseLamp(name string) bool {
	return namedLike(furnishingName(name), lampNames)
}

func FurnishingFitOf(trade, name string) FurnishingFit {
	plain := furnishingName(name)
	loose := looseFurniture(plain) || namedLike(plain, curtainNames) || namedLike(plain, lampNames)
	switch {
	case tradeHas(trade, furnishingTrades):
		return FurnishingYes
	case strings.TrimSpace(trade) == "":
		if loose {
			return FurnishingYes
		}
		return FurnishingUnknown
	case tradeHas(trade, lampTrades) && namedLike(plain, lampNames):
		return FurnishingYes
	}
	return FurnishingNo
}

func FurnishingTradeOf(name string) string {
	if IsCurtain("", name) {
		return "窗簾"
	}
	return FurnishingTrade
}
