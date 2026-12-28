package httpapi

import (
	"fmt"
	"net/http"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (tc *testClient) siteVisit(caseID int64) store.SiteVisit {
	tc.t.Helper()
	var visit store.SiteVisit
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/site-visit", caseID), nil, http.StatusOK, &visit)
	return visit
}

func visitCrewWords(visit store.SiteVisit) string {
	words := []string{}
	for _, crew := range visit.Crews {
		words = append(words, crew.Trade+" "+crew.EntersOn)
	}
	return strings.Join(words, "、")
}

func visitPhotoWords(visit store.SiteVisit) string {
	words := []string{}
	for _, group := range visit.Photos {
		cover := "沒人蓋"
		if group.CoveredBy != nil {
			cover = group.CoveredBy.Trade + group.CoveredBy.EntersOn
		}
		for _, item := range group.Items {
			state := ""
			if item.TakenToday {
				state = "✓"
			}
			words = append(words, fmt.Sprintf("%s:%s%s(%s)", group.Trade, item.Name, state, cover))
		}
	}
	return strings.Join(words, "、")
}

func TestSiteVisitListsWhoIsThereAndWhatGetsCovered(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("王宅")
	pipes := tc.assignWithPhotos(caseID, store.CrewAssignmentInput{Trade: "水電", CrewName: "阿明", StartsOn: "2026-11-28", EndsOn: "2026-12-01", Standards: []string{"出線盒要平整"}}, "冷熱水管", "排水管")
	tc.assign(caseID, store.CrewAssignmentInput{Trade: "泥作", CrewName: "阿土", StartsOn: "2026-12-02", EndsOn: "2026-12-05"})
	tc.assignWithPhotos(caseID, store.CrewAssignmentInput{Trade: "木作", CrewName: "阿木", StartsOn: "2026-12-04", EndsOn: "2026-12-10"}, "天花板裡面")
	tc.assign(caseID, store.CrewAssignmentInput{Trade: "油漆", CrewName: "阿漆", StartsOn: "2026-12-07", EndsOn: "2026-12-10"})
	done := tc.assignWithPhotos(caseID, store.CrewAssignmentInput{Trade: "拆除", CrewName: "阿力", StartsOn: "2026-10-01", EndsOn: "2026-10-05"}, "原管線")
	tc.assign(caseID, store.CrewAssignmentInput{Trade: "水電", CrewName: "別案", StartsOn: "2026-12-01", EndsOn: "2026-12-01"})

	visit := tc.siteVisit(caseID)
	if got, want := visitCrewWords(visit), "水電 2026-11-28、水電 2026-12-01、泥作 2026-12-02、木作 2026-12-04"; got != want {
		t.Fatalf("crews = %s, want %s", got, want)
	}
	if visit.CaseName != "王宅" || visit.Day != "2026-12-01" || !slices.Equal(visit.Crews[0].Standards, []string{"出線盒要平整"}) || visit.Crews[1].Standards == nil {
		t.Fatalf("visit = %+v", visit)
	}
	if got, want := visitPhotoWords(visit), "拆除:原管線(泥作2026-12-02)、水電:冷熱水管(泥作2026-12-02)、水電:排水管(泥作2026-12-02)"; got != want {
		t.Fatalf("photos of %d and %d = %s, want %s", pipes.ID, done.ID, got, want)
	}

	shot := store.PhotoItemShotInput{ItemID: pipes.PhotoItems[0].ID, PhotoID: tc.uploadPhoto(caseID).ID}
	first := tc.recordQuick(caseID, store.QuickRecordInput{Key: quickKey, PhotoItem: &shot}, http.StatusOK)
	again := tc.recordQuick(caseID, store.QuickRecordInput{Key: quickKey, PhotoItem: &shot}, http.StatusOK)
	if first != again || first.ID != shot.ItemID {
		t.Fatalf("first %+v, again %+v", first, again)
	}
	if got := visitPhotoWords(tc.siteVisit(caseID)); !strings.Contains(got, "冷熱水管✓") || strings.Contains(got, "排水管✓") {
		t.Fatalf("photos after one shot = %s", got)
	}
	if groups := tc.concealedPhotos(caseID); len(groups) != 1 || len(groups[0].PhotoIDs) != 1 {
		t.Fatalf("the photo must be stored once with its item: %+v", groups)
	}
	*tc.clock = tc.clock.Add(24 * time.Hour)
	if got := visitPhotoWords(tc.siteVisit(caseID)); strings.Contains(got, "冷熱水管") || !strings.Contains(got, "排水管(泥作2026-12-02)") {
		t.Fatalf("photos the next day = %s", got)
	}

	other := tc.newCase("李宅")
	tc.recordQuick(other, store.QuickRecordInput{Key: quickKey + "other", PhotoItem: &store.PhotoItemShotInput{ItemID: pipes.PhotoItems[1].ID, PhotoID: tc.uploadPhoto(other).ID}}, http.StatusBadRequest)
	tc.recordQuick(caseID, store.QuickRecordInput{Key: quickKey + "gone", PhotoItem: &store.PhotoItemShotInput{ItemID: 999999, PhotoID: tc.uploadPhoto(caseID).ID}}, http.StatusBadRequest)
	tc.do(http.MethodGet, "/api/cases/999999/site-visit", nil, http.StatusNotFound, nil)
	tc.anonymous().do(http.MethodGet, fmt.Sprintf("/api/cases/%d/site-visit", caseID), nil, http.StatusUnauthorized, nil)
}

func TestSiteVisitListsWhatIsOpenAndWhatWasFinishedToday(t *testing.T) {
	t.Parallel()
	env := newCrewIssueEnv(t)
	tc, caseID := env.testClient, env.caseID
	asked := env.report(store.CrewIssueInput{Name: "阿明", Description: "排水管走哪邊"})
	answered := env.report(store.CrewIssueInput{Name: "阿明", Description: "插座要移嗎"})
	stopped := env.report(store.CrewIssueInput{Name: "阿明", Description: "牆裡有管線", Waiting: true})
	env.act(answered.ID, "reply", store.CrewIssueReplyInput{Reply: "移 30 公分"}, http.StatusOK)

	wrong := tc.punchItem(caseID, store.PunchItemInput{Location: "客廳", Description: "刮傷", Trade: "水電"})
	tc.punchItem(caseID, store.PunchItemInput{Location: "主臥", Description: "不平", Trade: "水電"})
	tc.anonymous().do(http.MethodPost, fmt.Sprintf("/api/share/%s/punch-items/%d/fix", tc.dispatchPunch(caseID, "水電").Token, wrong.ID), store.PunchFixInput{Name: "阿明"}, http.StatusOK, nil)

	tc.do(http.MethodPut, fmt.Sprintf("/api/cases/%d/measurements", caseID), map[string]any{"items": []store.MeasurementInput{
		{Name: "客廳", LengthCm: 500, WidthCm: 400, HeightCm: 280, Openings: []store.MeasurementOpeningInput{{Kind: "window", WidthCm: 180, Count: 1}, {Kind: "window", WidthCm: 90, Count: 1}, {Kind: "door", HeightCm: 210, Count: 1}}},
		{Name: "主臥", LengthCm: 300, WidthCm: 300},
		{Name: "書房", LengthCm: 300, WidthCm: 300, HeightCm: 280},
	}}, http.StatusOK, nil)

	tc.addSpotPhoto(caseID, store.SpotPhotoInput{Name: "客廳", TakenOn: "2026-11-20"})
	tc.addSpotPhoto(caseID, store.SpotPhotoInput{Name: "廚房", TakenOn: "2026-11-28"})
	tc.addSpotPhoto(caseID, store.SpotPhotoInput{Name: "主臥", TakenOn: "2026-12-01"})

	todos := fmt.Sprintf("/api/cases/%d/todos", caseID)
	var finished store.Todo
	tc.do(http.MethodPost, todos, store.TodoInput{Title: "帶色卡", DueOn: "2026-12-01"}, http.StatusCreated, &finished)
	tc.do(http.MethodPost, todos, store.TodoInput{Title: "問管委會"}, http.StatusCreated, nil)
	tc.do(http.MethodPost, todos, store.TodoInput{Title: "下週再說", DueOn: "2026-12-08"}, http.StatusCreated, nil)
	tc.do(http.MethodPost, todos, store.TodoInput{Title: "業主選磚", DueOn: "2026-12-01", ForClient: true}, http.StatusCreated, nil)
	tc.do(http.MethodPost, fmt.Sprintf("/api/todos/%d/done", finished.ID), nil, http.StatusOK, nil)

	visit := tc.siteVisit(caseID)
	questions := []string{}
	for _, question := range visit.Issues {
		questions = append(questions, fmt.Sprintf("%d %t %t", question.ID, question.Waiting, question.Answered))
	}
	if want := []string{fmt.Sprintf("%d true false", stopped.ID), fmt.Sprintf("%d false false", asked.ID), fmt.Sprintf("%d false true", answered.ID)}; !slices.Equal(questions, want) {
		t.Fatalf("questions = %v, want %v", questions, want)
	}
	if len(visit.Defects) != 1 || visit.Defects[0].ID != wrong.ID {
		t.Fatalf("defects = %+v", visit.Defects)
	}
	if got, want := fmt.Sprint(visit.Measures), "[{客廳 [{window height} {door width}]} {主臥 [{ceiling height}]}]"; got != want {
		t.Fatalf("measures = %s, want %s", got, want)
	}
	due := []bool{}
	for _, spot := range visit.Spots {
		due = append(due, spot.Due)
	}
	if !slices.Equal(due, []bool{true, false, false}) {
		t.Fatalf("spots = %+v", visit.Spots)
	}
	titles := []string{}
	for _, todo := range visit.Todos {
		titles = append(titles, fmt.Sprintf("%s %t", todo.Title, todo.Done))
	}
	if !slices.Equal(titles, []string{"帶色卡 true", "問管委會 false"}) {
		t.Fatalf("todos = %v", titles)
	}
}

func TestSiteVisitOfANewLeadAsksToMeasureAndAskTheFirstQuestions(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("王宅")
	first := tc.siteVisit(caseID).NewCase
	if first == nil || first.Met || first.MeasuredSpaces != 0 || first.QuestionsLeft != len(store.FirstMeetingQuestions)-2 {
		t.Fatalf("a new case = %+v", first)
	}

	tc.do(http.MethodPut, fmt.Sprintf("/api/cases/%d/first-meeting/answers", caseID), store.FirstMeetingAnswer{Key: "budget", Value: "1200000"}, http.StatusOK, nil)
	tc.measureRooms(caseID, store.MeasurementInput{Name: "客廳", LengthCm: 420, WidthCm: 330})
	if visit := tc.siteVisit(caseID).NewCase; visit.MeasuredSpaces != 1 || visit.QuestionsLeft != first.QuestionsLeft-1 || visit.Met {
		t.Fatalf("after one room and one answer = %+v", visit)
	}
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/first-meeting/apply", caseID), store.FirstMeetingApplyInput{Budget: 1200000}, http.StatusOK, nil)
	if visit := tc.siteVisit(caseID).NewCase; !visit.Met {
		t.Fatalf("after the first meeting = %+v", visit)
	}

	tc.assign(caseID, store.CrewAssignmentInput{Trade: "拆除", CrewName: "阿力", StartsOn: "2026-12-20", EndsOn: "2026-12-21"})
	if visit := tc.siteVisit(caseID); visit.NewCase != nil {
		t.Fatalf("a case with work = %+v", visit.NewCase)
	}
	if visit := tc.siteVisit(tc.caseWithConfirmedQuote(100000)); visit.NewCase != nil {
		t.Fatalf("a signed case = %+v", visit.NewCase)
	}
}
