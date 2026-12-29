package httpapi

import (
	"fmt"
	"net/http"
	"strings"
	"testing"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func stageStates(stage designStage) string {
	states := make([]string, len(stage.Steps))
	for i, step := range stage.Steps {
		states[i] = string(step.State)
	}
	return strings.Join(states, " ")
}

func TestDesignStageRules(t *testing.T) {
	t.Parallel()
	at := time.Date(2026, 12, 1, 0, 0, 0, 0, time.UTC)
	sentList := store.ListShare{Token: "t", SharedAt: &at, Awaiting: true}
	confirmedList := store.ListShare{Token: "t", SharedAt: &at, ConfirmedAt: &at}
	agreement := func(status store.DesignAgreementStatus) []store.DesignAgreementBrief {
		return []store.DesignAgreementBrief{{Status: status}}
	}
	proposal := func(statuses ...store.ProposalStatus) []store.ProposalBrief {
		briefs := []store.ProposalBrief{}
		for _, status := range statuses {
			briefs = append(briefs, store.ProposalBrief{Status: status})
		}
		return briefs
	}
	selection := func(item string, status store.SelectionStatus) store.Selection {
		return store.Selection{Item: item, Status: status}
	}
	cases := []struct {
		name    string
		facts   store.DesignStageFacts
		sources clientTodoSources
		due     []store.DueDesignStep
		want    string
		next    store.DesignStageStep
		client  clientDesignStage
	}{
		{"a new case starts with the first meeting", store.DesignStageFacts{}, clientTodoSources{}, nil,
			"todo todo todo todo todo todo todo todo todo", store.StageMeet, ""},
		{"a visit in the past counts as met", store.DesignStageFacts{Visited: true}, clientTodoSources{}, nil,
			"done todo todo todo todo todo todo todo todo", store.StageEstimate, clientTalking},
		{"a draft is finished before something new is started", store.DesignStageFacts{EstimateDraft: true}, clientTodoSources{}, nil,
			"todo draft todo todo todo todo todo todo todo", store.StageEstimate, ""},
		{"tomorrow's visit comes before a draft", store.DesignStageFacts{EstimateDraft: true, NextVisitOn: "2026-12-02"}, clientTodoSources{}, nil,
			"todo draft todo todo todo todo todo todo todo", store.StageMeet, ""},
		{"a later visit does not", store.DesignStageFacts{EstimateDraft: true, NextVisitOn: "2026-12-05"}, clientTodoSources{}, nil,
			"todo draft todo todo todo todo todo todo todo", store.StageEstimate, ""},
		{"a sent estimate passes over an unrecorded meeting but not a booked one", store.DesignStageFacts{EstimateGiven: true, NextVisitOn: "2026-12-05"}, clientTodoSources{}, nil,
			"todo done todo todo todo todo todo todo todo", store.StageAgreement, clientTalking},
		{"a later first meeting does not hold up a quote that was never sent", store.DesignStageFacts{NextVisitOn: "2026-12-05"},
			clientTodoSources{DesignAgreements: agreement(store.DesignAgreementConfirmed), Proposals: proposal(store.ProposalConfirmed), Quotes: []store.Quote{{ID: 7, Status: store.QuoteDraft}}}, nil,
			"todo passed done passed passed done todo draft todo", store.StageQuote, clientDetailing},
		{"tomorrow's meeting still comes before that quote", store.DesignStageFacts{NextVisitOn: "2026-12-02"}, clientTodoSources{Quotes: []store.Quote{{ID: 7, Status: store.QuoteDraft}}}, nil,
			"todo todo todo todo todo todo todo draft todo", store.StageMeet, ""},
		{"with everything else at the client a later meeting is not an action", store.DesignStageFacts{NextVisitOn: "2026-12-05"}, clientTodoSources{Quotes: []store.Quote{{ID: 7, Status: store.QuoteSent}}}, nil,
			"todo passed passed passed passed passed passed done waiting", "", clientQuote},
		{"trades at work leave only the contract open", store.DesignStageFacts{Building: true, NextVisitOn: "2026-12-01", EstimateDraft: true}, clientTodoSources{Quotes: []store.Quote{{ID: 7, Status: store.QuoteDraft}}}, nil,
			"passed passed passed passed passed passed passed draft todo", store.StageQuote, ""},
		{"trades at work without any quote", store.DesignStageFacts{Building: true}, clientTodoSources{Proposals: proposal(store.ProposalAsked)}, nil,
			"passed passed passed passed passed asked passed todo todo", store.StageQuote, clientProposal},
		{"trades at work while the client reads the quote", store.DesignStageFacts{Building: true, Skipped: []store.DesignStageStep{store.StageQuote}}, clientTodoSources{Quotes: []store.Quote{{ID: 7, Status: store.QuoteSent}}}, nil,
			"passed passed passed passed passed passed passed done waiting", "", clientQuote},
		{"a quote is only given up once trades are at work", store.DesignStageFacts{Visited: true, EstimateGiven: true, Skipped: []store.DesignStageStep{store.StageQuote}}, clientTodoSources{Quotes: []store.Quote{{ID: 7, Status: store.QuoteDraft}}}, nil,
			"done done todo todo todo todo todo draft todo", store.StageQuote, clientTalking},
		{"measuring does not pass over the agreement", store.DesignStageFacts{Measured: true}, clientTodoSources{}, nil,
			"passed passed todo done todo todo todo todo todo", store.StageAgreement, clientPlanning},
		{"while the client reads the agreement the designer goes on", store.DesignStageFacts{EstimateGiven: true}, clientTodoSources{DesignAgreements: agreement(store.DesignAgreementSent)}, nil,
			"passed done waiting todo todo todo todo todo todo", store.StageMeasure, clientTalking},
		{"a signed agreement", store.DesignStageFacts{}, clientTodoSources{DesignAgreements: agreement(store.DesignAgreementConfirmed)}, nil,
			"passed passed done todo todo todo todo todo todo", store.StageMeasure, clientPlanning},
		{"needs waiting for the client", store.DesignStageFacts{}, clientTodoSources{NeedsShare: sentList}, nil,
			"passed passed todo todo waiting todo todo todo todo", store.StageAgreement, clientTalking},
		{"needs written but never sent", store.DesignStageFacts{Visited: true}, clientTodoSources{NeedsShare: store.ListShare{Unsent: true}}, nil,
			"done todo todo todo draft todo todo todo todo", store.StageNeeds, clientTalking},
		{"needs with an unsent change are listed among the alerts", store.DesignStageFacts{Visited: true}, clientTodoSources{NeedsShare: store.ListShare{Token: "t", SharedAt: &at, Awaiting: true, Unsent: true}}, nil,
			"done todo todo todo unsent todo todo todo todo", store.StageEstimate, clientTalking},
		{"a waiting proposal passes over what comes before", store.DesignStageFacts{}, clientTodoSources{Proposals: proposal(store.ProposalSent)}, nil,
			"passed passed passed passed passed waiting todo todo todo", store.StageChoices, clientProposal},
		{"a newer proposal is still waiting", store.DesignStageFacts{}, clientTodoSources{Proposals: proposal(store.ProposalConfirmed, store.ProposalSent)}, nil,
			"passed passed passed passed passed waiting todo todo todo", store.StageChoices, clientProposal},
		{"a client who wants another proposal gets a new version first", store.DesignStageFacts{EstimateDraft: true}, clientTodoSources{Proposals: proposal(store.ProposalConfirmed, store.ProposalAsked)}, nil,
			"passed passed passed passed passed asked todo todo todo", store.StageProposal, clientProposal},
		{"a chosen proposal", store.DesignStageFacts{}, clientTodoSources{Proposals: proposal(store.ProposalConfirmed)}, nil,
			"passed passed passed passed passed done todo todo todo", store.StageChoices, clientDetailing},
		{"every list that exists must be settled", store.DesignStageFacts{}, clientTodoSources{OutletsShare: confirmedList, CabinetsShare: sentList}, nil,
			"passed passed passed passed passed passed waiting todo todo", store.StageQuote, clientDetailing},
		{"confirmed lists and selections are enough", store.DesignStageFacts{}, clientTodoSources{OutletsShare: confirmedList, Selections: []store.Selection{selection("地磚", store.SelectionConfirmed)}}, nil,
			"passed passed passed passed passed passed done todo todo", store.StageQuote, clientDetailing},
		{"selections nobody sent yet", store.DesignStageFacts{}, clientTodoSources{Proposals: proposal(store.ProposalConfirmed), Selections: []store.Selection{selection("地磚", store.SelectionDraft)}}, nil,
			"passed passed passed passed passed done draft todo todo", store.StageChoices, clientDetailing},
		{"a rejected selection is in the alerts already", store.DesignStageFacts{}, clientTodoSources{Proposals: proposal(store.ProposalConfirmed), Selections: []store.Selection{selection("地磚", store.SelectionRejected)}}, nil,
			"passed passed passed passed passed done asked todo todo", store.StageQuote, clientDetailing},
		{"a draft quote", store.DesignStageFacts{}, clientTodoSources{Proposals: proposal(store.ProposalConfirmed), Quotes: []store.Quote{{ID: 7, Status: store.QuoteDraft}}}, nil,
			"passed passed passed passed passed done todo draft todo", store.StageQuote, clientDetailing},
		{"a sent quote leaves only the signature", store.DesignStageFacts{}, clientTodoSources{Quotes: []store.Quote{{ID: 7, Status: store.QuoteSent}}}, nil,
			"passed passed passed passed passed passed passed done waiting", "", clientQuote},
		{"a new version of a quote the client still reads", store.DesignStageFacts{}, clientTodoSources{Quotes: []store.Quote{{ID: 8, Status: store.QuoteDraft}, {ID: 7, Status: store.QuoteSent}}}, nil,
			"passed passed passed passed passed passed passed draft waiting", store.StageQuote, clientQuote},
		{"a sent quote being changed into the next version", store.DesignStageFacts{}, clientTodoSources{Quotes: []store.Quote{{ID: 8, Status: store.QuoteDraft}, {ID: 7, Status: store.QuoteSuperseded, SentAt: &at}}}, nil,
			"passed passed passed passed passed passed passed draft todo", store.StageQuote, clientRevising},
		{"a sent quote taken back", store.DesignStageFacts{}, clientTodoSources{Quotes: []store.Quote{{ID: 7, Status: store.QuoteDraft, SentAt: &at}}}, nil,
			"passed passed passed passed passed passed passed draft todo", store.StageQuote, ""},
		{"a signed quote", store.DesignStageFacts{}, clientTodoSources{Quotes: []store.Quote{{ID: 7, Status: store.QuoteConfirmed}}}, nil,
			"passed passed passed passed passed passed passed done done", "", clientSigned},
		{"steps this case does not need", store.DesignStageFacts{Visited: true, Skipped: []store.DesignStageStep{store.StageEstimate, store.StageAgreement}}, clientTodoSources{}, nil,
			"done skipped skipped todo todo todo todo todo todo", store.StageMeasure, clientTalking},
		{"a step that was done anyway is not skipped", store.DesignStageFacts{Measured: true, Skipped: []store.DesignStageStep{store.StageMeasure}}, clientTodoSources{}, nil,
			"passed passed todo done todo todo todo todo todo", store.StageAgreement, clientPlanning},
		{"a step the design schedule already reminds of is not repeated", store.DesignStageFacts{EstimateGiven: true, Skipped: []store.DesignStageStep{store.StageAgreement}}, clientTodoSources{}, []store.DueDesignStep{{Kind: domain.DesignStepMeasure}},
			"passed done skipped todo todo todo todo todo todo", "", clientTalking},
	}
	for _, tt := range cases {
		t.Run(tt.name, func(t *testing.T) {
			stage := designStageOf(tt.facts, tt.sources, tt.due, "2026-12-02")
			if got := stageStates(stage); got != tt.want {
				t.Errorf("states = %s\nwant     %s", got, tt.want)
			}
			if wantTurn := strings.HasSuffix(tt.want, "done waiting"); stage.ClientTurn != wantTurn {
				t.Errorf("client turn = %v, want %v", stage.ClientTurn, wantTurn)
			}
			if stage.Next != tt.next {
				t.Errorf("next = %q, want %q", stage.Next, tt.next)
			}
			if got := stage.forClient(); got != tt.client {
				t.Errorf("client stage = %q, want %q", got, tt.client)
			}
		})
	}
}

func TestDesignStageShownToTheClientNeedsNoSchedule(t *testing.T) {
	t.Parallel()
	scheduled := func() *shareStage { return &shareStage{Phase: stageNotStarted, FirstEntryOn: "2026-12-20"} }
	cases := []struct {
		name    string
		stage   *shareStage
		startOn string
		design  clientDesignStage
		want    string
	}{
		{"nothing to say", nil, "", "", "nil"},
		{"design stage without any date", nil, "", clientProposal, "not_started proposal"},
		{"a planned start that slipped is still the design stage", nil, "2026-12-01", clientProposal, "not_started proposal"},
		{"signed without a date", nil, "", clientSigned, "not_started signed"},
		{"signed and the start has passed", nil, "2026-12-01", clientSigned, "nil"},
		{"signed with a crew planned", scheduled(), "", clientSigned, "not_started signed"},
		{"construction hides the design stage", &shareStage{Phase: stageWorking}, "", clientDetailing, "working "},
	}
	for _, tt := range cases {
		t.Run(tt.name, func(t *testing.T) {
			got := "nil"
			if stage := progressStageWithDesign(tt.stage, tt.startOn, tt.design); stage != nil {
				got = fmt.Sprintf("%s %s", stage.Phase, stage.Design)
			}
			if got != tt.want {
				t.Fatalf("stage = %s, want %s", got, tt.want)
			}
		})
	}
}

func (tc *testClient) caseDetail(caseID int64) caseDetail {
	tc.t.Helper()
	var detail caseDetail
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d", caseID), nil, http.StatusOK, &detail)
	return detail
}

func (tc *testClient) wantDesignStage(caseID int64, token, states string, next store.DesignStageStep, client clientDesignStage) {
	tc.t.Helper()
	detail := tc.caseDetail(caseID)
	if detail.DesignStage == nil {
		tc.t.Fatal("the case page shows no design stage")
	}
	if got := stageStates(*detail.DesignStage); got != states || detail.DesignStage.Next != next {
		tc.t.Fatalf("stage = %s, next %q\nwant    %s, next %q", got, detail.DesignStage.Next, states, next)
	}
	tc.wantSameNextStep(tc.leadNamed(detail.Name))
	shared := tc.shareView(token).Progress.Stage
	for side, stage := range map[string]*shareStage{"case page": detail.Stage, "progress link": shared} {
		if (stage == nil && client != "") || (stage != nil && stage.Design != client) {
			tc.t.Fatalf("%s tells the client %+v, want %q", side, stage, client)
		}
	}
}

func TestAFirstMeetingIsSentThenWaitedFor(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("板橋 陳小姐")
	var visit store.Appointment
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/appointments", caseID), store.AppointmentInput{Title: "見面", StartsOn: "2026-12-05"}, http.StatusCreated, &visit)
	if lead := tc.wantLeadNext("板橋 陳小姐", leadCaseCreated, leadWaitsForDesigner, store.StageMeet); !lead.NextStep.Unsent {
		t.Fatalf("a meeting not sent yet = %+v", lead.NextStep)
	}
	tc.do(http.MethodPost, fmt.Sprintf("/api/appointments/%d/sent", visit.ID), nil, http.StatusOK, nil)
	sent := tc.wantLeadNext("板橋 陳小姐", leadCaseCreated, leadWaitsForClient, store.StageEstimate)
	tc.wantSameNextStep(sent)
	if meet := tc.caseDetail(caseID).DesignStage.step(store.StageMeet); meet.Unsent || meet.On != "2026-12-05" {
		t.Fatalf("a meeting sent to the client = %+v", meet)
	}
}

func TestDesignStageFollowsACaseToTheSignature(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("林宅")
	token := tc.progressToken(caseID)
	tc.wantDesignStage(caseID, token, "todo todo todo todo todo todo todo todo todo", store.StageMeet, "")

	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/appointments", caseID), store.AppointmentInput{Title: "初次見面", StartsOn: "2026-12-02"}, http.StatusCreated, nil)
	if meet := tc.caseDetail(caseID).DesignStage.step(store.StageMeet); meet.On != "2026-12-02" || meet.State != stepTodo {
		t.Fatalf("booked meeting = %+v", meet)
	}
	tc.passDays(2)
	tc.sentEstimate(caseID, estimateInput(manualLine("木作", 100000, 200000)))
	tc.wantDesignStage(caseID, token, "done done todo todo todo todo todo todo todo", store.StageAgreement, clientTalking)

	agreement := tc.sentAgreement(caseID, agreementInput())
	tc.saveMeasurement(caseID)
	tc.wantDesignStage(caseID, token, "done done waiting done todo todo todo todo todo", store.StageNeeds, clientPlanning)
	tc.signAgreement(agreement.ShareToken, http.StatusOK)
	tc.addNeeds(caseID, needInput("廚房", "洗碗機", store.NeedMust))
	tc.wantDesignStage(caseID, token, "done done done done draft todo todo todo todo", store.StageNeeds, clientPlanning)
	tc.seedConfirmedNeeds(caseID)

	proposal := tc.sentProposal(caseID, proposalInput(proposalOption("木質", tc.uploadPhoto(caseID).ID)))
	tc.wantDesignStage(caseID, token, "done done done done done waiting todo todo todo", store.StageChoices, clientProposal)
	tc.answerProposal(proposal, 0)
	tc.addSelection(caseID, store.SelectionInput{Item: "地磚", Spec: "霧面灰"})
	tc.wantDesignStage(caseID, token, "done done done done done done draft todo todo", store.StageChoices, clientDetailing)
	tc.confirmSelections(caseID)

	quote := tc.draftQuoteVersion(caseID, item("木作", "系統櫃", "式", 1000, 50000))
	tc.wantDesignStage(caseID, token, "done done done done done done done draft todo", store.StageQuote, clientDetailing)
	tc.do(http.MethodPost, fmt.Sprintf("/api/quotes/%d/send", quote.ID), nil, http.StatusOK, &quote)
	tc.wantDesignStage(caseID, token, "done done done done done done done done waiting", "", clientQuote)

	tc.anonymous().do(http.MethodPost, "/api/share/"+quote.ShareToken+"/confirm", map[string]string{"name": "林小姐"}, http.StatusOK, nil)
	if detail := tc.caseDetail(caseID); detail.DesignStage != nil || detail.Stage == nil || detail.Stage.Design != clientSigned {
		t.Fatalf("signed case = %+v, %+v", detail.DesignStage, detail.Stage)
	}
	if shared := tc.shareView(token).Progress.Stage; shared == nil || shared.Phase != stageNotStarted || shared.Design != clientSigned {
		t.Fatalf("signed client stage = %+v", shared)
	}

	next := tc.draftQuoteVersion(caseID, item("木作", "系統櫃", "式", 1000, 52000))
	tc.do(http.MethodPost, fmt.Sprintf("/api/quotes/%d/send", next.ID), nil, http.StatusOK, nil)
	if shared := tc.shareView(token).Progress.Stage; shared == nil || shared.Design != clientSigned {
		t.Fatalf("a newer quote sent after signing put the case back to design: %+v", shared)
	}
}

func TestDesignStepsCanBeMarkedAsNotNeeded(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("林宅")
	path := fmt.Sprintf("/api/cases/%d/design-stage/skipped", caseID)
	skip := func(step store.DesignStageStep, skipped bool) designStage {
		var detail caseDetail
		tc.do(http.MethodPut, path, store.DesignStageSkipInput{Step: step, Skipped: skipped}, http.StatusOK, &detail)
		return *detail.DesignStage
	}
	skip(store.StageMeet, true)
	skip(store.StageMeet, true)
	if stage := skip(store.StageEstimate, true); stageStates(stage) != "skipped skipped todo todo todo todo todo todo todo" || stage.Next != store.StageAgreement {
		t.Fatalf("skipped = %s, next %q", stageStates(stage), stage.Next)
	}
	if stage := skip(store.StageMeet, false); stageStates(stage) != "todo skipped todo todo todo todo todo todo todo" || stage.Next != store.StageMeet {
		t.Fatalf("restored = %s, next %q", stageStates(stage), stage.Next)
	}
	for _, step := range []store.DesignStageStep{store.StageSign, "unknown", ""} {
		tc.do(http.MethodPut, path, store.DesignStageSkipInput{Step: step, Skipped: true}, http.StatusBadRequest, nil)
	}
	tc.do(http.MethodPut, "/api/cases/999999/design-stage/skipped", store.DesignStageSkipInput{Step: store.StageMeet, Skipped: true}, http.StatusNotFound, nil)
	tc.anonymous().do(http.MethodPut, path, store.DesignStageSkipInput{Step: store.StageMeet, Skipped: true}, http.StatusUnauthorized, nil)
}

func TestStartedTradesKeepAskingForTheContractUntilItIsGivenUp(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("林宅")
	quote := tc.draftQuoteVersion(caseID, item("木作", "系統櫃", "式", 1000, 50000))
	tc.assign(caseID, store.CrewAssignmentInput{Trade: "油漆", StartsOn: "2026-12-20"})
	if stage := tc.caseDetail(caseID).DesignStage; stage == nil || stage.Building || stage.Next != store.StageQuote {
		t.Fatalf("with a trade planned = %+v", stage)
	}
	tc.assign(caseID, store.CrewAssignmentInput{Trade: "拆除", StartsOn: "2026-12-01"})
	const onlyContract = "passed passed passed passed passed passed passed draft todo"
	started := tc.caseDetail(caseID)
	if stage := started.DesignStage; stage == nil || !stage.Building || stageStates(*stage) != onlyContract || !stage.step(store.StageQuote).Skippable {
		t.Fatalf("with a trade at work = %+v", stage)
	}
	if started.Stage == nil || started.Stage.Phase != stageWorking {
		t.Fatalf("construction stage = %+v", started.Stage)
	}
	if listed := tc.wantLeadNext("林宅", leadCaseCreated, leadWaitsForDesigner, store.StageQuote); listed.NextStep.TargetID != quote.ID {
		t.Fatalf("lead = %+v", listed.NextStep)
	}

	path := fmt.Sprintf("/api/cases/%d/design-stage/skipped", caseID)
	giveUp := func(skipped bool) designStage {
		var detail caseDetail
		tc.do(http.MethodPut, path, store.DesignStageSkipInput{Step: store.StageQuote, Skipped: skipped}, http.StatusOK, &detail)
		return *detail.DesignStage
	}
	if stage := giveUp(true); !stage.Dismissed || stage.Next != "" {
		t.Fatalf("given up = %+v", stage)
	}
	if leads := tc.leadBoard().Leads; len(leads) != 0 {
		t.Fatalf("a case built without a quote is no lead: %+v", leads)
	}
	if stage := giveUp(false); stage.Dismissed || stage.Next != store.StageQuote {
		t.Fatalf("brought back = %+v", stage)
	}
	giveUp(true)
	tc.do(http.MethodPost, fmt.Sprintf("/api/quotes/%d/send", quote.ID), nil, http.StatusOK, nil)
	if stage := tc.caseDetail(caseID).DesignStage; stage.Dismissed || !stage.ClientTurn {
		t.Fatalf("a sent quote counts again = %+v", stage)
	}
	tc.wantLead("林宅", leadQuoteSent, leadWaitsForClient, leadOpenQuote)
}

func TestANewQuoteIsFollowedUpAgainAfterItWasGivenUp(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("林宅")
	tc.assign(caseID, store.CrewAssignmentInput{Trade: "拆除", StartsOn: "2026-12-01"})
	var detail caseDetail
	tc.do(http.MethodPut, fmt.Sprintf("/api/cases/%d/design-stage/skipped", caseID), store.DesignStageSkipInput{Step: store.StageQuote, Skipped: true}, http.StatusOK, &detail)
	if !detail.DesignStage.Dismissed {
		t.Fatalf("given up = %+v", detail.DesignStage)
	}
	tc.draftQuoteVersion(caseID, item("木作", "系統櫃", "式", 1000, 50000))
	if stage := tc.caseDetail(caseID).DesignStage; stage.Dismissed || stage.Next != store.StageQuote {
		t.Fatalf("with a new quote = %+v", stage)
	}
}

func TestAgendaBringsUpTheIntakeAnswersBeforeTheFirstMeeting(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	intake := tc.newIntake("王小姐", "")
	answers := intakeAnswers()
	answers.Budget, answers.BudgetText, answers.FinishBy, answers.HouseType = 0, "看情況", "", store.IntakeHouseOld
	tc.anonymous().do(http.MethodPut, "/api/share/"+intake.Token+"/intake", answers, http.StatusOK, nil)
	var c store.Case
	tc.do(http.MethodPost, fmt.Sprintf("/api/client-intakes/%d/case", intake.ID), map[string]any{"name": "王宅"}, http.StatusCreated, &c)
	if stage := tc.caseDetail(c.ID).DesignStage; !stage.IntakeAnswered {
		t.Fatal("the case came from an answered intake")
	}
	const budget, finish = "預算（問卷寫「看情況」）", "希望什麼時候完工"
	agenda := tc.agenda(c.ID)
	wantTitles(t, "before the first meeting", agenda.Lines, budget, finish, "老屋現況：漏水、壁癌、水電管線", "想要的空間：三房兩廳，主臥要更衣室", "要保留或沿用的：鋼琴、餐桌想留著", "風格：不要太暗")
	if picked := pickedLines(agenda); len(picked) != len(agenda.Lines) || !picked[0].ForClient {
		t.Fatalf("intake questions are picked already: %+v", agenda.Lines)
	}
	tc.addNeeds(c.ID, needInput("主臥", "更衣室", store.NeedWant))
	wantTitles(t, "once the needs are listed by space", tc.agenda(c.ID).Lines[:3], budget, finish, "老屋現況：漏水、壁癌、水電管線")
	tc.answerAgenda(c.ID, budget, store.AgendaTalked, "150 萬")
	tc.answerAgenda(c.ID, finish, store.AgendaLater, "問搬家日")
	tc.meetingFromAgenda(c.ID)
	left := []string{}
	for _, line := range tc.agenda(c.ID).Lines {
		if line.Kind == store.AgendaIntake || line.Kind == store.AgendaPromise {
			left = append(left, line.Title)
		}
	}
	if strings.Join(left, "|") != finish {
		t.Fatalf("after the first meeting = %v", left)
	}
}

func TestAgendaDoesNotAskWhatTheIntakeAnswered(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.caseFromIntake("王宅", store.IntakeHouseResale, 30)
	wantTitles(t, "complete answers", tc.agenda(caseID).Lines, "想要的空間：三房兩廳，主臥要更衣室", "要保留或沿用的：鋼琴、餐桌想留著", "風格：不要太暗")
	tc.sentProposal(caseID, proposalInput(proposalOption("木質", tc.uploadPhoto(caseID).ID)))
	for _, line := range tc.agenda(caseID).Lines {
		if line.Kind == store.AgendaIntake {
			t.Fatalf("a proposal answers the intake: %+v", line)
		}
	}
}

func TestACaseIsStillDesigningUntilTheQuoteTakesOver(t *testing.T) {
	t.Parallel()
	at := time.Date(2026, 12, 1, 0, 0, 0, 0, time.UTC)
	draft, sent := store.Quote{ID: 7, Status: store.QuoteDraft}, store.Quote{ID: 6, Status: store.QuoteSent, SentAt: &at}
	proposal := func(status store.ProposalStatus) []store.ProposalBrief {
		return []store.ProposalBrief{{Status: status}}
	}
	for name, tt := range map[string]struct {
		c       store.CaseWithSummary
		sources clientTodoSources
		want    bool
	}{
		"a new case":                                              {want: true},
		"a proposal at the client":                                {sources: clientTodoSources{Proposals: proposal(store.ProposalSent)}, want: true},
		"a quote started before the client chose":                 {sources: clientTodoSources{Proposals: proposal(store.ProposalSent), Quotes: []store.Quote{draft}}, want: true},
		"a quote started while the client wants another proposal": {sources: clientTodoSources{Proposals: proposal(store.ProposalAsked), Quotes: []store.Quote{draft}}, want: true},
		"a quote being written after the choice":                  {sources: clientTodoSources{Proposals: proposal(store.ProposalConfirmed), Quotes: []store.Quote{draft}}},
		"a sent quote even with an open proposal":                 {sources: clientTodoSources{Proposals: proposal(store.ProposalSent), Quotes: []store.Quote{sent}}},
		"a new version of a sent quote":                           {sources: clientTodoSources{Quotes: []store.Quote{draft, sent}}},
		"trades at work without a quote":                          {c: store.CaseWithSummary{CrewCame: true}},
		"an accepted case":                                        {c: store.CaseWithSummary{Case: store.Case{AcceptedAt: &at}}},
	} {
		if got := stillDesigning(tt.c, tt.sources); got != tt.want {
			t.Errorf("%s: still designing = %v, want %v", name, got, tt.want)
		}
	}
}

func TestHomeAndCasePageAgreeOnWhetherACaseIsStillDesigning(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("王宅")
	expect := func(want bool, when string) {
		t.Helper()
		var listed []store.CaseWithSummary
		tc.do(http.MethodGet, "/api/cases", nil, http.StatusOK, &listed)
		var single store.CaseWithSummary
		tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d", caseID), nil, http.StatusOK, &single)
		if listed[0].Summary.StillDesigning != want || single.Summary.StillDesigning != want {
			t.Fatalf("%s: home %v, case page %v, want %v", when, listed[0].Summary.StillDesigning, single.Summary.StillDesigning, want)
		}
	}
	expect(true, "new")
	quote := tc.draftQuoteVersion(caseID, item("木作", "系統櫃", "式", 1000, 120000))
	expect(false, "writing the quote")
	tc.sentProposal(caseID, proposalInput(proposalOption("木質", tc.uploadPhoto(caseID).ID)))
	expect(true, "the client is choosing a scheme")
	tc.do(http.MethodPost, fmt.Sprintf("/api/quotes/%d/send", quote.ID), nil, http.StatusOK, nil)
	expect(false, "quote sent")
}

func TestPassedStepCanBeMarkedUnneeded(t *testing.T) {
	t.Parallel()
	facts := store.DesignStageFacts{EstimateGiven: true}
	if meet := designStageOf(facts, clientTodoSources{}, nil, "2026-12-02").step(store.StageMeet); meet.State != stepPassed || !meet.Skippable {
		t.Fatalf("passed over = %+v", meet)
	}
	facts.Building = true
	if meet := designStageOf(facts, clientTodoSources{}, nil, "2026-12-02").step(store.StageMeet); meet.Skippable {
		t.Fatalf("while trades work = %+v", meet)
	}
}
