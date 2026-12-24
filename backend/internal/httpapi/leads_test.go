package httpapi

import (
	"fmt"
	"net/http"
	"reflect"
	"strings"
	"testing"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (tc *testClient) leadBoard() leadBoard {
	tc.t.Helper()
	var board leadBoard
	tc.do(http.MethodGet, "/api/leads", nil, http.StatusOK, &board)
	return board
}

func (tc *testClient) leadNamed(name string) lead {
	tc.t.Helper()
	for _, l := range tc.leadBoard().Leads {
		if l.Name == name {
			return l
		}
	}
	tc.t.Fatalf("lead %q is not listed", name)
	return lead{}
}

func (tc *testClient) staleLeadNames() []string {
	tc.t.Helper()
	var stale []staleLead
	tc.do(http.MethodGet, "/api/leads/stale", nil, http.StatusOK, &stale)
	names := []string{}
	for _, l := range stale {
		names = append(names, l.Name)
	}
	return names
}

func (tc *testClient) passDays(days int) {
	*tc.clock = tc.clock.Add(time.Duration(days) * 24 * time.Hour)
	tc.login()
}

func (tc *testClient) wantLead(name string, step leadStep, waiting leadWaiting, action leadActionKind) lead {
	tc.t.Helper()
	got := tc.leadNamed(name)
	if got.Step != step || got.WaitingFor != waiting || got.Action.Kind != action {
		tc.t.Fatalf("lead %s = step %s, waiting for %s, action %s; want %s, %s, %s", name, got.Step, got.WaitingFor, got.Action.Kind, step, waiting, action)
	}
	if got.Kind == store.LeadCase {
		tc.wantSameNextStep(got)
	}
	return got
}

func (tc *testClient) wantLeadNext(name string, step leadStep, waiting leadWaiting, next store.DesignStageStep) lead {
	tc.t.Helper()
	got := tc.wantLead(name, step, waiting, leadDesignStep)
	if got.NextStep == nil || got.NextStep.Key != next {
		tc.t.Fatalf("lead %s goes on with %+v, want %s", name, got.NextStep, next)
	}
	return got
}

func (tc *testClient) wantSameNextStep(listed lead) {
	tc.t.Helper()
	stage := tc.caseDetail(listed.ID).DesignStage
	var onCasePage *stageStep
	if stage != nil && stage.Next != "" {
		next := stage.step(stage.Next)
		onCasePage = &next
	}
	if !reflect.DeepEqual(listed.NextStep, onCasePage) || (onCasePage != nil && listed.IntakeAnswered != stage.IntakeAnswered) {
		tc.t.Fatalf("lead %s goes on with %+v, its case page with %+v", listed.Name, listed.NextStep, onCasePage)
	}
}

func (tc *testClient) saveMeasurement(caseID int64) {
	tc.t.Helper()
	tc.do(http.MethodPut, fmt.Sprintf("/api/cases/%d/measurements", caseID),
		map[string]any{"items": []store.MeasurementInput{{Name: "客廳", LengthCm: 400, WidthCm: 300}}}, http.StatusOK, nil)
}

func (tc *testClient) pause(path, reason string, wantStatus int) {
	tc.t.Helper()
	tc.do(http.MethodPost, path+"/pause", store.LeadPauseInput{Reason: reason}, wantStatus, nil)
}

func TestLeadStepsFollowTheClientFromIntakeToSignedQuote(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	intake := tc.newIntake("王小姐", "")
	tc.wantLead("王小姐", leadIntakeWaiting, leadWaitsForClient, leadSendIntake)
	tc.passDays(2)
	tc.wantLead("王小姐", leadIntakeWaiting, leadWaitsForClient, leadRemindIntake)

	client := tc.anonymous()
	client.do(http.MethodPut, "/api/share/"+intake.Token+"/intake", intakeAnswers(), http.StatusOK, nil)
	submitted := tc.wantLead("王小姐", leadIntakeSubmitted, leadWaitsForDesigner, leadCreateCase)
	if submitted.Budget != 1500000 || submitted.IdleDays != 0 {
		t.Fatalf("submitted lead = %+v", submitted)
	}

	var c store.Case
	tc.do(http.MethodPost, fmt.Sprintf("/api/client-intakes/%d/case", intake.ID), map[string]any{"name": "王宅", "clientName": "王小姐", "budget": 1500000}, http.StatusCreated, &c)
	if leads := tc.leadBoard().Leads; len(leads) != 1 {
		t.Fatalf("a converted intake must not be listed twice: %+v", leads)
	}
	if created := tc.wantLeadNext("王宅", leadCaseCreated, leadWaitsForDesigner, store.StageMeet); created.Budget != 1500000 || !created.IntakeAnswered {
		t.Fatalf("created lead = %+v", created)
	}
	tc.saveMeasurement(c.ID)
	tc.wantLeadNext("王宅", leadMeasured, leadWaitsForDesigner, store.StageAgreement)

	draft := tc.startAgreement(c.ID)
	if edit := tc.wantLeadNext("王宅", leadMeasured, leadWaitsForDesigner, store.StageAgreement); edit.NextStep.TargetID != draft.ID {
		t.Fatalf("draft agreement step = %+v", edit.NextStep)
	}
	sentAgreement := tc.sentAgreement(c.ID, agreementInput())
	tc.wantLeadNext("王宅", leadAgreementSent, leadWaitsForClient, store.StageNeeds)
	tc.passDays(3)
	reminder := tc.wantLead("王宅", leadAgreementSent, leadWaitsForClient, leadRemindClient).Reminder
	if reminder == nil || reminder.Kind != todoDesignAgreement || reminder.TargetID != sentAgreement.ID || reminder.Token != sentAgreement.ShareToken {
		t.Fatalf("agreement reminder = %+v", reminder)
	}
	tc.signAgreement(sentAgreement.ShareToken, http.StatusOK)
	tc.wantLeadNext("王宅", leadAgreementSigned, leadWaitsForDesigner, store.StageNeeds)

	proposal := tc.createProposal(c.ID, proposalInput(proposalOption("木質", tc.uploadPhoto(c.ID).ID)))
	tc.wantLeadNext("王宅", leadAgreementSigned, leadWaitsForDesigner, store.StageProposal)
	proposal = tc.proposalAction(proposal.ID, "send", http.StatusOK)
	tc.wantLeadNext("王宅", leadProposalSent, leadWaitsForClient, store.StageChoices)
	tc.askNewProposal(proposal, "太深了")
	if revise := tc.wantLeadNext("王宅", leadProposalAsked, leadWaitsForDesigner, store.StageProposal); revise.NextStep.TargetID != proposal.ID {
		t.Fatalf("revise step = %+v", revise.NextStep)
	}
	proposal = tc.proposalAction(proposal.ID, "revise", http.StatusOK)
	if edit := tc.wantLeadNext("王宅", leadProposalAsked, leadWaitsForDesigner, store.StageProposal); edit.NextStep.TargetID != proposal.ID {
		t.Fatalf("new version step = %+v", edit.NextStep)
	}
	proposal = tc.proposalAction(proposal.ID, "send", http.StatusOK)
	tc.answerProposal(proposal, 0)
	tc.wantLeadNext("王宅", leadProposalChosen, leadWaitsForDesigner, store.StageChoices)

	quote := tc.draftQuoteVersion(c.ID, item("木作", "系統櫃", "式", 1000, 50000))
	tc.wantLeadNext("王宅", leadProposalChosen, leadWaitsForDesigner, store.StageQuote)
	tc.do(http.MethodPost, fmt.Sprintf("/api/quotes/%d/send", quote.ID), nil, http.StatusOK, &quote)
	tc.wantLead("王宅", leadQuoteSent, leadWaitsForClient, leadOpenQuote)
	client.do(http.MethodPost, "/api/share/"+quote.ShareToken+"/confirm", map[string]string{"name": "王小姐"}, http.StatusOK, nil)
	board := tc.leadBoard()
	if len(board.Leads) != 0 {
		t.Fatalf("a signed quote ends the pipeline: %+v", board.Leads)
	}
	if board.Year != (store.LeadYear{Came: 1, Design: 1, Construction: 1}) {
		t.Fatalf("year = %+v", board.Year)
	}
}

func TestSentQuoteCanBeFollowedUpBeforeItExpiresAndTurnsToTheDesignerAfter(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	_, quote := tc.sentQuote("林宅")
	tc.passDays(3)
	followUp := tc.wantLead("林宅", leadQuoteSent, leadWaitsForClient, leadRemindClient)
	if followUp.Reminder == nil || followUp.Reminder.DueOn != quote.ValidUntil || followUp.Expired {
		t.Fatalf("quote follow-up = %+v", followUp)
	}
	tc.passDays(60)
	expired := tc.wantLead("林宅", leadQuoteSent, leadWaitsForDesigner, leadOpenQuote)
	if !expired.Expired || expired.Reminder != nil || expired.Action.TargetID != quote.ID {
		t.Fatalf("an expired quote is extended before the client is reminded: %+v", expired)
	}
	tc.do(http.MethodPut, fmt.Sprintf("/api/quotes/%d/valid-until", quote.ID), store.ValidUntilInput{ValidUntil: tc.clock.AddDate(0, 0, 30).Format(time.DateOnly)}, http.StatusOK, nil)
	if extended := tc.wantLead("林宅", leadQuoteSent, leadWaitsForClient, leadRemindClient); extended.Expired || extended.Reminder.Overdue {
		t.Fatalf("extended quote lead = %+v", extended)
	}
}

func TestClientQuestionOnAQuoteIsTheDesignersTurn(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	_, quote := tc.sentQuote("林宅")
	tc.anonymous().do(http.MethodPost, "/api/share/"+quote.ShareToken+"/requests", store.ClientRequestInput{Description: "櫃子可以改顏色嗎？", Name: "林小姐"}, http.StatusCreated, nil)
	if asked := tc.wantLead("林宅", leadQuoteSent, leadWaitsForDesigner, leadAnswerClient); asked.Reminder != nil {
		t.Fatalf("no reminder while the client waits for an answer: %+v", asked)
	}
}

func TestIdleDaysCountFromTheLastMovementOfEitherSide(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID, quote := tc.sentQuote("林宅")
	tc.newIntake("陳小姐", "")
	tc.passDays(7)
	if stale := tc.staleLeadNames(); len(stale) != 0 {
		t.Fatalf("seven days is not over seven days: %v", stale)
	}
	tc.passDays(1)
	if got := tc.leadNamed("林宅"); got.IdleDays != 8 || !got.Stale {
		t.Fatalf("lead after 8 quiet days = %+v", got)
	}
	if stale := tc.staleLeadNames(); !reflect.DeepEqual(stale, []string{"陳小姐", "林宅"}) {
		t.Fatalf("stale leads = %v", stale)
	}
	tc.remindQuote(quote.ID, http.StatusOK)
	if got := tc.leadNamed("林宅"); got.IdleDays != 8 || got.Stale || got.LastRemindedAt == nil {
		t.Fatalf("a reminder pauses the nagging but is not a movement: %+v", got)
	}
	tc.passDays(8)
	tc.anonymous().do(http.MethodGet, "/api/share/"+quote.ShareToken, nil, http.StatusOK, nil)
	if got := tc.leadNamed("林宅"); got.IdleDays != 0 || got.Stale {
		t.Fatalf("the client opening the link is a movement: %+v", got)
	}
	tc.passDays(10)
	today := tc.clock.Format(time.DateOnly)
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/appointments", caseID), store.AppointmentInput{StartsOn: today, StartsAt: "10:00", Title: "討論報價"}, http.StatusCreated, nil)
	tc.passDays(9)
	if got := tc.leadNamed("林宅"); got.IdleDays != 9 || !got.Stale || got.NextAppointment != nil {
		t.Fatalf("a past appointment is a movement on its day: %+v", got)
	}
	tomorrow := tc.clock.AddDate(0, 0, 1).Format(time.DateOnly)
	*tc.clock = tc.clock.Add(-8 * 24 * time.Hour)
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/appointments", caseID), store.AppointmentInput{StartsOn: tomorrow, Title: "丈量"}, http.StatusCreated, nil)
	tc.passDays(8)
	if got := tc.leadNamed("林宅"); got.Stale || got.NextAppointment == nil || got.NextAppointment.Title != "丈量" {
		t.Fatalf("an upcoming appointment is not stale: %+v", got)
	}
}

func TestStaleLeadsLeaveSubmittedIntakesToTheirOwnHomeRow(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	intake := tc.newIntake("王小姐", "")
	tc.anonymous().do(http.MethodPut, "/api/share/"+intake.Token+"/intake", intakeAnswers(), http.StatusOK, nil)
	tc.passDays(20)
	if got := tc.leadNamed("王小姐"); !got.Stale {
		t.Fatalf("submitted lead = %+v", got)
	}
	if stale := tc.staleLeadNames(); len(stale) != 0 {
		t.Fatalf("stale leads = %v", stale)
	}
}

func TestLeadsSortByWhoNeedsAttention(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	tc.newCase("久沒動宅")
	tc.passDays(12)
	tc.sentQuote("剛送報價宅")
	tc.newCase("剛建案宅")
	names := []string{}
	for _, l := range tc.leadBoard().Leads {
		names = append(names, l.Name)
	}
	if want := []string{"久沒動宅", "剛建案宅", "剛送報價宅"}; !reflect.DeepEqual(names, want) {
		t.Fatalf("lead order = %v, want %v", names, want)
	}
}

func TestPausedIntakeLeavesTheListUntilResumedOrAnswered(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	intake := tc.newIntake("王小姐", "")
	path := fmt.Sprintf("/api/client-intakes/%d", intake.ID)
	tc.anonymous().do(http.MethodPost, path+"/pause", store.LeadPauseInput{}, http.StatusUnauthorized, nil)
	tc.pause("/api/client-intakes/999999", "", http.StatusNotFound)
	tc.pause(path, strings.Repeat("長", 101), http.StatusBadRequest)
	tc.passDays(9)
	tc.pause(path, " 預算不夠 ", http.StatusNoContent)
	board := tc.leadBoard()
	if len(board.Leads) != 0 || len(board.Paused) != 1 || board.Paused[0].Reason != "預算不夠" || board.Paused[0].Kind != store.LeadIntake {
		t.Fatalf("board after pause = %+v", board)
	}
	if stale := tc.staleLeadNames(); len(stale) != 0 {
		t.Fatalf("a paused lead must not remind: %v", stale)
	}
	tc.do(http.MethodPost, path+"/resume", nil, http.StatusNoContent, nil)
	tc.do(http.MethodPost, path+"/resume", nil, http.StatusConflict, nil)
	if got := tc.leadNamed("王小姐"); got.IdleDays != 0 {
		t.Fatalf("resuming restarts the count: %+v", got)
	}
	tc.pause(path, "", http.StatusNoContent)
	tc.anonymous().do(http.MethodPut, "/api/share/"+intake.Token+"/intake", intakeAnswers(), http.StatusOK, nil)
	tc.wantLead("王小姐", leadIntakeSubmitted, leadWaitsForDesigner, leadCreateCase)
	var c store.Case
	tc.do(http.MethodPost, path+"/case", map[string]any{"name": "王宅"}, http.StatusCreated, &c)
	tc.pause(path, "", http.StatusConflict)
}

func TestPausedCaseIsArchivedWithItsReason(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID, _ := tc.sentQuote("林宅")
	path := fmt.Sprintf("/api/cases/%d", caseID)
	tc.pause(path, "屋主改找別人", http.StatusNoContent)
	var archived store.CaseWithSummary
	tc.do(http.MethodGet, path, nil, http.StatusOK, &archived)
	if archived.ArchivedAt == nil || archived.ArchiveReason != "屋主改找別人" {
		t.Fatalf("paused case = %+v", archived.Case)
	}
	board := tc.leadBoard()
	if len(board.Leads) != 0 || len(board.Paused) != 1 || board.Paused[0].Name != "林宅" || board.Paused[0].Kind != store.LeadCase {
		t.Fatalf("board after pausing a case = %+v", board)
	}
	var restored store.CaseWithSummary
	tc.do(http.MethodPost, path+"/unarchive", nil, http.StatusOK, &restored)
	if restored.ArchivedAt != nil || restored.ArchiveReason != "" {
		t.Fatalf("restored case = %+v", restored.Case)
	}
	tc.leadNamed("林宅")

	signed := tc.caseWithConfirmedQuote(100000)
	tc.pause(fmt.Sprintf("/api/cases/%d", signed), "", http.StatusConflict)
	tc.pause("/api/cases/999999", "", http.StatusNotFound)
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/archive", signed), nil, http.StatusOK, nil)
	if paused := tc.leadBoard().Paused; len(paused) != 0 {
		t.Fatalf("a finished job is not a lost lead: %+v", paused)
	}
}

func TestLeadYearCountsEachClientOnceWithinTwelveMonths(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	tc.caseWithConfirmedQuote(100000)
	tc.newIntake("去年的客人", "")
	tc.passDays(200)
	mistaken := tc.newIntake("傳錯人", "")
	tc.do(http.MethodPost, fmt.Sprintf("/api/client-intakes/%d/disable", mistaken.ID), nil, http.StatusOK, nil)
	lost := tc.newIntake("沒下文", "")
	tc.pause(fmt.Sprintf("/api/client-intakes/%d", lost.ID), "", http.StatusNoContent)
	tc.signedAgreement(tc.newCase("只簽設計"))
	if year := tc.leadBoard().Year; year != (store.LeadYear{Came: 4, Design: 1, Construction: 1}) {
		t.Fatalf("year = %+v", year)
	}
	tc.passDays(200)
	if year := tc.leadBoard().Year; year != (store.LeadYear{Came: 2, Design: 1}) {
		t.Fatalf("year after the first ones aged out = %+v", year)
	}
}

func TestLeadQueriesDoNotGrowWithLeads(t *testing.T) {
	t.Parallel()
	tc, counter := newQueryCountingTestClient(t)
	tc.login()
	addLeads := func(name string) {
		tc.newIntake(name, "")
		caseID, _ := tc.sentQuote(name + "宅")
		tc.sentAgreement(caseID, agreementInput())
	}
	queries := func(path string) int64 {
		before := counter.count.Load()
		tc.do(http.MethodGet, path, nil, http.StatusOK, nil)
		return counter.count.Load() - before
	}
	addLeads("甲")
	board, stale := queries("/api/leads"), queries("/api/leads/stale")
	addLeads("乙")
	addLeads("丙")
	if again := queries("/api/leads"); again != board {
		t.Errorf("GET /api/leads ran %d queries with 2 leads and %d with 6", board, again)
	}
	if again := queries("/api/leads/stale"); again != stale {
		t.Errorf("GET /api/leads/stale ran %d queries with 2 leads and %d with 6", stale, again)
	}
	t.Logf("leads %d queries, stale leads %d queries", board, stale)
}

func TestLeadWithoutADesignStepSaysWhoseTurnItIs(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("林宅")
	for _, step := range []store.DesignStageStep{store.StageMeet, store.StageEstimate, store.StageAgreement} {
		tc.do(http.MethodPut, fmt.Sprintf("/api/cases/%d/design-stage/skipped", caseID), store.DesignStageSkipInput{Step: step, Skipped: true}, http.StatusOK, nil)
	}
	tc.wantLeadNext("林宅", leadCaseCreated, leadWaitsForDesigner, store.StageMeasure)
	tc.startDesignSteps(caseID, tc.clock.Format(time.DateOnly))
	if due := tc.designStepsDue(caseID); len(due) == 0 || due[0].Kind != domain.DesignStepMeasure {
		t.Fatalf("due design steps = %+v", due)
	}
	tc.wantLead("林宅", leadCaseCreated, leadWaitsForDesigner, leadOpenCase)
}

func TestLeadAndCasePageAgreeOnListsMeetingsAndSelections(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("林宅")
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/meetings", caseID), store.MeetingInput{Title: "初談", HeldOn: tc.clock.Format(time.DateOnly), Body: "談風格"}, http.StatusCreated, nil)
	tc.wantLeadNext("林宅", leadCaseCreated, leadWaitsForDesigner, store.StageEstimate)
	tc.addNeeds(caseID, needInput("廚房", "洗碗機", store.NeedMust))
	tc.wantLeadNext("林宅", leadCaseCreated, leadWaitsForDesigner, store.StageNeeds)
	tc.seedConfirmedNeeds(caseID)
	tc.addSelection(caseID, store.SelectionInput{Item: "地磚", Spec: "霧面灰"})
	tc.wantLeadNext("林宅", leadCaseCreated, leadWaitsForDesigner, store.StageChoices)
	tc.confirmSelections(caseID)
	tc.wantLeadNext("林宅", leadCaseCreated, leadWaitsForDesigner, store.StageQuote)
}
