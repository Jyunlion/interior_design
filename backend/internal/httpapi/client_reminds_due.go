package httpapi

import (
	"slices"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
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
	todoContract:        true,
	todoNeeds:           true,
	todoOutlets:         true,
	todoCabinets:        true,
	todoLights:          true,
	todoDoors:           true,
	todoAircons:         true,
	todoItemSizes:       true,
}

var expiringKinds = map[clientTodoKind]bool{todoQuote: true, todoDesignAgreement: true}

type remindsDue struct {
	total, selections, outlets, cabinets, lights, doors, aircons, expired int

	drawings []int64
}

func withoutBlocked(todos []clientTodo, summary *store.CaseSummary) []clientTodo {
	blocked := map[clientTodoKind]bool{todoQuote: summary.OpenQuoteQuestions > 0 || len(summary.OutdatedCreditQuotes) > 0, todoDesignAgreement: summary.OpenAgreementQuestions > 0,
		todoContract: summary.OpenContractQuestions > 0}
	return slices.DeleteFunc(slices.Clone(todos), func(todo clientTodo) bool {
		return blocked[todo.Kind] ||
			(todo.Kind == todoDrawing && slices.Contains(summary.QuestionedDrawings, todo.targetID)) ||
			(todo.Kind == todoMeeting && slices.Contains(summary.QuestionedMeetings, todo.targetID))
	})
}

func countRemindsDue(todos []clientTodo, today string) remindsDue {
	due := remindsDue{}
	day, err := time.Parse(time.DateOnly, today)
	if err != nil {
		return due
	}
	for _, todo := range todos {
		if todo.edited || !canRemindClient(todo, day) || remindedRecently(todo, day) {
			continue
		}
		due.total++
		if expiringKinds[todo.Kind] && todo.Overdue {
			due.expired++
		}
		switch todo.Kind {
		case todoDrawing:
			due.drawings = append(due.drawings, todo.targetID)
		case todoSelections:
			due.selections++
		case todoOutlets:
			due.outlets++
		case todoCabinets:
			due.cabinets++
		case todoLights:
			due.lights++
		case todoDoors:
			due.doors++
		case todoAircons:
			due.aircons++
		}
	}
	return due
}

func canRemindClient(todo clientTodo, today time.Time) bool {
	if todo.SignFrom > today.Format(time.DateOnly) {
		return false
	}
	if expiringKinds[todo.Kind] && todo.DueOn != "" && (todo.Overdue || expiresWithinDays(todo.DueOn, today)) {
		return true
	}
	if todo.Kind == todoSelections && todo.since != nil && decisionDue(todo.Decisions, today) {
		return true
	}
	switch {
	case waitReminderKinds[todo.Kind]:
		return todo.since != nil && taipeiDaysBetween(*todo.since, today) >= clientWaitReminderDays
	case todo.Kind == todoChangeOrder:
		return todo.Overdue
	default:
		return false
	}
}

func decisionDue(decisions []store.OpenDecision, today time.Time) bool {
	return len(decisions) > 0 && domain.DecisionDue(decisions[0].By, today.Format(time.DateOnly))
}

func remindedRecently(todo clientTodo, today time.Time) bool {
	return todo.remindedAt != nil && taipeiDaysBetween(*todo.remindedAt, today) < clientRemindAgainDays
}

func expiresWithinDays(validUntil string, today time.Time) bool {
	until, err := time.Parse(time.DateOnly, validUntil)
	if err != nil {
		return false
	}
	return int(until.Sub(today).Hours()/24) <= store.QuoteExpiringSoonDays
}

func taipeiDaysBetween(at time.Time, today time.Time) int {
	return int(today.Sub(dateOnlyIn(at)).Hours() / 24)
}
