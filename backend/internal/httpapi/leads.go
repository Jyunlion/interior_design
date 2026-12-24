package httpapi

import (
	"cmp"
	"context"
	"net/http"
	"slices"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
	"github.com/Jyunlion/interior_design/backend/internal/store"
)

const (
	leadIdleDays          = 7
	intakeRemindAfterDays = 2
)

type leadStep string

const (
	leadIntakeWaiting   leadStep = "intake_waiting"
	leadIntakeSubmitted leadStep = "intake_submitted"
	leadCaseCreated     leadStep = "case_created"
	leadEstimateSent    leadStep = "estimate_sent"
	leadMeasured        leadStep = "measured"
	leadAgreementSent   leadStep = "agreement_sent"
	leadAgreementSigned leadStep = "agreement_signed"
	leadProposalSent    leadStep = "proposal_sent"
	leadProposalAsked   leadStep = "proposal_asked"
	leadProposalChosen  leadStep = "proposal_chosen"
	leadQuoteSent       leadStep = "quote_sent"
)

type leadWaiting string

const (
	leadWaitsForClient   leadWaiting = "client"
	leadWaitsForDesigner leadWaiting = "designer"
)

type leadActionKind string

const (
	leadSendIntake     leadActionKind = "send_intake"
	leadRemindIntake   leadActionKind = "remind_intake"
	leadCreateCase     leadActionKind = "create_case"
	leadMeasure        leadActionKind = "measure"
	leadEditEstimate   leadActionKind = "edit_estimate"
	leadOpenEstimate   leadActionKind = "open_estimate"
	leadStartAgreement leadActionKind = "start_agreement"
	leadEditAgreement  leadActionKind = "edit_agreement"
	leadOpenAgreement  leadActionKind = "open_agreement"
	leadStartProposal  leadActionKind = "start_proposal"
	leadEditProposal   leadActionKind = "edit_proposal"
	leadOpenProposal   leadActionKind = "open_proposal"
	leadReviseProposal leadActionKind = "revise_proposal"
	leadStartQuote     leadActionKind = "start_quote"
	leadEditQuote      leadActionKind = "edit_quote"
	leadOpenQuote      leadActionKind = "open_quote"
	leadRemindClient   leadActionKind = "remind_client"
	leadAnswerClient   leadActionKind = "answer_client"
)

type leadAction struct {
	Kind     leadActionKind `json:"kind"`
	TargetID int64          `json:"targetId,omitempty"`
}

type lead struct {
	Kind       store.LeadKind `json:"kind"`
	ID         int64          `json:"id"`
	Name       string         `json:"name"`
	ClientName string         `json:"clientName,omitempty"`
	Token      string         `json:"token,omitempty"`
	Step       leadStep       `json:"step"`
	WaitingFor leadWaiting    `json:"waitingFor"`
	IdleDays   int            `json:"idleDays"`
	Stale      bool           `json:"stale"`
	Expired    bool           `json:"expired,omitempty"`
	Budget     int64          `json:"budget,omitempty"`
	BudgetText string         `json:"budgetText,omitempty"`
	Action     leadAction     `json:"action"`

	Estimate *domain.EstimateRange `json:"estimate,omitempty"`

	Reminder        *designerClientTodo    `json:"reminder,omitempty"`
	LastRemindedAt  *time.Time             `json:"lastRemindedAt,omitempty"`
	RemindCount     int                    `json:"remindCount,omitempty"`
	NextAppointment *store.LeadAppointment `json:"nextAppointment,omitempty"`

	planned        bool
	needsAttention bool
}

type leadBoard struct {
	Leads  []lead             `json:"leads"`
	Paused []store.PausedLead `json:"paused"`
	Year   store.LeadYear     `json:"year"`
}

type staleLead struct {
	Kind store.LeadKind `json:"kind"`
	ID   int64          `json:"id"`
	Name string         `json:"name"`
}

func (a *api) registerLeads(mux *http.ServeMux) {
	routes := map[string]http.HandlerFunc{
		"GET /api/leads":                       a.listLeads,
		"GET /api/leads/stale":                 a.listStaleLeads,
		"POST /api/client-intakes/{id}/pause":  a.pauseLead(a.store.PauseClientIntake),
		"POST /api/client-intakes/{id}/resume": a.resumeClientIntake,
		"POST /api/cases/{id}/pause":           a.pauseLead(a.store.PauseCaseLead),
	}
	for pattern, handler := range routes {
		mux.HandleFunc(pattern, a.requireDesigner(handler))
	}
}

func (a *api) listLeads(w http.ResponseWriter, r *http.Request) {
	board, err := a.store.LeadBoard(r.Context())
	respond(w, http.StatusOK, leadBoard{Leads: leadsOf(board.OpenLeads, a.todayInTaipei()), Paused: board.Paused, Year: board.Year}, err)
}

func (a *api) listStaleLeads(w http.ResponseWriter, r *http.Request) {
	open, err := a.store.OpenLeads(r.Context())
	respond(w, http.StatusOK, staleLeads(leadsOf(open, a.todayInTaipei())), err)
}

