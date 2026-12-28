package httpapi

import (
	"cmp"
	"context"
	"fmt"
	"net/http"
	"slices"
	"strings"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
	"github.com/Jyunlion/interior_design/backend/internal/store"
)

type caseClientItems struct {
	Items         []store.ClientItem `json:"items"`
	ProgressToken string             `json:"progressToken"`
	Trades        []tradeStart       `json:"trades"`
}

type tradeStart struct {
	Trade    string `json:"trade"`
	StartsOn string `json:"startsOn"`
}

type shareClientItem struct {
	ID       int64                  `json:"id"`
	Name     string                 `json:"name"`
	Quantity int                    `json:"quantity"`
	SpecNote string                 `json:"specNote"`
	NeededBy string                 `json:"neededBy"`
	Trade    string                 `json:"trade"`
	Status   store.ClientItemStatus `json:"status"`
	DueSoon  bool                   `json:"dueSoon"`
	Overdue  bool                   `json:"overdue"`

	SizeOnly bool                 `json:"sizeOnly,omitempty"`
	Size     *shareClientItemSize `json:"size,omitempty"`
}

func (a *api) registerClientItems(mux *http.ServeMux) {
	routes := map[string]http.HandlerFunc{
		"GET /api/cases/{id}/client-items":  a.listClientItems,
		"POST /api/cases/{id}/client-items": a.createClientItem,
		"PUT /api/client-items/{id}":        a.updateClientItem,
		"DELETE /api/client-items/{id}":     a.deleteClientItem,

		"POST /api/cases/{id}/client-items/ask-sizes":   listInput(a.store.AskClientItemSizes),
		"POST /api/cases/{id}/client-items/sizes-asked": listAction(a.store.RecordClientSizesAsked),
		"POST /api/cases/{id}/client-items/sizes-used":  listInput(a.store.MarkClientItemSizesUsed),
		"PUT /api/client-items/{id}/size":               listInput(a.store.SetClientItemSize),
	}
	for pattern, handler := range routes {
		mux.HandleFunc(pattern, a.requireDesigner(handler))
	}
	mux.HandleFunc("POST /api/share/{token}/client-items/{id}/status", a.limitShareWrite(a.markShareClientItem))
	mux.HandleFunc("POST /api/share/{token}/client-items/{id}/size", a.limitShareWrite(a.replyShareClientItemSize))
}

func (a *api) listClientItems(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	var items []store.ClientItem
	var schedule []store.CrewAssignment
	var token string
	err := a.store.Together(r.Context(),
		readByID(&items, id, a.store.ListClientItems),
		readInto(&schedule, func(ctx context.Context) ([]store.CrewAssignment, error) {
			return a.store.AssignmentsOfCases(ctx, []int64{id})
		}),
		func(ctx context.Context) error {
			token = a.store.ActiveShareToken(ctx, store.ShareProgress, id)
			return nil
		})
	if err != nil {
		writeStoreError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, caseClientItems{Items: items, ProgressToken: token, Trades: firstTradeStarts(schedule)})
}

func firstTradeStarts(schedule []store.CrewAssignment) []tradeStart {
	starts := []tradeStart{}
	for _, assignment := range schedule {
		index := slices.IndexFunc(starts, func(start tradeStart) bool { return domain.TradeKey(start.Trade) == domain.TradeKey(assignment.Trade) })
		switch {
		case index < 0:
			starts = append(starts, tradeStart{Trade: assignment.Trade, StartsOn: assignment.StartsOn})
		case assignment.StartsOn < starts[index].StartsOn:
			starts[index].StartsOn = assignment.StartsOn
		}
	}
	slices.SortStableFunc(starts, func(a, b tradeStart) int { return strings.Compare(a.StartsOn, b.StartsOn) })
	return starts
}

func (a *api) createClientItem(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	var input store.ClientItemInput
	if !decodeJSON(w, r, &input) {
		return
	}
	item, err := a.store.CreateClientItem(r.Context(), id, input)
	respond(w, http.StatusCreated, item, err)
}

