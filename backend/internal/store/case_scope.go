package store

type caseScope struct {
	all bool
	id  int64
}

func oneCase(id int64) caseScope {
	return caseScope{id: id}
}

var everyCase = caseScope{all: true}

func (c caseScope) filter(column string) (string, []any) {
	if c.all {
		return "TRUE", nil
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
