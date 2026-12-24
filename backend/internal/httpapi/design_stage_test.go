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
			"todo done todo todo todo todo todo todo todo", store.StageMeet, clientTalking},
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
	for _, step := range []store.DesignStageStep{store.StageQuote, store.StageSign, "unknown", ""} {
		tc.do(http.MethodPut, path, store.DesignStageSkipInput{Step: step, Skipped: true}, http.StatusBadRequest, nil)
	}
	tc.do(http.MethodPut, "/api/cases/999999/design-stage/skipped", store.DesignStageSkipInput{Step: store.StageMeet, Skipped: true}, http.StatusNotFound, nil)
	tc.anonymous().do(http.MethodPut, path, store.DesignStageSkipInput{Step: store.StageMeet, Skipped: true}, http.StatusUnauthorized, nil)
}

func TestConstructionWithoutASignedQuoteIsNotTheDesignStage(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("林宅")
	tc.assign(caseID, store.CrewAssignmentInput{Trade: "拆除", StartsOn: "2026-12-01"})
	if detail := tc.caseDetail(caseID); detail.DesignStage != nil {
		t.Fatalf("design stage = %+v", detail.DesignStage)
	}
	tc.wantLead("林宅", leadCaseCreated, leadWaitsForDesigner, leadOpenCase)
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
