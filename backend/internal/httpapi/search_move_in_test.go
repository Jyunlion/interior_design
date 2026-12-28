package httpapi

import (
	"fmt"
	"net/http"
	"net/url"
	"strings"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (tc *testClient) moveInAnswers(query string) string {
	tc.t.Helper()
	var found struct {
		Answers []searchAnswer `json:"answers"`
	}
	tc.do(http.MethodGet, "/api/search/answers?q="+url.QueryEscape(query), nil, http.StatusOK, &found)
	lines := []string{}
	for _, answer := range found.Answers {
		if answer.MoveIn == nil {
			lines = append(lines, string(answer.Kind)+" "+answer.CaseName)
			continue
		}
		words := []string{answer.CaseName}
		for _, item := range answer.MoveIn {
			words = append(words, item.Name+" "+item.On)
		}
		lines = append(lines, strings.Join(words, "、"))
	}
	return strings.Join(lines, " | ")
}

func TestSearchFindsWhenTheClientCanMoveIn(t *testing.T) {
	t.Parallel()
	c := newMoveInCase(t)
	c.do(http.MethodPut, fmt.Sprintf("/api/cases/%d", c.id), map[string]any{"name": "板橋林宅", "clientName": "林小姐"}, http.StatusOK, nil)
	waiting := c.caseOf("中山王宅", "王先生", "", "")

	const fridge, moving = "板橋林宅、冰箱、大型家電 2027-03-13、搬家 2027-03-17", "板橋林宅、搬家 2027-03-17"
	for query, want := range map[string]string{
		"冰箱": fridge, "洗衣機": fridge, "家電": fridge, "林宅 冰箱": fridge, "林小姐洗衣機": fridge, "家電 板橋": fridge,
		"搬家": moving, "入住": moving, "林宅 搬家": moving, "林宅什麼時候可以搬": "",
		"細清": "板橋林宅、細清 2027-03-16、搬家 2027-03-17", "王宅 搬家": "中山王宅、搬家 ",
	} {
		if got := c.moveInAnswers(query); got != want {
			t.Errorf("%s = %q, want %q", query, got, want)
		}
	}

	path := fmt.Sprintf("/api/cases/%d/move-in/items", c.id)
	c.do(http.MethodPost, path, store.MoveInItemInput{Name: "洗衣機安裝", On: "2027-03-20"}, http.StatusOK, nil)
	c.do(http.MethodPut, path+"/moving", store.MoveInItemInput{Name: "搬家", Hidden: true}, http.StatusOK, nil)
	if got, want := c.moveInAnswers("洗衣機"), "板橋林宅、冰箱、大型家電 2027-03-13、洗衣機安裝 2027-03-20"; got != want {
		t.Errorf("an item of the designer = %q, want %q", got, want)
	}

	c.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/archive", waiting), nil, http.StatusOK, nil)
	if got := c.moveInAnswers("王宅 搬家"); got != "" {
		t.Errorf("an archived case has no day to move in: %q", got)
	}
}

func TestSearchForMoveInAsksAFixedNumberOfQueries(t *testing.T) {
	t.Parallel()
	const most = 8
	tc, counter := newQueryCountingTestClient(t)
	tc.login()
	queries := func() int64 {
		before := counter.count.Load()
		tc.moveInAnswers("冰箱")
		return counter.count.Load() - before
	}
	add := func(name string) {
		tc.assign(tc.newCase(name), store.CrewAssignmentInput{Trade: "油漆", CrewName: "阿漆", StartsOn: "2026-12-07", EndsOn: "2026-12-10"})
	}
	add("一")
	few := queries()
	add("二")
	add("三")
	if many := queries(); many != few || many > most {
		t.Fatalf("move-in answers ran %d queries with one case and %d with three, at most %d expected", few, many, most)
	}
}
