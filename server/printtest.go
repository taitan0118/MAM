package main

// In thử: gửi thẳng một trang chữ vào cổng in 9100 (raw / JetDirect) của máy in. Không cần driver,
// không qua máy tính nào — đúng đường MAM vẫn dùng để dò ra máy in, nên máy nào dò ra được thì in
// thử được. Máy in nhãn (SATO, Zebra…) nói ngôn ngữ riêng, gửi chữ thường vào là nó nhả tem rác:
// Console phải hỏi người dùng trước khi bấm.

import (
	"encoding/json"
	"fmt"
	"io"
	"net"
	"net/http"
	"strings"
	"time"
	"unicode"
)

// prPort: cổng in của thiết bị. 9100 là cổng chuẩn; máy nào khai cổng khác thì theo cái đã khai.
const prPort = 9100

// khongDau bỏ dấu tiếng Việt và mọi ký tự ngoài ASCII. Máy in mặc định chạy bảng mã một byte, gửi
// UTF-8 vào là ra một tràng ký tự lạ — thà in "May in" còn hơn in rác.
func khongDau(s string) string {
	var b strings.Builder
	for _, r := range s {
		switch {
		case r < 128:
			b.WriteRune(r)
		case unicode.Is(unicode.Latin, r):
			b.WriteString(boDauMot(r))
		default:
			b.WriteByte('?')
		}
	}
	return b.String()
}

var dauBang = map[string]string{
	"aàáạảãâầấậẩẫăằắặẳẵ": "a", "eèéẹẻẽêềếệểễ": "e", "iìíịỉĩ": "i",
	"oòóọỏõôồốộổỗơờớợởỡ": "o", "uùúụủũưừứựửữ": "u", "yỳýỵỷỹ": "y", "dđ": "d",
}

func boDauMot(r rune) string {
	low := unicode.ToLower(r)
	for k, v := range dauBang {
		if strings.ContainsRune(k, low) {
			if unicode.IsUpper(r) {
				return strings.ToUpper(v)
			}
			return v
		}
	}
	return "?"
}

// trangThu: nội dung trang in thử. Chữ thuần ASCII + form feed để máy nhả giấy ra ngay.
func trangThu(d *NetDev, boi string) []byte {
	model, serial := "", ""
	if d.Pr != nil {
		model, serial = d.Pr.Model, d.Pr.Serial
	}
	var b strings.Builder
	b.WriteString("\r\n")
	b.WriteString("  MAM - TRANG IN THU\r\n")
	b.WriteString("  ================================================\r\n\r\n")
	for _, d := range [][2]string{
		{"May in", d.Name}, {"Model", model}, {"So se-ri", serial}, {"Dia chi IP", d.IP},
		{"Luc", time.Now().Format("15:04:05 02/01/2006")}, {"Nguoi gui", boi},
	} {
		if d[1] == "" {
			continue
		}
		b.WriteString(fmt.Sprintf("  %-12s : %s\r\n", d[0], khongDau(d[1])))
	}
	b.WriteString("\r\n  ------------------------------------------------\r\n")
	b.WriteString("  Trang nay do MAM gui thang vao cong in cua may.\r\n")
	b.WriteString("  In ra duoc nghia la may nhan lenh in qua mang OK.\r\n")
	b.WriteString("\f")
	return []byte(b.String())
}

// hPrinterSub: mọi đường dẫn con của một máy in. Phân nhánh ở đây chứ không đăng ký hai pattern,
// vì ServeMux không tách được theo hậu tố.
func (s *Server) hPrinterSub(w http.ResponseWriter, r *http.Request, me *Account) {
	duong := strings.TrimPrefix(r.URL.Path, "/api/printers/")
	switch {
	case strings.HasSuffix(duong, "/loi"):
		s.hPrinterLoi(w, r, me)
	case strings.HasSuffix(duong, "/test"):
		s.hPrinterTest(w, r, me)
	case strings.HasSuffix(duong, "/muc"):
		s.hPrinterMuc(w, r, me)
	default:
		jerr(w, 404, "Không có đường dẫn này")
	}
}

