package httpapi

import (
	"encoding/json"
	"fmt"
	"net/http"
	"slices"
	"strings"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (tc *testClient) siteWall(caseID int64) siteWallDesk {
	tc.t.Helper()
	var desk siteWallDesk
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/site-wall", caseID), nil, http.StatusOK, &desk)
	return desk
}

func (tc *testClient) siteWallLink(method, path string, caseID int64) store.SiteWallLink {
	tc.t.Helper()
	var link store.SiteWallLink
	tc.do(method, fmt.Sprintf("/api/cases/%d/site-wall-link%s", caseID, path), nil, http.StatusOK, &link)
	return link
}

func (tc *testClient) wallCase() int64 {
	tc.t.Helper()
	var c store.CaseWithSummary
	tc.do(http.MethodPost, "/api/cases", map[string]any{"name": "大安陳宅", "clientName": "陳美玲", "clientPhone": "0912345678", "address": "台北市大安區和平東路 1 號",
		"siteRules": "搬料鋪保護板\n大門密碼 1234#\n陳小姐早上在家", "workHours": "09:00–17:00"}, http.StatusCreated, &c)
	pay := int64(48000)
	for _, visit := range []store.CrewAssignmentInput{
		{Trade: "水電", CrewName: "阿明師傅", CrewPhone: "0922000111", StartsOn: "2026-12-07", EndsOn: "2026-12-09", AgreedPay: &pay, Note: "鑰匙在信箱", Standards: []string{"開關離地 120 公分", "後門密碼 9876"}},
		{Trade: "木作", CrewName: "木工老李", StartsOn: "2026-12-14", EndsOn: "2026-12-18", Standards: []string{"陳小姐的衣櫃先放樣"}},
		{Trade: "水電工程", CrewName: "阿明師傅", StartsOn: "2026-12-21", EndsOn: "2026-12-22", Standards: []string{"開關離地 120 公分"}},
	} {
		tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/schedule", c.ID), visit, http.StatusCreated, nil)
	}
	return c.ID
}

func TestSiteWallGroupsTradesAndMarksNotesStrangersMustNotRead(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.wallCase()

	desk := tc.siteWall(caseID)
	if want := []domain.WallLine{{Text: "搬料鋪保護板"}, {Text: "大門密碼 1234#", Private: domain.WallCode}, {Text: "陳小姐早上在家", Private: domain.WallClient}}; !slices.Equal(desk.Notes, want) {
		t.Errorf("notes = %+v", desk.Notes)
	}
	if desk.WorkHours != "09:00–17:00" || len(desk.Trades) != 2 {
		t.Fatalf("hours %q, trades %+v", desk.WorkHours, desk.Trades)
	}
	electric, wood := desk.Trades[0], desk.Trades[1]
	if electric.Trade != "水電" || len(electric.Visits) != 2 || electric.Visits[1].StartsOn != "2026-12-21" {
		t.Errorf("electric visits = %+v", electric.Visits)
	}
	if !slices.Equal(electric.Standards, []string{"開關離地 120 公分"}) || electric.StandardsHeld != 1 {
		t.Errorf("electric standards = %v, held %d", electric.Standards, electric.StandardsHeld)
	}
	if !slices.Equal(wood.Standards, []string{"業主的衣櫃先放樣"}) {
		t.Errorf("wood standards = %v", wood.Standards)
	}
}

func TestSiteWallPrintsOnlySizesTheClientConfirmed(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.wallCase()

	outlets := tc.sentOutlets(caseID, outletSpec("客廳", "雙插", 2, 30, "電視旁"))
	waiting := tc.siteWall(caseID).Trades[0]
	if len(waiting.Outlets) != 0 || !waiting.OutletsOpen {
		t.Fatalf("unconfirmed outlets = %+v, open %v", waiting.Outlets, waiting.OutletsOpen)
	}
	tc.confirmOutlets(outlets, store.OutletsReply{}, http.StatusOK)
	confirmed := tc.siteWall(caseID)
	if electric := confirmed.Trades[0]; len(electric.Outlets) != 1 || electric.OutletsOpen {
		t.Errorf("confirmed outlets = %+v, open %v", electric.Outlets, electric.OutletsOpen)
	}
	if wood := confirmed.Trades[1]; len(wood.Outlets) != 0 || wood.OutletsOpen || wood.CabinetsOpen {
		t.Errorf("carpenter got %+v", wood)
	}
}

func TestSiteWallLinkShowsTheLatestDatesAndNothingPrivate(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.wallCase()
	if link := tc.siteWall(caseID).Link; link.Token != "" || link.Stopped {
		t.Fatalf("link before the first print = %+v", link)
	}
	link := tc.siteWallLink(http.MethodPost, "", caseID)
	if again := tc.siteWallLink(http.MethodPost, "", caseID); again != link {
		t.Fatalf("printing again changed the link: %+v vs %+v", again, link)
	}

	stranger := tc.anonymous()
	var raw json.RawMessage
	stranger.do(http.MethodGet, "/api/share/"+link.Token, nil, http.StatusOK, &raw)
	for _, secret := range []string{"1234", "9876", "密碼", "鑰匙", "陳", "0912345678", "和平東路", "阿明", "老李", "0922000111", "48000", "保護板"} {
		if strings.Contains(string(raw), secret) {
			t.Errorf("a stranger who scans the paper reads %q", secret)
		}
	}
	for _, action := range []string{"confirm", "done", "reschedule"} {
		stranger.do(http.MethodPost, "/api/share/"+link.Token+"/"+action, map[string]any{"name": "路人"}, http.StatusBadRequest, nil)
	}

	visit := tc.siteWall(caseID).Trades[1].Visits[0]
	tc.do(http.MethodPut, fmt.Sprintf("/api/schedule/%d", visit.ID), store.CrewAssignmentInput{Trade: "木作", StartsOn: "2026-12-28", EndsOn: "2026-12-30"}, http.StatusOK, nil)
	wall := stranger.shareView(link.Token).SiteWall
	if wall == nil || wall.Ended || !slices.ContainsFunc(wall.Trades, func(trade store.SiteWallTrade) bool {
		return trade.Trade == "木作" && trade.Visits[0].StartsOn == "2026-12-28"
	}) {
		t.Fatalf("scanned page = %+v", wall)
	}
}

func TestSiteWallLinkCanBeRenewedAndStopped(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.wallCase()
	old := tc.siteWallLink(http.MethodPost, "", caseID)
	renewed := tc.siteWallLink(http.MethodPost, "/renew", caseID)
	if renewed.Token == "" || renewed.Token == old.Token {
		t.Fatalf("renewed link = %+v", renewed)
	}
	var closed errorResponse
	tc.anonymous().do(http.MethodGet, "/api/share/"+old.Token, nil, http.StatusNotFound, &closed)
	if !strings.Contains(closed.Message, "QR code 停用了") {
		t.Errorf("old paper says %q", closed.Message)
	}
	tc.siteWallLink(http.MethodDelete, "", caseID)
	if link := tc.siteWall(caseID).Link; link.Token != "" || !link.Stopped {
		t.Errorf("stopped link = %+v", link)
	}
	tc.anonymous().do(http.MethodGet, "/api/share/"+renewed.Token, nil, http.StatusNotFound, nil)
}

func TestSiteWallLinkIsEmptyAfterTheCaseIsArchived(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.wallCase()
	link := tc.siteWallLink(http.MethodPost, "", caseID)
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/archive", caseID), nil, http.StatusOK, nil)
	if wall := tc.anonymous().shareView(link.Token).SiteWall; wall == nil || !wall.Ended || len(wall.Trades) != 0 {
		t.Errorf("archived case still shows %+v", wall)
	}
}

func TestSiteWallNeedsTheDesigner(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.wallCase()
	stranger := tc.anonymous()
	stranger.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/site-wall", caseID), nil, http.StatusUnauthorized, nil)
	stranger.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/site-wall-link", caseID), nil, http.StatusUnauthorized, nil)
	tc.do(http.MethodGet, "/api/cases/999999/site-wall", nil, http.StatusNotFound, nil)
}

func TestSiteWallGivesEachCabinetToTheTradeThatMakesIt(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.wallCase()
	made := cabinetSpec("玄關", "鞋櫃", 120)
	made.Kind = store.CabinetSystem
	tc.confirmCabinets(tc.sentCabinets(caseID, made), store.CabinetsReply{}, http.StatusOK)
	if wood := tc.siteWall(caseID).Trades[1]; len(wood.Cabinets) != 1 {
		t.Fatalf("nobody else is scheduled, so the carpenter should see the cabinet: %+v", wood.Cabinets)
	}
	tc.scheduleTrade(caseID, "系統櫃", "2026-12-28")
	desk := tc.siteWall(caseID)
	if len(desk.Trades[1].Cabinets) != 0 || len(desk.Trades[2].Cabinets) != 1 {
		t.Errorf("carpenter %+v, cabinet maker %+v", desk.Trades[1].Cabinets, desk.Trades[2].Cabinets)
	}
}

func TestSiteWallPrintsLightsTheClientConfirmed(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.wallCase()

	lights := tc.sentLights(caseID, lightSpec("客廳", "嵌燈", 8, 9))
	if waiting := tc.siteWall(caseID).Trades[0]; len(waiting.Lights) != 0 || !waiting.LightsOpen {
		t.Fatalf("unconfirmed lights = %+v, open %v", waiting.Lights, waiting.LightsOpen)
	}
	tc.confirmLights(lights, store.LightsReply{}, http.StatusOK)
	confirmed := tc.siteWall(caseID)
	if electric := confirmed.Trades[0]; len(electric.Lights) != 1 || electric.LightsOpen {
		t.Errorf("confirmed lights = %+v, open %v", electric.Lights, electric.LightsOpen)
	}
	if wood := confirmed.Trades[1]; len(wood.Lights) != 0 || wood.LightsOpen {
		t.Errorf("carpenter got %+v", wood)
	}
}

func TestCaseHistoryShowsConfirmedLights(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.wallCase()
	tc.confirmLights(tc.sentLights(caseID, lightSpec("客廳", "嵌燈", 8, 9)), store.LightsReply{}, http.StatusOK)

	var history store.CaseHistory
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/history", caseID), nil, http.StatusOK, &history)
	confirmed := slices.IndexFunc(history.Events, func(event store.CaseEvent) bool {
		return event.Kind == store.EventConfirmed && event.Document.Kind == string(store.ShareLights)
	})
	if confirmed < 0 {
		t.Fatalf("no confirmed lights in %+v", history.Events)
	}
	if lines := history.Events[confirmed].Lines; len(lines) != 1 || !strings.Contains(lines[0].Text, "嵌燈") || !strings.Contains(lines[0].Text, "×8，9W") {
		t.Errorf("lines = %+v", lines)
	}
}
