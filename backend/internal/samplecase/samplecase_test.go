package samplecase

import (
	"context"
	"encoding/json"
	"os"
	"path/filepath"
	"sync"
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

func TestSampleCaseLeavesNothingBehind(t *testing.T) {
	dir := t.TempDir()
	photos, err := blob.NewDir(dir)
	if err != nil {
		t.Fatal(err)
	}
	s := storetest.OpenWithPhotos(t, photos)
	before := dump(t, s)
	create(t, s)
	if files := filesIn(t, dir); files < 13 {
		t.Fatalf("%d files, want the pictures", files)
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
