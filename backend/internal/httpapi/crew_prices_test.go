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

func priceLine(name, unit string, quantityMilli int64) store.CrewPriceLineInput {
	return store.CrewPriceLineInput{Name: name, Unit: unit, QuantityMilli: quantityMilli}
}

func (tc *testClient) askPrices(caseID int64, trade string, contactIDs []int64, lines ...store.CrewPriceLineInput) store.CrewPriceRequest {
	tc.t.Helper()
	var prices store.CaseCrewPrices
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/crew-prices", caseID), store.CrewPriceAskInput{Trade: trade, Location: "台北市信義區・5樓", Lines: lines, CrewContactIDs: contactIDs}, http.StatusOK, &prices)
	return prices.Requests[0]
}

func (tc *testClient) crewPrices(caseID int64) []store.CrewPriceRequest {
	tc.t.Helper()
	var prices store.CaseCrewPrices
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/crew-prices", caseID), nil, http.StatusOK, &prices)
	return prices.Requests
}

func unitPrices(withMaterials bool, prices ...int64) store.CrewPriceReplyInput {
	reply := store.CrewPriceReplyInput{Mode: domain.CrewPricePerUnit, WithMaterials: &withMaterials, Submit: true}
	for index, price := range prices {
		reply.Lines = append(reply.Lines, store.CrewLinePriceInput{LineID: index + 1, UnitPrice: price})
	}
	return reply
}

func (tc *testClient) replyPrice(token string, reply store.CrewPriceReplyInput, want int) shareView {
	tc.t.Helper()
	client := tc.anonymous()
	if reply.Seen == nil {
		reply.Seen = []string{client.shareView(token).Fingerprint}
	}
	var view shareView
	if want != http.StatusOK {
		client.do(http.MethodPost, "/api/share/"+token+"/crew-price", reply, want, nil)
		return view
	}
	client.do(http.MethodPost, "/api/share/"+token+"/crew-price", reply, want, &view)
	return view
}

func (tc *testClient) twoCrews() (store.CrewContact, store.CrewContact) {
	tc.t.Helper()
	return tc.newContact(store.CrewContactInput{Name: "阿明", Trades: []string{"水電"}}), tc.newContact(store.CrewContactInput{Name: "阿土", Trades: []string{"水電"}})
}

func TestCrewPriceRequestFromAskToUse(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.anonymous().do(http.MethodGet, "/api/cases/1/crew-prices", nil, http.StatusUnauthorized, nil)
	tc.login()
	caseID := tc.newCase("王宅")
	first, second := tc.twoCrews()
	request := tc.askPrices(caseID, "水電", []int64{first.ID, second.ID, first.ID}, priceLine("插座", "個", 12_000), priceLine("燈具出線", "個", 8_500))
	if len(request.Quotes) != 2 || request.Quotes[0].ShareToken == "" || request.Quotes[0].ShareToken == request.Quotes[1].ShareToken {
		t.Fatalf("asked crews = %+v", request.Quotes)
	}
	mine, theirs := request.Quotes[0], request.Quotes[1]

	partial := unitPrices(true, 450)
	partial.Submit, partial.WithMaterials = false, nil
	if view := tc.replyPrice(mine.ShareToken, partial, http.StatusOK); !view.CrewPrice.Unsent || view.CrewPrice.Answer.Lines[0].UnitPrice != 450 {
		t.Fatalf("saved draft = %+v", view.CrewPrice)
	}
	if saved := tc.crewPrices(caseID)[0].Quotes[0]; saved.Answer != nil || saved.Unseen || tc.listedCases()[caseID].CrewPricesBack != 0 {
		t.Fatalf("a draft reached the designer: %+v", saved)
	}

	tc.replyPrice(mine.ShareToken, unitPrices(true, 450), http.StatusOK)
	tc.replyPrice(theirs.ShareToken, unitPrices(false, 400, 333), http.StatusOK)
	quotes := tc.crewPrices(caseID)[0].Quotes
	if quotes[0].Result.Total != 5400 || quotes[0].Result.Unpriced != 1 || quotes[1].Result.Total != 4800+2831 || quotes[1].Result.Unpriced != 0 || !quotes[1].Unseen {
		t.Fatalf("results = %+v %+v", quotes[0].Result, quotes[1].Result)
	}
	if summary := tc.listedCases()[caseID]; summary.CrewPricesBack != 2 {
		t.Fatalf("home count = %d, want 2", summary.CrewPricesBack)
	}
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/crew-prices/seen", caseID), store.CrewPriceSeenInput{Quotes: []store.CrewPriceSeen{{ID: mine.ID, Revision: 1}, {ID: theirs.ID, Revision: 1}}}, http.StatusOK, nil)
	if summary := tc.listedCases()[caseID]; summary.CrewPricesBack != 0 {
		t.Fatalf("home count after seeing = %d", summary.CrewPricesBack)
	}

	use := func(id int64, revision int, used bool, want int) {
		t.Helper()
		tc.do(http.MethodPost, fmt.Sprintf("/api/crew-price-quotes/%d/use", id), store.CrewPriceUseInput{Revision: revision, Used: used}, want, nil)
	}
	use(mine.ID, 1, true, http.StatusOK)
	use(theirs.ID, 1, true, http.StatusOK)
	quotes = tc.crewPrices(caseID)[0].Quotes
	if quotes[0].Used || !quotes[1].Used || quotes[1].ChangedAfterUse || quotes[1].UsedTotal != 7631 {
		t.Fatalf("used quotes = %+v", quotes)
	}
	if view := tc.anonymous().shareView(theirs.ShareToken); !view.CrewPrice.Used {
		t.Fatal("the crew must see that the price is in use")
	}

	tc.replyPrice(theirs.ShareToken, unitPrices(false, 400, 333), http.StatusOK)
	if same := tc.crewPrices(caseID)[0].Quotes[1]; same.ChangedAfterUse || same.Unseen {
		t.Fatalf("sending the same price again counted as a change: %+v", same)
	}
	tc.replyPrice(theirs.ShareToken, unitPrices(false, 420, 333), http.StatusOK)
	if changed := tc.crewPrices(caseID)[0].Quotes[1]; !changed.ChangedAfterUse || !changed.Unseen || changed.UsedTotal != 7631 || changed.Result.Total != 5040+2831 {
		t.Fatalf("changed after use = %+v", changed)
	}
	use(theirs.ID, 1, true, http.StatusConflict)
	use(theirs.ID, 2, false, http.StatusOK)
	if undone := tc.crewPrices(caseID)[0].Quotes[1]; undone.Used {
		t.Fatalf("undone use = %+v", undone)
	}
}

