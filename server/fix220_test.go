package main

import (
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
