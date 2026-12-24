package store

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"iter"
	"sort"
	"strings"
)

var (
	ErrRestoreTargetNotEmpty = errors.New("restore target is not empty")
	ErrRestoreIncompatible   = errors.New("backup does not match this schema")
)

var backupExcludedTables = map[string]bool{
	"sessions":             true,
	"login_failures":       true,
	"auto_backups":         true,
	"auto_backup_failures": true,
}

var schemaSeededTables = map[string]bool{
	"site_log_phrases": true,
}

type TableCount struct {
	Table string `json:"table"`
	Rows  int    `json:"rows"`
}

func BackupExcludedTables() []string {
	return sortedKeys(backupExcludedTables)
}

func (s *Store) DumpTables(ctx context.Context) (map[string]json.RawMessage, error) {
	dump := map[string]json.RawMessage{}
	err := s.EachTableDump(ctx, func(name string, rows iter.Seq2[json.RawMessage, error]) error {
		list := []json.RawMessage{}
		for row, err := range rows {
			if err != nil {
				return err
			}
			list = append(list, row)
		}
		encoded, err := json.Marshal(list)
		dump[name] = encoded
		return err
	})
	return dump, err
}

func (s *Store) EachTableDump(ctx context.Context, visit func(name string, rows iter.Seq2[json.RawMessage, error]) error) error {
	tables, err := s.backupTables(ctx)
	if err != nil {
		return err
	}
	sort.Slice(tables, func(i, j int) bool { return tables[i].name < tables[j].name })
	for _, table := range tables {
		if err := visit(table.name, s.tableRows(ctx, table)); err != nil {
			return err
		}
	}
	return nil
}

func (s *Store) tableRows(ctx context.Context, table backupTable) iter.Seq2[json.RawMessage, error] {
	return func(yield func(json.RawMessage, error) bool) {
		order := "to_jsonb(t)::text"
		if table.hasID {
			order = "t.id"
		}
		rows, err := s.db.QueryContext(ctx, fmt.Sprintf(`SELECT to_jsonb(t)::text FROM %s t ORDER BY %s`, quoteIdent(table.name), order))
		if err != nil {
			yield(nil, fmt.Errorf("dump %s: %w", table.name, err))
			return
		}
		defer func() { _ = rows.Close() }()
		var row []byte
		for rows.Next() {
			if err := rows.Scan(&row); err != nil {
				yield(nil, fmt.Errorf("dump %s: %w", table.name, err))
				return
			}
			if !yield(row, nil) {
				return
			}
		}
		if err := rows.Err(); err != nil {
			yield(nil, fmt.Errorf("dump %s: %w", table.name, err))
		}
	}
}

func (s *Store) RestoreTables(ctx context.Context, dump map[string]json.RawMessage, commit bool) ([]TableCount, error) {
	tables, err := s.backupTables(ctx)
	if err != nil {
		return nil, err
	}
	rowsByTable, err := decodeDump(dump, tables)
	if err != nil {
		return nil, err
	}
	order, err := s.restoreOrder(ctx, tables)
	if err != nil {
		return nil, err
	}
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return nil, fmt.Errorf("begin tx: %w", err)
	}
	defer func() { _ = tx.Rollback() }()
	if err := ensureEmptyTarget(ctx, tx, order); err != nil {
		return nil, err
	}
	counts := make([]TableCount, 0, len(order))
	for _, table := range order {
		rows := rowsByTable[table.name]
		if err := insertRows(ctx, tx, table, rows); err != nil {
			return nil, err
		}
		counts = append(counts, TableCount{Table: table.name, Rows: len(rows)})
	}
	if err := resetSequences(ctx, tx, order); err != nil {
		return nil, err
	}
	if err := forgetSchemaMark(ctx, tx); err != nil {
		return nil, err
	}
	if !commit {
		return counts, nil
	}
	if err := tx.Commit(); err != nil {
		return nil, fmt.Errorf("commit restore: %w", err)
	}
	return counts, nil
}

func CountDump(dump map[string]json.RawMessage) ([]TableCount, error) {
	counts := make([]TableCount, 0, len(dump))
	for _, name := range sortedKeys(dump) {
		var rows []json.RawMessage
		if err := json.Unmarshal(dump[name], &rows); err != nil {
			return nil, fmt.Errorf("%w: table %s is not a list of rows", ErrRestoreIncompatible, name)
		}
		counts = append(counts, TableCount{Table: name, Rows: len(rows)})
	}
	return counts, nil
}

type backupTable struct {
	name    string
	columns map[string]bool
	hasID   bool
}

func (s *Store) backupTables(ctx context.Context) ([]backupTable, error) {
	rows, err := s.db.QueryContext(ctx,
		`SELECT c.table_name, c.column_name FROM information_schema.columns c
		 JOIN information_schema.tables t ON t.table_schema = c.table_schema AND t.table_name = c.table_name
		 WHERE c.table_schema = current_schema() AND t.table_type = 'BASE TABLE'
		 ORDER BY c.table_name, c.ordinal_position`)
	if err != nil {
		return nil, fmt.Errorf("list tables: %w", err)
	}
	defer func() { _ = rows.Close() }()
	var tables []backupTable
	for rows.Next() {
		var table, column string
		if err := rows.Scan(&table, &column); err != nil {
			return nil, fmt.Errorf("scan table column: %w", err)
		}
		if backupExcludedTables[table] {
			continue
		}
		if len(tables) == 0 || tables[len(tables)-1].name != table {
			tables = append(tables, backupTable{name: table, columns: map[string]bool{}})
		}
		current := &tables[len(tables)-1]
		current.columns[column] = true
		current.hasID = current.hasID || column == "id"
	}
	return tables, rows.Err()
}

