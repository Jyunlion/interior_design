package store_test

import (
	"context"
	"database/sql"
	"os"
	"slices"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/store"
	"github.com/Jyunlion/interior_design/backend/internal/storetest"
)

type startFixture struct {
	t   *testing.T
	url string
	db  *sql.DB
}

func newStartFixture(t *testing.T) startFixture {
	t.Helper()
	url := storetest.SchemaURL(t)
	db, err := sql.Open("pgx", url)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = db.Close() })
	return startFixture{t, url, db}
}

func (f startFixture) start() {
	f.t.Helper()
	if err := f.tryStart(f.t.Context()); err != nil {
		f.t.Fatal(err)
	}
}

func (f startFixture) tryStart(ctx context.Context) error {
	opened, err := store.Open(ctx, f.url, nil)
	if err != nil {
		return err
	}
	return opened.Close()
}

func (f startFixture) exec(statement string) {
	f.t.Helper()
	if _, err := f.db.ExecContext(f.t.Context(), statement); err != nil {
		f.t.Fatal(err)
	}
}

func (f startFixture) count(query string) int {
	f.t.Helper()
	var count int
	if err := f.db.QueryRowContext(f.t.Context(), query).Scan(&count); err != nil {
		f.t.Fatal(err)
	}
	return count
}

func (f startFixture) changeMark(change string) {
	f.t.Helper()
	f.exec(`DO $$ BEGIN EXECUTE format('COMMENT ON TABLE crew_outlet_views IS %L', (obj_description('crew_outlet_views'::regclass)::jsonb || '` + change + `')::text); END $$`)
}

func (f startFixture) longAgo() {
	f.t.Helper()
	f.changeMark(`{"appliedAt": "2026-01-01T00:00:00Z"}`)
}

func (f startFixture) settle() {
	f.t.Helper()
	f.longAgo()
	f.start()
	if f.count(`SELECT COUNT(*) WHERE obj_description('crew_outlet_views'::regclass)::jsonb @> '{"settled": true}'`) != 1 {
		f.t.Fatal("the schema is not settled an hour after it was applied")
	}
}

func (f startFixture) olderServerConfirmsACrew(id string) {
	f.t.Helper()
	f.exec(`INSERT INTO cases (id, name, created_at, updated_at) VALUES (1, '王宅', '', '') ON CONFLICT DO NOTHING`)
	f.exec(`INSERT INTO crew_assignments (id, case_id, trade, starts_on, ends_on, created_at, confirmed_at) VALUES (` + id + `, 1, '磁磚', '2026-12-28', '2026-12-28', '', '2026-12-01T00:00:00Z')`)
}

func (f startFixture) crewsWithoutKnownDates() int {
	f.t.Helper()
	return f.count(`SELECT COUNT(*) FROM crew_assignments WHERE confirmed_at IS NOT NULL AND NOT known_confirmed`)
}

func (f startFixture) openRequest(statement string) (finish func()) {
	f.t.Helper()
	tx, err := f.db.BeginTx(f.t.Context(), nil)
	if err != nil {
		f.t.Fatal(err)
	}
	if _, err := tx.ExecContext(f.t.Context(), statement); err != nil {
		f.t.Fatal(err)
	}
	return func() { _ = tx.Rollback() }
}

func (f startFixture) keepRequesting() (stop func()) {
	ctx, cancel := context.WithCancel(f.t.Context())
	var running sync.WaitGroup
	for _, tables := range [][]string{
		{"cases", "quotes", "crew_assignments", "share_links"},
		{"share_links", "crew_assignments", "quotes", "cases"},
		{"photos", "cases", "sessions", "payment_milestones"},
	} {
		running.Go(func() {
			for ctx.Err() == nil {
				if err := f.readInOneTransaction(ctx, tables); err != nil && ctx.Err() == nil {
					f.t.Errorf("a request failed while a server started: %v", err)
					return
				}
			}
		})
	}
	return func() {
		cancel()
		running.Wait()
	}
}

