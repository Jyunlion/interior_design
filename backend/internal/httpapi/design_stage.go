package httpapi

import (
	"net/http"
	"slices"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
	"github.com/Jyunlion/interior_design/backend/internal/store"
)

type stageStepState string

const (
	stepTodo    stageStepState = "todo"
	stepDraft   stageStepState = "draft"
	stepUnsent  stageStepState = "unsent"
	stepAsked   stageStepState = "asked"
	stepWaiting stageStepState = "waiting"
	stepDone    stageStepState = "done"
	stepPassed  stageStepState = "passed"
	stepSkipped stageStepState = "skipped"
)

type stageStep struct {
	Key       store.DesignStageStep `json:"key"`
	State     stageStepState        `json:"state"`
	On        string                `json:"on,omitempty"`
	Unsent    bool                  `json:"unsent,omitempty"`
	TargetID  int64                 `json:"targetId,omitempty"`
	Skippable bool                  `json:"skippable,omitempty"`

	underway bool
}

type designStage struct {
	Steps          []stageStep           `json:"steps"`
	Next           store.DesignStageStep `json:"next,omitempty"`
	IntakeAnswered bool                  `json:"intakeAnswered,omitempty"`
	ClientTurn     bool                  `json:"clientTurn,omitempty"`
	Building       bool                  `json:"building,omitempty"`
	Dismissed      bool                  `json:"dismissed,omitempty"`

	quoteRevising bool
}

type clientDesignStage string

const (
	clientTalking   clientDesignStage = "talking"
	clientPlanning  clientDesignStage = "planning"
	clientProposal  clientDesignStage = "proposal"
	clientDetailing clientDesignStage = "detailing"
	clientQuote     clientDesignStage = "quote"
	clientRevising  clientDesignStage = "revising"
	clientSigned    clientDesignStage = "signed"
)

const contractPhase = 5

var stageStepOrder = []struct {
	key   store.DesignStageStep
	phase int
}{
	{store.StageMeet, 0},
	{store.StageEstimate, 1},
	{store.StageAgreement, 2},
	{store.StageMeasure, 2},
	{store.StageNeeds, 2},
	{store.StageProposal, 3},
	{store.StageChoices, 4},
	{store.StageQuote, contractPhase},
	{store.StageSign, 6},
}

var stageStepOfSchedule = map[domain.DesignStepKind]store.DesignStageStep{
	domain.DesignStepMeasure:  store.StageMeasure,
	domain.DesignStepProposal: store.StageProposal,
	domain.DesignStepQuote:    store.StageQuote,
}

func designStageOf(facts store.DesignStageFacts, sources clientTodoSources, due []store.DueDesignStep, tomorrow string) designStage {
	stage := designStage{Steps: make([]stageStep, 0, len(stageStepOrder)), IntakeAnswered: facts.IntakeAnswered, Building: facts.Building,
		quoteRevising: store.QuoteBeingRevised(sources.Quotes) != nil}
	reached := -1
	quoteSent := quoteEverSent(sources.Quotes)
	for _, step := range stageStepOrder {
		found := stageStepFrom(step.key, facts, sources)
		found.Key = step.key
		found.Unsent = found.Unsent && found.On > tomorrow
		if found.reached() || (quoteSent && step.key == store.StageQuote) {
			reached = step.phase
		}
		stage.Steps = append(stage.Steps, found)
	}
	if facts.Building {
		reached = max(reached, contractPhase)
	}
	for i := range stage.Steps {
		step := &stage.Steps[i]
		if !step.openForDesigner() {
			continue
		}
		skippable := step.Key.SkippableWhile(facts.Building)
		switch {
		case skippable && slices.Contains(facts.Skipped, step.Key):
			step.State = stepSkipped
		case (step.On == "" || facts.Building) && step.Key != store.StageQuote && stageStepOrder[i].phase < reached:
			step.State = stepPassed
		}
		step.Skippable = skippable && (step.State != stepPassed || !facts.Building)
	}
	stage.Next = stage.nextStep(due, tomorrow)
	stage.Dismissed = stage.step(store.StageQuote).State == stepSkipped && stage.step(store.StageSign).State == stepTodo
	stage.ClientTurn = stage.Next == "" && len(due) == 0 && stage.has(stepWaiting) && !stage.has(stepAsked) && !stage.has(stepUnsent)
	return stage
}

func quoteEverSent(quotes []store.Quote) bool {
	return slices.ContainsFunc(quotes, func(quote store.Quote) bool { return quote.SentAt != nil })
}

