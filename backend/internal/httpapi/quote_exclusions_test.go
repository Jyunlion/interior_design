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
