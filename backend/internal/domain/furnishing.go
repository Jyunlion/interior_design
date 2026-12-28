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
	curtainNames     = []string{"窗簾", "捲簾", "百葉簾", "百葉窗", "羅馬簾", "風琴簾", "調光簾", "蜂巢簾", "紗簾", "布簾", "窗紗", "遮光簾", "直立簾"}
	lampNames        = []string{"吊燈", "落地燈", "立燈", "檯燈", "台燈", "桌燈", "床頭燈", "壁燈", "閱讀燈", "夾燈"}
	furnitureNames   = []string{"沙發", "沙發床", "貴妃椅", "躺椅", "單椅", "餐椅", "書椅", "吧台椅", "吧檯椅", "椅", "椅子", "椅凳", "腳凳", "矮凳", "凳", "凳子", "長凳", "床尾凳", "茶几", "邊几", "床邊几", "餐桌", "書桌", "桌子", "圓桌", "桌", "梳妝台",
		"床", "床架", "床墊", "床組", "床頭櫃", "斗櫃", "邊櫃", "屏風", "衣帽架", "地毯", "地墊", "寢具", "床單", "抱枕", "靠枕", "掛畫", "畫", "裝飾畫", "全身鏡", "穿衣鏡", "立鏡", "花器", "花瓶", "盆栽", "植栽", "擺飾", "飾品", "掛鐘", "時鐘"}
	lampTrades = []string{"燈", "水電"}
)

func furnishingName(name string) string {
	plain := plainSpace(name)
	for _, bracket := range []string{"(", "[", "「"} {
		if at := strings.Index(plain, bracket); at > 0 {
			plain = plain[:at]
		}
	}
	return strings.TrimRight(plain, "0123456789abcdefg一二三四五六")
}

func namedLike(name string, words []string) bool {
	return slices.ContainsFunc(words, func(word string) bool { return strings.HasSuffix(name, word) })
}

func IsCurtain(trade, name string) bool {
	return tradeHas(trade, curtainWords) || namedLike(furnishingName(name), curtainNames)
}

func IsLooseLamp(name string) bool {
	return namedLike(furnishingName(name), lampNames)
}

func FurnishingFitOf(trade, name string) FurnishingFit {
	plain := furnishingName(name)
	loose := namedLike(plain, furnitureNames) || namedLike(plain, curtainNames) || namedLike(plain, lampNames)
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
