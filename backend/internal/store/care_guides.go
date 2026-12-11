package store

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"unicode/utf8"
)

const (
	maxCareGuides          = 20
	maxCareGuideTradeRunes = 20
	maxCareGuideTips       = 8
	maxCareGuideTipRunes   = 80
)

type CareGuideInput struct {
	Trade string   `json:"trade"`
	Tips  []string `json:"tips"`
}

type CareGuide = CareGuideInput

var DefaultCareGuides = []CareGuide{
	{Trade: "防水/浴室", Tips: []string{
		"洗澡後開抽風機或窗戶通風，減少發霉。",
		"排水孔的毛髮定期清理，避免積水往牆角滲。",
		"矽利康發黑或脫落請重新施打，不要等到滲水。",
		"請勿在浴室牆面、地面自行鑽孔，會破壞防水層。",
		"樓下天花板出現水漬，請立即拍照報修。",
	}},
	{Trade: "水電", Tips: []string{
		"電暖器、烤箱等高功率電器不要共用延長線。",
		"跳電時先拔掉最後使用的電器再復歸；反覆跳電請報修。",
		"浴室、廚房的漏電斷路器每月按一次測試鈕。",
		"水管或龍頭漏水，先關止水閥再拍照報修。",
		"請勿自行增設迴路或改線，以免影響保固。",
	}},
	{Trade: "系統櫃", Tips: []string{
		"櫃體避免長時間碰水，檯面水漬隨手擦乾。",
		"層板載重有限，書本與重物請平均擺放。",
		"門片、抽屜鬆動可微調鉸鍊螺絲，請勿用力拉扯。",
		"用擰乾的濕布清潔，勿用菜瓜布或強酸鹼清潔劑。",
	}},
	{Trade: "木作", Tips: []string{
		"完工後一兩年內出現細微伸縮縫屬正常現象，回訪時可一併處理。",
		"冷氣、除濕機出風口避免直吹木作櫃與天花板。",
		"室內濕度維持 50–60%，梅雨季記得開除濕機。",
		"天花板請勿自行吊掛重物，需要時先問設計師。",
	}},
	{Trade: "油漆", Tips: []string{
		"完工一個月內牆面避免用力擦拭。",
		"一般髒污用擰乾的濕布輕擦，勿用酒精或強效清潔劑。",
		"牆面髮絲裂紋多為季節伸縮，回訪時可一併補土修飾。",
		"掛畫或貼掛勾建議用無痕產品，撕除時可能帶起漆面。",
	}},
	{Trade: "地板", Tips: []string{
		"家具腳貼上防刮墊，移動家具請抬起勿拖行。",
		"用擰乾的拖把清潔，避免大量的水或蒸氣拖把。",
		"門口放腳踏墊，減少砂粒刮傷。",
		"長時間日曬的位置可拉窗簾，減少褪色。",
	}},
	{Trade: "泥作/磁磚", Tips: []string{
		"磁磚縫發黑可用軟毛刷沾中性清潔劑刷洗。",
		"避免重物掉落敲擊，以免磁磚破裂。",
		"請勿使用鹽酸等強酸清潔劑，會傷害磁磚與填縫。",
		"磁磚膨起或敲起來有空心聲，請拍照報修。",
	}},
	{Trade: "鋁窗", Tips: []string{
		"軌道定期清除灰塵砂粒，推拉更順。",
		"窗框排水孔保持暢通，颱風前檢查是否上鎖。",
		"窗框與牆面交界滲水，請拍照報修。",
	}},
}

