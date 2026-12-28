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

type PayeeBook struct {
	owners map[string][]CrewNames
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

func NewPayeeBook(crews []CrewNames) PayeeBook {
	book := PayeeBook{owners: map[string][]CrewNames{}}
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

func (book PayeeBook) PersonKeyAt(payee, place string) string {
	key := book.PersonKey(payee)
	if len(book.owners[payeeKey(payee)]) > 1 {
		return key + "@" + place
	}
	return key
}
