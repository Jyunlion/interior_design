package httpapi

import (
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

const (
	clientWaitReminderDays = 3
	clientRemindAgainDays  = 3
)

var waitReminderKinds = map[clientTodoKind]bool{
	todoMeeting:    true,
	todoSelections: true,
	todoAcceptance: true,
	todoSettlement: true,
	todoDrawing:    true,
	todoHandover:   true,
	todoProposal:   true,

	todoDesignAgreement: true,
}

func countRemindsDue(todos []clientTodo, today string) (due, drawings int) {
	day, err := time.Parse(time.DateOnly, today)
	if err != nil {
		return 0, 0
	}
	for _, todo := range todos {
		if canRemindClient(todo, day) && !remindedRecently(todo, day) {
			due++
			if todo.Kind == todoDrawing {
				drawings++
			}
		}
	}
	return due, drawings
}

func canRemindClient(todo clientTodo, today time.Time) bool {
	switch {
	case waitReminderKinds[todo.Kind]:
		return todo.since != nil && taipeiDaysBetween(*todo.since, today) >= clientWaitReminderDays
	case todo.Kind == todoQuote:
		return todo.DueOn != "" && (todo.Overdue || quoteExpiresWithin(todo.DueOn, today))
	case todo.Kind == todoChangeOrder:
		return todo.Overdue
	default:
		return false
	}
}

func remindedRecently(todo clientTodo, today time.Time) bool {
	return todo.remindedAt != nil && taipeiDaysBetween(*todo.remindedAt, today) < clientRemindAgainDays
}

func quoteExpiresWithin(validUntil string, today time.Time) bool {
	until, err := time.Parse(time.DateOnly, validUntil)
	if err != nil {
		return false
	}
	return int(until.Sub(today).Hours()/24) <= store.QuoteExpiringSoonDays
}

func taipeiDaysBetween(at time.Time, today time.Time) int {
	return int(today.Sub(dateOnlyIn(at)).Hours() / 24)
}
