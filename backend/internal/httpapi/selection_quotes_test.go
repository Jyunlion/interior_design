package httpapi

import (
	"fmt"
	"net/http"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
	"github.com/Jyunlion/interior_design/backend/internal/store"
)

type quotedCase struct {
	selectionCase
	quote store.Quote
}

func newQuotedCase(t *testing.T) quotedCase {
	t.Helper()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("王宅")
	var link shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/selections-link", caseID), nil, http.StatusOK, &link)
	qc := quotedCase{selectionCase: selectionCase{testClient: tc, caseID: caseID, link: link.Token}}
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/quotes", caseID), nil, http.StatusCreated, &qc.quote)
	return qc
}

func floorLine() domain.LineItem {
	return domain.LineItem{Trade: "木作", Space: "客廳", Name: "超耐磨地板", Unit: "坪", QuantityMilli: 10000, UnitPrice: 4000, BrandModel: "超耐磨"}
}

func differenceLine(selection store.Selection) domain.LineItem {
	return domain.LineItem{Trade: "木作", Space: "客廳", Name: "地板 選材價差", Unit: "式", QuantityMilli: 1000, UnitPrice: *selection.PriceDelta, BrandModel: selection.Spec, SelectionID: selection.ID, SelectionDelta: *selection.PriceDelta}
}

func (qc *quotedCase) save(wantStatus int, items ...domain.LineItem) {
	qc.t.Helper()
	path := fmt.Sprintf("/api/quotes/%d", qc.quote.ID)
	if wantStatus != http.StatusOK {
		qc.do(http.MethodPut, path, map[string]any{"items": items}, wantStatus, nil)
		return
	}
	qc.do(http.MethodPut, path, map[string]any{"items": items}, wantStatus, &qc.quote)
}

func (qc *quotedCase) picked(spec string, amount int64) store.Selection {
	qc.t.Helper()
	added := qc.addSelection(qc.caseID, store.SelectionInput{Location: "客廳", Item: "地板", Spec: spec, Trade: "木作", PriceDelta: delta(amount)})
	qc.answer(http.StatusOK, confirmRequest{Choices: []int64{added.ID}})
	return qc.selections()[added.ID]
}

func TestSelectionPriceInAnUnsignedQuoteIsNeverBilledAgain(t *testing.T) {
	t.Parallel()
	qc := newQuotedCase(t)
	oak := qc.picked("海島型", 12000)
	if oak.Quoted != nil || oak.LeftQuote {
		t.Fatalf("not in the quote yet: %+v", oak)
	}
	qc.save(http.StatusOK, floorLine(), differenceLine(oak))
	quoted := qc.selections()[oak.ID]
	if quoted.Quoted == nil || quoted.Quoted.QuoteID != qc.quote.ID || quoted.Quoted.Delta != 12000 || !quoted.Quoted.OwnLine || !quoted.PriceSettled {
		t.Fatalf("quoted = %+v settled %v", quoted.Quoted, quoted.PriceSettled)
	}
	qc.toChangeOrder(http.StatusConflict, oak.ID)
	qc.do(http.MethodPut, fmt.Sprintf("/api/cases/%d/selection-price-settled", qc.caseID), store.SelectionPriceSettledInput{SelectionIDs: []int64{oak.ID}}, http.StatusConflict, nil)
	qc.save(http.StatusBadRequest, floorLine(), differenceLine(oak), differenceLine(oak))

	qc.save(http.StatusOK, floorLine())
	if left := qc.selections()[oak.ID]; left.Quoted != nil || !left.LeftQuote || left.PriceSettled {
		t.Fatalf("after its line is removed: %+v left %v settled %v", left.Quoted, left.LeftQuote, left.PriceSettled)
	}

	qc.save(http.StatusOK, floorLine(), differenceLine(oak))
	var sent, next store.Quote
	qc.do(http.MethodPost, fmt.Sprintf("/api/quotes/%d/send", qc.quote.ID), nil, http.StatusOK, &sent)
	view := qc.anonymous().shareView(sent.ShareToken)
	for _, item := range view.Quote.Items {
		if item.SelectionID != 0 || item.SelectionDelta != 0 || item.SelectionUnitDelta != 0 || item.SelectionSpecBefore != "" {
			t.Fatalf("the client must not get the link to the selection: %+v", item)
		}
	}
	qc.do(http.MethodPost, fmt.Sprintf("/api/quotes/%d/next-version", sent.ID), nil, http.StatusCreated, &next)
	if moved := qc.selections()[oak.ID].Quoted; moved == nil || moved.QuoteID != next.ID || moved.Version != 2 {
		t.Fatalf("the next version keeps the link: %+v", moved)
	}
	qc.quote = next
	qc.save(http.StatusOK, floorLine())
	qc.do(http.MethodDelete, fmt.Sprintf("/api/quotes/%d", next.ID), nil, http.StatusOK, nil)
	if back := qc.selections()[oak.ID]; back.Quoted == nil || back.Quoted.QuoteID != sent.ID || !back.PriceSettled {
		t.Fatalf("dropping the new version brings the old line back: %+v", back)
	}
	qc.anonymous().do(http.MethodPost, "/api/share/"+sent.ShareToken+"/confirm", confirmRequest{Name: "陳小姐"}, http.StatusOK, nil)
	if signed := qc.selections()[oak.ID]; signed.Quoted == nil || !signed.Quoted.Signed {
		t.Fatalf("signed = %+v", signed.Quoted)
	}
	qc.toChangeOrder(http.StatusConflict, oak.ID)
}

