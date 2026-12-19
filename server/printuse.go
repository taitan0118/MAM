package main

// In qua máy tính: máy in cắm USB rồi chia sẻ thì không có IP, SNMP không hỏi tới được (xem printer.go),
// nên số liệu đến từ agent — nó đọc nhật ký PrintService của Windows và gửi kèm báo cáo (agent/printjobs.go).
//
// Agent gửi NGUYÊN BẢNG "từ đầu ngày tới giờ" mỗi lượt chứ không gửi từng lệnh in, nên ở đây chỉ việc lấy
// số LỚN HƠN cho mỗi (ngày, máy in, người): gửi lại mười lần cũng không cộng trùng, mà nhật ký Windows bị
// xoay vòng mất mấy job đầu ngày thì cũng không tụt mất số đã ghi.
//
// shortcut: cộng theo ngày, không giữ từng lệnh in nên không tra được tài liệu nào; nâng khi cần biết in
// cái gì chứ không chỉ bao nhiêu trang.

import (
	"net/http"
	"sort"
	"strings"
	"time"
)

type PrintUse struct {
	Day     int64  `json:"d"` // 0 giờ của ngày, giây unix
	Printer string `json:"p"`
	User    string `json:"u"`
	Pages   int    `json:"n"`
	Jobs    int    `json:"j"`
}

const puKeep = 2 * 366 * 24 * 3600 // giữ 2 năm, như PCount

// puMark: ghi bảng agent vừa gửi. Gọi khi đang giữ s.mu. Không gọi s.save(): watchdog lưu mỗi phút, 1000
// máy báo cáo cùng lúc mà lưu từng cái là nghẽn — y như upMark.
func (s *Server) puMark(id string, in []PrintUse, now time.Time) {
	if len(in) == 0 {
		return
	}
	if s.st.PUse == nil {
		s.st.PUse = map[string][]PrintUse{}
	}
	ngay := dauNgay(now)
	cu := s.st.PUse[id]
	for _, x := range in {
		x.Printer, x.User = strings.TrimSpace(clip(x.Printer, 80)), strings.TrimSpace(clip(x.User, 60))
		if x.Printer == "" || x.Pages <= 0 {
			continue
		}
		x.Day = ngay
		co := false
		for i := range cu {
			if cu[i].Day == ngay && cu[i].Printer == x.Printer && cu[i].User == x.User {
				co = true
				if x.Pages > cu[i].Pages {
					cu[i].Pages, cu[i].Jobs = x.Pages, x.Jobs
				}
				break
			}
		}
		if !co {
			cu = append(cu, x)
		}
	}
	gioi := now.Unix() - puKeep
	n := 0
	for _, x := range cu {
		if x.Day >= gioi {
			cu[n] = x
			n++
		}
	}
	s.st.PUse[id] = cu[:n]
}

// puRows: gom số trang in qua máy tính trong khoảng [from, to), mỗi (máy tính, máy in, người) một dòng.
// Gọi khi đang giữ s.mu.
func (s *Server) puRows(me *Account, from, to time.Time) []map[string]interface{} {
	f, t := dauNgay(from), to.Unix()
	out := []map[string]interface{}{}
	for _, m := range s.st.Machines {
		if !canSee(me, m) {
			continue
		}
		gom := map[string]*PrintUse{}
		for _, x := range s.st.PUse[m.ID] {
			if x.Day < f || x.Day >= t {
				continue
			}
			k := x.Printer + "|" + x.User
			if gom[k] == nil {
				gom[k] = &PrintUse{Printer: x.Printer, User: x.User}
			}
			gom[k].Pages += x.Pages
			gom[k].Jobs += x.Jobs
		}
		for _, v := range gom {
			out = append(out, map[string]interface{}{
				"may": m.Name, "mayId": m.ID, "nhom": m.Group,
				"printer": v.Printer, "user": v.User, "ban": v.Pages, "lenh": v.Jobs,
			})
		}
	}
	sort.Slice(out, func(i, j int) bool { return out[i]["ban"].(int) > out[j]["ban"].(int) })
	return out
}

// puTong: tổng số trang in qua máy tính trong khoảng, để Console đưa lên thẻ KPI.
func (s *Server) puTong(me *Account, from, to time.Time) int {
	tong := 0
	for _, r := range s.puRows(me, from, to) {
		tong += r["ban"].(int)
	}
	return tong
}

// puExportRows: bảng xuất Excel/CSV. Gọi khi đang giữ s.mu.
func (s *Server) puExportRows(me *Account, group string, from, to time.Time) [][]string {
	inG := s.groupPred(me, group)
	rows := [][]string{{"Máy tính chia sẻ", "Nhóm", "Máy in", "Người in", "Số trang", "Số lệnh in"}}
	for _, r := range s.puRows(me, from, to) {
		if !inG(r["nhom"].(string)) {
			continue
		}
		rows = append(rows, []string{r["may"].(string), r["nhom"].(string), r["printer"].(string),
			r["user"].(string), itoa(r["ban"].(int)), itoa(r["lenh"].(int))})
	}
	return rows
}

// GET /api/printers/qua?from=&to= — in qua máy tính (máy in USB chia sẻ).
func (s *Server) hPrintUse(w http.ResponseWriter, r *http.Request, me *Account) {
	from, to, err := khoangNgay(r)
	if err != nil {
		jerr(w, 400, err.Error())
		return
	}
	s.mu.RLock()
	defer s.mu.RUnlock()
	jok(w, map[string]interface{}{
		"list": s.puRows(me, from, to),
		"from": from.Format("2006-01-02"),
		"to":   to.AddDate(0, 0, -1).Format("2006-01-02"),
	})
}
