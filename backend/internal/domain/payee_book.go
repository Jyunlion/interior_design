package domain

import (
	"strconv"
	"strings"
)

type CrewNames struct {
	ID    int64
	Name  string
	Names []string
}

type WorkPlace struct {
	CaseID int64
	Trade  string
}

type VisitPhone struct {
	WorkPlace
	Name  string
	Phone string
}

type PayeeBook struct {
	owners map[string][]CrewNames
	phones map[string][]VisitPhone
}

type PayeeIdentity struct {
	CrewID      int64
	CrewName    string
	Aliases     []string
	SharedNames []string
}

func payeeKey(name string) string {
	return strings.ToLower(strings.Join(strings.Fields(name), " "))
}

func NewPayeeBook(crews []CrewNames, visits ...VisitPhone) PayeeBook {
	book := PayeeBook{owners: map[string][]CrewNames{}, phones: map[string][]VisitPhone{}}
	for _, visit := range visits {
		key := payeeKey(visit.Name)
		book.phones[key] = append(book.phones[key], visit)
	}
	for _, crew := range crews {
		own := map[string]bool{}
		for _, name := range crew.Names {
			if key := payeeKey(name); key != "" && !own[key] {
				own[key] = true
				book.owners[key] = append(book.owners[key], crew)
			}
		}
	}
	return book
}

func (book PayeeBook) Identify(payee string) PayeeIdentity {
	owners := book.owners[payeeKey(payee)]
	if len(owners) == 0 {
		return PayeeIdentity{}
	}
	if len(owners) > 1 {
		return PayeeIdentity{SharedNames: []string{payee}}
	}
	crew := owners[0]
	identity := PayeeIdentity{CrewID: crew.ID, CrewName: crew.Name}
	for _, name := range crew.Names {
		if len(book.owners[payeeKey(name)]) > 1 {
			identity.SharedNames = append(identity.SharedNames, name)
		} else {
			identity.Aliases = append(identity.Aliases, name)
		}
	}
	return identity
}

func (book PayeeBook) PersonKey(payee string) string {
	if crew := book.Identify(payee).CrewID; crew != 0 {
		return "crew:" + strconv.FormatInt(crew, 10)
	}
	return "name:" + payeeKey(payee)
}

func onlyPhone(visits []VisitPhone) string {
	phone := ""
	for _, visit := range visits {
		if phone != "" && visit.Phone != phone {
			return ""
		}
		phone = visit.Phone
	}
	return phone
}

func (book PayeeBook) phoneAt(payee string, place WorkPlace) string {
	inCase, sameTrade := []VisitPhone{}, []VisitPhone{}
	for _, visit := range book.phones[payeeKey(payee)] {
		if visit.CaseID != place.CaseID {
			continue
		}
		inCase = append(inCase, visit)
		if visit.Trade == place.Trade {
			sameTrade = append(sameTrade, visit)
		}
	}
	if len(sameTrade) > 0 {
		return onlyPhone(sameTrade)
	}
	return onlyPhone(inCase)
}

func (book PayeeBook) HasNamesakes(payee string) bool {
	key := payeeKey(payee)
	if owners := len(book.owners[key]); owners > 0 {
		return owners > 1
	}
	visits := book.phones[key]
	return len(visits) > 1 && onlyPhone(visits) == "" && !LooksLikeSupplier(payee)
}

func (book PayeeBook) PersonKeyAt(payee string, place WorkPlace) string {
	key := book.PersonKey(payee)
	if !book.HasNamesakes(payee) {
		return key
	}
	if phone := book.phoneAt(payee, place); phone != "" {
		return key + "@" + phone
	}
	return key + "@" + strconv.FormatInt(place.CaseID, 10) + "|" + place.Trade
}

func (book PayeeBook) SameByNameOnly(payee string, places []WorkPlace) bool {
	if len(book.owners[payeeKey(payee)]) > 0 || book.HasNamesakes(payee) || LooksLikeSupplier(payee) {
		return false
	}
	cases, trades := map[int64]bool{}, map[string]bool{}
	unproven := false
	for _, place := range places {
		cases[place.CaseID] = true
		if place.Trade != "" {
			trades[place.Trade] = true
		}
		unproven = unproven || book.phoneAt(payee, place) == ""
	}
	return unproven && (len(cases) > 1 || len(trades) > 1)
}
