package storetest

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"net/url"
	"os"
	"sync"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/blob"
	"github.com/Jyunlion/interior_design/backend/internal/store"
	"github.com/jackc/pgx/v5"
)

const templateLockKey = 7406120417

var migratedTemplate = sync.OnceValues(func() (string, error) {
	return ensureTemplate(context.Background(), os.Getenv(databaseURLEnv))
})

func clonedDatabaseURL(t *testing.T) string {
	t.Helper()
	baseURL := requireBaseURL(t)
	template, err := migratedTemplate()
	if err != nil {
		t.Fatalf("prepare template database: %v", err)
	}
	admin := openAdmin(t, baseURL)
	name := "test_" + randomSuffix(t)
	if _, err := admin.ExecContext(context.Background(), "CREATE DATABASE "+name+" TEMPLATE "+quoted(template)); err != nil {
		t.Fatalf("clone template database: %v", err)
	}
	t.Cleanup(func() { _, _ = admin.ExecContext(context.Background(), "DROP DATABASE "+name+" WITH (FORCE)") })
	cloneURL, err := withDatabase(baseURL, name)
	if err != nil {
		t.Fatalf("parse %s: %v", databaseURLEnv, err)
	}
	return withParameter(t, cloneURL, "jit", "off")
}

func ensureTemplate(ctx context.Context, baseURL string) (name string, err error) {
	admin, err := sql.Open("pgx", baseURL)
	if err != nil {
		return "", err
	}
	defer func() { err = errors.Join(err, admin.Close()) }()
	conn, err := admin.Conn(ctx)
	if err != nil {
		return "", err
	}
	defer func() { err = errors.Join(err, conn.Close()) }()
	if _, err := conn.ExecContext(ctx, "SELECT pg_advisory_lock($1)", templateLockKey); err != nil {
		return "", err
	}

	var prefix string
	if err := conn.QueryRowContext(ctx, "SELECT current_database() || '_template_'").Scan(&prefix); err != nil {
		return "", err
	}
	name = prefix + store.SchemaFingerprint()
	existing, err := databasesWithPrefix(ctx, conn, prefix)
	if err != nil {
		return "", err
	}
	for _, database := range existing {
		if database == name {
			return name, nil
		}
	}
	for _, outdated := range existing {
		if _, err := conn.ExecContext(ctx, "DROP DATABASE "+quoted(outdated)); err != nil {
			return "", fmt.Errorf("drop outdated template: %w", err)
		}
	}
	return name, buildTemplate(ctx, conn, baseURL, name, prefix+"building")
}

func databasesWithPrefix(ctx context.Context, conn *sql.Conn, prefix string) (names []string, err error) {
	rows, err := conn.QueryContext(ctx, "SELECT datname FROM pg_database WHERE starts_with(datname, $1)", prefix)
	if err != nil {
		return nil, err
	}
	defer func() { err = errors.Join(err, rows.Close()) }()
	for rows.Next() {
		var name string
		if err := rows.Scan(&name); err != nil {
			return nil, err
		}
		names = append(names, name)
	}
	return names, rows.Err()
}

func buildTemplate(ctx context.Context, conn *sql.Conn, baseURL, name, building string) error {
	if _, err := conn.ExecContext(ctx, "CREATE DATABASE "+quoted(building)); err != nil {
		return err
	}
	buildingURL, err := withDatabase(baseURL, building)
	if err != nil {
		return err
	}
	var unusedPhotos blob.Store
	migrated, err := store.Open(ctx, buildingURL, unusedPhotos)
	if err != nil {
		return err
	}
	if err := migrated.Close(); err != nil {
		return err
	}
	_, err = conn.ExecContext(ctx, "ALTER DATABASE "+quoted(building)+" RENAME TO "+quoted(name))
	return err
}

func quoted(identifier string) string {
	return pgx.Identifier{identifier}.Sanitize()
}

func withDatabase(rawURL, database string) (string, error) {
	parsed, err := url.Parse(rawURL)
	if err != nil {
		return "", err
	}
	parsed.Path = "/" + database
	return parsed.String(), nil
}
