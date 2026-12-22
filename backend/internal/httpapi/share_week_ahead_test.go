package httpapi

import (
	"encoding/json"
	"fmt"
	"net/http"
	"strings"
	"testing"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func weekAheadLine(days []shareWeekDay) string {
	parts := []string{}
	for _, day := range days {
		parts = append(parts, fmt.Sprintf("%s[%s]%s", day.Date[5:], strings.Join(day.Trades, " "), day.OffReason))
	}
	return strings.Join(parts, " ")
}

func TestWeekAheadSkipsDoneAndFinishedCrews(t *testing.T) {
	t.Parallel()
	calendar := domain.NewWorkCalendar([]int{0}, false, nil)
	c := store.Case{WorkCalendar: &calendar}
	today := time.Date(2026, 12, 21, 9, 0, 0, 0, taipei)
	tiling := stageAssignment("磁磚", "2026-12-21", "2026-12-22", false)
	tilingAgain := stageAssignment("磁磚", "2026-12-22", "2026-12-23", false)
	done := stageAssignment("拆除", "2026-12-21", "2026-12-24", true)
	finished := stageAssignment("水電", "2026-12-10", "2026-12-20", false)

	got := weekAheadLine(weekAhead(c, []store.CrewAssignment{tiling, tilingAgain, done, finished}, today))
	want := "12-21[磁磚] 12-22[磁磚] 12-23[磁磚] 12-24[] 12-25[]行憲紀念日 12-26[] 12-27[]週日"
	if got != want {
		t.Fatalf("week ahead = %s\nwant %s", got, want)
	}
	if days := weekAhead(c, []store.CrewAssignment{done, finished}, today); len(days) != 0 {
		t.Fatalf("no crew coming should hide the week: %+v", days)
	}
	accepted := time.Date(2026, 12, 20, 0, 0, 0, 0, time.UTC)
	c.AcceptedAt = &accepted
	if days := weekAhead(c, []store.CrewAssignment{tiling}, today); len(days) != 0 {
		t.Fatalf("accepted case should hide the week: %+v", days)
	}
}

func TestProgressLinkShowsWeekAheadByCaseCalendarWithoutCrewDetails(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	*tc.clock = time.Date(2026, 12, 21, 1, 0, 0, 0, time.UTC)
	caseID := tc.newCase("林宅")
	tc.stopNotice(store.StopNoticeInput{Title: "大樓消防檢查", StartsOn: "2026-12-23", EndsOn: "2026-12-23", CaseIDs: []int64{caseID}})
	tc.assign(caseID, store.CrewAssignmentInput{Trade: "水電", CrewName: "王水電", CrewPhone: "0911-000-111", StartsOn: "2026-12-21", EndsOn: "2026-12-22", Note: "WEEKNOTECANARY", AgreedPay: agreedPay(37373)})
	tc.assign(caseID, store.CrewAssignmentInput{Trade: "木作", CrewName: "李木作", CrewPhone: "0922-000-111", StartsOn: "2026-12-23", EndsOn: "2026-12-27", SundayWork: true})
	tc.assign(caseID, store.CrewAssignmentInput{Trade: "油漆", CrewName: "陳油漆", StartsOn: "2026-12-26", EndsOn: "2026-12-27"})
	var link shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/progress-link", caseID), nil, http.StatusOK, &link)

	var raw json.RawMessage
	tc.anonymous().do(http.MethodGet, "/api/share/"+link.Token, nil, http.StatusOK, &raw)
	var view struct {
		Progress struct {
			WeekAhead []shareWeekDay `json:"weekAhead"`
		} `json:"progress"`
	}
	if err := json.Unmarshal(raw, &view); err != nil {
		t.Fatal(err)
	}
	want := "12-21[水電] 12-22[水電] 12-23[]大樓消防檢查 12-24[木作] 12-25[]行憲紀念日 12-26[木作 油漆] 12-27[木作]"
	if got := weekAheadLine(view.Progress.WeekAhead); got != want {
		t.Fatalf("week ahead = %s\nwant %s", got, want)
	}
	for _, leak := range []string{"王水電", "李木作", "陳油漆", "0911-000-111", "0922-000-111", "WEEKNOTECANARY", "37373", "sundayWork"} {
		if strings.Contains(string(raw), leak) {
			t.Errorf("progress share leaks %q", leak)
		}
	}
}