func (a *api) updateClientItem(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	var input store.ClientItemInput
	if !decodeJSON(w, r, &input) {
		return
	}
	item, err := a.store.UpdateClientItem(r.Context(), id, input)
	respond(w, http.StatusOK, item, err)
}

func (a *api) deleteClientItem(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	if err := a.store.DeleteClientItem(r.Context(), id); err != nil {
		writeStoreError(w, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (a *api) markShareClientItem(w http.ResponseWriter, r *http.Request) {
	link, ok := a.progressLinkFor(w, r, anyClientReport, "")
	if !ok {
		return
	}
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	var input store.ClientItemStatusInput
	if !decodeJSON(w, r, &input) {
		return
	}
	if _, err := a.store.MarkClientItemByClient(r.Context(), link.CaseID, id, input); err != nil {
		writeStoreError(w, err)
		return
	}
	view, err := a.buildShareView(r.Context(), link)
	respond(w, http.StatusOK, view, err)
}

func shareClientItems(items []store.ClientItem, today string) []shareClientItem {
	shared := make([]shareClientItem, len(items))
	for i, item := range items {
		shared[i] = shareClientItem{ID: item.ID, Name: item.Name, Quantity: item.Quantity, SpecNote: cmp.Or(item.SpecNote, item.ChosenSpec), NeededBy: item.NeededBy,
			Trade: item.Trade, Status: item.Status, DueSoon: item.DueSoon(today), Overdue: clientItemOverdue(item, today), SizeOnly: item.SizeOnly(), Size: sharedItemSize(item)}
	}
	return shared
}

func withoutOpenQuestions(items []shareClientItem) []shareClientItem {
	kept := slices.DeleteFunc(items, func(item shareClientItem) bool { return item.SizeOnly })
	for i := range kept {
		kept[i].NeededBy, kept[i].DueSoon, kept[i].Overdue, kept[i].Size = "", false, false, nil
	}
	return kept
}

func clientItemOverdue(item store.ClientItem, today string) bool {
	return item.Status != store.ClientItemDelivered && item.NeededBy != "" && item.NeededBy < today
}

const namedPurchases = 3

func clientItemTodos(today string, sources clientTodoSources) []clientTodo {
	todos := []clientTodo{}
	for _, item := range sources.ClientItems {
		if !item.DueSoon(today) {
			continue
		}
		since := item.CreatedAt
		todos = append(todos, clientTodo{Kind: todoClientItem, ID: item.ID, Title: item.Name, Count: item.Quantity, DueOn: item.NeededBy,
			Overdue: clientItemOverdue(item, today), targetID: item.ID, since: &since})
	}
	return append(todos, purchasesTodo(today, sources)...)
}

func purchasesTodo(today string, sources clientTodoSources) []clientTodo {
	choosing := map[int64]bool{}
	for _, selection := range sources.Selections {
		choosing[selection.ID] = selection.Status != store.SelectionConfirmed
	}
	names, firstDay := []string{}, ""
	for _, item := range sources.ClientItems {
		if !item.ToBuy() || item.DueSoon(today) || choosing[item.SelectionID] {
			continue
		}
		name := item.Name
		if item.Quantity > 1 {
			name = fmt.Sprintf("%s ×%d", name, item.Quantity)
		}
		names = append(names, name)
		if item.NeededBy != "" && (firstDay == "" || item.NeededBy < firstDay) {
			firstDay = item.NeededBy
		}
	}
	if len(names) == 0 {
		return nil
	}
	title := strings.Join(names[:min(len(names), namedPurchases)], "、")
	if len(names) > namedPurchases {
		title += fmt.Sprintf(" 等 %d 樣", len(names))
	}
	return []clientTodo{{Kind: todoClientItem, Title: title, Count: 1, DueOn: firstDay, ToBuy: true, clientOnly: true}}
}

func countClientItemsDue(todos []clientTodo) int {
	due := 0
	for _, todo := range todos {
		if todo.Kind == todoClientItem {
			due++
		}
	}
	return due
}
