package httpapi

import (
	"fmt"
	"net/http"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (sc selectionCase) decide(input store.SelectionInput) store.Selection {
	sc.t.Helper()
	*sc.clock = sc.clock.Add(time.Minute)
	selection := sc.addSelection(sc.caseID, input)
	*sc.clock = sc.clock.Add(time.Minute)
	sc.answer(http.StatusOK, confirmRequest{Choices: []int64{selection.ID}})
	return selection
}

func (sc selectionCase) sendOrder(order store.ChangeOrder) store.ChangeOrder {
	sc.t.Helper()
	sc.do(http.MethodPost, fmt.Sprintf("/api/change-orders/%d/send", order.ID), nil, http.StatusOK, &order)
	return order
}

func (sc selectionCase) signOrder(order store.ChangeOrder) {
	sc.t.Helper()
	signature, _ := signaturePNG(sc.t)
	sc.anonymous().do(http.MethodPost, "/api/share/"+sc.sendOrder(order).ShareToken+"/confirm", map[string]string{"name": "陳小姐", "signature": signature}, http.StatusOK, nil)
}

func floorOf(spec string, price int64) store.SelectionInput {
	return store.SelectionInput{Location: "客廳", Item: "地板", Spec: spec, Trade: "木作", PriceDelta: delta(price)}
}

func (sc selectionCase) finalDetails() []string {
	sc.t.Helper()
	details := []string{}
	for _, space := range sc.agreedDesign(sc.progressToken(sc.caseID)).Spaces {
		for _, selection := range space.Selections {
			details = append(details, fmt.Sprintf("%s changing=%t reopened=%t", selection.Spec, selection.Changing, selection.Reopened))
		}
	}
	return details
}

func TestTheOldChoiceStaysInForceUntilTheClientConfirmsTheSwap(t *testing.T) {
	t.Parallel()
	sc := newOrderingCase(t)
	oak := sc.decide(floorOf("橡木", 0))
	link := sc.assignmentLink(sc.assign(sc.caseID, store.CrewAssignmentInput{Trade: "木作", StartsOn: "2026-12-28", EndsOn: "2026-12-30"}))
	walnut := sc.addSelection(sc.caseID, floorOf("胡桃", 0))
	sc.do(http.MethodPost, "/api/share-links/"+sc.link+"/sent", nil, http.StatusNoContent, nil)

	inForce := shareCrewSelection{Location: "客廳", Item: "地板", Spec: "橡木", PhotoIDs: []int64{}}
	held := inForce
	held.Changing = true
	assertCrewSelections(t, sc.crewSelections(link), []shareCrewSelection{held})
	if choices := sc.surfaces(sc.caseID).Choices; len(choices) != 1 || choices[0].ID != oak.ID || choices[0].Status != store.SurfaceChoiceConfirmed {
		t.Fatalf("surface choices = %+v", choices)
	}
	if listed := sc.selectionOrders().ToOrder; len(listed) != 1 || listed[0].SelectionID != oak.ID || !listed[0].Changing {
		t.Fatalf("orders = %+v", listed)
	}
	if due := sc.caseSummary().SelectionsToOrder; len(due) != 0 {
		t.Fatalf("home asks to order what the client is changing: %+v", due)
	}
	if details := sc.finalDetails(); !slices.Equal(details, []string{"橡木 changing=true reopened=false"}) {
		t.Fatalf("client sees = %v", details)
	}
	sc.toChangeOrder(http.StatusConflict, oak.ID)

	*sc.clock = sc.clock.Add(time.Minute)
	sc.answer(http.StatusOK, confirmRequest{Replies: []store.SelectionReply{{SelectionID: walnut.ID, None: true, Comment: "還是原本的好"}}})
	assertCrewSelections(t, sc.crewSelections(link), []shareCrewSelection{inForce})
	if summary := sc.caseSummary(); summary.SelectionsToRedo != 0 || summary.PendingSelections != 0 {
		t.Fatalf("summary after keeping the original = %+v", summary)
	}
	if activity := sc.latestActivity(); activity.Kind != store.ActivitySelectionsKept || activity.Title != "客廳 地板" || activity.Detail != "客廳 地板：還是原本的好" {
		t.Fatalf("activity = %+v", activity)
	}

	if sc.sharedSelection(walnut.ID).TakeBackUntil == nil || sc.sharedSelection(oak.ID).TakeBackUntil != nil {
		t.Fatal("only the latest answer can be taken back")
	}
	sc.takeBack(walnut.ID)
	if history := sc.takeBacks(); len(history) != 1 || history[0].Answer != store.SelectionDeclined || history[0].Spec != "胡桃" {
		t.Fatalf("history = %+v", history)
	}
	assertCrewSelections(t, sc.crewSelections(link), []shareCrewSelection{held})
	*sc.clock = sc.clock.Add(time.Minute)
	sc.answer(http.StatusOK, confirmRequest{Choices: []int64{walnut.ID}})
	inForce.Spec = "胡桃"
	assertCrewSelections(t, sc.crewSelections(link), []shareCrewSelection{inForce})
	if details := sc.finalDetails(); !slices.Equal(details, []string{"胡桃 changing=false reopened=false"}) {
		t.Fatalf("client sees = %v", details)
	}
}

func TestASwapBillsOnlyWhatEarlierChangeOrdersDoNotCover(t *testing.T) {
	t.Parallel()
	type line struct {
		quantityMilli, unitPrice int64
		unit                     string
	}
	bill := func(sc selectionCase, id int64) store.ChangeOrder { return sc.toChangeOrder(http.StatusOK, id) }
	signed := func(sc selectionCase, id int64) { sc.signOrder(bill(sc, id)) }
	for name, tt := range map[string]struct {
		before  int64
		covered func(selectionCase, int64)
		after   int64
		want    line
	}{
		"nothing billed yet":        {12000, func(selectionCase, int64) {}, 20000, line{1000, 20000, "式"}},
		"billed and signed":         {12000, signed, 20000, line{1000, 8000, "式"}},
		"cheaper than signed":       {12000, signed, 9000, line{-1000, 3000, "式"}},
		"back to the quoted one":    {12000, signed, 0, line{-1000, 12000, "式"}},
		"same price as signed":      {12000, signed, 12000, line{}},
		"still in a draft":          {12000, func(sc selectionCase, id int64) { bill(sc, id) }, 20000, line{1000, 8000, "式"}},
		"settled without an order":  {12000, func(sc selectionCase, id int64) { sc.settle(id) }, 15000, line{1000, 3000, "式"}},
		"refused by the client":     {12000, func(sc selectionCase, id int64) { sc.refuse(bill(sc, id)) }, 20000, line{1000, 20000, "式"}},
		"a reduction billed before": {-5000, signed, 1000, line{1000, 6000, "式"}},
	} {
		t.Run(name, func(t *testing.T) {
			t.Parallel()
			sc := newSelectionCase(t)
			first := sc.decide(floorOf("橡木", tt.before))
			tt.covered(sc, first.ID)
			second := sc.decide(floorOf("胡桃", tt.after))
			if tt.want == (line{}) {
				if toPrice := sc.caseSummary().SelectionsToPrice; toPrice != 0 {
					t.Fatalf("home asks for a change order of nothing: %d", toPrice)
				}
				sc.toChangeOrder(http.StatusConflict, second.ID)
				return
			}
			if toPrice := sc.caseSummary().SelectionsToPrice; toPrice != 1 {
				t.Fatalf("selections to price = %d", toPrice)
			}
			order := bill(sc, second.ID)
			item := order.Items[0]
			if got := (line{item.QuantityMilli, item.UnitPrice, item.Unit}); len(order.Items) != 1 || got != tt.want || item.SelectionID != second.ID {
				t.Fatalf("line = %+v, want %+v", item, tt.want)
			}
			if !strings.HasSuffix(order.Reason, "\n客廳 地板：原本 橡木，改成 胡桃") {
				t.Fatalf("reason = %q", order.Reason)
			}
		})
	}
}

func (sc selectionCase) settle(id int64) {
	sc.t.Helper()
	sc.do(http.MethodPut, fmt.Sprintf("/api/cases/%d/selection-price-settled", sc.caseID), store.SelectionPriceSettledInput{SelectionIDs: []int64{id}, Settled: true}, http.StatusOK, nil)
}

func (sc selectionCase) refuse(order store.ChangeOrder) {
	sc.t.Helper()
	sc.anonymous().do(http.MethodPost, "/api/share/"+sc.sendOrder(order).ShareToken+"/reject", map[string]string{"name": "陳小姐", "reason": "太貴"}, http.StatusOK, nil)
}

func TestTheCrewWaitsWhileThePriceOfTheReplacedChoiceIsUnsigned(t *testing.T) {
	t.Parallel()
	sc := newSelectionCase(t)
	order := sc.toChangeOrder(http.StatusOK, sc.decide(floorOf("橡木", 12000)).ID)
	sc.decide(floorOf("胡桃", 12000))
	link := sc.assignmentLink(sc.assign(sc.caseID, store.CrewAssignmentInput{Trade: "木作", StartsOn: "2026-12-23", EndsOn: "2026-12-26"}))
	shown := shareCrewSelection{Location: "客廳", Item: "地板", Spec: "胡桃", PhotoIDs: []int64{}, PriceUnsigned: true}
	assertCrewSelections(t, sc.crewSelections(link), []shareCrewSelection{shown})
	sc.signOrder(order)
	shown.PriceUnsigned = false
	assertCrewSelections(t, sc.crewSelections(link), []shareCrewSelection{shown})
}

func TestVeryLongItemNamesAreToldApartAndReplaced(t *testing.T) {
	t.Parallel()
	sc := newSelectionCase(t)
	named := func(ending, spec string) store.SelectionInput {
		input := floorOf(spec, 1000)
		input.Item = strings.Repeat("主臥更衣室與浴室交界的地板", 100) + ending
		return input
	}
	sc.decide(named("左", "橡木"))
	sc.decide(named("右", "橡木"))
	if toPrice := sc.caseSummary().SelectionsToPrice; toPrice != 2 {
		t.Fatalf("two items alike in their first letters: %d to price", toPrice)
	}
	sc.decide(named("左", "胡桃"))
	if toPrice := sc.caseSummary().SelectionsToPrice; toPrice != 2 {
		t.Fatalf("a replaced choice still counts: %d to price", toPrice)
	}
}

func TestASwapBillsByQuantityWhenItAddsUp(t *testing.T) {
	t.Parallel()
	for name, tt := range map[string]struct {
		price              int64
		quantity, eachLine int64
		unit               string
	}{
		"dearer by the ping":     {6250, 12500, 500, "坪"},
		"cheaper by the ping":    {-6250, -12500, 500, "坪"},
		"does not divide evenly": {6251, 1000, 6251, "式"},
	} {
		t.Run(name, func(t *testing.T) {
			t.Parallel()
			sc := newSelectionCase(t)
			sc.decide(floorOf("橡木", 0))
			input := floorOf("胡桃", tt.price)
			input.QuantityMilli, input.Unit = 12500, " 坪 "
			walnut := sc.decide(input)
			order := sc.toChangeOrder(http.StatusOK, walnut.ID)
			if item := order.Items[0]; item.QuantityMilli != tt.quantity || item.UnitPrice != tt.eachLine || item.Unit != tt.unit || order.Total != tt.price {
				t.Fatalf("order = %+v", order)
			}
			if shared := sc.sharedSelection(walnut.ID); shared.QuantityMilli != 0 || shared.Unit != "" || shared.PriceCovered != 0 {
				t.Fatalf("the client sees the designer's quantity: %+v", shared)
			}
			if swap := sc.swap(walnut.ID, http.StatusOK); swap.QuantityMilli != 12500 || swap.Unit != "坪" {
				t.Fatalf("the next swap starts with %+v", swap)
			}
		})
	}
	sc := newSelectionCase(t)
	for _, input := range []store.SelectionInput{{Item: "地板", Spec: "橡木", QuantityMilli: -1, Unit: "坪"}, {Item: "地板", Spec: "橡木", QuantityMilli: 1000, Unit: strings.Repeat("坪", 11)}} {
		sc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/selections", sc.caseID), input, http.StatusBadRequest, nil)
	}
}

func (sc selectionCase) swap(id int64, wantStatus int) store.SelectionSwap {
	sc.t.Helper()
	var swap store.SelectionSwap
	path := fmt.Sprintf("/api/selections/%d/swap", id)
	if wantStatus != http.StatusOK {
		sc.do(http.MethodGet, path, nil, wantStatus, nil)
		return swap
	}
	sc.do(http.MethodGet, path, nil, wantStatus, &swap)
	return swap
}

func TestASwapStartsWithTheQuotedQuantityAndTheCrewsItAffects(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("王宅")
	quote := tc.newQuote(caseID)
	line := func(space, name, unit string, quantity int64) map[string]any {
		listed := item("木作工程", name, unit, quantity, 1000)
		listed["space"] = space
		return listed
	}
	tc.do(http.MethodPut, fmt.Sprintf("/api/quotes/%d", quote.ID), map[string]any{"items": []map[string]any{
		line("客廳", "木地板 鋪設", "坪", 12500), line("主臥", "木地板 鋪設", "坪", 8000), line("客廳", "地板保護", "式", 1000),
	}}, http.StatusOK, nil)
	tc.do(http.MethodPost, fmt.Sprintf("/api/quotes/%d/send", quote.ID), nil, http.StatusOK, &quote)
	tc.confirmQuoteLink(quote.ShareToken, http.StatusOK)
	sc := selectionCase{testClient: tc, caseID: caseID}
	var link shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/selections-link", caseID), nil, http.StatusOK, &link)
	sc.link = link.Token
	seen := sc.assign(caseID, store.CrewAssignmentInput{Trade: "木作", CrewName: "阿木", StartsOn: "2027-01-05", EndsOn: "2027-01-08"})
	sc.assign(caseID, store.CrewAssignmentInput{Trade: "木作", CrewName: "還沒看過", StartsOn: "2027-02-05", EndsOn: "2027-02-08"})
	sc.assign(caseID, store.CrewAssignmentInput{Trade: "油漆", StartsOn: "2026-11-01", EndsOn: "2026-11-08"})
	sc.assign(caseID, store.CrewAssignmentInput{Trade: "木作工程", CrewName: "做一半", StartsOn: "2026-11-01", EndsOn: "2026-11-08"})
	token := sc.assignmentLink(seen)
	waiting := sc.addSelection(caseID, store.SelectionInput{Location: "客廳", Item: "地板", Spec: "橡木", Trade: "木作"})
	sc.swap(waiting.ID, http.StatusConflict)
	sc.confirmSelections(caseID)
	*sc.clock = sc.clock.Add(time.Minute)
	if crews := sc.swap(waiting.ID, http.StatusOK).Crews; len(crews) != 1 || crews[0].State != store.SwapCrewStarted {
		t.Fatalf("crews before anyone looked = %+v", crews)
	}
	sc.anonymous().shareView(token)

	swap := sc.swap(waiting.ID, http.StatusOK)
	if swap.QuantityMilli != 12500 || swap.Unit != "坪" {
		t.Fatalf("quantity = %+v", swap)
	}
	if len(swap.Crews) != 2 || swap.Crews[0].State != store.SwapCrewStarted || swap.Crews[1].CrewName != "阿木" || swap.Crews[1].State != store.SwapCrewSeen || swap.Crews[1].Token != token {
		t.Fatalf("crews = %+v", swap.Crews)
	}
}
