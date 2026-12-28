package httpapi

import (
	"fmt"
	"net/http"
	"reflect"
	"strings"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (tc *testClient) excludeFromQuote(id int64, exclusions []string, items ...map[string]any) store.Quote {
	tc.t.Helper()
	var quote store.Quote
	tc.do(http.MethodPut, fmt.Sprintf("/api/quotes/%d", id), map[string]any{"items": items, "exclusions": exclusions}, http.StatusOK, &quote)
	return quote
}

func TestQuoteExclusionsFollowTheQuoteAndLockWithIt(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("有不含")
	ceiling := item("木作", "天花板", "坪", 1000, 3800)
	quote := tc.draftQuoteVersion(caseID, ceiling)
	if quote.Exclusions == nil || len(quote.Exclusions) != 0 {
		t.Fatalf("a first quote starts with no exclusions, got %#v", quote.Exclusions)
	}
	path := fmt.Sprintf("/api/quotes/%d", quote.ID)
	quote = tc.excludeFromQuote(quote.ID, []string{" 冷氣設備 與配管 ", "", "燈具", "燈 具"}, ceiling)
	want := []string{"冷氣設備 與配管", "燈具"}
	if !reflect.DeepEqual(quote.Exclusions, want) {
		t.Fatalf("exclusions = %q", quote.Exclusions)
	}
	tc.do(http.MethodPut, path, map[string]any{"items": []map[string]any{ceiling}}, http.StatusOK, &quote)
	if !reflect.DeepEqual(quote.Exclusions, want) {
		t.Fatalf("a save without the field keeps it, got %q", quote.Exclusions)
	}
	tc.do(http.MethodPut, path, map[string]any{"items": []map[string]any{ceiling}, "exclusions": []string{strings.Repeat("長", 61)}}, http.StatusBadRequest, nil)
	many := make([]string, 41)
	for i := range many {
		many[i] = fmt.Sprintf("第 %d 條", i)
	}
	tc.do(http.MethodPut, path, map[string]any{"items": []map[string]any{ceiling}, "exclusions": many}, http.StatusBadRequest, nil)

	tc.do(http.MethodPost, path+"/send", nil, http.StatusOK, &quote)
	tc.do(http.MethodPut, path, map[string]any{"items": []map[string]any{ceiling}, "exclusions": []string{"家電"}}, http.StatusConflict, nil)
	var view struct {
		Quote store.Quote `json:"quote"`
	}
	tc.anonymous().do(http.MethodGet, "/api/share/"+quote.ShareToken, nil, http.StatusOK, &view)
	if !reflect.DeepEqual(view.Quote.Exclusions, want) {
		t.Errorf("client sees %q", view.Quote.Exclusions)
	}

	next := tc.nextVersion(quote.ID)
	if !reflect.DeepEqual(next.Exclusions, want) {
		t.Errorf("next version starts with %q", next.Exclusions)
	}
	next = tc.excludeFromQuote(next.ID, []string{"燈具", "家電"}, ceiling)
	diff := next.VersionDiff.Exclusions
	if diff == nil || !reflect.DeepEqual(diff.Added, []string{"家電"}) || !reflect.DeepEqual(diff.Removed, []string{"冷氣設備 與配管"}) || next.VersionDiff.TermsChanged {
		t.Errorf("version diff = %+v", next.VersionDiff)
	}

	var copied store.Quote
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/quotes", tc.newCase("複製過去")), map[string]any{"copyFromQuoteId": next.ID}, http.StatusCreated, &copied)
	if !reflect.DeepEqual(copied.Exclusions, next.Exclusions) {
		t.Errorf("copy from another case starts with %q", copied.Exclusions)
	}
}

func TestChangedExclusionsCountAsAnUpdatedQuote(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	ceiling := item("木作", "天花板", "坪", 1000, 3800)
	quote := tc.excludeFromQuote(tc.draftQuoteVersion(tc.newCase("收回改不含"), ceiling).ID, []string{"燈具"}, ceiling)
	resend := func(exclusions []string) store.Quote {
		tc.do(http.MethodPost, fmt.Sprintf("/api/quotes/%d/send", quote.ID), nil, http.StatusOK, &quote)
		tc.do(http.MethodPost, fmt.Sprintf("/api/quotes/%d/withdraw", quote.ID), nil, http.StatusOK, &quote)
		tc.excludeFromQuote(quote.ID, exclusions, ceiling)
		var again store.Quote
		tc.do(http.MethodPost, fmt.Sprintf("/api/quotes/%d/send", quote.ID), nil, http.StatusOK, &again)
		tc.do(http.MethodPost, fmt.Sprintf("/api/quotes/%d/withdraw", quote.ID), nil, http.StatusOK, nil)
		return again
	}
	if same := resend([]string{"燈具"}); same.ResentAt != nil {
		t.Errorf("same exclusions are no update: %v", same.ResentAt)
	}
	if changed := resend([]string{"燈具", "窗簾"}); changed.ResentAt == nil {
		t.Error("a new exclusion has to be marked as an update")
	}
}

func TestPastExclusionsComeFromTheLatestQuotesOfOtherCases(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	ceiling := item("木作", "天花板", "坪", 1000, 3800)
	for i, exclusions := range [][]string{{"燈具", "社區保證金"}, {"燈具"}} {
		quote := tc.excludeFromQuote(tc.draftQuoteVersion(tc.newCase(fmt.Sprintf("舊案 %d", i)), ceiling).ID, exclusions, ceiling)
		tc.do(http.MethodPost, fmt.Sprintf("/api/quotes/%d/send", quote.ID), nil, http.StatusOK, nil)
	}
	tc.excludeFromQuote(tc.draftQuoteVersion(tc.newCase("還沒傳"), ceiling).ID, []string{"草稿才有"}, ceiling)
	draft := tc.excludeFromQuote(tc.draftQuoteVersion(tc.newCase("新案"), ceiling).ID, []string{"自己的"}, ceiling)
	want := []domain.PastExclusion{{Text: "燈具", Quotes: 2}, {Text: "社區保證金", Quotes: 1}}
	if got := tc.usualItems(draft.ID).Exclusions; !reflect.DeepEqual(got, want) {
		t.Errorf("past exclusions = %+v", got)
	}
}

func (tc *testClient) leaveOut(quoteID int64, exclusions []string, leftOut []domain.LeftOutItem, items ...map[string]any) store.Quote {
	tc.t.Helper()
	var quote store.Quote
	tc.do(http.MethodPut, fmt.Sprintf("/api/quotes/%d", quoteID), map[string]any{"items": items, "exclusions": exclusions, "leftOut": leftOut}, http.StatusOK, &quote)
	return quote
}

func TestItemsLeftOutToFitTheBudgetReachTheClientAndFollowTheCase(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("預算只有這樣")
	paint, wardrobe, wall := item("油漆", "全室油漆", "坪", 1000, 1200), item("木作", "主臥衣櫃", "尺", 1000, 9200), item("木作", "電視牆", "式", 1000, 80000)
	first := tc.excludeFromQuote(tc.draftQuoteVersion(caseID, paint, wardrobe, wall).ID, []string{"窗簾"}, paint, wardrobe, wall)
	tc.do(http.MethodPost, fmt.Sprintf("/api/quotes/%d/send", first.ID), nil, http.StatusOK, nil)
	next := tc.nextVersion(first.ID)
	if next.LeftOut != nil {
		t.Fatalf("a quote starts with nothing left out: %+v", next.LeftOut)
	}

	later := domain.LeftOutItem{Trade: "木作", Name: "主臥衣櫃", How: domain.LeftOutLater, Line: "主臥衣櫃（之後再做）", Pending: true}
	dropped := domain.LeftOutItem{Trade: "木作", Name: "電視牆", How: domain.LeftOutDrop, Line: "電視牆（這次不做）", Pending: true}
	path := fmt.Sprintf("/api/quotes/%d", next.ID)
	for _, broken := range []domain.LeftOutItem{{How: domain.LeftOutLater}, {Name: "主臥衣櫃", How: "maybe"}, {Name: "主臥衣櫃", How: domain.LeftOutDrop, Left: -1}, {Name: "主臥衣櫃", How: domain.LeftOutDrop, Line: strings.Repeat("長", 61)}} {
		tc.do(http.MethodPut, path, map[string]any{"items": []map[string]any{paint}, "leftOut": []domain.LeftOutItem{broken}}, http.StatusBadRequest, nil)
	}
	lines := []string{"窗簾", later.Line, dropped.Line}
	next = tc.leaveOut(next.ID, lines, []domain.LeftOutItem{later, dropped}, paint)
	if !reflect.DeepEqual(next.LeftOut, []domain.LeftOutItem{later, dropped}) {
		t.Fatalf("left out = %+v", next.LeftOut)
	}
	tc.do(http.MethodPut, path, map[string]any{"items": []map[string]any{paint}}, http.StatusOK, &next)
	if len(next.LeftOut) != 2 {
		t.Errorf("a save without the field keeps it: %+v", next.LeftOut)
	}

	var sent store.Quote
	tc.do(http.MethodPost, path+"/send", nil, http.StatusOK, &sent)
	if len(sent.LeftOut) != 2 || sent.LeftOut[0].Pending || sent.LeftOut[1].Pending {
		t.Errorf("sending settles the proposals: %+v", sent.LeftOut)
	}
	var view struct {
		Quote store.Quote `json:"quote"`
	}
	body := tc.anonymous().rawGet("/api/share/" + sent.ShareToken)
	tc.anonymous().do(http.MethodGet, "/api/share/"+sent.ShareToken, nil, http.StatusOK, &view)
	if !reflect.DeepEqual(view.Quote.Exclusions, lines) || view.Quote.LeftOut != nil || strings.Contains(body, "leftOut") {
		t.Errorf("client sees %q and %+v", view.Quote.Exclusions, view.Quote.LeftOut)
	}
	if diff := view.Quote.VersionDiff; diff == nil || diff.Exclusions == nil || !reflect.DeepEqual(diff.Exclusions.Added, lines[1:]) {
		t.Errorf("client version diff = %+v", diff)
	} else if removed := diff.Removed; len(removed) != 2 || !removed[0].Later || removed[1].Later {
		t.Errorf("client has to tell postponed from removed: %+v", removed)
	}

	third := tc.nextVersion(sent.ID)
	if !reflect.DeepEqual(third.Exclusions, lines) || !reflect.DeepEqual(third.LeftOut, sent.LeftOut) {
		t.Errorf("next version = %q %+v", third.Exclusions, third.LeftOut)
	}
	third = tc.leaveOut(third.ID, []string{"窗簾", dropped.Line}, third.LeftOut, paint, wardrobe)
	if len(third.LeftOut) != 1 || third.LeftOut[0].Name != "電視牆" {
		t.Errorf("an item back in the quote without its line is no longer left out: %+v", third.LeftOut)
	}
	third = tc.leaveOut(third.ID, []string{"窗簾"}, third.LeftOut, paint, wardrobe)
	if len(third.LeftOut) != 1 || third.LeftOut[0].Line != "" {
		t.Errorf("an item kept off the list is still known as left out: %+v", third.LeftOut)
	}
	var reverted store.Quote
	tc.do(http.MethodDelete, fmt.Sprintf("/api/quotes/%d", third.ID), nil, http.StatusOK, &reverted)
	if !reflect.DeepEqual(reverted.Exclusions, lines) || len(reverted.LeftOut) != 2 {
		t.Errorf("dropping the new version = %q %+v", reverted.Exclusions, reverted.LeftOut)
	}

	other := tc.newCase("別的業主")
	var copied store.Quote
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/quotes", other), map[string]any{"copyFromQuoteId": sent.ID}, http.StatusCreated, &copied)
	if !reflect.DeepEqual(copied.Exclusions, []string{"窗簾"}) || copied.LeftOut != nil {
		t.Errorf("another client's quote = %q %+v", copied.Exclusions, copied.LeftOut)
	}
	if got := tc.usualItems(copied.ID).Exclusions; !reflect.DeepEqual(got, []domain.PastExclusion{{Text: "窗簾", Quotes: 1}}) {
		t.Errorf("past exclusions = %+v", got)
	}
}
