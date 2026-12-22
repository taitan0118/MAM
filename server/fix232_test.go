package main

import (
	"os"
	"strings"
	"testing"
)

// 1.1.139: bộ chọn khoảng ngày — xem được tháng trước, và KHÔNG tắt ngày nào nữa.

func TestBoChonNgayKhongTatGiHet(t *testing.T) {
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
	// Không còn mốc chặn: ngày nào cũng chọn được, tháng nào cũng đi tới được. Chặn ngày tương lai chỉ
	// tổ làm người dùng tưởng hỏng — chọn "01/12 → 31/12" là chuyện thường, ngày chưa tới thì không
	// có số chứ không phải lỗi.
	if strings.Contains(s, "opts.max") {
		t.Error("vẫn còn mốc chặn ngày trong bộ chọn")
	}
	if strings.Contains(than, "disabled:") {
		t.Error("bộ chọn ngày không được tắt nút nào")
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
