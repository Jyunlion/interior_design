package domain

import (
	"regexp"
	"strings"
	"unicode/utf8"
)

var (
	supplierName   = regexp.MustCompile(`行$|建材|磁磚|石材|五金|木業|木材|衛浴|燈飾|照明|材料|塗料|公司|企業|實業|企業社|工廠|店$`)
	personWithName = regexp.MustCompile(`\p{Han}{1,3}(?:先生|小姐|太太|女士)`)
)

const siteNameEdges = " 　・·-—_/、，,（）()「」的"

func LooksLikeSupplier(name string) bool {
	return supplierName.MatchString(strings.TrimSpace(name))
}

func SiteForVendor(caseName, address, clientName string) string {
	site := caseName
	if name := strings.TrimSpace(clientName); utf8.RuneCountInString(name) >= shortestIdentifyingText {
		site = strings.ReplaceAll(site, name, "")
	}
	site = strings.Trim(personWithName.ReplaceAllString(site, ""), siteNameEdges)
	if utf8.RuneCountInString(site) >= shortestIdentifyingText {
		return site
	}
	return DistrictOf(address)
}
