package store

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"slices"
	"strings"
	"unicode/utf8"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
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

func normalizeStandards(lines []string) ([]string, error) {
	return distinctLines(lines, "work standard", maxStandards, maxStandardRune)
}

func (input WorkStandardListInput) normalized() (WorkStandardList, error) {
	list := WorkStandardList{Trade: strings.TrimSpace(input.Trade)}
	if domain.TradeKey(list.Trade) == "" {
		return list, fmt.Errorf("%w: work standard trade is required", ErrInvalid)
	}
	if utf8.RuneCountInString(list.Trade) > maxStandardTradeRune {
		return list, fmt.Errorf("%w: work standard trade is too long", ErrInvalid)
	}
	var err error
	if list.Lines, err = normalizeStandards(input.Lines); err != nil {
		return list, err
	}
	if len(list.Lines) == 0 {
		return list, fmt.Errorf("%w: work standard list needs at least one line", ErrInvalid)
	}
	return list, nil
}

func (s *Store) ListWorkStandards(ctx context.Context) ([]WorkStandardList, error) {
	var raw string
	err := s.db.QueryRowContext(ctx, `SELECT lists FROM studio_work_standards WHERE id = 1`).Scan(&raw)
	if errors.Is(err, sql.ErrNoRows) {
		return DefaultWorkStandards, nil
	}
	if err != nil {
		return nil, fmt.Errorf("get work standards: %w", err)
	}
	lists := []WorkStandardList{}
	if err := json.Unmarshal([]byte(raw), &lists); err != nil {
		return nil, fmt.Errorf("decode work standards: %w", err)
	}
	return lists, nil
}

func (s *Store) ReplaceWorkStandards(ctx context.Context, inputs []WorkStandardListInput) ([]WorkStandardList, error) {
	if len(inputs) > maxStandardLists {
		return nil, fmt.Errorf("%w: too many work standard lists", ErrInvalid)
	}
	lists := make([]WorkStandardList, 0, len(inputs))
	for _, input := range inputs {
		list, err := input.normalized()
		if err != nil {
			return nil, err
		}
		if slices.ContainsFunc(lists, func(other WorkStandardList) bool { return domain.SameTrade(other.Trade, list.Trade) }) {
			return nil, fmt.Errorf("%w: work standard trade is duplicated", ErrInvalid)
		}
		lists = append(lists, list)
	}
	raw, err := json.Marshal(lists)
	if err != nil {
		return nil, fmt.Errorf("encode work standards: %w", err)
	}
	if _, err := s.db.ExecContext(ctx,
		`INSERT INTO studio_work_standards (id, lists, updated_at) VALUES (1, ?, ?)
		 ON CONFLICT (id) DO UPDATE SET lists = EXCLUDED.lists, updated_at = EXCLUDED.updated_at`,
		string(raw), s.timestamp()); err != nil {
		return nil, fmt.Errorf("save work standards: %w", err)
	}
	return lists, nil
}

func (s *Store) ResetWorkStandards(ctx context.Context) ([]WorkStandardList, error) {
	if _, err := s.db.ExecContext(ctx, `DELETE FROM studio_work_standards WHERE id = 1`); err != nil {
		return nil, fmt.Errorf("reset work standards: %w", err)
	}
	return DefaultWorkStandards, nil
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

func (a *CrewAssignment) setStandards(current, confirmed string) error {
	if err := json.Unmarshal([]byte(current), &a.Standards); err != nil {
		return fmt.Errorf("decode crew work standards: %w", err)
	}
	if confirmed == "" {
		return nil
	}
	if err := json.Unmarshal([]byte(confirmed), &a.confirmedStandards); err != nil {
		return fmt.Errorf("decode confirmed crew work standards: %w", err)
	}
	return nil
}

func (a *CrewAssignment) CrewStandards() []CrewStandard {
	standards := make([]CrewStandard, 0, len(a.Standards))
	for _, text := range a.Standards {
		added := a.confirmedStandards != nil && !slices.Contains(a.confirmedStandards, text)
		standards = append(standards, CrewStandard{Text: text, New: added})
	}
	return standards
}
