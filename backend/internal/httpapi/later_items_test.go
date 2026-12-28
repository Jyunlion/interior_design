package httpapi

import (
	"fmt"
	"net/http"
	"strings"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (tc *testClient) caseOfClient(name, clientName, phone, address string) int64 {
	tc.t.Helper()
	var c store.CaseWithSummary
	tc.do(http.MethodPost, "/api/cases", map[string]any{"name": name, "clientName": clientName, "clientPhone": phone, "address": address}, http.StatusCreated, &c)
	return c.ID
}

func (tc *testClient) laterItems(caseID int64) store.LaterItems {
	tc.t.Helper()
	var listed store.LaterItems
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/later-items", caseID), nil, http.StatusOK, &listed)
	return listed
}

func (tc *testClient) postpone(caseID int64, batch string, items ...store.LaterItemInput) store.LaterItems {
	tc.t.Helper()
	var listed store.LaterItems
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/later-items", caseID), store.LaterItemsInput{Batch: batch, TaxRate: 5, Items: items}, http.StatusOK, &listed)
	return listed
}

func laterLine(key, trade, name string, left int, price int64) store.LaterItemInput {
	return store.LaterItemInput{Key: key, Left: left, Item: domain.LineItem{Trade: trade, Name: name, Unit: "式", QuantityMilli: 1000, UnitPrice: price, UnitCost: price / 2, SelectionID: 9, OutletKind: "插座", OutletCount: 3}}
}

func laterText(items []store.LaterItemView) string {
	texts := []string{}
	for _, view := range items {
		text := fmt.Sprintf("%s %d", view.Item.Name, view.Amount)
		if view.Used != nil {
			text += fmt.Sprintf(" → %s %d %s", view.Used.Kind, view.Used.Number, view.Used.CaseName)
		}
		texts = append(texts, text)
	}
	return strings.Join(texts, "｜")
}

func TestPostponedItemsWaitUntilTheyAreUsed(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("預算只有這樣")
	wall, shelf := item("木作", "電視牆", "式", 1000, 80000), item("木作", "書架", "式", 1000, 30000)
	quote := tc.draftQuoteVersion(caseID, wall, shelf)
	tc.do(http.MethodPost, fmt.Sprintf("/api/quotes/%d/send", quote.ID), nil, http.StatusOK, &quote)
	if listed := tc.laterItems(caseID); listed.Items == nil || listed.Earlier == nil || len(listed.Items) != 0 {
		t.Fatalf("a new case has no later items: %+v", listed)
	}

	wallLater := laterLine("k1", "木作", "電視牆", 0, 80000)
	if listed := tc.postpone(caseID, "try-1", wallLater, laterLine("k2", "木作", "書架", 0, 30000)); len(listed.Items) != 0 {
		t.Fatalf("items still in the quote are not waiting: %s", laterText(listed.Items))
	}
	tc.postpone(caseID, "try-1", wallLater)
	next := tc.nextVersion(quote.ID)
	tc.repriceQuote(next.ID, shelf)
	listed := tc.laterItems(caseID)
	if got := laterText(listed.Items); got != "電視牆 80000" {
		t.Fatalf("after the next version: %s", got)
	}
	if line := listed.Items[0]; line.Item.SelectionID != 0 || line.Item.OutletKind != "" || line.Item.UnitCost != 40000 || line.TaxRate != 5 || line.PostponedAt == "" {
		t.Errorf("kept line = %+v", line)
	}

	tc.do(http.MethodDelete, fmt.Sprintf("/api/quotes/%d", next.ID), nil, http.StatusOK, nil)
	if got := laterText(tc.laterItems(caseID).Items); got != "" {
		t.Errorf("dropping the new version puts the item back in the quote: %s", got)
	}
	next = tc.nextVersion(quote.ID)
	tc.repriceQuote(next.ID, shelf)

	order := tc.draftChangeOrder(caseID, "電視牆", 1000, 80000)
	if got := laterText(tc.laterItems(caseID).Items); got != "電視牆 80000 → change_order 1 預算只有這樣" {
		t.Errorf("used by a change order: %s", got)
	}
	tc.do(http.MethodDelete, fmt.Sprintf("/api/change-orders/%d", order.ID), nil, http.StatusNoContent, nil)
	if got := laterText(tc.laterItems(caseID).Items); got != "電視牆 80000" {
		t.Errorf("a deleted change order gives the item back: %s", got)
	}

	tc.do(http.MethodDelete, fmt.Sprintf("/api/cases/%d/later-items/k1", caseID), nil, http.StatusOK, &listed)
	if len(listed.Items) != 0 {
		t.Errorf("a dropped item is gone: %s", laterText(listed.Items))
	}
	if shared := fmt.Sprint(tc.anonymous().shareView(quote.ShareToken)); strings.Contains(shared, "later") {
		t.Errorf("client sees later items: %s", shared)
	}
}

func TestPostponedItemsAreOfferedInTheNextCaseOfTheSameClient(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	first := tc.caseOfClient("客廳", "陳小姐", "0912000111", "")
	tc.postpone(first, "try", laterLine("k1", "木作", "電視牆", 0, 80000), laterLine("k2", "油漆", "全室油漆", 0, 60000))
	second := tc.caseOfClient("主臥", "陳小姐", "0912000111", "")
	someoneElse := tc.caseOfClient("別人", "陳小姐", "0922000222", "")
	if earlier := tc.laterItems(second).Earlier; len(earlier) != 0 {
		t.Fatalf("a running case keeps its own list: %+v", earlier)
	}
	tc.sayWorkIsDone(first)
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/archive", first), nil, http.StatusOK, nil)

	earlier := tc.laterItems(second).Earlier
	if len(earlier) != 1 || earlier[0].CaseName != "客廳" || laterText(earlier[0].Items) != "電視牆 80000｜全室油漆 60000" {
		t.Fatalf("offered to the next case: %+v", earlier)
	}
	if earlier := tc.laterItems(someoneElse).Earlier; len(earlier) != 0 {
		t.Errorf("another client with the same name sees %+v", earlier)
	}
	tc.draftQuoteVersion(second, item("木作", "電視牆", "式", 1000, 90000))
	if got := laterText(tc.laterItems(second).Earlier[0].Items); got != "全室油漆 60000" {
		t.Errorf("still offered after quoting the wall: %s", got)
	}
	if got := laterText(tc.laterItems(first).Items); got != "電視牆 80000 → quote 1 主臥｜全室油漆 60000" {
		t.Errorf("the first case says where it went: %s", got)
	}
}

func TestPostponedItemsAreChecked(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	path := fmt.Sprintf("/api/cases/%d/later-items", tc.newCase("檢查"))
	good := laterLine("k1", "木作", "電視牆", 0, 80000)
	unnamed := good
	unnamed.Item.Name = " "
	for name, input := range map[string]store.LaterItemsInput{
		"no batch":  {Items: []store.LaterItemInput{good}},
		"same key":  {Batch: "a", Items: []store.LaterItemInput{good, good}},
		"no name":   {Batch: "a", Items: []store.LaterItemInput{unnamed}},
		"tax rate":  {Batch: "a", TaxRate: 7, Items: []store.LaterItemInput{good}},
		"left back": {Batch: "a", Items: []store.LaterItemInput{laterLine("k1", "木作", "電視牆", -1, 1)}},
	} {
		t.Run(name, func(t *testing.T) { tc.do(http.MethodPost, path, input, http.StatusBadRequest, nil) })
	}
	tc.do(http.MethodGet, "/api/cases/999999/later-items", nil, http.StatusNotFound, nil)
	tc.do(http.MethodPost, "/api/cases/999999/later-items", store.LaterItemsInput{Batch: "a"}, http.StatusNotFound, nil)
}

func TestSampleCaseOffersNoPostponedItemsToRealCases(t *testing.T) {
	t.Parallel()
	env := newBackupTestEnv(t)
	env.login()
	sample := env.createSample()
	var shown store.CaseWithSummary
	env.do(http.MethodGet, fmt.Sprintf("/api/cases/%d", sample), nil, http.StatusOK, &shown)
	env.postpone(sample, "try", laterLine("k1", "木作", "練習用展示櫃", 0, 80000))
	if _, err := env.db.Exec(`UPDATE cases SET archived_at = created_at WHERE id = $1`, sample); err != nil {
		t.Fatal(err)
	}
	real := env.caseOfClient("真的案子", shown.ClientName, shown.ClientPhone, shown.Address)
	if earlier := env.laterItems(real).Earlier; len(earlier) != 0 {
		t.Errorf("the sample reached a real case: %+v", earlier)
	}
	if _, err := env.db.Exec(`UPDATE cases SET is_sample = FALSE WHERE id = $1`, sample); err != nil {
		t.Fatal(err)
	}
	if earlier := env.laterItems(real).Earlier; len(earlier) != 1 {
		t.Errorf("the check above proves nothing: %+v", earlier)
	}
}
