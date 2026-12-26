package main

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"image"
	"image/png"
	"maps"
	"mime/multipart"
	"net/http"
	"net/textproto"
	"time"
)

type object map[string]any

type created struct {
	ID         int64  `json:"id"`
	ShareToken string `json:"shareToken"`
	Token      string `json:"token"`
}

func (c *client) createSampleCase(ctx context.Context) error {
	if err := c.post(ctx, "/api/sample-case", nil, nil); err != nil {
		return err
	}
	return c.read(ctx, "/api/sample-case/links", nil)
}

func (c *client) recreateSampleCase(ctx context.Context) error {
	if err := c.send(ctx, http.MethodDelete, "/api/sample-case", nil, nil); err != nil {
		return err
	}
	return c.createSampleCase(ctx)
}

type step struct {
	area string
	do   func(context.Context) error
}

func (c *client) writeEveryArea(ctx context.Context) (int, error) {
	w := newWrites(c)
	steps := []step{
		{"工作室資料", w.saveStudio},
		{"新增案件", w.createCase},
		{"報價送出並由業主確認", w.confirmQuote},
		{"上傳照片", w.uploadPhoto},
		{"施工日誌", w.addSiteLog},
		{"上傳圖面", w.uploadDrawing},
		{"追加減送出並由業主確認", w.confirmChangeOrder},
		{"請款與收款", w.collectPayment},
		{"支出", w.addExpense},
		{"排工班並由師傅確認", w.confirmCrewVisit},
		{"業主行程", w.addAppointment},
		{"待辦", w.finishTodo},
		{"選材並由業主選", w.answerSelection},
		{"工程合約書", w.sendContract},
		{"請師傅報價", w.askCrewPrice},
		{"缺失派給師傅", w.dispatchPunchItem},
		{"結算單", w.issueSettlement},
		{"給同行看的連結", w.sharePeerLink},
		{"作品集連結", w.sendPortfolio},
	}
	for done, step := range steps {
		if err := step.do(ctx); err != nil {
			return done, fmt.Errorf("%s：%w", step.area, err)
		}
	}
	return len(steps), nil
}

type writes struct {
	*client
	today    string
	casePath string
	photoID  int64
}

func newWrites(c *client) *writes {
	return &writes{client: c, today: taipeiDay(time.Now())}
}

func (w *writes) createCase(ctx context.Context) error {
	var added created
	input := object{"name": "升級演練", "clientName": "林小姐", "clientPhone": "0912-345-678", "address": "台北市演練路 1 號", "startOn": w.today, "finishOn": w.today, "warrantyMonths": 12, "offWeekdays": []int{}, "workOnHolidays": true}
	err := w.post(ctx, "/api/cases", input, &added)
	w.casePath = fmt.Sprintf("/api/cases/%d", added.ID)
	return err
}

func (w *writes) confirmQuote(ctx context.Context) error {
	var quote, sent created
	if err := w.post(ctx, w.casePath+"/quotes", nil, &quote); err != nil {
		return err
	}
	path := fmt.Sprintf("/api/quotes/%d", quote.ID)
	if err := w.put(ctx, path, object{"items": []object{lineItem("拆除", 40000), lineItem("水電", 60000)}, "terms": "", "discount": 0}); err != nil {
		return err
	}
	if err := w.post(ctx, path+"/send", nil, &sent); err != nil {
		return err
	}
	return w.confirm(ctx, sent.ShareToken, nil)
}

func (w *writes) uploadPhoto(ctx context.Context) error {
	var photo created
	err := w.uploadPicture(ctx, w.casePath+"/photos", "photo", nil, &photo)
	w.photoID = photo.ID
	return err
}

func (w *writes) addSiteLog(ctx context.Context) error {
	return w.post(ctx, w.casePath+"/site-logs", object{"logDate": w.today, "summary": "拆除完成", "photoIds": []int64{w.photoID}}, nil)
}

func (w *writes) uploadDrawing(ctx context.Context) error {
	var drawing created
	if err := w.uploadPicture(ctx, w.casePath+"/documents", "file", map[string]string{"title": "平面圖", "category": "drawing"}, &drawing); err != nil {
		return err
	}
	return w.post(ctx, fmt.Sprintf("/api/documents/%d/link", drawing.ID), nil, nil)
}

func (w *writes) confirmChangeOrder(ctx context.Context) error {
	var order, sent created
	input := object{"title": "加插座", "reason": "業主要求", "items": []object{lineItem("水電", 3000)}, "photoIds": []int64{}, "extraDays": 1}
	if err := w.post(ctx, w.casePath+"/change-orders", input, &order); err != nil {
		return err
	}
	if err := w.post(ctx, fmt.Sprintf("/api/change-orders/%d/send", order.ID), nil, &sent); err != nil {
		return err
	}
	return w.confirm(ctx, sent.ShareToken, nil)
}

func (w *writes) collectPayment(ctx context.Context) error {
	if err := w.put(ctx, w.casePath+"/payments", object{"milestones": []object{{"name": "訂金", "amount": 50000}, {"name": "尾款", "amount": 53000}}}); err != nil {
		return err
	}
	var payments struct {
		Milestones []created `json:"milestones"`
	}
	if err := w.read(ctx, w.casePath+"/payments", &payments); err != nil {
		return err
	}
	if len(payments.Milestones) != 2 {
		return fmt.Errorf("saved 2 milestones, read back %d", len(payments.Milestones))
	}
	path := fmt.Sprintf("/api/payments/%d", payments.Milestones[0].ID)
	if err := w.post(ctx, path+"/request", nil, nil); err != nil {
		return err
	}
	return w.post(ctx, path+"/paid", object{"paidAmount": 50000, "paidOn": w.today, "method": "transfer", "accountLast5": "12345"}, nil)
}

