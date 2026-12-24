package httpapi

import (
	"fmt"
	"net/http"
	"slices"
	"strings"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func firstMeetingURL(caseID int64) string {
	return fmt.Sprintf("/api/cases/%d/first-meeting", caseID)
}

func (tc *testClient) firstMeeting(caseID int64) store.FirstMeeting {
	tc.t.Helper()
	var meeting store.FirstMeeting
	tc.do(http.MethodGet, firstMeetingURL(caseID), nil, http.StatusOK, &meeting)
	return meeting
}

func (tc *testClient) answerFirstMeeting(caseID int64, answer store.FirstMeetingAnswer) store.FirstMeetingAnswer {
	tc.t.Helper()
	var saved store.FirstMeetingAnswer
	tc.do(http.MethodPut, firstMeetingURL(caseID)+"/answers", answer, http.StatusOK, &saved)
	return saved
}

func (tc *testClient) applyFirstMeeting(caseID int64, input store.FirstMeetingApplyInput) store.FirstMeeting {
	tc.t.Helper()
	var meeting store.FirstMeeting
	tc.do(http.MethodPost, firstMeetingURL(caseID)+"/apply", input, http.StatusOK, &meeting)
	return meeting
}

func (tc *testClient) addFirstMeetingQuestion(text string) store.FirstMeetingQuestion {
	tc.t.Helper()
	var question store.FirstMeetingQuestion
	tc.do(http.MethodPost, "/api/first-meeting-questions", store.FirstMeetingQuestionInput{Text: text}, http.StatusOK, &question)
	return question
}

func TestFirstMeetingAnswersAreSavedOneByOne(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("林宅")
	if saved := tc.answerFirstMeeting(caseID, store.FirstMeetingAnswer{Key: "pets", Picked: []string{"cat"}, Note: " 會抓沙發 "}); saved.Note != "會抓沙發" {
		t.Fatalf("saved note = %q", saved.Note)
	}
	tc.answerFirstMeeting(caseID, store.FirstMeetingAnswer{Key: "household", Picked: []string{"adults:2", "children:1"}})
	tc.answerFirstMeeting(caseID, store.FirstMeetingAnswer{Key: "pets", Picked: []string{"dog"}})
	tc.answerFirstMeeting(caseID, store.FirstMeetingAnswer{Key: "decider", Skipped: true})

	answers := tc.firstMeeting(caseID).Answers
	if len(answers) != 3 || answers[0].Key != "pets" || !slices.Equal(answers[0].Picked, []string{"dog"}) || answers[0].Note != "" || !answers[2].Skipped {
		t.Fatalf("answers = %+v", answers)
	}
	tc.answerFirstMeeting(caseID, store.FirstMeetingAnswer{Key: "decider"})
	if answers := tc.firstMeeting(caseID).Answers; len(answers) != 2 {
		t.Fatalf("an emptied answer should be gone: %+v", answers)
	}

	for name, bad := range map[string]store.FirstMeetingAnswer{
		"unknown question":     {Key: "shoeSize", Note: "26"},
		"unknown own question": {Key: "own:99", Note: "有"},
		"odd own question":     {Key: "own:01", Note: "有"},
		"unknown choice":       {Key: "pets", Picked: []string{"cat dog"}},
		"repeated choice":      {Key: "pets", Picked: []string{"cat", "cat"}},
		"too long":             {Key: "pets", Note: strings.Repeat("貓", 301)},
	} {
		t.Run(name, func(t *testing.T) {
			tc.do(http.MethodPut, firstMeetingURL(caseID)+"/answers", bad, http.StatusBadRequest, nil)
		})
	}
	tc.do(http.MethodPut, firstMeetingURL(999)+"/answers", store.FirstMeetingAnswer{Key: "pets", Picked: []string{"cat"}}, http.StatusNotFound, nil)
	tc.do(http.MethodGet, firstMeetingURL(999), nil, http.StatusNotFound, nil)
	tc.anonymous().do(http.MethodGet, firstMeetingURL(caseID), nil, http.StatusUnauthorized, nil)
}

func TestOwnFirstMeetingQuestionsAreAskedInEveryCaseUntilRetired(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	first, next := tc.newCase("林宅"), tc.newCase("陳宅")
	question := tc.addFirstMeetingQuestion(" 有沒有神明桌 ")
	if same := tc.addFirstMeetingQuestion("有沒有神明桌"); same.ID != question.ID {
		t.Fatalf("the same question was added twice: %+v", same)
	}
	tc.answerFirstMeeting(first, store.FirstMeetingAnswer{Key: fmt.Sprintf("own:%d", question.ID), Note: "有"})
	texts := func(caseID int64) []string {
		found := []string{}
		for _, asked := range tc.firstMeeting(caseID).OwnQuestions {
			found = append(found, asked.Text)
		}
		return found
	}
	if got := texts(next); !slices.Equal(got, []string{"有沒有神明桌"}) {
		t.Fatalf("own questions of the next case = %v", got)
	}

	url := fmt.Sprintf("/api/first-meeting-questions/%d", question.ID)
	tc.do(http.MethodPut, url, store.FirstMeetingRetireInput{Retired: true}, http.StatusOK, nil)
	if len(texts(next)) != 0 || len(texts(first)) != 1 {
		t.Fatalf("a retired question stays only where it was answered: %v, %v", texts(next), texts(first))
	}
	if again := tc.addFirstMeetingQuestion("有沒有神明桌"); again.ID != question.ID || again.Retired {
		t.Fatalf("adding it again should bring it back: %+v", again)
	}
	tc.do(http.MethodPut, "/api/first-meeting-questions/999", store.FirstMeetingRetireInput{Retired: true}, http.StatusNotFound, nil)
	tc.do(http.MethodPost, "/api/first-meeting-questions", store.FirstMeetingQuestionInput{Text: " "}, http.StatusBadRequest, nil)
}

func TestApplyingTheFirstMeetingAddsNeedsOnceAndFillsOnlyBlanks(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	var c store.CaseWithSummary
	tc.do(http.MethodPost, "/api/cases", map[string]any{"name": "林宅", "areaPing": 28, "notes": "樓上在裝修"}, http.StatusCreated, &c)
	tc.addNeeds(c.ID, store.NeedInput{Space: "客廳", Text: "保留或沿用鋼琴", Priority: store.NeedWant})
	input := store.FirstMeetingApplyInput{
		Budget: 1_500_000, AreaPing: 32, FinishOn: "2027-06-30",
		Needs: []store.NeedInput{
			{Space: "客廳", Text: "保留或沿用鋼琴", Priority: store.NeedMust, SourceKey: "meeting:keep:piano"},
			{Space: "全室", Text: "家裡有養貓", Priority: store.NeedFact, SourceKey: "meeting:pets:cat"},
		},
	}
	for range 2 {
		meeting := tc.applyFirstMeeting(c.ID, input)
		want := store.FirstMeetingCase{Name: "林宅", Budget: 1_500_000, AreaPing: 28, FinishOn: "2027-06-30"}
		if meeting.Case != want || !meeting.Done || len(meeting.Needs) != 2 || meeting.Needs[0].Priority != store.NeedWant {
			t.Fatalf("after applying: %+v", meeting)
		}
	}
	later := tc.applyFirstMeeting(c.ID, store.FirstMeetingApplyInput{Budget: 9_000_000, FinishOn: "2028-01-01", StartOn: "2027-03-01"})
	if later.Case.Budget != 1_500_000 || later.Case.FinishOn != "2027-06-30" || later.Case.StartOn != "2027-03-01" {
		t.Fatalf("known case fields must stay: %+v", later.Case)
	}
	var kept store.CaseWithSummary
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d", c.ID), nil, http.StatusOK, &kept)
	if kept.Notes != "樓上在裝修" {
		t.Fatalf("notes = %q", kept.Notes)
	}

	other := tc.newCase("陳宅")
	tc.do(http.MethodPost, firstMeetingURL(other)+"/apply", store.FirstMeetingApplyInput{StartOn: "2027-07-01", FinishOn: "2027-06-30", Needs: input.Needs}, http.StatusBadRequest, nil)
	if meeting := tc.firstMeeting(other); meeting.Done || len(meeting.Needs) != 0 || meeting.Case.StartOn != "" {
		t.Fatalf("a refused save must change nothing: %+v", meeting)
	}
	tc.do(http.MethodPost, firstMeetingURL(999)+"/apply", input, http.StatusNotFound, nil)
}

func TestTheFirstMeetingLeadsTheAgendaAndTheDesignStage(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("林宅")
	meet := func() stageStep {
		var c struct {
			DesignStage designStage `json:"designStage"`
		}
		tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d", caseID), nil, http.StatusOK, &c)
		return c.DesignStage.step(store.StageMeet)
	}
	if !tc.agenda(caseID).FirstMeeting || meet().State != stepTodo {
		t.Fatal("a new case still has its first meeting ahead")
	}
	tc.answerFirstMeeting(caseID, store.FirstMeetingAnswer{Key: "pets", Picked: []string{"cat"}})
	if meet().State != stepTodo {
		t.Fatal("noting an answer beforehand is not a meeting yet")
	}
	tc.applyFirstMeeting(caseID, store.FirstMeetingApplyInput{})
	if tc.agenda(caseID).FirstMeeting || meet().State != stepDone {
		t.Fatal("after the answers became needs the first meeting is over")
	}

	own := tc.addFirstMeetingQuestion("有沒有神明桌")
	tc.answerFirstMeeting(caseID, store.FirstMeetingAnswer{Key: fmt.Sprintf("own:%d", own.ID), Note: "要留位置"})
	var export caseExport
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/export", caseID), nil, http.StatusOK, &export)
	if len(export.FirstMeetingAnswers) != 2 || export.FirstMeetingAnswers[0].Key != "pets" || export.FirstMeetingAnswers[1].Question != own.Text {
		t.Fatalf("export answers = %+v", export.FirstMeetingAnswers)
	}
}

func TestDesignOverviewTellsHowMuchOfTheFirstMeetingIsAnswered(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("王宅")
	progress := func() store.FirstMeetingOverview {
		t.Helper()
		var overview store.DesignOverview
		tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/design-overview", caseID), nil, http.StatusOK, &overview)
		return overview.FirstMeeting
	}
	answer := func(input store.FirstMeetingAnswer) {
		t.Helper()
		tc.do(http.MethodPut, firstMeetingURL(caseID)+"/answers", input, http.StatusOK, nil)
	}
	usual := len(store.FirstMeetingQuestions) - 2
	if got, want := progress(), (store.FirstMeetingOverview{Asked: usual}); got != want {
		t.Fatalf("new case = %+v, want %+v", got, want)
	}
	answer(store.FirstMeetingAnswer{Key: "household", Picked: []string{"adults:2", "elders:1"}})
	answer(store.FirstMeetingAnswer{Key: "decider", Skipped: true})
	if got, want := progress(), (store.FirstMeetingOverview{Asked: usual + 1, Settled: 2, Answered: 1}); got != want {
		t.Fatalf("with an elder = %+v, want %+v", got, want)
	}
	for _, key := range store.FirstMeetingQuestions {
		answer(store.FirstMeetingAnswer{Key: key, Note: "有"})
	}
	all := len(store.FirstMeetingQuestions)
	if got, want := progress(), (store.FirstMeetingOverview{Asked: all, Settled: all, Answered: all}); got != want {
		t.Fatalf("everything answered = %+v, want %+v", got, want)
	}
	tc.do(http.MethodPost, "/api/first-meeting-questions", store.FirstMeetingQuestionInput{Text: "有沒有祭祀需求？"}, http.StatusOK, nil)
	if got := progress(); got.Asked != all+1 || got.Done {
		t.Fatalf("with an own question = %+v", got)
	}
}
