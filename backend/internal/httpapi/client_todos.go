package httpapi

import (
	"context"
	"net/http"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

type designerClientTodo struct {
	clientTodo
	TargetID    int64      `json:"targetId"`
	Since       *time.Time `json:"since,omitempty"`
	WaitingDays int        `json:"waitingDays"`
	OpenedAt    *time.Time `json:"openedAt,omitempty"`
}

var todoShareKinds = map[clientTodoKind]store.ShareKind{
	todoQuote:       store.ShareQuote,
	todoChangeOrder: store.ShareChangeOrder,
	todoPayment:     store.SharePayment,
	todoDesignFee:   store.SharePayment,
	todoSelections:  store.ShareSelections,
	todoMeeting:     store.ShareMeeting,
	todoAcceptance:  store.ShareAcceptance,
}

type linkOpenKey struct {
	kind     store.ShareKind
	targetID int64
}

func (a *api) listClientTodos(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	todos, err := a.designerClientTodos(r.Context(), id)
	respond(w, http.StatusOK, todos, err)
}

func (a *api) designerClientTodos(ctx context.Context, caseID int64) ([]designerClientTodo, error) {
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
	todos, err := a.clientTodos(ctx, caseID, clientTodoSources{orders: orders, payments: payments, designFees: designFees, caseInfo: c})
	if err != nil {
		return nil, err
	}
	opens, err := a.store.ListLinkOpens(ctx, caseID)
	if err != nil {
		return nil, err
	}
	lastOpened := map[linkOpenKey]time.Time{}
	for _, open := range opens {
		lastOpened[linkOpenKey{open.Kind, open.TargetID}] = open.LastOpenedAt
	}
	today := dateOnlyIn(a.store.Now())
	entries := make([]designerClientTodo, len(todos))
	for i, todo := range todos {
		entry := designerClientTodo{clientTodo: todo, TargetID: todo.targetID, Since: todo.since}
		if todo.since != nil {
			entry.WaitingDays = int(today.Sub(dateOnlyIn(*todo.since)).Hours() / 24)
		}
		if opened, ok := lastOpened[linkOpenKey{todoShareKinds[todo.Kind], todo.targetID}]; ok {
			entry.OpenedAt = &opened
		}
		entries[i] = entry
	}
	return entries, nil
}

func dateOnlyIn(t time.Time) time.Time {
	local := t.In(taipei)
	return time.Date(local.Year(), local.Month(), local.Day(), 0, 0, 0, 0, time.UTC)
}
