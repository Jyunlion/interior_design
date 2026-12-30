package store

import (
	"encoding/json"
	"fmt"
	"slices"
	"strings"
	"unicode/utf8"
)

const (
	MaxIntakeReferencePhotos = 6
	maxIntakeHousehold       = 20
	maxIntakeLifestyleRunes  = 300
)

var (
	IntakePetOptions     = []string{"cat", "dog", "otherPet"}
	IntakeCookingOptions = []string{"daily", "sometimes", "rarely"}
	IntakeStorageOptions = []string{"clothes", "books", "kitchenware", "collection", "bulky", "hidden", "open"}
	IntakeKeepOptions    = []string{"floor", "kitchen", "cabinets", "bathroom", "aircon", "appliances", "sofa", "dining", "bed", "piano"}
	IntakeRoomOptions    = []string{"living", "dining", "kitchen", "bath", "master", "second", "kids", "elder", "study", "closet", "store", "balcony", "whole"}
	IntakeStyleOptions   = []string{"modern", "nordic", "japanese", "cream", "wabisabi", "industrial", "luxury", "american", "country", "chinese"}
)

type IntakeLifestyle struct {
	Rooms          []string `json:"rooms,omitempty"`
	Adults         int      `json:"adults"`
	Children       int      `json:"children"`
	Elders         int      `json:"elders"`
	Pets           []string `json:"pets"`
	Cooking        string   `json:"cooking"`
	Storage        []string `json:"storage"`
	KeepItems      []string `json:"keepItems"`
	KeepNote       string   `json:"keepNote"`
	StylesLiked    []string `json:"stylesLiked"`
	StylesDisliked []string `json:"stylesDisliked"`
	StyleNote      string   `json:"styleNote"`
}

func (l IntakeLifestyle) normalized() (IntakeLifestyle, error) {
	l = l.withoutNilLists()
	l.KeepNote = strings.TrimSpace(l.KeepNote)
	l.StyleNote = strings.TrimSpace(l.StyleNote)
	for _, count := range []int{l.Adults, l.Children, l.Elders} {
		if count < 0 || count > maxIntakeHousehold {
			return l, fmt.Errorf("%w: intake household is out of range", ErrInvalid)
		}
	}
	if l.Cooking != "" && !slices.Contains(IntakeCookingOptions, l.Cooking) {
		return l, fmt.Errorf("%w: intake choice is unknown", ErrInvalid)
	}
	for _, choice := range []struct{ picked, options []string }{
		{l.Rooms, IntakeRoomOptions},
		{l.Pets, IntakePetOptions},
		{l.Storage, IntakeStorageOptions},
		{l.KeepItems, IntakeKeepOptions},
		{l.StylesLiked, IntakeStyleOptions},
		{l.StylesDisliked, IntakeStyleOptions},
	} {
		if !distinctChoices(choice.picked, choice.options) {
			return l, fmt.Errorf("%w: intake choice is unknown", ErrInvalid)
		}
	}
	if utf8.RuneCountInString(l.KeepNote) > maxIntakeLifestyleRunes || utf8.RuneCountInString(l.StyleNote) > maxIntakeLifestyleRunes {
		return l, fmt.Errorf("%w: intake lifestyle note is too long", ErrInvalid)
	}
	return l, nil
}

func distinctChoices(picked, options []string) bool {
	for index, key := range picked {
		if !slices.Contains(options, key) || slices.Contains(picked[:index], key) {
			return false
		}
	}
	return true
}

func (l IntakeLifestyle) withoutNilLists() IntakeLifestyle {
	for _, list := range []*[]string{&l.Pets, &l.Storage, &l.KeepItems, &l.StylesLiked, &l.StylesDisliked} {
		if *list == nil {
			*list = []string{}
		}
	}
	return l
}

func decodeIntakeLifestyle(raw []byte) (IntakeLifestyle, error) {
	var lifestyle IntakeLifestyle
	if err := json.Unmarshal(raw, &lifestyle); err != nil {
		return IntakeLifestyle{}, fmt.Errorf("decode intake lifestyle: %w", err)
	}
	return lifestyle.withoutNilLists(), nil
}
