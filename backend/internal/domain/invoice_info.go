package domain

import "regexp"

var businessIDWeights = [8]int{1, 2, 1, 2, 1, 2, 4, 1}

var mobileBarcodePattern = regexp.MustCompile(`^/[0-9A-Z.+\-]{7}$`)

func ValidBusinessID(id string) bool {
	if len(id) != 8 {
		return false
	}
	sum := 0
	for index := range 8 {
		digit := id[index]
		if digit < '0' || digit > '9' {
			return false
		}
		product := int(digit-'0') * businessIDWeights[index]
		sum += product/10 + product%10
	}
	if sum%5 == 0 {
		return true
	}
	return id[6] == '7' && (sum+1)%5 == 0
}

func ValidMobileBarcode(code string) bool {
	return mobileBarcodePattern.MatchString(code)
}