func TestCrewPricePageHidesClientAndOtherCrews(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	var c store.CaseWithSummary
	tc.do(http.MethodPost, "/api/cases", map[string]any{"name": "王美麗宅", "clientName": "王美麗", "clientPhone": "0912345678", "address": "台北市信義區松仁路100號5樓"}, http.StatusCreated, &c)
	first, second := tc.twoCrews()
	path := fmt.Sprintf("/api/cases/%d/crew-prices", c.ID)
	var prices store.CaseCrewPrices
	tc.do(http.MethodGet, path, nil, http.StatusOK, &prices)
	if prices.Location != "台北市信義區・5樓" {
		t.Fatalf("suggested location = %q", prices.Location)
	}
	ask := store.CrewPriceAskInput{Trade: "水電", Location: prices.Location, Note: "下週要報價", Lines: []store.CrewPriceLineInput{priceLine("插座", "個", 1000)}, CrewContactIDs: []int64{first.ID, second.ID}}
	for _, leak := range []string{"王美麗家", "電話 0912-345-678", "松仁路100號"} {
		revealing := ask
		revealing.Note = leak
		tc.do(http.MethodPost, path, revealing, http.StatusBadRequest, nil)
	}
	tc.do(http.MethodPost, path, ask, http.StatusOK, &prices)
	quotes := prices.Requests[0].Quotes
	tc.replyPrice(quotes[1].ShareToken, unitPrices(true, 98765), http.StatusOK)
	_, body := tc.anonymous().shareGet("/api/share/" + quotes[0].ShareToken)
	for _, hidden := range []string{"王美麗", "0912345678", "松仁路", "阿土", "98765", quotes[1].ShareToken} {
		if strings.Contains(body, hidden) {
			t.Errorf("the crew page shows %q: %s", hidden, body)
		}
	}
	if !strings.Contains(body, "下週要報價") || !strings.Contains(body, "台北市信義區・5樓") {
		t.Errorf("the crew page misses the request: %s", body)
	}
	tc.anonymous().do(http.MethodPost, "/api/share/"+quotes[0].ShareToken+"/confirm", map[string]string{"name": "阿明"}, http.StatusBadRequest, nil)
	tc.anonymous().do(http.MethodPost, "/api/share/"+tc.progressToken(c.ID)+"/crew-price", unitPrices(true, 1), http.StatusBadRequest, nil)
}

