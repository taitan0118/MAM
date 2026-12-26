package main

import (
	"encoding/json"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
	"time"
)

// 1.1.140: trang "Máy in nhiều nhất" — xếp hạng theo số bản in ra trong kỳ.

func TestPcXuTheoNgayDoDuoc(t *testing.T) {
	s, err := NewServer(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	defer s.db.Close()
	s.st.PCount = map[string][][3]int64{}
	to := time.Now()
	from := to.AddDate(0, 0, -7)
	// Một mốc ngoài khoảng, ba mốc trong: đường chỉ gồm ba ngày đo được, không chèn 0 cho ngày máy tắt.
	s.st.PCount["m1"] = [][3]int64{
		{dauNgay(from) - 3600, 50, 90},
		{dauNgay(from) + 60, 100, 110},
		{dauNgay(from.AddDate(0, 0, 2)) + 60, 110, 115},
		{dauNgay(from.AddDate(0, 0, 4)) + 60, 200, 230},
		{to.Unix() - 60, 230, 231}, // hôm nay: ngày chưa hết, không được lên đường
	}
	// Máy khác có mốc mọi ngày: server chạy suốt, mấy ngày trống của m1 là máy tắt chứ không phải server tắt.
	for k := -1; k <= 7; k++ {
		s.st.PCount["m2"] = append(s.st.PCount["m2"], [3]int64{dauNgay(from.AddDate(0, 0, k)) + 60, 0, 1})
	}
	xu := s.pcXu("m1", from, to, xuDiem)
	if len(xu) != 3 {
		t.Fatalf("muốn 3 ngày đo được, có %d: %v", len(xu), xu)
	}
	if xu[0] != 10 || xu[1] != 5 || xu[2] != 30 {
		t.Errorf("số bản từng ngày sai: %v", xu)
	}
	// Xin ít điểm hơn số ngày thì lấy những ngày gần đây nhất.
	if g := s.pcXu("m1", from, to, 2); len(g) != 2 || g[0] != 5 || g[1] != 30 {
		t.Errorf("cắt bớt ngày cũ sai: %v", g)
	}
	// Không xin thì không tính, khỏi tốn công cho màn danh sách.
	if _, co := s.printerView(&NetDev{ID: "m1"}, from, to, false)["xu"]; co {
		t.Error("không xin xu mà vẫn trả xu")
	}
}

func TestApiTraXuVaKyTruoc(t *testing.T) {
	s, err := NewServer(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	defer s.db.Close()
	s.st.PCount = map[string][][3]int64{}
	s.st.Devices = []*NetDev{{ID: "m1", Name: "Máy in Kho", IP: "172.20.40.17", Kind: "printer", Pr: &PrinterInfo{Model: "Brother HL-L2366DW"}}}
	now := time.Now()
	s.st.PCount["m1"] = [][3]int64{
		{dauNgay(now.AddDate(0, 0, -12)) + 60, 0, 40},   // kỳ trước
		{dauNgay(now.AddDate(0, 0, -3)) + 60, 100, 140}, // kỳ này
		{dauNgay(now.AddDate(0, 0, -2)) + 60, 140, 160}, // kỳ này, ngày sau
	}
	for k := -20; k <= 0; k++ { // máy khác đo được mọi ngày: server chạy suốt
		s.st.PCount["m2"] = append(s.st.PCount["m2"], [3]int64{dauNgay(now.AddDate(0, 0, k)) + 60, 0, 1})
	}
	from, to := now.AddDate(0, 0, -9), now
	w := httptest.NewRecorder()
	url := "/api/printers?xu=1&from=" + from.Format("2006-01-02") + "&to=" + to.Format("2006-01-02")
	s.hPrinters(w, httptest.NewRequest("GET", url, nil), &Account{Role: "super"})
	var r struct {
		List []map[string]interface{} `json:"list"`
	}
	if err = json.Unmarshal(w.Body.Bytes(), &r); err != nil {
		t.Fatal(err)
	}
	if len(r.List) != 1 {
		t.Fatalf("muốn 1 máy, có %d", len(r.List))
	}
	p := r.List[0]
	if p["kyBan"].(float64) != 60 {
		t.Errorf("kỳ này muốn 60, có %v", p["kyBan"])
	}
	if p["banTruoc"].(float64) != 40 {
		t.Errorf("kỳ trước muốn 40, có %v", p["banTruoc"])
	}
	if xu, ok := p["xu"].([]interface{}); !ok || len(xu) != 3 { // đường gồm cả kỳ trước
		t.Errorf("thiếu đường diễn biến: %v", p["xu"])
	}
}

func TestConsoleCoTrangMayInNhieuNhat(t *testing.T) {
	b, err := os.ReadFile("web/app.js")
	if err != nil {
		t.Fatal(err)
	}
	s := string(b)
	// Xếp hạng nằm ngay trong trang Máy in & máy photo, không còn mục menu riêng.
	for _, k := range []string{"function prnXepHang", "prnXepHang(hien, r)", "topXu", "topBD",
		"'/api/printers?xu=1", "banTruoc", "p.kyNgay && p.kyBan > 0", "r.tuNgay && r.tuNgay > PRN.from"} {
		if !strings.Contains(s, k) {
			t.Errorf("app.js thiếu %q", k)
		}
	}
	// Đã bỏ: mục menu riêng, và thẻ "In qua máy tính" đại ca không dùng.
	for _, k := range []string{"VIEWS.prntop", "'prntop',", "In qua máy tính", "/api/printers/qua"} {
		if strings.Contains(s, k) {
			t.Errorf("app.js còn %q, lẽ ra đã bỏ", k)
		}
	}
	// Đường diễn biến phải ẩn được ở màn hẹp, nên không được đặt display bằng style inline.
	if strings.Contains(s, "style: 'display:inline-flex', html: '<svg viewBox=\"0 0 ' + W") {
		t.Error("topXu còn display inline, màn hẹp không ẩn được")
	}
	c, err := os.ReadFile("web/style.css")
	if err != nil {
		t.Fatal(err)
	}
	for _, k := range []string{".tprow{", ".tbar>b{", ".tbar>i{", ".tpxu{"} {
		if !strings.Contains(string(c), k) {
			t.Errorf("style.css thiếu %q", k)
		}
	}
	i, err := os.ReadFile("web/i18n.js")
	if err != nil {
		t.Fatal(err)
	}
	for _, k := range []string{"\"Máy in nhiều nhất\":", "\"So kỳ trước\":", "\"TB/ngày\":"} {
		if n := strings.Count(string(i), k); n != 2 {
			t.Errorf("i18n.js có %d chỗ %q, muốn 2 (en và zh)", n, k)
		}
	}
}

func TestApiNoiMocDoSomNhat(t *testing.T) {
	s, err := NewServer(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	defer s.db.Close()
	if got := s.pcMocDau(); got != "" {
		t.Errorf("chưa đo máy nào mà ra %q", got)
	}
	s.st.PCount = map[string][][3]int64{
		"a": {{dauNgay(time.Date(2026, 12, 19, 9, 0, 0, 0, time.Local)), 0, 10}},
		"b": {{dauNgay(time.Date(2026, 12, 21, 9, 0, 0, 0, time.Local)), 0, 10}},
	}
	if got := s.pcMocDau(); got != "2026-12-19" {
		t.Errorf("mốc sớm nhất muốn 2026-12-19, có %q", got)
	}
}

// Ngày không máy nào có mốc là server tắt: ngày trước bị cụt, ngày sau ôm số của quãng tắt — cả hai
// không được lên đường. Thang vẽ của Console bắt đầu từ 0.
func TestPcXuBoNgaySatQuangServerTat(t *testing.T) {
	s, err := NewServer(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	defer s.db.Close()
	to := time.Now()
	from := to.AddDate(0, 0, -6)
	s.st.PCount = map[string][][3]int64{}
	for k := -1; k <= 6; k++ {
		if k == 3 { // ngày thứ ba: server tắt cả ngày
			continue
		}
		s.st.PCount["m1"] = append(s.st.PCount["m1"], [3]int64{dauNgay(from.AddDate(0, 0, k)) + 60, int64(k * 100), int64(k*100 + 10 + k)})
	}
	xu := s.pcXu("m1", from, to, xuDiem)
	// còn ngày 0, 1, 5 (2 cụt, 4 ôm số, 6 là hôm nay)
	if len(xu) != 3 || xu[0] != 10 || xu[1] != 11 || xu[2] != 15 {
		t.Fatalf("muốn [10 11 15], có %v", xu)
	}
	js, _ := os.ReadFile("web/app.js")
	if !strings.Contains(string(js), "x / hi * (H - 4)") {
		t.Error("đường diễn biến phải vẽ thang từ 0")
	}
}

func TestNhoModelMayIn(t *testing.T) {
	s, err := NewServer(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	defer s.db.Close()
	d := &NetDev{ID: "p1", IP: "10.0.0.9", Kind: "printer", Model: "Brother HL-L2360D series"}
	v := s.printerView(d, time.Now().AddDate(0, 0, -1), time.Now(), false)
	if v["model"] != d.Model || v["mid"] == nil {
		t.Fatalf("SNMP chưa trả lời mà mất model/ảnh: %v %v", v["model"], v["mid"])
	}
}
