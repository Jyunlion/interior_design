package store

type caseScope struct {
	all      bool
	realOnly bool
	underway bool
	id       int64
	ids      []int64
}

func oneCase(id int64) caseScope {
	return caseScope{id: id}
}

func someCases(ids []int64) caseScope {
	return caseScope{ids: ids}
}

const caseUnderway = `archived_at IS NULL AND accepted_at IS NULL AND NOT is_sample`

var (
	everyCase     = caseScope{all: true}
	everyRealCase = caseScope{all: true, realOnly: true}
	casesUnderway = caseScope{all: true, underway: true}
)

func (c caseScope) filter(column string) (string, []any) {
	if c.underway {
		return column + ` IN (SELECT id FROM cases WHERE ` + caseUnderway + `)`, nil
	}
	if c.realOnly {
		return notOfSample(column), nil
	}
	if c.all {
		return "TRUE", nil
	}
	if c.ids != nil {
		return column + " = ANY(?)", []any{c.ids}
	}
	return column + " = ?", []any{c.id}
}

type byCase[T any] map[int64][]T

func (b byCase[T]) add(caseID int64, value T) {
	b[caseID] = append(b[caseID], value)
}

func (b byCase[T]) of(caseID int64) []T {
	if values := b[caseID]; values != nil {
		return values
	}
	return []T{}
}

func groupByCase[T any](values []T, caseID func(T) int64) byCase[T] {
	grouped := byCase[T]{}
	for _, value := range values {
		grouped.add(caseID(value), value)
	}
	return grouped
}
