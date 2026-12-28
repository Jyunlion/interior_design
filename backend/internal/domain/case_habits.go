package domain

import (
	"math"
	"slices"
	"strconv"
	"strings"
	"time"
)

const (
	UsualCaseWeeks = 12

	habitCasesNeeded      = 2
	leastRecordedPercent  = 30
	leastHabitSpanDays    = 7
	earliestPlacePermille = -300
	latestPlacePermille   = 1300
	paidCurveSteps        = 10
	wholePermille         = 1000
)

type PastInstallment struct {
	Name            string
	Amount          int64
	RetentionMonths int
	RequestedOn     string
}

type PastPayment struct {
	On       string `json:"on"`
	Amount   int64  `json:"amount"`
	Material bool   `json:"material"`
}

type PastCase struct {
	ID           int64
	Total        int64
	Cost         int64
	StartOn      string
	FinishOn     string
	Installments []PastInstallment
	Payments     []PastPayment
}

type HabitInstallment struct {
	Name            string `json:"name"`
	SharePermille   int64  `json:"sharePermille"`
	AtPermille      *int64 `json:"atPermille"`
	RetentionMonths int    `json:"retentionMonths"`
}

type CaseHabits struct {
	CostPercent      int                `json:"costPercent"`
	CostCases        int                `json:"costCases"`
	Weeks            int                `json:"weeks"`
	WeekCases        int                `json:"weekCases"`
	Installments     []HabitInstallment `json:"installments"`
	InstallmentCases int                `json:"installmentCases"`
	MaterialPermille int64              `json:"materialPermille"`
	CrewPaid         []int64            `json:"crewPaid"`
	MaterialPaid     []int64            `json:"materialPaid"`
	PaidCases        int                `json:"paidCases"`
}

func CaseHabitsOf(newestFirst []PastCase, targetMarginPercent int) CaseHabits {
	habits := CaseHabits{CostPercent: 100 - targetMarginPercent, Weeks: UsualCaseWeeks}
	costs, weeks := []int64{}, []int64{}
	for _, past := range newestFirst {
		if past.Total > 0 && past.Cost*100 >= past.Total*leastRecordedPercent {
			costs = append(costs, roundDiv(past.Cost*100, past.Total))
		}
		if days, known := past.span(); known {
			weeks = append(weeks, (days+6)/7)
		}
	}
	if len(costs) >= habitCasesNeeded {
		habits.CostPercent, habits.CostCases = int(middleOf(costs)), len(costs)
	}
	if len(weeks) >= habitCasesNeeded {
		habits.Weeks, habits.WeekCases = int(middleOf(weeks)), len(weeks)
	}
	habits.Installments, habits.InstallmentCases = usualSplitOf(newestFirst)
	habits.learnPayments(newestFirst)
	return habits
}

func middleOf(values []int64) int64 {
	slices.Sort(values)
	middle := len(values) / 2
	if len(values)%2 == 1 {
		return values[middle]
	}
	return roundDiv(values[middle-1]+values[middle], 2)
}

func (past PastCase) span() (int64, bool) {
	start, startErr := time.Parse(time.DateOnly, past.StartOn)
	finish, finishErr := time.Parse(time.DateOnly, past.FinishOn)
	days := int64(finish.Sub(start).Hours() / 24)
	return days, startErr == nil && finishErr == nil && days >= leastHabitSpanDays
}

func (past PastCase) place(day string) (int64, bool) {
	days, known := past.span()
	on, err := time.Parse(time.DateOnly, day)
	if !known || err != nil {
		return 0, false
	}
	start, _ := time.Parse(time.DateOnly, past.StartOn)
	place := int64(math.Round(on.Sub(start).Hours() / 24 * wholePermille / float64(days)))
	return min(latestPlacePermille, max(earliestPlacePermille, place)), true
}

func (past PastCase) shares() []int64 {
	amounts := make([]int64, len(past.Installments))
	for i, installment := range past.Installments {
		amounts[i] = max(0, installment.Amount)
	}
	return SplitByWeights(wholePermille, amounts)
}

func splitName(shares []int64) string {
	percents := make([]string, len(shares))
	for i, share := range shares {
		percents[i] = strconv.FormatInt(roundDiv(share, 10), 10)
	}
	return strings.Join(percents, "/")
}

func usualSplitOf(newestFirst []PastCase) ([]HabitInstallment, int) {
	bySplit := map[string][]PastCase{}
	usual := ""
	for _, past := range newestFirst {
		if len(past.Installments) == 0 {
			continue
		}
		name := splitName(past.shares())
		bySplit[name] = append(bySplit[name], past)
	}
	for _, past := range newestFirst {
		if name := splitName(past.shares()); len(past.Installments) > 0 && len(bySplit[name]) > len(bySplit[usual]) {
			usual = name
		}
	}
	alike := bySplit[usual]
	if len(alike) == 0 {
		return []HabitInstallment{}, 0
	}
	installments := make([]HabitInstallment, len(alike[0].Installments))
	shares := alike[0].shares()
	for i, installment := range alike[0].Installments {
		installments[i] = HabitInstallment{Name: installment.Name, SharePermille: shares[i], RetentionMonths: installment.RetentionMonths}
		places := []int64{}
		for _, past := range alike {
			if place, known := past.place(past.Installments[i].RequestedOn); known {
				places = append(places, place)
			}
		}
		if len(places) > 0 && !RetentionLikeMilestone(installment.Name, installment.RetentionMonths) {
			middle := middleOf(places)
			installments[i].AtPermille = &middle
		}
	}
	return installments, len(alike)
}

type paidCurve struct {
	sums  [paidCurveSteps + 1]float64
	cases int
}

func (curve *paidCurve) add(past PastCase, material bool) (total int64) {
	paid := [paidCurveSteps + 1]int64{}
	for _, payment := range past.Payments {
		place, known := past.place(payment.On)
		if !known || payment.Material != material || payment.Amount <= 0 {
			continue
		}
		total += payment.Amount
		for step := range paid {
			if place <= int64(step*wholePermille/paidCurveSteps) {
				paid[step] += payment.Amount
			}
		}
	}
	if total > 0 {
		curve.cases++
		for step, amount := range paid {
			curve.sums[step] += float64(amount) / float64(total)
		}
	}
	return total
}

func (curve paidCurve) permille() []int64 {
	places := make([]int64, paidCurveSteps+1)
	for step := range places {
		if curve.cases == 0 {
			places[step] = int64(step * wholePermille / paidCurveSteps)
			continue
		}
		places[step] = int64(math.Round(curve.sums[step] / float64(curve.cases) * wholePermille))
	}
	return places
}

func (habits *CaseHabits) learnPayments(pastCases []PastCase) {
	var crew, material paidCurve
	var materials float64
	cases := 0
	for _, past := range pastCases {
		crews, orders := crew.add(past, false), material.add(past, true)
		if crews+orders > 0 {
			cases++
			materials += float64(orders) / float64(crews+orders)
		}
	}
	if cases < habitCasesNeeded {
		crew, material, materials, cases = paidCurve{}, paidCurve{}, 0, 0
	}
	habits.CrewPaid, habits.MaterialPaid, habits.PaidCases = crew.permille(), material.permille(), cases
	if cases > 0 {
		habits.MaterialPermille = int64(math.Round(materials / float64(cases) * wholePermille))
	}
}
