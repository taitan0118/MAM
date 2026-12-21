package main

import (
	"os"
	"strings"
	"testing"
	"time"
)

// 1.1.135: bộ đếm theo việc, lịch sử thay vật tư, hỏi dày khi máy đang in.

func TestDangLamTheoBoDem(t *testing.T) {
	cu := map[string]int64{"in": 100, "photo": 50, "scan": 7, "fax": 2}
	if got := dangLam(cu, map[string]int64{"in": 100, "photo": 53, "scan": 7, "fax": 2}); got != "photo" {
		t.Errorf("photo tăng 3 bản phải ra \"photo\", ra %q", got)
	}
	if got := dangLam(cu, cu); got != "" {
		t.Errorf("không đổi gì thì phải im, ra %q", got)
	}
	// máy vừa in vừa scan trong cùng một lượt hỏi: nói cả hai chứ đừng chọn bừa một cái
	if got := dangLam(cu, map[string]int64{"in": 101, "photo": 50, "scan": 8, "fax": 2}); got != "in và scan" {
		t.Errorf("in + scan ra %q", got)
	}
	// bộ đếm TỤT (máy bị reset) không phải là đang làm việc
	if got := dangLam(cu, map[string]int64{"in": 1, "photo": 50, "scan": 7, "fax": 2}); got != "" {
		t.Errorf("bộ đếm tụt mà báo %q", got)
	}
	if dangLam(nil, cu) != "" || dangLam(cu, nil) != "" {
		t.Error("thiếu một vế thì phải trả rỗng")
	}
}

func TestReadViecChiHoiMayRicoh(t *testing.T) {
	// 192.0.2.1 là dải tài liệu, không có máy nào trả lời. Máy Brother phải trả nil NGAY mà không
	// hỏi mạng — hỏi là hàm treo đủ timeout, 23 máy Brother thành 23 lượt chờ vô ích mỗi phút.
	xong := make(chan bool, 1)
	go func() {
		xong <- readViec("192.0.2.1", "public", "Brother HL-L2360D series", 5*time.Second) == nil
	}()
	select {
	case ok := <-xong:
		if !ok {
			t.Error("máy Brother phải trả nil")
		}
	case <-time.After(time.Second):
		t.Error("máy không phải Ricoh mà vẫn đi hỏi SNMP")
	}
}

func TestGhiMocThayVatTu(t *testing.T) {
	cu := &PrinterInfo{Supplies: []PrinterSupply{{Name: "Drum Unit", Percent: 0}, {Name: "Toner", Percent: 35}}}
	moi := &PrinterInfo{Supplies: []PrinterSupply{{Name: "Drum Unit", Percent: 100}, {Name: "Toner", Percent: 33}}}
	ds := thayVatTu(cu, moi)
	if len(ds) != 1 || ds[0] != "Drum Unit" {
		t.Fatalf("0%% lên 100%% phải báo đúng Drum Unit, ra %v", ds)
	}
	// mực nhích vài phần trăm (máy lắc hộp, đo lại khi nguội) KHÔNG phải là thay mới
	nhich := &PrinterInfo{Supplies: []PrinterSupply{{Name: "Toner", Percent: 38}}}
	if ds := thayVatTu(&PrinterInfo{Supplies: []PrinterSupply{{Name: "Toner", Percent: 35}}}, nhich); len(ds) != 0 {
		t.Errorf("nhích 3%% mà báo thay: %v", ds)
	}
	if len(thayVatTu(nil, moi)) != 0 {
		t.Error("lượt đầu chưa có số cũ thì đừng báo thay")
	}
}

func TestMocThayKhongLamLoanLichSuLoi(t *testing.T) {
	s, err := NewServer(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	defer s.db.Close()
	d := &NetDev{ID: "d1", Kind: "printer"}
	at := time.Now()
	if !s.ghiLoiMayIn(d, []string{"Nặng: hết giấy"}, at) {
		t.Fatal("phải ghi mốc lỗi đầu")
	}
	if !s.ghiThayVatTu(d, &PrinterInfo{Supplies: []PrinterSupply{{Name: "Drum Unit", Percent: 2}}},
		&PrinterInfo{Supplies: []PrinterSupply{{Name: "Drum Unit", Percent: 99}}}, at.Add(time.Minute)) {
		t.Fatal("phải ghi mốc thay trống")
	}
	// Mốc thay vật tư không nói gì về lỗi. Nếu loiCuoi đọc nhầm nó thì máy đang hỏng sẽ bị coi là
	// hết lỗi, và lần hỏi sau lại ghi thêm một mốc lỗi y hệt.
	if cu := s.loiCuoi("d1"); len(cu) != 1 || cu[0] != "Nặng: hết giấy" {
		t.Fatalf("loiCuoi phải vẫn thấy lỗi cũ, ra %v", cu)
	}
	if s.ghiLoiMayIn(d, []string{"Nặng: hết giấy"}, at.Add(2*time.Minute)) {
		t.Error("lỗi y như cũ mà vẫn ghi thêm mốc")
	}
}

func TestConsoleHienBoDemTheoViec(t *testing.T) {
	js, err := os.ReadFile("web/app.js")
	if err != nil {
		t.Fatal(err)
	}
	for _, s := range []string{"prnViec", "Chia theo việc", "Photo tại máy", "p.lam", "e.thay"} {
		if !strings.Contains(string(js), s) {
			t.Errorf("app.js thiếu %q", s)
		}
	}
	i18n, err := os.ReadFile("web/i18n.js")
	if err != nil {
		t.Fatal(err)
	}
	for _, s := range []string{"Chia theo việc", "Đã thay {0}", "Lịch sử lỗi và thay mực, thay trống"} {
		if strings.Count(string(i18n), `"`+s+`":`) != 2 {
			t.Errorf("i18n.js phải có %q ở cả bản Anh lẫn Trung", s)
		}
	}
}

func TestTrangThaiNoiRoDangLamGi(t *testing.T) {
	js, err := os.ReadFile("web/app.js")
	if err != nil {
		t.Fatal(err)
	}
	s := string(js)
	// Cột tình trạng phải ghép được "Đang photo" / "Vừa scan xong", không chỉ "Đang rảnh"
	for _, k := range []string{"prnLamGi", "Đang {0}", "Vừa {0} xong"} {
		if !strings.Contains(s, k) {
			t.Errorf("app.js thiếu %q", k)
		}
	}
	// Lỗi không được nuốt mất trạng thái: trước đây prAlerts đứng trước nên máy có lỗi thì không
	// bao giờ thấy nó đang in hay đang photo.
	i := strings.Index(s, "const prnTT")
	if i < 0 {
		t.Fatal("không thấy prnTT")
	}
	than := s[i : i+700]
	if strings.Index(than, "prnLamGi") > strings.Index(than, "prAlerts") {
		t.Error("viên trạng thái phải đứng trước viên lỗi, không thì lỗi lại đè mất")
	}
}

func TestViecVuaLamNguoiDanRoiThoi(t *testing.T) {
	// Photo lúc 8 giờ sáng mà 5 giờ chiều Console vẫn ghi "vừa photo" là nói láo.
	if lamNguoi > 15*time.Minute {
		t.Errorf("hạn %v dài quá", lamNguoi)
	}
	p := &PrinterInfo{Lam: "photo", LamLuc: time.Now().Add(-time.Hour)}
	if time.Since(p.LamLuc) < lamNguoi {
		t.Error("việc làm từ một tiếng trước phải coi là nguội")
	}
}
