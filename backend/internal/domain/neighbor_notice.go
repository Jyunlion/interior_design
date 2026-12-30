package domain

import (
	"cmp"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"regexp"
	"slices"
	"strings"
	"unicode/utf8"
)

const chiselingDays = 3

type NoiseChoice struct {
	On   bool `json:"on"`
	Days int  `json:"days"`
}

type NoticeVisit struct {
	Trade      string
	StartsOn   string
	EndsOn     string
	SundayWork bool
	Done       bool
}

type DayRange struct {
	From string `json:"from"`
	To   string `json:"to"`
}

type NoisyTrade struct {
	Key      string `json:"key"`
	Trade    string `json:"trade"`
	WorkDays int    `json:"workDays"`
	NoiseChoice
	Ranges []DayRange `json:"ranges"`
	Dates  []string   `json:"dates"`

	announced []string
	coming    []string
}

type NoticeFacts struct {
	From        string   `json:"from"`
	To          string   `json:"to"`
	OffWeekdays []int    `json:"offWeekdays"`
	Holidays    bool     `json:"holidays"`
	WorkHours   string   `json:"workHours"`
	NoisyDays   []string `json:"noisyDays"`
}

type NoticeChange string

const (
	NoticePeriodChanged NoticeChange = "period"
	NoticeHoursChanged  NoticeChange = "hours"
	NoticeNoisyChanged  NoticeChange = "noisy"
)

var (
	loudTrades      = []string{"拆除", "打除", "敲除", "拆牆", "打牆", "打鑿", "打石", "切割", "洗孔", "洗洞", "鑽孔", "石材", "磁磚", "貼磚", "鋁窗", "門窗"}
	chiselingTrades = []string{"水電"}
)

func UsualNoise(trade string) NoiseChoice {
	key := TradeKey(trade)
	contains := func(word string) bool { return strings.Contains(key, word) }
	switch {
	case slices.ContainsFunc(loudTrades, contains):
		return NoiseChoice{On: true}
	case slices.ContainsFunc(chiselingTrades, contains):
		return NoiseChoice{On: true, Days: chiselingDays}
	}
	return NoiseChoice{}
}

func NoisyTrades(calendar WorkCalendar, visits []NoticeVisit, choices map[string]NoiseChoice, today string) []NoisyTrade {
	trades := []NoisyTrade{}
	visitsOf := map[string][]NoticeVisit{}
	for _, visit := range visits {
		key := TradeKey(visit.Trade)
		if len(visitsOf[key]) == 0 {
			choice, chosen := choices[key]
			if !chosen {
				choice = UsualNoise(visit.Trade)
			}
			trades = append(trades, NoisyTrade{Key: key, Trade: visit.Trade, NoiseChoice: choice})
		}
		visitsOf[key] = append(visitsOf[key], visit)
	}
	for i := range trades {
		trades[i].fillDays(calendar, visitsOf[trades[i].Key], today)
	}
	return trades
}

func (trade *NoisyTrade) fillDays(calendar WorkCalendar, visits []NoticeVisit, today string) {
	worked := map[string]bool{}
	for _, visit := range visits {
		for _, date := range datesBetween(visit.StartsOn, visit.EndsOn) {
			if calendar.ForCrew(visit.SundayWork).OffReason(date) == "" {
				worked[date] = worked[date] || !visit.Done
			}
		}
	}
	days := sortedDays(worked)
	trade.WorkDays, trade.Dates = len(days), slices.Clone(days)
	if trade.Days > 0 && trade.Days < len(days) {
		days = days[:trade.Days]
	}
	if trade.On {
		trade.announced = days
		trade.coming = slices.DeleteFunc(slices.Clone(days), func(date string) bool { return date < today || !worked[date] })
	}
	trade.Ranges = calendar.dayRanges(trade.coming)
}

func (c WorkCalendar) dayRanges(days []string) []DayRange {
	ranges := []DayRange{}
	for _, date := range days {
		last := len(ranges) - 1
		if last >= 0 && c.nothingBetween(ranges[last].To, date) {
			ranges[last].To = date
			continue
		}
		ranges = append(ranges, DayRange{From: date, To: date})
	}
	return ranges
}

func (c WorkCalendar) nothingBetween(before, after string) bool {
	dates := datesBetween(before, after)
	return len(dates) >= 2 && !slices.ContainsFunc(dates[1:len(dates)-1], func(date string) bool { return c.OffReason(date) == "" })
}

