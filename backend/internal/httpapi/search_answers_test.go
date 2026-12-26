package httpapi

import (
	"fmt"
	"net/http"
	"net/url"
	"strings"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (tc *testClient) answers(query string) []store.SearchAnswer {
	tc.t.Helper()
	var found store.SearchAnswers
	tc.do(http.MethodGet, "/api/search/answers?q="+url.QueryEscape(query), nil, http.StatusOK, &found)
	return found.Answers
}

func answerSummary(answers []store.SearchAnswer) string {
	parts := make([]string, len(answers))
	for i, answer := range answers {
		parts[i] = strings.Join([]string{string(answer.Kind), answer.CaseName, string(answer.State)}, ":")
		if answer.Space != nil {
			parts[i] += ":" + answer.Space.Sheet.Name
		}
	}
	return strings.Join(parts, " | ")
}

func (tc *testClient) caseOf(name, client, phone, address string) int64 {
	tc.t.Helper()
	id := tc.newCase(name)
	tc.do(http.MethodPut, fmt.Sprintf("/api/cases/%d", id), map[string]any{"name": name, "clientName": client, "clientPhone": phone, "address": address}, http.StatusOK, nil)
	return id
}

func TestSearchAnswersOneSpaceOfACaseInAnyOrder(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.anonymous().do(http.MethodGet, "/api/search/answers?q=主臥", nil, http.StatusUnauthorized, nil)
	tc.login()
	wang := tc.caseOf("中山 12", "王小明", "0912-345-678", "台北市中山北路 3 號")
	lin := tc.caseOf("板橋林宅", "林小姐", "0933222111", "新北市板橋區")
	other := tc.caseOf("中山 112", "王大明", "", "")
	tc.measureRooms(wang, store.MeasurementInput{Name: "主臥", LengthCm: 420, WidthCm: 330}, store.MeasurementInput{Name: "主臥浴室", LengthCm: 200, WidthCm: 150})
	tc.addNeeds(lin, store.NeedInput{Space: "臥室", Text: "要化妝桌", Priority: store.NeedMust}, store.NeedInput{Space: "主臥室", Text: "遮光", Priority: store.NeedWant})
	tc.measureRooms(other, store.MeasurementInput{Name: "主臥", LengthCm: 420, WidthCm: 330})
	tc.fillSpaces(wang, "一")
	floor := tc.addSelection(wang, store.SelectionInput{Location: "全室", Item: "木地板", Spec: "橡木", Trade: "木作"})
	tc.saveSurfaces(wang, http.StatusOK, surfaceOf("主臥", store.SurfaceFloor, store.SurfaceFinishSpec{SelectionID: floor.ID}))

	const master = "space:中山 12:running:主臥"
	for _, query := range []string{"王12 主臥", "主臥 王12", "中山12 主臥", "王12主臥", "小明 主臥室", "0912345678 主臥", "北路 主臥"} {
		if got := answerSummary(tc.answers(query)); got != master {
			t.Errorf("%s = %s", query, got)
		}
	}
	for _, query := range []string{"主臥 林", "板橋 主臥", "林主臥"} {
		if got := answerSummary(tc.answers(query)); got != "space:板橋林宅:running:主臥室" {
			t.Errorf("%s = %s", query, got)
		}
	}
	if got := answerSummary(tc.answers("王12 主浴")); got != "space:中山 12:running:主臥浴室" {
		t.Errorf("another spelling of the space = %s", got)
	}
	if got := answerSummary(tc.answers("王12 廁所")); got != "space:中山 12:running:主臥浴室" {
		t.Errorf("a synonym of the space = %s", got)
	}
	for _, query := range []string{"漏水", "水電", "報價", "王小明", "0912345678", "林宅 不存在", ""} {
		if got := answerSummary(tc.answers(query)); got != "" {
			t.Errorf("%s = %s", query, got)
		}
	}
	if got := answerSummary(tc.answers("王12")); got != "case:中山 12:running" {
		t.Errorf("client and number of a case = %s", got)
	}

	answer, page := tc.answers("王12 主臥")[0].Space, tc.spaceNamed(tc.spaces(wang), "主臥")
	if !answer.Scheduled || len(answer.Sheet.Needs) != len(page.Needs) || len(answer.Sheet.Cabinets) != len(page.Cabinets) || len(answer.Sheet.Surfaces) != 1 || len(answer.Choices) != 2 || len(answer.Sheet.Choices) != len(page.Choices) {
		t.Errorf("answer = %+v, page %+v", answer, page)
	}
}

func TestSearchAnswersASpaceAloneOncePerCaseWithEndedOnesLast(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	for _, name := range []string{"舊案", "完工案", "甲案", "乙案"} {
		tc.measureRooms(tc.newCase(name), store.MeasurementInput{Name: "主臥", LengthCm: 420, WidthCm: 330}, store.MeasurementInput{Name: "主臥浴室", LengthCm: 200, WidthCm: 150})
	}
	tc.do(http.MethodPost, "/api/cases/1/archive", nil, http.StatusOK, nil)
	tc.acceptCase(2)
	if got := answerSummary(tc.answers("主臥")); got != "space:乙案:running:主臥 | space:甲案:running:主臥 | space:完工案:finished:主臥 | space:舊案:archived:主臥" {
		t.Fatalf("主臥 = %s", got)
	}
	groups := tc.search("主臥").Groups
	hits := groups[len(groups)-1].Hits
	if len(hits) != 8 || hits[4].CaseName != "完工案" || !hits[4].Finished || hits[6].CaseName != "舊案" || !hits[6].Archived {
		t.Fatalf("records of ended cases go last: %+v", hits)
	}
}

func TestSearchAnswersTradeQuotePaymentAndProgressLink(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.caseWithConfirmedQuote(100000)
	tc.do(http.MethodPut, fmt.Sprintf("/api/cases/%d", caseID), map[string]any{"name": "板橋林宅", "clientName": "林小姐"}, http.StatusOK, nil)
	tc.do(http.MethodPost, "/api/crew-contacts", store.CrewContactInput{Name: "陳師傅", Trades: []string{"水電"}, Phone: "0922 111 222"}, http.StatusCreated, nil)
	if got := tc.answers("板橋 水電"); len(got) != 1 || got[0].Kind != "trade" || len(got[0].Visits) != 0 {
		t.Fatalf("trade without a visit = %+v", got)
	}
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/schedule", caseID), store.CrewAssignmentInput{Trade: "水電工程", CrewName: "陳師傅", StartsOn: "2027-01-05", EndsOn: "2027-01-08"}, http.StatusCreated, nil)
	got := tc.answers("水電 板橋")
	if len(got) != 1 || len(got[0].Visits) != 1 || got[0].Visits[0].StartsOn != "2027-01-05" || got[0].Visits[0].Phone != "0922 111 222" {
		t.Fatalf("trade = %+v", got)
	}
	draft := tc.draftQuoteVersion(caseID, item("木作", "系統櫃", "式", 1000, 120000))
	if got := tc.answers("林 報價"); len(got) != 1 || len(got[0].Quotes) != 2 || got[0].Quotes[0].ID != draft.ID || got[0].Quotes[1].Total != 100000 {
		t.Fatalf("quote = %+v", got)
	}
	milestones := tc.setMilestones(caseID, 40000, 60000)
	if got := tc.answers("林 請款"); len(got) != 1 || len(got[0].Payments) != 1 || got[0].Payments[0].Requested || got[0].Payments[0].Amount != 40000 {
		t.Fatalf("next payment = %+v", got)
	}
	tc.requestPayment(milestones[0].ID)
	if got := tc.answers("請款 林"); len(got[0].Payments) != 1 || !got[0].Payments[0].Requested || got[0].Payments[0].DueOn == "" {
		t.Fatalf("payment due = %+v", got)
	}
	if got := tc.answers("林 進度"); len(got) != 1 || got[0].ProgressToken != "" {
		t.Fatalf("no progress link yet = %+v", got)
	}
	var link shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/progress-link", caseID), nil, http.StatusOK, &link)
	if got := tc.answers("林進度頁"); len(got) != 1 || got[0].ProgressToken != link.Token {
		t.Fatalf("progress link = %+v", got)
	}
}

func TestSearchFindsPhonesHoweverTheyAreWritten(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	tc.caseOf("王宅", "王小明", "0912-345-678", "")
	tc.do(http.MethodPost, "/api/crew-contacts", store.CrewContactInput{Name: "陳師傅", Trades: []string{"水電"}, Phone: "0922 111 222"}, http.StatusCreated, nil)
	for query, want := range map[string]string{"0912 345 678": "case:王宅:王宅", "+886912345678": "case:王宅:王宅", "345-678": "case:王宅:王宅", "0922-111-222": "crew::陳師傅", "111222": "crew::陳師傅"} {
		results := tc.search(query)
		if got := searchSummary(results); got != want {
			t.Errorf("%s = %s", query, got)
		} else if hit := results.Groups[0].Hits[0]; hit.Phone == "" || hit.Snippet == "" {
			t.Errorf("%s shows no phone: %+v", query, hit)
		}
	}
}

func TestSearchAnswersAskAFixedNumberOfQueries(t *testing.T) {
	t.Parallel()
	const most = 12
	tc, counter := newQueryCountingTestClient(t)
	tc.login()
	queries := func() int64 {
		before := counter.count.Load()
		tc.answers("主臥")
		return counter.count.Load() - before
	}
	add := func(title string) {
		caseID := tc.newCase(title)
		tc.measureRooms(caseID, store.MeasurementInput{Name: "主臥", LengthCm: 420, WidthCm: 330})
		tc.fillSpaces(caseID, title)
	}
	add("一")
	few := queries()
	add("二")
	add("三")
	if many := queries(); many != few || many > most {
		t.Fatalf("answers ran %d queries with one case and %d with three, at most %d expected", few, many, most)
	}
}

func TestSearchAnswersFindWhoAgreedInACase(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	tc.caseOf("中山 12", "王小明", "", "")
	tc.caseOf("板橋林宅", "林小姐", "", "")
	for _, query := range []string{"王小明 簽名", "確認紀錄 中山", "王小明誰簽過"} {
		if got := answerSummary(tc.answers(query)); got != "history:中山 12:running" {
			t.Errorf("%s = %s", query, got)
		}
	}
}
