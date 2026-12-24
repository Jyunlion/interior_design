package domain

import "slices"

type WorkOrderStage struct {
	At      CrewPayMoment `json:"at"`
	Percent int64         `json:"percent"`
}

type CrewPayStage struct {
	At      CrewPayMoment `json:"at"`
	Percent int64         `json:"percent"`
	Amount  int64         `json:"amount"`
}

type CrewPaySplit struct {
	Stages  []CrewPayStage
	Unknown bool
}

var crewPayMoments = []CrewPayMoment{CrewPayAtEntry, CrewPayAtFinish, CrewPayAtAcceptance}

func ValidWorkOrderStages(stages []WorkOrderStage) bool {
	last, total := -1, int64(0)
	for _, stage := range stages {
		moment := slices.Index(crewPayMoments, stage.At)
		if moment <= last || stage.Percent < 1 || stage.Percent > 100 {
			return false
		}
		last, total = moment, total+stage.Percent
	}
	return total == 100
}

func (order WorkOrderState) split(inherited []WorkOrderStage) (stages []WorkOrderStage, unknown bool) {
	switch {
	case len(order.PayStages) > 0:
		return order.PayStages, false
	case order.Payment == WorkOrderPaymentOnFinish:
		return []WorkOrderStage{{At: CrewPayAtFinish, Percent: 100}}, false
	case order.Payment == WorkOrderPaymentInstallments:
		return nil, true
	default:
		return inherited, false
	}
}

func AgreedPaySplit(oldestFirst []WorkOrderState) CrewPaySplit {
	agreed := latestConfirmed(oldestFirst)
	base, confirmed := agreed[0]
	if !confirmed {
		return CrewPaySplit{Unknown: slices.ContainsFunc(oldestFirst, func(order WorkOrderState) bool { return order.Payment == WorkOrderPaymentInstallments })}
	}
	basic, unknown := base.split(nil)
	if unknown || len(basic) == 0 {
		return CrewPaySplit{Unknown: unknown}
	}
	upTo := make([]int64, len(crewPayMoments))
	uniform := true
	for _, order := range agreed {
		stages, unknown := order.split(basic)
		if unknown {
			return CrewPaySplit{Unknown: true}
		}
		uniform = uniform && slices.Equal(stages, basic)
		for i, moment := range crewPayMoments {
			upTo[i] += roundDiv(order.Total*percentUpTo(stages, moment), 100)
		}
	}
	return CrewPaySplit{Stages: stagesOf(upTo, basic, uniform)}
}

func percentUpTo(stages []WorkOrderStage, moment CrewPayMoment) int64 {
	var percent int64
	for _, stage := range stages {
		if slices.Index(crewPayMoments, stage.At) <= slices.Index(crewPayMoments, moment) {
			percent += stage.Percent
		}
	}
	return percent
}

func stagesOf(upTo []int64, basic []WorkOrderStage, uniform bool) []CrewPayStage {
	for i := len(upTo) - 2; i >= 0; i-- {
		upTo[i] = min(upTo[i], upTo[i+1])
	}
	stages := []CrewPayStage{}
	var before int64
	for i, moment := range crewPayMoments {
		amount := max(0, upTo[i]) - before
		if amount == 0 {
			continue
		}
		stage := CrewPayStage{At: moment, Amount: amount}
		if named := slices.IndexFunc(basic, func(stage WorkOrderStage) bool { return stage.At == moment }); uniform && named >= 0 {
			stage.Percent = basic[named].Percent
		}
		stages = append(stages, stage)
		before += amount
	}
	return stages
}

func CrewPayDueBy(stages []CrewPayStage, reached CrewPayMoment) int64 {
	var due int64
	for _, stage := range stages {
		if slices.Index(crewPayMoments, stage.At) <= slices.Index(crewPayMoments, reached) {
			due += stage.Amount
		}
	}
	return due
}
