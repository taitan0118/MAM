package main

import (
	"os"
	"strings"
	"testing"
)

// Win 11 mặc định dùng Windows Terminal: HWND mà GetConsoleWindow trả về là console giả của ConPTY,
// ẩn nó không tác dụng nên máy Win 11 cứ vài phút lại thấy một ô đen. Phải FreeConsole.
func TestTienTrinhUIKhongDeLaiCuaSoDen(t *testing.T) {
	b, err := os.ReadFile("ui_windows.go")
	if err != nil {
		t.Fatal(err)
	}
	src := string(b)
	if !strings.Contains(src, `k32.NewProc("FreeConsole").Call()`) {
		t.Fatal("ui_windows.go: hideConsole phải gọi FreeConsole")
	}
	if strings.Contains(src, `NewProc("GetConsoleWindow")`) || strings.Contains(src, `NewProc("ShowWindow")`) {
		t.Fatal("đừng ẩn bằng ShowWindow(GetConsoleWindow()): Windows Terminal không nghe, mà chạy tay thì ẩn nhầm cửa sổ của kỹ thuật viên")
	}
	if !strings.Contains(src, "func runUI(args []string) {\n\thideConsole()") &&
		!strings.Contains(src, "func runUI(args []string) {\r\n\thideConsole()") {
		t.Fatal("hideConsole phải là việc đầu tiên của runUI, gọi trễ là kịp chớp cửa sổ")
	}
}
