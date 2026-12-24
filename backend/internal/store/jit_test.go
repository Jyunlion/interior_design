package store_test

import (
	"context"
	"database/sql"
	"os"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/store"
	"github.com/Jyunlion/interior_design/backend/internal/storetest"
)

func TestOpenTurnsOffJITForTheDatabase(t *testing.T) {
	t.Parallel()
	dataStore, err := store.Open(context.Background(), storetest.SchemaURL(t), nil)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = dataStore.Close() })
	db, err := sql.Open("pgx", os.Getenv("TEST_DATABASE_URL"))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = db.Close() })
	var jit string
	if err := db.QueryRowContext(context.Background(), `SELECT current_setting('jit')`).Scan(&jit); err != nil {
		t.Fatal(err)
	}
	if jit != "off" {
		t.Fatalf("new sessions run with jit = %q; JIT compiling the case summary query costs over 100 ms once lists pass about 130 cases", jit)
	}
}
