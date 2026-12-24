package httpapi

import (
	"fmt"
	"net/http"
	"reflect"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (tc *testClient) designSchedule(caseID int64) store.DesignSchedule {
	tc.t.Helper()
	var schedule store.DesignSchedule
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/design-steps", caseID), nil, http.StatusOK, &schedule)
	return schedule
}

func (tc *testClient) startDesignSteps(caseID int64, startOn string) store.DesignSchedule {
	tc.t.Helper()
	var schedule store.DesignSchedule
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/design-steps/defaults", caseID), store.DesignStepsStartInput{StartOn: startOn}, http.StatusCreated, &schedule)
	return schedule
}

func (tc *testClient) changeDesignStep(step store.DesignStep, dueOn string, shiftLater bool) store.DesignSchedule {
	tc.t.Helper()
	var schedule store.DesignSchedule
	tc.do(http.MethodPut, fmt.Sprintf("/api/design-steps/%d", step.ID), store.DesignStepUpdateInput{Name: step.Name, DueOn: dueOn, ShiftLater: shiftLater}, http.StatusOK, &schedule)
	return schedule
}

func (tc *testClient) markDesignSteps(caseID int64, done bool, steps ...store.DesignStep) store.DesignSchedule {
	tc.t.Helper()
	ids := []int64{}
	for _, step := range steps {
		ids = append(ids, step.ID)
	}
	var schedule store.DesignSchedule
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/design-steps/done", caseID), store.DesignStepsDoneInput{StepIDs: ids, Done: done}, http.StatusOK, &schedule)
	return schedule
}

func (tc *testClient) designStepsDue(caseID int64) []store.DueDesignStep {
	tc.t.Helper()
	var c store.CaseWithSummary
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d", caseID), nil, http.StatusOK, &c)
	return c.Summary.DesignStepsDue
}

func stepDates(steps []store.DesignStep) []string {
	dates := []string{}
	for _, step := range steps {
		dates = append(dates, step.Name+" "+step.DueOn)
	}
	return dates
}

func stepProofs(schedule store.DesignSchedule) map[domain.DesignStepKind]store.DesignStepProof {
	proofs := map[domain.DesignStepKind]store.DesignStepProof{}
	for _, step := range schedule.Steps {
		if step.Proof != "" {
			proofs[step.Kind] = step.Proof
		}
	}
	return proofs
}

func TestDefaultDesignStepsFollowTheCaseCalendar(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("林宅")
	if empty := tc.designSchedule(caseID); len(empty.Steps) != 0 || empty.StartOn != "2026-12-01" {
		t.Fatalf("empty schedule = %+v", empty)
	}
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/appointments", caseID), store.AppointmentInput{StartsOn: "2026-12-06", Title: "現場丈量"}, http.StatusCreated, nil)
	if suggested := tc.designSchedule(caseID); suggested.StartOn != "2026-12-06" {
		t.Fatalf("the booked measuring visit is the start: %+v", suggested)
	}

	schedule := tc.startDesignSteps(caseID, "2026-12-06")
	want := []string{"丈量 2026-12-07", "平面配置 2026-12-12", "提案與風格 2026-12-18", "依意見修圖 2026-12-24", "施工圖 2027-01-04", "報價與簽約 2027-01-07"}
	if got := stepDates(schedule.Steps); !reflect.DeepEqual(got, want) {
		t.Fatalf("steps = %v, want %v", got, want)
	}
	path := fmt.Sprintf("/api/cases/%d/design-steps", caseID)
	tc.do(http.MethodPost, path+"/defaults", store.DesignStepsStartInput{StartOn: "2026-12-06"}, http.StatusConflict, nil)
	tc.do(http.MethodPost, path+"/defaults", store.DesignStepsStartInput{StartOn: "下週"}, http.StatusBadRequest, nil)
	tc.do(http.MethodPost, "/api/cases/999999/design-steps/defaults", store.DesignStepsStartInput{StartOn: "2026-12-06"}, http.StatusNotFound, nil)
	tc.do(http.MethodGet, "/api/cases/999999/design-steps", nil, http.StatusNotFound, nil)
	tc.anonymous().do(http.MethodGet, path, nil, http.StatusUnauthorized, nil)
}

func TestDesignStepsCanBeRenamedAddedRemovedAndMarkedDone(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("林宅")
	other := tc.newCase("陳宅")
	path := fmt.Sprintf("/api/cases/%d/design-steps", caseID)
	steps := tc.startDesignSteps(caseID, "2026-12-01").Steps
	var schedule store.DesignSchedule
	tc.do(http.MethodPut, fmt.Sprintf("/api/design-steps/%d", steps[1].ID), store.DesignStepUpdateInput{Name: " 平面與動線 ", DueOn: steps[1].DueOn}, http.StatusOK, &schedule)
	if schedule.Steps[1].Name != "平面與動線" {
		t.Fatalf("renamed = %+v", schedule.Steps[1])
	}
	tc.do(http.MethodPost, path, store.DesignStepInput{Name: "3D 圖", DueOn: "2026-12-16"}, http.StatusCreated, &schedule)
	if schedule.Steps[3].Name != "3D 圖" {
		t.Fatalf("a new step takes its place by date: %v", stepDates(schedule.Steps))
	}
	tc.do(http.MethodDelete, fmt.Sprintf("/api/design-steps/%d", schedule.Steps[3].ID), nil, http.StatusOK, &schedule)
	if len(schedule.Steps) != 6 {
		t.Fatalf("steps after delete = %v", stepDates(schedule.Steps))
	}
	if done := tc.markDesignSteps(caseID, true, steps[0], steps[1]); done.Steps[0].DoneAt == nil || done.Steps[1].DoneAt == nil || done.Steps[2].DoneAt != nil {
		t.Fatalf("done steps = %+v", done.Steps)
	}
	if undone := tc.markDesignSteps(caseID, false, steps[1]); undone.Steps[1].DoneAt != nil {
		t.Fatalf("undone step = %+v", undone.Steps[1])
	}

	for _, invalid := range []store.DesignStepInput{{DueOn: "2026-12-16"}, {Name: "圖", DueOn: "2036-01-01"}, {Name: strings.Repeat("長", 31), DueOn: "2026-12-16"}, {Name: "圖", DueOn: "2026-12-16", Kind: "secret"}} {
		tc.do(http.MethodPost, path, invalid, http.StatusBadRequest, nil)
	}
	tc.do(http.MethodPost, path+"/done", store.DesignStepsDoneInput{Done: true}, http.StatusBadRequest, nil)
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/design-steps/done", other), store.DesignStepsDoneInput{StepIDs: []int64{steps[0].ID}, Done: true}, http.StatusNotFound, nil)
	tc.do(http.MethodPut, "/api/design-steps/999999", store.DesignStepUpdateInput{Name: "圖", DueOn: "2026-12-16"}, http.StatusNotFound, nil)
	tc.do(http.MethodDelete, "/api/design-steps/999999", nil, http.StatusNotFound, nil)
	for i := range 14 {
		tc.do(http.MethodPost, path, store.DesignStepInput{Name: fmt.Sprintf("步驟 %d", i), DueOn: "2026-12-16"}, http.StatusCreated, nil)
	}
	tc.do(http.MethodPost, path, store.DesignStepInput{Name: "第 21 步", DueOn: "2026-12-16"}, http.StatusBadRequest, nil)
}

func TestMovingADesignStepCanShiftTheLaterOnes(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("林宅")
	steps := tc.startDesignSteps(caseID, "2026-12-01").Steps
	tc.markDesignSteps(caseID, true, steps[4])
	alone := tc.changeDesignStep(steps[1], "2026-12-08", false)
	if alone.Steps[1].DueOn != "2026-12-08" || alone.Steps[2].DueOn != steps[2].DueOn {
		t.Fatalf("only one step moves: %v", stepDates(alone.Steps))
	}
	shifted := tc.changeDesignStep(alone.Steps[1], "2026-12-10", true)
	want := []string{"丈量 2026-12-01", "平面配置 2026-12-10", "提案與風格 2026-12-15", "依意見修圖 2026-12-21", "施工圖 2026-12-28", "報價與簽約 2027-01-04"}
	if got := stepDates(shifted.Steps); !reflect.DeepEqual(got, want) {
		t.Fatalf("shifted = %v, want %v (finished steps stay)", got, want)
	}
	back := tc.changeDesignStep(shifted.Steps[1], "2026-12-08", true)
	if back.Steps[2].DueOn != steps[2].DueOn || back.Steps[5].DueOn != steps[5].DueOn {
		t.Fatalf("moving back restores the later dates: %v", stepDates(back.Steps))
	}
}

func TestExistingRecordsOnlySuggestDesignStepsAsDone(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("林宅")
	tc.startDesignSteps(caseID, "2026-12-01")
	if proofs := stepProofs(tc.designSchedule(caseID)); len(proofs) != 0 {
		t.Fatalf("proofs without records = %v", proofs)
	}
	tc.saveMeasurement(caseID)
	photo := tc.uploadPhoto(caseID).ID
	draft := tc.createProposal(caseID, proposalInput(proposalOption("木質", photo)))
	if proofs := stepProofs(tc.designSchedule(caseID)); !reflect.DeepEqual(proofs, map[domain.DesignStepKind]store.DesignStepProof{domain.DesignStepMeasure: store.DesignProofMeasured}) {
		t.Fatalf("a draft proposal proves nothing: %v", proofs)
	}
	first := tc.proposalAction(draft.ID, "send", http.StatusOK)
	tc.answerProposal(first, 0)
	if proofs := stepProofs(tc.designSchedule(caseID)); proofs[domain.DesignStepProposal] != store.DesignProofProposalSent || proofs[domain.DesignStepRevision] != "" {
		t.Fatalf("the first proposal is not a revision: %v", proofs)
	}
	revised := tc.proposalAction(first.ID, "revise", http.StatusOK)
	revised = tc.proposalAction(revised.ID, "send", http.StatusOK)
	if proofs := stepProofs(tc.designSchedule(caseID)); proofs[domain.DesignStepRevision] != "" {
		t.Fatalf("a revision still waiting for the client is not finished: %v", proofs)
	}
	tc.askNewProposal(revised, "再淺一點")
	if proofs := stepProofs(tc.designSchedule(caseID)); proofs[domain.DesignStepRevision] != "" || proofs[domain.DesignStepProposal] != store.DesignProofProposalSent {
		t.Fatalf("a revision the client wants changed is not finished: %v", proofs)
	}
	revised = tc.proposalAction(tc.proposalAction(revised.ID, "revise", http.StatusOK).ID, "send", http.StatusOK)
	tc.answerProposal(revised, 0)
	tc.confirmedQuoteVersion(caseID, item("木作", "系統櫃", "式", 1000, 50000))
	schedule := tc.designSchedule(caseID)
	proofs := stepProofs(schedule)
	if proofs[domain.DesignStepRevision] != store.DesignProofRevisionChosen || proofs[domain.DesignStepQuote] != store.DesignProofQuoteConfirmed {
		t.Fatalf("proofs = %v", proofs)
	}
	for _, step := range schedule.Steps {
		if step.DoneAt != nil {
			t.Fatalf("nothing is marked without the designer: %+v", step)
		}
	}
	confirmed := tc.markDesignSteps(caseID, true, schedule.Steps[0])
	if confirmed.Steps[0].DoneAt == nil || confirmed.Steps[0].Proof != "" {
		t.Fatalf("confirmed step = %+v", confirmed.Steps[0])
	}
}

func TestClientSeesDesignStepsUntilTheContractIsSigned(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("林宅")
	token := tc.progressToken(caseID)
	if view := tc.shareView(token); view.Progress.DesignSteps != nil {
		t.Fatalf("no schedule yet: %+v", view.Progress.DesignSteps)
	}
	steps := tc.startDesignSteps(caseID, "2026-12-01").Steps
	tc.saveMeasurement(caseID)
	tc.markDesignSteps(caseID, true, steps[0])
	want := []shareDesignStep{
		{Name: "丈量", DueOn: "2026-12-01", Done: true}, {Name: "平面配置", DueOn: "2026-12-07"}, {Name: "提案與風格", DueOn: "2026-12-12"},
		{Name: "依意見修圖", DueOn: "2026-12-18"}, {Name: "施工圖", DueOn: "2026-12-28"}, {Name: "報價與簽約", DueOn: "2026-12-31"},
	}
	if view := tc.shareView(token); !reflect.DeepEqual(view.Progress.DesignSteps, want) {
		t.Fatalf("client steps = %+v", view.Progress.DesignSteps)
	}

	var saved store.CaseWithSummary
	tc.do(http.MethodPut, fmt.Sprintf("/api/cases/%d", caseID), map[string]any{"name": "林宅", "startOn": "2026-12-01"}, http.StatusOK, &saved)
	if view := tc.shareView(token); len(view.Progress.DesignSteps) != 6 || tc.designSchedule(caseID).Started {
		t.Fatal("a planned start without a signed quote is not construction")
	}
	tc.confirmedQuoteVersion(caseID, item("木作", "系統櫃", "式", 1000, 50000))
	view := tc.shareView(token)
	stillOpen := []shareDesignStep{want[4]}
	if view.Progress.DesignSteps != nil || !reflect.DeepEqual(view.Progress.OpenDesignSteps, stillOpen) || !tc.designSchedule(caseID).Started {
		t.Fatalf("construction started with open steps: %+v", view.Progress)
	}
	tc.do(http.MethodPut, fmt.Sprintf("/api/cases/%d", caseID), map[string]any{"name": "林宅", "startOn": "2026-12-20"}, http.StatusOK, nil)
	if view := tc.shareView(token); view.Progress.DesignSteps != nil || !reflect.DeepEqual(view.Progress.OpenDesignSteps, stillOpen) {
		t.Fatalf("a signed contract leaves only the design work still going on: %+v", view.Progress)
	}
	if schedule := tc.designSchedule(caseID); schedule.Started || !schedule.Signed {
		t.Fatalf("signed is not started: %+v", schedule)
	}
	tc.assign(caseID, store.CrewAssignmentInput{Trade: "拆除", StartsOn: "2026-12-01"})
	if view := tc.shareView(token); view.Progress.DesignSteps != nil {
		t.Fatalf("a crew on site is construction: %+v", view.Progress.DesignSteps)
	}
}

func TestClientDesignStepsMoveWithWhatWasReallyDone(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("林宅")
	token := tc.progressToken(caseID)
	tc.startDesignSteps(caseID, "2026-12-01")
	finished := func() []string {
		names := []string{}
		for _, step := range tc.shareView(token).Progress.DesignSteps {
			if step.Done {
				names = append(names, step.Name)
			}
		}
		return names
	}
	if names := finished(); len(names) != 0 {
		t.Fatalf("nothing was done yet: %v", names)
	}
	tc.saveMeasurement(caseID)
	if names := finished(); !slices.Equal(names, []string{"丈量"}) {
		t.Fatalf("after measuring = %v", names)
	}
	tc.sentProposal(caseID, proposalInput(proposalOption("木質", tc.uploadPhoto(caseID).ID)))
	if names := finished(); !slices.Equal(names, []string{"丈量", "平面配置", "提案與風格"}) {
		t.Fatalf("after the proposal = %v", names)
	}
	for _, step := range tc.designSchedule(caseID).Steps {
		if step.DoneAt != nil || step.Finished != slices.Contains([]string{"丈量", "平面配置", "提案與風格"}, step.Name) {
			t.Fatalf("the designer sees the same progress, unticked: %+v", step)
		}
	}
}

func TestUnfinishedDesignStepsStayUntilDoneOrNotNeeded(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("林宅")
	token := tc.progressToken(caseID)
	steps := tc.startDesignSteps(caseID, "2026-12-01").Steps
	tc.assign(caseID, store.CrewAssignmentInput{Trade: "拆除", StartsOn: "2026-12-01"})
	tc.markDesignSteps(caseID, true, steps[0], steps[1], steps[2], steps[5])
	tc.passDays(30)
	if due := tc.designStepsDue(caseID); !reflect.DeepEqual(due, []store.DueDesignStep{{Name: "依意見修圖", DueOn: "2026-12-18", Kind: domain.DesignStepRevision}, {Name: "施工圖", DueOn: "2026-12-28", Kind: domain.DesignStepDrawings}}) {
		t.Fatalf("open steps keep reminding after the start: %+v", due)
	}
	skip := func(step store.DesignStep, skipped bool) store.DesignSchedule {
		var schedule store.DesignSchedule
		tc.do(http.MethodPost, fmt.Sprintf("/api/design-steps/%d/skip", step.ID), store.DesignStepSkipInput{Skipped: skipped}, http.StatusOK, &schedule)
		return schedule
	}
	if skipped := skip(steps[3], true); skipped.Steps[3].SkippedAt == nil || skipped.Steps[3].Proof != "" {
		t.Fatalf("skipped = %+v", skipped.Steps[3])
	}
	if open := tc.shareView(token).Progress.OpenDesignSteps; !reflect.DeepEqual(open, []shareDesignStep{{Name: "施工圖", DueOn: "2026-12-28"}}) {
		t.Fatalf("client open steps = %+v", open)
	}
	if due := tc.designStepsDue(caseID); len(due) != 1 {
		t.Fatalf("a step that is not needed does not remind: %+v", due)
	}
	if restored := skip(steps[3], false); restored.Steps[3].SkippedAt != nil || len(tc.designStepsDue(caseID)) != 2 {
		t.Fatalf("restored = %+v", restored.Steps[3])
	}
	skip(steps[3], true)
	tc.markDesignSteps(caseID, true, steps[4])
	if view := tc.shareView(token); view.Progress.OpenDesignSteps != nil || tc.designStepsDue(caseID) != nil {
		t.Fatalf("nothing is left: %+v", view.Progress.OpenDesignSteps)
	}
	tc.do(http.MethodPost, "/api/design-steps/999999/skip", store.DesignStepSkipInput{Skipped: true}, http.StatusNotFound, nil)
	tc.anonymous().do(http.MethodPost, fmt.Sprintf("/api/design-steps/%d/skip", steps[3].ID), store.DesignStepSkipInput{Skipped: true}, http.StatusUnauthorized, nil)
}

func TestClientAcknowledgesChangedDesignDates(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("林宅")
	other := tc.newCase("陳宅")
	token := tc.progressToken(caseID)
	otherToken := tc.progressToken(other)
	client := tc.anonymous()
	steps := tc.startDesignSteps(caseID, "2026-12-02").Steps
	drawings := steps[4]
	*tc.clock = tc.clock.Add(time.Hour)
	tc.do(http.MethodPost, "/api/share-links/"+token+"/sent", nil, http.StatusNoContent, nil)
	moved := tc.changeDesignStep(drawings, "2026-12-30", false)
	if moved.Steps[4].UnseenChangeFrom != drawings.DueOn || moved.Steps[4].ChangeSeenAt != nil {
		t.Fatalf("moved step = %+v", moved.Steps[4])
	}
	seen := func(dueOn string) store.DesignDatesSeenInput {
		return store.DesignDatesSeenInput{Dates: []store.SeenDesignDate{{StepID: drawings.ID, DueOn: dueOn}}}
	}
	path := "/api/share/" + token + "/design-dates-seen"
	want := []shareDesignDateChange{{StepID: drawings.ID, Name: "施工圖", From: drawings.DueOn, DueOn: "2026-12-30"}}
	if changes := tc.shareView(token).Progress.DesignDateChanges; !reflect.DeepEqual(changes, want) {
		t.Fatalf("changes = %+v", changes)
	}
	client.do(http.MethodPost, "/api/share/"+otherToken+"/design-dates-seen", seen("2026-12-30"), http.StatusOK, nil)
	client.do(http.MethodPost, path, seen(drawings.DueOn), http.StatusConflict, nil)
	client.do(http.MethodPost, path, store.DesignDatesSeenInput{}, http.StatusBadRequest, nil)
	if still := tc.designSchedule(caseID).Steps[4]; still.UnseenChangeFrom == "" {
		t.Fatalf("another case or an outdated page must not acknowledge: %+v", still)
	}

	before := tc.designSchedule(caseID)
	var view shareView
	client.do(http.MethodPost, path, seen("2026-12-30"), http.StatusOK, &view)
	acknowledgedAt := *tc.clock
	if view.Progress.DesignDateChanges != nil || view.Progress.DesignSteps[4].ChangedFrom != drawings.DueOn {
		t.Fatalf("acknowledged view = %+v", view.Progress)
	}
	*tc.clock = tc.clock.Add(time.Hour)
	client.do(http.MethodPost, path, seen("2026-12-30"), http.StatusOK, nil)
	after := tc.designSchedule(caseID)
	if at := after.Steps[4].ChangeSeenAt; at == nil || !at.Equal(acknowledgedAt) {
		t.Fatalf("the first tap counts: %v, want %v", at, acknowledgedAt)
	}
	before.Steps[4].UnseenChangeFrom, before.Steps[4].ChangeSeenAt = "", after.Steps[4].ChangeSeenAt
	if !reflect.DeepEqual(before, after) {
		t.Fatalf("nothing else changes: %+v, want %+v", after, before)
	}

	again := tc.changeDesignStep(after.Steps[4], "2026-12-31", false)
	if again.Steps[4].UnseenChangeFrom != "2026-12-30" || again.Steps[4].ChangeSeenAt != nil {
		t.Fatalf("a further change asks again: %+v", again.Steps[4])
	}
	if back := tc.changeDesignStep(again.Steps[4], drawings.DueOn, false); back.Steps[4].UnseenChangeFrom != "2026-12-30" {
		t.Fatalf("returning to the first date is a change for a client who knows the second: %+v", back.Steps[4])
	}
	tc.markDesignSteps(caseID, true, drawings)
	if changes := tc.shareView(token).Progress.DesignDateChanges; changes != nil {
		t.Fatalf("a finished step asks nothing: %+v", changes)
	}
}

func TestDesignDateAcknowledgementIsLimitedToProgressLinks(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("林宅")
	input := store.DesignDatesSeenInput{Dates: []store.SeenDesignDate{{StepID: 1, DueOn: "2026-12-30"}}}
	crew := tc.assign(caseID, store.CrewAssignmentInput{Trade: "拆除", StartsOn: "2026-12-20"})
	client := tc.anonymous()
	client.do(http.MethodPost, "/api/share/"+tc.assignmentLink(crew)+"/design-dates-seen", input, http.StatusBadRequest, nil)
	path := "/api/share/" + tc.progressToken(caseID) + "/design-dates-seen"
	for range shareWritesPerLink.burst {
		client.do(http.MethodPost, path, input, http.StatusOK, nil)
	}
	client.do(http.MethodPost, path, input, http.StatusTooManyRequests, nil)
}

func TestAcceptedCaseEndsItsDesignSchedule(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("林宅")
	token := tc.progressToken(caseID)
	tc.startDesignSteps(caseID, "2026-12-01")
	tc.confirmedQuoteVersion(caseID, item("木作", "系統櫃", "式", 1000, 50000))
	tc.acceptCase(caseID)
	if view := tc.shareView(token); view.Progress.DesignSteps != nil || view.Progress.OpenDesignSteps != nil || tc.designStepsDue(caseID) != nil {
		t.Fatalf("after acceptance: %+v", view.Progress)
	}
}

func TestChangedDesignDatesAreMarkedOnlyAfterTheClientCouldSeeThem(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("林宅")
	token := tc.progressToken(caseID)
	tc.anonymous().do(http.MethodGet, "/api/share/"+token, nil, http.StatusOK, nil)
	*tc.clock = tc.clock.Add(time.Hour)
	steps := tc.startDesignSteps(caseID, "2026-12-02").Steps
	private := tc.changeDesignStep(steps[1], "2026-12-09", true)
	for _, step := range private.Steps {
		if step.ChangedFrom != "" {
			t.Fatalf("the client has not seen these dates: %+v", step)
		}
	}
	*tc.clock = tc.clock.Add(time.Hour)
	tc.do(http.MethodPost, "/api/share-links/"+token+"/sent", nil, http.StatusNoContent, nil)
	*tc.clock = tc.clock.Add(time.Hour)
	moved := tc.changeDesignStep(private.Steps[1], "2026-12-11", false)
	moved = tc.changeDesignStep(moved.Steps[1], "2026-12-14", false)
	shared := tc.shareView(token).Progress.DesignSteps
	if moved.Steps[1].ChangedFrom != "2026-12-09" || shared[1].ChangedFrom != "2026-12-09" || shared[2].ChangedFrom != "" {
		t.Fatalf("changed from = %+v, shared %+v", moved.Steps[1], shared)
	}
	done := tc.markDesignSteps(caseID, true, moved.Steps[1])
	if shared := tc.shareView(token).Progress.DesignSteps; shared[1].ChangedFrom != "" {
		t.Fatalf("a finished step does not explain its date: %+v", shared[1])
	}
	restored := tc.changeDesignStep(done.Steps[1], "2026-12-09", false)
	if restored.Steps[1].ChangedFrom != "" {
		t.Fatalf("back on the first date: %+v", restored.Steps[1])
	}
}

func TestHomeRemindsOfDesignStepsDueSoonOrOverdue(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("林宅")
	steps := tc.startDesignSteps(caseID, "2026-12-04").Steps
	if due := tc.designStepsDue(caseID); due != nil {
		t.Fatalf("three days away is not soon: %+v", due)
	}
	tc.passDays(1)
	if due := tc.designStepsDue(caseID); !reflect.DeepEqual(due, []store.DueDesignStep{{Name: "丈量", DueOn: "2026-12-04", Kind: domain.DesignStepMeasure}}) {
		t.Fatalf("due = %+v", due)
	}
	tc.passDays(8)
	if due := tc.designStepsDue(caseID); len(due) != 2 {
		t.Fatalf("overdue and soon = %+v", due)
	}
	tc.markDesignSteps(caseID, true, steps[0], steps[1])
	if due := tc.designStepsDue(caseID); due != nil {
		t.Fatalf("finished steps do not remind: %+v", due)
	}
}

func TestCaseOnItsDesignScheduleIsNotAStaleLead(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("林宅")
	tc.startDesignSteps(caseID, "2026-12-01")
	steps := tc.designSchedule(caseID).Steps
	tc.markDesignSteps(caseID, true, steps[0], steps[1])
	tc.passDays(10)
	if stale := tc.staleLeadNames(); len(stale) != 0 {
		t.Fatalf("the next step is still ahead: %v", stale)
	}
	tc.wantLeadNext("林宅", leadCaseCreated, leadWaitsForDesigner, store.StageMeet)
	tc.passDays(5)
	if stale := tc.staleLeadNames(); !reflect.DeepEqual(stale, []string{"林宅"}) {
		t.Fatalf("a missed step is stale again: %v", stale)
	}
}

func TestCalendarFeedListsOpenDesignSteps(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("林宅")
	steps := tc.startDesignSteps(caseID, "2026-12-01").Steps
	tc.markDesignSteps(caseID, true, steps[0])
	token := tc.calendarFeedToken(http.MethodPost)
	_, body := tc.getCalendar(calendarPath(token), "", http.StatusOK)
	if strings.Contains(body, "設計｜丈量") || !strings.Contains(body, "設計｜平面配置（林宅）") {
		t.Fatalf("calendar = %s", body)
	}
	tc.assign(caseID, store.CrewAssignmentInput{Trade: "拆除", StartsOn: "2026-12-01"})
	if _, started := tc.getCalendar(calendarPath(token), "", http.StatusOK); !strings.Contains(started, "設計｜施工圖") {
		t.Fatal("unfinished design steps stay in the calendar after construction starts")
	}
}

func TestDesignStepsAreExportedAndDeletedWithTheCase(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("林宅")
	tc.startDesignSteps(caseID, "2026-12-01")
	var export caseExport
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/export", caseID), nil, http.StatusOK, &export)
	if len(export.DesignSteps) != 6 {
		t.Fatalf("exported steps = %+v", export.DesignSteps)
	}
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/archive", caseID), nil, http.StatusOK, nil)
	tc.do(http.MethodDelete, fmt.Sprintf("/api/cases/%d", caseID), nil, http.StatusNoContent, nil)
}
