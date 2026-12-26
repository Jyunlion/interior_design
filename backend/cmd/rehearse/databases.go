package main

import (
	"context"
	"crypto/rand"
	"database/sql"
	"errors"
	"fmt"
	"io"
	"net"
	"net/url"
	"strings"

	"github.com/jackc/pgx/v5"
	_ "github.com/jackc/pgx/v5/stdlib"
)

type databases struct {
	admin *sql.DB
	base  *url.URL
	names *[]string
}

func openDatabases(ctx context.Context, databaseURL string) (databases, error) {
	base, err := localDatabase(databaseURL)
	if err != nil {
		return databases{}, err
	}
	admin, err := sql.Open("pgx", databaseURL)
	if err != nil {
		return databases{}, err
	}
	if err := admin.PingContext(ctx); err != nil {
		return databases{}, errors.Join(fmt.Errorf("connect to PostgreSQL: %w", err), admin.Close())
	}
	return databases{admin: admin, base: base, names: &[]string{}}, nil
}

func localDatabase(databaseURL string) (*url.URL, error) {
	if databaseURL == "" {
		return nil, errors.New("set -database-url or TEST_DATABASE_URL")
	}
	parsed, err := url.Parse(databaseURL)
	if err != nil {
		return nil, errors.New("the database URL is not a valid URL")
	}
	ip := net.ParseIP(parsed.Hostname())
	if parsed.Hostname() != "localhost" && (ip == nil || !ip.IsLoopback()) {
		return nil, fmt.Errorf("refusing host %q: the rehearsal only runs on a local PostgreSQL", parsed.Hostname())
	}
	if parsed.Query().Has("host") || parsed.Query().Has("hostaddr") {
		return nil, errors.New("refusing a host parameter: the rehearsal only runs on a local PostgreSQL")
	}
	return parsed, nil
}

func (d databases) create(ctx context.Context, purpose string) (string, error) {
	name := "rehearse_" + purpose + "_" + strings.ToLower(rand.Text()[:10])
	if _, err := d.admin.ExecContext(ctx, "CREATE DATABASE "+pgx.Identifier{name}.Sanitize()); err != nil {
		return "", fmt.Errorf("create %s: %w", name, err)
	}
	*d.names = append(*d.names, name)
	created := *d.base
	created.Path = "/" + name
	return created.String(), nil
}

func (d databases) close() error {
	errs := []error{}
	for _, name := range *d.names {
		_, err := d.admin.ExecContext(context.Background(), "DROP DATABASE "+pgx.Identifier{name}.Sanitize()+" WITH (FORCE)")
		errs = append(errs, err)
	}
	return errors.Join(append(errs, d.admin.Close())...)
}

func joinClose(err error, closer io.Closer) error {
	return errors.Join(err, closer.Close())
}
