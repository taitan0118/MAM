package main

import (
	"bufio"
	"net"
	"os"
	"strings"
	"testing"
	"time"
)

// Trang in thử phải là ASCII thuần: máy in mặc định chạy bảng mã một byte, gửi UTF-8 vào là ra một
// tràng ký tự lạ. Và phải kết thúc bằng form feed, không thì máy giữ giấy lại trong bộ nhớ.
func TestTrangInThuToanASCII(t *testing.T) {
	d := &NetDev{Name: "Máy in & máy photo Kế toán", IP: "10.0.0.9",
		Pr: &PrinterInfo{Model: "Brother HL-L2360D series", Serial: "E73796"}}
	b := trangThu(d, "đạica")
	for i, c := range b {
		if c > 127 {
			t.Fatalf("byte %d không phải ASCII: %q", i, string(b[i:i+1]))
		}
	}
	s := string(b)
	if !strings.HasSuffix(s, "\f") {
		t.Error("trang thử phải kết thúc bằng form feed")
	}
	for _, can := range []string{"MAM", "May in", "10.0.0.9", "Brother HL-L2360D"} {
		if !strings.Contains(s, can) {
			t.Errorf("trang thử thiếu %q", can)
		}
	}
	if strings.Contains(s, "??") {
		t.Errorf("bỏ dấu ra toàn dấu hỏi: %q", s)
	}
}

func TestKhongDau(t *testing.T) {
	for _, c := range [][2]string{
		{"Kế toán", "Ke toan"}, {"Phòng Thiết kế", "Phong Thiet ke"}, {"Đội IT", "Doi IT"},
		{"HP LaserJet", "HP LaserJet"}, {"Xưởng 1", "Xuong 1"},
	} {
		if got := khongDau(c[0]); got != c[1] {
			t.Errorf("khongDau(%q) = %q, muốn %q", c[0], got, c[1])
		}
	}
}

// In thử gửi thật ra cổng in: dựng một cổng giả nghe ở 127.0.0.1 rồi xem có nhận đúng trang không.
func TestInThuGuiRaCongIn(t *testing.T) {
	ln, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	defer ln.Close()
	nhan := make(chan string, 1)
	go func() {
		c, err := ln.Accept()
		if err != nil {
			return
		}
		defer c.Close()
		c.SetReadDeadline(time.Now().Add(3 * time.Second))
		b := make([]byte, 4096)
		n, _ := bufio.NewReader(c).Read(b)
		nhan <- string(b[:n])
	}()
	cong := ln.Addr().(*net.TCPAddr).Port
	f := setup(t)
	f.s.mu.Lock()
	f.s.st.Devices = append(f.s.st.Devices, &NetDev{ID: "pr1", Name: "May in thu", IP: "127.0.0.1",
		Kind: "printer", Port: cong, Pr: &PrinterInfo{Model: "Brother HL-L2360D series"}})
	f.s.mu.Unlock()

	if code, _, _ := f.view.do("POST", "/api/printers/pr1/test", map[string]string{}, nil); code != 403 {
		t.Errorf("tài khoản chỉ xem in thử được (mã %d)", code)
	}
	if code, _, _ := f.super.do("POST", "/api/printers/pr1/test", map[string]string{}, nil); code != 200 {
		t.Fatalf("Super admin in thử không được (mã %d)", code)
	}
	select {
	case s := <-nhan:
		if !strings.Contains(s, "MAM") || !strings.Contains(s, "127.0.0.1") {
			t.Errorf("cổng in nhận được nội dung lạ: %q", s)
		}
	case <-time.After(3 * time.Second):
		t.Error("cổng in không nhận được gì")
	}
}

// Lịch sử lỗi chỉ ghi khi tập lỗi ĐỔI: 39 máy hỏi 3 phút một lượt, ghi mỗi lượt là hơn 18 nghìn
// dòng rác mỗi ngày.
func TestLichSuLoiChiGhiKhiDoi(t *testing.T) {
	s := &Server{}
	d := &NetDev{ID: "pr1", Kind: "printer"}
	at := time.Now()
	if s.ghiLoiMayIn(d, nil, at) {
		t.Error("máy chưa từng lỗi mà cũng ghi một dòng rỗng")
	}
	if !s.ghiLoiMayIn(d, []string{"Replace Drum"}, at) {
		t.Fatal("lỗi mới mà không ghi")
	}
	if s.ghiLoiMayIn(d, []string{"Replace Drum"}, at.Add(time.Minute)) {
		t.Error("lỗi y nguyên mà vẫn ghi thêm dòng")
	}
	if !s.ghiLoiMayIn(d, []string{"Replace Drum", "Toner Low"}, at.Add(2*time.Minute)) {
		t.Error("thêm một lỗi nữa mà không ghi")
	}
	if !s.ghiLoiMayIn(d, nil, at.Add(3*time.Minute)) {
		t.Error("hết lỗi mà không ghi")
	}
	if len(s.st.PrLog) != 3 {
		t.Errorf("phải có 3 mốc, có %d", len(s.st.PrLog))
	}
	// mốc của máy khác không được lẫn vào
	s.ghiLoiMayIn(&NetDev{ID: "pr2"}, []string{"No Paper"}, at)
	if l := s.loiCuoi("pr1"); len(l) != 0 {
		t.Errorf("mốc của máy khác lọt sang pr1: %v", l)
	}
}

// Biểu đồ phải tính theo bộ phận đang lọc, không thì ô lọc chỉ đổi cái bảng.
func TestBieuDoLocTheoBoPhan(t *testing.T) {
	f := setup(t)
	f.s.mu.Lock()
	f.s.st.Devices = append(f.s.st.Devices,
		&NetDev{ID: "pA", Kind: "printer", IP: "10.0.0.1", Groups: []string{"IT"}},
		&NetDev{ID: "pB", Kind: "printer", IP: "10.0.0.2", Groups: []string{"Thiết kế"}})
	f.s.mu.Unlock()
	code, out, _ := f.super.do("GET", "/api/printers?from=2026-12-01&to=2026-12-19&group=IT", nil, nil)
	if code != 200 {
		t.Fatalf("mã %d", code)
	}
	if l, _ := out["list"].([]interface{}); len(l) < 2 {
		t.Errorf("danh sách máy phải trả đủ để Console dựng ô chọn bộ phận, có %d", len(l))
	}
	if _, ok := out["cot"]; !ok {
		t.Error("thiếu cột biểu đồ")
	}
}

// Console: ảnh thay ô tick, ô lọc bộ phận, nút In thử, lịch sử lỗi.
func TestConsoleCoBoPhanVaInThu(t *testing.T) {
	app, err := os.ReadFile("web/app.js")
	if err != nil {
		t.Fatal(err)
	}
	a := string(app)
	for _, can := range []string{"const prnOTick = (p, on) =>", "prnOTick(p, on)", "const svgMayIn =",
		"PRN.nhom", "Tất cả bộ phận", "prnXepNhom(list)", "'&group=' + encodeURIComponent(PRN.nhom)",
		"function prnInThu(d)", "'/test', {}", "function prnLichSuLoi(id)", "'/loi'"} {
		if !strings.Contains(a, can) {
			t.Errorf("app.js thiếu %q", can)
		}
	}
	css, err := os.ReadFile("web/style.css")
	if err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(string(css), ".prn-pick") {
		t.Error("style.css thiếu kiểu .prn-pick")
	}
}
