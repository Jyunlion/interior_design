package store

import "strings"

var searchSynonymGroups = [][]string{
	{"漏水", "滲水", "漏雨"},
	{"壁癌", "白華"},
	{"系統櫃", "系統家具", "系統傢俱"},
	{"天花板", "天花"},
	{"油漆", "塗裝", "粉刷"},
	{"磁磚", "瓷磚"},
	{"冷氣", "空調"},
	{"浴室", "衛浴", "廁所", "浴廁"},
	{"抽油煙機", "排油煙機"},
	{"抽風機", "排風扇", "換氣扇", "排風機"},
	{"洗手台", "洗手臺", "面盆", "洗臉盆"},
	{"流理台", "流理臺"},
	{"檯面", "台面"},
	{"崁燈", "嵌燈", "筒燈"},
	{"衣櫃", "衣櫥"},
	{"矽利康", "矽力康", "silicone"},
	{"拆除", "打除"},
	{"泥作", "土水"},
}

func ExpandSearchTerm(term string) []string {
	key := strings.ToLower(term)
	for _, group := range searchSynonymGroups {
		for _, word := range group {
			if strings.ToLower(word) != key {
				continue
			}
			expanded := []string{term}
			for _, other := range group {
				if other != word {
					expanded = append(expanded, other)
				}
			}
			return expanded
		}
	}
	return []string{term}
}
