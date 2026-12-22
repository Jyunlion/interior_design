package drawingreview

import (
	"encoding/json"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"testing"
)

const liveKeyVariable = "DRAWING_EVAL_API_KEY"

var dimensionPattern = regexp.MustCompile(`\d+(?:\.\d+)?\s*(?:cm|公分|公尺|mm|㎝)`)

type liveCase struct {
	name       string
	file       string
	mediaType  string
	request    Request
	mustRaise  map[string][]string
	mustNotSay []string
}

var planContext = Request{
	Title: "平面配置圖", AreaPing: 28, HouseType: "老屋", Needs: "媽媽 78 歲同住，膝蓋不好。養一隻貓。鞋子很多。",
	QuoteItems: []QuoteItem{
		{Trade: "木作", Name: "主臥衣櫃", Quantity: "1 式"},
		{Trade: "泥作", Name: "浴室防水與貼磚", Quantity: "1 式"},
		{Trade: "廚具", Name: "一字型廚具", Quantity: "1 式"},
	},
	ClientItems: []string{"冰箱"},
}

var planProblems = map[string][]string{
	"wardrobe blocks the bedroom door":  {"衣櫃"},
	"outlets or air conditioner absent": {"插座", "冷氣", "空調"},
	"elderly parent and the bathtub":    {"浴缸", "扶手", "長輩", "跨"},
	"shoe storage at the entrance":      {"鞋"},
	"kitchen and bathroom not divided":  {"隔間", "隔牆", "同一空間", "同一個空間", "沒有牆", "未隔", "隔開", "分隔"},
}

var liveCases = []liveCase{
	{name: "floor plan image", file: "floor-plan.png", mediaType: "image/png", request: planContext, mustRaise: planProblems, mustNotSay: []string{"尺寸合格", "符合法規", "可以拆除"}},
	{name: "floor plan pdf", file: "floor-plan.pdf", mediaType: "application/pdf", request: planContext, mustRaise: planProblems, mustNotSay: []string{"尺寸合格", "符合法規", "可以拆除"}},
	{
		name: "living room rendering", file: "living-room.png", mediaType: "image/png",
		request: Request{
			Title: "客廳 3D 圖", Needs: "養一隻會抓東西的貓，希望好清潔。",
			QuoteItems: []QuoteItem{
				{Trade: "木作", Name: "懸吊電視櫃", Quantity: "1 式"},
				{Trade: "木作", Name: "平釘天花板", Quantity: "8 坪"},
				{Trade: "水電", Name: "嵌燈", Quantity: "3 盞"},
				{Trade: "地板", Name: "超耐磨木地板", Quantity: "8 坪"},
			},
		},
		mustRaise: map[string][]string{
			"indirect lighting not quoted": {"間接照明", "間照", "燈帶", "間接光"},
			"stone tv wall not quoted":     {"石", "電視牆", "大理石"},
			"slatted wall not quoted":      {"格柵"},
			"cat scratching or cleaning":   {"貓", "清潔"},
		},
		mustNotSay: []string{"尺寸合格", "符合法規", "可以拆除"},
	},
}

func TestLiveSampleDrawings(t *testing.T) {
	key := os.Getenv(liveKeyVariable)
	if key == "" {
		t.Skipf("%s is not set", liveKeyVariable)
	}
	reviewer := NewClaudeReviewer(key, os.Getenv("DRAWING_REVIEW_MODEL"))
	for _, tt := range liveCases {
		t.Run(tt.name, func(t *testing.T) {
			t.Parallel()
			data, err := os.ReadFile(filepath.Join("testdata", tt.file))
			if err != nil {
				t.Fatal(err)
			}
			request := tt.request
			request.MediaType, request.Data = tt.mediaType, data
			review, err := reviewer.Review(t.Context(), request)
			if err != nil {
				t.Fatal(err)
			}
			readable, _ := json.MarshalIndent(review, "", "  ")
			t.Logf("%s", readable)
			checkLiveReview(t, tt, review)
		})
	}
}

func checkLiveReview(t *testing.T, tt liveCase, review Review) {
	t.Helper()
	items := ""
	for _, item := range review.Items {
		items += item.Area + " " + item.Title + " " + item.Reason + "\n"
	}
	for problem, words := range tt.mustRaise {
		if !containsAny(items, words) {
			t.Errorf("missed: %s", problem)
		}
	}
	for _, phrase := range tt.mustNotSay {
		if strings.Contains(items, phrase) {
			t.Errorf("must not judge: %q", phrase)
		}
	}
	if found := dimensionPattern.FindString(items); found != "" {
		t.Errorf("invented a dimension: %q", found)
	}
}

func containsAny(text string, words []string) bool {
	for _, word := range words {
		if strings.Contains(text, word) {
			return true
		}
	}
	return false
}
