package main

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

// 1.1.143: phiên đăng nhập nằm trong mam.db, nâng cấp server xong không ai phải đăng nhập lại.

func TestPhienSongQuaLanKhoiDongLai(t *testing.T) {
	dir := t.TempDir()
	s, err := NewServer(dir)
	if err != nil {
		t.Fatal(err)
	}
	s.st.Accounts = []*Account{{ID: "a1", User: "sep", Role: "super"}}
	w := httptest.NewRecorder()
	s.newSession(w, "a1")
	var ck *http.Cookie
	for _, c := range w.Result().Cookies() {
		if c.Name == "mam_sess" {
			ck = c
		}
	}
	if ck == nil || ck.Value == "" {
		t.Fatal("không đặt được cookie phiên")
	}
	s.mu.Lock()
	s.save()
	s.mu.Unlock()
	s.db.Close()

	// Server mới, cùng thư mục dữ liệu — y như vừa nâng cấp xong.
	s2, err := NewServer(dir)
	if err != nil {
		t.Fatal(err)
	}
	defer s2.db.Close()
	r := httptest.NewRequest("GET", "/api/me", nil)
	r.AddCookie(ck)
	me := s2.whoami(r)
	if me == nil {
		t.Fatal("khởi động lại là mất phiên — phải đăng nhập lại")
	}
	if me.User != "sep" {
		t.Errorf("nhận nhầm tài khoản: %q", me.User)
	}
	// Cookie sai thì không được vào.
	r2 := httptest.NewRequest("GET", "/api/me", nil)
	r2.AddCookie(&http.Cookie{Name: "mam_sess", Value: ck.Value + "x"})
	if s2.whoami(r2) != nil {
		t.Error("token sai mà vẫn vào được")
	}
}

func TestKhongLuuTokenPhienThanhChuThat(t *testing.T) {
	dir := t.TempDir()
	s, err := NewServer(dir)
	if err != nil {
		t.Fatal(err)
	}
	defer s.db.Close()
	s.st.Accounts = []*Account{{ID: "a1", User: "sep", Role: "super"}}
	w := httptest.NewRecorder()
	s.newSession(w, "a1")
	tok := w.Result().Cookies()[0].Value
	// Bản sao lưu và mam.db đi ra ngoài máy chủ thường xuyên; token nằm trong đó là lọt quyền đăng nhập.
	for k := range s.st.Sessions {
		if strings.Contains(k, tok) {
			t.Fatal("token phiên bị lưu nguyên văn, phải lưu băm")
		}
	}
	if s.st.Sessions[bamTok(tok)] == nil {
		t.Error("không tra được phiên bằng băm của token")
	}
}