func TestCrewPriceQuantityChangeReachesBothSides(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("王宅")
	first, second := tc.twoCrews()
	request := tc.askPrices(caseID, "水電", []int64{first.ID, second.ID}, priceLine("插座", "個", 10_000), priceLine("配管", "式", 1000))
	tc.replyPrice(request.Quotes[0].ShareToken, unitPrices(true, 500, 20000), http.StatusOK)
	lump := unitPrices(true)
	lump.Mode, lump.LumpSum = domain.CrewPriceLumpSum, 24000
	tc.replyPrice(request.Quotes[1].ShareToken, lump, http.StatusOK)
	stale := []string{tc.anonymous().shareView(request.Quotes[0].ShareToken).Fingerprint}

	path := fmt.Sprintf("/api/crew-price-requests/%d/quantities", request.ID)
	tc.do(http.MethodPut, path, store.CrewPriceQuantitiesInput{Lines: []store.CrewPriceQuantity{{ID: 9, Unit: "個", QuantityMilli: 1}}}, http.StatusBadRequest, nil)
	tc.do(http.MethodPut, path, store.CrewPriceQuantitiesInput{Lines: []store.CrewPriceQuantity{{ID: 1, Unit: "個", QuantityMilli: 14_000}, {ID: 2, Unit: "米", QuantityMilli: 30_000}}}, http.StatusOK, nil)
	quotes := tc.crewPrices(caseID)[0].Quotes
	if quotes[0].Result.Total != 7000 || quotes[0].Result.Lines[1].State != domain.CrewLineUnitChanged || !quotes[0].Result.Lines[0].QuantityChanged || !quotes[1].Result.Outdated {
		t.Fatalf("results after the change = %+v %+v", quotes[0].Result, quotes[1].Result)
	}
	if line := tc.anonymous().shareView(request.Quotes[0].ShareToken).CrewPrice.Lines[0]; line.QuantityMilli != 14_000 || line.AskedQuantityMilli != 10_000 {
		t.Fatalf("crew sees %+v", line)
	}
	reply := unitPrices(true, 480, 700)
	reply.Seen = stale
	tc.replyPrice(request.Quotes[0].ShareToken, reply, http.StatusConflict)
	reply.Seen = nil
	tc.replyPrice(request.Quotes[0].ShareToken, reply, http.StatusOK)
	if again := tc.crewPrices(caseID)[0].Quotes[0]; again.Result.Total != 6720+21000 || again.Result.Unpriced != 0 || again.Revision != 2 {
		t.Fatalf("answer for the new quantity = %+v", again)
	}
}

func TestCrewPriceLinksStopAndRenew(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("王宅")
	first, second := tc.twoCrews()
	request := tc.askPrices(caseID, "水電", []int64{first.ID}, priceLine("插座", "個", 1000))
	token := request.Quotes[0].ShareToken
	tc.do(http.MethodDelete, "/api/share-links/"+token, nil, http.StatusNoContent, nil)
	tc.anonymous().do(http.MethodGet, "/api/share/"+token, nil, http.StatusNotFound, nil)
	tc.anonymous().do(http.MethodPost, "/api/share/"+token+"/crew-price", unitPrices(true, 5), http.StatusNotFound, nil)
	if stopped := tc.crewPrices(caseID)[0].Quotes[0]; stopped.ShareToken != "" {
		t.Fatalf("stopped link still listed: %+v", stopped)
	}
	tc.do(http.MethodPost, fmt.Sprintf("/api/crew-price-quotes/%d/link", request.Quotes[0].ID), nil, http.StatusOK, nil)
	renewed := tc.crewPrices(caseID)[0].Quotes[0].ShareToken
	if renewed == "" || renewed == token {
		t.Fatalf("renewed link = %q", renewed)
	}
	tc.do(http.MethodPost, fmt.Sprintf("/api/crew-price-requests/%d/crews", request.ID), store.CrewPriceCrewsInput{CrewContactIDs: []int64{second.ID}}, http.StatusOK, nil)
	quotes := tc.crewPrices(caseID)[0].Quotes
	if len(quotes) != 2 {
		t.Fatalf("crews after asking one more = %+v", quotes)
	}
	tc.do(http.MethodDelete, fmt.Sprintf("/api/crew-contacts/%d", second.ID), nil, http.StatusNoContent, nil)
	if kept := tc.crewPrices(caseID)[0].Quotes[1]; kept.CrewName != "阿土" || kept.CrewContactID != 0 {
		t.Fatalf("quote of a deleted contact = %+v", kept)
	}
	tc.do(http.MethodDelete, fmt.Sprintf("/api/crew-price-requests/%d", request.ID), nil, http.StatusOK, nil)
	tc.anonymous().do(http.MethodGet, "/api/share/"+renewed, nil, http.StatusNotFound, nil)
	if left := tc.crewPrices(caseID); len(left) != 0 {
		t.Fatalf("requests after deleting = %+v", left)
	}
}

