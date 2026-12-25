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

func (tc *testClient) tagDrawing(id int64, wantStatus int, trades ...string) store.CaseDocument {
	tc.t.Helper()
	var document store.CaseDocument
	tc.do(http.MethodPut, fmt.Sprintf("/api/documents/%d/trades", id), store.DocumentTradesInput{Trades: trades}, wantStatus, &document)
	return document
}

func TestDrawingTradesFollowTheDocumentAndStayAwayFromClients(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	client := tc.anonymous()
	caseID := tc.newCase("林宅")
	pdf := func(fields map[string]string, status int) store.CaseDocument {
		return tc.uploadDocument(caseID, fields, "application/pdf", "%PDF-1.4", status)
	}
	wiring := pdf(map[string]string{"title": "水電配置圖", "category": "drawing", "trades": " 弱電標籤 "}, http.StatusCreated)
	if !slices.Equal(wiring.Trades, []string{"弱電標籤"}) {
		t.Fatalf("uploaded tags = %v", wiring.Trades)
	}
	if plain := pdf(map[string]string{"title": "平面圖", "category": "drawing"}, http.StatusCreated); len(plain.Trades) != 0 {
		t.Fatalf("untagged drawing = %v", plain.Trades)
	}
	pdf(map[string]string{"title": "合約", "category": "contract", "trades": "水電"}, http.StatusBadRequest)
	contract := pdf(map[string]string{"title": "合約", "category": "contract"}, http.StatusCreated)
	tc.tagDrawing(contract.ID, http.StatusBadRequest, "水電")
	tc.tagDrawing(wiring.ID, http.StatusBadRequest, strings.Repeat("水", 21))
	tc.tagDrawing(9999, http.StatusNotFound, "水電")
	client.do(http.MethodPut, fmt.Sprintf("/api/documents/%d/trades", wiring.ID), store.DocumentTradesInput{}, http.StatusUnauthorized, nil)

	second := pdf(map[string]string{"groupId": fmt.Sprint(wiring.GroupID)}, http.StatusCreated)
	if !slices.Equal(second.Trades, wiring.Trades) {
		t.Fatalf("a new version lost the tags: %v", second.Trades)
	}
	if tagged := tc.tagDrawing(second.ID, http.StatusOK, "水電工程", "水電", "弱電標籤"); !slices.Equal(tagged.Trades, []string{"水電工程", "弱電標籤"}) {
		t.Fatalf("tags = %v", tagged.Trades)
	}
	tc.do(http.MethodDelete, fmt.Sprintf("/api/documents/%d", second.ID), nil, http.StatusNoContent, nil)
	var documents []store.CaseDocument
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/documents", caseID), nil, http.StatusOK, &documents)
	index := slices.IndexFunc(documents, func(document store.CaseDocument) bool { return document.ID == wiring.ID })
	if index < 0 || !slices.Equal(documents[index].Trades, []string{"水電工程", "弱電標籤"}) {
		t.Fatalf("tags belong to the document, not one version: %+v", documents)
	}

	var progress, file shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/progress-link", caseID), nil, http.StatusOK, &progress)
	tc.do(http.MethodPost, fmt.Sprintf("/api/documents/%d/link", wiring.ID), nil, http.StatusOK, &file)
	for _, token := range []string{progress.Token, file.Token, tc.requestDrawingApproval(wiring.ID, http.StatusOK)} {
		if _, body := client.fetch("/api/share/" + token); !strings.Contains(string(body), "水電配置圖") || strings.Contains(string(body), "弱電標籤") {
			t.Fatalf("client link shows tags: %s", body)
		}
	}
}

