package domain

import (
	"strings"
	"time"
)

type DesignDaysBasis string

const (
	DesignDaysFromSigning      DesignDaysBasis = "signed"
	DesignDaysAwaitingFirstFee DesignDaysBasis = "awaiting_first_fee"
	DesignDaysFromFirstFee     DesignDaysBasis = "first_fee"
)

const (
	designDaysStartAtFirstFee = "收到第一期設計費後起算"
	designDaysExcludeWaiting  = "等候確認的時間不計入"
)

type DesignDaysTerms struct {
	Days          int
	Terms         string
	SignedOn      string
	FirstSignedOn string
	FirstFeeOn    string
}

type AgreedDesignEnd struct {
	Days            int             `json:"days"`
	StartOn         string          `json:"startOn"`
	EndOn           string          `json:"endOn"`
	Basis           DesignDaysBasis `json:"basis"`
	WaitingExcluded bool            `json:"waitingExcluded"`
}

func AgreedDesignEndOf(agreed DesignDaysTerms) (AgreedDesignEnd, bool) {
	end := AgreedDesignEnd{
		Days: agreed.Days, StartOn: agreed.SignedOn, Basis: DesignDaysFromSigning,
		WaitingExcluded: strings.Contains(agreed.Terms, designDaysExcludeWaiting),
	}
	if strings.Contains(agreed.Terms, designDaysStartAtFirstFee) {
		switch {
		case agreed.FirstFeeOn == "":
			end.Basis = DesignDaysAwaitingFirstFee
		case agreed.FirstFeeOn < agreed.FirstSignedOn:
			end.StartOn = agreed.FirstSignedOn
		default:
			end.StartOn, end.Basis = agreed.FirstFeeOn, DesignDaysFromFirstFee
		}
	}
	start, err := time.Parse(time.DateOnly, end.StartOn)
	if err != nil || agreed.Days <= 0 {
		return AgreedDesignEnd{}, false
	}
	end.EndOn = start.AddDate(0, 0, agreed.Days).Format(time.DateOnly)
	return end, true
}
