package main

import (
	"bytes"
	"net/http"
	"os"
	"strings"
	"testing"
	"time"
)

// Ảnh máy in lưu theo MODEL, không theo từng máy: hai máy cùng model phải ra cùng một mã ảnh, kẻo
// mỗi máy một ảnh thì tải 39 lần mới đủ. Mã phải lọt reAvID để đi chung đường với ảnh đại diện.
func TestAnhModelMayIn(t *testing.T) {
	a := prModelID("Brother HL-L2360D series")
	if a == "" || len(a) != 32 || !reAvID.MatchString(a) {
		t.Fatalf("mã model không hợp lệ: %q", a)
	}
	if b := prModelID("  brother   HL-L2360D   SERIES "); b != a {
		t.Errorf("cùng model mà khác mã: %q vs %q", b, a)
	}
	if prModelID("RICOH MP 3555") == a {
		t.Error("hai model khác nhau lại trùng mã")
	}
	if prModelID("   ") != "" {
		t.Error("model rỗng phải cho mã rỗng")
	}
	if avatarPath("p", a) == "" && avatarDir != "" {
		t.Error("avatarPath không nhận kind p")
	}
}

// Chỉ Super admin đổi được ảnh model; kỹ thuật viên xem được nhưng không đổi.
func TestAnhModelChiSuperDoiDuoc(t *testing.T) {
	f := setup(t)
	mid := prModelID("Brother HL-L2360D series")
	post := func(c *cl) int {
		req, _ := http.NewRequest("POST", c.url+"/api/avatar/p/"+mid, bytes.NewReader(tinyPNG(200, 150)))
		req.Header.Set("X-MAM", "1")
		resp, err := c.c.Do(req)
		if err != nil {
			t.Fatal(err)
		}
		resp.Body.Close()
		return resp.StatusCode
	}
	if c := post(f.tech); c != 403 {
		t.Errorf("kỹ thuật viên đổi được ảnh model (mã %d)", c)
	}
	if c := post(f.super); c != 200 {
		t.Fatalf("Super admin không đổi được ảnh model (mã %d)", c)
	}
	if avatarVer("p", mid) == 0 {
		t.Error("ảnh model không được lưu")
	}
	if code, _, raw := f.tech.do("GET", "/api/avatar/p/"+mid, nil, nil); code != 200 || len(raw) == 0 {
		t.Errorf("kỹ thuật viên không xem được ảnh model (mã %d)", code)
	}
}

// Console phải có ô ảnh và nút tải ảnh, không thì phần server ở trên thành vô dụng.
func TestConsoleCoOAnhMayIn(t *testing.T) {
	app, err := os.ReadFile("web/app.js")
	if err != nil {
		t.Fatal(err)
	}
	a := string(app)
	for _, can := range []string{"const prnAnh = d =>", "prnAnh(d))", "'/api/avatar/p/'", "Tải ảnh lên"} {
		if !strings.Contains(a, can) {
			t.Errorf("app.js thiếu %q", can)
		}
	}
}

// Trống hết sạch thì máy báo đúng 0 bản còn in được — không được lẫn với "máy không báo".
// Mấy máy Brother HL-L2360D thật trong công ty báo 0/12000, trước đây Console vẽ dấu gạch.
func TestConBanKhongBanKhacVoiKhongBao(t *testing.T) {
	s := &Server{}
	d := &NetDev{ID: "x", Kind: "printer", Pr: &PrinterInfo{
		Model:   "Brother HL-L2360D series",
		Counter: 79784,
		Supplies: []PrinterSupply{
			{Name: "Black Toner Cartridge", Percent: -1, ConBan: -1, Note: "Còn dùng được"},
			{Name: "Drum Unit", Percent: 0, ConBan: 0, Note: "0/12000"},
		},
	}}
	v := s.printerView(d, time.Now().AddDate(0, 0, -7), time.Now(), false)
	if got, ok := v["conBan"]; !ok || got != 0 {
		t.Errorf("trống hết sạch phải cho conBan = 0, nhận %v (có: %v)", got, ok)
	}
	// máy chỉ báo phần trăm (HP, Ricoh) thì vẫn không có số bản, đừng bịa ra 0
	d.Pr.Supplies = []PrinterSupply{{Name: "Toner", Percent: 100, ConBan: -1}}
	if _, ok := s.printerView(d, time.Now().AddDate(0, 0, -7), time.Now(), false)["conBan"]; ok {
		t.Error("máy chỉ báo phần trăm mà lại có conBan")
	}
	// Console phải so sánh với 0 chứ không dùng giá trị thật/giả, không thì 0 bản lại ra dấu gạch
	app, err := os.ReadFile("web/app.js")
	if err != nil {
		t.Fatal(err)
	}
	for _, can := range []string{"const prnCon = p => p.conBan >= 0", "p.conBan >= 0 && p.conBan < 2000", "d.conBan >= 0 ?"} {
		if !strings.Contains(string(app), can) {
			t.Errorf("app.js thiếu %q", can)
		}
	}
}
