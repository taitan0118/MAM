package main

import (
	"os"
	"strings"
	"testing"
)

// Công ty đang có 2 máy Windows 10 Home (CHI, DESKTOP-A1R9360, đọc từ mam.db ngày 14/12/2026).
// "Giờ được dùng máy" trước đây chạy tsdiscon.exe — file này KHÔNG có trên Home — rồi vứt luôn kết quả,
// nên ở hai máy đó Console báo áp chính sách thành công mà máy không hề khóa và không ai biết.
// Lệnh khóa không chạy thử được trong test (nó đẩy người đang ngồi máy về màn hình đăng nhập),
// nên kiểm bằng mã nguồn, giống fix213/fix214/fix220.
func TestKhoaMayKhongCanTsdisconVaKeuKhiHong(t *testing.T) {
	mw, err := os.ReadFile("metrics_windows.go")
	if err != nil {
		t.Fatal(err)
	}
	m := string(mw)

	// Phải gọi thẳng API trong wtsapi32.dll: DLL này có trên mọi bản Windows, kể cả Home.
	if !strings.Contains(m, `wts.NewProc("WTSDisconnectSession")`) {
		t.Error("không nạp WTSDisconnectSession: khóa máy lại phụ thuộc exe ngoài")
	}
	// Không được chạy lại tsdiscon.exe. Trong lời chú thích thì được, nên bỏ các dòng chú thích ra.
	for i, line := range strings.Split(m, "\n") {
		code := line
		if j := strings.Index(code, "//"); j >= 0 {
			code = code[:j]
		}
		if strings.Contains(code, "tsdiscon") {
			t.Errorf("dòng %d vẫn chạy tsdiscon.exe, máy Home sẽ không khóa được: %s", i+1, strings.TrimSpace(line))
		}
	}

	// Khóa hỏng thì phải ghi log, không được nuốt.
	ow, err := os.ReadFile("os_windows.go")
	if err != nil {
		t.Fatal(err)
	}
	o := string(ow)
	if strings.Contains(o, "\t\trunCommand(\"lock\", nil)\n") {
		t.Error("vẫn vứt kết quả khóa máy đi: máy không khóa được mà log im re")
	}
	if !strings.Contains(o, "không khóa được máy") {
		t.Error("thiếu dòng log khi khóa máy hỏng")
	}
}

// Console từng ghi thẳng "Windows Home không khóa được" dưới ô Giờ được dùng máy. Nay không còn đúng,
// và câu đó nằm trong cả ba thứ tiếng (khóa dịch chính là câu tiếng Việt) nên phải đổi đủ cả ba.
func TestConsoleKhongConNoiHomeKhongKhoaDuoc(t *testing.T) {
	for _, f := range []string{"../server/web/app.js", "../server/web/i18n.js"} {
		b, err := os.ReadFile(f)
		if err != nil {
			t.Fatal(err)
		}
		s := string(b)
		if strings.Contains(s, "Windows Home không khóa được") {
			t.Errorf("%s: vẫn nói Windows Home không khóa được", f)
		}
		if !strings.Contains(s, "kể cả Home") {
			t.Errorf("%s: thiếu câu nói rõ chạy được trên mọi bản Windows", f)
		}
	}
	// Bản dịch: câu mới phải có ở cả EN và ZH, không thì người dùng tiếng Anh / Trung thấy nguyên tiếng Việt.
	b, _ := os.ReadFile("../server/web/i18n.js")
	for _, want := range []string{"Home included", "包括家庭版"} {
		if !strings.Contains(string(b), want) {
			t.Errorf("i18n.js thiếu bản dịch %q", want)
		}
	}
}
