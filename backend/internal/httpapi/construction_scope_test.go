package httpapi

import (
	"context"
	"database/sql"
	"fmt"
	"net/http"
	"slices"
	"testing"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/blob"
	"github.com/Jyunlion/interior_design/backend/internal/domain"
	"github.com/Jyunlion/interior_design/backend/internal/store"
	"github.com/Jyunlion/interior_design/backend/internal/storetest"
)

type scopeFixture struct {
	db       *sql.DB
	tc       *testClient
	client   *testClient
	caseID   int64
	progress string
}

func newScopeFixture(t *testing.T, trades ...string) *scopeFixture {
	t.Helper()
	url := storetest.SchemaURL(t)
	db, err := sql.Open("pgx", url)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = db.Close() })
	photos, err := blob.NewDir(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	dataStore, err := store.Open(context.Background(), url, photos)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = dataStore.Close() })
	tc := newTestClientWithStore(t, dataStore)
	*tc.clock = time.Date(2026, 12, 21, 1, 0, 0, 0, time.UTC)
	tc.login()
	caseID := tc.newCase("林宅")
	items := []map[string]any{}
	for _, trade := range trades {
		items = append(items, item(trade, trade+"施作", "式", 1000, 50000))
	}
	tc.confirmedQuoteVersion(caseID, items...)
	var link shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/progress-link", caseID), nil, http.StatusOK, &link)
	return &scopeFixture{db: db, tc: tc, client: tc.anonymous(), caseID: caseID, progress: "/api/share/" + link.Token}
}

func (f *scopeFixture) finish(trade, startsOn, endsOn string) int64 {
	f.tc.t.Helper()
	id := f.tc.assign(f.caseID, store.CrewAssignmentInput{Trade: trade, CrewName: "阿木", StartsOn: startsOn, EndsOn: endsOn})
	f.report(id)
	f.confirm(id, true)
	return id
}

func (f *scopeFixture) report(id int64) {
	f.tc.t.Helper()
	f.client.do(http.MethodPost, "/api/share/"+f.tc.assignmentLink(id)+"/done", map[string]any{"name": "阿木"}, http.StatusOK, nil)
}

func (f *scopeFixture) confirm(id int64, confirmed bool) {
	f.tc.t.Helper()
	f.tc.do(http.MethodPut, fmt.Sprintf("/api/schedule/%d/done-confirmed", id), store.CrewDoneConfirmInput{Confirmed: confirmed}, http.StatusOK, nil)
}

func (f *scopeFixture) detail() caseDetail {
	f.tc.t.Helper()
	var detail caseDetail
	f.tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d", f.caseID), nil, http.StatusOK, &detail)
	return detail
}

func (f *scopeFixture) expect(step string, phase stagePhase, unscheduled ...string) {
	f.tc.t.Helper()
	detail := f.detail()
	if detail.Stage == nil || detail.Stage.Phase != phase || !slices.Equal(detail.UnscheduledTrades, unscheduled) {
		f.tc.t.Fatalf("%s: designer sees %s %v, want %s %v", step, stageLine(detail.Stage), detail.UnscheduledTrades, phase, unscheduled)
	}
	var view shareView
	f.client.do(http.MethodGet, f.progress, nil, http.StatusOK, &view)
	if view.Progress.Stage == nil || view.Progress.Stage.Phase != phase {
		f.tc.t.Fatalf("%s: client sees %s, want %s", step, stageLine(view.Progress.Stage), phase)
	}
}

func (f *scopeFixture) declareFinished(finished bool, wantStatus int) {
	f.tc.t.Helper()
	f.tc.do(http.MethodPut, fmt.Sprintf("/api/cases/%d/construction-finished", f.caseID), store.ConstructionFinishedInput{Finished: finished}, wantStatus, nil)
}

