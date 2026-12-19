package main

import (
	"encoding/json"
	"time"
)

// Sự kiện 307 (DocumentPrinted) không có template trong manifest của provider, mỗi bản Windows đặt tên
// trường một kiểu (thường là Param1..Param8). Nên đọc theo TÊN quen trước, không thấy thì theo VỊ TRÍ
// trong $e.Properties. Số trang không đọc được thì tính 1 — một lệnh in ít nhất một trang, thà thiếu
// còn hơn ghi 0 rồi tưởng không ai in.
//
// Nhật ký này mặc định TẮT trên Windows client: bật luôn ở đây (một lần, lần sau thấy enabled rồi thì
// thôi) và nới lên 8 MB vì 1 MB mặc định chỉ chứa được vài ngày của máy chia sẻ.
const printPS = `
function Get-MamPrint() {
  $log = 'Microsoft-Windows-PrintService/Operational'
  try {
    $c = (wevtutil gl $log) -join "` + "`" + `n"
    if ($c -match 'enabled:\s*false') { wevtutil sl $log /e:true /ms:8388608 2>$null | Out-Null }
  } catch {}
  $tbl = @{}
  try {
    $ev = Get-WinEvent -FilterHashtable @{LogName=$log; Id=307; StartTime=(Get-Date).Date} -MaxEvents 5000 -ErrorAction Stop
    foreach ($e in $ev) {
      $pr = ''; $us = ''; $pg = 0
      try {
        $d = @{}
        $x = [xml]$e.ToXml()
        foreach ($n in $x.Event.UserData.ChildNodes[0].ChildNodes) { $d[$n.Name] = [string]$n.InnerText }
        foreach ($k in @('Param5','Printer','PrinterName')) { if (-not $pr -and $d.ContainsKey($k)) { $pr = $d[$k] } }
        foreach ($k in @('Param3','User','UserName')) { if (-not $us -and $d.ContainsKey($k)) { $us = $d[$k] } }
        foreach ($k in @('Param8','Pages','PagesPrinted')) { if ($pg -le 0 -and $d.ContainsKey($k)) { [void][int]::TryParse($d[$k], [ref]$pg) } }
      } catch {}
      if (-not $pr -or -not $us) {
        # không đọc được theo tên: lấy theo vị trí (2=người in, 4=máy in, 7=số trang)
        $p = $e.Properties
        if ($p.Count -ge 8) {
          if (-not $us) { $us = [string]$p[2].Value }
          if (-not $pr) { $pr = [string]$p[4].Value }
          if ($pg -le 0) { [void][int]::TryParse([string]$p[7].Value, [ref]$pg) }
        }
      }
      if (-not $pr) { continue }
      if (-not $us) { $us = 'khong ro' }
      if ($pg -le 0) { $pg = 1 }
      $k = $pr + "|" + $us
      if (-not $tbl.ContainsKey($k)) { $tbl[$k] = @{ p = $pr; u = $us; n = 0; j = 0 } }
      $tbl[$k].n += $pg
      $tbl[$k].j += 1
    }
  } catch {}
  $out = @()
  foreach ($v in $tbl.Values) { $out += $v }
  return ,$out
}
`

// scanPrintJobs: ok=false khi PowerShell không chạy được (giữ nguyên bảng lần trước).
func scanPrintJobs() ([]PrintUse, bool) {
	b, err := runPS(printPS+"\nWrite-Output (ConvertTo-MamJson (Get-MamPrint))", 2*time.Minute)
	if err != nil {
		return nil, false
	}
	var l []PrintUse
	if json.Unmarshal(b, &l) != nil {
		var one PrintUse
		if json.Unmarshal(b, &one) != nil || one.Printer == "" {
			return nil, true // đọc được nhưng hôm nay chưa ai in
		}
		l = []PrintUse{one}
	}
	return l, true
}