func (f startFixture) readInOneTransaction(ctx context.Context, tables []string) error {
	tx, err := f.db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback() }()
	for _, table := range tables {
		if _, err := tx.ExecContext(ctx, `LOCK TABLE `+table+` IN ROW EXCLUSIVE MODE`); err != nil {
			return err
		}
		if _, err := tx.ExecContext(ctx, `SELECT pg_sleep(0.002)`); err != nil {
			return err
		}
	}
	return tx.Commit()
}

func TestAStartBesideRunningRequestsNeitherWaitsForThemNorStopsThem(t *testing.T) {
	f := newStartFixture(t)
	f.start()
	for _, name := range []string{"just applied", "an hour later", "settled"} {
		if name == "an hour later" {
			f.longAgo()
		}
		finish := f.openRequest(`UPDATE cases SET name = name; UPDATE share_links SET token = token; SELECT 1 FROM crew_assignments, line_items, photos, sessions`)
		stop := f.keepRequesting()
		for range 3 {
			ctx, cancel := context.WithTimeout(t.Context(), 3*time.Second)
			if err := f.tryStart(ctx); err != nil {
				t.Errorf("%s: %v", name, err)
			}
			cancel()
		}
		stop()
		finish()
	}
}

func TestAStartWithASettledSchemaSendsOneStatement(t *testing.T) {
	f := newStartFixture(t)
	f.start()
	f.settle()
	ctx, statements := store.WithQueryCount(t.Context())
	if err := f.tryStart(ctx); err != nil {
		t.Fatal(err)
	}
	if statements() != 1 {
		t.Fatalf("a start sends %d statements", statements())
	}
}

func TestServersStartingTogetherApplyTheSchemaOneAfterTheOther(t *testing.T) {
	f := newStartFixture(t)
	for range 2 {
		var starting sync.WaitGroup
		for range 4 {
			starting.Go(func() {
				if err := f.tryStart(t.Context()); err != nil {
					t.Errorf("one of four servers did not start: %v", err)
				}
			})
		}
		starting.Wait()
		f.exec(storetest.StartOfOlderServer + `ALTER TABLE cases DROP COLUMN is_sample; DROP TABLE weekly_report_photos`)
	}
}

func TestANewSchemaWaitsForRunningRequestsWithoutStoppingThem(t *testing.T) {
	f := newStartFixture(t)
	f.start()
	f.exec(storetest.StartOfOlderServer + `ALTER TABLE cases DROP COLUMN is_sample; ALTER TABLE quotes DROP COLUMN tax_rate`)
	finish := f.openRequest(`UPDATE cases SET name = name`)
	stop := f.keepRequesting()
	finished := time.AfterFunc(1200*time.Millisecond, finish)
	defer finished.Stop()
	f.start()
	stop()
	if f.count(`SELECT COUNT(*) FROM cases WHERE is_sample`) != 0 {
		t.Fatal("a new database has a sample case")
	}
}

func TestANewSchemaLocksOnlyTheTablesItChanges(t *testing.T) {
	f := newStartFixture(t)
	f.start()
	f.exec(storetest.StartOfOlderServer + `ALTER TABLE cases DROP COLUMN is_sample`)
	defer f.openRequest(`LOCK TABLE quotes, photos, crew_assignments, share_links, case_estimates, sessions, material_orders IN ROW EXCLUSIVE MODE`)()
	ctx, cancel := context.WithTimeout(t.Context(), 3*time.Second)
	defer cancel()
	if err := f.tryStart(ctx); err != nil {
		t.Fatal(err)
	}
}

func TestAMigratedDatabaseHasNoStructureLeftToApply(t *testing.T) {
	f := newStartFixture(t)
	opened, err := store.Open(t.Context(), f.url, nil)
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = opened.Close() }()
	pending, err := opened.PendingSchema(t.Context())
	if err != nil {
		t.Fatal(err)
	}
	for _, statement := range pending {
		if !strings.HasPrefix(statement, "DO $$") && !strings.HasPrefix(statement, "UPDATE ") && !strings.HasPrefix(statement, "INSERT INTO ") && statement != "DROP TABLE IF EXISTS crew_outlet_views" {
			t.Errorf("every new version would lock a table for a statement that is done; teach schemaCatalog to recognise it: %.120s", statement)
		}
	}
}

