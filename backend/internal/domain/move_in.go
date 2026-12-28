package domain

import (
	"cmp"
	"slices"
	"strings"
)

type MoveInKind string

const (
	MoveInCurtainMeasure MoveInKind = "curtain_measure"
	MoveInCurtainInstall MoveInKind = "curtain_install"
	MoveInInternet       MoveInKind = "internet"
	MoveInAppliances     MoveInKind = "appliances"
	MoveInCleaning       MoveInKind = "cleaning"
	MoveInFurniture      MoveInKind = "furniture"
	MoveInMoving         MoveInKind = "moving"
)

const curtainMakingDays = 14

type moveInRule struct {
	kind      MoveInKind
	name      string
	why       string
	arranged  []string
	after     []string
	needs     []string
	otherwise []string
	bookAhead int
	bookWhy   string
	anyDay    bool
}

var (
	carpentryWords = []string{"木作", "天花板", "輕鋼架"}
	windowWords    = []string{"鋁窗", "窗戶", "氣密窗"}
	paintWords     = []string{"油漆", "塗裝", "批土", "壁紙", "塗料"}
	cabinetWords   = []string{"系統", "廚具", "檯面", "石材"}
	floorWords     = []string{"地板"}
	powerWords     = []string{"水電", "弱電", "配電", "燈"}
	curtainWords   = []string{"窗簾"}
	furnitureWords = []string{"家具", "傢俱", "軟裝", "擺場"}
	applianceWords = []string{"家電", "電器"}
	cleaningWords  = []string{"清潔", "細清"}
	finishingWords = slices.Concat(paintWords, cabinetWords, floorWords)
	afterWorkWords = slices.Concat(curtainWords, furnitureWords, applianceWords, cleaningWords)
)

var moveInRules = []moveInRule{
	{kind: MoveInCurtainMeasure, name: "窗簾丈量", after: slices.Concat(carpentryWords, windowWords), needs: slices.Concat(carpentryWords, windowWords), otherwise: paintWords,
		why: "天花板和窗框做好了，量的尺寸才準。", bookAhead: 7, bookWhy: "窗簾多半是訂做，常要等一到兩週，先約好丈量才接得上。"},
	{kind: MoveInCurtainInstall, name: "窗簾安裝", arranged: curtainWords, after: finishingWords, needs: paintWords,
		why: "油漆和櫃子好了再裝，才不會沾到漆和粉塵；丈量後訂做先抓兩週。"},
	{kind: MoveInInternet, name: "網路裝機", after: slices.Concat(paintWords, powerWords), needs: paintWords,
		why: "插座和牆面好了，才能牽線裝機。", bookAhead: 14, bookWhy: "電信公司要排時間，常要等一到兩週。"},
	{kind: MoveInAppliances, name: "冰箱、大型家電", arranged: applianceWords, after: slices.Concat(finishingWords, powerWords), needs: finishingWords,
		why: "地板、櫃子和油漆好了再進，才不會刮傷。"},
	{kind: MoveInCleaning, name: "細清", arranged: cleaningWords, why: "工班都離場再打掃，才不用掃兩次。"},
	{kind: MoveInFurniture, name: "家具進場", arranged: furnitureWords, anyDay: true, why: "打掃乾淨再進，布面和木頭才不會吃到灰。訂做的家具常要一個月以上，先問好交期。"},
	{kind: MoveInMoving, name: "搬家", anyDay: true, why: "打掃和驗收後再搬，有要修的比較好處理。", bookAhead: 21, bookWhy: "月底、假日和過年前常常約滿，大樓也要先登記電梯。"},
}

var moveInWords = map[MoveInKind][]string{
	MoveInCurtainMeasure: {"窗簾丈量"},
	MoveInCurtainInstall: {"窗簾安裝"},
	MoveInInternet:       {"網路裝機"},
	MoveInAppliances:     {"冰箱", "洗衣機", "烘衣機", "大型家電", "家電"},
	MoveInCleaning:       {"細清"},
	MoveInFurniture:      {"家具進場"},
	MoveInMoving:         {"搬家", "搬進來", "搬進去", "哪天可以搬進來", "入住"},
}

func MoveInAskedBy(word string) MoveInKind {
	for kind, words := range moveInWords {
		if slices.Contains(words, word) {
			return kind
		}
	}
	return ""
}