func TestCrewLinkAndMessagesUseDrawingTrades(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	*tc.clock = time.Date(2026, 12, 21, 1, 0, 0, 0, time.UTC)
	tc.login()
	caseID := tc.newCase("林宅")
	electrician := tc.assign(caseID, store.CrewAssignmentInput{Trade: "水電", StartsOn: "2026-12-22", EndsOn: "2026-12-24"})
	drawing := func(title string, trades ...string) store.CaseDocument {
		document := tc.uploadDocument(caseID, map[string]string{"title": title, "category": "drawing"}, "application/pdf", "%PDF-1.4", http.StatusCreated)
		return tc.tagDrawing(document.ID, http.StatusOK, trades...)
	}
	plan, wiring, carpentry := drawing("平面圖"), drawing("配電圖", "水電工程"), drawing("木作立面圖", "木作")

	var link crewLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/schedule/%d/link", electrician), nil, http.StatusOK, &link)
	if !slices.Equal(link.Drawings, []string{"配電圖"}) {
		t.Fatalf("named drawings = %v", link.Drawings)
	}
	other := tc.newCase("只有木作圖")
	document := tc.uploadDocument(other, map[string]string{"title": "木作立面圖", "category": "drawing"}, "application/pdf", "%PDF-1.4", http.StatusCreated)
	tc.tagDrawing(document.ID, http.StatusOK, "木作")
	painter := tc.assign(other, store.CrewAssignmentInput{Trade: "油漆", StartsOn: "2026-12-25", EndsOn: "2026-12-26"})
	forPainter := func() crewLinkResponse {
		var answer crewLinkResponse
		tc.do(http.MethodPost, fmt.Sprintf("/api/schedule/%d/link", painter), nil, http.StatusOK, &answer)
		return answer
	}
	if forPainter().HasDrawings {
		t.Fatal("a drawing for another trade is not one for the painter")
	}
	tc.uploadDocument(other, map[string]string{"title": "平面圖", "category": "drawing"}, "application/pdf", "%PDF-1.4", http.StatusCreated)
	if answer := forPainter(); !answer.HasDrawings || len(answer.Drawings) != 0 {
		t.Fatalf("an untagged drawing is for every crew: %+v", answer)
	}
	var reminders store.DayReminders
	tc.do(http.MethodGet, "/api/day-reminders?day=2026-12-22", nil, http.StatusOK, &reminders)
	if len(reminders.Crews) != 1 || !slices.Equal(reminders.Crews[0].Drawings, []string{"配電圖"}) {
		t.Fatalf("reminders = %+v", reminders.Crews)
	}
	var view shareView
	tc.anonymous().do(http.MethodGet, "/api/share/"+link.Token, nil, http.StatusOK, &view)
	tags := map[string][]string{}
	for _, shown := range view.Crew.Drawings {
		tags[shown.Title] = shown.Trades
	}
	if len(tags) != 3 || len(tags["平面圖"]) != 0 || !slices.Equal(tags["木作立面圖"], []string{"木作"}) {
		t.Fatalf("crew drawings = %v", tags)
	}

	for _, document := range []store.CaseDocument{plan, wiring, carpentry} {
		tc.markShareSent(tc.requestDrawingApproval(document.ID, http.StatusOK))
	}
	missing := []string{}
	for _, gap := range tc.crewReadiness(caseID)[0].Gaps {
		if gap.Kind == store.GapDrawing {
			missing = append(missing, gap.Names...)
		}
	}
	if !slices.Equal(missing, []string{"平面圖 第 1 版", "配電圖 第 1 版"}) {
		t.Fatalf("unsigned drawings before entry = %v", missing)
	}

	*tc.clock = tc.clock.AddDate(0, 0, 3)
	tc.login()
	tc.assign(caseID, store.CrewAssignmentInput{Trade: "水電", StartsOn: "2026-12-26", EndsOn: "2026-12-27"})
	if summary := tc.listedCases()[caseID]; summary.DrawingRemindsDue != 3 || summary.DrawingRemindsBlocking != 2 || summary.DrawingsWaiting != 3 {
		t.Fatalf("the carpentry drawing still needs its own reminder: waiting %d, due %d, blocking %d", summary.DrawingsWaiting, summary.DrawingRemindsDue, summary.DrawingRemindsBlocking)
	}
}
