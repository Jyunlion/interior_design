package httpapi

import (
	"fmt"
	"net/http"
	"slices"
	"testing"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/photometa/photometatest"
	"github.com/Jyunlion/interior_design/backend/internal/store"
)

type crewContentFixture struct {
	tc, crew  *testClient
	caseID    int64
	id        int64
	caseLink  string
	visitLink string
	input     store.CrewAssignmentInput
}

func newCrewContentFixture(t *testing.T) *crewContentFixture {
	t.Helper()
	tc, caseID := newOutletsCase(t)
	day := func(days int) string { return tc.clock.AddDate(0, 0, days).Format(time.DateOnly) }
	input := store.CrewAssignmentInput{Trade: "水電", CrewName: "阿明", StartsOn: day(3), EndsOn: day(5), Note: "先配廚房", Standards: []string{"插座高度先放樣", "管線走牆"}}
	id := tc.assign(caseID, input)
	var contact store.CrewContact
	tc.do(http.MethodPost, "/api/crew-contacts", store.CrewContactInput{Name: "阿明"}, http.StatusCreated, &contact)
	var link shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/crew-contacts/%d/schedule-link", contact.ID), nil, http.StatusOK, &link)
	return &crewContentFixture{tc: tc, crew: tc.anonymous(), caseID: caseID, id: id, caseLink: tc.assignmentLink(id), visitLink: link.Token, input: input}
}

func (f *crewContentFixture) save(edit func(input *store.CrewAssignmentInput)) store.CrewAssignment {
	f.tc.t.Helper()
	edit(&f.input)
	var saved store.CrewAssignment
	f.tc.do(http.MethodPut, fmt.Sprintf("/api/schedule/%d", f.id), f.input, http.StatusOK, &saved)
	return saved
}

func (f *crewContentFixture) row() caseCrewAssignment {
	f.tc.t.Helper()
	var rows []caseCrewAssignment
	f.tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/schedule", f.caseID), nil, http.StatusOK, &rows)
	return rows[slices.IndexFunc(rows, func(row caseCrewAssignment) bool { return row.ID == f.id })]
}

func (f *crewContentFixture) open() *shareCrew {
	f.tc.t.Helper()
	return f.crew.shareView(f.caseLink).Crew
}

func (f *crewContentFixture) reminded() []store.CrewContentSection {
	f.tc.t.Helper()
	unseen := f.tc.listedCases()[f.caseID].UnseenCrewChanges
	if len(unseen) == 0 {
		return nil
	}
	if len(unseen) > 1 || unseen[0].AssignmentID != f.id || unseen[0].Trade != "水電" {
		f.tc.t.Fatalf("unseen changes = %+v", unseen)
	}
	return unseen[0].Sections
}

func (f *crewContentFixture) assertQuiet(step string) {
	f.tc.t.Helper()
	if row := f.row(); row.ContentChange != nil {
		f.tc.t.Fatalf("%s: the schedule still says %+v", step, *row.ContentChange)
	}
	if sections := f.reminded(); sections != nil {
		f.tc.t.Fatalf("%s: still reminding about %v", step, sections)
	}
}

