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

func SameMaterial(name, spec, item, itemSpec string) bool {
	material, chosen := materialText(name+spec), materialText(itemSpec)
	if material == materialText(item+itemSpec) || material == chosen {
		return true
	}
	ownSpec := materialText(spec)
	return ownSpec != "" && ownSpec == chosen && strings.Contains(ownSpec, materialText(name))
}