func stillDesigning(c store.CaseWithSummary, sources clientTodoSources) bool {
	if c.AcceptedAt != nil || c.CrewCame || quoteEverSent(sources.Quotes) || sources.ConfirmedQuote() {
		return false
	}
	proposal := stageStepFrom(store.StageProposal, store.DesignStageFacts{}, sources).State
	return quoteStep(sources.Quotes).State == stepTodo || proposal == stepWaiting || proposal == stepAsked
}

func (step stageStep) reached() bool {
	return step.State == stepDone || step.State == stepWaiting || step.State == stepAsked || step.underway
}

func (step stageStep) openForDesigner() bool {
	return step.State == stepTodo || step.State == stepDraft
}

func (step stageStep) asksNewProposal() bool {
	return step.Key == store.StageProposal && step.State == stepAsked
}

func (stage designStage) nextStep(due []store.DueDesignStep, tomorrow string) store.DesignStageStep {
	for _, comesFirst := range []func(stageStep) bool{
		func(step stageStep) bool { return step.Unsent },
		func(step stageStep) bool { return step.On != "" && step.On <= tomorrow },
		stageStep.asksNewProposal,
		func(step stageStep) bool { return step.State == stepDraft },
		func(step stageStep) bool { return step.On == "" },
	} {
		i := slices.IndexFunc(stage.Steps, func(step stageStep) bool {
			return stage.leadsOnTo(step) && comesFirst(step)
		})
		if i < 0 {
			continue
		}
		next := stage.Steps[i].Key
		if slices.ContainsFunc(due, func(step store.DueDesignStep) bool { return stageStepOfSchedule[step.Kind] == next }) {
			return ""
		}
		return next
	}
	return ""
}

func (stage designStage) meetsBeforeEstimate() bool {
	meet := stage.step(store.StageMeet)
	return meet.State == stepTodo && meet.On != "" && stage.Next == store.StageEstimate && stage.step(store.StageEstimate).State == stepTodo
}

func (stage designStage) leadsOnTo(step stageStep) bool {
	if stage.Building {
		return step.Key == store.StageQuote && step.openForDesigner()
	}
	return (step.openForDesigner() || step.asksNewProposal()) && step.Key != store.StageSign
}

func (stage designStage) has(state stageStepState) bool {
	return slices.ContainsFunc(stage.Steps, func(step stageStep) bool { return step.State == state })
}

func (stage designStage) step(key store.DesignStageStep) stageStep {
	return stage.Steps[slices.IndexFunc(stage.Steps, func(step stageStep) bool { return step.Key == key })]
}

func stageStepFrom(key store.DesignStageStep, facts store.DesignStageFacts, sources clientTodoSources) stageStep {
	switch key {
	case store.StageMeet:
		meet := bookedStep(facts.Visited, facts.NextVisitOn)
		meet.Unsent = facts.VisitUnsent
		return meet
	case store.StageMeasure:
		return bookedStep(facts.Measured, facts.NextMeasureOn)
	case store.StageEstimate:
		return documentStep(facts.EstimateGiven, false, facts.EstimateDraft, 0)
	case store.StageAgreement:
		waiting := slices.ContainsFunc(sources.DesignAgreements, func(brief store.DesignAgreementBrief) bool { return brief.Status == store.DesignAgreementSent })
		return documentStep(anyAgreementSigned(sources.DesignAgreements), waiting, facts.DraftAgreementID != 0, facts.DraftAgreementID)
	case store.StageNeeds:
		return stageStep{State: listStepState(sources.NeedsShare)}
	case store.StageProposal:
		if asked := lastProposalWith(sources.Proposals, store.ProposalAsked); asked != nil {
			return stageStep{State: stepAsked, TargetID: asked.LatestID}
		}
		waiting := slices.ContainsFunc(sources.Proposals, store.ProposalBrief.AwaitsClient)
		return documentStep(!waiting && len(sources.Proposals) > 0, waiting, facts.DraftProposalID != 0, facts.DraftProposalID)
	case store.StageChoices:
		return choicesStep(sources)
	case store.StageQuote:
		return quoteStep(sources.Quotes)
	default:
		return signStep(sources.Quotes)
	}
}

func bookedStep(done bool, on string) stageStep {
	if done {
		return stageStep{State: stepDone}
	}
	return stageStep{State: stepTodo, On: on}
}

func documentStep(done, waiting, draft bool, draftID int64) stageStep {
	switch {
	case done:
		return stageStep{State: stepDone}
	case waiting:
		return stageStep{State: stepWaiting}
	case draft:
		return stageStep{State: stepDraft, TargetID: draftID}
	}
	return stageStep{State: stepTodo}
}

