package httpapi

import (
	"context"
	"fmt"
	"slices"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
	"github.com/Jyunlion/interior_design/backend/internal/store"
)

type clientTodoKind string

const (
	todoQuote       clientTodoKind = "quote"
	todoChangeOrder clientTodoKind = "change_order"
	todoPayment     clientTodoKind = "payment"
	todoDesignFee   clientTodoKind = "design_fee"
	todoAdvance     clientTodoKind = "advance"
	todoSelections  clientTodoKind = "selections"
	todoMeeting     clientTodoKind = "meeting"
	todoAcceptance  clientTodoKind = "acceptance"
	todoSettlement  clientTodoKind = "settlement"
	todoDrawing     clientTodoKind = "drawing"
	todoTask        clientTodoKind = "task"
	todoClientItem  clientTodoKind = "client_item"
	todoProposal    clientTodoKind = "proposal"

	todoDesignAgreement clientTodoKind = "design_agreement"
	todoContract        clientTodoKind = "construction_contract"
	todoNeeds           clientTodoKind = "needs"
	todoOutlets         clientTodoKind = "outlets"
	todoCabinets        clientTodoKind = "cabinets"
	todoLights          clientTodoKind = "lights"
	todoDoors           clientTodoKind = "doors"
	todoAircons         clientTodoKind = "aircons"
	todoItemSizes       clientTodoKind = "item_sizes"
)

type clientTodo struct {
	Kind    clientTodoKind `json:"kind"`
	ID      int64          `json:"id,omitempty"`
	Title   string         `json:"title"`
	Label   string         `json:"label,omitempty"`
	Amount  int64          `json:"amount,omitempty"`
	DueOn   string         `json:"dueOn,omitempty"`
	Overdue bool           `json:"overdue"`
	Count   int            `json:"count,omitempty"`
	Token   string         `json:"token,omitempty"`

	SignFrom string `json:"signFrom,omitempty"`

	StopsWork bool `json:"stopsWork,omitempty"`
	ToBuy     bool `json:"toBuy,omitempty"`

	DueChangedFrom string `json:"dueChangedFrom,omitempty"`

	TransferReported bool  `json:"transferReported,omitempty"`
	ReportedAmount   int64 `json:"reportedAmount,omitempty"`

	Asked    bool `json:"asked,omitempty"`
	Revising bool `json:"revising,omitempty"`

	DismissedReport *store.DismissedTransferReport `json:"dismissedReport,omitempty"`

	Decisions []store.OpenDecision `json:"decisions,omitempty"`

	targetID    int64
	since       *time.Time
	remindedAt  *time.Time
	remindCount int
	extraDays   int
	fixedCount  int
	unsent      bool
	edited      bool
	hidden      bool
	clientOnly  bool
}

type clientTodoSources = store.ClientTodoSources

func (a *api) clientTodoReads(caseID int64, sources *clientTodoSources) []viewRead {
	return []viewRead{
		func(ctx context.Context) error { return a.readClientShares(ctx, caseID, sources) },
		readByID(&sources.Meetings, caseID, a.store.ListMeetings),
		func(ctx context.Context) error {
			pending, err := a.store.PendingSettlements(ctx, []int64{caseID})
			if settlement, ok := pending[caseID]; ok {
				sources.Settlement = &settlement
			}
			return err
		},
		func(ctx context.Context) error {
			drawings, err := a.store.PendingDocumentApprovals(ctx, []int64{caseID})
			sources.Drawings = drawings[caseID]
			return err
		},
	}
}

func (a *api) readClientShares(ctx context.Context, caseID int64, sources *clientTodoSources) error {
	shares, err := a.store.CaseClientShares(ctx, caseID)
	if err != nil {
		return err
	}
	sources.SelectionsShare = shares.SelectionsShare
	sources.Handover = shares.Handover
	sources.Proposals = shares.Proposals
	sources.DesignAgreements = shares.DesignAgreements
	sources.Contracts = shares.Contracts
	sources.NeedsShare, sources.OutletsShare, sources.CabinetsShare = shares.NeedsShare, shares.OutletsShare, shares.CabinetsShare
	sources.LightsShare = shares.LightsShare
	sources.DoorsShare = shares.DoorsShare
	sources.AirconsShare = shares.AirconsShare
	sources.SizesShare = shares.SizesShare
	if sources.Case.AcceptedAt != nil || shares.AcceptanceShare.Token == "" {
		return nil
	}
	sources.AcceptanceShare = shares.AcceptanceShare
	sources.PunchItems, err = a.store.ListPunchItems(ctx, caseID)
	return err
}

