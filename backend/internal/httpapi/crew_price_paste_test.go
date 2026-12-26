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

func (tc *testClient) pastePrice(caseID int64, input store.CrewPricePasteInput, want int) []store.CrewPriceRequest {
	tc.t.Helper()
	path := fmt.Sprintf("/api/cases/%d/crew-prices/paste", caseID)
	if want != http.StatusOK {
		tc.do(http.MethodPost, path, input, want, nil)
		return nil
	}
	var prices store.CaseCrewPrices
	tc.do(http.MethodPost, path, input, want, &prices)
	return prices.Requests
}

func pastedPrice(crewContactID int64, lines ...store.CrewPricePastedLine) store.CrewPricePasteInput {
	withMaterials := false
	return store.CrewPricePasteInput{Trade: "水電", CrewContactID: crewContactID, Mode: domain.CrewPricePerUnit, WithMaterials: &withMaterials, SourceText: "插座 12個 @350\n開關另計", Remark: "開關另計", Lines: lines}
}

func pastedLine(name string, quantityMilli, unitPrice int64) store.CrewPricePastedLine {
	return store.CrewPricePastedLine{Name: name, Unit: "個", QuantityMilli: quantityMilli, UnitPrice: unitPrice}
}

func TestPastedCrewPriceStartsItsOwnComparison(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("王宅")
	first, _ := tc.twoCrews()
	socket := pastedLine("插座", 10_000, 350)
	socket.PricedQuantityMilli = 12_000
	requests := tc.pastePrice(caseID, pastedPrice(first.ID, socket, pastedLine("開關", 8000, 0)), http.StatusOK)
	quote := requests[0].Quotes[0]
	if len(requests[0].Lines) != 2 || quote.CrewName != "阿明" || quote.ShareToken != "" || !quote.Pasted || quote.Unseen || quote.SourceText != "插座 12個 @350\n開關另計" {
		t.Fatalf("pasted quote = %+v", quote)
	}
	if quote.Result.Total != 3500 || quote.Result.Unpriced != 1 || quote.Result.Lines[0].PricedQuantityMilli != 12_000 || quote.Answer.Remark != "開關另計" {
		t.Fatalf("pasted result = %+v", quote.Result)
	}
	if summary := tc.listedCases()[caseID]; summary.CrewPricesBack != 0 {
		t.Fatalf("home announces a price the designer pasted: %d", summary.CrewPricesBack)
	}
	tc.do(http.MethodPost, fmt.Sprintf("/api/crew-price-quotes/%d/use", quote.ID), store.CrewPriceUseInput{Revision: quote.Revision, Used: true}, http.StatusOK, nil)
	if used := tc.crewPrices(caseID)[0].Quotes[0]; !used.Used || used.UsedTotal != 3500 {
		t.Fatalf("used pasted quote = %+v", used)
	}
}

func TestPastedCrewPriceJoinsTheLinkedOnes(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("王宅")
	first, second := tc.twoCrews()
	request := tc.askPrices(caseID, "水電", []int64{first.ID}, priceLine("插座", "個", 10_000))
	token := request.Quotes[0].ShareToken
	tc.replyPrice(token, unitPrices(true, 400), http.StatusOK)

	paste := pastedPrice(second.ID, store.CrewPricePastedLine{LineID: 1, UnitPrice: 350}, pastedLine("網路線", 3000, 900))
	paste.RequestID = request.ID
	requests := tc.pastePrice(caseID, paste, http.StatusOK)
	if len(requests) != 1 || len(requests[0].Lines) != 2 || requests[0].Lines[1].ID != 2 || len(requests[0].Quotes) != 2 {
		t.Fatalf("comparison after the paste = %+v", requests)
	}
	linked, pasted := requests[0].Quotes[0], requests[0].Quotes[1]
	if linked.Result.Total != 4000 || linked.Result.Unpriced != 1 || linked.Pasted || pasted.Result.Total != 3500+2700 || pasted.Result.Unpriced != 0 {
		t.Fatalf("compared = %+v %+v", linked.Result, pasted.Result)
	}

	overLink := pastedPrice(0, store.CrewPricePastedLine{LineID: 1, UnitPrice: 380})
	overLink.RequestID, overLink.CrewName = request.ID, "阿明"
	replaced := tc.pastePrice(caseID, overLink, http.StatusOK)[0].Quotes
	if len(replaced) != 2 || !replaced[0].Pasted || replaced[0].Revision != 2 || replaced[0].Result.Total != 3800 || replaced[0].ShareToken != token {
		t.Fatalf("pasted over a linked answer = %+v", replaced[0])
	}
	if _, body := tc.anonymous().shareGet("/api/share/" + token); strings.Contains(body, "sourceText") || strings.Contains(body, "@350") {
		t.Fatalf("the crew link carries the pasted message: %s", body)
	}
	tc.replyPrice(token, unitPrices(true, 390, 1000), http.StatusOK)
	if later := tc.crewPrices(caseID)[0].Quotes[0]; later.Pasted || later.SourceText == "" || !later.Unseen {
		t.Fatalf("the crew answered after the paste = %+v", later)
	}
}

