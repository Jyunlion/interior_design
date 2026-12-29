package store

import "slices"

const (
	measuredRoomsAsJSON = `(SELECT COALESCE(json_agg(json_build_object('name', m.name, 'lengthCm', m.length_cm, 'widthCm', m.width_cm, 'heightCm', m.height_cm, 'openings', m.openings) ORDER BY m.position, m.id), '[]')
		FROM case_measurements m WHERE m.case_id = c.id)`
	surfaceFinishesAsJSON = `(SELECT COALESCE(json_agg(json_build_object('space', cs.space, 'surface', cs.surface, 'part', cs.part, 'widthCm', cs.width_cm, 'heightCm', cs.height_cm,
		'selectionId', COALESCE(cs.selection_id, 0), 'material', cs.material, 'skipped', cs.skipped) ORDER BY cs.id), '[]') FROM case_surfaces cs WHERE cs.case_id = c.id)`
)

func (room MeasurementInput) openingsCm(size func(MeasurementOpeningInput) int) int {
	total := 0
	for _, opening := range room.Openings {
		total += size(opening) * opening.Count
	}
	return total
}

func (room MeasurementInput) surfaceSize(surface SurfaceKind) (int, bool) {
	perimeter := 2 * (room.LengthCm + room.WidthCm)
	switch surface {
	case SurfaceWall:
		openings := room.openingsCm(func(opening MeasurementOpeningInput) int { return opening.WidthCm * opening.HeightCm })
		return max(0, perimeter*room.HeightCm-openings), room.HeightCm > 0
	case SurfaceSkirting:
		doors := room.openingsCm(func(opening MeasurementOpeningInput) int {
			if opening.Kind != OpeningDoor || opening.HeightCm == 0 {
				return 0
			}
			return opening.WidthCm
		})
		return max(0, perimeter-doors), true
	default:
		return room.LengthCm * room.WidthCm, true
	}
}

func (finish SurfaceFinish) size() int {
	if finish.Surface == SurfaceSkirting {
		return finish.WidthCm
	}
	return finish.WidthCm * finish.HeightCm
}

func (finish SurfaceFinish) chosen() bool {
	return finish.Skipped || finish.SelectionID != 0 || finish.Material != ""
}

func (schedule SurfaceSchedule) surfaceChosen(space string, surface SurfaceKind) bool {
	mainChosen, divided := false, 0
	for _, finish := range schedule.Finishes {
		switch {
		case finish.Space != space || finish.Surface != surface:
			continue
		case !finish.chosen() && finish.Part != "":
			return false
		case finish.Part == "":
			mainChosen = finish.chosen()
		default:
			divided += finish.size()
		}
	}
	return mainChosen || (divided > 0 && schedule.coveredBy(divided, space, surface))
}

func (schedule SurfaceSchedule) coveredBy(divided int, space string, surface SurfaceKind) bool {
	whole, measured := 0, false
	for _, room := range schedule.Rooms {
		if room.Name != space {
			continue
		}
		size, known := room.surfaceSize(surface)
		if !known {
			return false
		}
		whole, measured = whole+size, true
	}
	return measured && divided >= whole
}

func (schedule SurfaceSchedule) spaces() []string {
	spaces := []string{}
	add := func(space string) {
		if !slices.Contains(spaces, space) {
			spaces = append(spaces, space)
		}
	}
	for _, room := range schedule.Rooms {
		add(room.Name)
	}
	for _, finish := range schedule.Finishes {
		add(finish.Space)
	}
	return spaces
}

func (schedule SurfaceSchedule) spacesBegunAndUnchosen() (begun, unchosen int) {
	for _, space := range schedule.spaces() {
		if slices.ContainsFunc(schedule.Finishes, func(finish SurfaceFinish) bool { return finish.Space == space && finish.chosen() }) {
			begun++
		}
		if slices.ContainsFunc(surfaceKinds, func(surface SurfaceKind) bool { return !schedule.surfaceChosen(space, surface) }) {
			unchosen++
		}
	}
	return begun, unchosen
}

func (finish SurfaceFinish) named() bool {
	return !finish.Skipped && (finish.SelectionID != 0 || finish.Material != "")
}

func (schedule SurfaceSchedule) sizeKnown(space string, surface SurfaceKind) bool {
	measured := false
	for _, room := range schedule.Rooms {
		if room.Name != space {
			continue
		}
		if _, known := room.surfaceSize(surface); !known {
			return false
		}
		measured = true
	}
	return measured
}

func (schedule SurfaceSchedule) undecidedForPrice() int {
	undecided := 0
	for _, surface := range surfaceKinds {
		if !slices.ContainsFunc(schedule.Finishes, func(finish SurfaceFinish) bool { return finish.Surface == surface && finish.named() }) {
			continue
		}
		for _, space := range schedule.spaces() {
			undecided += schedule.undecidedOn(space, surface)
		}
	}
	return undecided
}

func (schedule SurfaceSchedule) undecidedOn(space string, surface SurfaceKind) int {
	undecided, divided := 0, 0
	main := SurfaceFinish{}
	for _, finish := range schedule.Finishes {
		switch {
		case finish.Space != space || finish.Surface != surface:
			continue
		case finish.Part == "":
			main = finish
			continue
		case !finish.chosen():
			undecided++
		}
		divided += finish.size()
	}
	covered := divided > 0 && schedule.coveredBy(divided, space, surface)
	if (!main.chosen() && !covered) || (main.named() && !schedule.sizeKnown(space, surface)) {
		undecided++
	}
	return undecided
}
