package store

import (
	"context"
	"crypto/sha256"
	"database/sql"
	_ "embed"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"strings"
	"sync"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
)

//go:embed schema.sql
var schema string

const (
	tableOlderServersDrop = "crew_outlet_views"

	olderServersGoneAfter = time.Hour

	schemaAttempts       = 10
	longestPauseForLocks = 3 * time.Second

	pgDeadlockDetected     = "40P01"
	pgLockNotAvailable     = "55P03"
	pgSerializationFailure = "40001"

	waitForOtherServerThenBrieflyForTables = `SET LOCAL lock_timeout = '10s';
		SELECT pg_advisory_xact_lock(hashtextextended('schema of ' || current_schema(), 0));
		SET LOCAL lock_timeout = '500ms'`
)

type schemaMark struct {
	Fingerprint string    `json:"fingerprint"`
	Database    int64     `json:"database"`
	AppliedAt   time.Time `json:"appliedAt"`
	Settled     bool      `json:"settled"`
}

var SchemaFingerprint = sync.OnceValue(func() string {
	hash := sha256.New()
	for _, part := range append([]string{schema}, dataFillStatements()...) {
		_, _ = hash.Write([]byte(part))
		_, _ = hash.Write([]byte{0})
	}
	return hex.EncodeToString(hash.Sum(nil)[:6])
})

func dataFillStatements() []string {
	return []string{
		fillLinkBaselines, strings.Join(guardedShareKinds, ","), fillStatementBaselines,
		needList.unfilledStates(), outletList.unfilledStates(), cabinetList.unfilledStates(), lightList.unfilledStates(), doorList.unfilledStates(), airconList.unfilledStates(),
		fillOpenedCrewContent, fillCrewPinBaselines, fillCrewContentAtCompletion,
	}
}

func fillData(ctx context.Context, tx *Tx) error {
	if err := fillContentBaselines(ctx, tx); err != nil {
		return err
	}
	if err := fillSentLists(ctx, tx); err != nil {
		return err
	}
	return fillCrewContentViews(ctx, tx)
}

func migrate(ctx context.Context, db *DB) error {
	mark, database, err := readSchemaMark(ctx, db)
	if err != nil {
		return err
	}
	if mark.appliedHere(database) {
		if !mark.Settled {
			repairWhatOlderServersWrote(ctx, db)
		}
		return nil
	}
	started := time.Now()
	if err := applyStructure(ctx, db); err != nil {
		return fmt.Errorf("apply schema %s: %w", SchemaFingerprint(), err)
	}
	if err := retryWhileLocked(ctx, func() error { return repairData(ctx, db) }); err != nil {
		return fmt.Errorf("fill data for schema %s: %w", SchemaFingerprint(), err)
	}
	slog.Info("schema applied", "fingerprint", SchemaFingerprint(), "from", mark.Fingerprint, "took", time.Since(started).String())
	return nil
}

func repairWhatOlderServersWrote(ctx context.Context, db *DB) {
	if err := retryWhileLocked(ctx, func() error { return repairData(ctx, db) }); err != nil {
		slog.Error("rows written by an older server are not repaired yet; the next start tries again", "error", err)
	}
}

func applyStructure(ctx context.Context, db *DB) error {
	catalog, err := readSchemaCatalog(ctx, db)
	if err != nil {
		return err
	}
	for _, step := range catalog.stepsLockingOneTableEach(splitStatements(schema)) {
		inOneTransaction := script(append([]string{waitForOtherServerThenBrieflyForTables}, step...))
		if err := retryWhileLocked(ctx, func() error {
			_, err := db.DB.ExecContext(ctx, inOneTransaction)
			return err
		}); err != nil {
			return fmt.Errorf("%.80s: %w", step[0], err)
		}
	}
	return nil
}

