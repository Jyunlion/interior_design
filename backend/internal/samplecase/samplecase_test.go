package samplecase

import (
	"context"
	"encoding/json"
	"errors"
	"math"
	"os"
	"path/filepath"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/blob"
	"github.com/Jyunlion/interior_design/backend/internal/domain"
	"github.com/Jyunlion/interior_design/backend/internal/store"
	"github.com/Jyunlion/interior_design/backend/internal/storetest"
)

func TestSampleCaseTellsAHalfFinishedCaseOnAnyDay(t *testing.T) {
	for _, today := range []string{"2026-12-24", "2027-02-17", "2027-05-01", "2027-05-02", "2027-10-10"} {
		t.Run(today, func(t *testing.T) {
			s := storetest.Open(t)
			now, err := time.ParseInLocation("2006-01-02 15:04", today+" 08:30", domain.Taipei)
			if err != nil {
				t.Fatal(err)
			}
			s.SetClock(func() time.Time { return now })
			id := create(t, s)
			c, err := s.GetCase(t.Context(), id)
			if err != nil {
				t.Fatal(err)
			}
			if !c.Sample {
				t.Fatal("the case is not marked as a sample")
			}
			checkMoney(t, s, id)
			checkDesign(t, s, id)
		})
	}
}

func checkMoney(t *testing.T, s *store.Store, id int64) {
	t.Helper()
	quotes, err := s.ListQuotes(t.Context(), id)
	if err != nil {
		t.Fatal(err)
	}
	orders, err := s.ListChangeOrders(t.Context(), id)
	if err != nil {
		t.Fatal(err)
	}
	payments, err := s.ListPayments(t.Context(), id)
	if err != nil {
		t.Fatal(err)
	}
	if len(quotes) != 1 || quotes[0].Total != 1_000_000 {
		t.Fatalf("quotes = %+v, want one of 1,000,000", quotes)
	}
	if len(orders) != 1 || orders[0].Total != 36_000 {
		t.Fatalf("change orders = %+v, want one of 36,000", orders)
	}
	var billed, received int64
	for _, payment := range payments {
		billed += payment.Amount
		received += payment.PaidAmount
	}
	if billed != 1_036_000 || received != 300_000 {
		t.Fatalf("billed %d and received %d, want 1,036,000 and 300,000", billed, received)
	}
}

func checkDesign(t *testing.T, s *store.Store, id int64) {
	t.Helper()
	spaces, err := s.CaseSpaces(t.Context(), id)
	if err != nil {
		t.Fatal(err)
	}
	finished := 0
	for _, space := range spaces.Spaces {
		for _, need := range space.Needs {
			if need.Status == store.NeedOpen {
				t.Errorf("%s still has the need %q open", space.Name, need.Text)
			}
		}
		for _, finish := range space.Surfaces {
			finished++
			if finish.SelectionID == 0 && !finish.Skipped {
				t.Errorf("%s %s has no material", space.Name, finish.Surface)
			}
		}
	}
	if finished != len(measurements)*4+2 {
		t.Errorf("%d surface finishes, want four a room and the two parts of the living room wall", finished)
	}
	waiting := map[string]bool{}
	for _, choice := range spaces.Choices {
		if choice.Status == store.SurfaceChoiceWaiting {
			waiting[choice.Location+choice.Item] = true
		}
	}
	if len(waiting) != 1 || !waiting["廚房中島檯面"] {
		t.Errorf("waiting for the client: %v, want only the island counter", waiting)
	}
	items, err := s.CaseClientItems(t.Context(), id)
	if err != nil {
		t.Fatal(err)
	}
	for _, item := range items {
		if item.SizeMissing() {
			t.Errorf("the size of %s is missing", item.Name)
		}
	}
	checkDrawings(t, s, id)
}

