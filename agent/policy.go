package main

import (
	"log"
	"strconv"
	"strings"
	"time"
)

// Policy: chính sách server gửi kèm mỗi lần báo cáo (luôn đầy đủ, rỗng nghĩa là không áp gì).
type Policy struct {
	USB   bool     `json:"usb"`
	Sites []string `json:"sites"`
	Apps  []string `json:"apps"`
	Hours *struct {
		From string `json:"from"`
		To   string `json:"to"`
	} `json:"hours"`
}

// inWindow: giờ hiện tại có nằm trong khung được dùng máy không (hỗ trợ khung qua nửa đêm).
func inWindow(now time.Time, from, to string) bool {
	m := func(s string) int {
		p := strings.Split(s, ":")
		if len(p) != 2 {
			return 0
		}
		h, _ := strconv.Atoi(p[0])
		mi, _ := strconv.Atoi(p[1])
		return h*60 + mi
	}
	cur, f, t := now.Hour()*60+now.Minute(), m(from), m(to)
	if f <= t {
		return cur >= f && cur < t
	}
	return cur >= f || cur < t
}

// Dòng log mỗi khi chính sách nhận được khác lần trước. Trước đây agent chỉ ghi log lúc TẮT bộ lọc
// DNS, bật thì im, nên muốn biết một máy đã nhận chính sách chưa thì phải vào tận máy đó dò registry
// và netsh bằng tay — không làm được với cả phòng máy. Dòng này lên luôn tab "Lỗi của máy" của Console.
var policyLogged string

func logPolicy(p *Policy) {
	if d := policyDesc(p); d != policyLogged {
		policyLogged = d
		log.Printf("nhận chính sách: %s", d)
	}
}

func policyDesc(p *Policy) string {
	var s []string
	if p.USB {
		s = append(s, "USB chặn")
	}
	if len(p.Sites) > 0 {
		s = append(s, "web chặn "+strconv.Itoa(len(p.Sites))+" trang ("+few(p.Sites)+")")
	}
	if len(p.Apps) > 0 {
		s = append(s, "ứng dụng chặn "+strconv.Itoa(len(p.Apps))+" ("+few(p.Apps)+")")
	}
	if p.Hours != nil {
		s = append(s, "giờ được dùng "+p.Hours.From+"-"+p.Hours.To)
	}
	if len(s) == 0 {
		return "không hạn chế gì"
	}
	return strings.Join(s, " · ")
}

// few: ba mục đầu, đủ để nhận ra chính sách nào mà không làm log phình với danh sách 100 dòng.
func few(xs []string) string {
	if len(xs) > 3 {
		return strings.Join(xs[:3], ", ") + ", …"
	}
	return strings.Join(xs, ", ")
}
