package store

import (
	"context"
	"encoding/json"
	"fmt"
	"slices"
)

const (
	maxStandardLists     = 30
	maxStandardTradeRune = 20
	maxStandards         = 20
	maxStandardRune      = 60
)

type WorkStandardListInput struct {
	Trade string   `json:"trade"`
	Lines []string `json:"lines"`
}

type WorkStandardList = WorkStandardListInput

type CrewStandard struct {
	Text string `json:"text"`
	New  bool   `json:"new"`
}

var DefaultWorkStandards = []WorkStandardList{
	{Trade: "拆除", Lines: []string{"動工前先關水關電", "要保留的東西先跟我確認，並做好保護", "電梯與公共走道鋪好保護", "廢料當天清走"}},
	{Trade: "水電", Lines: []string{"插座離地 30 公分，圖上有標高度的照圖", "開關離地 120 公分，同一面牆要對齊", "管線走向要改，先問我再動", "水管完成先試壓，確認不漏再封"}},
	{Trade: "弱電", Lines: []string{"每條網路線都要測通", "線頭貼標籤，寫清楚到哪個房間"}},
	{Trade: "防水", Lines: []string{"防水做兩底三度，前一層乾了再做下一層", "淋浴區牆面做到 200 公分高", "牆角、門檻與管線根部要加強", "做完先試水，確認不漏再貼磚"}},
	{Trade: "磁磚/泥作", Lines: []string{"磁磚留縫 2 mm", "先排磚給我看，切過的磚放在不明顯的地方", "浴室與陽台地面往地排洩水，不能積水", "轉角收邊方式先跟我確認"}},
	{Trade: "空調/冷氣", Lines: []string{"排水管要有坡度，裝好試排水", "冷媒管保溫要包完整", "室內機與維修孔的位置先跟我確認"}},
	{Trade: "木作", Lines: []string{"天花板留維修孔，位置先跟我確認", "板材之間留縫，方便油漆補土", "掛電視與吊櫃的位置要加補強板"}},
	{Trade: "油漆", Lines: []string{"地板、門框與插座先貼好保護", "批土磨平後打側光檢查，再上面漆", "先刷一小塊給我看顏色"}},
	{Trade: "系統櫃", Lines: []string{"現場複量尺寸後再下單", "門片縫隙要一致", "靠牆的縫打矽利康收邊"}},
	{Trade: "地板", Lines: []string{"靠牆留伸縮縫，用踢腳板蓋住", "拼貼方向先跟我確認"}},
}

var workStandardBook = tradeLineBook{table: "studio_work_standards", what: "work standard", maxLines: maxStandards, defaults: DefaultWorkStandards}

func normalizeStandards(lines []string) ([]string, error) {
	return distinctLines(lines, workStandardBook.what, maxStandards, maxStandardRune)
}

func (s *Store) ListWorkStandards(ctx context.Context) ([]WorkStandardList, error) {
	return s.tradeLines(ctx, workStandardBook)
}

func (s *Store) ReplaceWorkStandards(ctx context.Context, inputs []WorkStandardListInput) ([]WorkStandardList, error) {
	return s.replaceTradeLines(ctx, workStandardBook, inputs)
}

func (s *Store) ResetWorkStandards(ctx context.Context) ([]WorkStandardList, error) {
	return s.resetTradeLines(ctx, workStandardBook)
}

func encodedStandards(lines []string) *string {
	if lines == nil {
		return nil
	}
	raw, err := json.Marshal(lines)
	if err != nil {
		return nil
	}
	encoded := string(raw)
	return &encoded
}

func (a *CrewAssignment) setStandards(raw string) error {
	if err := json.Unmarshal([]byte(raw), &a.Standards); err != nil {
		return fmt.Errorf("decode crew work standards: %w", err)
	}
	return nil
}

func (a *CrewAssignment) CrewStandards() []CrewStandard {
	standards := make([]CrewStandard, len(a.Standards))
	for i, text := range a.Standards {
		standards[i] = CrewStandard{Text: text, New: a.crewUpdate != nil && a.crewUpdate.Standards != nil && !slices.Contains(a.crewUpdate.Standards.Before, text)}
	}
	return standards
}