func checkDrawings(t *testing.T, s *store.Store, id int64) {
	t.Helper()
	drawings, err := s.ListLatestDrawings(t.Context(), id)
	if err != nil {
		t.Fatal(err)
	}
	if len(drawings) != 2 {
		t.Fatalf("%d drawings, want 2", len(drawings))
	}
	for _, drawing := range drawings {
		plan, err := s.DrawingPlan(t.Context(), id, drawing.GroupID)
		if err != nil {
			t.Fatal(err)
		}
		if plan.Unchecked || len(plan.Marks) < len(layoutMarks)+len(laterLayoutMarks) {
			t.Errorf("%s has %d pins, unchecked %v", drawing.Title, len(plan.Marks), plan.Unchecked)
		}
	}
	versions, err := s.ListDocuments(t.Context(), id)
	if err != nil {
		t.Fatal(err)
	}
	for _, version := range versions {
		if version.Latest || version.Category != store.DocumentDrawing {
			continue
		}
		earlier, err := s.EarlierPins(t.Context(), version.ID)
		if err != nil {
			t.Fatal(err)
		}
		if !earlier.Known || len(earlier.Changes) != 4 {
			t.Errorf("the layout's first version shows %d pin changes, want 4", len(earlier.Changes))
		}
	}
	crews, err := s.ListCaseSchedule(t.Context(), id)
	if err != nil {
		t.Fatal(err)
	}
	for _, crew := range crews {
		if update := crew.CrewUpdate(); update != nil && update.Seen != "" {
			t.Errorf("%s still has changes to read: %+v", crew.Trade, update)
		}
	}
}

func TestQuotedQuantitiesMatchTheDesign(t *testing.T) {
	const cm2PerPing, cmPerChi = 33_058.0, 30.3
	perimeter, openings, doors := map[string]float64{}, map[string]float64{}, map[string]float64{}
	area := map[string][3]float64{}
	for _, room := range measurements {
		perimeter[room.Name] = float64(2 * (room.LengthCm + room.WidthCm))
		for _, opening := range room.Openings {
			openings[room.Name] += float64(opening.WidthCm * opening.HeightCm * opening.Count)
			if opening.Kind == store.OpeningDoor {
				doors[room.Name] += float64(opening.WidthCm * opening.Count)
			}
		}
		floor := float64(room.LengthCm*room.WidthCm) / cm2PerPing
		area[room.Name] = [3]float64{floor, (perimeter[room.Name]*float64(room.HeightCm) - openings[room.Name]) / cm2PerPing, (perimeter[room.Name] - doors[room.Name]) / cmPerChi}
	}
	designed := map[string]float64{}
	for _, listed := range surfaces {
		room := area[listed.space]
		size := map[store.SurfaceKind]float64{store.SurfaceFloor: room[0], store.SurfaceCeiling: room[0], store.SurfaceWall: room[1], store.SurfaceSkirting: room[2]}[listed.surface]
		for _, part := range listed.parts {
			if part.material == "swatch-slat" {
				size -= float64(part.widthCm*part.heightCm) / cm2PerPing
			}
		}
		designed[string(listed.surface)+" "+listed.material] += size
	}
	sockets, lights := 0, 0
	for _, outlet := range outlets {
		if outlet.Kind == "燈具出線" {
			lights += outlet.Quantity
		} else {
			sockets += outlet.Quantity
		}
	}
	quoted := map[string]float64{}
	for _, item := range quoteItems {
		quoted[item.Name] += float64(item.QuantityMilli) / 1000
	}
	for name, want := range map[string]float64{
		"超耐磨木地板": designed["floor swatch-oak"], "踢腳板": designed["skirting swatch-skirting"], "天花板乳膠漆": designed["ceiling swatch-white"], "平釘天花板": designed["ceiling swatch-white"],
		"壁面乳膠漆": designed["wall swatch-white"], "地坪木紋磚鋪設": designed["floor swatch-wood-tile"], "浴室地壁磁磚": designed["floor swatch-floor-tile"] + designed["wall swatch-tile"],
		"插座開關新增": float64(sockets), "燈具迴路配線": float64(lights), "崁燈": float64(lights) - quoted["墨綠吊燈"],
	} {
		if got := quoted[name]; math.Abs(got-want) >= 1 {
			t.Errorf("%s is quoted as %.1f, but the design has %.1f", name, got, want)
		}
	}
}

func TestSampleCaseLeavesNothingBehind(t *testing.T) {
	dir := t.TempDir()
	photos, err := blob.NewDir(dir)
	if err != nil {
		t.Fatal(err)
	}
	s := storetest.OpenWithPhotos(t, photos)
	before := dump(t, s)
	create(t, s)
	if files := filesIn(t, dir); files < 26 {
		t.Fatalf("%d files, want the pictures and the drawings", files)
	}
	for range 2 {
		if err := s.DeleteSampleCase(t.Context()); err != nil {
			t.Fatal(err)
		}
	}
	after := dump(t, s)
	for table, rows := range before {
		if string(rows) != string(after[table]) {
			t.Errorf("%s changed from %s to %s", table, rows, after[table])
		}
	}
	if files := filesIn(t, dir); files != 0 {
		t.Errorf("%d files stayed", files)
	}
}

