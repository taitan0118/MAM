package main

import (
	"encoding/json"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
)

// 1.1.136: bấm tiêu đề cột để sắp xếp bảng máy in, và biểu đồ số bản in lọc được theo hãng.

func TestHangMayCatTuDauModel(t *testing.T) {
	// Console gom ô chọn hãng bằng từ đầu tiên của model (prnHang trong app.js). Server phải cắt y
	// hệt, không thì người ta chọn "RICOH" mà biểu đồ ra số của hãng khác hoặc trống trơn.
	for _, c := range []struct{ model, hang string }{
		{"RICOH MP 3555", "RICOH"},
		{"Brother HL-L2360D series", "Brother"},
		{"  FUJI XEROX DocuCentre-IV 3065 ", "FUJI"},
		{"", ""},
	} {
		if got := hangMay(&NetDev{Pr: &PrinterInfo{Model: c.model}}); got != c.hang {
			t.Errorf("model %q ra hãng %q, phải là %q", c.model, got, c.hang)
		}
	}
	// máy chưa đọc được gì thì không có hãng, và không được làm sập handler
	if got := hangMay(&NetDev{}); got != "" {
		t.Errorf("máy chưa có thông tin phải ra rỗng, ra %q", got)
	}
}

func TestBieuDoBoQuaMayKhacHang(t *testing.T) {
	s, err := NewServer(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	defer s.db.Close()
	s.st.Devices = []*NetDev{
		{ID: "a", Kind: "printer", IP: "10.0.0.1", Pr: &PrinterInfo{Model: "RICOH MP 3555"}},
		{ID: "b", Kind: "printer", IP: "10.0.0.2", Pr: &PrinterInfo{Model: "Brother HL-L2360D series"}},
		{ID: "c", Kind: "camera", IP: "10.0.0.3"},
	}
	w := httptest.NewRecorder()
	s.hPrinters(w, httptest.NewRequest("GET", "/api/printers?hang=Brother", nil), &Account{Role: "super"})
	if w.Code != 200 {
		t.Fatalf("mã %d", w.Code)
	}
	var r struct {
		List []map[string]interface{} `json:"list"`
	}
	if err := json.Unmarshal(w.Body.Bytes(), &r); err != nil {
		t.Fatal(err)
	}
	// Danh sách máy vẫn phải trả ĐỦ cả hai máy in: ô chọn hãng dựng từ danh sách này, lọc luôn ở đây
	// thì chọn xong một hãng là mất hết mấy hãng kia, không quay lại được.
	if len(r.List) != 2 {
		t.Errorf("danh sách phải còn đủ 2 máy in (camera không tính), ra %d", len(r.List))
	}
}

func TestConsoleSapXepDuocTheoCot(t *testing.T) {
	js, err := os.ReadFile("web/app.js")
	if err != nil {
		t.Fatal(err)
	}
	s := string(js)
	// Tám cột đều sắp được, không phải mỗi tên máy
	for _, k := range []string{"name:", "model:", "ip:", "counter:", "kyBan:", "conBan:", "muc:", "tt:"} {
		i := strings.Index(s, "const PRNSX")
		if i < 0 {
			t.Fatal("không thấy PRNSX")
		}
		if !strings.Contains(s[i:i+1400], k) {
			t.Errorf("PRNSX thiếu cột %q", k)
		}
	}
	for _, k := range []string{"prnSapXep(hien)", "prnTh('counter'", "&hang=", "padStart(3"} {
		if !strings.Contains(s, k) {
			t.Errorf("app.js thiếu %q", k)
		}
	}
	i18n, err := os.ReadFile("web/i18n.js")
	if err != nil {
		t.Fatal(err)
	}
	for _, k := range []string{"hãng {0}", "Bấm để sắp xếp theo cột này"} {
		if strings.Count(string(i18n), `"`+k+`":`) != 2 {
			t.Errorf("i18n.js phải có %q ở cả bản Anh lẫn Trung", k)
		}
	}
	css, err := os.ReadFile("web/style.css")
	if err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(string(css), ".thsx") {
		t.Error("style.css thiếu kiểu cho tiêu đề bấm được")
	}
}
