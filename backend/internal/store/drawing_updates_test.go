package store

import (
	"slices"
	"testing"
	"time"
)

func drawingDay(day int) time.Time {
	return time.Date(2026, 12, day, 2, 0, 0, 0, time.UTC)
}

func openedOn(day int) *time.Time {
	at := drawingDay(day)
	return &at
}

func TestDrawingStatusComparesWithTheLastVersionTheCrewSaw(t *testing.T) {
	t.Parallel()
	versions := []revisedDrawing{
		{ID: 1, GroupID: 1, Version: 1, CreatedAt: drawingDay(1)},
		{ID: 2, GroupID: 1, Version: 2, CreatedAt: drawingDay(5), NeedsCheck: true, Trades: "水電工程", Note: "插座右移"},
		{ID: 3, GroupID: 1, Version: 3, CreatedAt: drawingDay(8), NeedsCheck: true, Trades: "木作", Note: "櫃體加高"},
		{ID: 4, GroupID: 1, Version: 4, CreatedAt: drawingDay(10), NeedsCheck: true, Note: "全部重排"},
		{ID: 5, GroupID: 1, Version: 5, CreatedAt: drawingDay(11), Note: "只改圖框"},
	}
	viewedSecond := []drawingCrewViewed{{DocumentID: 2, AssignmentID: 7, By: "阿明", At: drawingDay(6)}}
	for name, test := range map[string]struct {
		crew     drawingCrew
		versions []revisedDrawing
		views    []drawingCrewViewed
		state    DrawingViewState
		changes  []int64
		previous int64
		affected bool
	}{
		"opened the first version":                    {crew: drawingCrew{Trade: "水電", OpenedAt: openedOn(2)}, versions: versions, state: DrawingWaiting, changes: []int64{4, 2}, previous: 1, affected: true},
		"confirmed the second version":                {crew: drawingCrew{Trade: "水電", OpenedAt: openedOn(2)}, versions: versions, views: viewedSecond, state: DrawingWaiting, changes: []int64{4}, previous: 2, affected: true},
		"a later version for another trade":           {crew: drawingCrew{Trade: "水電", OpenedAt: openedOn(2)}, versions: versions[:3], views: viewedSecond, state: DrawingSeen, previous: 2, affected: true},
		"first opened after the change":               {crew: drawingCrew{Trade: "水電", OpenedAt: openedOn(12)}, versions: versions, state: DrawingSeen, previous: 5, affected: true},
		"link never opened":                           {crew: drawingCrew{Trade: "水電", Linked: true}, versions: versions[:2], state: DrawingUnopened, changes: []int64{2}, affected: true},
		"no link yet":                                 {crew: drawingCrew{Trade: "水電"}, versions: versions[:2], state: DrawingNoLink, changes: []int64{2}, affected: true},
		"another trade":                               {crew: drawingCrew{Trade: "油漆", OpenedAt: openedOn(2)}, versions: versions[:3], state: DrawingSeen, previous: 1},
		"everyone is affected when no trade is named": {crew: drawingCrew{Trade: "油漆", OpenedAt: openedOn(9)}, versions: versions[:4], state: DrawingWaiting, changes: []int64{4}, previous: 3, affected: true},
		"older versions were deleted":                 {crew: drawingCrew{Trade: "水電", OpenedAt: openedOn(2)}, versions: versions[1:2], state: DrawingWaiting, changes: []int64{2}, affected: true},
	} {
		t.Run(name, func(t *testing.T) {
			test.crew.ID = 7
			status, affected := drawingUpdates{Views: test.views}.statusOf(test.crew, test.versions)
			changes := []int64{}
			for _, change := range status.Changes {
				changes = append(changes, change.Version)
			}
			previous := int64(0)
			if status.Previous != nil {
				previous = status.Previous.Version
			}
			if affected != test.affected || status.State != test.state || !slices.Equal(changes, append([]int64{}, test.changes...)) || previous != test.previous {
				t.Fatalf("affected %v, state %s, changes %v, previous %d", affected, status.State, changes, previous)
			}
		})
	}
}

func TestUnseenDrawingsRemindOnlyWhileTheCrewIsNearOrWorking(t *testing.T) {
	t.Parallel()
	const today = "2026-12-20"
	for name, test := range map[string]struct {
		status CrewDrawingStatus
		want   bool
	}{
		"enters in seven days":           {CrewDrawingStatus{State: DrawingWaiting, StartsOn: "2026-12-27", endsOn: "2026-12-28"}, true},
		"enters in eight days":           {CrewDrawingStatus{State: DrawingWaiting, StartsOn: "2026-12-28", endsOn: "2026-12-29"}, false},
		"already working":                {CrewDrawingStatus{State: DrawingWaiting, StartsOn: "2026-12-10", endsOn: "2026-12-22"}, true},
		"ended long ago without report":  {CrewDrawingStatus{State: DrawingWaiting, StartsOn: "2026-11-01", endsOn: "2026-12-05"}, false},
		"asked to redo work long ago":    {CrewDrawingStatus{State: DrawingWaiting, StartsOn: "2026-11-01", endsOn: "2026-12-05", rework: true}, true},
		"working without opening a link": {CrewDrawingStatus{State: DrawingUnopened, StartsOn: "2026-12-20", endsOn: "2026-12-22"}, true},
		"not opened and not started":     {CrewDrawingStatus{State: DrawingUnopened, StartsOn: "2026-12-21", endsOn: "2026-12-22"}, false},
		"has no link":                    {CrewDrawingStatus{State: DrawingNoLink, StartsOn: "2026-12-10", endsOn: "2026-12-22"}, false},
		"seen":                           {CrewDrawingStatus{State: DrawingSeen, StartsOn: "2026-12-10", endsOn: "2026-12-22"}, false},
	} {
		if got := len(unseenDrawings([]CrewDrawingStatus{test.status}, today)) == 1; got != test.want {
			t.Errorf("%s: reminded %v", name, got)
		}
	}
}

func TestUnseenDrawingsListTheCrewAlreadyWorkingFirst(t *testing.T) {
	t.Parallel()
	unseen := unseenDrawings([]CrewDrawingStatus{
		{GroupID: 1, AssignmentID: 5, State: DrawingWaiting, StartsOn: "2026-12-24", endsOn: "2026-12-26"},
		{GroupID: 2, AssignmentID: 6, State: DrawingWaiting, StartsOn: "2026-12-20", endsOn: "2026-12-26"},
	}, "2026-12-22")
	if len(unseen) != 2 || unseen[0].AssignmentID != 6 {
		t.Fatalf("unseen = %+v", unseen)
	}
}

func TestRetaggingADrawingMovesTheCheckToTheRightTrades(t *testing.T) {
	t.Parallel()
	for name, test := range map[string]struct{ affects, before, after, want []string }{
		"tagged after an untagged upload":    {nil, nil, []string{"水電"}, []string{"水電"}},
		"an explicit choice stays":           {[]string{"水電"}, nil, []string{"水電", "木作"}, []string{"水電"}},
		"everyone stays everyone":            {nil, []string{"水電"}, []string{"木作"}, nil},
		"a wrong tag is swapped":             {[]string{"水電工程"}, []string{"水電"}, []string{"木作"}, []string{"木作"}},
		"the only affected trade is removed": {[]string{"水電"}, []string{"水電", "木作"}, []string{"木作"}, nil},
		"removing every tag keeps the check": {[]string{"水電"}, []string{"水電"}, nil, []string{"水電"}},
	} {
		if got := retaggedRevision(test.affects, test.before, test.after); !slices.Equal(got, test.want) {
			t.Errorf("%s: %v", name, got)
		}
	}
}
