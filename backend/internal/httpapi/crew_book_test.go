package httpapi

import (
	"fmt"
	"net/http"
	"slices"
	"testing"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func TestCrewBookShowsWhereEveryCrewIsNextAndWhatIsStillOwed(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	*tc.clock = time.Date(2026, 12, 16, 1, 0, 0, 0, time.UTC)
	tc.anonymous().do(http.MethodGet, "/api/crew-book", nil, http.StatusUnauthorized, nil)
	tc.login()
	ming := tc.newContact(store.CrewContactInput{Name: "阿明", Trades: []string{"水電"}, Aliases: []string{"明哥"}, Phone: "0912-345-678"})
	hua := tc.newContact(store.CrewContactInput{Name: "阿華"})
	idle := tc.newContact(store.CrewContactInput{Name: "阿土"})
	home, office, closed := tc.newCase("王宅"), tc.newCase("林辦公室"), tc.newCase("封存的案子")
	tc.assign(home, store.CrewAssignmentInput{Trade: "水電", CrewName: "阿明", StartsOn: "2026-12-01", EndsOn: "2026-12-04"})
	tc.assign(office, store.CrewAssignmentInput{Trade: "泥作", CrewName: "阿華", StartsOn: "2026-12-02"})
	next := tc.assign(office, store.CrewAssignmentInput{Trade: "冷氣", CrewName: "師傅", CrewPhone: "0912 345 678", StartsOn: "2026-12-22", EndsOn: "2026-12-23"})
	now := tc.assign(home, store.CrewAssignmentInput{Trade: "水電", CrewName: "明哥", CrewPhone: "0912345678", StartsOn: "2026-12-15", EndsOn: "2026-12-17"})
	finished := tc.assign(home, store.CrewAssignmentInput{Trade: "水電", CrewName: "阿明", StartsOn: "2026-12-18"})
	tc.reportCrewDone(finished)
	tc.assign(closed, store.CrewAssignmentInput{Trade: "水電", CrewName: "阿明", StartsOn: "2026-12-21"})
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/archive", closed), nil, http.StatusOK, nil)
	for _, expense := range []store.ExpenseInput{
		{SpentOn: "2026-12-05", Payee: "阿明", Trade: "水電", Amount: 5000},
		{SpentOn: "2026-12-06", Payee: "明哥", Trade: "水電", Amount: 700},
		{SpentOn: "2026-12-06", Payee: "阿明", Trade: "水電", Amount: 90000, Paid: true},
		{SpentOn: "2026-12-06", Payee: "阿華", Trade: "泥作", Amount: 1200},
	} {
		tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/expenses", home), expense, http.StatusCreated, nil)
	}

	var book []store.CrewBookEntry
	tc.do(http.MethodGet, "/api/crew-book", nil, http.StatusOK, &book)
	if len(book) != 2 || book[0].ContactID != ming.ID || book[1].ContactID != hua.ID {
		t.Fatalf("book = %+v (without %d)", book, idle.ID)
	}
	want := []store.CrewBookVisit{
		{ID: now, CaseID: home, CaseName: "王宅", Trade: "水電", StartsOn: "2026-12-15", EndsOn: "2026-12-17"},
		{ID: next, CaseID: office, CaseName: "林辦公室", Trade: "冷氣", StartsOn: "2026-12-22", EndsOn: "2026-12-23"},
	}
	if !slices.Equal(book[0].Visits, want) || book[0].Unpaid != 5700 || book[0].LastCase != "王宅" {
		t.Fatalf("ming = %+v", book[0])
	}
	if book[1].Unpaid != 1200 || book[1].LastCase != "林辦公室" || book[1].Visits == nil || len(book[1].Visits) != 0 {
		t.Fatalf("hua = %+v", book[1])
	}
}

func TestCrewContactShowsWorkPhotosTheCrewSentNewestFirst(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	*tc.clock = time.Date(2026, 12, 23, 1, 0, 0, 0, time.UTC)
	tc.login()
	crew := tc.anonymous()
	ming := tc.newContact(store.CrewContactInput{Name: "阿明"})
	hua := tc.newContact(store.CrewContactInput{Name: "阿華"})
	home := tc.newCase("王宅")
	tc.uploadPhoto(home)
	report := func(crewName string) int64 {
		link := "/api/share/" + tc.assignmentLink(tc.assign(home, store.CrewAssignmentInput{Trade: "水電", CrewName: crewName, StartsOn: "2026-12-21", EndsOn: "2026-12-23"}))
		photo := uploadedPhotoID(crew, link+"/crew-photos")
		crew.do(http.MethodPost, link+"/done", store.CrewDoneInput{Name: crewName, PhotoIDs: []int64{photo}}, http.StatusOK, nil)
		return photo
	}
	older := report("阿明")
	*tc.clock = tc.clock.Add(time.Hour)
	theirs := report("阿華")
	newer := report("阿明")

	photos := tc.crewContactDetail(ming.ID).WorkPhotos
	want := []store.CrewWorkPhoto{
		{PhotoID: newer, CaseName: "王宅", Trade: "水電", TakenOn: "2026-12-23"},
		{PhotoID: older, CaseName: "王宅", Trade: "水電", TakenOn: "2026-12-23"},
	}
	if !slices.Equal(photos, want) {
		t.Fatalf("photos = %+v", photos)
	}
	if other := tc.crewContactDetail(hua.ID).WorkPhotos; len(other) != 1 || other[0].PhotoID != theirs {
		t.Fatalf("other crew's photos = %+v", other)
	}
}
