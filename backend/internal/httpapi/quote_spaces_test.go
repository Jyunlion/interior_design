package httpapi

import (
	"bytes"
	"fmt"
	"net/http"
	"slices"
	"strings"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func itemIn(space string, line map[string]any) map[string]any {
	line["space"] = space
	return line
}

func spacesOf(items []store.LineItemView) []string {
	spaces := make([]string, len(items))
	for i, item := range items {
		spaces[i] = item.Space
	}
	return spaces
}

func (tc *testClient) wantSpaces(label string, items []store.LineItemView, want ...string) {
	tc.t.Helper()
	if got := spacesOf(items); !slices.Equal(got, want) {
		tc.t.Fatalf("%s spaces = %q, want %q", label, got, want)
	}
}

func roomLines() []map[string]any {
	return []map[string]any{
		itemIn(" 主臥 ", item("油漆", "乳膠漆", "坪", 12700, 1200)),
		itemIn("客廳", item("油漆", "乳膠漆", "坪", 14500, 1200)),
		itemIn("全室", item("清潔", "細清", "式", 1000, 9000)),
		item("水電", "配電箱", "式", 1000, 18000),
	}
}

func TestQuoteSpacesStayWithTheItemsThroughEveryCopy(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("空間測試")
	first := tc.confirmedQuoteVersion(caseID, roomLines()...)
	tc.wantSpaces("saved", first.Items, "主臥", "客廳", "", "")
	tc.do(http.MethodPut, fmt.Sprintf("/api/quotes/%d", first.ID), map[string]any{"items": roomLines()}, http.StatusConflict, nil)

	var second store.Quote
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/quotes", caseID), nil, http.StatusCreated, &second)
	tc.wantSpaces("new version", second.Items, "主臥", "客廳", "", "")
	if diff := second.VersionDiff; diff == nil || len(diff.Added)+len(diff.Removed)+len(diff.Changed) != 0 {
		t.Fatalf("copied version diff = %+v, want no changes", diff)
	}
	moved := roomLines()
	moved[3]["space"] = "玄關"
	tc.do(http.MethodPut, fmt.Sprintf("/api/quotes/%d", second.ID), map[string]any{"items": moved}, http.StatusOK, &second)
	if changed := second.VersionDiff.Changed; len(changed) != 1 || changed[0].Before.Space != "" || changed[0].After.Space != "玄關" || second.VersionDiff.TotalDelta != 0 {
		t.Fatalf("diff after moving a line = %+v", second.VersionDiff)
	}

	tc.decidedChangeOrder(caseID, "主臥不刷漆，書房加櫃", "", true,
		itemIn("主臥", item("油漆", "乳膠漆", "坪", -12700, 1200)), itemIn("書房", item("木作", "書櫃", "式", 1000, 30000)))
	var original, final store.Quote
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/quotes", tc.newCase("照報價複製")), map[string]any{"copyFromQuoteId": first.ID}, http.StatusCreated, &original)
	tc.wantSpaces("copied from old case", original.Items, "主臥", "客廳", "", "")
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/quotes", tc.newCase("照最後項目複製")), map[string]any{"copyFromQuoteId": first.ID, "includeApprovedChanges": true}, http.StatusCreated, &final)
	tc.wantSpaces("copied final items", final.Items, "客廳", "", "", "書房")

	var bundle store.QuoteBundle
	tc.do(http.MethodPost, "/api/quote-bundles", map[string]any{"name": "主臥油漆", "items": roomLines()[:1]}, http.StatusCreated, &bundle)
	var expanded store.QuoteBundleItems
	tc.do(http.MethodGet, fmt.Sprintf("/api/quote-bundles/%d/items", bundle.ID), nil, http.StatusOK, &expanded)
	if len(expanded.Items) != 1 || expanded.Items[0].Space != "主臥" {
		t.Fatalf("bundle items = %+v", expanded.Items)
	}
	var export caseExport
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/export", caseID), nil, http.StatusOK, &export)
	for _, exported := range export.Quotes {
		if exported.ID == first.ID {
			tc.wantSpaces("exported", exported.Items, "主臥", "客廳", "", "")
		}
	}
}

func TestQuoteSpaceNameLengthIsLimited(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	quote := tc.draftQuoteVersion(tc.newCase("空間名稱"), itemIn(strings.Repeat("房", 20), item("木作", "櫃", "式", 1000, 1000)))
	tc.do(http.MethodPut, fmt.Sprintf("/api/quotes/%d", quote.ID), map[string]any{"items": []map[string]any{itemIn(strings.Repeat("房", 21), item("木作", "櫃", "式", 1000, 1000))}}, http.StatusBadRequest, nil)
}

func TestClientLinksShowSpacesAndTotalsStayTheSame(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	client := tc.anonymous()
	caseID := tc.newCase("空間給業主")
	quote := tc.draftQuoteVersion(caseID, roomLines()...)
	tc.do(http.MethodPut, fmt.Sprintf("/api/quotes/%d", quote.ID), map[string]any{"items": roomLines(), "discount": 640, "taxRate": 5}, http.StatusOK, &quote)
	if quote.Subtotal != 59640 || quote.Tax != 2950 || quote.Total != 61950 {
		t.Fatalf("subtotal/tax/total = %d/%d/%d, want 59640/2950/61950", quote.Subtotal, quote.Tax, quote.Total)
	}
	tc.do(http.MethodPost, fmt.Sprintf("/api/quotes/%d/send", quote.ID), nil, http.StatusOK, &quote)
	var view shareView
	client.do(http.MethodGet, "/api/share/"+quote.ShareToken, nil, http.StatusOK, &view)
	tc.wantSpaces("client quote", view.Quote.Items, "主臥", "客廳", "", "")

	file, _, _ := tc.downloadXLSX(fmt.Sprintf("/api/quotes/%d/quote.xlsx", quote.ID))
	if row := rowLabelled(sheetRows(t, file), "主臥"); !slices.Equal(row, []string{"1", "油漆", "主臥", "乳膠漆", "", "坪", "12.7", "1200", "15240"}) {
		t.Errorf("xlsx row = %q", row)
	}
}

func TestResentQuoteWithOnlyASpaceChangeIsMarkedUpdated(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	lines := []map[string]any{item("油漆", "乳膠漆", "坪", 1000, 1200)}
	quote := tc.draftQuoteVersion(tc.newCase("改空間重傳"), lines...)
	path := fmt.Sprintf("/api/quotes/%d", quote.ID)
	resend := func() {
		tc.do(http.MethodPost, path+"/send", nil, http.StatusOK, nil)
		tc.do(http.MethodPost, path+"/withdraw", nil, http.StatusOK, nil)
	}
	resend()
	tc.do(http.MethodPost, path+"/send", nil, http.StatusOK, &quote)
	if quote.ResentAt != nil {
		t.Fatal("the same content sent again must not be marked updated")
	}
	tc.do(http.MethodPost, path+"/withdraw", nil, http.StatusOK, nil)
	tc.do(http.MethodPut, path, map[string]any{"items": []map[string]any{itemIn("主臥", lines[0])}}, http.StatusOK, nil)
	tc.do(http.MethodPost, path+"/send", nil, http.StatusOK, &quote)
	if quote.ResentAt == nil {
		t.Fatal("a changed room is content the client sees")
	}
}

func TestCrewLinkShowsTheSpaceOfEachItem(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	client := tc.anonymous()
	caseID := tc.newCase("空間給師傅")
	tc.confirmedQuoteVersion(caseID, roomLines()...)
	token := tc.crewLink(caseID, "油漆")
	var view shareView
	client.do(http.MethodGet, "/api/share/"+token, nil, http.StatusOK, &view)
	items := view.Crew.Work.Items
	if len(items) != 2 || items[0].Space != "主臥" || items[1].Space != "客廳" {
		t.Fatalf("crew items = %+v", items)
	}
	client.do(http.MethodPost, "/api/share/"+token+"/done", map[string]any{"name": "李師傅", "unfinishedItemKeys": []string{items[0].Key}}, http.StatusOK, &view)
	if left := view.Crew.Unfinished; len(left) != 1 || left[0].Space != "主臥" {
		t.Fatalf("unfinished = %+v", left)
	}
	if _, body := client.fetch("/api/share/" + token); bytes.Contains(body, []byte("15240")) || bytes.Contains(body, []byte("unitPrice")) {
		t.Error("crew link shows an amount")
	}
}
