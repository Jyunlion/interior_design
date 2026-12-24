package httpapi

import (
	"fmt"
	"net/http"
	"strings"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (tc *testClient) casePrices(caseID int64) store.CaseCrewPrices {
	tc.t.Helper()
	var prices store.CaseCrewPrices
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/crew-prices", caseID), nil, http.StatusOK, &prices)
	return prices
}

func materialLine(name string, selectionID int64) store.CrewPriceLineInput {
	line := priceLine(name, "坪", 10_000)
	line.SelectionID = selectionID
	return line
}

func TestCrewPriceCarriesMaterialsTheClientChose(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	var c store.CaseWithSummary
	tc.do(http.MethodPost, "/api/cases", map[string]any{"name": "晨光專案", "clientName": "王美麗", "clientPhone": "0912345678", "address": "台北市信義區松仁路100號5樓"}, http.StatusCreated, &c)
	tile := tc.addSelection(c.ID, store.SelectionInput{Location: "主浴", Item: "地磚", Spec: "冠軍 HD-123 60×60", Trade: "泥作", Note: "NOTETOCLIENT", PriceDelta: delta(4_682_193)})
	waiting := tc.addSelection(c.ID, store.SelectionInput{Location: "主浴", Item: "壁磚", Spec: "WAITINGSPEC", Trade: "泥作"})
	named := tc.addSelection(c.ID, store.SelectionInput{Location: "客廳", Item: "門檻", Spec: "王美麗指定款", Trade: "泥作"})
	cased := tc.addSelection(c.ID, store.SelectionInput{Location: "玄關", Item: "門檻", Spec: "晨光專案專用", Trade: "泥作"})
	tc.confirmSelections(c.ID, tile.ID, named.ID, cased.ID)
	materials := tc.casePrices(c.ID).Materials
	if len(materials) != 1 || materials[0].SelectionID != tile.ID || materials[0].Text != "地磚：冠軍 HD-123 60×60" || materials[0].Location != "主浴" {
		t.Fatalf("materials = %+v", materials)
	}

	first, second := tc.twoCrews()
	path := fmt.Sprintf("/api/cases/%d/crew-prices", c.ID)
	for _, refused := range []int64{waiting.ID, named.ID, cased.ID, 999_999} {
		tc.do(http.MethodPost, path, store.CrewPriceAskInput{Trade: "泥作", Lines: []store.CrewPriceLineInput{materialLine("地磚鋪貼", refused)}, CrewContactIDs: []int64{first.ID}}, http.StatusBadRequest, nil)
	}
	request := tc.askPrices(c.ID, "泥作", []int64{first.ID, second.ID}, materialLine("地磚鋪貼", tile.ID), priceLine("防水", "式", 1000))
	if line := request.Lines[0]; line.SelectionID != tile.ID || line.Material != "地磚：冠軍 HD-123 60×60" || line.AskedMaterial != line.Material || request.Lines[1].Material != "" {
		t.Fatalf("asked lines = %+v", request.Lines)
	}
	_, body := tc.anonymous().shareGet("/api/share/" + request.Quotes[0].ShareToken)
	if !strings.Contains(body, "冠軍 HD-123 60×60") {
		t.Errorf("the crew cannot see the chosen material: %s", body)
	}
	for _, hidden := range []string{"王美麗", "晨光專案", "松仁路", "4682193", "NOTETOCLIENT", "WAITINGSPEC", "selectionId", "materials", "陳小姐"} {
		if strings.Contains(body, hidden) {
			t.Errorf("the crew page shows %q: %s", hidden, body)
		}
	}
}

func TestCrewPriceMaterialChangeReachesBothSides(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("晨光")
	place := store.SelectionInput{Location: "主浴", Item: "地磚", Spec: "舊款", Trade: "泥作"}
	old := tc.addSelection(caseID, place)
	tc.confirmSelections(caseID)
	first, second := tc.twoCrews()
	request := tc.askPrices(caseID, "泥作", []int64{first.ID, second.ID}, materialLine("地磚鋪貼", old.ID))
	mine, theirs := request.Quotes[0].ShareToken, request.Quotes[1].ShareToken
	tc.replyPrice(mine, unitPrices(true, 1000), http.StatusOK)
	stale := []string{tc.anonymous().shareView(theirs).Fingerprint}

	place.Spec = "新款"
	again := tc.addSelection(caseID, place)
	if left := tc.casePrices(caseID).Materials; len(left) != 0 {
		t.Fatalf("materials while the client is choosing again = %+v", left)
	}
	tc.confirmSelections(caseID)
	prices := tc.casePrices(caseID)
	if len(prices.Materials) != 1 || prices.Materials[0].SelectionID != again.ID || len(prices.Materials[0].ReplacedIDs) != 1 || prices.Materials[0].ReplacedIDs[0] != old.ID {
		t.Fatalf("materials after choosing again = %+v", prices.Materials)
	}
	if line := prices.Requests[0].Lines[0]; line.Material != "地磚：舊款" {
		t.Fatalf("the crew's page changed by itself: %+v", line)
	}

	path := fmt.Sprintf("/api/crew-price-requests/%d/quantities", request.ID)
	update := func(selectionID *int64, want int) {
		t.Helper()
		tc.do(http.MethodPut, path, store.CrewPriceQuantitiesInput{Lines: []store.CrewPriceQuantity{{ID: 1, Unit: "坪", QuantityMilli: 10_000, SelectionID: selectionID}}}, want, nil)
	}
	update(&old.ID, http.StatusBadRequest)
	update(&again.ID, http.StatusOK)
	update(nil, http.StatusOK)
	if result := tc.crewPrices(caseID)[0].Quotes[0].Result; !result.Outdated || result.Total != 10_000 || !result.Lines[0].MaterialChanged || result.Lines[0].PricedMaterial != "地磚：舊款" || result.Lines[0].QuantityChanged {
		t.Fatalf("result after the material changed = %+v", result)
	}
	for _, token := range []string{mine, theirs} {
		if line := tc.anonymous().shareView(token).CrewPrice.Lines[0]; line.Material != "地磚：新款" || line.AskedMaterial != "地磚：舊款" {
			t.Fatalf("crew sees %+v", line)
		}
	}
	reply := unitPrices(true, 1200)
	reply.Seen = stale
	tc.replyPrice(theirs, reply, http.StatusConflict)
	tc.replyPrice(mine, unitPrices(true, 1000), http.StatusOK)
	if quote := tc.crewPrices(caseID)[0].Quotes[0]; quote.Result.Outdated || quote.Revision != 2 {
		t.Fatalf("the same price for the new material = %+v", quote)
	}
	none := int64(0)
	update(&none, http.StatusOK)
	if line := tc.crewPrices(caseID)[0].Lines[0]; line.Material != "" || line.SelectionID != 0 {
		t.Fatalf("cleared material = %+v", line)
	}
}

func TestCrewPriceKeepsAnswersFromBeforeMaterials(t *testing.T) {
	t.Parallel()
	answer := domain.CrewPriceAnswer{Mode: domain.CrewPricePerUnit, Lines: []domain.CrewLinePrice{{LineID: 1, UnitPrice: 500, PricedUnit: "坪", PricedQuantityMilli: 10_000}}}
	if result := answer.PriceLines([]domain.CrewPriceLine{{ID: 1, Unit: "坪", QuantityMilli: 10_000}}); result.Outdated || result.Lines[0].MaterialChanged {
		t.Fatalf("an old answer looks changed: %+v", result)
	}
}
