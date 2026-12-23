package httpapi

import (
	"fmt"
	"maps"
	"net/http"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func workOrder(total int64) store.CrewWorkOrderInput {
	return store.CrewWorkOrderInput{WorkOrderTerms: domain.WorkOrderTerms{Mode: domain.CrewPriceLumpSum, LumpSum: total, WithMaterials: true, StartsOn: "2026-12-16", EndsOn: "2026-12-18",
		Payment: domain.WorkOrderPaymentOnFinish, Lines: []domain.WorkOrderLine{{Name: "配管配線", Space: "全室", Unit: "式", QuantityMilli: 1000}}}}
}

func pricedWorkOrder(lines ...domain.WorkOrderLine) store.CrewWorkOrderInput {
	order := workOrder(0)
	order.Mode, order.Lines = domain.CrewPricePerUnit, lines
	return order
}

func (tc *testClient) saveWorkOrder(assignmentID int64, input store.CrewWorkOrderInput, want int) store.CrewAssignment {
	tc.t.Helper()
	var assignment store.CrewAssignment
	target := any(&assignment)
	if want != http.StatusOK {
		target = nil
	}
	tc.do(http.MethodPost, fmt.Sprintf("/api/schedule/%d/work-orders", assignmentID), input, want, target)
	return assignment
}

func (tc *testClient) answerWorkOrder(token string, orderID int64, answer string, body any, want int) shareView {
	tc.t.Helper()
	var view shareView
	target := any(&view)
	if want != http.StatusOK {
		target = nil
	}
	tc.do(http.MethodPost, fmt.Sprintf("/api/share/%s/work-orders/%d/%s", token, orderID, answer), body, want, target)
	return view
}

type workOrderEnv struct {
	*testClient
	crew   *testClient
	caseID int64
	visit  int64
	token  string
}

func newWorkOrderEnv(t *testing.T, pay *int64) workOrderEnv {
	t.Helper()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("王宅")
	visit := tc.assign(caseID, store.CrewAssignmentInput{Trade: "水電", CrewName: "阿明", StartsOn: "2026-12-16", EndsOn: "2026-12-18", AgreedPay: pay})
	return workOrderEnv{testClient: tc, crew: tc.anonymous(), caseID: caseID, visit: visit, token: tc.assignmentLink(visit)}
}

func (env workOrderEnv) confirm(assignment store.CrewAssignment, want int) shareView {
	env.t.Helper()
	return env.crew.answerWorkOrder(env.token, assignment.WorkOrders[len(assignment.WorkOrders)-1].ID, "confirm", workOrderConfirmRequest{Name: "阿明"}, want)
}

func (env workOrderEnv) wantPay(agreed int64, acked bool) {
	env.t.Helper()
	entry := env.caseScheduleEntry(env.caseID, env.visit)
	if entry.AgreedPay == nil || *entry.AgreedPay != agreed || (entry.PayAck != nil && entry.PayAck.Amount == agreed) != acked {
		env.t.Fatalf("agreed pay = %v ack %+v, want %d acked %v", entry.AgreedPay, entry.PayAck, agreed, acked)
	}
}

func TestWorkOrderIsAgreedByTheCrewAndFrozen(t *testing.T) {
	t.Parallel()
	env := newWorkOrderEnv(t, nil)
	socket := domain.WorkOrderLine{Name: "插座", Space: "客廳", Unit: "個", QuantityMilli: 12_000, UnitPrice: 450}
	saved := env.saveWorkOrder(env.visit, pricedWorkOrder(socket), http.StatusOK)
	if len(saved.WorkOrders) != 1 || saved.WorkOrders[0].Total != 5400 || saved.WorkOrders[0].Version != 1 {
		t.Fatalf("saved = %+v", saved.WorkOrders)
	}
	env.wantPay(5400, false)
	shown := env.crew.shareView(env.token).Crew.WorkOrders[0]
	if shown.Total != 5400 || shown.Extra || !shown.WithMaterials || shown.Lines[0].UnitPrice != 450 || shown.ConfirmedAt != nil {
		t.Fatalf("crew sees %+v", shown)
	}

	socket.UnitPrice = 500
	edited := pricedWorkOrder(socket)
	env.saveWorkOrder(env.visit, edited, http.StatusConflict)
	edited.BasedOn = saved.WorkOrders[0].ID
	resaved := env.saveWorkOrder(env.visit, edited, http.StatusOK)
	if len(resaved.WorkOrders) != 1 || resaved.WorkOrders[0].Version != 1 {
		t.Fatalf("an unconfirmed work order is replaced: %+v", resaved.WorkOrders)
	}
	env.confirm(saved, http.StatusConflict)
	env.crew.answerWorkOrder(env.token, resaved.WorkOrders[0].ID, "confirm", workOrderConfirmRequest{Name: " "}, http.StatusBadRequest)
	view := env.confirm(resaved, http.StatusOK)
	if order := view.Crew.WorkOrders[0]; order.ConfirmedBy != "阿明" || order.ConfirmedAt == nil || view.Crew.Pay.Agreed != 6000 || view.Crew.Pay.Ack.Amount != 6000 {
		t.Fatalf("confirmed = %+v pay %+v", order, view.Crew.Pay)
	}
	env.confirm(resaved, http.StatusConflict)
	env.wantPay(6000, true)

	env.crew.do(http.MethodPost, "/api/share/"+env.token+"/crew-claims", store.CrewClaimInput{Name: "阿明", Amount: 2000, Description: "第一次"}, http.StatusCreated, &view)
	socket.QuantityMilli = 10_000
	second := pricedWorkOrder(socket)
	second.BasedOn = resaved.WorkOrders[0].ID
	changed := env.saveWorkOrder(env.visit, second, http.StatusOK)
	if len(changed.WorkOrders) != 2 || changed.WorkOrders[0].Total != 6000 || changed.WorkOrders[1].Version != 2 {
		t.Fatalf("a confirmed work order stays as it was: %+v", changed.WorkOrders)
	}
	env.wantPay(6000, true)
	view = env.crew.shareView(env.token)
	if pending := view.Crew.WorkOrders[0]; len(view.Crew.WorkOrders) != 1 || pending.Before == nil || pending.Before.Total != 6000 || pending.Total != 5000 || view.Crew.Pay.Claimed != 2000 {
		t.Fatalf("crew compares both versions: %+v", view.Crew.WorkOrders)
	}
	env.confirm(changed, http.StatusOK)
	env.wantPay(5000, true)
	second.BasedOn = changed.WorkOrders[1].ID
	env.saveWorkOrder(env.visit, second, http.StatusBadRequest)
}

func TestCrewSaysWhatIsWrongWithTheWorkOrder(t *testing.T) {
	t.Parallel()
	env := newWorkOrderEnv(t, agreedPay(65000))
	env.crew.do(http.MethodPost, "/api/share/"+env.token+"/pay-ack", store.CrewPayAckInput{Name: "阿明", Amount: 65000}, http.StatusOK, nil)
	saved := env.saveWorkOrder(env.visit, workOrder(70000), http.StatusOK)
	env.wantPay(65000, true)
	id := saved.WorkOrders[0].ID
	env.crew.answerWorkOrder(env.token, id, "object", store.CrewWorkOrderObjectionInput{Name: "阿明", Reason: " "}, http.StatusBadRequest)
	view := env.crew.answerWorkOrder(env.token, id, "object", store.CrewWorkOrderObjectionInput{Name: "阿明", Reason: "講好不含燈具"}, http.StatusOK)
	if order := view.Crew.WorkOrders[0]; order.Objection != "講好不含燈具" || order.ObjectedBy != "阿明" || order.ObjectedAt == nil {
		t.Fatalf("objection = %+v", order)
	}
	if waiting := env.listedCases()[env.caseID].WorkOrdersQuestioned; !slices.Equal(waiting, []int64{env.visit}) {
		t.Fatalf("home = %v", waiting)
	}
	fixed := workOrder(68000)
	fixed.BasedOn = id
	answered := env.saveWorkOrder(env.visit, fixed, http.StatusOK)
	if answered.WorkOrders[0].Objection != "" || len(env.listedCases()[env.caseID].WorkOrdersQuestioned) != 0 {
		t.Fatalf("a new version answers the objection: %+v", answered.WorkOrders)
	}
	env.confirm(answered, http.StatusOK)
	env.wantPay(68000, true)
}

func TestWorkOrderDecidesTheAgreedPay(t *testing.T) {
	t.Parallel()
	env := newWorkOrderEnv(t, nil)
	saved := env.saveWorkOrder(env.visit, workOrder(30000), http.StatusOK)
	payPath := fmt.Sprintf("/api/schedule/%d/agreed-pay", env.visit)
	env.do(http.MethodPut, payPath, map[string]any{"agreedPay": 20000}, http.StatusConflict, nil)
	env.do(http.MethodPut, payPath, map[string]any{"dayRate": 2500}, http.StatusConflict, nil)
	visit := store.CrewAssignmentInput{Trade: "水電", CrewName: "阿明", StartsOn: "2026-12-17", EndsOn: "2026-12-18", AgreedPay: agreedPay(30000)}
	schedulePath := fmt.Sprintf("/api/schedule/%d", env.visit)
	env.do(http.MethodPut, schedulePath, visit, http.StatusOK, nil)
	visit.AgreedPay = agreedPay(20000)
	env.do(http.MethodPut, schedulePath, visit, http.StatusConflict, nil)

	visit.CrewName = "阿德"
	env.do(http.MethodPut, schedulePath, visit, http.StatusOK, nil)
	if entry := env.caseScheduleEntry(env.caseID, env.visit); len(entry.WorkOrders) != 0 || entry.PayAck != nil || *entry.AgreedPay != 20000 {
		t.Fatalf("another crew starts without the old work order: %+v", entry.WorkOrders)
	}
	env.confirm(saved, http.StatusNotFound)

	daily := env.assign(env.caseID, store.CrewAssignmentInput{Trade: "拆除", CrewName: "阿土", StartsOn: "2026-12-14", DayRate: agreedPay(2500)})
	env.saveWorkOrder(daily, workOrder(30000), http.StatusConflict)
	env.anonymous().do(http.MethodPost, schedulePath+"/work-orders", workOrder(1), http.StatusUnauthorized, nil)
	env.crew.answerWorkOrder(env.assignmentLink(daily), saved.WorkOrders[0].ID, "confirm", workOrderConfirmRequest{Name: "阿土"}, http.StatusConflict)
}

func TestWithdrawnWorkOrderKeepsWhatTheCrewAgreed(t *testing.T) {
	t.Parallel()
	env := newWorkOrderEnv(t, nil)
	first := env.saveWorkOrder(env.visit, workOrder(30000), http.StatusOK)
	env.confirm(first, http.StatusOK)
	withdraw := func(id int64, want int) {
		env.do(http.MethodDelete, fmt.Sprintf("/api/schedule/%d/work-orders/%d", env.visit, id), nil, want, nil)
	}
	withdraw(first.WorkOrders[0].ID, http.StatusConflict)
	second := workOrder(40000)
	second.BasedOn = first.WorkOrders[0].ID
	changed := env.saveWorkOrder(env.visit, second, http.StatusOK)
	withdraw(changed.WorkOrders[1].ID, http.StatusOK)
	if orders := env.crew.shareView(env.token).Crew.WorkOrders; len(orders) != 1 || orders[0].Total != 30000 || orders[0].ConfirmedAt == nil {
		t.Fatalf("after withdrawing = %+v", orders)
	}
	env.wantPay(30000, true)
}

func (env workOrderEnv) signChange(title string, items ...map[string]any) store.ChangeOrder {
	env.t.Helper()
	var order store.ChangeOrder
	env.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/change-orders", env.caseID), map[string]any{"title": title, "items": items}, http.StatusCreated, &order)
	env.do(http.MethodPost, fmt.Sprintf("/api/change-orders/%d/send", order.ID), nil, http.StatusOK, &order)
	env.anonymous().do(http.MethodPost, "/api/share/"+order.ShareToken+"/confirm", map[string]string{"name": "業主"}, http.StatusOK, nil)
	return order
}

func TestSignedChangeOrderIsAddedToTheWorkOrderOnItsOwn(t *testing.T) {
	t.Parallel()
	env := newWorkOrderEnv(t, nil)
	env.confirmedQuoteVersion(env.caseID, item("水電", "配管", "式", 1000, 77777))
	env.signChange("追加插座", item("水電工程", "插座", "個", 3000, 98765), item("木作", "層板", "式", 1000, 5000))
	extras := func() []domain.WorkOrderLine { return env.caseScheduleEntry(env.caseID, env.visit).WorkOrderExtras }
	if len(extras()) != 0 {
		t.Fatal("a schedule without a work order has nothing to add to")
	}
	base := env.saveWorkOrder(env.visit, workOrder(30000), http.StatusOK)
	waiting := extras()
	if len(waiting) != 1 || waiting[0].Name != "插座" || waiting[0].QuantityMilli != 3000 || waiting[0].ChangeOrderNumber != 1 || waiting[0].UnitPrice != 0 {
		t.Fatalf("waiting = %+v", waiting)
	}
	waiting[0].UnitPrice = 500
	extra := pricedWorkOrder(waiting...)
	extra.Extra = true
	env.saveWorkOrder(env.visit, extra, http.StatusConflict)
	env.confirm(base, http.StatusOK)
	added := env.saveWorkOrder(env.visit, extra, http.StatusOK)
	env.wantPay(30000, true)
	if len(extras()) != 0 || len(added.WorkOrders) != 2 || added.WorkOrders[1].Series != 1 {
		t.Fatalf("added = %+v", added.WorkOrders)
	}
	if orders := env.crew.shareView(env.token).Crew.WorkOrders; len(orders) != 2 || orders[0].ConfirmedAt == nil || !orders[1].Extra || orders[1].ConfirmedAt != nil {
		t.Fatalf("crew sees %+v", orders)
	}
	env.confirm(added, http.StatusOK)
	env.wantPay(31500, true)

	env.signChange("少做一段", item("水電", "配管", "米", -2000, 900))
	reduced := extras()
	reduced[0].UnitPrice = 1000
	less := pricedWorkOrder(reduced...)
	less.Extra = true
	env.confirm(env.saveWorkOrder(env.visit, less, http.StatusOK), http.StatusOK)
	env.wantPay(29500, true)

	env.signChange("改廠牌", item("水電", "面板", "個", 1000, 900))
	env.do(http.MethodPost, fmt.Sprintf("/api/schedule/%d/work-orders/skip", env.visit), store.CrewWorkOrderSkipInput{SourceKeys: []string{extras()[0].SourceKey, "不存在"}}, http.StatusOK, nil)
	if len(extras()) != 0 {
		t.Fatalf("skipped line still waits: %+v", extras())
	}
	_, body := env.crew.fetch("/api/share/" + env.token)
	for _, secret := range []string{"98765", "77777", "層板", "sourceKey\":\"change_order", "workOrderExtras"} {
		if strings.Contains(string(body), secret) {
			t.Fatalf("crew page shows %q: %s", secret, body)
		}
	}
}

func TestWorkOrderDraftStartsFromTheChosenPrice(t *testing.T) {
	t.Parallel()
	env := newWorkOrderEnv(t, nil)
	draft := func(assignmentID int64) store.CrewWorkOrderDraft {
		var draft store.CrewWorkOrderDraft
		env.do(http.MethodGet, fmt.Sprintf("/api/schedule/%d/work-order-draft", assignmentID), nil, http.StatusOK, &draft)
		return draft
	}
	if empty := draft(env.visit); len(empty.Lines) != 0 || empty.Mode != domain.CrewPriceLumpSum || empty.StartsOn != "2026-12-16" {
		t.Fatalf("empty draft = %+v", empty)
	}
	env.confirmedQuoteVersion(env.caseID, item("水電", "配管", "式", 1000, 98765))
	if fromQuote := draft(env.visit); len(fromQuote.Lines) != 1 || fromQuote.Lines[0].Name != "配管" || fromQuote.Lines[0].UnitPrice != 0 || fromQuote.MaterialsKnown {
		t.Fatalf("draft from the quote = %+v", fromQuote)
	}
	ming, other := env.newContact(store.CrewContactInput{Name: "阿明"}), env.newContact(store.CrewContactInput{Name: "阿德"})
	request := env.askPrices(env.caseID, "水電工程", []int64{ming.ID, other.ID}, priceLine("插座", "個", 10_000), priceLine("迴路", "迴", 2000), priceLine("清運", "車", 1000))
	reply := unitPrices(false, 450, 3000, 0)
	reply.Lines[2].Declined, reply.Remark = true, "不含面板"
	env.replyPrice(request.Quotes[0].ShareToken, reply, http.StatusOK)
	env.replyPrice(request.Quotes[1].ShareToken, unitPrices(true, 1, 1, 1), http.StatusOK)
	quoted := draft(env.visit)
	if len(quoted.Lines) != 2 || quoted.Total() != 10500 || quoted.WithMaterials || !quoted.MaterialsKnown || quoted.QuotedAt == "" || quoted.QuoteRemark != "不含面板" {
		t.Fatalf("draft from the reply = %+v", quoted)
	}
	if carpenter := env.assign(env.caseID, store.CrewAssignmentInput{Trade: "木作", CrewName: "阿明", StartsOn: "2026-12-20"}); draft(carpenter).QuotedAt != "" {
		t.Fatal("another trade must not use this price")
	}
}

func TestWorkOrderRejectsWhatTheCrewCouldNotAgreeTo(t *testing.T) {
	t.Parallel()
	env := newWorkOrderEnv(t, nil)
	line := domain.WorkOrderLine{Name: "插座", Unit: "個", QuantityMilli: 1000, UnitPrice: 500}
	for name, change := range map[string]func(*store.CrewWorkOrderInput){
		"no lines":           func(order *store.CrewWorkOrderInput) { order.Lines = nil },
		"no name":            func(order *store.CrewWorkOrderInput) { order.Lines[0].Name = " " },
		"no unit":            func(order *store.CrewWorkOrderInput) { order.Lines[0].Unit = "" },
		"no quantity":        func(order *store.CrewWorkOrderInput) { order.Lines[0].QuantityMilli = 0 },
		"no price":           func(order *store.CrewWorkOrderInput) { order.Lines[0].UnitPrice = 0 },
		"negative total":     func(order *store.CrewWorkOrderInput) { order.Lines[0].QuantityMilli = -1000 },
		"too much":           func(order *store.CrewWorkOrderInput) { order.Lines[0].QuantityMilli = 900_000_000 },
		"unknown mode":       func(order *store.CrewWorkOrderInput) { order.Mode = "hour" },
		"unknown payment":    func(order *store.CrewWorkOrderInput) { order.Payment = "later" },
		"unsaid instalments": func(order *store.CrewWorkOrderInput) { order.Payment = domain.WorkOrderPaymentInstallments },
		"ends before start":  func(order *store.CrewWorkOrderInput) { order.EndsOn = "2026-12-01" },
		"long note":          func(order *store.CrewWorkOrderInput) { order.Note = strings.Repeat("字", 501) },
	} {
		order := pricedWorkOrder(line)
		change(&order)
		var refused errorResponse
		env.do(http.MethodPost, fmt.Sprintf("/api/schedule/%d/work-orders", env.visit), order, http.StatusBadRequest, &refused)
		if refused.Message == "" || refused.Message == "輸入內容有誤" {
			t.Errorf("%s: message = %q", name, refused.Message)
		}
	}
}

func TestExtraPayFollowsTheWorkOrder(t *testing.T) {
	t.Parallel()
	env := newCrewIssueEnv(t)
	issue := env.report(store.CrewIssueInput{Name: "阿明", Description: "要多拉一條專迴"})
	converted := env.act(issue.ID, "change-order", nil, http.StatusOK)
	env.do(http.MethodPut, fmt.Sprintf("/api/change-orders/%d", *converted.ChangeOrderID), map[string]any{"title": "專迴", "items": []map[string]any{item("水電", "專迴", "迴", 1000, 98765)}}, http.StatusOK, nil)
	var order store.ChangeOrder
	env.do(http.MethodPost, fmt.Sprintf("/api/change-orders/%d/send", *converted.ChangeOrderID), nil, http.StatusOK, &order)
	base := env.saveWorkOrder(converted.CrewAssignmentID, workOrder(30000), http.StatusOK)
	env.crew.do(http.MethodPost, "/api/share/"+order.ShareToken+"/confirm", map[string]string{"name": "林小姐"}, http.StatusOK, nil)
	*env.clock = env.clock.Add(time.Hour)
	confirm := func(assignment store.CrewAssignment) {
		env.crew.answerWorkOrder(env.token, assignment.WorkOrders[len(assignment.WorkOrders)-1].ID, "confirm", workOrderConfirmRequest{Name: "阿明"}, http.StatusOK)
	}
	confirm(base)
	if pay := env.seenByCrew(issue.ID).ExtraPay; pay != store.CrewIssuePayOpen {
		t.Fatalf("confirming the original work order does not settle the extra: %q", pay)
	}
	line := env.caseScheduleEntry(converted.CaseID, converted.CrewAssignmentID).WorkOrderExtras[0]
	line.UnitPrice = 3000
	extra := pricedWorkOrder(line)
	extra.Extra = true
	confirm(env.saveWorkOrder(converted.CrewAssignmentID, extra, http.StatusOK))
	if pay := env.seenByCrew(issue.ID).ExtraPay; pay != store.CrewIssuePayAgreed {
		t.Fatalf("confirmed extra = %q", pay)
	}
}

func TestWorkOrdersAreExportedHiddenFromPeersAndDeleted(t *testing.T) {
	t.Parallel()
	env := newWorkOrderEnv(t, nil)
	order := workOrder(30000)
	order.Note = "WORKORDERNOTE"
	env.saveWorkOrder(env.visit, order, http.StatusOK)
	if exported := env.rawGet(fmt.Sprintf("/api/cases/%d/export", env.caseID)); !strings.Contains(exported, "WORKORDERNOTE") {
		t.Fatal("case export lacks the work order")
	}
	var peer shareLinkResponse
	env.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/peer-link", env.caseID), nil, http.StatusOK, &peer)
	if _, body := env.anonymous().fetch("/api/share/" + peer.Token); strings.Contains(string(body), "WORKORDERNOTE") {
		t.Fatal("peer share shows the work order")
	}
	env.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/archive", env.caseID), nil, http.StatusOK, nil)
	env.do(http.MethodDelete, fmt.Sprintf("/api/cases/%d", env.caseID), nil, http.StatusNoContent, nil)
}

func TestWorkOutsideTheWorkOrderIsMarkedEverywhere(t *testing.T) {
	t.Parallel()
	env := newWorkOrderEnv(t, nil)
	env.confirmedQuoteVersion(env.caseID, item("水電", "插座", "個", 4000, 77777))
	env.signChange("加插座", item("水電", "插座", "個", 2000, 98765))
	type marks struct{ page, message map[string]store.CrewWorkPay }
	read := func() marks {
		found := marks{page: map[string]store.CrewWorkPay{}, message: map[string]store.CrewWorkPay{}}
		for _, work := range env.crew.shareView(env.token).Crew.Work.Items {
			found.page[fmt.Sprintf("%s %d", work.Name, work.QuantityMilli)] = work.ExtraPay
		}
		var link crewLinkResponse
		env.do(http.MethodPost, fmt.Sprintf("/api/schedule/%d/link", env.visit), nil, http.StatusOK, &link)
		for _, line := range link.Work.Items {
			found.message[fmt.Sprintf("%s %d", line.Name, line.QuantityMilli)] = line.ExtraPay
		}
		return found
	}
	want := func(step string, page, message map[string]store.CrewWorkPay) {
		t.Helper()
		if got := read(); !maps.Equal(got.page, page) || !maps.Equal(got.message, message) {
			t.Fatalf("%s: %+v", step, got)
		}
	}
	want("without a work order", map[string]store.CrewWorkPay{"插座 4000": "", "插座 2000": ""}, map[string]store.CrewWorkPay{"插座 6000": ""})
	base := env.saveWorkOrder(env.visit, workOrder(30000), http.StatusOK)
	open := map[string]store.CrewWorkPay{"插座 4000": "", "插座 2000": store.CrewWorkPayOpen}
	want("left out of the work order", open, open)

	extra := env.caseScheduleEntry(env.caseID, env.visit).WorkOrderExtras
	env.do(http.MethodPost, fmt.Sprintf("/api/schedule/%d/work-orders/skip", env.visit), store.CrewWorkOrderSkipInput{SourceKeys: []string{extra[0].SourceKey}}, http.StatusOK, nil)
	unpaid := map[string]store.CrewWorkPay{"插座 4000": "", "插座 2000": store.CrewWorkPayNone}
	want("said to need no extra pay", unpaid, unpaid)

	added := workOrder(33000)
	added.BasedOn, added.Lines = base.WorkOrders[0].ID, append(added.Lines, extra...)
	saved := env.saveWorkOrder(env.visit, added, http.StatusOK)
	covered, together := map[string]store.CrewWorkPay{"插座 4000": "", "插座 2000": ""}, map[string]store.CrewWorkPay{"插座 6000": ""}
	want("added to the work order", covered, together)

	env.confirm(saved, http.StatusOK)
	env.signChange("加面板", item("水電", "面板", "個", 3000, 98765))
	waiting := env.caseScheduleEntry(env.caseID, env.visit).WorkOrderExtras
	other := env.assign(env.caseID, store.CrewAssignmentInput{Trade: "水電", CrewName: "阿德", StartsOn: "2026-12-17"})
	theirs := workOrder(9000)
	theirs.Lines = waiting
	theirsSaved := env.saveWorkOrder(other, theirs, http.StatusOK)
	covered["面板 3000"], together["面板 3000"] = store.CrewWorkPayNone, store.CrewWorkPayNone
	want("another crew of the trade does it", covered, together)

	theirs.BasedOn, theirs.Lines = theirsSaved.WorkOrders[0].ID, workOrder(9000).Lines
	env.anonymous().answerWorkOrder(env.assignmentLink(other), theirs.BasedOn, "confirm", workOrderConfirmRequest{Name: "阿德"}, http.StatusOK)
	env.saveWorkOrder(other, theirs, http.StatusOK)
	covered["面板 3000"], together["面板 3000"] = store.CrewWorkPayOpen, store.CrewWorkPayOpen
	want("dropped from the newest version", covered, together)
	if extras := env.caseScheduleEntry(env.caseID, env.visit).WorkOrderExtras; len(extras) != 1 {
		t.Fatalf("the designer is not asked about a dropped line: %+v", extras)
	}
}

func TestCrewSeesWhatChangedAfterItsObjection(t *testing.T) {
	t.Parallel()
	env := newWorkOrderEnv(t, nil)
	saved := env.saveWorkOrder(env.visit, workOrder(70000), http.StatusOK)
	object := func(id int64, reason string) {
		env.crew.answerWorkOrder(env.token, id, "object", store.CrewWorkOrderObjectionInput{Name: "阿明", Reason: reason}, http.StatusOK)
	}
	change := func(from store.CrewAssignment, total int64) store.CrewAssignment {
		next := workOrder(total)
		next.BasedOn = from.WorkOrders[len(from.WorkOrders)-1].ID
		return env.saveWorkOrder(env.visit, next, http.StatusOK)
	}
	shown := func() shareWorkOrder { return env.crew.shareView(env.token).Crew.WorkOrders[0] }
	object(saved.WorkOrders[0].ID, "講好不含燈具")
	if shown().Asked != nil {
		t.Fatalf("not answered yet: %+v", shown().Asked)
	}
	second := change(saved, 65000)
	third := change(second, 64000)
	if asked := shown().Asked; asked == nil || asked.Objection != "講好不含燈具" || asked.ObjectedBy != "阿明" || asked.Before.Total != 70000 || shown().Total != 64000 || shown().ObjectedAt != nil {
		t.Fatalf("answered objection = %+v", asked)
	}
	if third.WorkOrders[0].Asked == nil {
		t.Fatal("the designer no longer sees what this version answers")
	}
	object(third.WorkOrders[0].ID, "還少算清運")
	fourth := change(third, 66000)
	if asked := shown().Asked; asked.Objection != "還少算清運" || asked.Before.Total != 64000 {
		t.Fatalf("second objection = %+v", asked)
	}
	env.confirm(fourth, http.StatusOK)
	if shown().Asked != nil {
		t.Fatal("a confirmed work order needs no comparison")
	}
	fifth := change(fourth, 60000)
	if asked := shown().Asked; asked != nil || fifth.WorkOrders[1].Asked != nil || shown().Before.Total != 66000 {
		t.Fatalf("a change after confirming answers no objection: %+v", asked)
	}
}
