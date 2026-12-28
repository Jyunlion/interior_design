package domain

import (
	"regexp"
	"strings"
	"time"
)

type PlannedInstallment struct {
	Trigger     BillingTriggerKind
	ScheduledOn string
	LastWorkOn  string
}

type BillingEstimate struct {
	On      string
	Guessed bool
}

func EstimateBillingDays(plan []PlannedInstallment, startOn, finishOn string) []BillingEstimate {
	estimates := make([]BillingEstimate, len(plan))
	days, scheduled := ScheduleSpread(startOn, finishOn, len(plan))
	lastWorkOn := ""
	for _, installment := range plan {
		lastWorkOn = max(lastWorkOn, installment.ScheduledOn, installment.LastWorkOn)
	}
	for i, installment := range plan {
		switch {
		case installment.ScheduledOn != "":
			estimates[i] = BillingEstimate{On: installment.ScheduledOn}
		case installment.Trigger == BillingTriggerAccepted:
			on := ExpectedAcceptanceOn("", finishOn, lastWorkOn, "")
			estimates[i] = BillingEstimate{On: on, Guessed: on != "" && finishOn == ""}
		case installment.Trigger == BillingTriggerQuoteConfirmed:
			on := signedInTimeFor(startOn)
			estimates[i] = BillingEstimate{On: on, Guessed: on != ""}
		case !scheduled:
		default:
			estimates[i] = BillingEstimate{On: days[i].Format(time.DateOnly), Guessed: installment.Trigger != BillingTriggerNone}
		}
	}
	return estimates
}

func signedInTimeFor(startOn string) string {
	start, err := time.Parse(time.DateOnly, startOn)
	if err != nil {
		return ""
	}
	return start.AddDate(0, 0, -PaymentDueDays).Format(time.DateOnly)
}

const (
	TradeFinishedWords = `完工|完成|竣工|退場`
	TradeEntersWords   = `進場|開工`
)

var (
	tradeFinished = regexp.MustCompile(TradeFinishedWords)
	tradeEnters   = regexp.MustCompile(TradeEntersWords)
)

func InstallmentNamesTradeMoment(name string) BillingTriggerKind {
	finished, enters := tradeFinished.MatchString(name), tradeEnters.MatchString(name)
	switch {
	case finished == enters || closingInstallment.MatchString(name):
		return BillingTriggerNone
	case finished:
		return BillingTriggerTradeDone
	default:
		return BillingTriggerTradeStart
	}
}

func InstallmentNamesTrade(name, trade string) bool {
	key := TradeKey(trade)
	if key == "" || key == "工程" {
		return false
	}
	named := strings.ToLower(halfWidth(name))
	if strings.Contains(named, key) {
		return true
	}
	for alias, canonical := range tradeAliases {
		if canonical == key && len([]rune(alias)) > 1 && strings.Contains(named, alias) {
			return true
		}
	}
	return false
}