func sortedDays(days map[string]bool) []string {
	sorted := make([]string, 0, len(days))
	for date := range days {
		sorted = append(sorted, date)
	}
	slices.Sort(sorted)
	return sorted
}

func daysOf(trades []NoisyTrade, pick func(NoisyTrade) []string) []string {
	days := map[string]bool{}
	for _, trade := range trades {
		for _, date := range pick(trade) {
			days[date] = true
		}
	}
	return sortedDays(days)
}

func ComingNoisyDays(trades []NoisyTrade) []string {
	return daysOf(trades, func(trade NoisyTrade) []string { return trade.coming })
}

func NoticeFactsOf(calendar WorkCalendar, visits []NoticeVisit, trades []NoisyTrade, finishOn, workHours string) NoticeFacts {
	facts := NoticeFacts{OffWeekdays: append([]int{}, calendar.OffWeekdays...), WorkHours: workHours,
		Holidays:  slices.ContainsFunc(calendar.OffDates, func(day OffDay) bool { return taiwanHolidayNames[day.Reason] }),
		NoisyDays: daysOf(trades, func(trade NoisyTrade) []string { return trade.announced })}
	slices.Sort(facts.OffWeekdays)
	if len(visits) == 0 {
		return facts
	}
	facts.From = slices.MinFunc(visits, func(a, b NoticeVisit) int { return cmp.Compare(a.StartsOn, b.StartsOn) }).StartsOn
	facts.To = max(finishOn, slices.MaxFunc(visits, func(a, b NoticeVisit) int { return cmp.Compare(a.EndsOn, b.EndsOn) }).EndsOn)
	return facts
}

var taiwanHolidayNames = func() map[string]bool {
	names := map[string]bool{}
	for _, holiday := range taiwanHolidays {
		names[holiday.Name] = true
	}
	return names
}()

func (facts NoticeFacts) Key() string {
	encoded, err := json.Marshal(facts)
	if err != nil {
		return ""
	}
	sum := sha256.Sum256(encoded)
	return hex.EncodeToString(sum[:8])
}

func (facts NoticeFacts) ChangedFrom(given NoticeFacts, calendar WorkCalendar, today string) []NoticeChange {
	changes := []NoticeChange{}
	if facts.From == "" || max(facts.To, given.To) < today {
		return changes
	}
	started := facts.From != given.From && max(facts.From, given.From) >= today
	if started || facts.To != given.To {
		changes = append(changes, NoticePeriodChanged)
	}
	if !slices.Equal(facts.OffWeekdays, given.OffWeekdays) || facts.Holidays != given.Holidays || facts.WorkHours != given.WorkHours {
		changes = append(changes, NoticeHoursChanged)
	}
	noiseMoved := slices.ContainsFunc(facts.NoisyDays, func(date string) bool { return date >= today && !slices.Contains(given.NoisyDays, date) }) ||
		slices.ContainsFunc(given.NoisyDays, func(date string) bool {
			return date >= today && !slices.Contains(facts.NoisyDays, date) && calendar.OffReason(date) == ""
		})
	if noiseMoved {
		changes = append(changes, NoticeNoisyChanged)
	}
	return changes
}

const numerals = `[0-9A-Za-z一二三四五六七八九十]{1,3}`

var noticeFloor = regexp.MustCompile(`((?:` + numerals + `|[甲乙丙丁戊己庚辛東西南北前後])棟)?[^棟樓]*?((?:地下)?` + numerals + `樓|[Bb]?[0-9]{1,3}[Ff]\b)(之` + numerals + `)?`)

func NoticePlaces(address string) []string {
	places := []string{}
	found := noticeFloor.FindStringSubmatch(strings.ReplaceAll(halfWidth(address), " ", ""))
	if found == nil {
		return places
	}
	building, floor, unit := found[1], strings.TrimSpace(found[2]), found[3]
	for _, place := range []string{floor, building + floor, building + floor + unit} {
		if !slices.Contains(places, place) {
			places = append(places, place)
		}
	}
	return places
}

func (client WallClientInfo) NamedIn(text string) bool {
	plain := halfWidth(text)
	name := strings.TrimSpace(client.Name)
	if utf8.RuneCountInString(name) >= 2 && strings.Contains(plain, halfWidth(name)) {
		return true
	}
	phone := digitsOf(client.Phone)
	return len(phone) >= 7 && strings.Contains(digitsOf(text), phone)
}

func HasMobile(text string) bool {
	return mobile.MatchString(halfWidth(text))
}
