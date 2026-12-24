package domain

import (
	"regexp"
	"slices"
	"strings"
	"unicode/utf8"
)

type CrewPriceMode string

const (
	CrewPricePerUnit CrewPriceMode = "unit"
	CrewPriceLumpSum CrewPriceMode = "lump"
)

type CrewPriceLine struct {
	ID            int    `json:"id"`
	Name          string `json:"name"`
	Spec          string `json:"spec"`
	Space         string `json:"space"`
	Unit          string `json:"unit"`
	QuantityMilli int64  `json:"quantityMilli"`

	AskedUnit          string `json:"askedUnit"`
	AskedQuantityMilli int64  `json:"askedQuantityMilli"`

	SelectionID   int64  `json:"selectionId,omitempty"`
	Material      string `json:"material,omitempty"`
	AskedMaterial string `json:"askedMaterial,omitempty"`
}

type CrewLinePrice struct {
	LineID    int   `json:"lineId"`
	UnitPrice int64 `json:"unitPrice"`
	Declined  bool  `json:"declined"`

	PricedUnit          string `json:"pricedUnit"`
	PricedQuantityMilli int64  `json:"pricedQuantityMilli"`
	PricedMaterial      string `json:"pricedMaterial,omitempty"`
}

type CrewPriceAnswer struct {
	Mode          CrewPriceMode   `json:"mode"`
	Lines         []CrewLinePrice `json:"lines"`
	LumpSum       int64           `json:"lumpSum"`
	WithMaterials *bool           `json:"withMaterials"`
	ValidUntil    string          `json:"validUntil"`
	Remark        string          `json:"remark"`
}

type CrewPriceState string

const (
	CrewLinePriced      CrewPriceState = "priced"
	CrewLineInLumpSum   CrewPriceState = "lump"
	CrewLineMissing     CrewPriceState = "missing"
	CrewLineDeclined    CrewPriceState = "declined"
	CrewLineUnitChanged CrewPriceState = "unit_changed"
)

type CrewPricedLine struct {
	LineID    int            `json:"lineId"`
	State     CrewPriceState `json:"state"`
	UnitPrice int64          `json:"unitPrice"`
	Amount    int64          `json:"amount"`

	PricedUnit          string `json:"pricedUnit"`
	PricedQuantityMilli int64  `json:"pricedQuantityMilli"`
	QuantityChanged     bool   `json:"quantityChanged"`
	PricedMaterial      string `json:"pricedMaterial,omitempty"`
	MaterialChanged     bool   `json:"materialChanged,omitempty"`
}

type CrewPriceResult struct {
	Total    int64            `json:"total"`
	Unpriced int              `json:"unpriced"`
	Outdated bool             `json:"outdated"`
	Lines    []CrewPricedLine `json:"lines"`
}

func (answer CrewPriceAnswer) priceOf(lineID int) (CrewLinePrice, bool) {
	index := slices.IndexFunc(answer.Lines, func(line CrewLinePrice) bool { return line.LineID == lineID })
	if index < 0 {
		return CrewLinePrice{}, false
	}
	return answer.Lines[index], true
}

func (answer CrewPriceAnswer) PriceLines(lines []CrewPriceLine) CrewPriceResult {
	result := CrewPriceResult{Lines: make([]CrewPricedLine, 0, len(lines))}
	for _, line := range lines {
		price, _ := answer.priceOf(line.ID)
		priced := CrewPricedLine{LineID: line.ID, UnitPrice: price.UnitPrice, PricedUnit: price.PricedUnit, PricedQuantityMilli: price.PricedQuantityMilli,
			QuantityChanged: price.PricedQuantityMilli != line.QuantityMilli || price.PricedUnit != line.Unit,
			PricedMaterial:  price.PricedMaterial, MaterialChanged: price.PricedMaterial != line.Material}
		switch {
		case price.Declined:
			priced.State, priced.UnitPrice = CrewLineDeclined, 0
		case answer.Mode == CrewPriceLumpSum:
			priced.State, priced.UnitPrice = CrewLineInLumpSum, 0
		case price.UnitPrice == 0:
			priced.State = CrewLineMissing
		case price.PricedUnit != line.Unit:
			priced.State = CrewLineUnitChanged
		default:
			priced.State = CrewLinePriced
			priced.Amount = LineItem{QuantityMilli: line.QuantityMilli, UnitPrice: price.UnitPrice}.Amount()
			result.Total += priced.Amount
		}
		if priced.State != CrewLinePriced && priced.State != CrewLineInLumpSum {
			result.Unpriced++
		}
		if (priced.State == CrewLinePriced && priced.MaterialChanged) || (priced.State == CrewLineInLumpSum && (priced.QuantityChanged || priced.MaterialChanged)) {
			result.Outdated = true
		}
		result.Lines = append(result.Lines, priced)
	}
	if answer.Mode == CrewPriceLumpSum {
		result.Total = answer.LumpSum
	}
	return result
}

var (
	addressArea  = regexp.MustCompile(`^\d{0,6}((?:[^\d]{2}[縣市])?(?:[^\d]{1,3}[區鄉鎮市])?)`)
	addressFloor = regexp.MustCompile(`(地下)?(\d{1,2}|[一二三四五六七八九十]{1,3})(?:樓|[Ff])`)
)

func compactText(text string) string {
	return strings.Join(strings.Fields(text), "")
}

func addressParts(address string) (string, string) {
	compact := compactText(address)
	match := addressArea.FindStringSubmatchIndex(compact)
	if match == nil {
		return "", compact
	}
	return compact[match[2]:match[3]], compact[match[1]:]
}

func PricingLocation(address string) string {
	area, rest := addressParts(address)
	parts := []string{}
	if area != "" {
		parts = append(parts, area)
	}
	if floors := addressFloor.FindAllStringSubmatch(rest, -1); len(floors) > 0 {
		last := floors[len(floors)-1]
		parts = append(parts, last[1]+last[2]+"樓")
	}
	return strings.Join(parts, "・")
}

const shortestIdentifyingText = 2

func RevealsHome(text, address, clientName, clientPhone string) bool {
	compact := compactText(text)
	_, street := addressParts(address)
	if number := strings.Index(street, "號"); number >= 0 {
		street = street[:number+len("號")]
	}
	contains := func(secret string) bool {
		secret = compactText(secret)
		return utf8.RuneCountInString(secret) >= shortestIdentifyingText && strings.Contains(compact, secret)
	}
	phone := onlyDigits(clientPhone)
	return contains(clientName) || (utf8.RuneCountInString(street) > shortestIdentifyingText && contains(street)) || (len(phone) >= 8 && strings.Contains(onlyDigits(text), phone))
}

func onlyDigits(text string) string {
	return strings.Map(func(r rune) rune {
		if r >= '0' && r <= '9' {
			return r
		}
		return -1
	}, text)
}
