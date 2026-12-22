package domain

import "strings"

var materialSigns = strings.NewReplacer("×", "x", "*", "x")

func MaterialKey(name, spec string) string {
	return materialText(name) + "\x00" + materialText(spec)
}

func SameVendor(a, b string) bool {
	return materialText(a) == materialText(b)
}

func materialText(text string) string {
	compact := strings.Join(strings.Fields(halfWidth(text)), "")
	return materialSigns.Replace(strings.ToLower(compact))
}
