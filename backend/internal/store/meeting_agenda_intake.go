package store

import "strings"

const agendaIntakePrefix = string(AgendaIntake) + agendaKeySeparator

var IntakeKeepLabels = map[string]string{
	"floor": "地板", "kitchen": "廚具", "cabinets": "櫃子", "bathroom": "衛浴設備", "aircon": "冷氣",
	"appliances": "冰箱洗衣機", "sofa": "沙發", "dining": "餐桌椅", "bed": "床", "piano": "鋼琴",
}

var IntakeRoomLabels = map[string]string{
	"living": "客廳", "dining": "餐廳", "kitchen": "廚房", "bath": "浴室", "master": "主臥", "second": "次臥", "kids": "小孩房",
	"elder": "長輩房", "study": "書房", "closet": "更衣室", "store": "儲藏室", "balcony": "陽台", "whole": "全室",
}

func (answers ClientIntakeAnswers) agendaLines(listedAsNeeds bool) []AgendaLine {
	lines := []AgendaLine{}
	ask := func(topic, title string) {
		lines = append(lines, AgendaLine{Key: agendaIntakePrefix + topic, Kind: AgendaIntake, Title: title, ForClient: true})
	}
	if answers.Budget == 0 {
		if answers.BudgetText == "" {
			ask("budget", "預算大約多少")
		} else {
			ask("budget", "預算（問卷寫「"+answers.BudgetText+"」）")
		}
	}
	if answers.FinishBy == "" {
		ask("finish", "希望什麼時候完工")
	}
	switch answers.HouseType {
	case "":
		ask("house", "屋況：新成屋、中古屋還是老屋")
	case IntakeHouseOld:
		ask("house", "老屋現況：漏水、壁癌、水電管線")
	}
	if listedAsNeeds {
		return lines
	}
	if wanted := joinedAnswers(IntakeRoomLabels, answers.Lifestyle.Rooms, answers.Spaces); wanted != "" {
		ask("spaces", "想要的空間："+wanted)
	}
	if kept := answers.Lifestyle.keptThings(); kept != "" {
		ask("keep", "要保留或沿用的："+kept)
	}
	if answers.Lifestyle.StyleNote != "" {
		ask("style", "風格："+answers.Lifestyle.StyleNote)
	}
	return lines
}

func (l IntakeLifestyle) keptThings() string {
	return joinedAnswers(IntakeKeepLabels, l.KeepItems, l.KeepNote)
}

func joinedAnswers(labels map[string]string, picked []string, note string) string {
	parts := make([]string, 0, len(picked)+1)
	for _, key := range picked {
		parts = append(parts, labels[key])
	}
	if note != "" {
		parts = append(parts, note)
	}
	return strings.Join(parts, "、")
}

func (sources agendaSources) intakeLines() []AgendaLine {
	if sources.intake == nil {
		return nil
	}
	needs := sources.NeedsShare
	return sources.intake.agendaLines(needs.Awaiting || needs.Unsent || needs.ConfirmedAt != nil)
}

func (sources agendaSources) metBefore() bool {
	return sources.asked || len(sources.meetings) > 0 || len(sources.Proposals) > 0 || len(sources.Quotes) > 0
}

func (edit AgendaEdit) deferred() bool {
	return edit.Outcome == AgendaLater && edit.SettledAt != nil
}
