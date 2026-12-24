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

func (terms WorkOrderTerms) entryPercent() (int64, bool) {
	if len(terms.PayStages) > 0 {
		return percentUpTo(terms.PayStages, CrewPayAtEntry), true
	}
	return entryPercent(terms.PaymentNote)
}

func (terms WorkOrderTerms) CrewPayShares(agreed, left int64) (shares []CrewPayShare, understood bool) {
	if left <= 0 {
		return nil, true
	}
	atEntry := int64(0)
	understood = true
	if terms.Payment == WorkOrderPaymentInstallments {
		var percent int64
		if percent, understood = terms.entryPercent(); understood {
			alreadyCovered := agreed - left
			atEntry = min(left, max(0, roundDiv(agreed*percent, 100)-alreadyCovered))
		}
	}
	if atEntry > 0 {
		shares = append(shares, CrewPayShare{At: CrewPayAtEntry, Amount: atEntry})
	}
	if left > atEntry {
		shares = append(shares, CrewPayShare{At: CrewPayAtFinish, Amount: left - atEntry})
	}
	return shares, understood
}