func TestSampleCaseTakesFewTripsToTheDatabase(t *testing.T) {
	const mostToCreate, mostToDelete = 330, 6
	s := storetest.Open(t)
	ctx, statements := store.WithQueryCount(t.Context())
	if _, err := Create(ctx, s); err != nil {
		t.Fatal(err)
	}
	if sent := statements(); sent == 0 || sent > mostToCreate {
		t.Errorf("creating the sample sent %d statements, want 1 to %d: each is a trip of about 10 ms while a new designer waits", sent, mostToCreate)
	}
	ctx, statements = store.WithQueryCount(t.Context())
	if err := s.DeleteSampleCase(ctx); err != nil {
		t.Fatal(err)
	}
	if sent := statements(); sent == 0 || sent > mostToDelete {
		t.Errorf("deleting the sample sent %d statements, want 1 to %d", sent, mostToDelete)
	}
}

type interruptedPhotos struct {
	blob.Store
	puts      atomic.Int64
	interrupt func() error
}

func (p *interruptedPhotos) Put(ctx context.Context, name, contentType string, data []byte) error {
	if p.puts.Add(1) == 25 {
		if err := p.interrupt(); err != nil {
			return err
		}
	}
	return p.Store.Put(ctx, name, contentType, data)
}

func TestSampleCaseStoppedHalfWayLeavesNothing(t *testing.T) {
	uploadFailed := errors.New("the upload failed")
	for name, interrupt := range map[string]func(leave context.CancelFunc) error{
		"a file cannot be saved": func(context.CancelFunc) error { return uploadFailed },
		"the designer leaves":    func(leave context.CancelFunc) error { leave(); return nil },
	} {
		t.Run(name, func(t *testing.T) {
			dir := t.TempDir()
			files, err := blob.NewDir(dir)
			if err != nil {
				t.Fatal(err)
			}
			ctx, leave := context.WithCancel(t.Context())
			defer leave()
			s := storetest.OpenWithPhotos(t, &interruptedPhotos{Store: files, interrupt: func() error { return interrupt(leave) }})
			before := dump(t, s)
			if _, err := Create(ctx, s); err == nil {
				t.Fatal("the interrupted sample was reported as made")
			}
			for table, rows := range dump(t, s) {
				if string(rows) != string(before[table]) {
					t.Errorf("%s kept %s", table, rows)
				}
			}
			if left := filesIn(t, dir); left != 0 {
				t.Errorf("%d files stayed", left)
			}
			if id := create(t, s); id == 0 {
				t.Error("the sample cannot be made after a failed try")
			}
		})
	}
}

func TestSampleCaseIsMadeOnce(t *testing.T) {
	s := storetest.Open(t)
	ids := make([]int64, 3)
	var taps sync.WaitGroup
	for i := range ids {
		taps.Go(func() { ids[i], _ = Create(context.Background(), s) })
	}
	taps.Wait()
	if ids[0] == 0 || ids[0] != ids[1] || ids[1] != ids[2] {
		t.Fatalf("ids = %v, want one case", ids)
	}
	cases, err := s.ListCases(t.Context(), false)
	if err != nil {
		t.Fatal(err)
	}
	if len(cases) != 1 {
		t.Fatalf("%d cases, want 1", len(cases))
	}
}

func create(t *testing.T, s *store.Store) int64 {
	t.Helper()
	id, err := Create(t.Context(), s)
	if err != nil {
		t.Fatal(err)
	}
	return id
}

func dump(t *testing.T, s *store.Store) map[string]json.RawMessage {
	t.Helper()
	tables, err := s.DumpTables(t.Context())
	if err != nil {
		t.Fatal(err)
	}
	return tables
}

func filesIn(t *testing.T, dir string) int {
	t.Helper()
	count := 0
	err := filepath.WalkDir(dir, func(_ string, entry os.DirEntry, err error) error {
		if err == nil && !entry.IsDir() {
			count++
		}
		return err
	})
	if err != nil {
		t.Fatal(err)
	}
	return count
}

func TestSampleCaseSurvivesBackupAndRestore(t *testing.T) {
	s, restored := storetest.Open(t), storetest.Open(t)
	id := create(t, s)
	if _, err := restored.RestoreTables(t.Context(), dump(t, s), true); err != nil {
		t.Fatal(err)
	}
	if found, err := restored.SampleCaseID(t.Context()); err != nil || found != id {
		t.Fatalf("restored sample = %d, %v, want %d", found, err, id)
	}
	checkMoney(t, restored, id)
	if err := restored.DeleteSampleCase(t.Context()); err != nil {
		t.Fatal(err)
	}
}
