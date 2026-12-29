package httpapi

import (
	"fmt"
	"net/http"
	"slices"
	"strings"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (tc *testClient) weekly(caseID int64) store.WeeklyReports {
	tc.t.Helper()
	var view store.WeeklyReports
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/weekly-reports", caseID), nil, http.StatusOK, &view)
	return view
}

func (tc *testClient) sendWeekly(caseID int64, input store.WeeklyReportInput, status int) sentWeeklyReport {
	tc.t.Helper()
	var sent sentWeeklyReport
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/weekly-reports", caseID), input, status, &sent)
	return sent
}

func (tc *testClient) dayLog(caseID int64, day string, change func(*store.SiteLogInput)) store.SiteLog {
	tc.t.Helper()
	input := store.SiteLogInput{LogDate: day, Summary: "磁磚完成一半", PhotoIDs: []int64{tc.uploadPhoto(caseID).ID}}
	if change != nil {
		change(&input)
	}
	var log store.SiteLog
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/site-logs", caseID), input, http.StatusCreated, &log)
	return log
}

func (tc *testClient) clientWeekly(token string) []store.WeeklyReport {
	tc.t.Helper()
	var view shareView
	tc.anonymous().do(http.MethodGet, "/api/share/"+token, nil, http.StatusOK, &view)
	return view.Progress.Weekly
}

func weeklyPhotos(ids ...int64) []store.WeeklyReportPhotoInput {
	photos := []store.WeeklyReportPhotoInput{}
	for _, id := range ids {
		photos = append(photos, store.WeeklyReportPhotoInput{PhotoID: id})
	}
	return photos
}

func TestWeeklyReportStaysAsSentOnTheClientPage(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("王宅")
	tc.assign(caseID, store.CrewAssignmentInput{Trade: "泥作", CrewName: "阿土", StartsOn: "2026-11-20", EndsOn: "2026-12-10"})
	today := tc.weekly(caseID)
	if today.WeekNo != 2 || today.Off || today.Draft != nil || len(today.Sent) != 0 {
		t.Fatalf("before sending = %+v", today)
	}
	log := tc.dayLog(caseID, today.To, nil)
	photo := log.PhotoIDs[0]
	report := store.WeeklyReportInput{Photos: []store.WeeklyReportPhotoInput{{PhotoID: photo, Caption: " 浴室  牆面 "}}, Words: "磁磚貼上去，家的顏色出來了", Done: "磁磚完成一半\n\n 泥作收邊 ", Progress: "進度 40%", Coming: "木作進場", Asks: "選廚房水槽"}

	sent := tc.sendWeekly(caseID, report, http.StatusOK)
	if again := tc.sendWeekly(caseID, report, http.StatusOK); len(again.Sent) != 1 || again.Token != sent.Token {
		t.Fatalf("a second tap sent another report: %+v", again)
	}
	log.Summary = "改過的紀錄"
	tc.do(http.MethodPut, fmt.Sprintf("/api/site-logs/%d", log.ID), store.SiteLogInput{LogDate: today.From, Summary: "改過的紀錄", PhotoIDs: log.PhotoIDs}, http.StatusOK, nil)

	shown := tc.clientWeekly(sent.Token)
	if len(shown) != 1 || shown[0].Done != "磁磚完成一半\n泥作收邊" || shown[0].Words != report.Words || shown[0].WeekNo != 2 || shown[0].From != today.From || shown[0].OpenedAt != nil {
		t.Fatalf("client sees %+v", shown)
	}
	if got := shown[0].Photos; len(got) != 1 || got[0].Caption != "浴室 牆面" || got[0].TakenOn != today.To {
		t.Fatalf("photos the client sees = %+v", got)
	}
	tc.laterDays(7)
	next := tc.weekly(caseID)
	if next.From <= today.To || next.WeekNo != 3 {
		t.Fatalf("the next report starts after the last one: %s, week %d", next.From, next.WeekNo)
	}
	report.Words = "第二週"
	report.Photos = nil
	tc.sendWeekly(caseID, report, http.StatusOK)
	if shown := tc.clientWeekly(sent.Token); len(shown) != 2 || shown[0].Words != "第二週" {
		t.Fatalf("the client looks back on %+v", shown)
	}
}

func TestWeeklyReportOffersOnlyPhotosFitForTheClient(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("王宅")
	plain := tc.dayLog(caseID, "2026-12-01", nil).PhotoIDs[0]
	concealed := tc.dayLog(caseID, "2026-12-01", func(input *store.SiteLogInput) { input.ConcealedWork = true }).PhotoIDs[0]
	stopped := tc.dayLog(caseID, "2026-12-01", func(input *store.SiteLogInput) { input.StopReason = "weather" }).PhotoIDs[0]
	receipt := tc.uploadPhoto(caseID).ID
	tc.addExpense(caseID, store.ExpenseInput{SpentOn: "2026-12-01", Payee: "五金行", Amount: 500, PhotoIDs: []int64{receipt}})
	defect := tc.uploadPhoto(caseID).ID
	tc.punchItem(caseID, store.PunchItemInput{Location: "主臥", Description: "刮傷", PhotoIDs: []int64{defect}})
	foreign := tc.dayLog(tc.newCase("李宅"), "2026-12-01", nil).PhotoIDs[0]
	before, after := tc.uploadPhoto(caseID).ID, tc.uploadPhoto(caseID).ID
	spot := tc.addSpotPhoto(caseID, store.SpotPhotoInput{Name: "客廳", PhotoID: before, TakenOn: "2026-11-10"})
	tc.addSpotPhoto(caseID, store.SpotPhotoInput{SpotID: spot, Name: "客廳", PhotoID: after, TakenOn: "2026-12-01"})
	added := tc.uploadPhoto(caseID).ID

	ids := []int64{}
	for _, choice := range tc.weekly(caseID).Photos {
		ids = append(ids, choice.PhotoID)
		if choice.PhotoID == after && (choice.BeforePhotoID != before || choice.BeforeTakenOn != "2026-11-10" || choice.Spot != "客廳") {
			t.Errorf("same angle = %+v", choice)
		}
	}
	if !slices.Equal(ids, []int64{plain, after, before}) {
		t.Fatalf("offered %v, want %v", ids, []int64{plain, after, before})
	}
	for name, id := range map[string]int64{"hidden work": concealed, "stopped work": stopped, "receipt": receipt, "defect": defect, "another case": foreign, "unknown": 999999} {
		if got := tc.sendWeekly(caseID, store.WeeklyReportInput{Words: "好", Photos: weeklyPhotos(id)}, http.StatusBadRequest); len(got.Sent) != 0 {
			t.Errorf("%s was sent", name)
		}
	}
	tc.sendWeekly(caseID, store.WeeklyReportInput{Photos: []store.WeeklyReportPhotoInput{{PhotoID: plain, BeforePhotoID: before}}}, http.StatusBadRequest)
	tc.sendWeekly(caseID, store.WeeklyReportInput{Asks: "選水槽"}, http.StatusBadRequest)
	tc.sendWeekly(caseID, store.WeeklyReportInput{Words: strings.Repeat("好", 81)}, http.StatusBadRequest)
	tc.sendWeekly(999999, store.WeeklyReportInput{Words: "好"}, http.StatusNotFound)
	if left := tc.weekly(caseID); len(left.Sent) != 0 || left.Draft != nil {
		t.Fatalf("refused reports left %+v", left)
	}

	pair := []store.WeeklyReportPhotoInput{{PhotoID: after, BeforePhotoID: before}, {PhotoID: added}}
	sent := tc.sendWeekly(caseID, store.WeeklyReportInput{Photos: pair}, http.StatusOK)
	client := tc.anonymous()
	photo := func(id int64) string { return fmt.Sprintf("/api/share/%s/photos/%d", sent.Token, id) }
	for _, id := range []int64{after, before, added} {
		client.fetchStatus(photo(id), http.StatusOK)
	}
	for _, id := range []int64{receipt, defect, foreign} {
		client.fetchStatus(photo(id), http.StatusNotFound)
	}

	tc.do(http.MethodDelete, fmt.Sprintf("/api/photo-spots/%d/photos/%d", spot, before), nil, http.StatusOK, nil)
	client.fetchStatus(photo(before), http.StatusNotFound)
	tc.do(http.MethodDelete, fmt.Sprintf("/api/photo-spots/%d", spot), nil, http.StatusNoContent, nil)
	client.fetchStatus(photo(after), http.StatusNotFound)
	if shown := tc.clientWeekly(sent.Token); len(shown[0].Photos) != 1 || shown[0].Photos[0].PhotoID != added {
		t.Fatalf("photos taken off the case are still in the story: %+v", shown[0].Photos)
	}

	withdrawn := store.WeeklyReports{}
	tc.do(http.MethodDelete, fmt.Sprintf("/api/weekly-reports/%d", sent.Sent[0].ID), nil, http.StatusOK, &withdrawn)
	if withdrawn.Draft == nil || len(withdrawn.Sent) != 0 || len(tc.clientWeekly(sent.Token)) != 0 {
		t.Fatalf("after withdrawing = %+v", withdrawn)
	}
	client.fetchStatus(photo(added), http.StatusNotFound)
	tc.do(http.MethodDelete, fmt.Sprintf("/api/weekly-reports/%d", sent.Sent[0].ID), nil, http.StatusNotFound, nil)
	if resent := tc.sendWeekly(caseID, store.WeeklyReportInput{Words: "改好了"}, http.StatusOK); resent.Draft != nil || len(resent.Sent) != 1 || resent.Token != sent.Token {
		t.Fatalf("sent again = %+v", resent)
	}
}

func TestWeeklyReportTellsWhetherTheClientOpenedIt(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("王宅")
	first := tc.sendWeekly(caseID, store.WeeklyReportInput{Words: "第一次"}, http.StatusOK)
	opened := func() bool { return tc.weekly(caseID).Sent[0].OpenedAt != nil }
	if opened() {
		t.Fatal("nobody opened it yet")
	}
	tc.clientWeekly(first.Token)
	if !opened() || !tc.caseSummary(caseID).WeeklyReport.Opened {
		t.Fatal("the client opened the page")
	}
	tc.sendWeekly(caseID, store.WeeklyReportInput{Words: "第二次"}, http.StatusOK)
	if opened() {
		t.Fatal("the new report is not opened yet")
	}
	tc.clientWeekly(first.Token)
	if !opened() {
		t.Fatal("opening again within ten minutes must count for the new report")
	}
}

func TestCaseSummaryTellsWhenAWeeklyReportIsDue(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("王宅")
	due := func(want bool, label string) {
		t.Helper()
		state := tc.caseSummary(caseID).WeeklyReport
		if got := state != nil && state.Due; got != want {
			t.Fatalf("%s: due = %v, want %v (%+v)", label, got, want, state)
		}
	}
	setOff := func(off bool) {
		t.Helper()
		tc.do(http.MethodPut, fmt.Sprintf("/api/cases/%d/weekly-report-reminder", caseID), store.WeeklyReportReminderInput{Off: off}, http.StatusOK, nil)
	}
	log := func() { tc.dayLog(caseID, tc.weekly(caseID).To, nil) }

	due(false, "nothing on site")
	log()
	due(false, "the first day on site")
	tc.laterDays(7)
	due(false, "a week without site work")
	log()
	due(true, "a week on site without a report")
	setOff(true)
	due(false, "turned off for this case")
	setOff(false)
	tc.sendWeekly(caseID, store.WeeklyReportInput{Words: "好"}, http.StatusOK)
	due(false, "just sent")
	tc.laterDays(6)
	due(false, "six days later")
	tc.laterDays(1)
	due(true, "a week later, also without site work")
	tc.laterDays(15)
	due(false, "a case that went quiet")
	log()
	due(true, "work goes on")
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/archive", caseID), nil, http.StatusOK, nil)
	var archived store.CaseWithSummary
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d", caseID), nil, http.StatusOK, &archived)
	if archived.Summary.WeeklyReport != nil && archived.Summary.WeeklyReport.Due {
		t.Fatal("an archived case needs no report")
	}
	tc.do(http.MethodPut, "/api/cases/999999/weekly-report-reminder", store.WeeklyReportReminderInput{Off: true}, http.StatusNotFound, nil)
	tc.anonymous().do(http.MethodGet, fmt.Sprintf("/api/cases/%d/weekly-reports", caseID), nil, http.StatusUnauthorized, nil)
	tc.do(http.MethodDelete, fmt.Sprintf("/api/cases/%d", caseID), nil, http.StatusNoContent, nil)
}

func TestWeeklyReportOffersTheCrewsFinishedPhotosApart(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("王宅")
	visit := tc.assign(caseID, store.CrewAssignmentInput{Trade: "泥作", CrewName: "阿土", StartsOn: "2026-11-20", EndsOn: "2026-12-10"})
	var link struct{ Token string }
	tc.do(http.MethodPost, fmt.Sprintf("/api/schedule/%d/link", visit), nil, http.StatusOK, &link)
	crew := tc.anonymous()
	work, handoff := uploadedPhotoID(crew, "/api/share/"+link.Token+"/crew-photos"), uploadedPhotoID(crew, "/api/share/"+link.Token+"/crew-photos")
	if view := tc.weekly(caseID); len(view.CrewPhotos) != 0 {
		t.Fatalf("photos the crew has not handed in are offered: %+v", view.CrewPhotos)
	}
	crew.do(http.MethodPost, "/api/share/"+link.Token+"/done", map[string]any{"name": "阿土", "photoIds": []int64{work}, "handoffNote": "先別踩", "handoffPhotoIds": []int64{handoff}}, http.StatusOK, nil)
	view := tc.weekly(caseID)
	if len(view.Photos) != 0 || len(view.CrewPhotos) != 1 || view.CrewPhotos[0].PhotoID != work || view.CrewPhotos[0].Spot != "泥作" || view.CrewPhotos[0].TakenOn != view.To {
		t.Fatalf("offered photos = %+v, from the crew = %+v", view.Photos, view.CrewPhotos)
	}
	tc.sendWeekly(caseID, store.WeeklyReportInput{Photos: weeklyPhotos(handoff), Words: "第一週"}, http.StatusBadRequest)
	sent := tc.sendWeekly(caseID, store.WeeklyReportInput{Photos: weeklyPhotos(work), Words: "第一週"}, http.StatusOK)
	if shown := tc.clientWeekly(sent.Token); len(shown) != 1 || len(shown[0].Photos) != 1 || shown[0].Photos[0].PhotoID != work {
		t.Fatalf("client sees %+v", shown)
	}
	tc.anonymous().do(http.MethodGet, fmt.Sprintf("/api/share/%s/photos/%d", sent.Token, work), nil, http.StatusOK, nil)
	tc.anonymous().do(http.MethodGet, fmt.Sprintf("/api/share/%s/photos/%d", sent.Token, handoff), nil, http.StatusNotFound, nil)
}
