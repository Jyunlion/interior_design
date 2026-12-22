package domain

import (
	"strings"
	"unicode"
)

const minNameRunes = 2

const minLatinNameRunes = 3

var nameMaskRunes = map[rune]bool{'*': true, '＊': true, '○': true, '〇': true, '◯': true, '●': true, 'o': true, 'ｏ': true, 'x': true, 'ｘ': true}

var genericNameParts = map[string]bool{"先生": true, "小姐": true, "太太": true, "女士": true, "公司": true, "有限公司": true}

type nameOwner struct {
	caseID int64
	ok     bool
}

func (o nameOwner) is(caseID int64) bool {
	return o.ok && o.caseID == caseID
}

func namedCase(memo string, candidates []DepositCandidate) nameOwner {
	memo = strings.ToLower(memo)
	if memo == "" {
		return nameOwner{}
	}
	owner := nameOwner{}
	for _, candidate := range candidates {
		if !mentionsCandidate(memo, candidate) {
			continue
		}
		if owner.ok && owner.caseID != candidate.CaseID {
			return nameOwner{}
		}
		owner = nameOwner{caseID: candidate.CaseID, ok: true}
	}
	return owner
}

func mentionsCandidate(memo string, candidate DepositCandidate) bool {
	return mentionsPerson(memo, candidate.ClientName) || containsAnyName(memo, nameFragments(candidate.CaseName))
}

func containsAnyName(memo string, fragments []string) bool {
	for _, fragment := range fragments {
		if containsName(memo, fragment) {
			return true
		}
	}
	return false
}

func mentionsPerson(memo, name string) bool {
	if containsAnyName(memo, clientNameFragments(name)) {
		return true
	}
	for _, part := range nameParts(name) {
		if mentionsMaskedName(memo, []rune(part)) {
			return true
		}
	}
	return false
}

func nameParts(name string) []string {
	return strings.FieldsFunc(strings.ToLower(name), func(r rune) bool {
		return unicode.IsSpace(r) || unicode.IsPunct(r) || unicode.IsSymbol(r)
	})
}

func nameFragments(name string) []string {
	parts := nameParts(name)
	fragments := []string{}
	for _, fragment := range append([]string{strings.Join(parts, "")}, parts...) {
		if distinctiveName(fragment) {
			fragments = append(fragments, fragment)
		}
	}
	return fragments
}

func clientNameFragments(name string) []string {
	fragments := nameFragments(name)
	for _, part := range nameParts(name) {
		if runes := []rune(part); len(runes) == 3 && allHan(runes) && distinctiveName(string(runes[1:])) {
			fragments = append(fragments, string(runes[1:]))
		}
	}
	return fragments
}

func distinctiveName(fragment string) bool {
	if genericNameParts[fragment] {
		return false
	}
	letters := 0
	for _, r := range fragment {
		if unicode.IsLetter(r) {
			letters++
		}
	}
	if isLatin(fragment) {
		return letters >= minLatinNameRunes
	}
	return letters >= minNameRunes
}

func allHan(runes []rune) bool {
	for _, r := range runes {
		if !unicode.Is(unicode.Han, r) {
			return false
		}
	}
	return true
}

func mentionsMaskedName(memo string, name []rune) bool {
	if len(name) < 3 || !allHan(name) {
		return false
	}
	text := []rune(memo)
	for start := 0; start+len(name) <= len(text); start++ {
		if maskedNameAt(text[start:start+len(name)], name) {
			return true
		}
	}
	return false
}

func maskedNameAt(window, name []rune) bool {
	if window[0] != name[0] {
		return false
	}
	exact, masked := 0, 0
	for k, r := range window {
		switch {
		case r == name[k]:
			exact++
		case nameMaskRunes[r]:
			masked++
		default:
			return false
		}
	}
	return masked > 0 && exact >= minNameRunes
}

func containsName(memo, fragment string) bool {
	if !isLatin(fragment) {
		return strings.Contains(memo, fragment)
	}
	for offset := 0; ; {
		at := strings.Index(memo[offset:], fragment)
		if at < 0 {
			return false
		}
		start, end := offset+at, offset+at+len(fragment)
		if !latinLetterAt(memo, start-1) && !latinLetterAt(memo, end) {
			return true
		}
		offset = start + 1
	}
}

func isLatin(text string) bool {
	for _, r := range text {
		if r > unicode.MaxASCII {
			return false
		}
	}
	return true
}

func latinLetterAt(text string, index int) bool {
	if index < 0 || index >= len(text) {
		return false
	}
	c := text[index]
	return c >= 'a' && c <= 'z'
}
