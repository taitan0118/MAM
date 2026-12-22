package main

import (
	"net/http/httptest"
	"os"
	"strings"
	"testing"
	"time"
)

// 1.1.145: lịch chọn ngày không bị vẽ lại làm tắt; tự tìm máy in mới; ước lượng "còn in được".

func TestConsoleKhongVeLaiKhiDangMoLich(t *testing.T) {
	b, err := os.ReadFile("web/app.js")
	if err != nil {
		t.Fatal(err)
	}
	s := string(b)
	// Cả lượt vẽ lại mỗi 4 giây phải bỏ qua khi lịch đang mở, không thì đang chọn ngày nó tắt mất.
	if !strings.Contains(s, "$('.rp-pop')") {
		t.Error("tick() không chừa lúc đang mở lịch chọn ngày")
	}
	i, j := strings.Index(s, "function tick()"), strings.Index(s, "$('.rp-pop')")
	if i < 0 || j < i || j-i > 600 {
		t.Error("chốt .rp-pop không nằm trong tick()")
	}
}

func TestUocLuongConInDuoc(t *testing.T) {
	s, err := NewServer(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	defer s.db.Close()
	d := &NetDev{ID: "p1", Kind: "printer", IP: "10.0.0.9", Up: true, Pr: &PrinterInfo{
		Model:   "RICOH MP 3555",
		Counter: 100,
		Supplies: []PrinterSupply{
			{Name: "Toner", Percent: 40, ConBan: -1},
			{Name: "Waste Toner", Percent: 5, ConBan: -1},           // hộp thải không tính
			{Name: "Black Drum Cartridge", Percent: 90, ConBan: -1}, // trống cũng là cartridge nhưng cạn hơn toner mới tính
		}}}
	// Chưa khai hộp mực: không được bịa ra số.
	v := s.printerView(d, dauThang(time.Now()), time.Now(), false)
	if _, co := v["conBan"]; co {
		t.Error("chưa khai hộp mực mà vẫn ra số còn in được")
	}
	// Khai 17.000 bản/hộp: toner 40% → khoảng 6.800.
	s.st.PrMuc = map[string]int64{prModelID("RICOH MP 3555"): 17000}
	v = s.printerView(d, dauThang(time.Now()), time.Now(), false)
	if v["conBan"] != 6800 {
		t.Errorf("ước lượng muốn 6800, có %v", v["conBan"])
	}
	if v["conUoc"] != true {
		t.Error("phải đánh dấu là số ước lượng, không thì người xem tưởng máy báo")
	}
	// Máy tự báo số bản thì dùng số thật, không ước lượng.
	d.Pr.Supplies = append(d.Pr.Supplies, PrinterSupply{Name: "Toner Cartridge", Percent: 50, ConBan: 1234})
	v = s.printerView(d, dauThang(time.Now()), time.Now(), false)
	if v["conBan"] != 1234 || v["conUoc"] == true {
		t.Errorf("có số thật mà vẫn ước lượng: %v %v", v["conBan"], v["conUoc"])
	}
}

func TestApiKhaiHopMuc(t *testing.T) {
	s, err := NewServer(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	defer s.db.Close()
	s.st.Devices = []*NetDev{{ID: "p1", Kind: "printer", Pr: &PrinterInfo{Model: "RICOH MP 3555"}}}
	w := httptest.NewRecorder()
	s.hPrinterSub(w, httptest.NewRequest("POST", "/api/printers/p1/muc", strings.NewReader(`{"ban":17000}`)), &Account{Role: "tech"})
	if w.Code != 200 {
		t.Fatalf("khai hộp mực hỏng: %d %s", w.Code, w.Body.String())
	}
	if s.st.PrMuc[prModelID("RICOH MP 3555")] != 17000 {
		t.Errorf("không lưu được: %v", s.st.PrMuc)
	}
	// Tài khoản chỉ xem không được sửa.
	w2 := httptest.NewRecorder()
	s.hPrinterSub(w2, httptest.NewRequest("POST", "/api/printers/p1/muc", strings.NewReader(`{"ban":1}`)), &Account{Role: "view"})
	if w2.Code != 403 {
		t.Errorf("tài khoản chỉ xem vẫn sửa được: %d", w2.Code)
	}
	// 0 = bỏ khai.
	w3 := httptest.NewRecorder()
	s.hPrinterSub(w3, httptest.NewRequest("POST", "/api/printers/p1/muc", strings.NewReader(`{"ban":0}`)), &Account{Role: "super"})
	if _, co := s.st.PrMuc[prModelID("RICOH MP 3555")]; co {
		t.Error("gửi 0 mà không bỏ khai")
	}
}

func TestTuDoChiNhungDaiDaCoMayIn(t *testing.T) {
	s, err := NewServer(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	defer s.db.Close()
	s.st.Devices = []*NetDev{
		{ID: "p1", Kind: "printer", IP: "172.20.40.242"},
		{ID: "c1", Kind: "camera", IP: "172.20.11.230"},
	}
	s.st.Machines = []*Machine{{ID: "m1", IP: "172.20.40.7"}}
	dai, dung := s.prDaiCoMayIn()
	if len(dai) != 1 || !dai["172.20.40."] {
		t.Errorf("dải cần dò sai: %v", dai)
	}
	if dai["172.20.11."] {
		t.Error("dải chỉ có camera mà cũng đem đi dò máy in")
	}
	// IP của máy đã cài agent và của thiết bị đã khai đều phải bị bỏ qua, khỏi thêm trùng.
	if !dung["172.20.40.242"] || !dung["172.20.40.7"] || !dung["172.20.11.230"] {
		t.Errorf("thiếu IP đã dùng: %v", dung)
	}
}

func TestLaMucBoQuaHopThai(t *testing.T) {
	for _, x := range []struct {
		ten string
		muc bool
	}{
		{"Black Toner Cartridge", true},
		{"Toner", true},
		{"Waste Toner", false},
		{"Waste Toner Bottle", false},
		{"Fuser Assembly", false},
		{"Black Drum Cartridge", true}, // trống vẫn là thứ hết thì phải thay, cứ tính
	} {
		if laMuc(x.ten) != x.muc {
			t.Errorf("%q: muốn %v", x.ten, x.muc)
		}
	}
}
