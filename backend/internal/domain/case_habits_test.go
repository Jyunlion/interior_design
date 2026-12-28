package domain

import (
	"slices"
	"testing"
)

func pastCaseOf(total, cost int64, start, finish string, installments []PastInstallment, payments []PastPayment) PastCase {
	return PastCase{Total: total, Cost: cost, StartOn: start, FinishOn: finish, Installments: installments, Payments: payments}
}

func placesOf(installments []HabitInstallment) []int64 {
	places := []int64{}
	for _, installment := range installments {
		if installment.AtPermille == nil {
			places = append(places, -1)
			continue
		}
		places = append(places, *installment.AtPermille)
	}
	return places
}

func TestCaseHabitsFallBackWithoutHistory(t *testing.T) {
	one := pastCaseOf(1000, 600, "2026-01-01", "2026-03-12", nil, []PastPayment{{On: "2026-01-05", Amount: 600, Material: true}})
	for name, past := range map[string][]PastCase{"no case": nil, "one case is not a habit": {one}} {
		t.Run(name, func(t *testing.T) {
			habits := CaseHabitsOf(past, 25)
			if habits.CostPercent != 75 || habits.CostCases != 0 || habits.Weeks != UsualCaseWeeks || habits.WeekCases != 0 || habits.PaidCases != 0 || habits.MaterialPermille != 0 {
				t.Fatalf("fallback = %+v", habits)
			}
			if habits.InstallmentCases != 0 || habits.Installments == nil || len(habits.Installments) != 0 {
				t.Fatalf("fallback installments = %+v", habits.Installments)
			}
			if want := []int64{0, 100, 200, 300, 400, 500, 600, 700, 800, 900, 1000}; !slices.Equal(habits.CrewPaid, want) {
				t.Fatalf("fallback payments = %v", habits.CrewPaid)
			}
		})
	}
}

func TestCaseHabitsLearnFromFinishedCases(t *testing.T) {
	thirds := func(first, second string) []PastInstallment {
		return []PastInstallment{{Name: "簽約", Amount: 300, RequestedOn: first}, {Name: "木作進場", Amount: 600, RequestedOn: second}, {Name: "保固金", Amount: 100, RetentionMonths: 12, RequestedOn: "2027-03-01"}}
	}
	halves := []PastInstallment{{Name: "開工", Amount: 500}, {Name: "完工", Amount: 500}}
	past := []PastCase{
		pastCaseOf(1000, 700, "2026-06-01", "2026-09-09", halves, []PastPayment{{On: "2026-06-11", Amount: 350}, {On: "2026-09-19", Amount: 350}}),
		pastCaseOf(1000, 600, "2026-01-01", "2026-04-11", thirds("2025-12-22", "2026-02-20"), []PastPayment{{On: "2026-02-20", Amount: 400, Material: true}, {On: "2026-04-11", Amount: 400}}),
		pastCaseOf(1000, 640, "2025-01-01", "2025-02-20", thirds("2025-01-01", "2025-01-21"), nil),
		pastCaseOf(1000, 90, "", "", nil, nil),
	}
	habits := CaseHabitsOf(past, 20)
	if habits.CostPercent != 64 || habits.CostCases != 3 {
		t.Errorf("cost = %d%% of %d cases, a case with hardly any expense recorded must not count", habits.CostPercent, habits.CostCases)
	}
	if habits.Weeks != 15 || habits.WeekCases != 3 {
		t.Errorf("weeks = %d of %d cases", habits.Weeks, habits.WeekCases)
	}
	if habits.InstallmentCases != 2 || habits.Installments[0].SharePermille != 300 || habits.Installments[2].RetentionMonths != 12 {
		t.Errorf("installments = %+v of %d cases", habits.Installments, habits.InstallmentCases)
	}
	if got, want := placesOf(habits.Installments), []int64{-50, 450, -1}; !slices.Equal(got, want) {
		t.Errorf("installments are asked for at %v, want %v", got, want)
	}
	if habits.PaidCases != 2 || habits.MaterialPermille != 250 {
		t.Errorf("materials = %d‰ of %d cases", habits.MaterialPermille, habits.PaidCases)
	}
	if want := []int64{0, 250, 250, 250, 250, 250, 250, 250, 250, 250, 750}; !slices.Equal(habits.CrewPaid, want) {
		t.Errorf("crews are paid %v, want %v: what comes after the finish is left over", habits.CrewPaid, want)
	}
	if want := []int64{0, 0, 0, 0, 0, 1000, 1000, 1000, 1000, 1000, 1000}; !slices.Equal(habits.MaterialPaid, want) {
		t.Errorf("materials are paid %v, want %v", habits.MaterialPaid, want)
	}
}
