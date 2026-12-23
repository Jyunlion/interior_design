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

type MaterialText struct {
	name, spec, both string
}

func NewMaterialText(name, spec string) MaterialText {
	return MaterialText{name: materialText(name), spec: materialText(spec), both: materialText(name + spec)}
}

func (material MaterialText) SameAs(chosen MaterialText) bool {
	if material.both == chosen.both || material.both == chosen.spec {
		return true
	}
	return material.spec != "" && material.spec == chosen.spec && strings.Contains(material.spec, material.name)
}
