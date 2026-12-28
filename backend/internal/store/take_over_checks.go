package store

import (
	"context"
	"slices"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

const maxTakeOverLines = 5

var DefaultTakeOverChecks = []WorkStandardList{
	{Trade: "水電/弱電", Lines: []string{"要施工的地方清空了，走得進去", "之前留的管線和出線盒都還在，沒有被蓋住", "牆面、天花板沒有撞破或裂開", "做好的磁磚、木作、油漆沒有刮傷"}},
	{Trade: "泥作", Lines: []string{"牆面、地面打乾淨，沒有鬆動的水泥塊", "水管試過壓不漏，管線都固定好", "出線盒、排水孔的位置和圖一樣", "要貼磚的地方，防水試過水不漏"}},
	{Trade: "防水", Lines: []string{"牆面、地面打底做好，已經乾了", "牆角和水管四周沒有裂縫、破洞", "水管試過壓，沒有漏", "排水孔沒有堵住"}},
	{Trade: "磁磚/石材", Lines: []string{"防水試過水，沒有漏", "地面往排水孔斜，不會積水", "牆面、地面平整，沒有鬆動", "水管出口、排水孔的位置和圖一樣"}},
	{Trade: "鋁窗", Lines: []string{"窗框四周打乾淨，沒有鬆動的水泥塊", "窗洞尺寸和丈量時一樣", "窗邊的牆沒有滲水"}},
	{Trade: "空調/冷氣", Lines: []string{"裝機的位置清空了，和圖一樣", "冷氣專用的電源留好了", "之前留的管線沒有壓扁、沒有被釘到", "做好的天花板、牆面沒有刮傷"}},
	{Trade: "木作", Lines: []string{"要封起來的管線都做完了，水管試過壓", "冷氣排水試過，排得掉", "出線的位置和圖一樣，線留得夠長", "牆面、地面乾了，沒有滲水"}},
	{Trade: "油漆", Lines: []string{"板子接縫有留縫，沒有翹起來", "釘頭沒有凸出來", "轉角平直，沒有撞凹", "牆面、天花板沒有水痕", "地板、門框、玻璃沒有刮傷"}},
	{Trade: "系統櫃", Lines: []string{"牆面垂直，沒有凸出來的地方", "地面水平，沒有明顯高低差", "尺寸和丈量時一樣", "插座、開關的位置和圖一樣", "油漆乾了，沒有刮傷"}},
	{Trade: "廚具", Lines: []string{"牆面垂直、地面水平", "磁磚貼好了，沒有裂", "水管、排水、瓦斯、插座的位置和圖一樣", "尺寸和丈量時一樣"}},
	{Trade: "玻璃", Lines: []string{"磁磚貼好了，沒有裂", "牆面垂直，尺寸和丈量時一樣", "要打膠的地方是乾的"}},
	{Trade: "地板/木地板", Lines: []string{"地面平整，沒有明顯高低差", "地面乾了，沒有潮濕", "地面清乾淨，沒有釘子和水泥塊", "門下面有留地板的厚度", "牆面、櫃子沒有刮傷"}},
	{Trade: "清潔/細清/粗清", Lines: []string{"磁磚、地板、玻璃沒有刮傷", "櫃子、檯面沒有撞到或掉漆", "排水孔沒有堵住", "有水有電可以用"}},
}

var takeOverBook = tradeLineBook{table: "studio_take_over_checks", what: "take-over check", maxLines: maxTakeOverLines, defaults: DefaultTakeOverChecks}

func (s *Store) ListTakeOverChecks(ctx context.Context) ([]WorkStandardList, error) {
	return s.tradeLines(ctx, takeOverBook)
}

func (s *Store) ReplaceTakeOverChecks(ctx context.Context, inputs []WorkStandardListInput) ([]WorkStandardList, error) {
	return s.replaceTradeLines(ctx, takeOverBook, inputs)
}

func (s *Store) ResetTakeOverChecks(ctx context.Context) ([]WorkStandardList, error) {
	return s.resetTradeLines(ctx, takeOverBook)
}

func TakeOverLinesFor(lists []WorkStandardList, trade string) []string {
	return linesOfTrade(lists, trade, maxTakeOverLines)
}

func linesOfTrade(lists []WorkStandardList, trade string, most int) []string {
	matching := [][]string{}
	for _, wanted := range domain.SplitTrades(trade) {
		for _, list := range lists {
			if slices.ContainsFunc(domain.SplitTrades(list.Trade), func(listed string) bool { return domain.SameTrade(listed, wanted) }) {
				matching = append(matching, list.Lines)
			}
		}
	}
	lines := []string{}
	for row := range most {
		for _, list := range matching {
			if row < len(list) && len(lines) < most && !slices.Contains(lines, list[row]) {
				lines = append(lines, list[row])
			}
		}
	}
	return lines
}
