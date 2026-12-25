package domain

type SiteVisit struct {
	Trade      string
	CrewName   string
	EntersOn   string
	EndsOn     string
	ReportedOn string
	Confirmed  bool
}

type ConstructionFacts struct {
	StartOn        string
	QuoteUnsigned  bool
	DeclaredDoneOn string
	Visits         []SiteVisit
	TradesLeft     []string
}

type VisitLeft struct {
	Trade    string `json:"trade"`
	CrewName string `json:"crewName,omitempty"`
	StartsOn string `json:"startsOn"`
	EndsOn   string `json:"endsOn"`
	Reported bool   `json:"reported,omitempty"`
	Coming   bool   `json:"coming,omitempty"`
}

type WorkLeft struct {
	NotStarted    bool        `json:"notStarted,omitempty"`
	StartsOn      string      `json:"startsOn,omitempty"`
	QuoteUnsigned bool        `json:"quoteUnsigned,omitempty"`
	Visits        []VisitLeft `json:"visits,omitempty"`
	Trades        []string    `json:"trades,omitempty"`
}

func DeclaredDone(declaredOn, entersOn, reportedOn string) bool {
	return declaredOn != "" && (entersOn <= declaredOn || (reportedOn != "" && reportedOn <= declaredOn))
}

func LeftToFinish(facts ConstructionFacts, today string) *WorkLeft {
	if len(facts.Visits) == 0 {
		return leftWithoutVisits(facts, today)
	}
	left := WorkLeft{Trades: facts.TradesLeft}
	for _, visit := range facts.Visits {
		if visit.Confirmed || DeclaredDone(facts.DeclaredDoneOn, visit.EntersOn, visit.ReportedOn) {
			continue
		}
		left.Visits = append(left.Visits, VisitLeft{Trade: visit.Trade, CrewName: visit.CrewName, StartsOn: visit.EntersOn, EndsOn: visit.EndsOn,
			Reported: visit.ReportedOn != "", Coming: visit.ReportedOn == "" && visit.EntersOn > today})
	}
	if len(left.Visits) == 0 && len(left.Trades) == 0 {
		return nil
	}
	left.NotStarted = len(left.Visits) == len(facts.Visits) && left.comingVisits() == len(facts.Visits)
	return &left
}

func leftWithoutVisits(facts ConstructionFacts, today string) *WorkLeft {
	switch {
	case facts.DeclaredDoneOn != "":
		return nil
	case facts.StartOn > today:
		return &WorkLeft{NotStarted: true, StartsOn: facts.StartOn, QuoteUnsigned: facts.QuoteUnsigned}
	case facts.StartOn == "" && facts.QuoteUnsigned:
		return &WorkLeft{NotStarted: true, QuoteUnsigned: true}
	default:
		return nil
	}
}

func (left WorkLeft) comingVisits() int {
	coming := 0
	for _, visit := range left.Visits {
		if visit.Coming {
			coming++
		}
	}
	return coming
}

func (left *WorkLeft) CanBeDeclaredDone() bool {
	return left == nil || left.comingVisits() == 0
}
