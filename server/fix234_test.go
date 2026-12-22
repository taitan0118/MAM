package main

import (
	"net/http/httptest"
	"os"
	"strings"
	"testing"
	"time"
)

// 1.1.141: không mất bản in qua đêm; Console tự tải lại khi server đổi bản.

func TestPcMarkNoiTiepQuaNgay(t *testing.T) {
	s, err := NewServer(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	defer s.db.Close()
	hqua := time.Now().AddDate(0, 0, -1)
	nay := time.Now()
	s.pcMark("m1", 1000, hqua) // lượt đo cuối hôm qua
	// Máy tắt lúc về, sáng bật lên in 50 bản rồi mới tới lượt đo đầu tiên của hôm nay.
	s.pcMark("m1", 1050, nay)
	ban, ngay := s.pcDaIn("m1", nay, nay.AddDate(0, 0, 1))
	if ban != 50 {
		t.Errorf("hôm nay muốn 50 bản, có %d — bản in trước lượt đo đầu ngày bị mất", ban)
	}
	if ngay != 1 {
		t.Errorf("muốn 1 ngày đo được, có %d", ngay)
	}
	// Bộ đếm tụt (máy bị đặt lại) thì không được nối, hiệu sẽ ra âm.
	s.pcMark("m1", 5, nay.AddDate(0, 0, 1))
	if b, _ := s.pcDaIn("m1", nay.AddDate(0, 0, 1), nay.AddDate(0, 0, 2)); b != 0 {
		t.Errorf("sau khi bộ đếm tụt muốn 0, có %d", b)
	}
}

func TestPhanHoiKemBanVaTrangChuKhongCache(t *testing.T) {
	s, err := NewServer(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	defer s.db.Close()
	h := s.routes()
	w := httptest.NewRecorder()
	h.ServeHTTP(w, httptest.NewRequest("GET", "/", nil))
	if got := w.Header().Get("X-MAM-Ver"); got != Version {
		t.Errorf("X-MAM-Ver muốn %q, có %q", Version, got)
	}
	if got := w.Header().Get("Cache-Control"); got != "no-store" {
		t.Errorf("trang chủ muốn no-store, có %q", got)
	}
	w2 := httptest.NewRecorder()
	h.ServeHTTP(w2, httptest.NewRequest("GET", "/api/me", nil))
	if got := w2.Header().Get("X-MAM-Ver"); got != Version {
		t.Errorf("phản hồi API thiếu X-MAM-Ver, có %q", got)
	}
}

func TestConsoleTuTaiLaiKhiLechBan(t *testing.T) {
	b, err := os.ReadFile("web/app.js")
	if err != nil {
		t.Fatal(err)
	}
	s := string(b)
	for _, k := range []string{"const MYVER =", "function verCheck(r)", "X-MAM-Ver", "verCheck(r);",
		"sessionStorage.setItem('mam-route'", "location.reload()"} {
		if !strings.Contains(s, k) {
			t.Errorf("app.js thiếu %q", k)
		}
	}
	// Chốt một-lần-một-bản: thiếu nó thì trang quay vòng tải lại mãi.
	if !strings.Contains(s, "sessionStorage.getItem('mam-ver-' + sv)") {
		t.Error("thiếu chốt chống tải lại vòng tròn")
	}
}