func TestAnotherChoiceTakesOverTheQuoteLine(t *testing.T) {
	t.Parallel()
	qc := newQuotedCase(t)
	oak := qc.picked("海島型", 12000)
	floor := floorLine()
	floor.UnitPrice, floor.BrandModel, floor.SelectionID, floor.SelectionDelta, floor.SelectionUnitDelta, floor.SelectionSpecBefore = 5200, "海島型", oak.ID, 12000, 1200, "超耐磨"
	qc.save(http.StatusOK, floor)

	walnut := qc.picked("胡桃木", 20000)
	if walnut.Quoted != nil || walnut.PriceCovered != 12000 || qc.selections()[oak.ID].Quoted == nil {
		t.Fatalf("the old choice stays in the quote until it is updated: %+v", walnut)
	}
	floor.UnitPrice, floor.BrandModel, floor.SelectionID, floor.SelectionDelta, floor.SelectionUnitDelta = 6000, "胡桃木", walnut.ID, 20000, 2000
	qc.save(http.StatusOK, floor)
	after := qc.selections()
	if after[oak.ID].PriceSettled || after[oak.ID].Quoted != nil || after[walnut.ID].PriceCovered != 0 || !after[walnut.ID].PriceSettled || after[walnut.ID].Quoted.OwnLine {
		t.Fatalf("after updating: old %+v new %+v", after[oak.ID], after[walnut.ID])
	}
	stale := differenceLine(oak)
	qc.save(http.StatusConflict, floor, stale)
}

func TestSignedQuotesTakeNoSelectionPrice(t *testing.T) {
	t.Parallel()
	sc := newSelectionCase(t)
	picked := sc.addSelection(sc.caseID, store.SelectionInput{Location: "客廳", Item: "地板", Spec: "海島型", PriceDelta: delta(12000)})
	sc.answer(http.StatusOK, confirmRequest{Choices: []int64{picked.ID}})
	var next store.Quote
	sc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/quotes", sc.caseID), nil, http.StatusCreated, &next)
	sc.do(http.MethodPut, fmt.Sprintf("/api/quotes/%d", next.ID), map[string]any{"items": []domain.LineItem{floorLine(), differenceLine(picked)}}, http.StatusConflict, nil)
	if order := sc.toChangeOrder(http.StatusOK, picked.ID); order.Total == 0 {
		t.Fatalf("the change order stays the way after signing: %+v", order)
	}
}

func TestOnlySentSelectionsCountAsAsked(t *testing.T) {
	t.Parallel()
	qc := newQuotedCase(t)
	add := func(item, spec string) int64 {
		return qc.addSelection(qc.caseID, store.SelectionInput{Location: "客廳", Item: item, Spec: spec}).ID
	}
	oak, walnut, paint := add("地板", "海島型"), add("地板", "胡桃木"), add("油漆", "米白")
	unasked := func() [3]bool {
		listed := qc.selections()
		return [3]bool{listed[oak].Unasked, listed[walnut].Unasked, listed[paint].Unasked}
	}
	if got := unasked(); got != [3]bool{true, true, true} {
		t.Fatalf("before sending = %v", got)
	}
	qc.do(http.MethodPost, fmt.Sprintf("/api/selections/%d/asked", oak), nil, http.StatusNoContent, nil)
	if got := unasked(); got != [3]bool{false, false, true} {
		t.Fatalf("after sending one item = %v", got)
	}
	qc.do(http.MethodPost, "/api/share-links/"+qc.link+"/sent", nil, http.StatusNoContent, nil)
	if got := unasked(); got != [3]bool{} {
		t.Fatalf("after sending everything = %v", got)
	}
	if view := qc.anonymous().shareView(qc.link); view.Selections[0].Unasked {
		t.Fatal("the client must not see whether an item was sent")
	}
}

func TestOnlyTheCandidatesOfATripCountAsAsked(t *testing.T) {
	t.Parallel()
	qc := newQuotedCase(t)
	add := func(item, spec string) int64 {
		return qc.addSelection(qc.caseID, store.SelectionInput{Location: "客廳", Item: item, Spec: spec}).ID
	}
	oak, walnut, paint, lamp := add("地板", "海島型"), add("地板", "胡桃木"), add("油漆", "米白"), add("燈具", "嵌燈")
	path := fmt.Sprintf("/api/cases/%d/selections-asked", qc.caseID)
	qc.do(http.MethodPost, path, store.SelectionsAskedInput{SelectionIDs: []int64{oak, paint}}, http.StatusNoContent, nil)
	listed := qc.selections()
	if got := [4]bool{listed[oak].Unasked, listed[walnut].Unasked, listed[paint].Unasked, listed[lamp].Unasked}; got != [4]bool{false, false, false, true} {
		t.Fatalf("unasked = %v", got)
	}
	qc.do(http.MethodPost, path, store.SelectionsAskedInput{}, http.StatusBadRequest, nil)
	other := qc.newCase("別案")
	qc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/selections-asked", other), store.SelectionsAskedInput{SelectionIDs: []int64{lamp}}, http.StatusNoContent, nil)
	if !qc.selections()[lamp].Unasked {
		t.Fatal("another case marked it")
	}
	qc.do(http.MethodPost, "/api/cases/999999/selections-asked", store.SelectionsAskedInput{SelectionIDs: []int64{lamp}}, http.StatusNotFound, nil)
	qc.anonymous().do(http.MethodPost, path, store.SelectionsAskedInput{SelectionIDs: []int64{lamp}}, http.StatusUnauthorized, nil)
}
