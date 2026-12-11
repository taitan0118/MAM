package main

import (
	"strings"
	"testing"
)

// 1.1.128: agent phải ghi log khi nhận chính sách. Hôm 10/12 em chứng minh được chặn web chạy thật
// nhưng phải vào tận máy dò registry và netsh bằng tay, vì agent chỉ ghi log lúc TẮT bộ lọc DNS.
// Cả phòng máy thì không dò tay được, nên mỗi lần chính sách đổi phải để lại một dòng.
func TestNhanChinhSachThiGhiLog(t *testing.T) {
	gio := func(f, to string) *Policy {
		p := &Policy{}
		p.Hours = &struct {
			From string `json:"from"`
			To   string `json:"to"`
		}{f, to}
		return p
	}
	for _, c := range []struct {
		ten  string
		p    *Policy
		muon []string
	}{
		{"không hạn chế", &Policy{}, []string{"không hạn chế gì"}},
		{"chỉ USB", &Policy{USB: true}, []string{"USB chặn"}},
		{"web và ứng dụng", &Policy{Sites: []string{"facebook.com", "youtube.com"}, Apps: []string{"steam.exe"}},
			[]string{"web chặn 2 trang", "facebook.com", "youtube.com", "ứng dụng chặn 1", "steam.exe"}},
		{"giờ dùng", gio("08:00", "18:00"), []string{"giờ được dùng 08:00-18:00"}},
	} {
		got := policyDesc(c.p)
		for _, m := range c.muon {
			if !strings.Contains(got, m) {
				t.Errorf("%s: %q thiếu %q", c.ten, got, m)
			}
		}
	}

	// danh sách dài không được làm log phình: chỉ ba cái đầu rồi "…"
	long := make([]string, 50)
	for i := range long {
		long[i] = "site" + string(rune('a'+i%26)) + ".com"
	}
	d := policyDesc(&Policy{Sites: long})
	if !strings.Contains(d, "web chặn 50 trang") || !strings.Contains(d, "…") {
		t.Errorf("danh sách dài: %q cần có số 50 và dấu …", d)
	}
	if n := strings.Count(d, ".com"); n != 3 {
		t.Errorf("danh sách dài: %q liệt kê %d tên miền, chỉ nên 3", d, n)
	}

	// chính sách y như cũ thì không ghi lại (agent nhận lại mỗi vài giây, không thì log ngập)
	policyLogged = ""
	p := &Policy{USB: true}
	logPolicy(p)
	first := policyLogged
	if first == "" {
		t.Fatal("lần đầu phải ghi log")
	}
	logPolicy(p)
	if policyLogged != first {
		t.Error("chính sách không đổi mà mốc log lại đổi")
	}
	logPolicy(&Policy{USB: false})
	if policyLogged == first {
		t.Error("chính sách đổi mà không ghi log lại")
	}
}
