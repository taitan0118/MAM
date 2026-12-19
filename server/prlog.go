package main

// Lịch sử lỗi máy in: mỗi lần danh sách lỗi của một máy ĐỔI thì ghi một mốc. Không ghi mỗi lượt hỏi
// SNMP (3 phút một lượt, 39 máy là hơn 18 nghìn dòng mỗi ngày) — chỉ ghi lúc đổi, nên một máy chạy
// ngon cả tháng cũng chỉ có đúng một dòng.

import (
	"net/http"
	"strconv"
	"strings"
	"time"
)

// PrEvent: tập lỗi của một máy in tại một thời điểm. Loi rỗng = lúc đó máy hết lỗi.
type PrEvent struct {
	ID  string    `json:"id"` // <id máy>/<thời điểm>
	Dev string    `json:"dev"`
	At  time.Time `json:"at"`
	Loi []string  `json:"loi"`
}

const prLogMax = 20000 // giữ chừng này mốc; đầy thì bỏ phần cũ nhất

// loiCuoi: tập lỗi của mốc gần nhất đã ghi cho máy, nil nếu chưa có mốc nào.
// Gọi khi đang giữ s.mu.
func (s *Server) loiCuoi(id string) []string {
	for i := len(s.st.PrLog) - 1; i >= 0; i-- {
		if e := s.st.PrLog[i]; e.Dev == id {
			return e.Loi
		}
	}
	return nil
}

// ghiLoiMayIn ghi một mốc nếu tập lỗi khác lần ghi trước. Trả true khi có ghi (để gọi s.save()).
// Gọi khi đang giữ s.mu.
func (s *Server) ghiLoiMayIn(d *NetDev, loi []string, at time.Time) bool {
	cu := s.loiCuoi(d.ID)
	if cu == nil && len(loi) == 0 {
		return false // máy chưa từng có mốc nào mà cũng đang không lỗi: khỏi ghi dòng rỗng
	}
	if cungLoi(cu, loi) {
		return false
	}
	s.st.PrLog = append(s.st.PrLog, &PrEvent{
		ID: d.ID + "/" + strconv.FormatInt(at.UnixNano(), 36), Dev: d.ID, At: at, Loi: append([]string{}, loi...),
	})
	if len(s.st.PrLog) > prLogMax {
		s.st.PrLog = append([]*PrEvent{}, s.st.PrLog[len(s.st.PrLog)-prLogMax*9/10:]...)
	}
	return true
}

// cungLoi: hai tập lỗi có như nhau không. Thứ tự do máy in trả về nên giữ nguyên thứ tự mà so.
func cungLoi(a, b []string) bool {
	if len(a) != len(b) {
		return false
	}
	for i := range a {
		if a[i] != b[i] {
			return false
		}
	}
	return true
}

// GET /api/printers/{id}/loi — lịch sử lỗi của một máy in, mới nhất trước.
func (s *Server) hPrinterLoi(w http.ResponseWriter, r *http.Request, me *Account) {
	id := strings.TrimSuffix(strings.TrimPrefix(r.URL.Path, "/api/printers/"), "/loi")
	s.mu.RLock()
	defer s.mu.RUnlock()
	var d *NetDev
	for _, x := range s.st.Devices {
		if x.ID == id && x.Kind == "printer" {
			d = x
		}
	}
	if d == nil {
		jerr(w, 404, "Không có máy in này")
		return
	}
	out := []map[string]interface{}{}
	for i := len(s.st.PrLog) - 1; i >= 0 && len(out) < 300; i-- {
		if e := s.st.PrLog[i]; e.Dev == id {
			out = append(out, map[string]interface{}{"at": e.At, "loi": e.Loi})
		}
	}
	jok(w, map[string]interface{}{"name": d.Name, "log": out})
}