func (s *Store) restoreOrder(ctx context.Context, tables []backupTable) ([]backupTable, error) {
	rows, err := s.db.QueryContext(ctx,
		`SELECT child.relname, parent.relname FROM pg_constraint con
		 JOIN pg_class child ON child.oid = con.conrelid
		 JOIN pg_class parent ON parent.oid = con.confrelid
		 WHERE con.contype = 'f' AND con.connamespace = current_schema()::regnamespace`)
	if err != nil {
		return nil, fmt.Errorf("list foreign keys: %w", err)
	}
	defer func() { _ = rows.Close() }()
	parents := map[string][]string{}
	for rows.Next() {
		var child, parent string
		if err := rows.Scan(&child, &parent); err != nil {
			return nil, fmt.Errorf("scan foreign key: %w", err)
		}
		if child != parent {
			parents[child] = append(parents[child], parent)
		}
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	byName := map[string]backupTable{}
	for _, table := range tables {
		byName[table.name] = table
	}
	ordered := make([]backupTable, 0, len(tables))
	placed := map[string]bool{}
	var place func(name string, visiting map[string]bool) error
	place = func(name string, visiting map[string]bool) error {
		if placed[name] {
			return nil
		}
		if visiting[name] {
			return fmt.Errorf("foreign key cycle at %s", name)
		}
		visiting[name] = true
		for _, parent := range parents[name] {
			if _, ok := byName[parent]; ok {
				if err := place(parent, visiting); err != nil {
					return err
				}
			}
		}
		placed[name] = true
		ordered = append(ordered, byName[name])
		return nil
	}
	for _, table := range tables {
		if err := place(table.name, map[string]bool{}); err != nil {
			return nil, err
		}
	}
	return ordered, nil
}

func decodeDump(dump map[string]json.RawMessage, tables []backupTable) (map[string][]map[string]json.RawMessage, error) {
	known := map[string]backupTable{}
	for _, table := range tables {
		known[table.name] = table
	}
	decoded := map[string][]map[string]json.RawMessage{}
	for _, name := range sortedKeys(dump) {
		table, ok := known[name]
		if !ok {
			return nil, fmt.Errorf("%w: unknown table %s", ErrRestoreIncompatible, name)
		}
		var rows []map[string]json.RawMessage
		if err := json.Unmarshal(dump[name], &rows); err != nil {
			return nil, fmt.Errorf("%w: table %s is not a list of rows", ErrRestoreIncompatible, name)
		}
		for _, row := range rows {
			for column := range row {
				if !table.columns[column] {
					return nil, fmt.Errorf("%w: unknown column %s.%s", ErrRestoreIncompatible, name, column)
				}
			}
		}
		decoded[name] = rows
	}
	return decoded, nil
}

func ensureEmptyTarget(ctx context.Context, tx *Tx, tables []backupTable) error {
	for _, table := range tables {
		if schemaSeededTables[table.name] {
			if _, err := tx.ExecContext(ctx, "DELETE FROM "+quoteIdent(table.name)); err != nil {
				return fmt.Errorf("clear %s: %w", table.name, err)
			}
			continue
		}
		var hasRows bool
		if err := tx.QueryRowContext(ctx, "SELECT EXISTS (SELECT 1 FROM "+quoteIdent(table.name)+")").Scan(&hasRows); err != nil {
			return fmt.Errorf("check %s: %w", table.name, err)
		}
		if hasRows {
			return fmt.Errorf("%w: table %s has rows", ErrRestoreTargetNotEmpty, table.name)
		}
	}
	return nil
}

func insertRows(ctx context.Context, tx *Tx, table backupTable, rows []map[string]json.RawMessage) error {
	if len(rows) == 0 {
		return nil
	}
	columnSet := map[string]bool{}
	for _, row := range rows {
		for column := range row {
			columnSet[column] = true
		}
	}
	columns := make([]string, 0, len(columnSet))
	for _, column := range sortedKeys(columnSet) {
		columns = append(columns, quoteIdent(column))
	}
	payload, err := json.Marshal(rows)
	if err != nil {
		return fmt.Errorf("encode %s rows: %w", table.name, err)
	}
	list := strings.Join(columns, ", ")
	name := quoteIdent(table.name)
	query := fmt.Sprintf(`INSERT INTO %s (%s) OVERRIDING SYSTEM VALUE SELECT %s FROM jsonb_populate_recordset(NULL::%s, ?::jsonb)`, name, list, list, name)
	if _, err := tx.ExecContext(ctx, query, string(payload)); err != nil {
		return fmt.Errorf("restore %s: %w", table.name, err)
	}
	return nil
}

func resetSequences(ctx context.Context, tx *Tx, tables []backupTable) error {
	for _, table := range tables {
		if !table.hasID {
			continue
		}
		var sequence *string
		if err := tx.QueryRowContext(ctx, "SELECT pg_get_serial_sequence(?, 'id')", quoteIdent(table.name)).Scan(&sequence); err != nil {
			return fmt.Errorf("find %s sequence: %w", table.name, err)
		}
		if sequence == nil {
			continue
		}
		query := fmt.Sprintf(`SELECT setval(?, COALESCE(MAX(id), 0) + 1, false) FROM %s`, quoteIdent(table.name))
		if _, err := tx.ExecContext(ctx, query, *sequence); err != nil {
			return fmt.Errorf("reset %s sequence: %w", table.name, err)
		}
	}
	return nil
}

func quoteIdent(name string) string {
	return `"` + strings.ReplaceAll(name, `"`, `""`) + `"`
}

func sortedKeys[V any](values map[string]V) []string {
	keys := make([]string, 0, len(values))
	for key := range values {
		keys = append(keys, key)
	}
	sort.Strings(keys)
	return keys
}
