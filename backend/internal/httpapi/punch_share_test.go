package httpapi

import (
	"encoding/json"
	"fmt"
	"net/http"
	"slices"
	"strings"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (tc *testClient) punchItem(caseID int64, input store.PunchItemInput) store.PunchItem {
	tc.t.Helper()
	var item store.PunchItem
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/punch-items", caseID), input, http.StatusCreated, &item)
	return item
}

func (tc *testClient) dispatchPunch(caseID int64, trade string) store.PunchDispatch {
	tc.t.Helper()
	var dispatch store.PunchDispatch
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/punch-dispatch", caseID), store.PunchDispatchInput{Trade: trade}, http.StatusOK, &dispatch)
	return dispatch
}

func TestPunchDispatchReusesTheLatestCrewLinkOfThatTrade(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("林宅")
	crewToken := tc.crewLink(caseID, "油漆")
	photo := tc.uploadPhoto(caseID)
	crack := tc.punchItem(caseID, store.PunchItemInput{Location: "主臥", Description: "天花板裂縫", Trade: " 油漆 ", PhotoIDs: []int64{photo.ID}})
	door := tc.punchItem(caseID, store.PunchItemInput{Location: "客浴", Description: "門關不緊", Trade: "木作"})
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/punch-dispatch", caseID), store.PunchDispatchInput{Trade: "水電"}, http.StatusConflict, nil)
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/punch-dispatch", caseID), map[string]any{"trade": "油漆", "extra": 1}, http.StatusBadRequest, nil)

	dispatch := tc.dispatchPunch(caseID, "油漆")
	if dispatch.Kind != store.ShareCrew || dispatch.Token != crewToken || dispatch.CrewName != "李師傅" {
		t.Fatalf("dispatch: %+v", dispatch)
	}
	crew := tc.anonymous()
	var view shareView
	crew.do(http.MethodGet, "/api/share/"+crewToken, nil, http.StatusOK, &view)
	if len(view.Crew.PunchItems) != 1 || view.Crew.PunchItems[0].ID != crack.ID || view.Crew.PunchItems[0].PhotoIDs[0] != photo.ID {
		t.Fatalf("crew punch items: %+v", view.Crew.PunchItems)
	}
	crew.do(http.MethodGet, fmt.Sprintf("/api/share/%s/photos/%d", crewToken, photo.ID), nil, http.StatusOK, nil)
	crew.do(http.MethodPost, fmt.Sprintf("/api/share/%s/punch-items/%d/fix", crewToken, door.ID), store.PunchFixInput{Name: "李師傅"}, http.StatusNotFound, nil)
	crew.uploadPhotoTo(fmt.Sprintf("/api/share/%s/punch-items/%d/photos", crewToken, door.ID), http.StatusNotFound, nil)
}

func TestCrewReportsPunchFixAndDesignerConfirms(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("林宅")
	tc.do(http.MethodPost, "/api/crew-contacts", store.CrewContactInput{Name: "阿明", Trades: []string{"木作"}, Phone: "0911000111"}, http.StatusCreated, nil)
	door := tc.punchItem(caseID, store.PunchItemInput{Location: "客浴", Description: "門關不緊", Trade: "木作"})
	other := tc.punchItem(caseID, store.PunchItemInput{Location: "客廳", Description: "插座蓋歪", Trade: "水電"})

	dispatch := tc.dispatchPunch(caseID, "木作")
	if dispatch.Kind != store.SharePunch || dispatch.CrewName != "阿明" || dispatch.Token == "" {
		t.Fatalf("dispatch: %+v", dispatch)
	}
	if again := tc.dispatchPunch(caseID, "木作"); again.Token != dispatch.Token {
		t.Fatalf("second dispatch made a new link: %+v", again)
	}

	crew := tc.anonymous()
	base := "/api/share/" + dispatch.Token
	var view shareView
	crew.do(http.MethodGet, base, nil, http.StatusOK, &view)
	raw, _ := json.Marshal(view)
	if view.Punch == nil || len(view.Punch.Items) != 1 || view.Punch.Items[0].ID != door.ID || view.Case.ClientName != "" || strings.Contains(string(raw), "0911000111") {
		t.Fatalf("punch view: %s", raw)
	}

	fixPath := fmt.Sprintf("%s/punch-items/%d/fix", base, door.ID)
	photosPath := fmt.Sprintf("%s/punch-items/%d/photos", base, door.ID)
	var photos [4]map[string]int64
	for i := range photos {
		crew.uploadPhotoTo(photosPath, http.StatusCreated, &photos[i])
	}
	designerPhoto := tc.uploadPhoto(caseID)
	crew.do(http.MethodPost, fixPath, store.PunchFixInput{Name: " "}, http.StatusBadRequest, nil)
	crew.do(http.MethodPost, fixPath, store.PunchFixInput{Name: "阿明", PhotoIDs: []int64{photos[0]["id"], photos[1]["id"], photos[2]["id"], photos[3]["id"]}}, http.StatusBadRequest, nil)
	crew.do(http.MethodPost, fixPath, store.PunchFixInput{Name: "阿明", PhotoIDs: []int64{designerPhoto.ID}}, http.StatusBadRequest, nil)
	crew.do(http.MethodPost, fmt.Sprintf("%s/punch-items/%d/fix", base, other.ID), store.PunchFixInput{Name: "阿明"}, http.StatusNotFound, nil)

	crew.do(http.MethodPost, fixPath, store.PunchFixInput{Name: "阿明", Note: "鉸鏈調好了", PhotoIDs: []int64{photos[0]["id"], photos[2]["id"]}}, http.StatusOK, &view)
	report := view.Punch.Items[0].FixReport
	if report == nil || report.By != "阿明" || report.Note != "鉸鏈調好了" || len(report.PhotoIDs) != 2 {
		t.Fatalf("fix report: %+v", report)
	}
	crew.do(http.MethodGet, fmt.Sprintf("%s/photos/%d", base, photos[0]["id"]), nil, http.StatusOK, nil)
	crew.do(http.MethodGet, fmt.Sprintf("%s/photos/%d", base, photos[1]["id"]), nil, http.StatusNotFound, nil)
	crew.do(http.MethodGet, fmt.Sprintf("%s/photos/%d", base, designerPhoto.ID), nil, http.StatusNotFound, nil)

	var items []store.PunchItem
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/punch-items", caseID), nil, http.StatusOK, &items)
	if items[0].ID != door.ID || items[0].Status != store.PunchOpen || items[0].FixReport == nil || len(items[0].FixReport.PhotoIDs) != 2 {
		t.Fatalf("designer sees: %+v", items[0])
	}
	var acceptance shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/acceptance-link", caseID), nil, http.StatusOK, &acceptance)
	var clientView shareView
	tc.anonymous().do(http.MethodGet, "/api/share/"+acceptance.Token, nil, http.StatusOK, &clientView)
	if clientView.Acceptance.Items[0].ID != door.ID || clientView.Acceptance.Items[0].Status != store.PunchOpen || clientView.Acceptance.Items[0].FixReport != nil {
		t.Fatalf("client sees the crew report before the designer confirms: %+v", clientView.Acceptance.Items[0])
	}
	tc.anonymous().do(http.MethodGet, fmt.Sprintf("/api/share/%s/photos/%d", acceptance.Token, photos[0]["id"]), nil, http.StatusNotFound, nil)

	var activities []store.Activity
	tc.do(http.MethodGet, "/api/activity", nil, http.StatusOK, &activities)
	if len(activities) == 0 || activities[0].Kind != store.ActivityPunchFixReported || activities[0].Title != "木作缺失已改善：客浴" || activities[0].By != "阿明" || activities[0].Detail != "鉸鏈調好了" {
		t.Fatalf("activity: %+v", activities)
	}

	tc.do(http.MethodPost, fmt.Sprintf("/api/punch-items/%d/fixed", door.ID), nil, http.StatusOK, nil)
	tc.anonymous().do(http.MethodGet, "/api/share/"+acceptance.Token, nil, http.StatusOK, &clientView)
	if fixed := clientView.Acceptance.Items[1]; fixed.ID != door.ID || fixed.Status != store.PunchFixed || fixed.FixReport != nil || !slices.Equal(fixed.FixedPhotoIDs, []int64{photos[0]["id"], photos[2]["id"]}) {
		t.Fatalf("client after confirm: %+v", clientView.Acceptance.Items)
	}
	clientPhoto := func(id int64, status int) {
		t.Helper()
		tc.anonymous().do(http.MethodGet, fmt.Sprintf("/api/share/%s/photos/%d", acceptance.Token, id), nil, status, nil)
	}
	clientPhoto(photos[0]["id"], http.StatusOK)
	clientPhoto(photos[1]["id"], http.StatusNotFound)
	clientPhoto(designerPhoto.ID, http.StatusNotFound)
	if _, body := tc.anonymous().shareGet("/api/share/" + acceptance.Token); strings.Contains(body, "鉸鏈調好了") || strings.Contains(body, "阿明") {
		t.Fatalf("the client reads what the crew wrote: %s", body)
	}
	crew.do(http.MethodGet, base, nil, http.StatusOK, &view)
	if len(view.Punch.Items) != 0 {
		t.Fatalf("confirmed item still shown to crew: %+v", view.Punch.Items)
	}
	crew.do(http.MethodPost, fixPath, store.PunchFixInput{Name: "阿明"}, http.StatusConflict, nil)
	crew.uploadPhotoTo(photosPath, http.StatusConflict, nil)

	tc.do(http.MethodPost, fmt.Sprintf("/api/punch-items/%d/reopen", door.ID), nil, http.StatusOK, nil)
	clientPhoto(photos[0]["id"], http.StatusNotFound)
}

func TestClientComparesTheFirstPhotoWithThePassedFix(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("林宅")
	before, failed := tc.uploadPhoto(caseID), tc.uploadPhoto(caseID)
	scratch := tc.punchItem(caseID, store.PunchItemInput{Location: "客廳", Description: "刮傷", Trade: "木作", PhotoIDs: []int64{before.ID}})
	recheck := func(key string, input store.PunchRecheckInput) {
		input.ItemID = scratch.ID
		tc.recordQuick(caseID, store.QuickRecordInput{Key: quickKey + key, PunchRecheck: &input}, http.StatusOK)
	}
	recheck("back", store.PunchRecheckInput{Note: "邊角還有", PhotoIDs: []int64{failed.ID}, Mark: &store.PunchMark{X: 0.7, Y: 0.8}})
	dispatch := tc.dispatchPunch(caseID, "木作")
	crew, base := tc.anonymous(), fmt.Sprintf("/api/share/%s/punch-items/%d", dispatch.Token, scratch.ID)
	var fixed map[string]int64
	crew.uploadPhotoTo(base+"/photos", http.StatusCreated, &fixed)
	crew.do(http.MethodPost, base+"/fix", store.PunchFixInput{Name: "阿木", PhotoIDs: []int64{fixed["id"]}}, http.StatusOK, nil)

	var link shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/acceptance-link", caseID), nil, http.StatusOK, &link)
	shown := func() store.PunchItem {
		var view shareView
		tc.anonymous().do(http.MethodGet, "/api/share/"+link.Token, nil, http.StatusOK, &view)
		return view.Acceptance.Items[0]
	}
	if waiting := shown(); !waiting.ReportedFixed || waiting.FixedPhotoIDs != nil || len(waiting.PhotoIDs) != 2 {
		t.Fatalf("before the designer checked: %+v", waiting)
	}
	recheck("pass", store.PunchRecheckInput{Passed: true})
	if passed := shown(); !slices.Equal(passed.FixedPhotoIDs, []int64{fixed["id"]}) || !slices.Equal(passed.PhotoIDs, []int64{before.ID}) || passed.Mark != nil || passed.Recheck != nil {
		t.Fatalf("after it passed: %+v", passed)
	}
}

func TestDesignerSendsPunchFixBack(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("林宅")
	crack := tc.punchItem(caseID, store.PunchItemInput{Description: "牆面裂縫", Trade: "油漆"})
	dispatch := tc.dispatchPunch(caseID, "油漆")
	if dispatch.CrewName != "" {
		t.Fatalf("no contact for the trade should leave the name blank: %+v", dispatch)
	}
	crew := tc.anonymous()
	fixPath := fmt.Sprintf("/api/share/%s/punch-items/%d/fix", dispatch.Token, crack.ID)
	var photo map[string]int64
	crew.uploadPhotoTo(fmt.Sprintf("/api/share/%s/punch-items/%d/photos", dispatch.Token, crack.ID), http.StatusCreated, &photo)
	crew.do(http.MethodPost, fixPath, store.PunchFixInput{Name: "阿華", PhotoIDs: []int64{photo["id"]}}, http.StatusOK, nil)

	var item store.PunchItem
	tc.do(http.MethodPost, fmt.Sprintf("/api/punch-items/%d/reopen", crack.ID), nil, http.StatusOK, &item)
	if item.Status != store.PunchOpen || item.FixReport != nil {
		t.Fatalf("sent back: %+v", item)
	}
	crew.do(http.MethodGet, fmt.Sprintf("/api/share/%s/photos/%d", dispatch.Token, photo["id"]), nil, http.StatusNotFound, nil)
	var view shareView
	crew.do(http.MethodGet, "/api/share/"+dispatch.Token, nil, http.StatusOK, &view)
	if len(view.Punch.Items) != 1 || view.Punch.Items[0].FixReport != nil {
		t.Fatalf("crew after send back: %+v", view.Punch.Items)
	}
}

func TestPunchFixWritesAreRateLimitedPerLink(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("林宅")
	crack := tc.punchItem(caseID, store.PunchItemInput{Description: "牆面裂縫"})
	dispatch := tc.dispatchPunch(caseID, "")
	crew := tc.anonymous()
	fixPath := fmt.Sprintf("/api/share/%s/punch-items/%d/fix", dispatch.Token, crack.ID)
	for range shareWritesPerLink.burst {
		crew.do(http.MethodPost, fixPath, store.PunchFixInput{Name: "阿華"}, http.StatusOK, nil)
	}
	crew.do(http.MethodPost, fixPath, store.PunchFixInput{Name: "阿華"}, http.StatusTooManyRequests, nil)
}

func TestPunchDispatchMatchesTradeWrittenDifferently(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("林宅")
	crewToken := tc.crewLink(caseID, "水電工程")
	socket := tc.punchItem(caseID, store.PunchItemInput{Location: "客廳", Description: "插座蓋歪", Trade: "水電"})
	tc.punchItem(caseID, store.PunchItemInput{Location: "主臥", Description: "燈不亮", Trade: "電工"})

	dispatch := tc.dispatchPunch(caseID, "水電")
	if dispatch.Kind != store.ShareCrew || dispatch.Token != crewToken || dispatch.CrewName != "李師傅" {
		t.Fatalf("dispatch: %+v", dispatch)
	}
	var view shareView
	tc.anonymous().do(http.MethodGet, "/api/share/"+crewToken, nil, http.StatusOK, &view)
	if len(view.Crew.PunchItems) != 1 || view.Crew.PunchItems[0].ID != socket.ID {
		t.Fatalf("crew punch items: %+v", view.Crew.PunchItems)
	}

	otherCase := tc.newCase("陳宅")
	tc.do(http.MethodPost, "/api/crew-contacts", store.CrewContactInput{Name: "阿木", Trades: []string{"木工"}, Phone: "0911000222"}, http.StatusCreated, nil)
	tc.punchItem(otherCase, store.PunchItemInput{Location: "客浴", Description: "門關不緊", Trade: "木作工程"})
	if contact := tc.dispatchPunch(otherCase, "木作工程"); contact.Kind != store.SharePunch || contact.CrewName != "阿木" {
		t.Fatalf("contact dispatch: %+v", contact)
	}
}
