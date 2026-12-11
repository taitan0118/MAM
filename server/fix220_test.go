package main

import (
	"os"
	"strings"
	"testing"
)

// 1.1.127: "bật như không bật". Đại ca bật chặn web và chặn ứng dụng nhưng hai ô danh sách còn trống
// (chữ facebook.com / steam.exe trong ô chỉ là chữ gợi ý), server vẫn nhận và vẫn báo "Đã lưu chính sách".
// Agent nhận một chính sách rỗng nên không chặn gì — đo trên máy thật: hosts trống, DNS không đổi,
// facebook.com vẫn vào được. Giờ bật công tắc mà danh sách trống là bị từ chối, nói rõ còn thiếu gì.

func luu(t *testing.T, f *fixture, p map[string]interface{}) (int, string) {
	t.Helper()
	code, m, _ := f.super.do("PUT", "/api/policies", p, nil)
	msg, _ := m["error"].(string)
	return code, msg
}

func TestBatChanMaDanhSachTrongThiTuChoi(t *testing.T) {
	f := setup(t)
	base := map[string]interface{}{"group": "Tầng 2", "usb": false, "sitesOn": false, "sites": []string{},
		"appsOn": false, "apps": []string{}, "hoursOn": false, "from": "08:00", "to": "18:00"}
	cp := func(k string, v interface{}) map[string]interface{} {
		out := map[string]interface{}{}
		for a, b := range base {
			out[a] = b
		}
		out[k] = v
		return out
	}

	// bật chặn web, ô trang để trống
	code, msg := luu(t, f, cp("sitesOn", true))
	expect(t, code, 400, "bật chặn web mà không có tên miền")
	if !strings.Contains(msg, "chặn web") || !strings.Contains(msg, "tên miền") {
		t.Fatalf("lỗi phải nói rõ thiếu tên miền, nhận %q", msg)
	}

	// bật chặn ứng dụng, ô ứng dụng để trống
	code, msg = luu(t, f, cp("appsOn", true))
	expect(t, code, 400, "bật chặn ứng dụng mà không có tiến trình")
	if !strings.Contains(msg, "chặn ứng dụng") {
		t.Fatalf("lỗi phải nói rõ thiếu tên ứng dụng, nhận %q", msg)
	}

	// dòng toàn khoảng trắng cũng là trống: cleanList bỏ hết rồi mới tới chốt này
	code, _ = luu(t, f, map[string]interface{}{"group": "Tầng 2", "sitesOn": true, "sites": []string{"", "   "},
		"appsOn": false, "apps": []string{}, "hoursOn": false, "from": "08:00", "to": "18:00"})
	expect(t, code, 400, "danh sách chỉ có dòng trống")

	// không có gì được lưu sau ba lần bị từ chối
	if len(f.s.st.Policies) != 0 {
		t.Fatalf("chính sách bị từ chối không được lưu, đang có %d", len(f.s.st.Policies))
	}

	// có danh sách thật thì lưu bình thường
	code, msg = luu(t, f, map[string]interface{}{"group": "Tầng 2", "usb": true, "sitesOn": true, "sites": []string{"facebook.com"},
		"appsOn": true, "apps": []string{"steam.exe"}, "hoursOn": false, "from": "08:00", "to": "18:00"})
	expect(t, code, 200, "chính sách đủ danh sách: "+msg)

	// tắt công tắc thì danh sách trống vẫn hợp lệ (gỡ chính sách cũ)
	code, msg = luu(t, f, base)
	expect(t, code, 200, "tắt hết, danh sách trống: "+msg)
}

// Gốc của chuyện "bật như không bật": ô nhập hiện chữ mờ facebook.com/youtube.com trông y như
// đã nhập sẵn. Placeholder phải nói rõ ô đang trống, và mấy câu mới phải có bản dịch EN/ZH —
// i18n.js nay sửa tay, không sinh từ i18n-src nữa (xem CẢNH BÁO trong i18n-src/README.txt).
func TestOChinhSachNoiRoDangTrongVaCoBanDich(t *testing.T) {
	js, err := os.ReadFile("web/app.js")
	if err != nil {
		t.Fatal(err)
	}
	for _, s := range []string{"Ô đang trống. Mỗi dòng một tên miền", "Ô đang trống. Mỗi dòng một tên tiến trình"} {
		if !strings.Contains(string(js), s) {
			t.Errorf("app.js thiếu placeholder nói rõ ô trống: %q", s)
		}
	}
	for _, s := range []string{"placeholder: 'facebook.com\\nyoutube.com'", "placeholder: 'steam.exe\\nleague of legends.exe'"} {
		if strings.Contains(string(js), s) {
			t.Errorf("app.js còn placeholder cũ dễ đọc nhầm thành giá trị: %s", s)
		}
	}

	i18n, err := os.ReadFile("web/i18n.js")
	if err != nil {
		t.Fatal(err)
	}
	for _, s := range []string{
		"Chính sách này áp cho {0} máy trong nhóm.",
		"Ô đang trống. Mỗi dòng một tên miền, ví dụ: facebook.com",
		"Đã bật chặn web nhưng chưa nhập trang nào",
		"ngoài khoảng này máy bị đẩy về màn hình đăng nhập",
	} {
		// mỗi khóa phải có ở CẢ hai bảng EN và ZH
		if n := strings.Count(string(i18n), s); n < 2 {
			t.Errorf("i18n.js có %d lần %q, cần đủ cả EN và ZH", n, s)
		}
	}
	if strings.Contains(string(i18n), "ngoài khoảng này máy tự khóa") {
		t.Error("i18n.js còn khóa cũ 'ngoài khoảng này máy tự khóa', app.js đã đổi câu")
	}
}