func TestDesignerSeesWhatTheCrewHasNotSeenUntilTheCaseLinkIsOpened(t *testing.T) {
	t.Parallel()
	f := newCrewContentFixture(t)
	f.save(func(input *store.CrewAssignmentInput) { input.Note = "先配主臥" })
	f.assertQuiet("the crew never opened the link")
	f.open()
	f.assertQuiet("first look")

	*f.tc.clock = f.tc.clock.Add(time.Minute)
	outlet := f.tc.addOutlets(f.caseID, outletSpec("廚房", "專用迴路", 1, 110, "電鍋")).Outlets[0]
	saved := f.save(func(input *store.CrewAssignmentInput) {
		input.Note, input.Standards = "", []string{"插座高度先放樣", "管線走天花"}
	})
	change := saved.ContentChange
	if change == nil || change.Note.Before != "先配主臥" || change.Note.After != "" || !slices.Equal(change.Standards.Before, []string{"插座高度先放樣", "管線走牆"}) || len(change.Outlets.Before) != 0 || change.Outlets.After[0].ID != outlet.ID {
		t.Fatalf("saved change = %+v", change)
	}
	if want := []store.CrewContentSection{store.CrewSectionStandards, store.CrewSectionNote, store.CrewSectionOutlets}; !slices.Equal(f.reminded(), want) {
		t.Fatalf("reminded about %v, want %v", f.reminded(), want)
	}

	f.tc.shareView(f.caseLink)
	if f.row().ContentChange == nil {
		t.Fatal("the designer's own preview counted as the crew looking")
	}
	visit := scheduleVisit(t, f.openVisits(), f.id)
	f.crew.do(http.MethodPost, fmt.Sprintf("/api/share/%s/visits/%d/confirm", f.visitLink, f.id), map[string]any{"name": "阿明", "seen": []string{visit.Fingerprint}}, http.StatusOK, nil)
	if row := f.row(); row.ConfirmedAt == nil || row.ContentChange == nil {
		t.Fatalf("confirming from my schedule must not count as seeing the content: confirmed %v, change %+v", row.ConfirmedAt, row.ContentChange)
	}

	update := f.open().ContentUpdate
	if update == nil || update.Note == nil || update.Standards == nil || update.Outlets == nil {
		t.Fatalf("the crew sees %+v", update)
	}
	f.assertQuiet("the crew opened the link")
	if seenAt := f.row().ContentSeenAt; seenAt == nil || !seenAt.Equal(*f.tc.clock) {
		t.Fatalf("content seen at %v", seenAt)
	}
	if again := f.open().ContentUpdate; again == nil || again.Seen != update.Seen {
		t.Fatalf("reopening lost the marks: %+v", again)
	}
	f.crew.do(http.MethodPost, "/api/share/"+f.caseLink+"/changes-seen", crewChangesSeenRequest{Seen: update.Seen}, http.StatusOK, nil)
	if left := f.open().ContentUpdate; left != nil {
		t.Fatalf("acknowledged, but still marked: %+v", left)
	}
}

func (f *crewContentFixture) openVisits() crewScheduleView {
	f.tc.t.Helper()
	var view crewScheduleView
	f.crew.do(http.MethodGet, "/api/share/"+f.visitLink, nil, http.StatusOK, &view)
	return view
}

func TestCrewMarksAccumulateUntilAcknowledged(t *testing.T) {
	t.Parallel()
	f := newCrewContentFixture(t)
	f.open()
	f.save(func(input *store.CrewAssignmentInput) { input.Note = "先配主臥" })
	first := f.open().ContentUpdate
	f.save(func(input *store.CrewAssignmentInput) { input.Note = "先配客廳" })
	if change := f.row().ContentChange; change == nil || change.Note.Before != "先配主臥" {
		t.Fatalf("the designer is told %+v", change)
	}
	f.crew.do(http.MethodPost, "/api/share/"+f.caseLink+"/changes-seen", crewChangesSeenRequest{Seen: first.Seen}, http.StatusConflict, nil)
	if second := f.open().ContentUpdate; second == nil || second.Note.Before != "先配廚房" || second.Note.After != "先配客廳" {
		t.Fatalf("the crew is told %+v", second)
	}
	f.save(func(input *store.CrewAssignmentInput) { input.Note = "先配廚房" })
	if back := f.open().ContentUpdate; back != nil {
		t.Fatalf("back to what the crew acknowledged, but still marked: %+v", back)
	}
}

func TestUndoneOrReorderedContentIsNoChange(t *testing.T) {
	t.Parallel()
	f := newCrewContentFixture(t)
	f.open()
	f.save(func(input *store.CrewAssignmentInput) { input.Note = "先配主臥" })
	f.save(func(input *store.CrewAssignmentInput) {
		input.Note, input.Standards = "先配廚房", []string{"管線走牆", "插座高度先放樣"}
	})
	f.assertQuiet("undone and reordered")
	f.save(func(input *store.CrewAssignmentInput) {
		input.DayRate, input.CrewPhone = canaryAmount("2800"), "0912345678"
	})
	f.assertQuiet("only pay and phone changed")
}

