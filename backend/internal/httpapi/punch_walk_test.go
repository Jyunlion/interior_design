package httpapi

import (
	"fmt"
	"net/http"
	"strings"
	"testing"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (tc *testClient) punchItems(caseID int64) []store.PunchItem {
	tc.t.Helper()
	var items []store.PunchItem
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/punch-items", caseID), nil, http.StatusOK, &items)
	return items
}

func (tc *testClient) punchRooms(caseID int64) []store.PunchRoom {
	tc.t.Helper()
	var rooms []store.PunchRoom
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/punch-rooms", caseID), nil, http.StatusOK, &rooms)
	return rooms
}

func roomsText(rooms []store.PunchRoom) string {
	parts := make([]string, len(rooms))
	for i, room := range rooms {
		parts[i] = fmt.Sprintf("%s %s %d %t", room.Kind, room.Name, len(room.ItemIDs), room.ClearedAt != nil)
	}
	return strings.Join(parts, "｜")
}

func TestWalkRoomsComeFromTheSpacesOfTheCase(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("大安陳宅")
	tc.do(http.MethodPut, fmt.Sprintf("/api/cases/%d/measurements", caseID), map[string]any{"items": []map[string]any{
		{"name": "客廳", "lengthCm": 420, "widthCm": 360, "heightCm": 280, "note": ""}, {"name": "主臥室", "lengthCm": 420, "widthCm": 360, "heightCm": 280, "note": ""},
	}}, http.StatusOK, nil)
	tc.punchItem(caseID, store.PunchItemInput{Location: "主臥窗邊", Description: "刮傷"})
	tc.punchItem(caseID, store.PunchItemInput{Location: "儲物間", Description: "沒清"})
	tc.punchItem(caseID, store.PunchItemInput{Description: "門歪"})
	if rooms := roomsText(tc.punchRooms(caseID)); rooms != "room 客廳 0 false｜room 主臥室 1 false｜unplaced 儲物間 1 false｜unplaced  1 false" {
		t.Fatalf("rooms: %s", rooms)
	}
	clear := func(key, room string, done bool, status int) {
		tc.recordQuick(caseID, store.QuickRecordInput{Key: quickKey + key, PunchRoom: &store.PunchRoomInput{Room: room, Clear: done}}, status)
	}
	clear("1", "客廳", true, http.StatusOK)
	clear("2", "倉庫", true, http.StatusOK)
	clear("3", " ", true, http.StatusBadRequest)
	if rooms := roomsText(tc.punchRooms(caseID)); rooms != "room 客廳 0 true｜room 主臥室 1 false｜unplaced 儲物間 1 false｜unplaced  1 false｜unplaced 倉庫 0 true" {
		t.Fatalf("rooms after looking: %s", rooms)
	}
	clear("4", "客廳", false, http.StatusOK)
	if rooms := tc.punchRooms(caseID); rooms[0].ClearedAt != nil {
		t.Fatalf("taking it back should leave the room not looked at: %+v", rooms[0])
	}
	other := tc.newCase("別案")
	if rooms := tc.punchRooms(other); len(rooms) != 0 {
		t.Fatalf("another case has its own rooms: %+v", rooms)
	}
}

func TestWalkRoomsTellWhichOnesOnlyDefectsNamed(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("中和吳宅")
	tc.do(http.MethodPut, fmt.Sprintf("/api/cases/%d/measurements", caseID), map[string]any{"items": []map[string]any{
		{"name": "客廳", "lengthCm": 420, "widthCm": 360, "heightCm": 280, "note": ""},
	}}, http.StatusOK, nil)
	tc.punchItem(caseID, store.PunchItemInput{Location: "客廳", Description: "刮傷"})
	tc.punchItem(caseID, store.PunchItemInput{Location: "廚房", Description: "漏水"})
	found := map[string]bool{}
	for _, room := range tc.punchRooms(caseID) {
		found[room.Name] = room.FromDefects
	}
	if len(found) != 2 || found["客廳"] || !found["廚房"] {
		t.Fatalf("only the kitchen is known from its defect: %+v", found)
	}
}

func TestPunchMarkStaysWithItsPhoto(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("大安陳宅")
	first, second := tc.uploadPhoto(caseID), tc.uploadPhoto(caseID)
	input := store.PunchItemInput{Location: "客廳", Description: "刮傷", Trade: "木作", PhotoIDs: []int64{first.ID}, Mark: &store.PunchMark{X: 0.25, Y: 0.5}}
	record := tc.recordQuick(caseID, store.QuickRecordInput{Key: quickKey, PunchItem: &input}, http.StatusOK)
	item := tc.punchItems(caseID)[0]
	if item.ID != record.ID || item.Mark == nil || *item.Mark != (store.PunchMark{PhotoID: first.ID, X: 0.25, Y: 0.5}) {
		t.Fatalf("the mark should be on the first photo: %+v", item.Mark)
	}
	input.Mark = item.Mark
	input.PhotoIDs = []int64{first.ID, second.ID}
	tc.do(http.MethodPut, fmt.Sprintf("/api/punch-items/%d", item.ID), input, http.StatusOK, &item)
	if item.Mark == nil || item.Mark.PhotoID != first.ID {
		t.Fatalf("adding a photo keeps the mark: %+v", item.Mark)
	}
	input.PhotoIDs = []int64{second.ID}
	tc.do(http.MethodPut, fmt.Sprintf("/api/punch-items/%d", item.ID), input, http.StatusOK, &item)
	if tc.punchItems(caseID)[0].Mark != nil {
		t.Fatalf("a mark must not move to another photo: %+v", item.Mark)
	}
	input.Mark = &store.PunchMark{X: 1.2, Y: 0.5}
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/punch-items", caseID), input, http.StatusBadRequest, nil)
}

func TestRecheckPassesOrSendsBackWithAWordAndANewPhoto(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("大安陳宅")
	before, after := tc.uploadPhoto(caseID), tc.uploadPhoto(caseID)
	scratch := tc.punchItem(caseID, store.PunchItemInput{Location: "客廳", Description: "刮傷", Trade: "木作", PhotoIDs: []int64{before.ID}, Mark: &store.PunchMark{X: 0.1, Y: 0.1}})
	gap := tc.punchItem(caseID, store.PunchItemInput{Location: "主臥", Description: "縫隙", Trade: "木作"})
	dispatch := tc.dispatchPunch(caseID, "木作")
	crew := tc.anonymous()
	for _, id := range []int64{scratch.ID, gap.ID} {
		crew.do(http.MethodPost, fmt.Sprintf("/api/share/%s/punch-items/%d/fix", dispatch.Token, id), store.PunchFixInput{Name: "阿木"}, http.StatusOK, nil)
	}
	var link shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/acceptance-link", caseID), nil, http.StatusOK, &link)
	seen := tc.shownPage(link.Token)
	recheck := func(key string, input store.PunchRecheckInput) store.QuickRecord {
		return tc.recordQuick(caseID, store.QuickRecordInput{Key: quickKey + key, PunchRecheck: &input}, http.StatusOK)
	}
	_, waiting := tc.anonymous().shareGet("/api/share/" + link.Token)
	if strings.Count(waiting, `"reportedFixed":true`) != 2 || strings.Contains(waiting, "阿木") {
		t.Fatalf("the client should only see that the crew reported both: %s", waiting)
	}
	*tc.clock = tc.clock.Add(time.Hour)
	recheck("pass", store.PunchRecheckInput{ItemID: gap.ID, Passed: true})
	recheck("back", store.PunchRecheckInput{ItemID: scratch.ID, Note: " 邊角還有 ", PhotoIDs: []int64{after.ID}, Mark: &store.PunchMark{X: 0.7, Y: 0.8}})
	items := tc.punchItems(caseID)
	back, passed := items[0], items[1]
	if passed.ID != gap.ID || passed.Status != store.PunchFixed || passed.FixedAt == nil || passed.Recheck != nil {
		t.Fatalf("passed: %+v", passed)
	}
	if back.Status != store.PunchOpen || back.FixReport != nil || back.Recheck == nil || back.Recheck.Note != "邊角還有" || back.Recheck.PhotoID != after.ID || len(back.PhotoIDs) != 2 || back.Mark == nil || back.Mark.PhotoID != after.ID {
		t.Fatalf("sent back: %+v %+v", back, back.Mark)
	}
	fixedAt := *passed.FixedAt
	*tc.clock = tc.clock.Add(time.Hour)
	recheck("again", store.PunchRecheckInput{ItemID: gap.ID, Passed: true})
	if later := tc.punchItems(caseID)[1]; !later.FixedAt.Equal(fixedAt) {
		t.Fatalf("passing twice moved the day it was fixed: %v", later.FixedAt)
	}
	other := tc.newCase("別案")
	tc.recordQuick(other, store.QuickRecordInput{Key: quickKey + "other", PunchRecheck: &store.PunchRecheckInput{ItemID: scratch.ID, Passed: true}}, http.StatusOK)
	if tc.punchItems(caseID)[0].Status != store.PunchOpen {
		t.Fatal("another case must not settle this defect")
	}

	var view shareView
	crew.do(http.MethodGet, "/api/share/"+dispatch.Token, nil, http.StatusOK, &view)
	shared := view.Punch.Items[0]
	if len(view.Punch.Items) != 1 || shared.Mark == nil || shared.Mark.PhotoID != after.ID || shared.Recheck == nil || shared.Recheck.Note != "邊角還有" {
		t.Fatalf("the crew should see where and what is left: %+v", shared)
	}
	crew.do(http.MethodGet, fmt.Sprintf("/api/share/%s/photos/%d", dispatch.Token, after.ID), nil, http.StatusOK, nil)
	_, body := tc.anonymous().shareGet("/api/share/" + link.Token)
	if strings.Contains(body, "邊角還有") || strings.Contains(body, `"recheck"`) || strings.Contains(body, `"reportedFixed"`) {
		t.Fatalf("the client link shows what was said to the crew: %s", body)
	}
	if !strings.Contains(body, fmt.Sprintf(`"mark":{"photoId":%d`, after.ID)) {
		t.Fatalf("the client should see where the defect is: %s", body)
	}
	if tc.shownPage(link.Token) == seen {
		t.Fatal("a new photo and a fixed defect change what the client signs for")
	}
	var withSummary store.CaseWithSummary
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d", caseID), nil, http.StatusOK, &withSummary)
	if withSummary.Summary.OpenPunchItems != 1 {
		t.Fatalf("open defects = %d", withSummary.Summary.OpenPunchItems)
	}
}

func TestRecheckPhotoBelongsToTheLatestTry(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("大安陳宅")
	before, after := tc.uploadPhoto(caseID), tc.uploadPhoto(caseID)
	input := store.PunchItemInput{Location: "客廳", Description: "刮傷", Trade: "木作", PhotoIDs: []int64{before.ID}}
	item := tc.punchItem(caseID, input)
	recheckPhoto := func() int64 { return tc.punchItems(caseID)[0].Recheck.PhotoID }
	sendBack := func(key string, photos ...int64) {
		tc.recordQuick(caseID, store.QuickRecordInput{Key: quickKey + key, PunchRecheck: &store.PunchRecheckInput{ItemID: item.ID, Note: "只改一半", PhotoIDs: photos}}, http.StatusOK)
	}
	sendBack("first", after.ID)
	if recheckPhoto() != after.ID {
		t.Fatalf("recheck photo = %d", recheckPhoto())
	}
	tc.do(http.MethodPut, fmt.Sprintf("/api/punch-items/%d", item.ID), input, http.StatusOK, nil)
	if recheckPhoto() != 0 {
		t.Fatal("a photo taken off the defect must not stay with the recheck")
	}
	sendBack("second", after.ID)
	sendBack("third")
	if recheckPhoto() != 0 {
		t.Fatal("the photo of an earlier recheck must not stand for the latest one")
	}
}