func (a *api) todayInTaipei() string {
	return a.store.Now().In(taipei).Format(time.DateOnly)
}

func proposalTodos(proposals []store.ProposalBrief) []clientTodo {
	todos := []clientTodo{}
	for _, proposal := range proposals {
		if proposal.AwaitsClient() {
			todos = append(todos, clientTodo{Kind: todoProposal, Title: proposalLabel(proposal), Token: proposal.ShareToken,
				targetID: proposal.ID, since: proposal.SentAt, remindedAt: proposal.LastRemindedAt, remindCount: proposal.RemindCount})
		}
	}
	return todos
}

func askedProposalTodos(proposals []store.ProposalBrief) []clientTodo {
	todos := []clientTodo{}
	for _, proposal := range proposals {
		if proposal.Status == store.ProposalAsked {
			todos = append(todos, clientTodo{Kind: todoProposal, Title: proposalLabel(proposal), Token: proposal.ShareToken, targetID: proposal.ID, Asked: true})
		}
	}
	return todos
}

func quoteTodos(today string, quotes []store.Quote) []clientTodo {
	todos := []clientTodo{}
	if revised := store.QuoteBeingRevised(quotes); revised != nil {
		todos = append(todos, clientTodo{Kind: todoQuote, Title: fmt.Sprintf("報價單 第 %d 版", revised.Version), Token: revised.ReplacedToken, targetID: revised.ID, Revising: true})
	}
	for _, quote := range quotes {
		if quote.Status == store.QuoteSent {
			todos = append(todos, clientTodo{Kind: todoQuote, Title: fmt.Sprintf("報價單 第 %d 版", quote.Version), Amount: quote.Total, Token: quote.ShareToken,
				DueOn: quote.ValidUntil, Overdue: quote.ExpiredOn(today), targetID: quote.ID, since: quote.SentAt, remindedAt: quote.LastRemindedAt, remindCount: quote.RemindCount})
		}
	}
	return todos
}

var askedAfterAcceptance = map[clientTodoKind]bool{
	todoQuote:       true,
	todoChangeOrder: true,
	todoPayment:     true,
	todoDesignFee:   true,
	todoAdvance:     true,
	todoSettlement:  true,
	todoHandover:    true,
	todoTask:        true,
}

func buildClientTodos(today string, sources clientTodoSources) []clientTodo {
	todos := everyClientTodo(today, sources)
	if sources.Case.AcceptedAt == nil {
		return todos
	}
	return slices.DeleteFunc(todos, func(todo clientTodo) bool { return !askedAfterAcceptance[todo.Kind] })
}

func neverConfirmedTodos(today string, sources clientTodoSources) []clientTodo {
	if sources.Case.AcceptedAt == nil {
		return nil
	}
	return slices.DeleteFunc(everyClientTodo(today, sources), func(todo clientTodo) bool { return askedAfterAcceptance[todo.Kind] })
}

func everyClientTodo(today string, sources clientTodoSources) []clientTodo {
	todos := append(designAgreementTodos(today, sources.DesignAgreements), listTodo(todoNeeds, "依空間整理的需求", sources.NeedsShare, sources.Case.ID)...)
	todos = append(todos, listTodo(todoOutlets, "開關插座的位置和數量", sources.OutletsShare, sources.Case.ID)...)
	todos = append(todos, listTodo(todoCabinets, "櫃體的尺寸和材質", sources.CabinetsShare, sources.Case.ID)...)
	todos = append(todos, listTodo(todoLights, "燈具的種類和數量", sources.LightsShare, sources.Case.ID)...)
	todos = append(todos, listTodo(todoDoors, "室內門的樣式和開法", sources.DoorsShare, sources.Case.ID)...)
	todos = append(todos, listTodo(todoAircons, "冷氣的位置和大小", sources.AirconsShare, sources.Case.ID)...)
	todos = append(todos, proposalTodos(sources.Proposals)...)
	todos = append(todos, askedProposalTodos(sources.Proposals)...)
	todos = append(todos, quoteTodos(today, sources.Quotes)...)
	todos = append(todos, contractTodos(sources.Contracts)...)
	for i := len(sources.ChangeOrders) - 1; i >= 0; i-- {
		order := sources.ChangeOrders[i]
		if order.Status == store.ChangeOrderSent {
			todos = append(todos, clientTodo{Kind: todoChangeOrder, Title: fmt.Sprintf("#%d %s", order.Number, order.Title), Amount: order.Total,
				DueOn: order.ReplyBy, Overdue: order.ReplyBy != "" && order.ReplyBy < today, Token: order.ShareToken, targetID: order.ID, since: order.SentAt,
				remindedAt: order.LastRemindedAt, remindCount: order.RemindCount, extraDays: order.ExtraDays, StopsWork: order.CrewStopped})
		}
	}
	todos = append(todos, paymentTodos(todoPayment, sources.Payments)...)
	todos = append(todos, paymentTodos(todoDesignFee, sources.DesignFees)...)
	todos = append(todos, paymentTodos(todoAdvance, sources.Advances)...)
	todos = append(todos, selectionsTodo(sources)...)
	for i := len(sources.Meetings) - 1; i >= 0; i-- {
		note := sources.Meetings[i]
		if note.Status == store.MeetingSent {
			todos = append(todos, clientTodo{Kind: todoMeeting, Title: note.HeldOn + " " + note.Title, Token: note.ShareToken,
				targetID: note.ID, since: note.SentAt, remindedAt: note.LastRemindedAt, remindCount: note.RemindCount})
		}
	}
	todos = append(todos, acceptanceTodo(sources)...)
	todos = append(todos, handoverTodo(sources)...)
	todos = append(todos, settlementTodo(sources)...)
	todos = append(todos, drawingTodos(sources.Drawings)...)
	todos = append(todos, clientTasks(today, sources.ClientTasks)...)
	if sources.Case.AcceptedAt != nil {
		return todos
	}
	todos = append(todos, itemSizesTodo(sources)...)
	return append(todos, clientItemTodos(today, sources)...)
}