func (a *api) pauseLead(pause func(context.Context, int64, store.LeadPauseInput) error) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		id, ok := pathID(w, r, "id")
		if !ok {
			return
		}
		var input store.LeadPauseInput
		if !decodeJSON(w, r, &input) {
			return
		}
		respondLeadChange(w, pause(r.Context(), id, input))
	}
}

func (a *api) resumeClientIntake(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	respondLeadChange(w, a.store.ResumeClientIntake(r.Context(), id))
}

func respondLeadChange(w http.ResponseWriter, err error) {
	if err != nil {
		writeStoreError(w, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func leadsOf(open store.OpenLeads, today string) []lead {
	leads := make([]lead, 0, len(open.Intakes)+len(open.Cases))
	day, err := time.Parse(time.DateOnly, today)
	if err != nil {
		return leads
	}
	for _, intake := range open.Intakes {
		leads = append(leads, intakeLead(intake, day))
	}
	for _, c := range open.Cases {
		leads = append(leads, caseLead(c, day))
	}
	slices.SortStableFunc(leads, func(a, b lead) int {
		if a.needsAttention != b.needsAttention {
			if a.needsAttention {
				return -1
			}
			return 1
		}
		return cmp.Compare(b.IdleDays, a.IdleDays)
	})
	return leads
}

func staleLeads(leads []lead) []staleLead {
	stale := []staleLead{}
	for _, l := range leads {
		if l.Stale && l.Step != leadIntakeSubmitted {
			stale = append(stale, staleLead{Kind: l.Kind, ID: l.ID, Name: l.Name})
		}
	}
	return stale
}

func intakeLead(intake store.IntakeLead, today time.Time) lead {
	result := lead{
		Kind: store.LeadIntake, ID: intake.ID, Name: cmp.Or(intake.ContactName, intake.Label), ClientName: intake.Label, Token: intake.Token,
		Budget: intake.Budget, BudgetText: intake.BudgetText, IdleDays: idleDays(intake.MovedAt, intakeMetOn(intake, today), today),
		LastRemindedAt: intake.LastRemindedAt, RemindCount: intake.RemindCount,
	}
	if intake.SubmittedAt != nil {
		result.Step, result.WaitingFor, result.Action = leadIntakeSubmitted, leadWaitsForDesigner, leadAction{Kind: leadCreateCase, TargetID: intake.ID}
		result.LastRemindedAt, result.RemindCount = nil, 0
		if intake.Meeting != nil && intake.Meeting.StartsOn >= today.Format(time.DateOnly) {
			result.WaitingFor, result.NextAppointment = leadWaitsForClient, intake.Meeting
		}
		return result.ranked(false, today)
	}
	result.Step, result.WaitingFor = leadIntakeWaiting, leadWaitsForClient
	remindable := taipeiDaysBetween(intake.CreatedAt, today) >= intakeRemindAfterDays
	result.Action = leadAction{Kind: leadSendIntake}
	if remindable {
		result.Action.Kind = leadRemindIntake
	}
	return result.ranked(remindable, today)
}

func intakeMetOn(intake store.IntakeLead, today time.Time) string {
	if intake.Meeting == nil || intake.Meeting.StartsOn > today.Format(time.DateOnly) {
		return ""
	}
	return intake.Meeting.StartsOn
}

func caseLead(c store.CaseLead, today time.Time) lead {
	result := lead{
		Kind: store.LeadCase, ID: c.ID, Name: c.Name, ClientName: c.ClientName, Budget: c.Budget, BudgetText: c.BudgetText,
		IdleDays: idleDays(c.MovedAt, c.MovedOn, today), NextAppointment: c.NextAppointment,
		planned: c.NextDesignStepOn >= today.Format(time.DateOnly),
	}
	if c.Estimate != nil {
		result.Estimate = &domain.EstimateRange{Low: c.Estimate.Low, High: c.Estimate.High}
	}
	step, waiting := caseLeadStep(c, today)
	result.Step = step
	if step == leadEstimateSent && clientReadsEstimate(c, today) {
		result.WaitingFor, result.Action = leadWaitsForClient, leadAction{Kind: leadOpenEstimate, TargetID: c.Estimate.ID}
	} else if waiting == nil {
		result.WaitingFor, result.Action = leadWaitsForDesigner, designerLeadAction(c, step)
	} else {
		result = result.waitingOnClient(*waiting, today)
	}
	if step == leadQuoteSent && c.OpenQuote.DesignCreditOutdated {
		result.WaitingFor, result.Action, result.Reminder = leadWaitsForDesigner, leadAction{Kind: leadOpenQuote, TargetID: c.OpenQuote.ID}, nil
	}
	if c.OpenRequests > 0 {
		result.WaitingFor, result.Action, result.Reminder = leadWaitsForDesigner, leadAction{Kind: leadAnswerClient}, nil
	}
	return result.ranked(result.Reminder != nil, today)
}

func clientReadsEstimate(c store.CaseLead, today time.Time) bool {
	return c.Estimate != nil && c.DraftEstimateID == 0 && taipeiDaysBetween(c.Estimate.GivenAt, today) < clientWaitReminderDays
}

func caseLeadStep(c store.CaseLead, day time.Time) (leadStep, *clientTodo) {
	today := day.Format(time.DateOnly)
	if c.OpenQuote != nil {
		if sent := lastTodo(quoteTodos(today, []store.Quote{*c.OpenQuote})); sent != nil {
			return leadQuoteSent, sent
		}
	}
	if sent := lastTodo(proposalTodos(c.Proposals)); sent != nil {
		return leadProposalSent, sent
	}
	if lastProposalWith(c.Proposals, store.ProposalAsked) != nil {
		return leadProposalAsked, nil
	}
	if len(c.Proposals) > 0 {
		return leadProposalChosen, nil
	}
	if sent := lastTodo(designAgreementTodos(today, c.Agreements)); sent != nil && !anyAgreementSigned(c.Agreements) {
		return leadAgreementSent, sent
	}
	if len(c.Agreements) > 0 {
		return leadAgreementSigned, nil
	}
	if c.Estimate != nil && (!c.Measured || clientReadsEstimate(c, day)) {
		return leadEstimateSent, nil
	}
	if c.Measured {
		return leadMeasured, nil
	}
	return leadCaseCreated, nil
}

func anyAgreementSigned(agreements []store.DesignAgreementBrief) bool {
	return slices.ContainsFunc(agreements, func(agreement store.DesignAgreementBrief) bool {
		return agreement.Status == store.DesignAgreementConfirmed
	})
}

func lastTodo(todos []clientTodo) *clientTodo {
	if len(todos) == 0 {
		return nil
	}
	return &todos[len(todos)-1]
}

func designerLeadAction(c store.CaseLead, step leadStep) leadAction {
	if asked := lastProposalWith(c.Proposals, store.ProposalAsked); step == leadProposalAsked && asked != nil {
		if asked.LatestID != asked.ID {
			return leadAction{Kind: leadEditProposal, TargetID: asked.LatestID}
		}
		return leadAction{Kind: leadReviseProposal, TargetID: asked.ID}
	}
	if c.OpenQuote != nil {
		return leadAction{Kind: leadEditQuote, TargetID: c.OpenQuote.ID}
	}
	if c.DraftProposalID != 0 {
		return leadAction{Kind: leadEditProposal, TargetID: c.DraftProposalID}
	}
	switch step {
	case leadProposalChosen:
		return leadAction{Kind: leadStartQuote}
	case leadAgreementSigned:
		return leadAction{Kind: leadStartProposal}
	}
	if c.DraftAgreementID != 0 {
		return leadAction{Kind: leadEditAgreement, TargetID: c.DraftAgreementID}
	}
	if c.DraftEstimateID != 0 {
		return leadAction{Kind: leadEditEstimate}
	}
	if step == leadMeasured {
		return leadAction{Kind: leadStartAgreement}
	}
	return leadAction{Kind: leadMeasure}
}

var openLeadDocument = map[clientTodoKind]leadActionKind{
	todoQuote:           leadOpenQuote,
	todoProposal:        leadOpenProposal,
	todoDesignAgreement: leadOpenAgreement,
}

func (l lead) waitingOnClient(todo clientTodo, today time.Time) lead {
	l.WaitingFor = leadWaitsForClient
	l.LastRemindedAt, l.RemindCount = todo.remindedAt, todo.remindCount
	l.Expired = todo.Overdue
	if todo.Overdue {
		l.WaitingFor = leadWaitsForDesigner
	}
	waited := todo.since != nil && taipeiDaysBetween(*todo.since, today) >= clientWaitReminderDays
	if todo.Overdue || (!waited && !canRemindClient(todo, today)) {
		l.Action = leadAction{Kind: openLeadDocument[todo.Kind], TargetID: todo.targetID}
		return l
	}
	reminder := designerTodo(todo, today)
	l.Action, l.Reminder = leadAction{Kind: leadRemindClient, TargetID: todo.targetID}, &reminder
	return l
}

func (l lead) ranked(remindable bool, today time.Time) lead {
	sinceReminder := l.IdleDays
	if l.LastRemindedAt != nil {
		sinceReminder = min(sinceReminder, taipeiDaysBetween(*l.LastRemindedAt, today))
	}
	scheduled := l.NextAppointment != nil || l.planned
	l.Stale = !scheduled && sinceReminder > leadIdleDays
	remindDue := remindable && (l.LastRemindedAt == nil || taipeiDaysBetween(*l.LastRemindedAt, today) >= clientRemindAgainDays)
	designerTurn := l.WaitingFor == leadWaitsForDesigner && (!scheduled || l.Action.Kind == leadAnswerClient)
	l.needsAttention = l.Stale || remindDue || designerTurn
	return l
}

func idleDays(movedAt time.Time, movedOn string, today time.Time) int {
	days := taipeiDaysBetween(movedAt, today)
	if on, err := time.Parse(time.DateOnly, movedOn); err == nil {
		days = min(days, int(today.Sub(on).Hours()/24))
	}
	return max(days, 0)
}
