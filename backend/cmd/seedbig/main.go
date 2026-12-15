package main

import (
	"context"
	"database/sql"
	"flag"
	"fmt"
	"log"
	"os"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/blob"
	"github.com/Jyunlion/interior_design/backend/internal/store"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/stdlib"
)

type options struct {
	databaseURL     string
	cases           int
	siteLogsPerCase int
	seed            bool
	measure         bool
	runs            int
	tracePath       string
}

func main() {
	opts := options{}
	flag.StringVar(&opts.databaseURL, "database-url", os.Getenv("DATABASE_URL"), "PostgreSQL URL of a throwaway database")
	flag.IntVar(&opts.cases, "cases", 200, "cases to seed; three out of four are archived")
	flag.IntVar(&opts.siteLogsPerCase, "site-logs", 50, "site logs per case, each with two photo rows")
	flag.BoolVar(&opts.seed, "seed", false, "seed an empty database with a large realistic dataset")
	flag.BoolVar(&opts.measure, "measure", false, "time the main endpoints against the database and count queries")
	flag.IntVar(&opts.runs, "runs", 5, "timed runs per endpoint")
	flag.StringVar(&opts.tracePath, "trace", "", "instead of timing, list the SQL statements one GET runs, e.g. /api/cases/{case}/export ({case}, {quote}, {crew} and share labels such as {progress} are filled in)")
	flag.Parse()
	if err := run(context.Background(), opts); err != nil {
		log.Fatal(err)
	}
}

func run(ctx context.Context, opts options) error {
	if opts.databaseURL == "" {
		return fmt.Errorf("set -database-url or DATABASE_URL")
	}
	if !opts.seed && !opts.measure {
		return fmt.Errorf("pass -seed, -measure or both")
	}
	config, err := pgx.ParseConfig(opts.databaseURL)
	if err != nil {
		return fmt.Errorf("parse database url: %w", err)
	}
	counter := &queryCounter{}
	config.Tracer = counter
	photos, err := blob.NewDir(os.TempDir())
	if err != nil {
		return err
	}
	dataStore, err := store.Open(ctx, stdlib.RegisterConnConfig(config), photos)
	if err != nil {
		return err
	}
	defer func() { _ = dataStore.Close() }()
	if opts.seed {
		if err := seedDatabase(ctx, opts); err != nil {
			return err
		}
	}
	if opts.measure {
		db, err := sql.Open("pgx", opts.databaseURL)
		if err != nil {
			return err
		}
		defer func() { _ = db.Close() }()
		return measure(ctx, db, dataStore, counter, opts.runs, opts.tracePath, os.Stdout)
	}
	return nil
}

func seedDatabase(ctx context.Context, opts options) error {
	db, err := sql.Open("pgx", opts.databaseURL)
	if err != nil {
		return err
	}
	defer func() { _ = db.Close() }()
	started := time.Now()
	if err := seed(ctx, db, opts.cases, opts.siteLogsPerCase, time.Now()); err != nil {
		return err
	}
	if _, err := db.ExecContext(ctx, `ANALYZE`); err != nil {
		return fmt.Errorf("analyze: %w", err)
	}
	log.Printf("seeded %d cases in %s", opts.cases, time.Since(started).Round(time.Millisecond))
	return nil
}