func TestCrewPriceRefusesBadAnswers(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("王宅")
	first, _ := tc.twoCrews()
	token := tc.askPrices(caseID, "水電", []int64{first.ID}, priceLine("插座", "個", 1000), priceLine("配管", "式", 1000)).Quotes[0].ShareToken
	change := func(edit func(*store.CrewPriceReplyInput)) store.CrewPriceReplyInput {
		reply := unitPrices(true, 100, 200)
		edit(&reply)
		return reply
	}
	for name, reply := range map[string]store.CrewPriceReplyInput{
		"no price":          unitPrices(true),
		"materials unknown": change(func(r *store.CrewPriceReplyInput) { r.WithMaterials = nil }),
		"negative":          change(func(r *store.CrewPriceReplyInput) { r.Lines[0].UnitPrice = -1 }),
		"huge":              change(func(r *store.CrewPriceReplyInput) { r.Lines[0].UnitPrice = 100_000_001 }),
		"unknown line":      change(func(r *store.CrewPriceReplyInput) { r.Lines[0].LineID = 7 }),
		"unknown mode":      change(func(r *store.CrewPriceReplyInput) { r.Mode = "each" }),
		"empty lump":        change(func(r *store.CrewPriceReplyInput) { r.Mode = domain.CrewPriceLumpSum }),
		"past date":         change(func(r *store.CrewPriceReplyInput) { r.ValidUntil = "2020-01-01" }),
		"bad date":          change(func(r *store.CrewPriceReplyInput) { r.ValidUntil = "tomorrow" }),
	} {
		t.Run(name, func(t *testing.T) { tc.replyPrice(token, reply, http.StatusBadRequest) })
	}
	declined := change(func(r *store.CrewPriceReplyInput) { r.Lines[0].Declined, r.Lines[1].Declined = true, true })
	tc.replyPrice(token, declined, http.StatusOK)
	if answer := tc.crewPrices(caseID)[0].Quotes[0]; answer.Result.Total != 0 || answer.Result.Unpriced != 2 || answer.Result.Lines[0].State != domain.CrewLineDeclined {
		t.Fatalf("declined everything = %+v", answer.Result)
	}
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/crew-prices", caseID), store.CrewPriceAskInput{Trade: "水電", Lines: []store.CrewPriceLineInput{priceLine("插座", "個", 0)}, CrewContactIDs: []int64{first.ID}}, http.StatusBadRequest, nil)
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/crew-prices", caseID), store.CrewPriceAskInput{Trade: "水電", Lines: []store.CrewPriceLineInput{priceLine("插座", "個", 1)}}, http.StatusBadRequest, nil)
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/crew-prices", caseID), store.CrewPriceAskInput{Trade: "水電", Lines: slices.Repeat([]store.CrewPriceLineInput{priceLine("插座", "個", 1)}, 61), CrewContactIDs: []int64{first.ID}}, http.StatusBadRequest, nil)
}

func TestUsedCrewPriceSuggestsAgreedPay(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("王宅")
	first, _ := tc.twoCrews()
	quote := tc.askPrices(caseID, "水電", []int64{first.ID}, priceLine("插座", "個", 10_000)).Quotes[0]
	tc.replyPrice(quote.ShareToken, unitPrices(true, 500), http.StatusOK)
	last := func(trade string) *store.CrewLastPay {
		var response struct {
			Last *store.CrewLastPay `json:"last"`
		}
		tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/crew-last-pay?crewName=阿明&trade=%s", caseID, trade), nil, http.StatusOK, &response)
		return response.Last
	}
	if got := last("水電"); got != nil {
		t.Fatalf("an unused price is suggested: %+v", got)
	}
	tc.do(http.MethodPost, fmt.Sprintf("/api/crew-price-quotes/%d/use", quote.ID), store.CrewPriceUseInput{Revision: 1, Used: true}, http.StatusOK, nil)
	if got := last("水電工程"); got == nil || got.Amount != 5000 || !got.FromPriceQuote || got.CaseID != caseID {
		t.Fatalf("suggested pay = %+v", got)
	}
	if got := last("木作"); got != nil {
		t.Fatalf("another trade got the price: %+v", got)
	}
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/schedule", caseID), map[string]any{"trade": "水電", "crewName": "阿明", "startsOn": "2026-12-01", "agreedPay": 4800}, http.StatusCreated, nil)
	if got := last("水電"); got == nil || got.Amount != 4800 || got.FromPriceQuote {
		t.Fatalf("agreed pay of this case comes first: %+v", got)
	}
}
