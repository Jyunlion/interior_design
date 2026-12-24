package httpapi

import (
	"fmt"
	"net/http"
	"slices"
	"strings"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (tc *testClient) claimPay(token string, amount int64) shareCrewClaim {
	tc.t.Helper()
	var view shareView
	tc.anonymous().do(http.MethodPost, "/api/share/"+token+"/crew-claims", map[string]any{"name": "阿明", "amount": amount, "description": "工資"}, http.StatusCreated, &view)
	return view.Crew.Claims[0]
}

func (tc *testClient) designerClaim(caseID, id int64) store.CrewClaim {
	tc.t.Helper()
	var claims []store.CrewClaim
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/crew-claims", caseID), nil, http.StatusOK, &claims)
	index := slices.IndexFunc(claims, func(claim store.CrewClaim) bool { return claim.ID == id })
	if index < 0 {
		tc.t.Fatalf("claim %d missing from %+v", id, claims)
	}
	return claims[index]
}

func (tc *testClient) recordClaim(id, amount int64, paid bool) store.CrewClaim {
	tc.t.Helper()
	var claim store.CrewClaim
	tc.do(http.MethodPost, fmt.Sprintf("/api/crew-claims/%d/record", id), map[string]any{"amount": amount, "spentOn": "2026-12-01", "paid": paid}, http.StatusOK, &claim)
	return claim
}

func TestDesignerClaimCarriesWhatWasAgreed(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	ming := tc.newContact(store.CrewContactInput{Name: "阿明", Aliases: []string{"明記水電行"}, Trades: []string{"水電"}})
	caseID := tc.newCase("林宅")
	visit := tc.assign(caseID, store.CrewAssignmentInput{Trade: "水電", CrewName: "阿明", StartsOn: "2026-12-14", EndsOn: "2026-12-16", AgreedPay: agreedPay(158000)})
	token := tc.assignmentLink(visit)

	first := tc.claimPay(token, 100000)
	tc.recordClaim(first.ID, 90000, true)
	second := tc.claimPay(token, 70000)
	tc.addExpense(caseID, store.ExpenseInput{SpentOn: "2026-12-01", Payee: "明記水電行", Trade: "水電工程", Amount: 5000})
	tc.addExpense(caseID, store.ExpenseInput{SpentOn: "2026-12-01", Payee: "阿明", Trade: "泥作", Amount: 700})
	tc.addExpense(caseID, store.ExpenseInput{SpentOn: "2026-12-01", Payee: "燈具行", Trade: "水電", Amount: 900})

	want := store.CrewClaimPay{Agreed: agreedPay(158000), Charged: 160000, Direct: 5000, Paid: 90000, Elsewhere: 0}
	check := func(name string, got store.CrewClaimPay) {
		t.Helper()
		if got.Agreed == nil || *got.Agreed != *want.Agreed || got.DayRate != nil || got.Charged != want.Charged || got.Direct != want.Direct || got.Paid != want.Paid || got.Elsewhere != want.Elsewhere {
			t.Errorf("%s pay = %+v, want %+v", name, got, want)
		}
	}
	check("case", tc.designerClaim(caseID, second.ID).Pay)
	var detail store.CrewContactDetail
	tc.do(http.MethodGet, fmt.Sprintf("/api/crew-contacts/%d", ming.ID), nil, http.StatusOK, &detail)
	check("contact", detail.Claims[0].Pay)
	if scheduled := tc.scheduled(caseID, visit); scheduled.ClaimedPay != 170000 || scheduled.ChargedPay != 160000 {
		t.Errorf("schedule asked %d charged %d, want the same 160000 as the claim", scheduled.ClaimedPay, scheduled.ChargedPay)
	}

	recorded := tc.recordClaim(second.ID, 68000, false)
	if recorded.ExpenseAmount == nil || *recorded.ExpenseAmount != 68000 || recorded.Amount != 70000 || recorded.Pay.Charged != 158000 {
		t.Errorf("recorded at the agreed amount = %+v", recorded)
	}
	if scheduled := tc.scheduled(caseID, visit); scheduled.ChargedPay != 158000 {
		t.Errorf("schedule still says over after recording the agreed amount: %d", scheduled.ChargedPay)
	}
	if body := tc.anonymous().rawGet("/api/share/" + token); strings.Contains(body, "chargedPay") || strings.Contains(body, "expense") || strings.Contains(body, "elsewhere") {
		t.Errorf("crew link shows the designer's own bookkeeping: %s", body)
	}
}

func TestDesignerClaimPayWithoutAgreementOrByTheDay(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("林宅")
	open := tc.assign(caseID, store.CrewAssignmentInput{Trade: "水電", CrewName: "阿明", StartsOn: "2026-12-14"})
	claim := tc.claimPay(tc.assignmentLink(open), 8000)
	if pay := tc.designerClaim(caseID, claim.ID).Pay; pay.Agreed != nil || pay.DayRate != nil || pay.Charged != 8000 {
		t.Errorf("no agreement = %+v", pay)
	}
	daily := tc.assign(caseID, store.CrewAssignmentInput{Trade: "拆除", CrewName: "阿川", StartsOn: "2026-11-25", EndsOn: "2026-12-05", DayRate: agreedPay(3000)})
	tc.setLaborDay(daily, "2026-12-01", 2)
	claim = tc.claimPay(tc.assignmentLink(daily), 9000)
	if pay := tc.designerClaim(caseID, claim.ID).Pay; pay.Agreed == nil || *pay.Agreed != 6000 || pay.DayRate == nil || *pay.DayRate != 3000 || pay.WorkerDays != 2 {
		t.Errorf("day rate = %+v, want two worker-days at 3000", pay)
	}
}

func TestCrewWithdrawsOwnPendingClaim(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	crew := tc.anonymous()
	caseID := tc.newCase("林宅")
	visit := tc.assign(caseID, store.CrewAssignmentInput{Trade: "水電", CrewName: "阿明", StartsOn: "2026-12-14", AgreedPay: agreedPay(158000)})
	token := tc.assignmentLink(visit)
	otherToken := tc.crewLink(caseID, "木作")
	withdraw := func(token string, id int64, want int) shareView {
		t.Helper()
		var view shareView
		target := any(&view)
		if want != http.StatusOK {
			target = nil
		}
		crew.do(http.MethodPost, fmt.Sprintf("/api/share/%s/crew-claims/%d/withdraw", token, id), nil, want, target)
		return view
	}

	claim := tc.claimPay(token, 160000)
	withdraw(otherToken, claim.ID, http.StatusNotFound)
	withdraw(token, 999999, http.StatusNotFound)
	withdraw(tc.progressToken(caseID), claim.ID, http.StatusBadRequest)
	view := withdraw(token, claim.ID, http.StatusOK)
	if got := view.Crew.Claims[0]; got.Status != store.CrewClaimWithdrawn || view.Crew.Pay.Claimed != 0 {
		t.Fatalf("after withdrawing: %+v, claimed %d", got, view.Crew.Pay.Claimed)
	}
	withdraw(token, claim.ID, http.StatusOK)

	seen := tc.designerClaim(caseID, claim.ID)
	if seen.Status != store.CrewClaimWithdrawn || seen.ResolvedAt == nil || seen.Pay.Charged != 0 {
		t.Fatalf("designer sees %+v", seen)
	}
	tc.do(http.MethodPost, fmt.Sprintf("/api/crew-claims/%d/record", claim.ID), map[string]any{"amount": 160000, "spentOn": "2026-12-01"}, http.StatusConflict, nil)
	tc.do(http.MethodPost, fmt.Sprintf("/api/crew-claims/%d/return", claim.ID), map[string]any{"reason": "寫錯"}, http.StatusConflict, nil)
	var activity []store.Activity
	tc.do(http.MethodGet, "/api/activity", nil, http.StatusOK, &activity)
	kinds := []store.ActivityKind{}
	for _, entry := range activity {
		if entry.Title == "水電 NT$ 160,000" && entry.By == "阿明" {
			kinds = append(kinds, entry.Kind)
		}
	}
	if !slices.Equal(kinds, []store.ActivityKind{store.ActivityCrewClaimWithdrawn}) {
		t.Fatalf("activity kinds = %v", kinds)
	}
	if summary := tc.listedCases()[caseID]; summary.PendingCrewClaims != 0 {
		t.Fatalf("pending claims = %d", summary.PendingCrewClaims)
	}
	if scheduled := tc.scheduled(caseID, visit); scheduled.ClaimedPay != 0 || scheduled.ChargedPay != 0 {
		t.Fatalf("schedule still counts it: %d %d", scheduled.ClaimedPay, scheduled.ChargedPay)
	}

	handled := tc.claimPay(token, 50000)
	tc.recordClaim(handled.ID, 50000, false)
	withdraw(token, handled.ID, http.StatusConflict)
	refused := tc.claimPay(token, 60000)
	tc.do(http.MethodPost, fmt.Sprintf("/api/crew-claims/%d/return", refused.ID), map[string]any{"reason": "寫錯"}, http.StatusOK, nil)
	withdraw(token, refused.ID, http.StatusConflict)
}

func TestCrewCorrectsOwnPendingClaim(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	crew := tc.anonymous()
	caseID := tc.newCase("林宅")
	token := tc.assignmentLink(tc.assign(caseID, store.CrewAssignmentInput{Trade: "水電", CrewName: "阿明", StartsOn: "2026-12-14"}))
	path := "/api/share/" + token + "/crew-claims"
	photo := uploadedPhotoID(crew, "/api/share/"+token+"/crew-claim-photos")
	var view shareView
	crew.do(http.MethodPost, path, map[string]any{"name": "阿明", "amount": 160000, "description": "工資", "photoIds": []int64{photo}}, http.StatusCreated, &view)
	wrong := view.Crew.Claims[0]
	correct := func(from int64, photos []int64, want int) {
		t.Helper()
		crew.do(http.MethodPost, path, map[string]any{"name": "阿明", "amount": 158000, "description": "工資", "photoIds": photos, "resubmittedFrom": from}, want, &view)
	}
	for i := range 19 {
		tc.claimPay(token, int64(100+i))
	}
	correct(wrong.ID, []int64{photo}, http.StatusCreated)
	fixed := view.Crew.Claims[0]
	old := claimByID(t, view.Crew.Claims, wrong.ID)
	if fixed.Amount != 158000 || fixed.Status != store.CrewClaimPending || !slices.Equal(fixed.PhotoIDs, []int64{photo}) || old.Status != store.CrewClaimWithdrawn || !old.Resubmitted {
		t.Fatalf("corrected claim %+v, old %+v", fixed, old)
	}
	correct(wrong.ID, nil, http.StatusConflict)
	tc.do(http.MethodPost, fmt.Sprintf("/api/crew-claims/%d/record", wrong.ID), map[string]any{"amount": 160000, "spentOn": "2026-12-01"}, http.StatusConflict, nil)
	tc.recordClaim(fixed.ID, 158000, false)
	correct(fixed.ID, nil, http.StatusConflict)

	var activity []store.Activity
	tc.do(http.MethodGet, "/api/activity", nil, http.StatusOK, &activity)
	if slices.ContainsFunc(activity, func(entry store.Activity) bool { return entry.Kind == store.ActivityCrewClaimWithdrawn }) {
		t.Error("a corrected claim is news once, not also a withdrawal")
	}
}

func TestWithdrawingAndRecordingAClaimCannotBothWin(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("林宅")
	token := tc.assignmentLink(tc.assign(caseID, store.CrewAssignmentInput{Trade: "水電", CrewName: "阿明", StartsOn: "2026-12-14"}))
	for range 5 {
		claim := tc.claimPay(token, 1000)
		codes := tc.statusesAtOnce(
			shareWrite{method: http.MethodPost, path: fmt.Sprintf("/api/crew-claims/%d/record", claim.ID), body: `{"amount":1000,"spentOn":"2026-12-01"}`},
			shareWrite{method: http.MethodPost, path: fmt.Sprintf("/api/share/%s/crew-claims/%d/withdraw", token, claim.ID)},
		)
		if !slices.Equal(codes, []int{http.StatusOK, http.StatusConflict}) {
			t.Fatalf("statuses = %v, want exactly one winner", codes)
		}
		settled := tc.designerClaim(caseID, claim.ID)
		if (settled.Status == store.CrewClaimRecorded) != (settled.ExpenseID != nil) || settled.Status == store.CrewClaimPending {
			t.Fatalf("claim after the race = %+v", settled)
		}
	}
}

func TestProfitSaysWhichMaterialsAreMissing(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.caseWithCostedQuote(marginItem("水電", "全室配線", 1000, 200000, 158000), marginItem("泥作", "浴室貼磚", 1000, 100000, 60000))
	ming, _ := tc.twoCrews()
	quote := tc.askPrices(caseID, "水電", []int64{ming.ID}, priceLine("全室配線", "式", 1000)).Quotes[0]
	if profit := tc.profitOf(caseID); profit.AtMost {
		t.Fatalf("nothing is missing yet: %+v", profit)
	}
	tc.replyPrice(quote.ShareToken, unitPrices(false, 158000), http.StatusOK)
	tc.do(http.MethodPost, fmt.Sprintf("/api/crew-price-quotes/%d/use", quote.ID), store.CrewPriceUseInput{Revision: 1, Used: true}, http.StatusOK, nil)
	if profit, wiring := tc.profitOf(caseID), tc.tradeProfit(caseID, "水電"); !wiring.MaterialsExcluded || !wiring.MaterialsMissing || !profit.AtMost || tc.tradeProfit(caseID, "泥作").MaterialsExcluded {
		t.Fatalf("after using a quote without materials: %+v", profit)
	}

	visit := tc.assign(caseID, store.CrewAssignmentInput{Trade: "水電", CrewName: "阿明", StartsOn: "2026-12-14", EndsOn: "2026-12-16"})
	order := workOrder(158000)
	order.WithMaterials = false
	tc.saveWorkOrder(visit, order, http.StatusOK)
	if wiring := tc.tradeProfit(caseID, "水電"); !wiring.MaterialsMissing || wiring.Cost != 158000 {
		t.Fatalf("after a work order without materials: %+v", wiring)
	}
	tc.addExpense(caseID, store.ExpenseInput{SpentOn: "2026-12-01", Payee: "阿明", Trade: "水電", Amount: 50000})
	if margin := tc.marginOf(caseID); !margin.AtMost || !slices.Equal(margin.MaterialTrades, []string{"水電"}) {
		t.Fatalf("money page margin = %+v", margin)
	}

	wires := tc.materialOrder(caseID, store.MaterialOrderInput{Item: "電線", Vendor: "大同", Trade: "水電", OrderedOn: "2026-12-01"})
	if wiring := tc.tradeProfit(caseID, "水電"); wiring.OpenOrders != 1 || !wiring.MaterialsMissing {
		t.Fatalf("with an unpriced order: %+v", wiring)
	}
	tc.do(http.MethodPost, fmt.Sprintf("/api/material-orders/%d/arrived", wires.ID), nil, http.StatusOK, nil)
	tc.do(http.MethodPost, fmt.Sprintf("/api/material-orders/%d/expense", wires.ID), store.ExpenseInput{SpentOn: "2026-12-01", Payee: "大同", Trade: "水電", Amount: 30000}, http.StatusCreated, nil)
	if profit, wiring := tc.profitOf(caseID), tc.tradeProfit(caseID, "水電"); wiring.MaterialsMissing || profit.AtMost || wiring.Cost != 188000 {
		t.Fatalf("after the wires are recorded: %+v", profit)
	}
}

func TestMaterialsBilledToTheClientAreNotMissing(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.caseWithCostedQuote(marginItem("水電", "全室配線", 1000, 200000, 158000))
	visit := tc.assign(caseID, store.CrewAssignmentInput{Trade: "水電", CrewName: "阿明", StartsOn: "2026-12-14", EndsOn: "2026-12-16"})
	order := workOrder(158000)
	order.WithMaterials = false
	tc.saveWorkOrder(visit, order, http.StatusOK)
	tc.addExpense(caseID, store.ExpenseInput{SpentOn: "2026-12-01", Payee: "燈具行", Trade: "水電", Amount: 9000, Reimbursable: true})
	if wiring := tc.tradeProfit(caseID, "水電"); wiring.MaterialsMissing || wiring.MaterialsExcluded {
		t.Fatalf("client pays for the materials: %+v", wiring)
	}
}

func TestOnlyTheClaimThatPassesTheAgreedPayIsOver(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("林宅")
	visit := tc.assign(caseID, store.CrewAssignmentInput{Trade: "水電", CrewName: "阿明", StartsOn: "2026-12-14", EndsOn: "2026-12-16", AgreedPay: agreedPay(158000)})
	token := tc.assignmentLink(visit)

	first, second := tc.claimPay(token, 30000), tc.claimPay(token, 160000)
	if within, over := tc.designerClaim(caseID, first.ID).Pay.Charged, tc.designerClaim(caseID, second.ID).Pay.Charged; within != 30000 || over != 190000 {
		t.Fatalf("charged up to each claim = %d and %d, want 30000 and 190000", within, over)
	}
	tc.recordClaim(second.ID, 160000, false)
	if charged := tc.designerClaim(caseID, first.ID).Pay.Charged; charged != 190000 {
		t.Errorf("a claim recorded ahead of the first one is not counted: %d", charged)
	}
}