func (w *writes) addExpense(ctx context.Context) error {
	return w.post(ctx, w.casePath+"/expenses", object{"spentOn": w.today, "payee": "師傅3", "trade": "水電", "amount": 12000, "paid": true, "paidOn": w.today, "photoIds": []int64{}}, nil)
}

func (w *writes) confirmCrewVisit(ctx context.Context) error {
	var visit, link created
	if err := w.post(ctx, w.casePath+"/schedule", object{"trade": "水電", "crewName": "師傅3", "startsOn": w.today, "endsOn": w.today}, &visit); err != nil {
		return err
	}
	if err := w.post(ctx, fmt.Sprintf("/api/schedule/%d/link", visit.ID), nil, &link); err != nil {
		return err
	}
	return w.confirm(ctx, link.Token, nil)
}

func (w *writes) addAppointment(ctx context.Context) error {
	return w.post(ctx, w.casePath+"/appointments", object{"startsOn": w.today, "startsAt": "10:00", "title": "看現場", "place": "工地"}, nil)
}

func (w *writes) finishTodo(ctx context.Context) error {
	var todo created
	if err := w.post(ctx, w.casePath+"/todos", object{"title": "確認管委會申請", "dueOn": w.today}, &todo); err != nil {
		return err
	}
	return w.post(ctx, fmt.Sprintf("/api/todos/%d/done", todo.ID), nil, nil)
}

func (w *writes) answerSelection(ctx context.Context) error {
	var selection, link created
	if err := w.post(ctx, w.casePath+"/selections", object{"location": "主臥", "item": "地板", "spec": "超耐磨", "trade": "木作", "photoIds": []int64{}}, &selection); err != nil {
		return err
	}
	if err := w.post(ctx, w.casePath+"/selections-link", nil, &link); err != nil {
		return err
	}
	var view struct {
		Selections []struct {
			Fingerprint string `json:"fingerprint"`
		} `json:"selections"`
	}
	if err := w.read(ctx, "/api/share/"+link.Token, &view); err != nil {
		return err
	}
	seen := []string{}
	for _, shown := range view.Selections {
		seen = append(seen, shown.Fingerprint)
	}
	return w.confirm(ctx, link.Token, object{"choices": []int64{selection.ID}, "seen": seen})
}

func (w *writes) sendContract(ctx context.Context) error {
	var contract created
	if err := w.post(ctx, w.casePath+"/construction-contracts", nil, &contract); err != nil {
		return err
	}
	return w.post(ctx, fmt.Sprintf("/api/construction-contracts/%d/send", contract.ID), nil, nil)
}

func (w *writes) askCrewPrice(ctx context.Context) error {
	var crew []created
	if err := w.read(ctx, "/api/crew-contacts", &crew); err != nil {
		return err
	}
	if len(crew) == 0 {
		return errors.New("no crew contact to ask")
	}
	input := object{"trade": "水電", "location": "台北市", "lines": []object{{"name": "插座", "unit": "個", "quantityMilli": 2000}}, "crewContactIds": []int64{crew[0].ID}}
	return w.post(ctx, w.casePath+"/crew-prices", input, nil)
}

func (w *writes) dispatchPunchItem(ctx context.Context) error {
	if err := w.post(ctx, w.casePath+"/punch-items", object{"location": "客廳", "description": "牆角補土未磨平", "trade": "油漆", "photoIds": []int64{w.photoID}}, nil); err != nil {
		return err
	}
	return w.post(ctx, w.casePath+"/punch-dispatch", object{"trade": "油漆"}, nil)
}

func (w *writes) issueSettlement(ctx context.Context) error {
	return w.post(ctx, w.casePath+"/settlement", nil, nil)
}

func (w *writes) sharePeerLink(ctx context.Context) error {
	return w.post(ctx, w.casePath+"/peer-link", nil, nil)
}

func (w *writes) sendPortfolio(ctx context.Context) error {
	return w.post(ctx, "/api/portfolio/sends", object{"label": "升級演練"}, nil)
}

func (w *writes) saveStudio(ctx context.Context) error {
	return w.put(ctx, "/api/studio", object{"name": "演練設計", "phone": "02-1234-5678", "bankName": "台灣銀行", "bankAccount": "123456789"})
}

func (w *writes) confirm(ctx context.Context, token string, more object) error {
	input := object{"name": "林小姐"}
	maps.Copy(input, more)
	return w.post(ctx, "/api/share/"+token+"/confirm", input, nil)
}

func (w *writes) uploadPicture(ctx context.Context, path, field string, values map[string]string, into any) error {
	body := &bytes.Buffer{}
	form := multipart.NewWriter(body)
	for name, value := range values {
		if err := form.WriteField(name, value); err != nil {
			return err
		}
	}
	part, err := form.CreatePart(textproto.MIMEHeader{
		"Content-Disposition": {fmt.Sprintf(`form-data; name=%q; filename="rehearsal.png"`, field)},
		"Content-Type":        {"image/png"},
	})
	if err != nil {
		return err
	}
	if err := png.Encode(part, image.NewRGBA(image.Rect(0, 0, 40, 30))); err != nil {
		return err
	}
	if err := form.Close(); err != nil {
		return err
	}
	return w.sendBody(ctx, http.MethodPost, path, form.FormDataContentType(), body.Bytes(), into)
}

func lineItem(trade string, price int64) object {
	return object{"trade": trade, "name": trade + "工程", "unit": "式", "quantityMilli": 1000, "unitPrice": price, "unitCost": price / 2, "brandModel": "", "note": ""}
}