func clientTasks(today string, tasks []store.Todo) []clientTodo {
	todos := make([]clientTodo, 0, len(tasks))
	for _, task := range tasks {
		since := task.CreatedAt
		todos = append(todos, clientTodo{Kind: todoTask, ID: task.ID, Title: task.Title, DueOn: task.DueOn,
			Overdue: task.DueOn != "" && task.DueOn < today, targetID: task.ID, since: &since})
	}
	return todos
}

type shareDoneTask struct {
	ID       int64   `json:"id"`
	Title    string  `json:"title"`
	DoneOn   string  `json:"doneOn"`
	PhotoIDs []int64 `json:"photoIds"`
	Acked    bool    `json:"acked"`
	AckNote  string  `json:"ackNote"`

	doneAt time.Time
}

func shareDoneTasks(todos []store.Todo) []shareDoneTask {
	done := make([]shareDoneTask, 0, len(todos))
	for _, todo := range todos {
		done = append(done, shareDoneTask{ID: todo.ID, Title: todo.Title, DoneOn: todo.DoneAt.In(domain.Taipei).Format(time.DateOnly), PhotoIDs: todo.ClientPhotoIDs,
			Acked: todo.DesignerAckAt != nil, AckNote: todo.DesignerAckNote, doneAt: *todo.DoneAt})
	}
	slices.SortStableFunc(done, func(a, b shareDoneTask) int { return b.doneAt.Compare(a.doneAt) })
	return done
}

func settlementTodo(sources clientTodoSources) []clientTodo {
	settlement := sources.Settlement
	if settlement == nil {
		return nil
	}
	return []clientTodo{{Kind: todoSettlement, Title: fmt.Sprintf("結算單 第 %d 版", settlement.Version), Amount: max(settlement.DueNow, 0),
		Asked: settlement.Questioned, Token: settlement.ShareToken, targetID: settlement.ID, since: &settlement.IssuedAt, remindedAt: settlement.LastRemindedAt, remindCount: settlement.RemindCount}}
}

func drawingTodos(drawings []store.PendingDocumentApproval) []clientTodo {
	todos := make([]clientTodo, 0, len(drawings))
	for _, drawing := range drawings {
		todos = append(todos, clientTodo{Kind: todoDrawing, Title: fmt.Sprintf("%s 第 %d 版", drawing.Title, drawing.Version), Token: drawing.ShareToken,
			targetID: drawing.DocumentID, since: drawing.SentAt, unsent: drawing.SentAt == nil, remindedAt: drawing.LastRemindedAt, remindCount: drawing.RemindCount})
	}
	return todos
}

func paymentTodos(kind clientTodoKind, milestones []store.PaymentMilestone) []clientTodo {
	todos := []clientTodo{}
	for _, milestone := range milestones {
		if milestone.RequestedAt == nil || milestone.Status == domain.PaymentPaid {
			continue
		}
		outstanding := max(milestone.Amount-milestone.PaidAmount, 0)
		reported := pendingReportedAmount(milestone)
		if len(milestone.TransferReports) > 0 && reported >= outstanding {
			continue
		}
		todos = append(todos, clientTodo{Kind: kind, Title: milestone.Name, Label: milestone.Label, Amount: outstanding, DueOn: milestone.DueOn, DueChangedFrom: milestone.DueChangedFrom,
			Overdue: milestone.Status == domain.PaymentOverdue && outstanding > reported, Token: milestone.ShareToken,
			TransferReported: len(milestone.TransferReports) > 0, ReportedAmount: reported, DismissedReport: milestone.DismissedReport,
			targetID: milestone.ID, since: milestone.RequestedAt})
	}
	return todos
}