func TestOneFinishedTradeDoesNotFinishTheWholeCase(t *testing.T) {
	t.Parallel()
	f := newScopeFixture(t, "木作", "泥作", "水電", "廚具", "工程管理費")
	f.finish("木作工程", "2026-12-21", "2026-12-23")
	f.expect("only the carpenter is done", stageUnscheduled, "泥作", "水電", "廚具")
	f.finish("泥作、水電", "2026-12-24", "2026-12-26")
	f.expect("two more trades", stageUnscheduled, "廚具")
	kitchen := f.tc.assign(f.caseID, store.CrewAssignmentInput{Trade: "廚具", StartsOn: "2026-12-28", EndsOn: "2026-12-29"})
	f.expect("the kitchen has a date", stageWorking)
	f.report(kitchen)
	f.expect("the kitchen is reported, not confirmed", stageWorking)
	f.confirm(kitchen, true)
	f.expect("everything is done", stageFinished)
}

func TestDesignerDeclaresConstructionFinished(t *testing.T) {
	t.Parallel()
	f := newScopeFixture(t, "泥作", "窗簾")
	tiler := f.finish("泥作", "2026-12-21", "2026-12-23")
	f.client.do(http.MethodPut, fmt.Sprintf("/api/cases/%d/construction-finished", f.caseID), store.ConstructionFinishedInput{Finished: true}, http.StatusUnauthorized, nil)
	curtains := f.tc.assign(f.caseID, store.CrewAssignmentInput{Trade: "窗簾", StartsOn: "2026-12-28", EndsOn: "2026-12-28"})
	f.confirm(tiler, false)
	f.declareFinished(true, http.StatusConflict)
	f.tc.do(http.MethodDelete, fmt.Sprintf("/api/schedule/%d", curtains), nil, http.StatusNoContent, nil)
	f.declareFinished(true, http.StatusOK)
	f.expect("a report the designer never checked", stageFinished)
	f.declareFinished(false, http.StatusOK)
	f.confirm(tiler, true)
	f.expect("before declaring", stageUnscheduled, "窗簾")
	f.declareFinished(true, http.StatusOK)
	f.expect("declared", stageFinished)
	if f.detail().FinishedAt == nil {
		t.Fatal("the designer must be able to see and undo the declaration")
	}
	f.declareFinished(false, http.StatusOK)
	f.expect("taken back", stageUnscheduled, "窗簾")
	f.declareFinished(true, http.StatusOK)

	*f.tc.clock = f.tc.clock.Add(time.Hour)
	f.tc.approvedChangeOrder(f.caseID, "加做層板", 1000, 8000)
	if left := f.detail().UnscheduledTrades; !slices.Equal(left, []string{"木作"}) {
		t.Fatalf("work agreed after the declaration still needs a crew: %v", left)
	}
}

func TestSendingTheAcceptanceLinkDoesNotSayTheWorkIsDone(t *testing.T) {
	t.Parallel()
	f := newScopeFixture(t, "木作", "泥作")
	f.finish("木作", "2026-12-21", "2026-12-23")
	link := f.acceptanceLink()
	f.expect("a prepared link is not sent yet", stageUnscheduled, "泥作")
	f.sent(link.Token)
	f.expect("only the progress was sent", stageUnscheduled, "泥作")
	f.declareFinished(true, http.StatusOK)
	f.expect("the designer says it is done", stageFinished)
	f.sign(link.Token, http.StatusOK)
	f.expect("accepted", stageAccepted)
}

func TestAcceptanceSentBeforeThisRuleStaysDone(t *testing.T) {
	t.Parallel()
	f := newScopeFixture(t, "木作", "泥作")
	f.finish("木作", "2026-12-21", "2026-12-23")
	link := f.acceptanceLink()
	f.sent(link.Token)
	if _, err := f.db.Exec(`UPDATE share_links SET sent_means_done = TRUE WHERE token = $1`, link.Token); err != nil {
		t.Fatal(err)
	}
	f.expect("an old sent link", stageFinished)
	if again := f.acceptanceLink(); again.WorkLeft != nil || again.Token != link.Token {
		t.Fatalf("opening an old sent link again: %+v", again)
	}
	f.sign(link.Token, http.StatusOK)
	f.expect("accepted", stageAccepted)
}

