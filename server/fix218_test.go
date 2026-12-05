package main

import (
	"strings"
	"sync"
	"testing"
)

// Khóa lại "gói chống sập và rào quyền" (1.1.125). Ba chỗ này trước đó KHÔNG có test nào.

// Gộp hai nhánh ghi chú vào ghiChuMay rồi thì phần rào quyền phải y như cũ:
// Chỉ xem bị chặn, tech ngoài phạm vi nhóm bị chặn, quá dài bị chặn, tech trong nhóm ghi được.
func TestGhiChuMayRaoQuyen(t *testing.T) {
	f := setup(t)
	for _, ch := range []struct {
		duong string
		max   int
	}{{"remote-note", 200}, {"license-note", 2000}} {
		p1, p2 := "/api/machines/"+f.m1+"/"+ch.duong, "/api/machines/"+f.m2+"/"+ch.duong

		code, _, _ := f.view.do("PUT", p1, map[string]string{"note": "x"}, nil)
		expect(t, code, 403, ch.duong+": tài khoản Chỉ xem phải bị chặn")

		// m2 thuộc nhóm Kho, phúc chỉ có phạm vi Tầng 2
		code, _, _ = f.tech.do("PUT", p2, map[string]string{"note": "x"}, nil)
		expect(t, code, 403, ch.duong+": tech ngoài phạm vi nhóm phải bị chặn")

		code, _, _ = f.tech.do("PUT", p1, map[string]string{"note": strings.Repeat("a", ch.max+1)}, nil)
		expect(t, code, 400, ch.duong+": quá giới hạn ký tự phải bị chặn")

		code, _, _ = f.tech.do("PUT", "/api/machines/khongcomay/"+ch.duong, map[string]string{"note": "x"}, nil)
		expect(t, code, 404, ch.duong+": máy không có phải trả 404")

		code, _, _ = f.tech.do("PUT", p1, map[string]string{"note": " ghi chú thử "}, nil)
		expect(t, code, 200, ch.duong+": tech trong nhóm phải ghi được")
	}
	// ghi đúng trường, và đã TrimSpace
	f.s.mu.RLock()
	m := f.s.machineByID(f.m1)
	rn, ln := m.RemoteNote, m.LicenseNote
	f.s.mu.RUnlock()
	if rn != "ghi chú thử" || ln != "ghi chú thử" {
		t.Fatalf("ghi sai trường hoặc chưa cắt khoảng trắng: remote=%q license=%q", rn, ln)
	}
}

// Bộ đếm sai mật khẩu: 5 lần sai là khóa, xoaSai là mở. Và đếm được khi nhiều lượt chạy song song —
// đây đúng là cái cũ làm sai (đọc con trỏ failRec trước khi nhả s.mu rồi dùng lại sau khi khóa lại).
func TestGhiSaiKhoaSauNamLan(t *testing.T) {
	f := setup(t)
	s, key := f.s, "thu|1.2.3.4"
	if s.dangKhoa(key) {
		t.Fatal("chưa sai lần nào mà đã khóa")
	}
	for i := 1; i <= 4; i++ {
		if left := s.ghiSai(key); left != 5-i {
			t.Fatalf("lần sai %d: còn %d lần, phải là %d", i, left, 5-i)
		}
		if s.dangKhoa(key) {
			t.Fatalf("mới sai %d lần đã khóa", i)
		}
	}
	if left := s.ghiSai(key); left != 0 {
		t.Fatalf("lần sai thứ 5 phải báo còn 0 lần, nhận %d", left)
	}
	if !s.dangKhoa(key) {
		t.Fatal("sai 5 lần phải bị khóa")
	}
	s.xoaSai(key)
	if s.dangKhoa(key) {
		t.Fatal("xoaSai rồi vẫn còn khóa")
	}

	// 20 lượt song song: không được mất lần đếm nào, nên phải khóa.
	var wg sync.WaitGroup
	for i := 0; i < 20; i++ {
		wg.Add(1)
		go func() { defer wg.Done(); s.ghiSai("song-song|1.2.3.4") }()
	}
	wg.Wait()
	if !s.dangKhoa("song-song|1.2.3.4") {
		t.Fatal("20 lượt sai song song mà không khóa: bộ đếm mất lần")
	}
}

// banPanic phải chặn panic lại trong goroutine đó. Không có nó thì một panic ở watchdog/devLoop là
// chết cả tiến trình server, mọi máy báo offline tới khi tác vụ Windows bật lại (tới 1 phút).
func TestBanPanicKhongGietTienTrinh(t *testing.T) {
	xong := make(chan bool, 1)
	go an("test", func() {
		defer func() { xong <- true }() // chạy trước banPanic, nên vẫn báo về dù đang panic
		panic("sập thử")
	})
	if !<-xong {
		t.Fatal("goroutine không chạy")
	}
	// tới được đây nghĩa là panic đã bị banPanic chặn; không chặn thì tiến trình test đã chết.
}