func TestAFailedSchemaStopsEveryStartUntilItIsApplied(t *testing.T) {
	f := newStartFixture(t)
	f.start()
	f.exec(storetest.StartOfOlderServer + `ALTER TABLE cases DROP COLUMN is_sample; DROP TABLE weekly_report_photos; CREATE VIEW weekly_report_photos AS SELECT 1 AS photo_id`)
	for range 2 {
		if err := f.tryStart(t.Context()); err == nil || !strings.Contains(err.Error(), "apply schema "+store.SchemaFingerprint()) || !strings.Contains(err.Error(), "weekly_report_photos") {
			t.Fatalf("starting on a schema that cannot be applied: %v", err)
		}
	}
	f.exec(`DROP VIEW weekly_report_photos`)
	f.start()
	f.count(`SELECT COUNT(*) FROM weekly_report_photos JOIN cases ON is_sample`)
}

func TestRowsAnOlderServerWritesAfterARollbackAreRepaired(t *testing.T) {
	f := newStartFixture(t)
	f.start()
	f.settle()
	olderSchema, err := os.ReadFile("schema.sql")
	if err != nil {
		t.Fatal(err)
	}
	f.exec(string(olderSchema))
	f.olderServerConfirmsACrew("11")
	f.start()
	if f.crewsWithoutKnownDates() != 0 {
		t.Fatal("a crew confirmed while the older server ran is not repaired")
	}
}

func TestRowsAnOlderServerWritesWhileTheNewOneTakesOverAreRepaired(t *testing.T) {
	f := newStartFixture(t)
	f.start()
	f.olderServerConfirmsACrew("11")
	f.start()
	f.olderServerConfirmsACrew("12")
	f.longAgo()
	f.start()
	if f.crewsWithoutKnownDates() != 0 {
		t.Fatal("a crew confirmed during the take-over is not repaired")
	}
}

func TestADatabaseCopiedElsewhereIsPreparedAgain(t *testing.T) {
	f := newStartFixture(t)
	f.start()
	f.settle()
	f.changeMark(`{"database": 1}`)
	f.olderServerConfirmsACrew("11")
	f.start()
	if f.crewsWithoutKnownDates() != 0 {
		t.Fatal("a copied database keeps the mark of the one it was copied from")
	}
}

func TestTheSchemaMarkStaysOutOfBackups(t *testing.T) {
	f := newStartFixture(t)
	opened, err := store.Open(t.Context(), f.url, nil)
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = opened.Close() }()
	tables, err := opened.DumpTables(t.Context())
	if err != nil {
		t.Fatal(err)
	}
	if _, found := tables["crew_outlet_views"]; found || slices.Contains(store.BackupExcludedTables(), "crew_outlet_views") {
		t.Fatal("the schema mark is part of the backup")
	}
}

func TestAReplacedCrewHasNotSeenTheWorkAfterARestart(t *testing.T) {
	f := newStartFixture(t)
	f.start()
	f.exec(`INSERT INTO cases (id, name, created_at, updated_at) VALUES (1, '王宅', '', '');
		INSERT INTO crew_assignments (id, case_id, trade, starts_on, ends_on, created_at) VALUES (11, 1, '磁磚', '2026-12-28', '2026-12-28', ''), (12, 1, '木作', '2026-12-28', '2026-12-28', '');
		INSERT INTO share_links (token, case_id, kind, target_id, created_at, first_opened_at, revoked_at) VALUES
			('replaced', 1, 'crew', 11, '', '2026-12-02T00:00:00Z', '2026-12-03T00:00:00Z'), ('opened', 1, 'crew', 12, '', '2026-12-02T00:00:00Z', NULL)`)
	f.start()
	if f.count(`SELECT COUNT(*) FROM crew_content_views WHERE crew_assignment_id = 11`) != 0 {
		t.Fatal("the new crew counts as having seen what the replaced one opened")
	}
	if f.count(`SELECT COUNT(*) FROM crew_content_views WHERE crew_assignment_id = 12`) != 1 {
		t.Fatal("work a crew opened before it was remembered is not filled in")
	}
}