func MoveInKinds() []MoveInKind {
	kinds := make([]MoveInKind, len(moveInRules))
	for i, rule := range moveInRules {
		kinds[i] = rule.kind
	}
	return kinds
}

type MoveInVisit struct {
	Trade     string
	StartsOn  string
	EndsOn    string
	Confirmed bool
	OnHold    bool
}

type MoveInFacts struct {
	Today      string
	FinishOn   string
	Calendar   WorkCalendar
	ScopeKnown bool
	TradesLeft []string
	Visits     []MoveInVisit
	Fixed      map[MoveInKind]string
}

type MoveInAfter struct {
	Trade  string `json:"trade"`
	EndsOn string `json:"endsOn"`
}

type MoveInStep struct {
	Kind        MoveInKind
	Name        string
	Why         string
	On          string
	Arranged    bool
	Unconfirmed bool
	After       *MoveInAfter
	Waiting     []string
	ByFinish    bool
	BookBy      string
	BookWhy     string
}

func tradeHas(trade string, words []string) bool {
	return slices.ContainsFunc(SplitTrades(trade), func(part string) bool {
		key := TradeKey(part)
		return slices.ContainsFunc(words, func(word string) bool { return strings.Contains(key, word) })
	})
}

type moveInWork struct {
	visits []MoveInVisit
	left   []string
}

func (work moveInWork) of(words []string) moveInWork {
	return moveInWork{
		visits: slices.DeleteFunc(slices.Clone(work.visits), func(visit MoveInVisit) bool { return !tradeHas(visit.Trade, words) }),
		left:   slices.DeleteFunc(slices.Clone(work.left), func(trade string) bool { return !tradeHas(trade, words) }),
	}
}

func (work moveInWork) building() moveInWork {
	afterwards := func(trade string) bool { return tradeHas(trade, afterWorkWords) }
	return moveInWork{
		visits: slices.DeleteFunc(slices.Clone(work.visits), func(visit MoveInVisit) bool { return afterwards(visit.Trade) }),
		left:   slices.DeleteFunc(slices.Clone(work.left), afterwards),
	}
}

func (work moveInWork) missing() []string {
	missing := slices.Clone(work.left)
	for _, visit := range work.visits {
		if visit.OnHold && !slices.Contains(missing, visit.Trade) {
			missing = append(missing, visit.Trade)
		}
	}
	return missing
}

func (work moveInWork) last() MoveInVisit {
	return slices.MaxFunc(work.visits, func(a, b MoveInVisit) int { return cmp.Compare(a.EndsOn, b.EndsOn) })
}

func (work moveInWork) unconfirmed() bool {
	return slices.ContainsFunc(work.visits, func(visit MoveInVisit) bool { return !visit.Confirmed })
}

func MoveInSteps(facts MoveInFacts) []MoveInStep {
	plan := moveInPlan{facts: facts, work: moveInWork{visits: facts.Visits, left: facts.TradesLeft}, on: map[MoveInKind]MoveInStep{}}
	steps := make([]MoveInStep, len(moveInRules))
	for i, rule := range moveInRules {
		step := plan.step(rule)
		step.Kind, step.Name, step.Why = rule.kind, rule.name, rule.why
		if fixed := facts.Fixed[rule.kind]; fixed != "" {
			step.On, step.After, step.Waiting, step.Unconfirmed, step.ByFinish = fixed, nil, nil, false, false
		}
		plan.on[rule.kind] = step
		if rule.bookAhead > 0 && step.On > facts.Today {
			step.BookBy, step.BookWhy = addDays(step.On, -rule.bookAhead), rule.bookWhy
		}
		steps[i] = step
	}
	return steps
}

type moveInPlan struct {
	facts MoveInFacts
	work  moveInWork
	on    map[MoveInKind]MoveInStep
}

func (plan moveInPlan) step(rule moveInRule) MoveInStep {
	if step, ok := plan.arranged(rule); ok {
		return step
	}
	switch rule.kind {
	case MoveInCleaning:
		return plan.afterAllWork()
	case MoveInFurniture, MoveInMoving:
		return plan.afterCleaning(rule)
	case MoveInCurtainInstall:
		return plan.afterMeasuring(plan.afterTrades(rule))
	default:
		return plan.afterTrades(rule)
	}
}

