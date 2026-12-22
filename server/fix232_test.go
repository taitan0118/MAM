package main

import (
	"os"
	"strings"
	"testing"
)

// 1.1.137: bộ chọn khoảng ngày — xem được tháng trước, không tắt oan mấy ngày cuối tháng.

func TestBoChonNgayKhongTatOan(t *testing.T) {
	js, err := os.ReadFile("web/app.js")
	if err != nil {
		t.Fatal(err)
	}
	s := string(js)
	i := strings.Index(s, "function rangePicker")
	if i < 0 {
		t.Fatal("không thấy rangePicker")
	}
	than := s[i : i+4200]

	// Mốc "Tháng trước": trước đây muốn xem tháng trước phải bấm mũi tên rồi tự quét hai đầu khoảng.
	if !strings.Contains(than, "'Tháng trước', dauThg(-1), cuoiThg(-1)") {
		t.Error("thiếu mốc Tháng trước")
	}
	// Nút sang tháng sau phải TẮT khi tháng kế đã vượt mốc, chứ không để bấm sang một lưới xám hết.
	if !strings.Contains(than, "nav(1, 'Tháng sau', 'M9 5l7 7-7 7', !!opts.max") {
		t.Error("nút Tháng sau không tắt khi hết phạm vi")
	}
	// Mở lại popup phải quay về đúng khoảng đang áp dụng. Trước đây s/e/picking giữ nguyên sau khi
	// bấm dở một ngày rồi đóng ngang, nên lần mở sau lịch hiện một khoảng khác hẳn chữ trên nút.
	j := strings.Index(than, "function open()")
	if j < 0 {
		t.Fatal("không thấy open()")
	}
	if !strings.Contains(than[j:j+320], "picking = false") {
		t.Error("open() phải đặt lại khoảng đang chọn")
	}
}

func TestMayInChonDuocHetThangNay(t *testing.T) {
	js, err := os.ReadFile("web/app.js")
	if err != nil {
		t.Fatal(err)
	}
	s := string(js)
	// Chọn "01/12 → 31/12" là chuyện thường; cắt ngang ở hôm nay làm mấy ngày cuối tháng bị tắt.
	if !strings.Contains(s, "max: prnCuoiThang()") {
		t.Error("bộ chọn ngày máy in vẫn cắt ngang ở hôm nay")
	}
	if strings.Contains(s, "max: prnISO(new Date())") {
		t.Error("còn sót mốc cũ cắt ở hôm nay")
	}
	css, err := os.ReadFile("web/style.css")
	if err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(string(css), ".rp-nav:disabled") {
		t.Error("style.css thiếu kiểu cho nút chuyển tháng đã tắt")
	}
}
