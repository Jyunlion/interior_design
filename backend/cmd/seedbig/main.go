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
	home            bool
	dbLatency       time.Duration
	today           string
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
	flag.BoolVar(&opts.home, "home", false, "instead of timing endpoints one by one, fire the home page's API requests together like the phone does and time them")
	flag.DurationVar(&opts.dbLatency, "db-latency", 0, "wait this long before every SQL statement to mimic the round trip to a remote database, e.g. 10ms for Cloud Run to Neon")
	flag.StringVar(&opts.today, "today", "", "seed as if today were this date (YYYY-MM-DD, midnight UTC) so two seeded databases are identical; default now")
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
	counter := &queryCounter{latency: opts.dbLatency}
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
		return measure(ctx, db, dataStore, counter, measureMode{runs: opts.runs, tracePath: opts.tracePath, home: opts.home}, os.Stdout)
	}
	return nil
}

func seedDatabase(ctx context.Context, opts options) error {
	db, err := sql.Open("pgx", opts.databaseURL)
	if err != nil {
		return err
	}
	defer func() { _ = db.Close() }()
	today, err := seedClock(opts.today)
	if err != nil {
		return err
	}
	started := time.Now()
	if err := seed(ctx, db, opts.cases, opts.siteLogsPerCase, today); err != nil {
		return err
	}
	if _, err := db.ExecContext(ctx, `ANALYZE`); err != nil {
		return fmt.Errorf("analyze: %w", err)
	}
	log.Printf("seeded %d cases in %s", opts.cases, time.Since(started).Round(time.Millisecond))
	return nil
}

func seedClock(today string) (time.Time, error) {
	if today == "" {
		return time.Now(), nil
	}
	parsed, err := time.Parse(time.DateOnly, today)
	if err != nil {
		return time.Time{}, fmt.Errorf("parse -today: %w", err)
	}
	return parsed, nil
}