func pendingReportedAmount(milestone store.PaymentMilestone) int64 {
	var total int64
	for _, report := range milestone.TransferReports {
		total += report.Amount
	}
	return total
}

func selectionsTodo(sources clientTodoSources) []clientTodo {
	share := sources.SelectionsShare
	if share.Token == "" {
		return nil
	}
	groups := map[string]bool{}
	var oldest, lastReply *time.Time
	for _, selection := range sources.Selections {
		lastReply = laterOf(laterOf(laterOf(lastReply, selection.ConfirmedAt), selection.RejectedAt), selection.TakenBackAt)
		if selection.Status == store.SelectionDraft {
			groups[selection.Location+"\x00"+selection.Item] = true
			if oldest == nil || selection.CreatedAt.Before(*oldest) {
				oldest = &selection.CreatedAt
			}
		}
	}
	if len(groups) == 0 {
		return nil
	}
	return []clientTodo{{Kind: todoSelections, Title: "選材確認", Count: len(groups), Decisions: store.OpenDecisions(sources.Selections), Token: share.Token, targetID: sources.Case.ID,
		since: sentSince(share.SharedAt, laterOf(oldest, lastReply)), unsent: share.SharedAt == nil, remindedAt: share.LastRemindedAt, remindCount: share.RemindCount}}
}

func sentSince(sentAt, readyAt *time.Time) *time.Time {
	if sentAt == nil {
		return nil
	}
	return laterOf(sentAt, readyAt)
}

func laterOf(a, b *time.Time) *time.Time {
	if a == nil || (b != nil && b.After(*a)) {
		return b
	}
	return a
}

func acceptanceTodo(sources clientTodoSources) []clientTodo {
	share := sources.AcceptanceShare
	if sources.Case.AcceptedAt != nil || share.Token == "" || share.WorkLeft != nil || share.OpenDefectReports > 0 {
		return nil
	}
	fixed := 0
	since := sentSince(sentSince(share.SharedAt, share.DoneAt), share.DefectsAnsweredAt)
	for _, item := range sources.PunchItems {
		if item.Status == store.PunchOpen {
			return nil
		}
		fixed++
		since = sentSince(since, item.FixedAt)
	}
	return []clientTodo{{Kind: todoAcceptance, Title: "完工驗收簽名", Token: share.Token, targetID: sources.Case.ID,
		since: since, unsent: share.SharedAt == nil, remindedAt: share.LastRemindedAt, remindCount: share.RemindCount, fixedCount: fixed}}
}

func (a *api) caseClientTodos(ctx context.Context, caseID int64) ([]clientTodo, error) {
	c, err := a.store.GetCase(ctx, caseID)
	if err != nil {
		return nil, err
	}
	ctx = store.WithLoadedCase(ctx, c)
	sources := clientTodoSources{Case: c}
	var milestones store.CaseMilestones
	reads := append([]viewRead{
		readByID(&milestones, caseID, a.store.ListCaseMilestones),
		readByID(&sources.ChangeOrders, caseID, a.store.ListChangeOrders),
		readByID(&sources.Quotes, caseID, a.store.ListQuotes),
		readByID(&sources.ClientTasks, caseID, a.store.ListOpenClientTodos),
		readInto(&sources.ClientItems, func(ctx context.Context) ([]store.ClientItem, error) {
			return a.store.OpenClientItems(ctx, []int64{caseID})
		}),
	}, a.clientTodoReads(caseID, &sources)...)
	if err := a.store.Together(ctx, reads...); err != nil {
		return nil, err
	}
	sources.Payments, sources.DesignFees, sources.Advances = milestones.Payments, milestones.DesignFees, milestones.Advances
	if sources.SelectionsShare.Token != "" {
		if sources.Selections, err = a.store.ListSelections(ctx, caseID); err != nil {
			return nil, err
		}
	}
	return buildClientTodos(a.todayInTaipei(), sources), nil
}

func withoutExpiredDocuments(todos []clientTodo) []clientTodo {
	kept := make([]clientTodo, 0, len(todos))
	for _, todo := range todos {
		if !expiringKinds[todo.Kind] || !todo.Overdue {
			kept = append(kept, todo)
		}
	}
	return kept
}