func listStepState(share store.ListShare) stageStepState {
	switch {
	case share.Asked:
		return stepAsked
	case !share.Awaiting && !share.Unsent && share.ConfirmedAt != nil:
		return stepDone
	case !share.Awaiting && !share.Unsent:
		return stepTodo
	case share.Token == "":
		return stepDraft
	case share.SharedAt == nil || share.Unsent:
		return stepUnsent
	}
	return stepWaiting
}

func choicesStep(sources clientTodoSources) stageStep {
	states := []stageStepState{listStepState(sources.OutletsShare), listStepState(sources.CabinetsShare), listStepState(sources.LightsShare), listStepState(sources.DoorsShare), listStepState(sources.AirconsShare), selectionsStepState(sources)}
	leftOpen := len(listsLeftOpen(sources)) > 0
	for _, state := range []stageStepState{stepAsked, stepDraft, stepUnsent, stepWaiting, stepDone} {
		if leftOpen && (state == stepWaiting || state == stepDone) {
			return stageStep{State: stepTodo, underway: true}
		}
		if slices.Contains(states, state) {
			return stageStep{State: state}
		}
	}
	return stageStep{State: stepTodo}
}

func selectionsStepState(sources clientTodoSources) stageStepState {
	share := sources.SelectionsShare
	hasDraft := slices.ContainsFunc(sources.Selections, func(selection store.Selection) bool { return selection.Status == store.SelectionDraft })
	switch {
	case len(sources.Selections) == 0:
		return stepTodo
	case store.PlacesNeedingNewOptions(sources.Selections) > 0:
		return stepAsked
	case !hasDraft:
		return stepDone
	case share.Token == "":
		return stepDraft
	case share.SharedAt == nil:
		return stepUnsent
	}
	return stepWaiting
}

func quoteStep(quotes []store.Quote) stageStep {
	if len(quotes) == 0 {
		return stageStep{State: stepTodo}
	}
	if quotes[0].Status == store.QuoteDraft {
		return stageStep{State: stepDraft, TargetID: quotes[0].ID}
	}
	return stageStep{State: stepDone}
}

func signStep(quotes []store.Quote) stageStep {
	having := func(status store.QuoteStatus) int {
		return slices.IndexFunc(quotes, func(quote store.Quote) bool { return quote.Status == status })
	}
	if having(store.QuoteConfirmed) >= 0 {
		return stageStep{State: stepDone}
	}
	if sent := having(store.QuoteSent); sent >= 0 {
		return stageStep{State: stepWaiting, TargetID: quotes[sent].ID}
	}
	return stageStep{State: stepTodo}
}

func (stage designStage) forClient() clientDesignStage {
	done := func(key store.DesignStageStep) bool { return stage.step(key).State == stepDone }
	reached := func(key store.DesignStageStep) bool { return stage.step(key).reached() }
	switch {
	case done(store.StageSign):
		return clientSigned
	case reached(store.StageSign):
		return clientQuote
	case stage.quoteRevising:
		return clientRevising
	case slices.Contains([]stageStepState{stepWaiting, stepAsked}, stage.step(store.StageProposal).State):
		return clientProposal
	case done(store.StageProposal) || reached(store.StageChoices):
		return clientDetailing
	case done(store.StageMeasure) || done(store.StageAgreement) || done(store.StageNeeds):
		return clientPlanning
	case done(store.StageMeet) || done(store.StageEstimate) || reached(store.StageAgreement) || reached(store.StageNeeds):
		return clientTalking
	}
	return ""
}

func progressStageWithDesign(stage *shareStage, startOn string, design clientDesignStage) *shareStage {
	if stage == nil && design != "" && (startOn == "" || design != clientSigned) {
		stage = &shareStage{Phase: stageNotStarted, Current: []shareScheduleItem{}, Next: []shareScheduleItem{}}
	}
	if stage != nil && stage.Phase == stageNotStarted {
		stage.Design = design
	}
	return stage
}

func constructionBegan(stage *shareStage) bool {
	return stage != nil && stage.Phase != stageNotStarted
}

func (a *api) setDesignStageSkipped(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	var input store.DesignStageSkipInput
	if !decodeJSON(w, r, &input) {
		return
	}
	if err := a.store.SetDesignStageSkipped(r.Context(), id, input); err != nil {
		writeStoreError(w, err)
		return
	}
	detail, err := a.caseWithSummary(r.Context(), id)
	respond(w, http.StatusOK, detail, err)
}
