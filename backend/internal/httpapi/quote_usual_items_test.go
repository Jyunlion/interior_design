package httpapi

import (
	"fmt"
	"net/http"
	"slices"
	"strings"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (tc *testClient) usualItems(quoteID int64) store.QuoteUsualItems {
	tc.t.Helper()
	var usual store.QuoteUsualItems
	tc.do(http.MethodGet, fmt.Sprintf("/api/quotes/%d/usual-items", quoteID), nil, http.StatusOK, &usual)
	return usual
}

func usualItemNamed(usual store.QuoteUsualItems, name string) domain.UsualItem {
	position := slices.IndexFunc(usual.Items, func(item domain.UsualItem) bool { return item.Name == name })
	if position < 0 {
		return domain.UsualItem{}
	}
	return usual.Items[position]
}

func TestUsualItemsComeFromTheLatestQuoteOfOtherCases(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	painting, cleaning := item("油漆", "乳膠漆", "坪", 1000, 1200), item("清潔", "細清", "坪", 1000, 300)
	twoVersions := tc.newCase("改過版")
	tc.confirmedQuoteVersion(twoVersions, painting, cleaning)
	tc.confirmedQuoteVersion(twoVersions, painting)
	tc.confirmedQuoteVersion(tc.newCase("有清潔"), painting, cleaning)
	tc.draftQuoteVersion(tc.newCase("還在寫"), painting, cleaning)

	draftCase := tc.newCase("新案")
	tc.confirmedQuoteVersion(draftCase, painting, cleaning)
	draft := tc.draftQuoteVersion(draftCase, painting)
	if usual := tc.usualItems(draft.ID); usual.Quotes != 2 || len(usual.Items)+len(usual.Trades) != 0 || usual.Items == nil || usual.Trades == nil {
		t.Fatalf("two other cases are not enough: %+v", usual)
	}

	sent := tc.draftQuoteVersion(tc.newCase("只傳未簽"), painting, item("清潔工程", "全室細清", "坪", 1000, 350))
	tc.do(http.MethodPost, fmt.Sprintf("/api/quotes/%d/send", sent.ID), nil, http.StatusOK, nil)
	usual := tc.usualItems(draft.ID)
	if usual.Quotes != 3 || usual.SameHouseType {
		t.Fatalf("compared with = %+v", usual)
	}
	want := domain.UsualItem{Key: "細清", Trade: "清潔工程", Name: "全室細清", Unit: "坪", Quotes: 2, LastUnitPrice: 350}
	if got := usualItemNamed(usual, "全室細清"); got != want {
		t.Fatalf("cleaning = %+v", got)
	}
	if !slices.Contains(usual.Trades, domain.UsualTrade{Key: "清潔", Trade: "清潔工程", Quotes: 2, Top: want}) {
		t.Fatalf("trades = %+v", usual.Trades)
	}
	tc.do(http.MethodGet, "/api/quotes/99999/usual-items", nil, http.StatusNotFound, nil)
}

func TestUsualItemsPreferCasesOfTheSameHouseType(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	for i := range 3 {
		tc.confirmedQuoteVersion(tc.caseFromIntake(fmt.Sprintf("老屋 %d", i), store.IntakeHouseOld, 20), item("拆除", "廢棄物清運", "車", 1000, 6000))
		tc.confirmedQuoteVersion(tc.caseFromIntake(fmt.Sprintf("新成屋 %d", i), store.IntakeHouseNew, 20), item("系統櫃", "衣櫃", "尺", 1000, 5000))
	}
	old := tc.usualItems(tc.draftQuoteVersion(tc.caseFromIntake("新客老屋", store.IntakeHouseOld, 20)).ID)
	if old.Quotes != 3 || !old.SameHouseType || len(old.Items) != 1 || old.Items[0].Quotes != 3 {
		t.Fatalf("old house = %+v", old)
	}
	unknown := tc.usualItems(tc.draftQuoteVersion(tc.newCase("不知道屋況")).ID)
	if unknown.Quotes != 6 || unknown.SameHouseType || len(unknown.Items) != 0 {
		t.Fatalf("unknown house = %+v", unknown)
	}
}

func TestUnneededItemsStayWithTheCaseAndCanBeTakenBack(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("王宅")
	first := tc.draftQuoteVersion(caseID, item("油漆", "乳膠漆", "坪", 1000, 1200))
	path := fmt.Sprintf("/api/quotes/%d/unneeded-items", first.ID)
	var marked store.UnneededItems
	tc.do(http.MethodPost, path, store.UnneededItemsInput{Keys: []string{"trade:清潔", "item:細清"}, Unneeded: true}, http.StatusOK, &marked)
	tc.do(http.MethodPost, path, store.UnneededItemsInput{Keys: []string{"trade:清潔"}, Unneeded: true}, http.StatusOK, &marked)
	if !slices.Equal(marked.Unneeded, []string{"item:細清", "trade:清潔"}) {
		t.Fatalf("marked = %+v", marked)
	}
	for _, keys := range [][]string{nil, {" "}, {strings.Repeat("長", 501)}, make([]string, 21)} {
		tc.do(http.MethodPost, path, store.UnneededItemsInput{Keys: keys, Unneeded: true}, http.StatusBadRequest, nil)
	}

	var sent store.Quote
	tc.do(http.MethodPost, fmt.Sprintf("/api/quotes/%d/send", first.ID), nil, http.StatusOK, &sent)
	tc.do(http.MethodPost, path, store.UnneededItemsInput{Keys: []string{"item:細清"}}, http.StatusConflict, nil)
	shared := map[string]any{}
	tc.anonymous().do(http.MethodGet, "/api/share/"+sent.ShareToken, nil, http.StatusOK, &shared)
	if text := fmt.Sprint(shared); strings.Contains(text, "細清") || strings.Contains(text, "unneeded") {
		t.Fatalf("client sees what the designer left out: %s", text)
	}
	tc.anonymous().do(http.MethodPost, "/api/share/"+sent.ShareToken+"/confirm", map[string]string{"name": "業主"}, http.StatusOK, nil)

	second := tc.draftQuoteVersion(caseID, item("油漆", "乳膠漆", "坪", 1000, 1200))
	if usual := tc.usualItems(second.ID); !slices.Equal(usual.Unneeded, []string{"item:細清", "trade:清潔"}) {
		t.Fatalf("next version = %+v", usual)
	}
	if other := tc.usualItems(tc.draftQuoteVersion(tc.newCase("林宅")).ID); len(other.Unneeded) != 0 {
		t.Fatalf("other case = %+v", other)
	}
	tc.do(http.MethodPost, fmt.Sprintf("/api/quotes/%d/unneeded-items", second.ID), store.UnneededItemsInput{Keys: []string{"trade:清潔"}}, http.StatusOK, &marked)
	if !slices.Equal(marked.Unneeded, []string{"item:細清"}) {
		t.Fatalf("taken back = %+v", marked)
	}
}

func TestUsualItemsQueryCountDoesNotGrowWithPastQuotes(t *testing.T) {
	t.Parallel()
	tc, counter := newQueryCountingTestClient(t)
	tc.login()
	addPast := func(count int) {
		for i := range count {
			tc.confirmedQuoteVersion(tc.newCase(fmt.Sprintf("舊案 %d", i)), item("清潔", "細清", "坪", 1000, 300))
		}
	}
	addPast(3)
	draft := tc.draftQuoteVersion(tc.newCase("新案"))
	queries := func() int64 {
		before := counter.count.Load()
		tc.usualItems(draft.ID)
		return counter.count.Load() - before
	}
	few := queries()
	addPast(6)
	if many := queries(); many != few || many > 4 {
		t.Fatalf("3 past quotes ran %d queries, 9 ran %d", few, many)
	}
}
