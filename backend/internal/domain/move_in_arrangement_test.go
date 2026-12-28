package domain

import "testing"

func TestArrangeByCountsBackFromTheMovingDay(t *testing.T) {
	t.Parallel()
	for _, test := range []struct {
		name, movingOn string
		days           int
		bookBy, want   string
	}{
		{"three weeks ahead", "2027-03-17", 21, "", "2027-02-24"},
		{"the day already said for booking is earlier", "2027-03-17", 14, "2027-02-27", "2027-02-27"},
		{"the day already said for booking is later", "2027-03-17", 14, "2027-03-10", "2027-03-03"},
	} {
		if got := ArrangeBy(test.movingOn, test.days, test.bookBy); got != test.want {
			t.Errorf("%s: %s, want %s", test.name, got, test.want)
		}
	}
}

func TestEveryArrangementExplainsItself(t *testing.T) {
	t.Parallel()
	for _, rule := range ArrangementRules() {
		if found, ok := ArrangementRuleOf(rule.Kind); !ok || found.Name == "" || found.Why == "" || found.DaysAhead < 1 {
			t.Errorf("%s = %+v", rule.Kind, found)
		}
	}
	if _, ok := ArrangementRuleOf("unknown"); ok {
		t.Error("an unknown kind has a rule")
	}
}