func TestOnlyTheElectricianIsToldAboutOutlets(t *testing.T) {
	t.Parallel()
	f := newCrewContentFixture(t)
	f.save(func(input *store.CrewAssignmentInput) { input.Trade = "木作" })
	f.open()
	f.tc.addOutlets(f.caseID, outletSpec("廚房", "專用迴路", 1, 110, "電鍋"))
	f.assertQuiet("a carpenter")
}

func TestHomeKeepsTheOutletsOfEachCaseApart(t *testing.T) {
	t.Parallel()
	f := newCrewContentFixture(t)
	otherCase := f.tc.newCase("李宅")
	f.tc.addOutlets(f.caseID, outletSpec("廚房", "專用迴路", 1, 110, "電鍋"))
	f.tc.addOutlets(otherCase, outletSpec("主臥", "雙插", 2, 60, "床頭"))
	otherVisit := f.tc.assign(otherCase, f.input)
	f.open()
	f.crew.shareView(f.tc.assignmentLink(otherVisit))
	f.assertQuiet("both crews saw their own outlets")
	f.tc.addOutlets(otherCase, outletSpec("主臥", "網路", 1, 30, "書桌"))
	f.assertQuiet("only the other case changed")
	unseen := f.tc.listedCases()[otherCase].UnseenCrewChanges
	if len(unseen) != 1 || unseen[0].AssignmentID != otherVisit || !slices.Equal(unseen[0].Sections, []store.CrewContentSection{store.CrewSectionOutlets}) {
		t.Fatalf("the other case reminds about %+v", unseen)
	}
}

func TestFinishedAndArchivedSchedulesStayQuiet(t *testing.T) {
	t.Parallel()
	f := newCrewContentFixture(t)
	f.open()
	f.crew.do(http.MethodPost, "/api/share/"+f.caseLink+"/done", map[string]any{"name": "阿明"}, http.StatusOK, nil)
	f.save(func(input *store.CrewAssignmentInput) { input.Note = "收尾要拍照" })
	f.assertQuiet("done")
	if update := f.open().ContentUpdate; update == nil || !update.AfterDone || update.Note.After != "收尾要拍照" {
		t.Fatalf("a finished crew sees %+v", update)
	}
	f.tc.do(http.MethodPost, fmt.Sprintf("/api/schedule/%d/rework", f.id), store.CrewReworkInput{Note: "插座歪了"}, http.StatusOK, nil)
	f.save(func(input *store.CrewAssignmentInput) { input.Note = "補做時先斷電" })
	if row := f.row(); row.ContentChange == nil || row.ContentChange.Note.After != "補做時先斷電" {
		t.Fatalf("asked to redo work, but the change says %+v", row.ContentChange)
	}
	f.tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/archive", f.caseID), nil, http.StatusOK, nil)
	if row := f.row(); row.ContentChange != nil {
		t.Fatalf("archived, but the schedule still says %+v", row.ContentChange)
	}
}

func TestHomeRemindsOnlyWhileTheCrewIsNearOrWorking(t *testing.T) {
	t.Parallel()
	f := newCrewContentFixture(t)
	f.save(func(input *store.CrewAssignmentInput) {
		input.StartsOn, input.EndsOn = f.tc.clock.AddDate(0, 0, 20).Format(time.DateOnly), f.tc.clock.AddDate(0, 0, 22).Format(time.DateOnly)
	})
	f.open()
	f.save(func(input *store.CrewAssignmentInput) { input.Note = "先配主臥" })
	if f.row().ContentChange == nil || f.reminded() != nil {
		t.Fatalf("20 days ahead: change %+v, reminded about %v", f.row().ContentChange, f.reminded())
	}
	*f.tc.clock = f.tc.clock.AddDate(0, 0, 14)
	if len(f.reminded()) != 1 {
		t.Fatal("6 days ahead, but the home page says nothing")
	}
}

