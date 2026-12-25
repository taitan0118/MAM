package main

import (
	"context"
	"log"
	"net"
	"strings"
	"sync"
	"time"
)

// Tự tìm máy in mới trong chính những dải đang có máy in.
//
// Vì sao cần: máy in chỉ vào được danh sách khi có người bấm "Quét tìm máy in", mà lúc quét máy nào
// đang tắt thì bị sót và không ai biết — đúng chuyện máy 172.20.40.133 nằm ngoài MAM hàng tháng.
// Chỉ dò dải đã có máy in chứ không dò cả công ty: dải nào có một máy in thì gần như chắc có máy
// khác, còn quét toàn mạng là việc của nút quét, có người ngồi xem kết quả rồi mới thêm.
const (
	prFindEvery = 5 * time.Minute // giữa hai lượt tự dò: máy in mới cắm vào là vài phút sau có mặt
	prFindDau   = 3 * time.Minute // lượt đầu sau khi server lên, chờ cho agent báo về xong đã
	prFindWait  = 1200 * time.Millisecond
	prFindSong  = 64 // số địa chỉ hỏi cùng lúc
)

func (s *Server) prFindLoop() {
	defer banPanic("prFindLoop")
	time.Sleep(prFindDau)
	for {
		// Dọn ở đây chứ không lúc khởi động: Pr không lưu xuống đĩa, phải đợi lượt đọc máy in đầu tiên.
		s.mu.Lock()
		if bo := s.donMayInGiaDo(); len(bo) > 0 {
			s.save()
			log.Printf(T("Đã dọn %d thiết bị không phải máy in do bản 1.1.145 tự thêm: %s"), len(bo), strings.Join(bo, ", "))
		}
		s.mu.Unlock()
		s.prFindOnce()
		time.Sleep(prFindEvery)
	}
}

// prDaiCoMayIn: các dải /24 (dạng "172.20.40.") đang có ít nhất một máy in, kèm mọi IP đã dùng.
func (s *Server) prDaiCoMayIn() (map[string]bool, map[string]bool) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	dai, dung := map[string]bool{}, map[string]bool{}
	for _, d := range s.st.Devices {
		dung[d.IP] = true
		if d.Kind != "printer" {
			continue
		}
		if i := strings.LastIndexByte(d.IP, '.'); i > 0 {
			dai[d.IP[:i+1]] = true
		}
	}
	for _, m := range s.st.Machines {
		if !m.Revoked && m.IP != "" {
			dung[m.IP] = true
		}
	}
	return dai, dung
}

func (s *Server) prFindOnce() {
	defer banPanic("prFindOnce")
	dai, dung := s.prDaiCoMayIn()
	if len(dai) == 0 {
		return
	}
	type thay struct {
		ip string
		pr *PrinterInfo
	}
	var mu sync.Mutex
	var moi []thay
	sem := make(chan struct{}, prFindSong)
	var wg sync.WaitGroup
	for d := range dai {
		for i := 1; i < 255; i++ {
			ip := d + itoa(i)
			if dung[ip] {
				continue
			}
			wg.Add(1)
			sem <- struct{}{}
			go func(ip string) {
				defer banPanic("prFindOnce một địa chỉ")
				defer wg.Done()
				defer func() { <-sem }()
				// Hỏi thẳng SNMP: chỉ máy in mới trả lời đúng nhánh máy in, nên không cần dò cổng
				// trước và cũng không nhầm với máy tính hay camera.
				pr, err := readPrinter(ip, "public", prFindWait)
				if err != nil || pr == nil || !laMayInThat(pr) {
					return
				}
				mu.Lock()
				moi = append(moi, thay{ip, pr})
				mu.Unlock()
			}(ip)
		}
	}
	wg.Wait()
	if len(moi) == 0 {
		return
	}
	s.mu.Lock()
	var ten []string
	for _, x := range moi {
		if len(s.st.Devices) >= devMax {
			break
		}
		co := false
		for _, d := range s.st.Devices { // có thể vừa được người ta thêm trong lúc mình đang dò
			if d.IP == x.ip {
				co = true
				break
			}
		}
		if co {
			continue
		}
		d := &NetDev{ID: rid(5), Name: "Máy in & máy photo " + x.ip, IP: x.ip, Kind: "printer"}
		s.st.Devices = append(s.st.Devices, d)
		ten = append(ten, x.pr.Model+" ("+x.ip+")")
	}
	if len(ten) > 0 {
		s.save()
	}
	s.mu.Unlock()
	if len(ten) == 0 {
		return
	}
	log.Printf(T("Tự tìm thấy máy in mới: %s"), strings.Join(ten, ", "))
	s.cond(srvM, "printer-moi", "warn", true, T("Tự tìm thấy máy in mới: ")+strings.Join(ten, ", "))
	go s.checkDevices(context.Background(), nil)
}

// laMayInThat: có model thôi là CHƯA ĐỦ. readPrinter lấy model từ sysDescr khi máy không trả nhánh
// máy in, mà switch, router, máy chủ nào cũng trả sysDescr — lượt tự dò đầu tiên vì vậy lôi về 18
// cái switch Huawei ở các địa chỉ .254. Máy in thật luôn có ít nhất một trong hai: bộ đếm bản in,
// hoặc danh sách mực/trống. Máy in nhãn (SATO) không báo mực nhưng có bộ đếm nên vẫn lọt qua.
func laMayInThat(pr *PrinterInfo) bool {
	return pr.Model != "" && (pr.Counter >= 0 || len(pr.Supplies) > 0)
}

// donMayInGiaDo: xoá những thiết bị mà lượt tự dò của 1.1.145 thêm nhầm — đọc được SNMP nhưng
// không có gì của máy in. Chỉ đụng thiết bị còn tên mặc định: ai đã đặt tên cho nó thì đó là
// thiết bị người ta cố ý khai, không phải rác máy tự thêm.
func (s *Server) donMayInGiaDo() []string {
	var bo []string
	var giu []*NetDev
	for _, d := range s.st.Devices {
		if d.Kind == "printer" && d.Pr != nil && !laMayInThat(d.Pr) && d.Name == "Máy in & máy photo "+d.IP {
			bo = append(bo, d.IP)
			continue
		}
		giu = append(giu, d)
	}
	s.st.Devices = giu
	return bo
}

// chỉ để gói net không bị bỏ khi sửa sau này
var _ = net.ParseIP