func TestPastedCrewPriceFromSomeoneOutsideTheContacts(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("王宅")
	paste := pastedPrice(0, pastedLine("插座", 1000, 350))
	paste.CrewName = "路過的師傅"
	request := tc.pastePrice(caseID, paste, http.StatusOK)[0]
	paste.RequestID, paste.Mode, paste.LumpSum = request.ID, domain.CrewPriceLumpSum, 9000
	paste.Lines = []store.CrewPricePastedLine{{LineID: 1}}
	again := tc.pastePrice(caseID, paste, http.StatusOK)[0]
	if len(again.Quotes) != 1 || again.Quotes[0].CrewName != "路過的師傅" || again.Quotes[0].Result.Total != 9000 {
		t.Fatalf("pasted twice = %+v", again.Quotes)
	}
}

func TestPastedCrewPriceIsChecked(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.anonymous().do(http.MethodPost, "/api/cases/1/crew-prices/paste", store.CrewPricePasteInput{}, http.StatusUnauthorized, nil)
	tc.login()
	caseID, otherCase := tc.newCase("王宅"), tc.newCase("李宅")
	first, _ := tc.twoCrews()
	request := tc.askPrices(caseID, "水電", []int64{first.ID}, priceLine("插座", "個", 1000))
	good := pastedPrice(first.ID, pastedLine("插座", 1000, 350))
	change := func(edit func(input *store.CrewPricePasteInput)) store.CrewPricePasteInput {
		changed := good
		changed.Lines = slices.Clone(good.Lines)
		edit(&changed)
		return changed
	}
	for name, input := range map[string]store.CrewPricePasteInput{
		"no source":           change(func(input *store.CrewPricePasteInput) { input.SourceText = " " }),
		"too long":            change(func(input *store.CrewPricePasteInput) { input.SourceText = strings.Repeat("長", 5001) }),
		"no crew":             change(func(input *store.CrewPricePasteInput) { input.CrewContactID = 0 }),
		"no lines":            change(func(input *store.CrewPricePasteInput) { input.Lines = nil }),
		"no price":            change(func(input *store.CrewPricePasteInput) { input.Lines[0].UnitPrice = 0 }),
		"negative price":      change(func(input *store.CrewPricePasteInput) { input.Lines[0].UnitPrice = -1 }),
		"materials not said":  change(func(input *store.CrewPricePasteInput) { input.WithMaterials = nil }),
		"another trade":       change(func(input *store.CrewPricePasteInput) { input.RequestID, input.Trade = request.ID, "木作" }),
		"unknown line":        change(func(input *store.CrewPricePasteInput) { input.RequestID, input.Lines[0].LineID = request.ID, 9 }),
		"a negative quantity": change(func(input *store.CrewPricePasteInput) { input.Lines[0].PricedQuantityMilli = -1 }),
	} {
		t.Run(name, func(t *testing.T) { tc.pastePrice(caseID, input, http.StatusBadRequest) })
	}
	tc.pastePrice(otherCase, change(func(input *store.CrewPricePasteInput) { input.RequestID = request.ID }), http.StatusNotFound)
	if requests := tc.crewPrices(caseID); len(requests) != 1 || len(requests[0].Lines) != 1 || requests[0].Quotes[0].Result != nil {
		t.Fatalf("a refused paste left something behind: %+v", requests)
	}
}