func (f *scopeFixture) signChange(items ...map[string]any) store.ChangeOrder {
	f.tc.t.Helper()
	*f.tc.clock = f.tc.clock.Add(time.Hour)
	var order store.ChangeOrder
	f.tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/change-orders", f.caseID), map[string]any{"title": "追加", "items": items}, http.StatusCreated, &order)
	f.tc.do(http.MethodPost, fmt.Sprintf("/api/change-orders/%d/send", order.ID), nil, http.StatusOK, &order)
	f.client.do(http.MethodPost, "/api/share/"+order.ShareToken+"/confirm", map[string]string{"name": "業主"}, http.StatusOK, nil)
	return order
}

func (f *scopeFixture) wantAdded(step string, want ...domain.TradeToSchedule) {
	f.tc.t.Helper()
	for place, got := range map[string][]domain.TradeToSchedule{"case page": f.detail().Summary.AddedAfterDone, "home": f.tc.listedCases()[f.caseID].AddedAfterDone} {
		if fmt.Sprint(got) != fmt.Sprint(want) {
			f.tc.t.Fatalf("%s: %s shows %v, want %v", step, place, got, want)
		}
	}
}

func TestChangeOrderSignedAfterTheTradeFinishedNeedsAVisit(t *testing.T) {
	t.Parallel()
	f := newScopeFixture(t, "木作", "泥作")
	carpenter := f.finish("木作", "2026-12-21", "2026-12-23")
	f.tc.assign(f.caseID, store.CrewAssignmentInput{Trade: "泥作", CrewName: "阿土", StartsOn: "2026-12-28"})
	f.signChange(item("木作", "少做層板", "式", -1000, 8000))
	f.wantAdded("a removal")
	f.signChange(item("木作工程", "加做層板", "式", 1000, 8000), item("泥作", "加貼踢腳", "式", 1000, 3000))
	f.signChange(item("木作工程", "層板取消", "式", -1000, 8000))
	f.wantAdded("an addition taken back again")
	f.signChange(item("木作工程", "加做層板", "式", 1000, 8000))
	order := f.signChange(item("木作工程", "加做電視牆", "式", 1000, 30000))
	late := domain.TradeToSchedule{Trade: "木作", ChangeOrders: []int64{order.Number - 1, order.Number}}
	f.wantAdded("signed after the carpenter finished", late)

	visit := f.tc.assign(f.caseID, store.CrewAssignmentInput{Trade: "木作", CrewName: "阿木", StartsOn: "2026-12-29"})
	f.wantAdded("a new visit")
	f.tc.do(http.MethodDelete, fmt.Sprintf("/api/schedule/%d", visit), nil, http.StatusNoContent, nil)
	f.wantAdded("the new visit is cancelled", late)

	link := f.tc.assignmentLink(carpenter)
	base := f.tc.saveWorkOrder(carpenter, workOrder(50000), http.StatusOK)
	f.client.answerWorkOrder(link, base.WorkOrders[0].ID, "confirm", workOrderConfirmRequest{Name: "阿木"}, http.StatusOK)
	extra := workOrder(20000)
	extra.Extra = true
	extra.Lines = []domain.WorkOrderLine{}
	for _, line := range f.tc.caseScheduleEntry(f.caseID, carpenter).WorkOrderExtras {
		if line.QuantityMilli > 0 {
			extra.Lines = append(extra.Lines, line)
		}
	}
	added := f.tc.saveWorkOrder(carpenter, extra, http.StatusOK)
	f.wantAdded("the work order covers it")
	f.tc.do(http.MethodDelete, fmt.Sprintf("/api/schedule/%d/work-orders/%d", carpenter, added.WorkOrders[1].ID), nil, http.StatusOK, nil)
	f.wantAdded("the work order is withdrawn", late)

	f.client.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/no-visit-needed", f.caseID), store.NoVisitNeededInput{Trade: "木作"}, http.StatusUnauthorized, nil)
	f.tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/no-visit-needed", f.caseID), store.NoVisitNeededInput{Trade: "泥作"}, http.StatusConflict, nil)
	f.tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/no-visit-needed", f.caseID), store.NoVisitNeededInput{Trade: "木作"}, http.StatusOK, nil)
	f.wantAdded("no visit is needed")
	next := f.signChange(item("木作", "再加門片", "式", 1000, 5000))
	f.wantAdded("signed after that", domain.TradeToSchedule{Trade: "木作", ChangeOrders: []int64{next.Number}})
}
