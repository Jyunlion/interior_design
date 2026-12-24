package domain

import (
	"regexp"
	"slices"
	"strings"
	"unicode"
	"unicode/utf8"
)

var (
	districtOnly   = regexp.MustCompile(`^(?:\p{Han}{2,3}[市縣]?)?(?:\p{Han}{1,3}[區鄉鎮市])?$`)
	streetEnding   = regexp.MustCompile(`[路街段巷弄號樓]$`)
	personalTitles = []string{"先生", "小姐", "太太", "女士"}
	homesOfAFamily = []string{"宅", "公館", "府", "家"}
)

func IsDistrict(text string) bool {
	return utf8.RuneCountInString(text) <= 8 && districtOnly.MatchString(text) && !streetEnding.MatchString(text)
}

func DistrictOf(address string) string {
	area, _ := addressParts(address)
	if !IsDistrict(area) {
		return ""
	}
	return area
}

type ClientIdentity struct {
	CaseName    string
	Address     string
	ClientName  string
	ClientPhone string
}

func (identity ClientIdentity) namedInCaseName() bool {
	surname, _ := utf8.DecodeRuneInString(compactText(identity.ClientName))
	if surname != utf8.RuneError && strings.ContainsRune(identity.CaseName, surname) {
		return true
	}
	for _, title := range personalTitles {
		if strings.Contains(identity.CaseName, title) {
			return true
		}
	}
	return RevealsHome(identity.CaseName, identity.Address, identity.ClientName, identity.ClientPhone)
}

func (identity ClientIdentity) addressedIn(text string) bool {
	surname, _ := utf8.DecodeRuneInString(compactText(identity.ClientName))
	if surname == utf8.RuneError || !unicode.Is(unicode.Han, surname) {
		return false
	}
	compact := compactText(text)
	return slices.ContainsFunc(slices.Concat(personalTitles, homesOfAFamily), func(ending string) bool {
		return strings.Contains(compact, string(surname)+ending)
	})
}

func (identity ClientIdentity) RevealedBy(text string) bool {
	if identity.addressedIn(text) || RevealsHome(text, identity.Address, identity.ClientName, identity.ClientPhone) {
		return true
	}
	name := compactText(identity.CaseName)
	return utf8.RuneCountInString(name) >= shortestIdentifyingText && strings.Contains(compactText(text), name) && identity.namedInCaseName()
}