// POST /api/printers/{id}/test — Super admin và kỹ thuật viên gửi được; nó tốn một tờ giấy thật nên
// Console phải hỏi lại trước.
func (s *Server) hPrinterTest(w http.ResponseWriter, r *http.Request, me *Account) {
	if r.Method != "POST" {
		jerr(w, 405, "Phương thức không hỗ trợ")
		return
	}
	if me.Role != "super" && me.Role != "tech" {
		jerr(w, 403, "Tài khoản chỉ xem không gửi được lệnh in")
		return
	}
	id := strings.TrimSuffix(strings.TrimPrefix(r.URL.Path, "/api/printers/"), "/test")
	s.mu.RLock()
	var d *NetDev
	for _, x := range s.st.Devices {
		if x.ID == id && x.Kind == "printer" {
			d = x
		}
	}
	var ban *NetDev
	if d != nil {
		cp := *d
		ban = &cp
	}
	s.mu.RUnlock()
	if ban == nil {
		jerr(w, 404, "Không có máy in này")
		return
	}
	cong := prPort
	if ban.Port > 0 {
		cong = ban.Port
	}
	dia := net.JoinHostPort(ban.IP, fmt.Sprint(cong))
	c, err := net.DialTimeout("tcp", dia, 5*time.Second)
	if err != nil {
		jerr(w, 502, "Không mở được cổng in "+dia+": máy tắt, hoặc nó không nhận lệnh in qua mạng")
		return
	}
	defer c.Close()
	c.SetWriteDeadline(time.Now().Add(10 * time.Second))
	if _, err := c.Write(trangThu(ban, me.User)); err != nil {
		jerr(w, 502, "Gửi được nửa chừng thì đứt: "+err.Error())
		return
	}
	s.auditBy(me, r, "Máy in", "Gửi trang in thử tới "+ban.Name+" ("+dia+")", ban.ID, false)
	jok(w, map[string]interface{}{"ok": true, "cong": cong})
}

// POST /api/printers/{id}/muc {"ban": 17000} — khai một hộp mực của MODEL này in được bao nhiêu bản,
// để ước lượng "còn in được" cho máy chỉ báo phần trăm. ban = 0 là bỏ khai.
func (s *Server) hPrinterMuc(w http.ResponseWriter, r *http.Request, me *Account) {
	if r.Method != "POST" {
		jerr(w, 405, "Phương thức không hỗ trợ")
		return
	}
	if me.Role == "view" {
		jerr(w, 403, "Tài khoản chỉ xem không sửa được")
		return
	}
	var in struct {
		Ban int64 `json:"ban"`
	}
	if err := json.NewDecoder(io.LimitReader(r.Body, 1<<12)).Decode(&in); err != nil {
		jerr(w, 400, "Dữ liệu gửi lên không đọc được")
		return
	}
	if in.Ban < 0 || in.Ban > 10000000 {
		jerr(w, 400, "Số bản mỗi hộp mực phải từ 0 tới 10.000.000")
		return
	}
	id := strings.TrimSuffix(strings.TrimPrefix(r.URL.Path, "/api/printers/"), "/muc")
	s.mu.Lock()
	var model string
	for _, x := range s.st.Devices {
		if x.ID == id && x.Kind == "printer" && x.Pr != nil {
			model = x.Pr.Model
		}
	}
	if model == "" {
		s.mu.Unlock()
		jerr(w, 404, "Chưa đọc được model của máy này")
		return
	}
	if s.st.PrMuc == nil {
		s.st.PrMuc = map[string]int64{}
	}
	mid := prModelID(model)
	if in.Ban == 0 {
		delete(s.st.PrMuc, mid)
	} else {
		s.st.PrMuc[mid] = in.Ban
	}
	s.save()
	s.mu.Unlock()
	s.auditBy(me, r, "Máy in", T("Khai hộp mực model ")+model+": "+itoa(int(in.Ban)), model, false)
	jok(w, map[string]interface{}{"ok": true, "model": model, "ban": in.Ban})
}
