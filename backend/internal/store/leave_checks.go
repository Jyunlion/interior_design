package store

import (
	"context"
	"slices"
)

const (
	EveryTradeLeaves = "每個工種"
	LastOneLeaves    = "最後離開的人"
	maxLeaveLines    = 5
)

var DefaultLeaveChecks = []WorkStandardList{
	{Trade: EveryTradeLeaves, Lines: []string{"水龍頭關緊，沒有滴水", "用完的電都關了，延長線拔掉", "垃圾帶走或集中好"}},
	{Trade: LastOneLeaves, Lines: []string{"窗戶關好", "大門鎖好，鑰匙收好"}},
	{Trade: "水電/弱電", Lines: []string{"還沒接好的水管都塞住了"}},
	{Trade: "油漆", Lines: []string{"油漆、溶劑的蓋子都蓋緊"}},
}

var leaveBook = tradeLineBook{table: "studio_leave_checks", what: "leave check", maxLines: maxLeaveLines, defaults: DefaultLeaveChecks}

func (s *Store) ListLeaveChecks(ctx context.Context) ([]WorkStandardList, error) {
	return s.tradeLines(ctx, leaveBook)
}

func (s *Store) ReplaceLeaveChecks(ctx context.Context, inputs []WorkStandardListInput) ([]WorkStandardList, error) {
	return s.replaceTradeLines(ctx, leaveBook, inputs)
}

func (s *Store) ResetLeaveChecks(ctx context.Context) ([]WorkStandardList, error) {
	return s.resetTradeLines(ctx, leaveBook)
}

func leaveLinesOf(lists []WorkStandardList, group string) []string {
	at := slices.IndexFunc(lists, func(list WorkStandardList) bool { return list.Trade == group })
	if at < 0 {
		return []string{}
	}
	return lists[at].Lines
}

func leaveLinesFor(lists []WorkStandardList, trade string) []string {
	lines := slices.Clone(leaveLinesOf(lists, EveryTradeLeaves))
	for _, line := range linesOfTrade(lists, trade, maxLeaveLines) {
		if !slices.Contains(lines, line) {
			lines = append(lines, line)
		}
	}
	return lines
}
