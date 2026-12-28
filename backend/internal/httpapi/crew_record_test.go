package httpapi

import (
	"fmt"
	"net/http"
	"strings"
	"testing"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

type crewRecordFixture struct {
	*testClient
	ming store.CrewContact
}

func newCrewRecordFixture(t *testing.T) crewRecordFixture {
	tc := newTestClient(t)
	*tc.clock = time.Date(2026, 12, 1, 1, 0, 0, 0, time.UTC)
	tc.login()
	return crewRecordFixture{tc, tc.newContact(store.CrewContactInput{Name: "阿明", Trades: []string{"水電"}, Aliases: []string{"明哥"}})}
}

func (f crewRecordFixture) at(day int) {
	*f.clock = time.Date(2026, 12, day, 1, 0, 0, 0, time.UTC)
}

func (f crewRecordFixture) job(caseID int64, trade, name string, from, to int) int64 {
	f.t.Helper()
	return f.assign(caseID, store.CrewAssignmentInput{Trade: trade, CrewName: name, StartsOn: fmt.Sprintf("2026-12-%02d", from), EndsOn: fmt.Sprintf("2026-12-%02d", to)})
}

func (f crewRecordFixture) defect(caseID int64, trade string) int64 {
	f.t.Helper()
	var item store.PunchItem
	f.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/punch-items", caseID), store.PunchItemInput{Description: "插座歪了", Trade: trade}, http.StatusCreated, &item)
	return item.ID
}

func (f crewRecordFixture) failRecheck(caseID, itemID int64) {
	f.t.Helper()
	f.recordQuick(caseID, store.QuickRecordInput{Key: fmt.Sprintf("%s-%d", quickKey, itemID), PunchRecheck: &store.PunchRecheckInput{ItemID: itemID, Note: "還是歪的"}}, http.StatusOK)
}

func (f crewRecordFixture) askReschedule(assignmentID int64, from, to string) {
	f.t.Helper()
	f.anonymous().do(http.MethodPost, "/api/share/"+f.assignmentLink(assignmentID)+"/reschedule",
		store.CrewRescheduleInput{Name: "阿明", StartsOn: from, EndsOn: to, Reason: "前一個工地拖到"}, http.StatusOK, nil)
}

func (f crewRecordFixture) memo(assignmentID int64, memo string) {
	f.t.Helper()
	f.do(http.MethodPut, fmt.Sprintf("/api/schedule/%d/crew-memo", assignmentID), store.CrewMemoInput{Memo: memo}, http.StatusOK, nil)
}

func (f crewRecordFixture) record() store.CrewRecord {
	f.t.Helper()
	return f.crewContactDetail(f.ming.ID).Record
}

func (f crewRecordFixture) listed() *store.CrewTrack {
	f.t.Helper()
	var contacts []store.CrewContact
	f.do(http.MethodGet, "/api/crew-contacts", nil, http.StatusOK, &contacts)
	return contacts[0].Track
}

func TestCrewRecordAddsUpWhatTheSystemKnowsPerCaseAndInTotal(t *testing.T) {
	t.Parallel()
	f := newCrewRecordFixture(t)
	if f.listed() != nil || len(f.record().Cases) != 0 {
		t.Fatal("a crew without finished work has no record")
	}
	home, office := f.newCase("王宅"), f.newCase("林辦公室")
	kept, asked := f.job(home, "水電", "阿明", 2, 4), f.job(office, "水電工程", "明哥", 8, 10)
	f.askReschedule(asked, "2026-12-09", "2026-12-11")
	f.do(http.MethodPost, fmt.Sprintf("/api/schedule/%d/reschedule/accept", asked), nil, http.StatusOK, nil)
	upcoming := f.job(office, "水電", "阿明", 28, 29)
	f.at(4)
	f.reportCrewDone(kept)
	f.do(http.MethodPost, fmt.Sprintf("/api/schedule/%d/rework", kept), store.CrewReworkInput{Note: "開關面板補齊"}, http.StatusOK, nil)
	f.at(11)
	f.reportCrewDone(asked)
	f.failRecheck(home, f.defect(home, "水電工程"))
	f.defect(home, "水電")
	f.defect(home, "油漆")
	f.memo(kept, "會準時")
	f.memo(asked, "  收邊細，\n要提早一週約 ")
	pay := int64(65000)
	f.do(http.MethodPut, fmt.Sprintf("/api/schedule/%d", upcoming), store.CrewAssignmentInput{Trade: "水電", CrewName: "阿明", StartsOn: "2026-12-28", AgreedPay: &pay}, http.StatusOK, nil)

	record := f.record()
	want := store.CrewTrack{Jobs: 2, Kept: 1, Asked: 1, Reworks: 1, Defects: 2, FailedRechecks: 1, LastMemo: "收邊細， 要提早一週約", LastMemoCase: "林辦公室"}
	if record.CrewTrack != want {
		t.Fatalf("total = %+v, want %+v", record.CrewTrack, want)
	}
	if listed := f.listed(); listed == nil || *listed != want {
		t.Fatalf("listed = %+v, want %+v", listed, want)
	}
	if len(record.Cases) != 2 || record.Cases[0].CaseName != "林辦公室" || record.Cases[0].Defects != 0 || record.Cases[1].Defects != 2 || record.Cases[1].FailedRechecks != 1 {
		t.Fatalf("cases = %+v", record.Cases)
	}
	if job := record.Cases[1].Jobs[0]; job.ID != kept || job.Dates != store.CrewKeptDates || !job.Rework || job.Memo != "會準時" {
		t.Fatalf("first job = %+v", job)
	}
}

func TestCrewRecordDoesNotBlameTheCrewForWhatItCannotKnow(t *testing.T) {
	t.Parallel()
	f := newCrewRecordFixture(t)
	shared, moved := f.newCase("兩組水電"), f.newCase("設計師改日期")
	late := f.job(shared, "水電", "阿明", 2, 3)
	f.job(shared, "水電", "阿華", 4, 5)
	f.failRecheck(shared, f.defect(shared, "水電"))
	answered := f.job(moved, "水電", "阿明", 8, 9)
	f.anonymous().do(http.MethodPost, "/api/share/"+f.assignmentLink(answered)+"/confirm", map[string]any{"name": "阿明"}, http.StatusOK, nil)
	f.do(http.MethodPut, fmt.Sprintf("/api/schedule/%d", answered), store.CrewAssignmentInput{Trade: "水電", CrewName: "阿明", StartsOn: "2026-12-10", EndsOn: "2026-12-11"}, http.StatusOK, nil)
	f.askReschedule(answered, "2026-12-14", "2026-12-15")
	f.do(http.MethodPost, fmt.Sprintf("/api/schedule/%d/reschedule/accept", answered), nil, http.StatusOK, nil)
	f.at(7)
	f.reportCrewDone(late)
	f.at(15)
	f.reportCrewDone(answered)

	record := f.record()
	if want := (store.CrewTrack{Jobs: 2, Kept: 1}); record.CrewTrack != want {
		t.Fatalf("total = %+v, want %+v", record.CrewTrack, want)
	}
	if done := record.Cases[1]; !done.DefectsShared || done.Jobs[0].Dates != store.CrewDatesUnconfirmed {
		t.Fatalf("shared case = %+v", done)
	}
}

func TestCrewMemoIsOneShortLineThatFollowsTheJob(t *testing.T) {
	t.Parallel()
	f := newCrewRecordFixture(t)
	home := f.newCase("王宅")
	job := f.job(home, "水電", "阿明", 2, 3)
	path := fmt.Sprintf("/api/schedule/%d/crew-memo", job)
	f.anonymous().do(http.MethodPut, path, store.CrewMemoInput{Memo: "偷看"}, http.StatusUnauthorized, nil)
	f.do(http.MethodPut, path, store.CrewMemoInput{Memo: strings.Repeat("好", 61)}, http.StatusBadRequest, nil)
	f.do(http.MethodPut, "/api/schedule/999999/crew-memo", store.CrewMemoInput{Memo: "會準時"}, http.StatusNotFound, nil)
	f.memo(job, "會準時")
	f.do(http.MethodPut, fmt.Sprintf("/api/schedule/%d", job), store.CrewAssignmentInput{Trade: "水電", CrewName: "阿華", StartsOn: "2026-12-02", EndsOn: "2026-12-03"}, http.StatusOK, nil)
	f.reportCrewDone(job)
	var confirmed confirmedCrewDone
	f.do(http.MethodPut, fmt.Sprintf("/api/schedule/%d/done-confirmed", job), store.CrewDoneConfirmInput{Confirmed: true}, http.StatusOK, &confirmed)
	if confirmed.CrewMemo != "" {
		t.Fatalf("the next crew inherited %q", confirmed.CrewMemo)
	}
	f.memo(job, "收邊細")
	f.do(http.MethodPut, fmt.Sprintf("/api/schedule/%d/done-confirmed", job), store.CrewDoneConfirmInput{Confirmed: true}, http.StatusOK, &confirmed)
	if confirmed.CrewMemo != "收邊細" || confirmed.DoneConfirmedAt == nil {
		t.Fatalf("confirmed = %+v", confirmed)
	}
}

func TestCrewRecordForgetsDeletedCases(t *testing.T) {
	t.Parallel()
	f := newCrewRecordFixture(t)
	home := f.newCase("王宅")
	job := f.job(home, "水電", "阿明", 2, 3)
	f.reportCrewDone(job)
	f.memo(job, "會準時")
	if f.listed() == nil {
		t.Fatal("the finished job must be on the record")
	}
	f.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/archive", home), nil, http.StatusOK, nil)
	f.do(http.MethodDelete, fmt.Sprintf("/api/cases/%d", home), nil, http.StatusNoContent, nil)
	if track := f.listed(); track != nil {
		t.Fatalf("record kept %+v of a deleted case", track)
	}
}