func (input CareGuideInput) normalized() (CareGuide, error) {
	guide := CareGuide{Trade: strings.TrimSpace(input.Trade), Tips: []string{}}
	if guide.Trade == "" {
		return guide, fmt.Errorf("%w: care guide trade is required", ErrInvalid)
	}
	if utf8.RuneCountInString(guide.Trade) > maxCareGuideTradeRunes {
		return guide, fmt.Errorf("%w: care guide trade must be at most 20 characters", ErrInvalid)
	}
	for _, tip := range input.Tips {
		tip = strings.TrimSpace(tip)
		if tip == "" {
			continue
		}
		if utf8.RuneCountInString(tip) > maxCareGuideTipRunes {
			return guide, fmt.Errorf("%w: care guide tip must be at most 80 characters", ErrInvalid)
		}
		guide.Tips = append(guide.Tips, tip)
	}
	if len(guide.Tips) == 0 {
		return guide, fmt.Errorf("%w: care guide needs at least one tip", ErrInvalid)
	}
	if len(guide.Tips) > maxCareGuideTips {
		return guide, fmt.Errorf("%w: care guide has at most 8 tips", ErrInvalid)
	}
	return guide, nil
}

func normalizeCareGuides(inputs []CareGuideInput) ([]CareGuide, error) {
	if len(inputs) > maxCareGuides {
		return nil, fmt.Errorf("%w: at most 20 care guides", ErrInvalid)
	}
	seen := map[string]bool{}
	guides := make([]CareGuide, 0, len(inputs))
	for _, input := range inputs {
		guide, err := input.normalized()
		if err != nil {
			return nil, err
		}
		if seen[guide.Trade] {
			return nil, fmt.Errorf("%w: care guide trade is duplicated", ErrInvalid)
		}
		seen[guide.Trade] = true
		guides = append(guides, guide)
	}
	return guides, nil
}

func (s *Store) ListCareGuides(ctx context.Context) ([]CareGuide, error) {
	var raw string
	err := s.db.QueryRowContext(ctx, `SELECT guides FROM studio_care_guides WHERE id = 1`).Scan(&raw)
	if errors.Is(err, sql.ErrNoRows) {
		return DefaultCareGuides, nil
	}
	if err != nil {
		return nil, fmt.Errorf("get care guides: %w", err)
	}
	guides := []CareGuide{}
	if err := json.Unmarshal([]byte(raw), &guides); err != nil {
		return nil, fmt.Errorf("decode care guides: %w", err)
	}
	return guides, nil
}

func (s *Store) ReplaceCareGuides(ctx context.Context, inputs []CareGuideInput) ([]CareGuide, error) {
	guides, err := normalizeCareGuides(inputs)
	if err != nil {
		return nil, err
	}
	raw, err := json.Marshal(guides)
	if err != nil {
		return nil, fmt.Errorf("encode care guides: %w", err)
	}
	_, err = s.db.ExecContext(ctx,
		`INSERT INTO studio_care_guides (id, guides, updated_at) VALUES (1, ?, ?)
		 ON CONFLICT (id) DO UPDATE SET guides = EXCLUDED.guides, updated_at = EXCLUDED.updated_at`,
		string(raw), s.timestamp())
	if err != nil {
		return nil, fmt.Errorf("save care guides: %w", err)
	}
	return guides, nil
}

func (s *Store) ResetCareGuides(ctx context.Context) ([]CareGuide, error) {
	if _, err := s.db.ExecContext(ctx, `DELETE FROM studio_care_guides WHERE id = 1`); err != nil {
		return nil, fmt.Errorf("reset care guides: %w", err)
	}
	return DefaultCareGuides, nil
}

func CareGuidesForTrades(guides []CareGuide, trades []string) []CareGuide {
	matched := []CareGuide{}
	for _, guide := range guides {
		if guideCoversAny(guide.Trade, trades) {
			matched = append(matched, guide)
		}
	}
	return matched
}

func guideCoversAny(guideTrade string, trades []string) bool {
	keywords := strings.FieldsFunc(guideTrade, func(r rune) bool { return r == '/' || r == '、' || r == '，' || r == ',' })
	for _, trade := range trades {
		trade = strings.TrimSpace(trade)
		if trade == "" {
			continue
		}
		for _, keyword := range keywords {
			keyword = strings.TrimSpace(keyword)
			if keyword != "" && strings.Contains(trade, keyword) {
				return true
			}
		}
	}
	return false
}
