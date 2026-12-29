package store

import (
	"errors"
	"slices"
	"strings"
	"testing"
	"testing/synctest"
	"time"

	"github.com/jackc/pgx/v5/pgconn"
)

func TestSplittingKeepsSemicolonsInsideTextAndBlocks(t *testing.T) {
	script := "CREATE TABLE a (x TEXT DEFAULT 'it''s; fine');\n\nDO $$ BEGIN PERFORM 1; PERFORM 'x;'; END $$;\nUPDATE a SET x = ';' WHERE x = '';\n"
	want := []string{
		"CREATE TABLE a (x TEXT DEFAULT 'it''s; fine')",
		"DO $$ BEGIN PERFORM 1; PERFORM 'x;'; END $$",
		"UPDATE a SET x = ';' WHERE x = ''",
	}
	if got := splitStatements(script); !slices.Equal(got, want) {
		t.Fatalf("got %q", got)
	}
	if got := dataStatements(want); !slices.Equal(got, want[2:]) {
		t.Fatalf("data statements %q", got)
	}
}

func TestSplittingTheSchemaLosesNothing(t *testing.T) {
	withoutSpaceOrEnds := func(text string) string {
		return strings.Join(strings.Fields(strings.ReplaceAll(text, ";", " ")), " ")
	}
	statements := splitStatements(schema)
	if withoutSpaceOrEnds(strings.Join(statements, ";\n")) != withoutSpaceOrEnds(schema) {
		t.Fatal("the split statements differ from schema.sql")
	}
	for _, statement := range statements {
		known := slices.ContainsFunc([]string{"CREATE ", "ALTER TABLE ", "DROP TABLE ", "DO $$", "UPDATE ", "INSERT INTO "}, func(start string) bool {
			return strings.HasPrefix(statement, start)
		})
		if !known {
			t.Errorf("unexpected statement: %.80s", statement)
		}
	}
}

func TestOnlyStatementsThatChangeSomethingArePending(t *testing.T) {
	catalog := schemaCatalog{
		relations:  map[string]bool{"old": true, "old_index": true, "legacy": true},
		hasDefault: map[schemaColumn]bool{{"old", "plain"}: false, {"old", "defaulted"}: true},
		defaultsTo: map[schemaColumn]string{{"old", "defaulted"}: "true"},
	}
	for statement, pending := range map[string]bool{
		"CREATE TABLE IF NOT EXISTS old (id BIGINT)":                                false,
		"CREATE TABLE IF NOT EXISTS fresh (id BIGINT)":                              true,
		"CREATE INDEX IF NOT EXISTS old_index ON old (plain)":                       false,
		"CREATE UNIQUE INDEX IF NOT EXISTS new_index ON old (plain)":                true,
		"ALTER TABLE old ADD COLUMN IF NOT EXISTS plain TEXT":                       false,
		"ALTER TABLE old ADD COLUMN IF NOT EXISTS added TEXT":                       true,
		"ALTER TABLE old ADD COLUMN IF NOT EXISTS plain TEXT, ADD COLUMN also TEXT": true,
		"ALTER TABLE old ALTER COLUMN plain DROP DEFAULT":                           false,
		"ALTER TABLE old ALTER COLUMN defaulted DROP DEFAULT":                       true,
		"ALTER TABLE old ALTER COLUMN added DROP DEFAULT":                           true,
		"ALTER TABLE old ALTER COLUMN defaulted SET DEFAULT TRUE":                   false,
		"ALTER TABLE old ALTER COLUMN defaulted SET DEFAULT FALSE":                  true,
		"ALTER TABLE old ALTER COLUMN plain SET DEFAULT TRUE":                       true,
		"ALTER TABLE old DROP COLUMN IF EXISTS gone":                                false,
		"ALTER TABLE old DROP COLUMN IF EXISTS plain":                               true,
		"DROP TABLE IF EXISTS gone":                                                 false,
		"DROP TABLE IF EXISTS legacy":                                               true,
		"ALTER TABLE old ALTER COLUMN plain SET NOT NULL":                           true,
		"UPDATE old SET plain = '' WHERE plain IS NULL":                             true,
		"DO $$ BEGIN NULL; END $$":                                                  true,
	} {
		if got := len(catalog.pending([]string{statement})) == 1; got != pending {
			t.Errorf("pending %v, want %v: %s", got, pending, statement)
		}
	}
	addedThenDropped := []string{"ALTER TABLE old ADD COLUMN IF NOT EXISTS brief TEXT", "ALTER TABLE old DROP COLUMN IF EXISTS brief"}
	if got := catalog.pending(addedThenDropped); len(got) != 2 {
		t.Errorf("a column that is added and dropped again leaves %q", got)
	}
}

func TestEachStepLocksOneTableAndKeepsItsDataWithIt(t *testing.T) {
	addSent, dropDefault, fill := "ALTER TABLE links ADD COLUMN IF NOT EXISTS sent TEXT DEFAULT ''", "ALTER TABLE links ALTER COLUMN sent DROP DEFAULT", "UPDATE links SET sent = made WHERE sent = ''"
	addTax, block, table, index := "ALTER TABLE quotes ADD COLUMN IF NOT EXISTS tax INTEGER", "DO $$ BEGIN NULL; END $$", "CREATE TABLE IF NOT EXISTS fresh (id BIGINT)", "CREATE INDEX IF NOT EXISTS fresh_id ON fresh (id)"
	statements := []string{addSent, dropDefault, fill, addTax, block, table, index}
	catalog := schemaCatalog{relations: map[string]bool{"links": true, "quotes": true}}
	want := [][]string{{addSent, dropDefault, fill}, {addTax}, {block}, {table, index}}
	if got := catalog.stepsLockingOneTableEach(statements); !slices.EqualFunc(got, want, slices.Equal) {
		t.Errorf("steps %q", got)
	}
	if got := (schemaCatalog{}).stepsLockingOneTableEach(statements); len(got) != 1 || !slices.Equal(got[0], statements) {
		t.Errorf("an empty database is filled in %d steps", len(got))
	}
}

func TestLockConflictsAreTriedAgainOnlySoOften(t *testing.T) {
	for name, tc := range map[string]struct {
		code      string
		failures  int
		wantTries int
		wantError bool
	}{
		"deadlock once":    {pgDeadlockDetected, 1, 2, false},
		"timeout twice":    {pgLockNotAvailable, 2, 3, false},
		"always locked":    {pgLockNotAvailable, 100, schemaAttempts, true},
		"something broken": {"42703", 100, 1, true},
	} {
		t.Run(name, func(t *testing.T) {
			synctest.Test(t, func(t *testing.T) {
				started, tries := time.Now(), 0
				err := retryWhileLocked(t.Context(), func() error {
					tries++
					if tries <= tc.failures {
						return errors.Join(errors.New("apply"), &pgconn.PgError{Code: tc.code})
					}
					return nil
				})
				if tries != tc.wantTries || (err != nil) != tc.wantError || time.Since(started) > 30*time.Second {
					t.Fatalf("%d tries in %s, error %v", tries, time.Since(started), err)
				}
			})
		})
	}
}
