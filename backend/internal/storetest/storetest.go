package storetest

import (
	"context"
	"crypto/rand"
	"database/sql"
	"encoding/hex"
	"net/url"
	"os"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/blob"
	"github.com/Jyunlion/interior_design/backend/internal/store"
	_ "github.com/jackc/pgx/v5/stdlib"
)

const (
	databaseURLEnv = "TEST_DATABASE_URL"
	connsPerTest   = 2
)

func Open(t *testing.T) *store.Store {
	t.Helper()
	photos, err := blob.NewDir(t.TempDir())
	if err != nil {
		t.Fatalf("photo dir: %v", err)
	}
	return OpenWithPhotos(t, photos)
}

func OpenWithPhotos(t *testing.T, photos blob.Store) *store.Store {
	t.Helper()
	dataStore, err := store.OpenMigrated(clonedDatabaseURL(t), photos)
	if err != nil {
		t.Fatalf("open store: %v", err)
	}
	dataStore.LimitConnections(connsPerTest)
	t.Cleanup(func() { _ = dataStore.Close() })
	return dataStore
}

func SchemaURL(t *testing.T) string {
	t.Helper()
	baseURL := requireBaseURL(t)
	schemaName := "test_" + randomSuffix(t)
	admin := openAdmin(t, baseURL)
	if _, err := admin.ExecContext(context.Background(), "CREATE SCHEMA "+schemaName); err != nil {
		t.Fatalf("create schema: %v", err)
	}
	t.Cleanup(func() { _, _ = admin.ExecContext(context.Background(), "DROP SCHEMA "+schemaName+" CASCADE") })
	return withParameter(t, baseURL, "search_path", schemaName)
}

func requireBaseURL(t *testing.T) string {
	t.Helper()
	baseURL := os.Getenv(databaseURLEnv)
	if baseURL == "" {
		t.Skipf("%s is not set; skipping PostgreSQL-backed test", databaseURLEnv)
	}
	return baseURL
}

func openAdmin(t *testing.T, baseURL string) *sql.DB {
	t.Helper()
	admin, err := sql.Open("pgx", baseURL)
	if err != nil {
		t.Fatalf("open admin connection: %v", err)
	}
	t.Cleanup(func() { _ = admin.Close() })
	return admin
}

func withParameter(t *testing.T, rawURL, name, value string) string {
	t.Helper()
	parsed, err := url.Parse(rawURL)
	if err != nil {
		t.Fatalf("parse %s: %v", databaseURLEnv, err)
	}
	query := parsed.Query()
	query.Set(name, value)
	parsed.RawQuery = query.Encode()
	return parsed.String()
}

func randomSuffix(t *testing.T) string {
	t.Helper()
	buf := make([]byte, 6)
	if _, err := rand.Read(buf); err != nil {
		t.Fatalf("random: %v", err)
	}
	return hex.EncodeToString(buf)
}