func TestAnotherCrewStartsWithoutMarks(t *testing.T) {
	t.Parallel()
	f := newCrewContentFixture(t)
	f.open()
	f.save(func(input *store.CrewAssignmentInput) {
		input.CrewName, input.Note = "阿土", "先配主臥"
		input.StartsOn, input.EndsOn = input.EndsOn, f.tc.clock.AddDate(0, 0, 9).Format(time.DateOnly)
	})
	f.assertQuiet("another crew takes over")
	f.caseLink = f.tc.assignmentLink(f.id)
	if update := f.open().ContentUpdate; update != nil {
		t.Fatalf("the new crew sees changes it never missed: %+v", update)
	}
	f.save(func(input *store.CrewAssignmentInput) { input.Note = "先配客廳" })
	if f.row().ContentChange == nil {
		t.Fatal("a change after the new crew looked is not reported")
	}
}

func TestScheduleListsDrawingsTheCrewHasNotConfirmed(t *testing.T) {
	t.Parallel()
	f := newCrewContentFixture(t)
	drawing := f.tc.uploadDocument(f.caseID, map[string]string{"title": "配電圖", "category": "drawing"}, "application/pdf", "%PDF-1.4 one", http.StatusCreated)
	f.open()
	*f.tc.clock = f.tc.clock.Add(time.Minute)
	next := f.tc.uploadDocument(f.caseID, map[string]string{"title": "配電圖", "category": "drawing", "groupId": fmt.Sprint(drawing.GroupID), "note": "插座移到右邊", "affectsCrews": "true"}, "application/pdf", "%PDF-1.4 two", http.StatusCreated)
	if updates := f.row().DrawingUpdates; len(updates) != 1 || updates[0].DocumentID != next.ID || updates[0].Changes[0].Note != "插座移到右邊" {
		t.Fatalf("drawing updates = %+v", updates)
	}
	turned := f.tc.savePlanImage(next.ID, 1, "image/jpeg", string(photometatest.JPEG(40, 30)), http.StatusOK)
	if update := f.open().Updates[0]; turned.Image == "" || update.Preview != turned.Image {
		t.Fatalf("the crew sees no picture of the turned page %q: %+v", turned.Image, update)
	}
	f.crew.do(http.MethodPost, "/api/share/"+f.caseLink+"/drawing-views", store.DrawingViewInput{Name: "阿明", DocumentID: next.ID}, http.StatusOK, nil)
	if updates := f.row().DrawingUpdates; len(updates) != 0 {
		t.Fatalf("confirmed drawing still listed: %+v", updates)
	}
}

func (f *crewContentFixture) finish() {
	f.tc.t.Helper()
	f.crew.do(http.MethodPost, "/api/share/"+f.caseLink+"/done", map[string]any{"name": "阿明"}, http.StatusOK, nil)
}

func (f *crewContentFixture) confirmDone(confirmed bool) {
	f.tc.t.Helper()
	f.tc.do(http.MethodPut, fmt.Sprintf("/api/schedule/%d/done-confirmed", f.id), store.CrewDoneConfirmInput{Confirmed: confirmed}, http.StatusOK, nil)
}

