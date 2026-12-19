package main

import (
	"os"
	"strings"
	"testing"
	"time"
)

// Agent gửi NGUYÊN BẢNG "từ đầu ngày tới giờ" mỗi 10 phút, nên chỗ nhận phải lấy số lớn hơn chứ không
// cộng dồn: cộng là mỗi lượt báo cáo lại nhân đôi số trang. Nhật ký Windows xoay vòng mất job đầu ngày
// thì số agent gửi tụt xuống, cũng không được kéo số đã ghi tụt theo.
func TestInQuaMayTinhKhongCongTrung(t *testing.T) {
	s := &Server{st: State{Machines: []*Machine{{ID: "m1", Name: "CHI", Group: "Kế toán"}}}}
	me := &Account{Role: "super"}
	hom := time.Date(2026, 12, 18, 10, 0, 0, 0, time.Local)
	sang := func(n, j int) []PrintUse { return []PrintUse{{Printer: "Brother HL-2361", User: "chi", Pages: n, Jobs: j}} }

	s.puMark("m1", sang(12, 3), hom)
	s.puMark("m1", sang(12, 3), hom.Add(10*time.Minute)) // gửi lại y hệt: không được thành 24
	if got := s.puTong(me, hom, hom.AddDate(0, 0, 1)); got != 12 {
		t.Errorf("gửi lại bảng cũ: được %d trang, muốn 12", got)
	}
	s.puMark("m1", sang(30, 7), hom.Add(20*time.Minute))
	if got := s.puTong(me, hom, hom.AddDate(0, 0, 1)); got != 30 {
		t.Errorf("in thêm: được %d trang, muốn 30", got)
	}
	s.puMark("m1", sang(8, 2), hom.Add(30*time.Minute)) // nhật ký bị xoay vòng, agent đọc được ít hơn
	if got := s.puTong(me, hom, hom.AddDate(0, 0, 1)); got != 30 {
		t.Errorf("số agent gửi tụt: được %d trang, muốn giữ 30", got)
	}

	// Ngày mới đếm riêng, cả kỳ thì cộng lại.
	mai := hom.AddDate(0, 0, 1)
	s.puMark("m1", sang(5, 1), mai)
	if got := s.puTong(me, hom, mai.AddDate(0, 0, 1)); got != 35 {
		t.Errorf("hai ngày: được %d trang, muốn 35", got)
	}
	if got := s.puTong(me, mai, mai.AddDate(0, 0, 1)); got != 5 {
		t.Errorf("riêng ngày sau: được %d trang, muốn 5", got)
	}

	// Mỗi người một dòng, và dòng nào cũng phải nói rõ máy nào chia sẻ.
	s.puMark("m1", []PrintUse{{Printer: "Brother HL-2361", User: "tai", Pages: 4, Jobs: 1}}, mai)
	rows := s.puRows(me, mai, mai.AddDate(0, 0, 1))
	if len(rows) != 2 {
		t.Fatalf("hai người in: được %d dòng, muốn 2", len(rows))
	}
	if rows[0]["may"] != "CHI" || rows[0]["ban"].(int) < rows[1]["ban"].(int) {
		t.Errorf("dòng đầu phải là máy CHI và in nhiều nhất, được %v", rows[0])
	}

	// Bảng rỗng hoặc số trang 0 thì đừng ghi gì (agent gửi khi hôm nay chưa ai in).
	s.puMark("m2", nil, mai)
	s.puMark("m1", []PrintUse{{Printer: "X", User: "y", Pages: 0}}, mai)
	if len(s.st.PUse["m2"]) != 0 || len(s.puRows(me, mai, mai.AddDate(0, 0, 1))) != 2 {
		t.Error("bảng rỗng hoặc 0 trang không được tạo dòng mới")
	}
}

func TestConsoleCoBangInQuaMayTinh(t *testing.T) {
	app, err := os.ReadFile("web/app.js")
	if err != nil {
		t.Fatal(err)
	}
	a := string(app)
	for _, can := range []string{"/api/printers/qua", "In qua máy tính", "/api/export/printuse.xlsx"} {
		if !strings.Contains(a, can) {
			t.Errorf("app.js thiếu %q", can)
		}
	}
	i18n, err := os.ReadFile("web/i18n.js")
	if err != nil {
		t.Fatal(err)
	}
	s := string(i18n)
	iZH := strings.Index(s, "\r\nvar ZH = {")
	if iZH < 0 {
		t.Fatal("i18n.js không có khối ZH")
	}
	for _, k := range []string{"In qua máy tính", "Người in", "Số lệnh in", "Máy tính chia sẻ"} {
		q := "\r\n" + `"` + k + `":`
		if !strings.Contains(s[:iZH], q) {
			t.Errorf("i18n.js khối EN thiếu %q", k)
		}
		if !strings.Contains(s[iZH:], q) {
			t.Errorf("i18n.js khối ZH thiếu %q", k)
		}
	}
}
