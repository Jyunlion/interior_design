package domain

import (
	"regexp"
	"strconv"
	"strings"
)

type CrewPayMoment string

const (
	CrewPayAtEntry      CrewPayMoment = "entry"
	CrewPayAtFinish     CrewPayMoment = "finish"
	CrewPayAtAcceptance CrewPayMoment = "acceptance"
)

type CrewPayShare struct {
	At     CrewPayMoment
	Amount int64
}

var paymentPart = regexp.MustCompile(`^[、,;/+]?(進場|開工|完工|做完)[時後前]?先?[付給]?(\d{1,3}|[一二三四五六七八九])(成|%)`)

const chineseDigits = "一二三四五六七八九"

func entryPercent(note string) (int64, bool) {
	var entry, total int64
	rest := strings.TrimRight(strings.Join(strings.Fields(halfWidth(note)), ""), "。.")
	for rest != "" {
		part := paymentPart.FindStringSubmatch(rest)
		if part == nil {
			return 0, false
		}
		percent := paymentNumber(part[2])
		if part[3] == "成" {
			percent *= 10
		}
		total += percent
		if part[1] == "進場" || part[1] == "開工" {
			entry += percent
		}
		rest = rest[len(part[0]):]
	}
	return entry, total == 100
}

func paymentNumber(text string) int64 {
	if position := strings.Index(chineseDigits, text); position >= 0 {
		return int64(position/len("一")) + 1
	}
	number, _ := strconv.ParseInt(text, 10, 64)
	return number
}

func (terms WorkOrderTerms) stagesToPay() (stages []WorkOrderStage, understood bool) {
	onFinish := []WorkOrderStage{{At: CrewPayAtFinish, Percent: 100}}
	if terms.Payment != WorkOrderPaymentInstallments {
		return onFinish, true
	}
	if len(terms.PayStages) > 0 {
		return terms.PayStages, true
	}
	entry, understood := entryPercent(terms.PaymentNote)
	if !understood {
		return onFinish, false
	}
	return []WorkOrderStage{{At: CrewPayAtEntry, Percent: entry}, {At: CrewPayAtFinish, Percent: 100 - entry}}, true
}

func (terms WorkOrderTerms) CrewPayShares(agreed, left int64) (shares []CrewPayShare, understood bool) {
	if left <= 0 {
		return nil, true
	}
	stages, understood := terms.stagesToPay()
	split := AgreedPaySplit([]WorkOrderState{{Total: agreed, Confirmed: true, Payment: WorkOrderPaymentInstallments, PayStages: stages}})
	return split.SharesAfter(agreed - left), understood
}

func (split CrewPaySplit) SharesAfter(covered int64) []CrewPayShare {
	var shares []CrewPayShare
	for _, stage := range split.Stages {
		taken := min(max(0, covered), stage.Amount)
		covered -= taken
		if left := stage.Amount - taken; left > 0 {
			shares = append(shares, CrewPayShare{At: stage.At, Amount: left})
		}
	}
	return shares
}

func ExpectedAcceptanceOn(acceptedOn, plannedFinishOn, lastWorkOn, today string) string {
	if acceptedOn != "" {
		return acceptedOn
	}
	expected := plannedFinishOn
	if expected < lastWorkOn {
		expected = dayAfter(lastWorkOn, 1)
	}
	return max(expected, today)
}
