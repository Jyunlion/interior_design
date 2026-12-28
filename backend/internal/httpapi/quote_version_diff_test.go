package httpapi

import (
	"fmt"
	"net/http"
	"strings"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func TestQuoteVersionDiffForDesignerAndClient(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	client := tc.anonymous()
	caseID := tc.newCase("比較測試")
	var first store.Quote
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/quotes", caseID), nil, http.StatusCreated, &first)
	costed := item("水電", "全室配線", "式", 1000, 400000)
	costed["unitCost"] = 271828
	tc.do(http.MethodPut, fmt.Sprintf("/api/quotes/%d", first.ID), map[string]any{"items": []map[string]any{costed, item("木作", "系統櫃", "式", 1000, 600000)}}, http.StatusOK, &first)
	if first.VersionDiff != nil {
		t.Fatalf("first version should have no diff, got %+v", first.VersionDiff)
	}
	tc.do(http.MethodPost, fmt.Sprintf("/api/quotes/%d/send", first.ID), nil, http.StatusOK, &first)
	client.do(http.MethodPost, "/api/share/"+first.ShareToken+"/confirm", map[string]string{"name": "陳小姐"}, http.StatusOK, nil)

	var second store.Quote
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/quotes", caseID), nil, http.StatusCreated, &second)
	raised := item("水電", "全室配線", "式", 1000, 450000)
	raised["unitCost"] = 271828
	tc.do(http.MethodPut, fmt.Sprintf("/api/quotes/%d", second.ID), map[string]any{"items": []map[string]any{raised, item("油漆", "全室乳膠漆", "坪", 30000, 800)}, "discount": 4000}, http.StatusOK, &second)
	tc.do(http.MethodPost, fmt.Sprintf("/api/quotes/%d/send", second.ID), nil, http.StatusOK, &second)

	var designer store.Quote
	tc.do(http.MethodGet, fmt.Sprintf("/api/quotes/%d", second.ID), nil, http.StatusOK, &designer)
	diff := designer.VersionDiff
	if diff == nil || diff.PreviousVersion != 1 {
		t.Fatalf("designer diff = %+v, want against version 1", diff)
	}
	if len(diff.Added) != 1 || diff.Added[0].Name != "全室乳膠漆" || len(diff.Removed) != 1 || diff.Removed[0].Name != "系統櫃" {
		t.Errorf("added/removed = %+v / %+v", diff.Added, diff.Removed)
	}
	if len(diff.Changed) != 1 || diff.Changed[0].Before.UnitPrice != 400000 || diff.Changed[0].After.UnitPrice != 450000 {
		t.Errorf("changed = %+v", diff.Changed)
	}
	if diff.DiscountBefore != 0 || diff.DiscountAfter != 4000 || diff.TotalBefore != 1000000 || diff.TotalAfter != 470000 || diff.TotalDelta != -530000 {
		t.Errorf("discount/totals = %+v", diff)
	}

	status, body := client.shareGet("/api/share/" + second.ShareToken)
	if status != http.StatusOK {
		t.Fatalf("share status %d: %s", status, body)
	}
	for _, want := range []string{`"versionDiff"`, `"previousVersion":1`, `"totalDelta":-530000`} {
		if !strings.Contains(body, want) {
			t.Errorf("client quote body lacks %s", want)
		}
	}
	for _, leak := range []string{"unitCost", "271828"} {
		if strings.Contains(body, leak) {
			t.Errorf("client quote body leaks %s", leak)
		}
	}

	var withdrawn store.Quote
	tc.do(http.MethodPost, fmt.Sprintf("/api/quotes/%d/withdraw", second.ID), nil, http.StatusOK, &withdrawn)
	if withdrawn.VersionDiff == nil || withdrawn.VersionDiff.PreviousVersion != 1 {
		t.Errorf("withdrawn draft still compares with version 1, got %+v", withdrawn.VersionDiff)
	}
}

func TestLaterVersionsStartWithTheArrangementOfTheFirst(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	placed := func(name string) map[string]any {
		line := item("木作", name, "式", 1000, 1000)
		line["space"] = "主臥"
		return line
	}
	loose := item("清潔", "細清", "式", 1000, 1000)
	for _, test := range []struct {
		versions [][]map[string]any
		want     bool
	}{
		{versions: [][]map[string]any{{placed("衣櫃"), placed("床頭"), loose}, {placed("衣櫃"), loose}, {loose}}, want: true},
		{versions: [][]map[string]any{{placed("衣櫃"), loose}, {placed("衣櫃"), placed("床頭"), loose}, {placed("衣櫃")}}},
	} {
		quote := tc.draftQuoteVersion(tc.newCase("排法"), test.versions[0]...)
		for _, items := range test.versions[1:] {
			tc.do(http.MethodPost, fmt.Sprintf("/api/quotes/%d/send", quote.ID), nil, http.StatusOK, nil)
			quote = tc.excludeFromQuote(tc.nextVersion(quote.ID).ID, []string{}, items...)
			if quote.VersionDiff.BySpace != test.want {
				t.Errorf("version %d by space = %v, want %v", quote.Version, quote.VersionDiff.BySpace, test.want)
			}
		}
	}
}
