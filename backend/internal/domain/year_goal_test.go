package domain

import (
	"slices"
	"testing"
	"time"
)

func yearCase(id int64, revenue, quotedCost, spent int64) YearCaseInput {
	input := YearCaseInput{ID: id, Name: "案子", HasQuote: true, Money: CaseProfitInput{Quote: ProfitContract{
		Revenue: revenue, Items: []LineItem{{Trade: "木作", Name: "櫃子", QuantityMilli: 1000, UnitPrice: revenue, UnitCost: quotedCost}},
	}}}
	if spent > 0 {
		input.Money.Expenses = []ProfitExpense{{ID: 1, Trade: "木作", Amount: spent}}
	}
	return input
}

func acceptedYearCase(id int64, on string, revenue, quotedCost, spent int64) YearCaseInput {
	input := yearCase(id, revenue, quotedCost, spent)
	input.AcceptedOn, input.Recent, input.Money.Completed = on, true, true
	return input
}

func openYearCase(id int64, finishOn string, revenue, quotedCost int64) YearCaseInput {
	input := yearCase(id, revenue, quotedCost, 0)
	input.FinishOn = finishOn
	return input
}

func idsOf(cases []YearCase) []int64 {
	ids := []int64{}
	for _, c := range cases {
		ids = append(ids, c.CaseID)
	}
	return ids
}

func TestYearCasesBelongToTheYearTheyAreAcceptedIn(t *testing.T) {
	t.Parallel()
	waiting := openYearCase(6, "2027-02-01", 100000, 60000)
	waiting.Finished = true
	year := YearCasesOf([]YearCaseInput{
		acceptedYearCase(1, "2025-12-31", 100000, 60000, 60000),
		acceptedYearCase(2, "2026-01-01", 200000, 120000, 130000),
		openYearCase(3, "2026-12-31", 300000, 200000),
		openYearCase(4, "2027-01-01", 400000, 250000),
		openYearCase(5, "2026-03-01", 100000, 70000),
		waiting,
	}, "2026-06-15")
	if !slices.Equal(idsOf(year.Done), []int64{2}) || year.Done[0].Profit != 70000 || year.Done[0].On != "2026-01-01" {
		t.Errorf("done = %+v, want the case accepted this year with what was spent", year.Done)
	}
	if !slices.Equal(idsOf(year.InHand), []int64{5, 6, 3}) || year.InHand[0].On != "2026-06-15" || year.InHand[2].Profit != 100000 {
		t.Errorf("in hand = %+v, want late and finished sites from today on", year.InHand)
	}
	if !slices.Equal(idsOf(year.NextYear), []int64{4}) || len(year.Unsure) != 0 {
		t.Errorf("next year = %+v, unsure = %+v", year.NextYear, year.Unsure)
	}
	if year.Usual != (UsualCase{Profit: 55000, Cases: 2, Finished: true}) {
		t.Errorf("usual = %+v, want the middle of both accepted cases", year.Usual)
	}
}

func TestYearCasesNameWhatCannotBeCounted(t *testing.T) {
	t.Parallel()
	archived := yearCase(6, 100000, 60000, 60000)
	archived.Archived, archived.Money.Completed = true, true
	owed := acceptedYearCase(8, "2026-05-01", 100000, 60000, 40000)
	owed.Money.OpenOrderTrades = []string{"木作"}
	designOnly := YearCaseInput{ID: 9, AcceptedOn: "2026-05-01", DesignFees: 80000}
	partly := openYearCase(10, "2026-08-01", 100000, 60000)
	partly.Money.Quote.Items = append(partly.Money.Quote.Items, LineItem{Trade: "油漆", Name: "全室", QuantityMilli: 1000, UnitPrice: 30000})
	year := YearCasesOf([]YearCaseInput{
		acceptedYearCase(1, "2026-02-01", 100000, 60000, 0),
		acceptedYearCase(2, "2026-02-02", 100000, 60000, 20000),
		acceptedYearCase(3, "2026-02-03", 100000, 0, 10000),
		openYearCase(4, "2026-08-01", 100000, 0),
		openYearCase(5, "", 100000, 60000),
		archived,
		{ID: 7, AcceptedOn: "2026-05-01"},
		owed, designOnly, partly,
		acceptedYearCase(11, "2026-02-03", 100000, 0, 70000),
	}, "2026-06-15")
	want := map[int64]YearCaseUnsure{
		2: YearCaseFewExpenses, 3: YearCaseFewExpenses, 4: YearCaseNoCosts, 5: YearCaseNoFinish, 6: YearCaseNoAcceptance, 7: YearCaseNoQuote,
	}
	if len(year.Unsure) != len(want) {
		t.Errorf("unsure = %+v", year.Unsure)
	}
	for _, unsure := range year.Unsure {
		if want[unsure.CaseID] != unsure.Unsure {
			t.Errorf("case %d is unsure because %q, want %q", unsure.CaseID, unsure.Unsure, want[unsure.CaseID])
		}
	}
	if !slices.Equal(idsOf(year.Done), []int64{1, 11, 8}) || year.Done[1].CostsIncomplete {
		t.Errorf("done = %+v", year.Done)
	}
	for _, waiting := range []YearCase{year.Done[0], year.Done[2]} {
		if !waiting.CostsIncomplete || waiting.AtMost || waiting.Profit != 40000 {
			t.Errorf("case %d = %+v, want about 40000 with the quoted cost taken off", waiting.CaseID, waiting)
		}
	}
	if !slices.Equal(idsOf(year.InHand), []int64{10}) || !year.InHand[0].AtMost {
		t.Errorf("in hand = %+v, want the partly costed case as at most", year.InHand)
	}
}