func repairData(ctx context.Context, db *DB) error {
	return db.inSchemaTx(ctx, func(tx *Tx, mark schemaMark, database int64) error {
		now := time.Now().UTC().Truncate(time.Second)
		if !mark.appliedHere(database) {
			if err := fillData(ctx, tx); err != nil {
				return err
			}
			return writeSchemaMark(ctx, tx, schemaMark{Fingerprint: SchemaFingerprint(), Database: database, AppliedAt: now})
		}
		if mark.Settled {
			return nil
		}
		if _, err := tx.Tx.ExecContext(ctx, script(dataStatements(splitStatements(schema)))); err != nil {
			return fmt.Errorf("repair rows: %w", err)
		}
		if err := fillData(ctx, tx); err != nil {
			return err
		}
		if now.Sub(mark.AppliedAt) < olderServersGoneAfter {
			return nil
		}
		mark.Settled = true
		return writeSchemaMark(ctx, tx, mark)
	})
}

func (d *DB) inSchemaTx(ctx context.Context, work func(tx *Tx, mark schemaMark, database int64) error) error {
	tx, err := d.BeginTx(ctx, nil)
	if err != nil {
		return fmt.Errorf("begin schema tx: %w", err)
	}
	defer func() { _ = tx.Rollback() }()
	tx.unprepared = true
	if _, err := tx.Tx.ExecContext(ctx, waitForOtherServerThenBrieflyForTables); err != nil {
		return fmt.Errorf("wait for schema lock: %w", err)
	}
	mark, database, err := readSchemaMark(ctx, tx)
	if err != nil {
		return err
	}
	if err := work(tx, mark, database); err != nil {
		return err
	}
	if err := tx.Commit(); err != nil {
		return fmt.Errorf("commit schema tx: %w", err)
	}
	return nil
}

func script(statements []string) string {
	return strings.Join(statements, ";\n")
}

func (m schemaMark) appliedHere(database int64) bool {
	return m.Fingerprint == SchemaFingerprint() && m.Database == database
}

type rowQueryer interface {
	QueryRowContext(ctx context.Context, query string, args ...any) *sql.Row
}

func readSchemaMark(ctx context.Context, q rowQueryer) (mark schemaMark, database int64, err error) {
	var stored string
	err = q.QueryRowContext(ctx,
		`SELECT COALESCE(obj_description(to_regclass('`+tableOlderServersDrop+`'), 'pg_class'), ''),
		 (SELECT oid::bigint FROM pg_database WHERE datname = current_database())`, pgx.QueryExecModeSimpleProtocol).Scan(&stored, &database)
	if err != nil {
		return schemaMark{}, 0, fmt.Errorf("read schema mark: %w", err)
	}
	if err := json.Unmarshal([]byte(stored), &mark); err != nil {
		return schemaMark{}, database, nil
	}
	return mark, database, nil
}

func writeSchemaMark(ctx context.Context, tx *Tx, mark schemaMark) error {
	encoded, err := json.Marshal(mark)
	if err != nil {
		return fmt.Errorf("encode schema mark: %w", err)
	}
	if _, err := tx.Tx.ExecContext(ctx, script([]string{
		`CREATE TABLE IF NOT EXISTS ` + tableOlderServersDrop + ` ()`,
		`COMMENT ON TABLE ` + tableOlderServersDrop + ` IS '` + strings.ReplaceAll(string(encoded), `'`, `''`) + `'`,
	})); err != nil {
		return fmt.Errorf("write schema mark: %w", err)
	}
	return nil
}

func forgetSchemaMark(ctx context.Context, tx *Tx) error {
	if _, err := tx.ExecContext(ctx, `DROP TABLE IF EXISTS `+tableOlderServersDrop); err != nil {
		return fmt.Errorf("forget schema mark: %w", err)
	}
	return nil
}

func retryWhileLocked(ctx context.Context, work func() error) error {
	pause := 100 * time.Millisecond
	for attempt := 1; ; attempt++ {
		err := work()
		if err == nil || !isLockConflict(err) || attempt == schemaAttempts {
			return err
		}
		slog.Warn("schema waits for running requests", "attempt", attempt, "error", err)
		select {
		case <-ctx.Done():
			return errors.Join(err, ctx.Err())
		case <-time.After(pause):
		}
		pause = min(2*pause, longestPauseForLocks)
	}
}

func isLockConflict(err error) bool {
	var failure *pgconn.PgError
	if !errors.As(err, &failure) {
		return false
	}
	return failure.Code == pgDeadlockDetected || failure.Code == pgLockNotAvailable || failure.Code == pgSerializationFailure
}