func TestOutletsAddedAfterTheCrewFinishedAreShownToBothSides(t *testing.T) {
	t.Parallel()
	f := newCrewContentFixture(t)
	token := f.tc.sentOutlets(f.caseID, outletSpec("主臥", "雙插", 2, 60, "床頭"))
	f.tc.confirmOutlets(token, store.OutletsReply{}, http.StatusOK)
	f.open()
	f.finish()
	if row := f.row(); row.DoneChange != nil || f.open().ContentUpdate != nil {
		t.Fatalf("nothing changed, but the designer is told %+v", row.DoneChange)
	}

	f.tc.addOutlets(f.caseID, outletSpec("廚房", "專用迴路", 1, 110, "電鍋"))
	if change := f.row().DoneChange; change == nil || change.Outlets == nil || len(change.Outlets.After) != 2 || change.OutletsWaiting != store.ListNotSent {
		t.Fatalf("an unsent outlet: the designer is told %+v", change)
	}
	if crew := f.open(); crew.ContentUpdate != nil || !crew.Outlets.Revising {
		t.Fatalf("an unsent outlet: the crew sees %+v, %+v", crew.ContentUpdate, crew.Outlets)
	}
	f.tc.markShareSent(token)
	if change := f.row().DoneChange; change.OutletsWaiting != store.ListNotConfirmed {
		t.Fatalf("sent, but the designer is told %+v", change)
	}
	f.tc.confirmOutlets(token, store.OutletsReply{}, http.StatusOK)
	if change := f.row().DoneChange; change == nil || change.OutletsWaiting != "" {
		t.Fatalf("confirmed, but the designer is told %+v", change)
	}
	update := f.open().ContentUpdate
	if update == nil || !update.AfterDone || len(update.Outlets.Before) != 1 || len(update.Outlets.After) != 2 || update.Seen == "" {
		t.Fatalf("the crew sees %+v", update)
	}
	f.crew.do(http.MethodPost, "/api/share/"+f.caseLink+"/changes-seen", crewChangesSeenRequest{Seen: update.Seen}, http.StatusOK, nil)
	if again := f.open().ContentUpdate; again == nil || again.Seen != "" || f.row().DoneChange == nil {
		t.Fatalf("read, but not done yet: the crew sees %+v", again)
	}

	f.tc.do(http.MethodPost, fmt.Sprintf("/api/schedule/%d/rework", f.id), store.CrewReworkInput{Note: "廚房多一個專用迴路"}, http.StatusOK, nil)
	if row := f.row(); row.DoneChange != nil {
		t.Fatalf("already asked for rework, but still warned about %+v", row.DoneChange)
	}
	f.crew.do(http.MethodPost, "/api/share/"+f.caseLink+"/rework-done", store.CrewReworkDoneInput{Name: "阿明"}, http.StatusOK, nil)
	if row := f.row(); row.DoneChange != nil || f.open().ContentUpdate != nil {
		t.Fatalf("the rework is done, but the designer is told %+v", row.DoneChange)
	}
}

func TestConfirmingTheWorkAcceptsWhatChangedSoFar(t *testing.T) {
	t.Parallel()
	f := newCrewContentFixture(t)
	f.finish()
	f.save(func(input *store.CrewAssignmentInput) {
		input.Note, input.Standards = "收尾要拍照", append(input.Standards, "線盒加蓋")
	})
	if change := f.row().DoneChange; change == nil || change.Note.After != "收尾要拍照" || len(change.Standards.After) != 3 {
		t.Fatalf("the designer is told %+v", change)
	}
	f.confirmDone(true)
	if row := f.row(); row.DoneChange != nil || f.open().ContentUpdate != nil {
		t.Fatalf("accepted, but the designer is told %+v", row.DoneChange)
	}
	outlets := f.tc.addOutlets(f.caseID, outletSpec("廚房", "專用迴路", 1, 110, "電鍋"))
	if change := f.row().DoneChange; change == nil || change.Outlets == nil {
		t.Fatal("an outlet added after the work was confirmed goes unnoticed")
	}
	f.tc.do(http.MethodDelete, fmt.Sprintf("/api/outlets/%d", outlets.Outlets[0].ID), nil, http.StatusOK, nil)
	if change := f.row().DoneChange; change != nil {
		t.Fatalf("taken back, but the designer is told %+v", change)
	}
}

func TestAChangeTheCrewHadNotLoadedCountsAsAfterDone(t *testing.T) {
	t.Parallel()
	f := newCrewContentFixture(t)
	f.open()
	f.save(func(input *store.CrewAssignmentInput) { input.Note = "先配主臥" })
	f.finish()
	if change := f.row().DoneChange; change == nil || change.Note.Before != "先配廚房" {
		t.Fatalf("the crew reported done from an old page, but the designer is told %+v", change)
	}
}

func TestChangeMadeBeforeTheReportButNotYetShownIsStillTold(t *testing.T) {
	t.Parallel()
	f := newCrewContentFixture(t)
	f.open()
	f.save(func(input *store.CrewAssignmentInput) { input.Note = "先配主臥" })
	f.finish()
	if change := f.row().DoneChange; change == nil || change.Note == nil || change.Note.After != "先配主臥" {
		t.Fatalf("the crew reported before reading the note, but the designer is told %+v", change)
	}
	if update := f.open().ContentUpdate; update == nil || !update.AfterDone {
		t.Fatalf("the crew is told %+v", update)
	}
}
