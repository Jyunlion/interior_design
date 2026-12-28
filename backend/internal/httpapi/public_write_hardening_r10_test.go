package httpapi

import (
	"encoding/json"
	"fmt"
	"net/http"
	"strings"
	"testing"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func TestAnOldSelectionsPageGetsAClearMessageInsteadOfASilentPass(t *testing.T) {
	t.Parallel()
	sc := newSelectionCase(t)
	priced := sc.addSelection(sc.caseID, store.SelectionInput{Location: "客廳", Item: "地板", Spec: "海島型", PriceDelta: delta(12000)})
	plain := sc.addSelection(sc.caseID, store.SelectionInput{Location: "客浴", Item: "鏡櫃", Spec: "白色"})
	for name, body := range map[string]string{
		"without a total": fmt.Sprintf(`{"name":"陳小姐","choices":[%d]}`, plain.ID),
		"with a total":    fmt.Sprintf(`{"name":"陳小姐","choices":[%d,%d],"replies":[],"priceTotal":12000}`, priced.ID, plain.ID),
	} {
		message := sc.anonymous().refusal("/api/share/"+sc.link+"/confirm", json.RawMessage(body))
		if !strings.Contains(message, "這一頁是舊的") || !strings.Contains(message, "請重新整理頁面") {
			t.Errorf("%s: %s", name, message)
		}
	}
	if waiting := sc.waitingSelections(sc.caseID); len(waiting) != 2 {
		t.Fatalf("waiting = %v", waiting)
	}
}

func TestSelectionReplyRefusesAnotherCasesSelections(t *testing.T) {
	t.Parallel()
	sc := newSelectionCase(t)
	own := sc.addSelection(sc.caseID, store.SelectionInput{Location: "客廳", Item: "地板", Spec: "海島型"})
	otherCase := sc.newCase("別案")
	other := sc.addSelection(otherCase, store.SelectionInput{Location: "客廳", Item: "地板", Spec: "超耐磨"})
	sc.answer(http.StatusConflict, confirmRequest{Choices: []int64{other.ID}})
	sc.answer(http.StatusConflict, confirmRequest{Replies: []store.SelectionReply{{SelectionID: other.ID, None: true, Comment: "不要"}}})
	sc.answer(http.StatusOK, confirmRequest{Choices: []int64{own.ID, other.ID}})
	var selections []store.Selection
	sc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/selections", otherCase), nil, http.StatusOK, &selections)
	if len(selections) != 1 || selections[0].Status != store.SelectionDraft || selections[0].ClientComment != "" {
		t.Fatalf("another case's selection changed: %+v", selections)
	}
}

func TestReportingAndWithdrawingCrewIssuesIsLimited(t *testing.T) {
	t.Parallel()
	env := newCrewIssueEnv(t)
	const allowed = 60
	report := shareWrite{method: http.MethodPost, path: "/api/share/" + env.token + "/crew-issues", body: `{"name":"阿明","description":"看錯了"}`}
	for i := range allowed + 1 {
		*env.clock = env.clock.Add(time.Minute)
		want := http.StatusCreated
		if i == allowed {
			want = http.StatusConflict
		}
		if status := env.crew.writeStatus(report); status != want {
			t.Fatalf("report %d: status %d, want %d", i+1, status, want)
		}
		if i == allowed {
			return
		}
		var view shareView
		env.crew.do(http.MethodGet, "/api/share/"+env.token, nil, http.StatusOK, &view)
		env.crew.do(http.MethodPost, fmt.Sprintf("/api/share/%s/crew-issues/%d/withdraw", env.token, view.Crew.Issues[0].ID), nil, http.StatusOK, nil)
	}
}

func TestRoundTenPublicTextRefusesWhatTheDatabaseCannotStore(t *testing.T) {
	t.Parallel()
	sc := newSelectionCase(t)
	floor := sc.addSelection(sc.caseID, store.SelectionInput{Location: "客廳", Item: "地板", Spec: "海島型"})
	agreement := sc.sentAgreement(sc.caseID, agreementInput())
	crew := sc.assignmentLink(sc.assign(sc.caseID, store.CrewAssignmentInput{Trade: "泥作", StartsOn: "2026-12-04", EndsOn: "2026-12-06"}))
	site := sc.siteToTakeOver()
	leaving := sc.siteToLeave()
	client := sc.anonymous()
	for name, write := range map[string]shareWrite{
		"selection comment":  {method: http.MethodPost, path: "/api/share/" + sc.link + "/confirm", body: fmt.Sprintf(`{"name":"陳小姐","choices":[%d],"replies":[{"selectionId":%d,"none":false,"comment":"淺\u0000色"}],"seen":[%q]}`, floor.ID, floor.ID, sc.seenSelections(sc.link)[0])},
		"selection question": {method: http.MethodPost, path: "/api/share/" + sc.link + "/requests", body: fmt.Sprintf(`{"name":"陳小姐","description":"會\u0000滑嗎","selectionId":%d}`, floor.ID)},
		"agreement question": {method: http.MethodPost, path: "/api/share/" + agreement.ShareToken + "/requests", body: `{"name":"陳小姐","description":"分\u0000期"}`},
		"take-over problem":  {method: http.MethodPost, path: "/api/share/" + site.token + "/take-over", body: fmt.Sprintf(`{"name":"阿明","description":"板\u0000縫","seen":%q}`, site.seen)},
		"leaving name":       {method: http.MethodPost, path: "/api/share/" + leaving.token + "/leave", body: fmt.Sprintf(`{"name":"阿\u0000明","last":true,"seen":%q}`, leaving.seen)},
		"crew issue":         {method: http.MethodPost, path: "/api/share/" + crew + "/crew-issues", body: `{"name":"阿明","description":"漏\u0000水"}`},
	} {
		if status := client.writeStatus(write); status != http.StatusBadRequest {
			t.Errorf("%s with a null character: status %d, want 400", name, status)
		}
	}
	for name, path := range map[string]string{
		"crew issue on a client link": "/api/share/" + sc.link + "/crew-issues",
		"take-over on a client link":  "/api/share/" + sc.link + "/take-over",
		"leaving on a client link":    "/api/share/" + sc.link + "/leave",
		"crew photo on a client link": "/api/share/" + agreement.ShareToken + "/crew-issue-photos",
		"question on a crew link":     "/api/share/" + crew + "/requests",
	} {
		if status := client.writeStatus(shareWrite{method: http.MethodPost, path: path, body: `{"name":"阿明","description":"測試"}`}); status != http.StatusBadRequest {
			t.Errorf("%s: status %d, want 400", name, status)
		}
	}
	if status := client.writeStatus(shareWrite{method: http.MethodPost, path: "/api/share/" + sc.link + "/requests", body: `{"name":"阿明","description":"測試"}`}); status != http.StatusConflict {
		t.Errorf("question about no selection: status %d, want 409", status)
	}
	if status := client.writeStatus(shareWrite{method: http.MethodPost, path: "/api/share-links/" + sc.link + "/sent"}); status != http.StatusUnauthorized {
		t.Errorf("marking a link as sent without login: status %d", status)
	}
}

func TestCrewDrawingThumbnailsStayInsideTheirCase(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID, otherCase := tc.newCase("本案"), tc.newCase("別案")
	crew := tc.assignmentLink(tc.assign(caseID, store.CrewAssignmentInput{Trade: "水電", StartsOn: "2026-12-04", EndsOn: "2026-12-06"}))
	upload := func(id int64, category string, groupID int64) store.CaseDocument {
		return tc.uploadDocument(id, map[string]string{"title": "圖", "category": category, "groupId": fmt.Sprint(groupID)}, "application/pdf", "%PDF-1.4 plan", http.StatusCreated)
	}
	first := upload(caseID, "drawing", 0)
	latest := upload(caseID, "drawing", first.GroupID)
	for name, tt := range map[string]struct {
		id     int64
		status int
	}{
		"latest drawing":       {latest.ID, http.StatusOK},
		"older version":        {first.ID, http.StatusNotFound},
		"contract":             {upload(caseID, "contract", 0).ID, http.StatusNotFound},
		"another case drawing": {upload(otherCase, "drawing", 0).ID, http.StatusNotFound},
	} {
		if status := tc.anonymous().writeStatus(shareWrite{method: http.MethodGet, path: fmt.Sprintf("/api/share/%s/documents/%d?size=thumb", crew, tt.id)}); status != tt.status {
			t.Errorf("%s: status %d, want %d", name, status, tt.status)
		}
	}
}
