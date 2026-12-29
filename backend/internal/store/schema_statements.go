package store

import (
	"context"
	"regexp"
	"strings"
)

type schemaColumn struct {
	table, name string
}

type schemaCatalog struct {
	relations  map[string]bool
	hasDefault map[schemaColumn]bool
	defaultsTo map[schemaColumn]string
}

var (
	createTableStatement  = regexp.MustCompile(`^CREATE TABLE IF NOT EXISTS (\w+) \(`)
	createIndexStatement  = regexp.MustCompile(`^CREATE (?:UNIQUE )?INDEX IF NOT EXISTS (\w+) ON \w+`)
	addColumnStatement    = regexp.MustCompile(`^ALTER TABLE (\w+) ADD COLUMN IF NOT EXISTS (\w+) `)
	dropDefaultStatement  = regexp.MustCompile(`^ALTER TABLE (\w+) ALTER COLUMN (\w+) DROP DEFAULT$`)
	setDefaultStatement   = regexp.MustCompile(`^ALTER TABLE (\w+) ALTER COLUMN (\w+) SET DEFAULT (TRUE|FALSE)$`)
	dropColumnStatement   = regexp.MustCompile(`^ALTER TABLE (\w+) DROP COLUMN IF EXISTS (\w+)$`)
	dropTableStatement    = regexp.MustCompile(`^DROP TABLE IF EXISTS (\w+)$`)
	severalActions        = regexp.MustCompile(`,\s*(?:ADD|ALTER|DROP|RENAME|VALIDATE)\s`)
	dataStatement         = regexp.MustCompile(`^(?:UPDATE|INSERT INTO)\s`)
	changedTable          = regexp.MustCompile(`^(?:CREATE TABLE IF NOT EXISTS|ALTER TABLE|DROP TABLE IF EXISTS|CREATE (?:UNIQUE )?INDEX IF NOT EXISTS \w+ ON) (\w+)`)
	statementBoundaryMark = regexp.MustCompile(`'(?:[^']|'')*'|(?s:\$\$.*?\$\$)|;`)
)

func splitStatements(script string) []string {
	var statements []string
	start := 0
	add := func(end int) {
		if statement := strings.TrimSpace(script[start:end]); statement != "" {
			statements = append(statements, statement)
		}
	}
	for _, mark := range statementBoundaryMark.FindAllStringIndex(script, -1) {
		if script[mark[0]] == ';' {
			add(mark[0])
			start = mark[1]
		}
	}
	add(len(script))
	return statements
}

func dataStatements(statements []string) []string {
	var found []string
	for _, statement := range statements {
		if dataStatement.MatchString(statement) {
			found = append(found, statement)
		}
	}
	return found
}

func readSchemaCatalog(ctx context.Context, q queryer) (schemaCatalog, error) {
	catalog := schemaCatalog{relations: map[string]bool{}, hasDefault: map[schemaColumn]bool{}, defaultsTo: map[schemaColumn]string{}}
	err := eachRow(ctx, q, "schema catalog",
		`SELECT c.relname, COALESCE(a.attname, ''), COALESCE(a.atthasdef, false),
		   COALESCE((SELECT pg_get_expr(d.adbin, d.adrelid) FROM pg_attrdef d WHERE d.adrelid = a.attrelid AND d.adnum = a.attnum), '')
		 FROM pg_class c LEFT JOIN pg_attribute a ON a.attrelid = c.oid AND c.relkind = 'r' AND a.attnum > 0 AND NOT a.attisdropped
		 WHERE c.relnamespace = current_schema()::regnamespace AND c.relkind IN ('r', 'i')`, nil,
		func(row rowScanner) error {
			var relation, column, defaultsTo string
			var hasDefault bool
			if err := row.Scan(&relation, &column, &hasDefault, &defaultsTo); err != nil {
				return err
			}
			catalog.relations[relation] = true
			if column != "" {
				catalog.hasDefault[schemaColumn{relation, column}] = hasDefault
				catalog.defaultsTo[schemaColumn{relation, column}] = defaultsTo
			}
			return nil
		})
	return catalog, err
}

func (c schemaCatalog) pending(statements []string) []string {
	var pending []string
	touched := map[string]bool{}
	for _, statement := range statements {
		relation, done := c.alreadyDone(statement)
		if done && !touched[relation] {
			continue
		}
		touched[relation] = true
		pending = append(pending, statement)
	}
	return pending
}

func (c schemaCatalog) stepsLockingOneTableEach(statements []string) [][]string {
	pending := c.pending(statements)
	if len(c.relations) == 0 {
		return [][]string{pending}
	}
	var steps [][]string
	lastTable := ""
	for _, statement := range pending {
		table := statement
		if found := changedTable.FindStringSubmatch(statement); found != nil {
			table = found[1]
		} else if dataStatement.MatchString(statement) {
			table = lastTable
		}
		if len(steps) == 0 || table != lastTable {
			steps = append(steps, nil)
		}
		steps[len(steps)-1] = append(steps[len(steps)-1], statement)
		lastTable = table
	}
	return steps
}

func (c schemaCatalog) alreadyDone(statement string) (string, bool) {
	if found := createTableStatement.FindStringSubmatch(statement); found != nil {
		return found[1], c.relations[found[1]]
	}
	if found := createIndexStatement.FindStringSubmatch(statement); found != nil {
		return found[1], c.relations[found[1]]
	}
	if found := dropTableStatement.FindStringSubmatch(statement); found != nil {
		return found[1], !c.relations[found[1]]
	}
	if found := dropDefaultStatement.FindStringSubmatch(statement); found != nil {
		hasDefault, exists := c.hasDefault[schemaColumn{found[1], found[2]}]
		return found[1], exists && !hasDefault
	}
	if found := setDefaultStatement.FindStringSubmatch(statement); found != nil {
		return found[1], c.defaultsTo[schemaColumn{found[1], found[2]}] == strings.ToLower(found[3])
	}
	if found := dropColumnStatement.FindStringSubmatch(statement); found != nil {
		_, exists := c.hasDefault[schemaColumn{found[1], found[2]}]
		return found[1], c.relations[found[1]] && !exists
	}
	if found := addColumnStatement.FindStringSubmatch(statement); found != nil && !severalActions.MatchString(statement) {
		_, exists := c.hasDefault[schemaColumn{found[1], found[2]}]
		return found[1], exists
	}
	return "", false
}
