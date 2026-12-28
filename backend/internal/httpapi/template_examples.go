package httpapi

import (
	"net/http"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

type workStandardView struct {
	store.WorkStandardList
	Example bool `json:"example"`
}

type photoListView struct {
	store.PhotoList
	Example bool `json:"example"`
}

type careGuideView struct {
	store.CareGuide
	Example bool `json:"example"`
}

func viewWorkStandard(list store.WorkStandardList) workStandardView {
	return workStandardView{WorkStandardList: list, Example: store.IsExampleWorkStandard(list)}
}

func viewTakeOverCheck(list store.WorkStandardList) workStandardView {
	return workStandardView{WorkStandardList: list, Example: store.IsExampleTakeOverCheck(list)}
}

func viewLeaveCheck(list store.WorkStandardList) workStandardView {
	return workStandardView{WorkStandardList: list, Example: store.IsExampleLeaveCheck(list)}
}

func viewPhotoList(list store.PhotoList) photoListView {
	return photoListView{PhotoList: list, Example: store.IsExamplePhotoList(list)}
}

func viewCareGuide(guide store.CareGuide) careGuideView {
	return careGuideView{CareGuide: guide, Example: store.IsExampleCareGuide(guide)}
}

func respondTemplates[T, V any](w http.ResponseWriter, templates []T, err error, view func(T) V) {
	views := make([]V, 0, len(templates))
	for _, template := range templates {
		views = append(views, view(template))
	}
	respond(w, http.StatusOK, views, err)
}
