package main

import (
	"os"
	"strings"
	"testing"
)

// Đổi ngôn ngữ phải tải lại trang; route chỉ nằm trong bộ nhớ nên trước đây người dùng
// đang ở Cảnh báo đổi ngôn ngữ xong bị quăng về Tổng quan.
func TestDoiNgonNguGiuNguyenTrangDangXem(t *testing.T) {
	js, err := os.ReadFile("web/app.js")
	if err != nil {
		t.Fatal(err)
	}
	i18n, err := os.ReadFile("web/i18n.js")
	if err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(string(i18n), "sessionStorage.setItem('mam-route'") {
		t.Fatal("i18n.js: setLang không cất chỗ đang đứng trước khi tải lại trang")
	}
	for _, can := range []string{
		"window.MAMROUTE = () => route;",
		"sessionStorage.getItem('mam-route')",
		"sessionStorage.removeItem('mam-route')", // dùng một lần rồi bỏ
		"if (VIEWS[o.view]) Object.assign(route, o)",
	} {
		if !strings.Contains(string(js), can) {
			t.Fatalf("app.js thiếu: %s", can)
		}
	}
}
