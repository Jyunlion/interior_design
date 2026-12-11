package httpapi

import (
	"context"
	"fmt"
	"net/http"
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
	todoSelections  clientTodoKind = "selections"
	todoMeeting     clientTodoKind = "meeting"
	todoAcceptance  clientTodoKind = "acceptance"
)

type clientTodo struct {
	Kind    clientTodoKind `json:"kind"`
	Title   string         `json:"title"`
	Amount  int64          `json:"amount,omitempty"`
	DueOn   string         `json:"dueOn,omitempty"`
	Overdue bool           `json:"overdue"`
	Count   int            `json:"count,omitempty"`
	Token   string         `json:"token,omitempty"`

	targetID int64
	since    *time.Time
}

type clientTodoSources struct {
	orders     []store.ChangeOrder
	payments   []store.PaymentMilestone
	designFees []store.PaymentMilestone
	caseInfo   store.Case
}

func (a *api) clientTodos(ctx context.Context, caseID int64, sources clientTodoSources) ([]clientTodo, error) {
	today := a.store.Now().In(taipei).Format(time.DateOnly)
	todos := []clientTodo{}
	quotes, err := a.store.ListQuotes(ctx, caseID)
	if err != nil {
		return nil, err
	}
	for _, quote := range quotes {
		if quote.Status == store.QuoteSent {
			todos = append(todos, clientTodo{Kind: todoQuote, Title: fmt.Sprintf("報價單 第 %d 版", quote.Version), Amount: quote.Total, Token: quote.ShareToken,
				targetID: quote.ID, since: quote.SentAt})
		}
	}
	for i := len(sources.orders) - 1; i >= 0; i-- {
		order := sources.orders[i]
		if order.Status == store.ChangeOrderSent {
			todos = append(todos, clientTodo{Kind: todoChangeOrder, Title: fmt.Sprintf("#%d %s", order.Number, order.Title), Amount: order.Total,
				DueOn: order.ReplyBy, Overdue: order.ReplyBy != "" && order.ReplyBy < today, Token: order.ShareToken, targetID: order.ID, since: order.SentAt})
		}
	}
	todos = append(todos, paymentTodos(todoPayment, sources.payments)...)
	todos = append(todos, paymentTodos(todoDesignFee, sources.designFees)...)
	selectionTodo, err := a.selectionsTodo(ctx, caseID)
	if err != nil {
		return nil, err
	}
	todos = append(todos, selectionTodo...)
	meetings, err := a.store.ListMeetings(ctx, caseID)
	if err != nil {
		return nil, err
	}
	for i := len(meetings) - 1; i >= 0; i-- {
		note := meetings[i]
		if note.Status == store.MeetingSent {
			todos = append(todos, clientTodo{Kind: todoMeeting, Title: note.HeldOn + " " + note.Title, Token: note.ShareToken,
				targetID: note.ID, since: note.SentAt})
		}
	}
	acceptance, err := a.acceptanceTodo(ctx, caseID, sources.caseInfo)
	if err != nil {
		return nil, err
	}
	return append(todos, acceptance...), nil
}

func paymentTodos(kind clientTodoKind, milestones []store.PaymentMilestone) []clientTodo {
	todos := []clientTodo{}
	for _, milestone := range milestones {
		if milestone.RequestedAt == nil || milestone.Status == domain.PaymentPaid {
			continue
		}
		dueOn := milestone.RequestedAt.In(taipei).AddDate(0, 0, domain.PaymentDueDays).Format(time.DateOnly)
		todos = append(todos, clientTodo{Kind: kind, Title: milestone.Name, Amount: milestone.Amount, DueOn: dueOn,
			Overdue: milestone.Status == domain.PaymentOverdue, Token: milestone.ShareToken, targetID: milestone.ID, since: milestone.RequestedAt})
	}
	return todos
}

func (a *api) selectionsTodo(ctx context.Context, caseID int64) ([]clientTodo, error) {
	token := a.store.ActiveShareToken(ctx, store.ShareSelections, caseID)
	if token == "" {
		return nil, nil
	}
	selections, err := a.store.ListSelections(ctx, caseID)
	if err != nil {
		return nil, err
	}
	groups := map[string]bool{}
	for _, selection := range selections {
		if selection.Status == store.SelectionDraft {
			groups[selection.Location+"\x00"+selection.Item] = true
		}
	}
	if len(groups) == 0 {
		return nil, nil
	}
	return []clientTodo{{Kind: todoSelections, Title: "選材確認", Count: len(groups), Token: token, targetID: caseID}}, nil
}

func (a *api) acceptanceTodo(ctx context.Context, caseID int64, c store.Case) ([]clientTodo, error) {
	if c.AcceptedAt != nil {
		return nil, nil
	}
	token := a.store.ActiveShareToken(ctx, store.ShareAcceptance, caseID)
	if token == "" {
		return nil, nil
	}
	items, err := a.store.ListPunchItems(ctx, caseID)
	if err != nil {
		return nil, err
	}
	for _, item := range items {
		if item.Status == store.PunchOpen {
			return nil, nil
		}
	}
	return []clientTodo{{Kind: todoAcceptance, Title: "完工驗收簽名", Token: token, targetID: caseID}}, nil
}

func (a *api) listClientTodos(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	todos, err := a.caseClientTodos(r.Context(), id)
	respond(w, http.StatusOK, todos, err)
}

func (a *api) caseClientTodos(ctx context.Context, caseID int64) ([]clientTodo, error) {
	c, err := a.store.GetCase(ctx, caseID)
	if err != nil {
		return nil, err
	}
	orders, err := a.store.ListChangeOrders(ctx, caseID)
	if err != nil {
		return nil, err
	}
	payments, err := a.store.ListPayments(ctx, caseID)
	if err != nil {
		return nil, err
	}
	designFees, err := a.store.ListDesignFees(ctx, caseID)
	if err != nil {
		return nil, err
	}
	return a.clientTodos(ctx, caseID, clientTodoSources{orders: orders, payments: payments, designFees: designFees, caseInfo: c})
}