func (plan moveInPlan) arranged(rule moveInRule) (MoveInStep, bool) {
	own := plan.work.of(rule.arranged)
	if rule.kind == MoveInCleaning {
		own.visits = plan.finalCleaning(own.visits)
	}
	if missing := own.missing(); len(missing) > 0 {
		return MoveInStep{Arranged: true, Waiting: missing}, true
	}
	if len(own.visits) == 0 {
		return MoveInStep{}, false
	}
	first := slices.MinFunc(own.visits, func(a, b MoveInVisit) int { return cmp.Compare(a.StartsOn, b.StartsOn) })
	return MoveInStep{Arranged: true, On: first.StartsOn, Unconfirmed: own.unconfirmed()}, true
}

func (plan moveInPlan) finalCleaning(cleaning []MoveInVisit) []MoveInVisit {
	building := plan.work.building().visits
	return slices.DeleteFunc(slices.Clone(cleaning), func(visit MoveInVisit) bool {
		return slices.ContainsFunc(building, func(other MoveInVisit) bool { return other.StartsOn > visit.EndsOn })
	})
}

func (plan moveInPlan) afterTrades(rule moveInRule) MoveInStep {
	building := plan.work.building()
	gates := building.of(rule.after)
	if missing := gates.missing(); len(missing) > 0 {
		return MoveInStep{Waiting: missing}
	}
	if len(building.of(rule.needs).visits) > 0 {
		return plan.after(gates)
	}
	if !plan.facts.ScopeKnown {
		return MoveInStep{}
	}
	instead := building.of(rule.otherwise)
	if missing := instead.missing(); len(missing) > 0 {
		return MoveInStep{Waiting: missing}
	}
	if len(instead.visits) > 0 {
		return plan.after(instead)
	}
	return plan.afterAllWork()
}

func (plan moveInPlan) afterAllWork() MoveInStep {
	building := plan.work.building()
	if missing := building.missing(); len(missing) > 0 {
		return MoveInStep{Waiting: missing}
	}
	if len(building.visits) == 0 || (!plan.facts.ScopeKnown && len(building.of(finishingWords).visits) == 0) {
		return MoveInStep{}
	}
	return plan.after(building)
}

func (plan moveInPlan) after(work moveInWork) MoveInStep {
	last := work.last()
	on, err := plan.facts.Calendar.AddWorkingDays(last.EndsOn, 1)
	if err != nil {
		return MoveInStep{}
	}
	return MoveInStep{On: on, Unconfirmed: work.unconfirmed(), After: &MoveInAfter{Trade: last.Trade, EndsOn: last.EndsOn}}
}

func (plan moveInPlan) afterMeasuring(step MoveInStep) MoveInStep {
	measured := plan.on[MoveInCurtainMeasure].On
	if step.On == "" || measured == "" {
		return step
	}
	if ready := addDays(measured, curtainMakingDays); ready > step.On {
		if on, err := plan.facts.Calendar.NextWorkingDay(ready); err == nil {
			step.On, step.After = on, nil
		}
	}
	return step
}

func (plan moveInPlan) afterCleaning(rule moveInRule) MoveInStep {
	step := plan.onceCleaned()
	if plan.facts.FinishOn == "" || (rule.kind != MoveInMoving && step.On != "") {
		return step
	}
	if afterFinish := addDays(plan.facts.FinishOn, 1); afterFinish > step.On {
		return MoveInStep{On: afterFinish, ByFinish: true, Unconfirmed: true}
	}
	return step
}

func (plan moveInPlan) onceCleaned() MoveInStep {
	cleaning := plan.on[MoveInCleaning]
	missing := append(plan.work.building().missing(), cleaning.Waiting...)
	switch {
	case plan.facts.Fixed[MoveInCleaning] != "":
		return MoveInStep{On: addDays(cleaning.On, 1)}
	case cleaning.On == "" || len(missing) > 0:
		return MoveInStep{Waiting: slices.Compact(missing)}
	case cleaning.Arranged:
		cleaned := plan.work.of(cleaningWords).last()
		return MoveInStep{On: addDays(cleaned.EndsOn, 1), Unconfirmed: cleaning.Unconfirmed, After: &MoveInAfter{Trade: cleaned.Trade, EndsOn: cleaned.EndsOn}}
	default:
		return MoveInStep{On: addDays(cleaning.On, 1), Unconfirmed: cleaning.Unconfirmed, After: cleaning.After}
	}
}