func TestYearCasesTakeOffWhatIsNotRecordedYet(t *testing.T) {
	t.Parallel()
	partly := acceptedYearCase(1, "2026-02-01", 200000, 60000, 60000)
	partly.Money.Quote.Items = append(partly.Money.Quote.Items, LineItem{Trade: "油漆", Name: "全室", QuantityMilli: 1000, UnitPrice: 30000, UnitCost: 20000})
	owed := acceptedYearCase(2, "2026-02-02", 200000, 60000, 60000)
	owed.Money.Crews = []ProfitCrew{{AssignmentID: 3, Trade: "油漆", Crew: "阿明", Agreed: 25000, HasAgreement: true}}
	recorded := acceptedYearCase(3, "2026-02-03", 200000, 60000, 60000)
	blank := acceptedYearCase(4, "2026-02-04", 200000, 60000, 0)
	year := YearCasesOf([]YearCaseInput{partly, owed, recorded, blank}, "2026-06-15")
	want := []YearCase{{CaseID: 1, Profit: 120000, CostsIncomplete: true}, {CaseID: 2, Profit: 115000, CostsIncomplete: true}, {CaseID: 3, Profit: 140000}, {CaseID: 4, Profit: 140000, CostsIncomplete: true}}
	if len(year.Done) != len(want) {
		t.Fatalf("done = %+v", year.Done)
	}
	for i, done := range year.Done {
		if done.CaseID != want[i].CaseID || done.Profit != want[i].Profit || done.CostsIncomplete != want[i].CostsIncomplete || done.AtMost {
			t.Errorf("done = %+v, want %+v", done, want[i])
		}
	}
	if len(year.UsualFrom) != 3 || year.UsualFrom[0].CaseID != 3 || year.UsualFrom[0].CostsIncomplete || !year.UsualFrom[1].CostsIncomplete {
		t.Errorf("usual from = %+v, want the cases with enough recorded, not the blank one", year.UsualFrom)
	}
}

func TestUsualCaseNeedsTwoCasesToGoBy(t *testing.T) {
	t.Parallel()
	one := acceptedYearCase(1, "2026-02-01", 100000, 60000, 60000)
	one.DesignFees = 10000
	if usual := YearCasesOf([]YearCaseInput{one}, "2026-06-15").Usual; usual != (UsualCase{}) {
		t.Errorf("one case gives %+v, want no answer", usual)
	}
	if usual := YearCasesOf([]YearCaseInput{one, openYearCase(2, "", 200000, 130000)}, "2026-06-15").Usual; usual != (UsualCase{Profit: 60000, Cases: 2}) {
		t.Errorf("with a signed case it is %+v, want the middle of 50000 and 70000", usual)
	}
	from := YearCasesOf([]YearCaseInput{one, openYearCase(2, "", 200000, 130000)}, "2026-06-15").UsualFrom
	if len(from) != 2 || from[0].CaseID != 2 || from[0].Earned != 70000 || from[0].Completed || from[1].CaseID != 1 || from[1].Earned != 50000 || from[1].DesignFees != 10000 || from[1].AcceptedOn != "2026-02-01" {
		t.Errorf("the usual case is worked out from %+v, want both cases, the best first", from)
	}
}

func TestANewCaseIsPlacedByItsUsualLength(t *testing.T) {
	t.Parallel()
	if finish := FinishOfNewCase(time.Date(2026, 10, 8, 0, 0, 0, 0, time.UTC), UsualCaseWeeks).Format(time.DateOnly); finish != "2026-12-30" {
		t.Errorf("finish = %s", finish)
	}
}
