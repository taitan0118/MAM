/* MAM Console — giao diện web nói chuyện với mam-server qua /api. Không dùng thư viện ngoài. */
(function () {
'use strict';
const $ = (s, r) => (r || document).querySelector(s);
// Bản của chính trang đang chạy, lấy từ ?v= mà trang chủ gắn vào thẻ script. Mọi phản hồi API đều
// kèm X-MAM-Ver; lệch nhau nghĩa là server đã nâng cấp dưới chân mình, phải tải lại — không thì
// nâng server xong đại ca vẫn nhìn giao diện cũ và tưởng bản mới chẳng thay đổi gì.
const MYVER = (document.currentScript && (document.currentScript.src.split('v=')[1] || '')) || '';
const t = MAMI.t, trErr = MAMI.t;   // t(): dịch theo ngôn ngữ đang chọn (xem i18n.js)

/* ---------- tiện ích ---------- */
function el(tag, attrs, ...kids) {
  const e = document.createElement(tag);
  for (const k in (attrs || {})) {
    const v = attrs[k];
    if (v == null || v === false) continue;
    if (k === 'class') e.className = v;
    else if (k === 'html') e.innerHTML = v;      // chỉ dùng cho icon tĩnh, không bao giờ cho dữ liệu từ server
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else e.setAttribute(k, v === true ? '' : (k === 'placeholder' || k === 'title' || k === 'aria-label') ? t(v) : v);
  }
  for (const c of kids.flat()) if (c != null && c !== false) e.append(c.nodeType ? c : document.createTextNode(typeof c === 'string' ? t(c) : String(c)));
  return e;
}
const ico = p => el('span', { html: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" width="18" height="18">' + p + '</svg>', style: 'display:inline-flex' });
const ICONS = {
  overview: '<rect x="3" y="3" width="7" height="9" rx="1.5"/><rect x="14" y="3" width="7" height="5" rx="1.5"/><rect x="14" y="12" width="7" height="9" rx="1.5"/><rect x="3" y="16" width="7" height="5" rx="1.5"/>',
  machines: '<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/>',
  groups: '<path d="M3 7l9-4 9 4-9 4zM3 12l9 4 9-4M3 17l9 4 9-4"/>',
  alerts: '<path d="M12 3l10 18H2zM12 10v5M12 18h.01"/>',
  chat: '<path d="M4 5h16v10H9l-5 4zM8 9h8M8 12h5"/>',
  requests: '<path d="M21 15a2 2 0 01-2 2H7l-4 4V5a2 2 0 012-2h14a2 2 0 012 2z"/>',
  inventory: '<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 8h8M8 12h8M8 16h5"/>',
  policy: '<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/>',
  security: '<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/><path d="M9 12l2 2 4-4"/>',
  discover: '<circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3"/>',
  devices: '<rect x="2" y="7" width="13" height="10" rx="2"/><path d="M15 11l6-3v8l-6-3z"/>',
  printers: '<path d="M7 8V3h10v5M7 18H5a2 2 0 0 1-2-2v-4a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2h-2M7 15h10v6H7z"/>',
  prntop: '<path d="M4 20V9M10 20V4M16 20v-7M22 20H2"/>',
  net: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 010 18M12 3a14 14 0 000 18"/>',
  report: '<path d="M4 20V10M11 20V4M18 20v-7"/>',
  uptime: '<path d="M12 3v8"/><path d="M7 6.3a8 8 0 1010 0"/>',
  accounts: '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 4-6 8-6s8 2 8 6"/>',
  audit: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M19 12a7 7 0 00-.1-1.2l2-1.5-2-3.5-2.3 1a7 7 0 00-2-1.2L14 3h-4l-.6 2.6a7 7 0 00-2 1.2l-2.3-1-2 3.5 2 1.5a7 7 0 000 2.4l-2 1.5 2 3.5 2.3-1a7 7 0 002 1.2L10 21h4l.6-2.6a7 7 0 002-1.2l2.3 1 2-3.5-2-1.5c.1-.4.1-.8.1-1.2z"/>'
};
const ROLE = { super: 'Super admin', tech: 'Kỹ thuật viên', view: 'Chỉ xem' };
const pad = n => String(n).padStart(2, '0');
const fmtDT = x => { const d = new Date(x); return isNaN(d) || d.getFullYear() < 2000 ? '—' : pad(d.getDate()) + '/' + pad(d.getMonth() + 1) + '/' + d.getFullYear() + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes()); };
function ago(x) {
  const d = new Date(x), s = (Date.now() - d) / 1000;
  if (isNaN(d) || d.getFullYear() < 2000) return '—';
  if (s < 60) return t('vừa xong');
  if (s < 3600) return t('{0} phút trước', Math.floor(s / 60));
  if (s < 86400) return t('{0} giờ trước', Math.floor(s / 3600));
  return t('{0} ngày trước', Math.floor(s / 86400));
}
function uptime(s) { if (s == null) return '—'; const d = Math.floor(s / 86400), h = Math.floor(s % 86400 / 3600), m = Math.floor(s % 3600 / 60); return d ? t('{0} ngày {1} giờ', d, h) : h ? t('{0} giờ {1} phút', h, m) : t('{0} phút', m); }
const num = (v, d = 0) => v == null ? '—' : Number(v).toFixed(d);
const col = (v, warn, crit) => v >= crit ? 'var(--crit)' : v >= warn ? 'var(--warn)' : 'var(--good)';

let me = null, settings = null, groups = [];
const route = { view: 'overview', id: null, tab: 'live' };
// Đổi ngôn ngữ bắt buộc tải lại trang, mà route chỉ nằm trong bộ nhớ nên sẽ về Tổng quan.
// Cho i18n cất lại chỗ đang đứng trước khi tải lại, enter() lấy ra dùng.
window.MAMROUTE = () => route;
let timer = null, ctrl = null;

async function api(method, path, body) {
  const o = { method, headers: {}, credentials: 'same-origin' };
  if (method !== 'GET') o.headers['X-MAM'] = '1';
  if (body !== undefined) { o.headers['Content-Type'] = 'application/json'; o.body = JSON.stringify(body); }
  let r;
  try { r = await fetch(path, o); } catch (e) { throw new Error('Không liên lạc được server'); }
  let j = null; try { j = await r.json(); } catch (e) { }
  if (r.status === 401 && path !== '/api/login') { showAuth(); throw new Error('Phiên đăng nhập đã hết, hãy đăng nhập lại'); }
  if (r.status === 403 && j && /đổi mật khẩu/.test(j.error || '') && me) { forceChange(); throw new Error(j.error); }
  verCheck(r);
  if (!r.ok) throw new Error(trErr((j && j.error) || t('Lỗi {0}', r.status)));
  return j;
}
// Tải lại đúng MỘT lần cho mỗi bản mới: lỡ có gì sai thì trang đứng yên chứ không quay vòng.
function verCheck(r) {
  const sv = r.headers && r.headers.get && r.headers.get('X-MAM-Ver');
  if (!MYVER || !sv || sv === MYVER) return;
  try {
    if (sessionStorage.getItem('mam-ver-' + sv)) return;
    sessionStorage.setItem('mam-ver-' + sv, '1');
    sessionStorage.setItem('mam-route', JSON.stringify(route)); // enter() lấy lại chỗ đang đứng
  } catch (e) { }
  location.reload();
}
function toast(msg, kind) {
  const n = el('div', { class: 'toast ' + (kind || '') }, msg);
  $('#toasts').append(n);
  requestAnimationFrame(() => n.classList.add('in'));
  setTimeout(() => { n.classList.remove('in'); setTimeout(() => n.remove(), 250); }, kind === 'warn' || kind === 'crit' ? 6000 : 3500);
}
const fail = e => toast(e.message, 'warn');

function modal(title, body, actions, big) {
  const back = el('div', { class: 'modal-back' });
  const esc = e => { if (e.key === 'Escape') close(); };
  const close = () => { back.classList.remove('in'); setTimeout(() => back.remove(), 200); document.removeEventListener('keydown', esc); };
  const foot = el('div', { class: 'modal-f' });
  actions.forEach(a => foot.append(el('button', { class: 'btn ' + (a.cls || ''), onclick: () => a.on(close) }, a.label)));
  back.append(el('div', { class: 'modal' + (big ? ' modal-big' : ''), role: 'dialog', 'aria-modal': 'true' },
    el('div', { class: 'modal-h' }, el('h3', {}, title), el('button', { class: 'iconbtn', 'aria-label': 'Đóng', onclick: close, html: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 6L6 18M6 6l12 12"/></svg>' })),
    el('div', { class: 'modal-b' }, body), foot));
  back.addEventListener('click', e => { if (e.target === back) close(); });
  document.addEventListener('keydown', esc);
  document.body.append(back);
  requestAnimationFrame(() => back.classList.add('in'));
  const f = back.querySelector('input,select,textarea'); if (f) setTimeout(() => f.focus(), 60);
  return close;
}
function confirmBox(title, msg, label, danger, fn) {
  modal(title, el('p', { style: 'margin:0;color:var(--muted);font-size:13.5px;line-height:1.55' }, msg),
    [{ label: 'Hủy', on: c => c() }, { label, cls: danger ? 'danger' : 'primary', on: c => { c(); fn(); } }]);
}
function field(label, input, hint) { return el('div', { class: 'field' }, el('label', { class: 'flbl' }, label), input, el('div', { class: 'ferr' }), hint ? el('div', { class: 'fhint' }, hint) : null); }
function setErr(f, m) { f.querySelector('.ferr').textContent = m ? t(m) : ''; const i = f.querySelector('.input'); if (i) i.classList.toggle('bad', !!m); return !m; }
const input = (ph, type, val) => el('input', { class: 'input', placeholder: ph || '', type: type || 'text', value: val || '', autocomplete: type === 'password' ? 'new-password' : 'off' });
function select(opts, val, onchange) {
  const s = el('select', { class: 'input', onchange: onchange ? e => onchange(e.target.value) : null });
  opts.forEach(([v, l]) => s.append(el('option', { value: v, ...(v === val ? { selected: true } : {}) }, l)));
  return s;
}
const infoNote = x => el('div', { class: 'note' }, el('span', { html: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="9"/><path d="M12 8h.01M11 12h1v5h1"/></svg>' }), el('div', {}, x));
// Màu tình trạng ổ cứng: server chấm theo S.M.A.R.T (Tốt / Cần chú ý / Sắp hỏng); ổ cũ chưa chấm thì theo chữ của Windows.
// màu theo loại thiết bị mạng, để trong danh sách cảnh báo nhìn phát biết camera hay switch
const MAU_LOAI = { camera: '#2563eb', attend: '#7c3aed', switch: '#0d9488', router: '#c2410c', wifi: '#0369a1', led: '#be185d', other: '#64748b' };
const mauLoai = k => MAU_LOAI[k] || MAU_LOAI.other;
const diskPill = h => /^(sắp hỏng|unhealthy)$/i.test(h) ? 'crit' : (/^(tốt|healthy|ok)$/i.test(h) ? 'ok' : 'warn');
// Chữ trong viên tình trạng ổ. CỐ Ý bỏ % khi ổ đã "Sắp hỏng": % là healthPct — sức khỏe CÒN LẠI (giá
// trị chuẩn hóa S.M.A.R.T thấp nhất, agent/lib.ps1), còn nhãn chấm theo SỐ KHỐI HỎNG THÔ (disks.go).
// Hai thang đo khác nhau dán cạnh nhau ra "Sắp hỏng 100%", ai cũng đọc thành "hỏng 100%" (đại ca đọc
// nhầm 05/12, hai lần). Ổ đã sắp hỏng thì thứ đáng đọc là dòng lý do bên dưới, không phải con số này.
// Ổ "Tốt" / "Cần chú ý" vẫn giữ % vì ở đó nhãn và số cùng chiều, không gây hiểu nhầm.
const diskNhan = d => t(d.health) + (d.healthPct != null && diskPill(d.health) !== 'crit' ? ' ' + Math.round(d.healthPct) + '%' : '');
const pill = (cls, x) => el('span', { class: 'pill ' + cls }, el('span', { class: 'd' }), x);
const card = (title, sub, body, right) => el('div', { class: 'card' }, el('div', { class: 'card-h' }, el('h3', {}, title), sub ? el('span', { class: 'sub' }, '· ' + t(sub)) : null, el('div', { style: 'flex:1' }), right), el('div', { class: 'card-b' }, body));
const kpi = (label, color, val, sub, fill) => el('div', { class: 'kpi' }, el('div', { class: 'lbl' }, el('span', { class: 'dot', style: 'background:' + color }), label), el('div', { class: 'val', style: 'color:' + color }, val), el('div', { class: 'sub' }, sub || ''), fill != null ? el('div', { class: 'kfill' }, el('i', { style: 'width:' + Math.max(0, Math.min(100, fill)) + '%;background:' + color })) : null);
const canWrite = () => me && me.role !== 'view';
const isSuper = () => me && me.role === 'super';
function bar(v, warn, crit) { return el('div', { class: 'metric' }, el('div', { class: 'bar' }, el('i', { style: 'width:' + Math.min(100, v || 0) + '%;background:' + col(v, warn, crit) })), el('span', { class: 'mono' }, num(v) + '%')); }
function table(heads, rows, empty) {
  const tb = el('table', {}, el('thead', {}, el('tr', {}, heads.map(h => el('th', { class: h.cls || '' }, h.t || h)))), el('tbody', {}, rows));
  if (!rows.length) return el('div', { class: 'empty' }, empty || 'Chưa có dữ liệu');
  return el('div', { class: 'tblwrap' }, tb); // bảng dài thì cuộn trong khung, tiêu đề dính trên
}

/* ---------- khôi phục từ bản sao lưu ---------- */
async function doRestore(q, file) {
  const r = await fetch('/api/restore' + q, { method: 'POST', headers: { 'X-MAM': '1' }, body: file || null, credentials: 'same-origin' });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(trErr(j.error || 'Lỗi'));
  toast(t('Đã khôi phục: {0} máy, {1} tài khoản. Hãy đăng nhập lại.', j.machines, j.accounts));
  setTimeout(() => location.reload(), 1800);
}
const restoreAsk = (label, q, file) => confirmBox('Khôi phục dữ liệu?', t('Toàn bộ dữ liệu hiện tại sẽ được thay bằng bản sao lưu {0}. Hệ thống tự lưu một bản hiện trạng ngay trước khi khôi phục nên vẫn quay lại được. Mọi người sẽ phải đăng nhập lại.', label), 'Khôi phục', true, () => doRestore(q, file).catch(fail));
// chọn file .zip/.json trên máy tính; fn nhận file đã chọn
function pickFile(fn) { const i = el('input', { type: 'file', accept: '.zip,.json', style: 'display:none', onchange: () => { if (i.files[0]) fn(i.files[0]); i.remove(); } }); document.body.append(i); i.click(); }

/* ---------- đăng nhập, cài đặt lần đầu, đổi mật khẩu ---------- */
async function showAuth() {
  clearInterval(timer); me = null; $('#app').hidden = true;
  let st = { setup: false };
  try { st = await (await fetch('/api/status')).json(); } catch (e) { }
  document.querySelectorAll('.loginwrap').forEach(x => x.remove());
  const wrap = el('div', { class: 'loginwrap' });
  const logo = el('span', { style: 'display:block;width:34px;height:34px' }); logo.innerHTML = MissingLogo.svg({ size: 34, theme: isDark() ? 'dark' : 'light', badge: 'server', ring: 'var(--surface)' });
  const head = el('div', { style: 'display:flex;align-items:center;gap:10px;justify-content:center' }, logo, el('div', {}, el('b', { style: 'font-size:15px' }, 'MAM Console'), el('div', { style: 'font-size:11px;color:var(--faint)' }, st.setup ? 'Cài đặt lần đầu' : 'Đăng nhập hệ thống')));
  const box = el('div', { class: 'loginbox' }, head);
  wrap.append(box, el('div', { class: 'langfloat' }, MAMI.picker())); document.body.append(wrap);
  if (st.setup) {
    const nm = input('Họ tên người quản trị'), un = input('vd admin.congty'), p1 = input('Ít nhất 8 ký tự, có chữ và số', 'password'), p2 = input('Nhập lại mật khẩu', 'password');
    const fn = field('Họ tên', nm), fu = field('Tài khoản đăng nhập', un, 'Chữ thường, số, dấu . _'), f1 = field('Mật khẩu', p1, 'Ghi lại ở nơi an toàn. Quên mật khẩu thì phải ngồi tại máy server để khôi phục'), f2 = field('Nhập lại mật khẩu', p2);
    const go = async () => {
      let ok = true;
      if (!setErr(fn, nm.value.trim().length >= 2 ? '' : 'Nhập họ tên')) ok = false;
      if (!setErr(fu, /^[a-z0-9._]{3,32}$/.test(un.value.trim()) ? '' : 'Tài khoản 3 đến 32 ký tự: chữ thường, số, dấu . _')) ok = false;
      if (!setErr(f1, p1.value.length < 8 ? 'Mật khẩu ít nhất 8 ký tự' : !/[A-Za-z]/.test(p1.value) || !/\d/.test(p1.value) ? 'Cần có cả chữ và số' : '')) ok = false;
      if (!setErr(f2, p1.value === p2.value ? '' : 'Hai mật khẩu chưa giống nhau')) ok = false;
      if (!ok) return;
      try { const r = await api('POST', '/api/setup', { name: nm.value.trim(), user: un.value.trim(), password: p1.value }); me = r.me; wrap.remove(); enter(); toast('Đã tạo Super admin đầu tiên. Nên tạo thêm một Super admin dự phòng.'); } catch (e) { setErr(f2, e.message); }
    };
    box.append(el('div', { style: 'font-size:12.5px;color:var(--muted);line-height:1.55' }, 'Lần đầu cài phần mềm trên máy server: tạo tài khoản Super admin đầu tiên. Không có mật khẩu mặc định.'), fn, fu, f1, f2, el('button', { class: 'btn primary', style: 'width:100%;justify-content:center', onclick: go }, 'Tạo tài khoản và vào Console'),
      el('div', { style: 'font-size:12.5px;color:var(--muted);text-align:center' }, 'Cài lại máy chủ sau sự cố? ', el('a', { href: '#', onclick: e => { e.preventDefault(); pickFile(f => doRestore('', f).catch(fail)); } }, 'Khôi phục từ bản sao lưu')));
    wrap.addEventListener('keydown', e => { if (e.key === 'Enter') go(); });
    return;
  }
  const un = input('Tên đăng nhập'), pw = input('Mật khẩu', 'password');
  pw.autocomplete = 'current-password';
  const code = input('6 số trong ứng dụng xác thực'); code.inputMode = 'numeric'; code.maxLength = 7; code.autocomplete = 'one-time-code';
  const fu = field('Tên đăng nhập', un), fp = field('Mật khẩu', pw), fc = field('Mã xác thực hai bước', code); fc.hidden = true;
  const go = async () => {
    if (!setErr(fu, un.value.trim() ? '' : 'Nhập tên đăng nhập')) return;
    if (!setErr(fp, pw.value ? '' : 'Nhập mật khẩu')) return;
    try { const r = await api('POST', '/api/login', { user: un.value.trim(), password: pw.value, code: code.value }); me = r.me; wrap.remove(); enter(); }
    catch (e) { if (e.message === '2FA_REQUIRED') { fc.hidden = false; code.focus(); } else setErr(fc.hidden ? fp : fc, e.message); }
  };
  box.append(fu, fp, fc, el('button', { class: 'btn primary', style: 'width:100%;justify-content:center', onclick: go }, 'Đăng nhập'),
    el('a', { onclick: forgotInfo }, 'Quên mật khẩu?'));
  wrap.addEventListener('keydown', e => { if (e.key === 'Enter') go(); });
  setTimeout(() => un.focus(), 50);
}
function forgotInfo() {
  modal('Quên mật khẩu', el('div', { style: 'font-size:13px;line-height:1.65;color:var(--muted)' },
    el('p', { style: 'margin:0 0 10px' }, 'Nhờ một Super admin khác mở mục Tài khoản, chọn dòng của bạn và bấm "Đặt lại mật khẩu". Họ sẽ đưa bạn một mật khẩu tạm, bạn đăng nhập và hệ thống bắt đặt mật khẩu mới.'),
    el('p', { style: 'margin:0 0 6px' }, 'Nếu bạn là Super admin duy nhất, hãy ngồi tại máy server, mở cửa sổ lệnh (Administrator) rồi chạy:'),
    el('div', { class: 'pre' }, 'mam-server reset-admin <tài khoản>'),
    el('p', { style: 'margin:10px 0 0' }, 'Lệnh in ra mật khẩu tạm. Mọi lần đặt lại đều được ghi vào Nhật ký thao tác.')),
    [{ label: 'Đã hiểu', cls: 'primary', on: c => c() }]);
}
function forceChange() {
  if ($('.forced')) return;
  const np = input('', 'password'), cp = input('', 'password'), cur = input('', 'password');
  const f0 = field('Mật khẩu tạm hiện tại', cur), f1 = field('Mật khẩu mới', np, 'Ít nhất 8 ký tự, có chữ và số'), f2 = field('Nhập lại mật khẩu mới', cp);
  const close = modal('Bắt buộc đổi mật khẩu', el('div', { class: 'forced', style: 'display:flex;flex-direction:column;gap:12px' }, el('div', { style: 'font-size:12.5px;color:var(--muted);line-height:1.55' }, 'Bạn đang dùng mật khẩu tạm hoặc mật khẩu do quản trị viên đặt. Hãy đặt mật khẩu mới để tiếp tục.'), f0, f1, f2),
    [{ label: 'Đăng xuất', on: async () => { try { await api('POST', '/api/logout', {}); } catch (e) { } location.reload(); } },
     { label: 'Lưu mật khẩu mới', cls: 'primary', on: async c => {
        const a = setErr(f1, np.value.length < 8 ? 'Ít nhất 8 ký tự' : !/[A-Za-z]/.test(np.value) || !/\d/.test(np.value) ? 'Cần có cả chữ và số' : np.value === cur.value ? 'Phải khác mật khẩu cũ' : '');
        const b = setErr(f2, cp.value === np.value ? '' : 'Hai mật khẩu không khớp');
        if (!(a && b)) return;
        try { await api('POST', '/api/me/password', { current: cur.value, new: np.value }); me.mustChange = false; c(); toast('Đã đổi mật khẩu'); render(); } catch (e) { setErr(f0, e.message); }
      } }]);
  // không cho đóng bằng Esc, bấm ra ngoài hoặc nút X
  const back = $('.modal-back:last-of-type');
  back.querySelector('.modal-h .iconbtn').style.display = 'none';
  window.addEventListener('keydown', e => { if (e.key === 'Escape' && me && me.mustChange) e.stopImmediatePropagation(); }, true);
  back.addEventListener('click', e => { if (e.target === back) e.stopImmediatePropagation(); }, true);
}

/* ---------- khung ứng dụng ---------- */
const NAV = [['overview', 'Tổng quan'], ['alerts', 'Cảnh báo'], ['requests', 'Yêu cầu hỗ trợ'], ['chat', 'Chat với máy'], ['machines', 'Máy'], ['groups', 'Nhóm máy'], ['devices', 'Thiết bị mạng'], ['printers', 'Máy in & máy photo'], ['prntop', 'Máy in nhiều nhất'], ['policy', 'Chính sách'], ['security', 'Bảo mật & bản vá'], ['discover', 'Phát hiện máy'], ['net', 'Qua Internet'], ['inventory', 'Kiểm kê'], ['report', 'Báo cáo'], ['uptime', 'Thời gian hoạt động'], ['accounts', 'Tài khoản'], ['audit', 'Nhật ký thao tác'], ['settings', 'Cài đặt']];
const TITLES = {
  overview: ['Tổng quan', 'Toàn hệ thống · cập nhật trực tiếp'], machines: ['Máy', 'Danh sách, lọc, ra lệnh'], detail: ['Chi tiết máy', ''],
  groups: ['Nhóm máy', 'Sắp xếp máy theo khu vực hoặc phòng ban'], alerts: ['Cảnh báo', 'Nhiệt độ, CPU, ổ cứng, mất kết nối'],
  chat: ['Chat với máy', 'Nhắn hai chiều với người ngồi máy, hiện ngay trong cửa sổ MAM'], requests: ['Yêu cầu hỗ trợ', 'Người ngồi máy gửi lên từ cửa sổ MAM'], policy: ['Chính sách', 'USB, chặn web/ứng dụng, giờ dùng máy theo nhóm'],
  inventory: ['Kiểm kê', 'Phần cứng và ổ cứng từng máy'], security: ['Bảo mật & bản vá', 'Diệt virus và Windows Update — chỉ xem'],
  discover: ['Phát hiện máy', 'Quét mạng LAN tìm máy chưa cài agent'], devices: ['Thiết bị mạng', 'Camera, máy chấm công, switch — thiết bị không cài được agent'], printers: ['Máy in & máy photo', 'Bộ đếm, mực và lỗi của máy in nối mạng'], prntop: ['Máy in nhiều nhất', 'Xếp hạng theo số bản in ra trong kỳ'], net: ['Qua Internet', 'Dùng Console khi không ở trong mạng công ty'],
  report: ['Báo cáo', 'Tổng hợp theo khoảng thời gian, xuất CSV'], uptime: ['Thời gian hoạt động', 'Máy bật lúc nào, tắt lúc nào, tổng bao nhiêu giờ'],
  accounts: ['Tài khoản', 'Ai được vào Console'], audit: ['Nhật ký thao tác', 'Ai làm gì, lúc nào, từ máy nào'], settings: ['Cài đặt', 'Ngưỡng cảnh báo, thông báo, sao lưu, cách cài agent']
};
const isDark = () => document.documentElement.dataset.theme === 'dark' || (!document.documentElement.dataset.theme && matchMedia('(prefers-color-scheme: dark)').matches);
function applyTheme(x) {
  if (x) document.documentElement.dataset.theme = x; else delete document.documentElement.dataset.theme;
  $('#brandLogo').innerHTML = MissingLogo.svg({ size: 30, theme: isDark() ? 'dark' : 'light', badge: 'server', ring: 'var(--surface)' });
}
function go(v, id) { route.view = v; if (id) route.id = id; if (v === 'detail') route.tab = 'live'; $('#side').classList.remove('open'); $('#scrim').classList.remove('on'); renderNav(); render(); scrollTo(0, 0); }
let badges = { alerts: 0, requests: 0, chat: 0 };
// Số đỏ cạnh mục menu: cảnh báo đang mở và yêu cầu hỗ trợ mới (chưa ai nhận xử lý).
async function refreshBadges() {
  try {
    const [o, q, c] = await Promise.all([api('GET', '/api/overview'), api('GET', '/api/requests?status=new'), me.role === 'view' ? { unread: 0 } : api('GET', '/api/chat?unread=1')]);
    const n = { alerts: o.openAlerts || 0, requests: q.length, chat: c.unread || 0 };
    if (n.alerts !== badges.alerts || n.requests !== badges.requests || n.chat !== badges.chat) { badges = n; renderNav(); }
  } catch (e) { }
}
function renderNav() {
  const nav = $('#nav'); nav.innerHTML = '';
  NAV.forEach(([k, l]) => nav.append(el('button', { class: 'navitem' + (route.view === k || (k === 'machines' && route.view === 'detail') ? ' on' : ''), onclick: () => go(k) }, ico(ICONS[k]), el('span', {}, l), badges[k] ? el('span', { class: 'count badge-red' }, badges[k] > 99 ? '99+' : String(badges[k])) : null)));
}
function setWho() {
  const w = me.name.trim().split(/\s+/);
  const av = $('#avatar'); av.textContent = ((w[0][0] || '') + (w.length > 1 ? w[w.length - 1][0] : '')).toUpperCase(); av.style.backgroundImage = me.av ? 'url(/api/avatar/u/' + me.id + '?v=' + me.av + ')' : ''; av.style.backgroundSize = 'cover'; if (me.av) av.textContent = '';
  $('#whoName').textContent = me.name; $('#whoRole').textContent = t(ROLE[me.role] || '');
}
async function enter() {
  $('#app').hidden = false; setWho();
  try { settings = await api('GET', '/api/settings'); const g = await api('GET', '/api/groups'); groups = g.groups.map(x => x.name); } catch (e) { }
  try { // quay lại đúng trang đang xem trước lúc đổi ngôn ngữ
    const r = sessionStorage.getItem('mam-route');
    if (r) { sessionStorage.removeItem('mam-route'); const o = JSON.parse(r); if (VIEWS[o.view]) Object.assign(route, o); }
  } catch (e) { }
  renderNav(); render(); refreshBadges();
  if (!enter.played) { enter.played = 1; applyTheme(document.documentElement.dataset.theme); MissingLogo.intro({ target: '#brandLogo', word: '#site-word', theme: isDark() ? 'dark' : 'light', badge: 'server', ring: getComputedStyle(document.documentElement).getPropertyValue('--surface').trim() || undefined }); }
  clearInterval(timer); timer = setInterval(tick, 4000);
  if (me.mustChange) forceChange();
}
function tick() {
  if (me && !document.hidden) refreshBadges();
  if (document.hidden || $('.modal-back') || !me || me.mustChange) return;
  // tab Tiến trình/Ổ cứng nạp dữ liệu theo yêu cầu: làm mới tự động sẽ xóa kết quả vừa lấy
  if (route.view === 'chat' && (document.activeElement || {}).tagName === 'TEXTAREA' && document.activeElement.value) return;
  // đang mở một ô chọn thì đừng vẽ lại: danh sách xổ xuống sẽ bị đóng ngay giữa lúc chọn
  if ((document.activeElement || {}).tagName === 'SELECT') return;
  if (route.view === 'chat') { render(true); return; }
  if (route.view === 'detail' && (route.tab === 'procs' || route.tab === 'disk' || route.tab === 'up' || route.tab === 'err')) return;
  if (route.view === 'overview' || route.view === 'machines' || route.view === 'detail' || route.view === 'alerts' || route.view === 'printers') render(true);
}
let rendering = 0;
async function render(quiet) {
  const my = ++rendering, v = $('#view');
  const tt = route.view === 'detail' ? ['Chi tiết máy', ''] : TITLES[route.view];
  $('#pgTitle').textContent = t(tt[0]); $('#pgSub').textContent = t(tt[1]);
  const fresh = el('div', {});
  try { await VIEWS[route.view](fresh, quiet); } catch (e) { if (!quiet) fail(e); return; }
  if (my !== rendering) return;
  // giữ ô tìm kiếm và vị trí cuộn khi làm mới tự động
  const sc = scrollY, act = document.activeElement, keep = act && act.id ? act.id : null, selS = act && act.selectionStart;
  const SB = '.scrollbox,.tblwrap,.chat-log,.ov .card-b', keepTop = quiet ? [...v.querySelectorAll(SB)].map(n => n.scrollTop) : [];
  v.replaceChildren(...fresh.childNodes);
  if (quiet) { scrollTo(0, sc); v.querySelectorAll(SB).forEach((n, i) => { if (keepTop[i] != null && !(n.classList.contains('chat-log') && !chatKeep)) n.scrollTop = keepTop[i]; }); chatKeep = null; }
  if (keep) { const n = document.getElementById(keep); if (n) { n.focus(); try { n.setSelectionRange(selS, selS); } catch (e) { } } }
}

/* ---------- Tổng quan ---------- */
const VIEWS = {};
const OVF = { f: 'all', r: 'all', d: 'all' };
VIEWS.overview = async v => {
  const noChat = me.role === 'view';
  const [o, ml, rq, ch, dv] = await Promise.all([api('GET', '/api/overview'), api('GET', '/api/machines'), api('GET', '/api/requests?status='), noChat ? { convs: [], unread: 0 } : api('GET', '/api/chat'), api('GET', '/api/devices')]);
  const lim = { t: settings ? settings.temp : 85, d: settings ? settings.disk : 10 };
  // Vì sao máy này đỏ thì PHẢI NÓI RA. Thẻ chỉ vẽ CPU/RAM/nhiệt, nên máy đỏ vì ổ đĩa sắp đầy
  // trông như chẳng có lý do gì — đại ca nhìn vào chỉ thấy "Nghiêm trọng" rồi tự đoán.
  const level = m => {
    if (!m.online) return { lvl: 'off', vi: '' };
    const hot = m.temp != null && m.temp >= lim.t, rat = hot && m.temp >= lim.t + 5;
    const low = m.diskFree != null && m.diskFree <= lim.d, cpu = m.cpu != null && m.cpu >= 90;
    const vi = [];
    // Ổ sắp hỏng để ĐẦU dòng lý do: nó nặng hơn hẳn mấy cái kia. Ổ đầy thì dọn được, CPU cao thì
    // tắt tiến trình được, còn ổ sắp chết là phải thay — không nói ra thì máy nằm im tới lúc mất dữ liệu.
    if (m.diskBad) vi.push(t('ổ cứng sắp hỏng') + ': ' + m.diskBad);
    if (low) vi.push(t('ổ đĩa chỉ còn trống {0}%', num(m.diskFree)));
    if (hot) vi.push(t('nhiệt {0}°C, ngưỡng {1}°C', num(m.temp), lim.t));
    if (cpu) vi.push(t('CPU {0}%', num(m.cpu)));
    return { lvl: m.diskBad || rat || low ? 'crit' : hot || cpu ? 'warn' : 'ok', vi: vi.join(' · ') };
  };
  const items = ml.map(m => ({ m, ...level(m) })).sort((a, b) => ({ crit: 0, warn: 1, ok: 2, off: 3 }[a.lvl] - { crit: 0, warn: 1, ok: 2, off: 3 }[b.lvl]));
  const n = k => items.filter(x => x.lvl === k).length;
  const ovk = [['Tổng máy', 'var(--accent)', o.total, 'đã cài agent'], ['Đang online', 'var(--good)', o.online, o.total ? t('{0}% số máy', Math.round(o.online / o.total * 100)) : '—'],
    ['Cảnh báo mở', 'var(--warn)', o.openAlerts, 'cần xử lý'], ['Máy quá nhiệt', 'var(--crit)', o.hot, t('vượt ngưỡng {0}°C', lim.t)]]
    .map(([l, c, val, sub]) => el('div', { class: 'ovk-i' }, el('b', { style: 'color:' + c }, String(val)), el('div', {}, el('span', {}, l), el('small', {}, sub))));
  const kpiRow = el('div', { class: 'ovk' }, ovk); // số liệu tổng nằm đầu thẻ Sức khỏe (bố cục: 1 khối dọc bên trái + 4 thẻ 2×2 bên phải)
  const emptyNote = !o.total ? el('div', {}, infoNote('Chưa có máy nào. Cài MAM Agent trên máy client (xem mục Cài đặt) và máy sẽ tự hiện ở đây sau vài giây, không cần đăng nhập hay duyệt.')) : null;
  const mb = (m, l, val, c) => el('div', {}, el('span', {}, l, el('b', {}, m.online && val != null ? num(val) + (l === 'Nhiệt' ? '°C' : '%') : '--')), el('div', { class: 'bar', style: 'max-width:none;height:5px' }, el('i', { style: 'width:' + Math.min(100, m.online && val != null ? val : 0) + '%;background:' + c })));
  const L = { ok: 'Ổn', warn: 'Cần chú ý', crit: 'Nghiêm trọng', off: 'Offline' }, DOT = { ok: 'var(--good)', warn: 'var(--warn)', crit: 'var(--crit)', off: 'var(--faint)' };
  const shown = items.filter(x => OVF.f === 'all' || x.lvl === OVF.f);
  const tiles = shown.map(({ m, lvl, vi }) => el('div', { class: 'tile ' + lvl, onclick: () => go('detail', m.id) },
    el('div', { class: 'th' }, el('span', { class: 'dot', style: 'background:' + DOT[lvl] }), el('div', { style: 'min-width:0;flex:1' }, el('b', {}, m.name), el('small', {}, m.group || 'Chưa phân nhóm')), pill(lvl === 'crit' ? 'crit' : lvl === 'ok' ? 'ok' : lvl === 'off' ? 'off' : 'warn', L[lvl])),
    el('div', { class: 'ms' }, mb(m, 'CPU', m.cpu, 'var(--accent)'), mb(m, 'RAM', m.ram, '#6a5ae0'), mb(m, 'Nhiệt', m.temp, col(m.temp, 70, lim.t))),
    vi ? el('div', { class: 'tile-vi' }, vi) : null));
  const chip = (k, l, c, cnt) => el('button', { class: 'ovchip' + (OVF.f === k ? ' on' : ''), onclick: () => { OVF.f = k; render(); } }, c ? el('i', { style: 'background:' + c }) : null, l, el('b', {}, String(cnt)));
  const health = el('div', { class: 'card' }, el('div', { class: 'card-h', style: 'flex-wrap:wrap' }, el('h3', {}, 'Sức khỏe từng máy'), el('div', { style: 'flex:1' }),
    el('div', { class: 'ovchips' }, chip('all', 'Tất cả', null, items.length), chip('crit', 'Nghiêm trọng', 'var(--crit)', n('crit')), chip('warn', 'Cần chú ý', 'var(--warn)', n('warn')), chip('off', 'Offline', 'var(--faint)', n('off')))),
    el('div', { class: 'card-b' }, el('div', { class: 'tiles scrollbox' }, tiles.length ? tiles : el('div', { class: 'empty' }, ml.length ? 'Không có máy nào ở mức này' : 'Chưa có máy')),
      ''));
  const rowCss = 'display:flex;gap:11px;align-items:flex-start;padding:9px 0;border-top:1px solid var(--border);cursor:pointer';
  const alerts = card('Cảnh báo gần đây', null, el('div', { class: 'scrollbox short' }, (o.recent || []).length ? o.recent.map(a => el('div', { style: rowCss, onclick: () => a.machine === '__server' ? go('settings') : a.machine.startsWith('__dev-') ? go('devices') : go('detail', a.machine) },
    pill(a.sev === 'crit' ? 'crit' : 'warn', a.sev === 'crit' ? 'Nghiêm trọng' : 'Cảnh báo'), el('div', { style: 'flex:1;min-width:0' }, el('b', {}, a.name), el('div', { style: 'font-size:12.5px;color:var(--muted)' }, a.msg)), el('span', { style: 'font-size:12px;color:var(--faint)' }, ago(a.opened)))) : el('div', { class: 'empty' }, 'Không có cảnh báo đang mở')),
    el('button', { class: 'btn', style: 'padding:2px 9px;font-size:12px', onclick: () => go('alerts') }, 'Xem tất cả'));
  const cnt = s => rq.filter(q => q.status === s).length;
  const ord = { new: 0, working: 1, done: 2 }, SL = { new: ['new', 'Mới'], working: ['work', 'Đang xử lý'], done: ['done', 'Xong'] };
  const open = rq.filter(q => OVF.r === 'all' || q.status === OVF.r).sort((a, b) => (a.status !== 'done' && !!b.urgent) - (b.status !== 'done' && !!a.urgent) || ord[a.status] - ord[b.status] || String(b.created).localeCompare(String(a.created)));
  const rcnt = (k, l, c) => el('button', { class: 'ovp ' + c + (OVF.r === k ? ' on' : ''), onclick: () => { OVF.r = k; render(); } }, el('b', {}, String(k === 'all' ? rq.length : cnt(k))), l);
  const reqCard = !rq.some(q => q.status !== 'done') ? null : card('Yêu cầu hỗ trợ', null, el('div', { class: 'scrollbox short' }, open.length ? open.slice(0, 60).map(q => el('div', { style: rowCss, onclick: () => go('requests') },
    el('span', { class: 'ovp ' + SL[q.status][0], style: 'flex:none;margin-top:1px' }, SL[q.status][1]),
    el('div', { style: 'flex:1;min-width:0;font-size:13px' }, q.urgent && q.status !== 'done' ? el('b', { style: 'color:var(--crit)' }, t('Gấp') + ' · ') : null, el('b', {}, q.name), el('span', { style: 'color:var(--muted)' }, ' · ' + q.text)), el('span', { style: 'font-size:12px;color:var(--faint);white-space:nowrap' }, ago(q.created)))) : el('div', { class: 'empty' }, 'Không có yêu cầu nào')),
    el('div', { class: 'ovpills' }, rcnt('all', 'Tất cả', 'all'), rcnt('new', 'Mới', 'new'), rcnt('working', 'Đang xử lý', 'work'), rcnt('done', 'Xong', 'done')));
  const unread = ch.convs.filter(c => c.unread);
  const chatCard = (noChat || !unread.length) ? null : card('Tin nhắn chưa đọc', null, el('div', { class: 'scrollbox short' }, unread.length ? unread.map(c => el('div', { style: rowCss, onclick: () => { chatSel = c.id; go('chat'); } },
    el('div', { style: 'flex:1;min-width:0' }, el('b', {}, c.name), el('div', { class: 'chat-last' }, c.last)), el('span', { class: 'count badge-red' }, String(c.unread)))) : el('div', { class: 'empty' }, 'Không có tin nhắn mới')),
    el('button', { class: 'btn', style: 'padding:3px 10px;font-size:12px', onclick: () => go('chat') }, 'Mở chat'));
  const gr = Object.entries(o.groups || {}).sort((a, b) => a[0].localeCompare(b[0]));
  const groupsCard = card('Máy online theo nhóm', null, el('div', { class: 'scrollbox short', style: 'display:flex;flex-direction:column;gap:10px' }, gr.length ? gr.map(([nm, s]) => el('div', { style: 'display:flex;align-items:center;gap:10px;cursor:pointer', onclick: () => { MF.group = nm === 'Chưa phân nhóm' ? '__none' : nm; go('machines'); } },
    el('div', { style: 'width:130px;font-size:13px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis' }, nm), el('div', { class: 'bar', style: 'max-width:none' }, el('i', { style: 'width:' + (s.Total ? s.Online / s.Total * 100 : 0) + '%;background:' + (s.Online === s.Total ? 'var(--good)' : s.Online / s.Total >= 0.6 ? 'var(--warn)' : 'var(--crit)') })), el('span', { class: 'mono', style: 'font-size:12.5px;min-width:56px;text-align:right' }, s.Online + '/' + s.Total))) : el('div', { class: 'empty' }, 'Chưa có dữ liệu')));
  // Thiết bị mạng (camera, máy chấm công, switch). Chưa khai cái nào thì giấu thẻ đi.
  // Dải chip lọc giống thẻ Sức khỏe từng máy: bấm một cái là lọc ngay trong thẻ.
  const dn = k => dv.filter(d => devHop(d, k)).length;
  const dchip = (k, l, c) => el('button', { class: 'ovchip' + (OVF.d === k ? ' on' : ''), onclick: () => { OVF.d = k; render(); } },
    c ? el('i', { style: 'background:' + c }) : null, t(l), el('b', {}, String(k === 'all' ? dv.length : dn(k))));
  const dvShown = dv.filter(d => devHop(d, OVF.d)).sort((a, b) => devXau(a) - devXau(b) || tenTB(a).localeCompare(tenTB(b)));
  const devCard = !dv.length ? null : el('div', { class: 'card ovcao' }, // thẻ này cần chỗ nhất nên cho cao gấp đôi
    el('div', { class: 'card-h', style: 'flex-wrap:wrap' }, el('h3', {}, 'Thiết bị mạng'), el('div', { style: 'flex:1' }),
      el('div', { class: 'ovchips' }, dchip('all', 'Tất cả', null), dchip('down', 'Mất kết nối', 'var(--crit)'),
        dchip('tung', 'Đã từng mất kết nối', 'var(--warn)'), dchip('novideo', 'Không ra hình', 'var(--warn)')),
      el('button', { class: 'btn', style: 'padding:2px 9px;font-size:12px;margin-left:8px', onclick: () => go('devices') }, 'Xem tất cả')),
    el('div', { class: 'card-b' }, el('div', { class: 'scrollbox short' }, dvShown.length
      ? dvShown.map(d => { const [cls, lbl, sub] = devState(d);
        return el('div', { style: rowCss, onclick: () => go('devices') }, pill(cls, t(lbl)),
          el('div', { style: 'flex:1;min-width:0' }, el('b', {}, tenTB(d)), el('div', { style: 'font-size:12.5px;color:var(--muted)' }, d.ip + (nhomCua(d).length ? ' · ' + nhomCua(d).map(g => t(g)).join(', ') : ''))),
          el('span', { style: 'font-size:12px;color:var(--faint);white-space:nowrap' }, d.since ? ago(d.since) : '')); })
      : el('div', { class: 'empty' }, t('Không có thiết bị nào ở mức này')))));
  // một trang: không cuộn cả trang, mỗi thẻ tự cuộn bên trong
  v.append(el('div', { class: 'ov' }, kpiRow, emptyNote, el('div', { class: 'ovmain' }, health, el('div', { class: 'ovside' }, devCard, reqCard, chatCard))));
};

/* ---------- Máy ---------- */
const MF = { q: '', group: 'all', status: 'all', lim: 100, sel: new Set() };
const cmdLabels = { lock: 'Khóa màn hình', restart: 'Khởi động lại', shutdown: 'Tắt máy', wol: 'Bật máy (WoL)', message: 'Gửi tin nhắn', clean: 'Dọn file rác', freeram: 'Giải phóng RAM' };
function sendCmd(ids, type, args, label) {
  return api('POST', ids.length === 1 ? '/api/machines/' + ids[0] + '/command' : '/api/machines/bulk', ids.length === 1 ? { type, args } : { ids, type, args }).then(r => {
    let m = t('{0}: đã gửi cho {1} máy', t(cmdLabels[type] || type), r.sent.length);
    if (r.offline && r.offline.length) m += ' · ' + t('{0} máy offline bị bỏ qua', r.offline.length);
    if (r.denied && r.denied.length) m += ' · ' + t('{0} máy ngoài phạm vi của bạn', r.denied.length);
    toast(m, (r.offline && r.offline.length) || (r.denied && r.denied.length) ? 'warn' : '');
  }).catch(fail);
}
// fixCmd: tự sửa chữa trên một máy (dọn file rác / giải phóng RAM), chờ máy trả kết quả rồi báo.
async function fixCmd(m, type) {
  toast(t('Đang gửi lệnh tới {0}…', m.name));
  try { const d = await runInfoCmd(m.id, type); toast(trErr(d.result || '') || t('Xong'), d.status === 'failed' ? 'warn' : ''); } catch (e) { fail(e); }
}
// runInfoCmd: gửi lệnh procs/smart tới một máy và chờ kết quả (tối đa ~15 giây).
async function runInfoCmd(mid, type) {
  const r = await api('POST', '/api/machines/' + mid + '/command', { type, args: {} });
  const cid = r.cmds && r.cmds[mid];
  if (!cid) throw new Error((r.offline && r.offline.length) ? 'Máy offline' : 'Không gửi được lệnh');
  for (let i = 0; i < 30; i++) {
    await new Promise(res => setTimeout(res, 500));
    const d = await api('GET', '/api/machines/' + mid + '/cmd/' + cid);
    if (d.status === 'done' || d.status === 'failed') return d;
  }
  throw new Error('Máy chưa trả lời, hãy thử lại');
}
function msgModal(ids) {
  const ta = el('textarea', { class: 'input', rows: 3, maxlength: 300, placeholder: 'Nội dung hiện trên màn hình máy (tối đa 300 ký tự)', style: 'width:100%' });
  const f = field('Tin nhắn', ta);
  modal(t('Gửi tin nhắn tới {0} máy', ids.length), f, [{ label: 'Hủy', on: c => c() }, { label: 'Gửi', cls: 'primary', on: c => { if (!setErr(f, ta.value.trim() ? '' : 'Nhập nội dung')) return; c(); sendCmd(ids, 'message', { text: ta.value }); } }]);
}
function groupModal(ids, after) {
  const s = select([['', 'Chưa phân nhóm'], ...groups.map(g => [g, g])], '');
  modal(t('Chuyển {0} máy sang nhóm', ids.length), field('Nhóm', s), [{ label: 'Hủy', on: c => c() }, { label: 'Chuyển', cls: 'primary', on: async c => { try { await api('POST', '/api/machines/bulk', { ids, type: 'group', group: s.value }); c(); toast('Đã chuyển nhóm'); MF.sel.clear(); after ? after() : render(); } catch (e) { fail(e); } } }]);
}
function dangerCmd(ids, type, name) {
  confirmBox(t(cmdLabels[type]) + '?', t(type === 'shutdown' ? 'Tắt {0}. Người đang dùng máy sẽ bị ngắt sau 10 giây và việc này được ghi vào nhật ký.' : 'Khởi động lại {0}. Người đang dùng máy sẽ bị ngắt sau 10 giây và việc này được ghi vào nhật ký.', name), t(cmdLabels[type]), true, () => sendCmd(ids, type));
}
const osBadge = s => (s || '').replace(/^Windows ·\s*/, '').replace(/Microsoft /, '').slice(0, 28) || '—';
VIEWS.machines = async (v, quiet) => {
  const [list, gl] = await Promise.all([api('GET', '/api/machines'), api('GET', '/api/groups')]);
  groups = gl.groups.map(x => x.name);
  const q = MF.q.trim().toLowerCase();
  const rows = list.filter(m => (MF.group === 'all' || (MF.group === '__none' ? !m.group : m.group === MF.group)) && (MF.status === 'all' || (MF.status === 'on') === m.online) && (!q || (m.name + ' ' + m.ip + ' ' + m.mac + ' ' + (m.user || '')).toLowerCase().includes(q)));
  const search = el('input', { class: 'input grow', id: 'msearch', type: 'search', placeholder: 'Tìm theo tên máy, IP, MAC, người dùng…', value: MF.q, oninput: e => { MF.q = e.target.value; MF.lim = 100; render(true); } });
  v.append(el('div', { class: 'filters' }, search,
    select([['all', 'Tất cả nhóm'], ['__none', 'Chưa phân nhóm'], ...groups.map(g => [g, g])], MF.group, x => { MF.group = x; MF.lim = 100; render(); }),
    select([['all', 'Mọi trạng thái'], ['on', 'Đang online'], ['off', 'Offline']], MF.status, x => { MF.status = x; render(); }),
    el('span', { style: 'color:var(--muted);font-size:12.5px' }, t('{0} / {1} máy', rows.length, list.length))));
  const sel = [...MF.sel].filter(id => list.some(m => m.id === id));
  MF.sel = new Set(sel);
  if (sel.length && canWrite()) {
    const b = (l, ty, fn) => el('button', { class: 'btn', onclick: fn || (() => sendCmd(sel, ty)) }, l);
    v.append(el('div', { class: 'card', style: 'margin-top:12px;border-color:var(--accent)' }, el('div', { class: 'card-b', style: 'display:flex;flex-wrap:wrap;gap:9px;align-items:center' },
      el('b', {}, t('Đã chọn {0} máy', sel.length)), b('Khóa màn hình', 'lock'), b('Gửi tin nhắn', 'message', () => msgModal(sel)), b('Bật máy (WoL)', 'wol'), b('Dọn file rác', 'clean'), b('Giải phóng RAM', 'freeram'),
      b('Khởi động lại', 'restart', () => dangerCmd(sel, 'restart', t('{0} máy', sel.length))), b('Tắt máy', 'shutdown', () => dangerCmd(sel, 'shutdown', t('{0} máy', sel.length))),
      b('Chuyển nhóm', null, () => groupModal(sel)), el('button', { class: 'btn', onclick: () => { MF.sel.clear(); render(); } }, 'Bỏ chọn'))));
  }
  const shown = rows.slice(0, MF.lim);
  const allOn = shown.length && shown.every(m => MF.sel.has(m.id));
  const head = [{ t: canWrite() ? el('input', { type: 'checkbox', class: 'sel', checked: allOn, onclick: e => { e.stopPropagation(); shown.forEach(m => e.target.checked ? MF.sel.add(m.id) : MF.sel.delete(m.id)); render(true); } }) : '' }, 'Máy', { t: 'Nhóm', cls: 'hide-s' }, { t: 'IP', cls: 'hide-s' }, 'Trạng thái', 'CPU', { t: 'Nhiệt độ', cls: 'hide-s' }, { t: 'Ổ trống', cls: 'hide-s' }, canWrite() ? 'Điều khiển' : ''];
  const qb = (l, tip, fn, red) => el('button', { class: 'btn', title: tip, style: 'padding:3px 9px;font-size:12px;margin-right:5px' + (red ? ';color:var(--crit)' : ''), onclick: fn }, l);
  const trs = shown.map(m => el('tr', { onclick: () => go('detail', m.id) },
    el('td', { onclick: e => e.stopPropagation() }, canWrite() ? el('input', { type: 'checkbox', class: 'sel', checked: MF.sel.has(m.id), onclick: e => { e.target.checked ? MF.sel.add(m.id) : MF.sel.delete(m.id); render(true); } }) : ''),
    el('td', {}, el('div', { style: 'font-weight:600' }, m.name), el('div', { style: 'font-size:11.5px;color:var(--faint)' }, osBadge(m.os))),
    el('td', { class: 'hide-s' }, m.group || el('span', { style: 'color:var(--faint)' }, 'Chưa phân nhóm')),
    el('td', { class: 'hide-s mono' }, m.ip || '—'),
    el('td', {}, m.online ? pill('ok', 'Online') : pill('off', 'Offline')),
    el('td', {}, m.online ? bar(m.cpu, 70, 90) : '—'),
    el('td', { class: 'hide-s mono' }, m.online && m.temp != null ? el('span', { style: 'color:' + col(m.temp, 70, settings ? settings.temp : 85) }, num(m.temp) + '°C') : '—'),
    el('td', { class: 'hide-s mono' }, m.diskFree != null ? el('span', { style: 'color:' + (m.diskFree <= (settings ? settings.disk : 10) ? 'var(--crit)' : 'inherit') }, num(m.diskFree) + '%') : '—'),
    canWrite() ? el('td', { style: 'white-space:nowrap', onclick: e => e.stopPropagation() }, m.canControl ? (m.online ? [
      qb('Khóa', 'Khóa màn hình', () => sendCmd([m.id], 'lock')), qb('Nhắn', 'Gửi tin nhắn', () => msgModal([m.id])),
      qb('Khởi động lại', 'Khởi động lại', () => dangerCmd([m.id], 'restart', m.name)), qb('Tắt', 'Tắt máy', () => dangerCmd([m.id], 'shutdown', m.name), true)] :
      [qb('Bật máy', 'Bật máy (WoL)', () => sendCmd([m.id], 'wol'))]) : el('span', { style: 'color:var(--faint);font-size:12px' }, 'ngoài nhóm')) : null));
  v.append(el('div', { class: 'card', style: 'margin-top:12px' }, el('div', { class: 'card-b', style: 'padding:0 16px 8px' }, table(head, trs, list.length ? 'Không có máy nào khớp bộ lọc' : 'Chưa có máy nào. Cài MAM Agent trên máy client, máy sẽ tự hiện ở đây.'))));
  if (rows.length > MF.lim) v.append(el('div', { style: 'text-align:center;margin-top:10px' }, el('button', { class: 'btn', onclick: () => { MF.lim += 200; render(true); } }, t('Hiện thêm ({0} máy nữa)', rows.length - MF.lim))));
};

/* ---------- Chi tiết máy ---------- */
function spark(vals, color, max) {
  const pts = vals.filter(x => x != null && x >= 0);
  if (pts.length < 2) return el('div', { style: 'height:46px;color:var(--faint);font-size:12px;padding-top:14px' }, 'Đang thu thập số liệu…');
  const mx = max || Math.max(...pts, 1), w = 300, h = 46, n = vals.length;
  const d = vals.map((x, i) => x == null || x < 0 ? null : (i / (n - 1) * w).toFixed(1) + ',' + (h - 3 - x / mx * (h - 6)).toFixed(1)).filter(Boolean).join(' ');
  return el('div', { html: '<svg class="spark" viewBox="0 0 ' + w + ' ' + h + '" preserveAspectRatio="none"><polyline fill="none" stroke="' + color + '" stroke-width="1.8" stroke-linejoin="round" points="' + d + '"/></svg>' });
}
// Biểu đồ nhanh: trang chi tiết tự nạp lại mỗi 4 giây, mỗi lần nạp mà máy vừa báo cáo mới thì giữ lại một mẫu.
// 48 mẫu × 5 giây = 4 phút. Chỉ nằm trong trình duyệt: đóng trang là mất, server không tốn gì.
const FAST = { id: null, at: null, s: [] };
const FAST_MAX = 48;
function fastPush(m) {
  if (FAST.id !== m.id) { FAST.id = m.id; FAST.s = []; FAST.at = null; }
  const at = m.lastSeen || '';
  if (!m.online || at === FAST.at) return;
  FAST.at = at;
  FAST.s.push({ cpu: m.cpu, ram: m.ram, temp: m.temp });
  if (FAST.s.length > FAST_MAX) FAST.s = FAST.s.slice(-FAST_MAX);
}
let liveSpan = 'fast'; // 'fast' = 4 phút (mẫu 5 giây), 'slow' = 4 giờ (mẫu 30 giây)
try { if (localStorage.getItem('mam-live-span') === 'slow') liveSpan = 'slow'; } catch (e) { }
function liveCard(name, big, unit, color, hist) { return el('div', { class: 'livecard' }, el('div', { class: 'top' }, el('span', { class: 'nm' }, name), el('span', { class: 'big' }, big, el('small', { style: 'font-size:13px;color:var(--faint);margin-left:2px' }, unit))), spark(hist, color, unit === '°C' ? 110 : 100)); }
const srow = (k, val) => el('div', { class: 'srow' }, el('span', {}, k), el('b', { style: 'font-weight:600;text-align:right;max-width:62%;word-break:break-word' }, val == null || val === '' ? '—' : String(val)));

VIEWS.detail = async (v, quiet) => {
  let m;
  try { m = await api('GET', '/api/machines/' + route.id); } catch (e) { go('machines'); throw e; }
  $('#pgTitle').textContent = m.name; $('#pgSub').textContent = t(m.group || 'Chưa phân nhóm') + ' · ' + (m.ip || '—');
  const hw = m.hw || {}, ctl = m.canControl && canWrite();
  const off = !m.online;
  const btn = (l, fn, cls) => el('button', { class: 'btn ' + (cls || ''), onclick: fn }, l);
  const bar1 = el('div', { class: 'toolbar', style: 'margin-top:12px' },
    ctl && !off ? [btn('Khóa màn hình', () => sendCmd([m.id], 'lock')), btn('Gửi tin nhắn', () => msgModal([m.id])), btn('Khởi động lại', () => dangerCmd([m.id], 'restart', m.name)), btn('Tắt máy', () => dangerCmd([m.id], 'shutdown', m.name)), btn('Dọn file rác', () => fixCmd(m, 'clean')), btn('Giải phóng RAM', () => fixCmd(m, 'freeram'))] : null,
    ctl && off ? btn('Bật máy (WoL)', () => sendCmd([m.id], 'wol')) : null,
    ctl ? [btn('Đổi nhóm', () => groupModal([m.id], () => render())), btn('Đổi tên', () => renameModal(m))] : null,
    isSuper() ? btn('Thu hồi token', () => confirmBox('Thu hồi máy này?', t('Máy {0} sẽ bị gỡ khỏi hệ thống và agent không báo cáo được nữa. Cài lại agent mới đăng ký lại được.', m.name), 'Thu hồi', true, async () => { try { await api('DELETE', '/api/machines/' + m.id); toast(t('Đã thu hồi {0}', m.name)); go('machines'); } catch (e) { fail(e); } }), 'danger') : null);
  v.append(el('button', { class: 'back', onclick: () => go('machines') }, '← Danh sách máy'),
    el('div', { class: 'dhead', style: 'margin-top:6px' }, el('div', { class: 'title' }, el('h2', { style: 'font-size:20px' }, m.name), m.online ? pill('ok', 'Online') : pill('off', 'Offline')),
      el('span', { style: 'color:var(--muted);font-size:13px' }, t('Người dùng: {0} · chạy được {1} · agent {2}', m.user || '—', uptime(m.uptime), m.ver || '—') + (off ? ' · ' + t('báo cáo cuối {0}', ago(m.lastSeen)) : ''))),
    bar1);
  if (!m.canControl && me.role === 'tech') v.append(el('div', { style: 'margin-top:12px' }, infoNote('Máy này ngoài nhóm được giao cho bạn nên chỉ xem được, không ra lệnh.')));
  v.append(el('div', { class: 'card', style: 'margin-top:12px' }, el('div', { class: 'card-h' }, el('h3', {}, 'Remote desktop'), el('span', { class: 'sub' }, 'ID TeamViewer/AnyDesk hoặc địa chỉ RDP, tự ghi')),
    el('div', { class: 'card-b', style: 'display:flex;gap:8px;align-items:center;flex-wrap:wrap' },
      m.remoteNote ? el('span', { class: 'mono', style: 'background:var(--surface-2);padding:6px 10px;border-radius:7px' }, m.remoteNote) : el('span', { style: 'color:var(--faint)' }, 'Chưa có — cài TeamViewer/AnyDesk hoặc bật RDP trên máy này rồi ghi ID/địa chỉ vào đây để lần sau bấm mở nhanh'),
      m.remoteNote ? btn('Sao chép', () => { try { navigator.clipboard.writeText(m.remoteNote); toast('Đã sao chép'); } catch (e) { toast('Hãy chọn và chép thủ công', 'warn'); } }) : null,
      ctl ? btn(m.remoteNote ? 'Sửa' : '+ Thêm', () => remoteNoteModal(m)) : null)));
  v.append(el('div', { class: 'card', style: 'margin-top:12px' }, el('div', { class: 'card-h' }, el('h3', {}, 'Xem màn hình'), el('span', { class: 'sub' }, 'phải được người ngồi máy đồng ý, hoặc nhập mật khẩu điều khiển từ xa')),
    el('div', { class: 'card-b', style: 'display:flex;gap:10px;align-items:center;flex-wrap:wrap' },
      el('span', { style: 'color:var(--faint);font-size:12.5px' }, 'Máy sẽ hiện hộp thoại xin phép, hoặc vào thẳng nếu bạn nhập đúng mật khẩu điều khiển từ xa. Người ngồi máy luôn bấm Dừng ngay được bất cứ lúc nào.'),
      ctl && !off ? btn('Xin xem màn hình', () => openRemote(m)) : el('span', { style: 'color:var(--faint)' }, off ? 'Máy offline' : 'Ngoài phạm vi của bạn'))));
  const tabs = el('div', { class: 'tabs', style: 'margin-top:14px' }, [['live', 'Giám sát'], ['hw', 'Phần cứng'], ['disk', 'Ổ cứng'], ['apps', 'Phần mềm'], ['procs', 'Tiến trình'], ['cmd', 'Lệnh gần đây'], ['up', 'Thời gian hoạt động'], ['err', 'Lỗi của máy']].map(([k, l]) => el('button', { class: 'tab' + (route.tab === k ? ' on' : ''), onclick: () => { route.tab = k; render(); } }, l)));
  v.append(tabs);
  const body = el('div', { style: 'margin-top:14px' }); v.append(body);
  const H = m.hist || [];
  fastPush(m);
  if (route.tab === 'live') {
    if (off) body.append(infoNote('Máy đang offline: số liệu bên dưới dừng ở lần báo cáo cuối.'));
    const fast = liveSpan === 'fast', G = fast ? FAST.s : H;
    const spanBtn = (k, l) => el('button', { class: 'btn' + (liveSpan === k ? ' primary' : ''), style: 'padding:4px 10px;font-size:12px', onclick: () => { liveSpan = k; try { localStorage.setItem('mam-live-span', k); } catch (e) { } render(); } }, l);
    body.append(el('div', { style: 'display:flex;gap:6px;align-items:center;margin-top:12px' }, spanBtn('fast', '4 phút'), spanBtn('slow', '4 giờ')));
    body.append(el('div', { class: 'live', style: off ? 'margin-top:12px;opacity:.6' : 'margin-top:12px' },
      liveCard('CPU', num(m.cpu), '%', 'var(--accent)', G.map(s => s.cpu)),
      liveCard('RAM', num(m.ram), '%', 'var(--good)', G.map(s => s.ram)),
      liveCard('Nhiệt độ bo mạch (ACPI)', m.temp != null ? num(m.temp) : 'N/A', m.temp != null ? '°C' : '', 'var(--crit)', G.map(s => s.temp)),
      el('div', { class: 'livecard' }, el('div', { class: 'top' }, el('span', { class: 'nm' }, 'Ổ đĩa')), (m.disks || []).map(d => { const used = d.totalGB ? 100 - d.freeGB / d.totalGB * 100 : 0; return el('div', { style: 'margin-top:9px' }, el('div', { style: 'display:flex;justify-content:space-between;font-size:12.5px' }, el('b', {}, d.name), el('span', { class: 'mono' }, t('{0} / {1} GB trống', num(d.freeGB, 0), num(d.totalGB, 0)))), el('div', { class: 'bar', style: 'max-width:none;margin-top:4px' }, el('i', { style: 'width:' + used + '%;background:' + col(used, 80, 100 - (settings ? settings.disk : 10)) }))); }))));
    if (m.temp == null) body.append(el('div', { style: 'margin-top:12px' }, infoNote('Không đọc được nhiệt độ CPU qua Windows (nhiều máy không công khai cảm biến này). Các mục khác vẫn hoạt động bình thường.')));
    body.append(el('div', { style: 'margin-top:12px;font-size:12px;color:var(--faint)' }, fast
      ? 'Biểu đồ vẽ theo từng lần máy báo về (khoảng 5 giây), 4 phút gần nhất kể từ lúc bạn mở trang này.'
      : 'Biểu đồ lấy mẫu mỗi 30 giây, giữ tối đa 4 giờ gần nhất kể từ lúc server chạy.'));
  } else if (route.tab === 'up') {
    body.append(await upDetail(m.id));
  } else if (route.tab === 'err') {
    body.append(await errTab(m));
  } else if (route.tab === 'hw') {
    const rows = [['Tên máy', m.name], ['Hệ điều hành', hw.os || m.os], ['Phiên bản', hw.osBuild], ['Kiến trúc', hw.arch], ['Hãng và model', hw.model], ['CPU', hw.cpu], ['Nhân / luồng', hw.cores ? hw.cores + ' / ' + (hw.threads || '—') : null], ['RAM', ramText(hw, true) || null], ['Card đồ họa', hw.gpu], ['Bo mạch chủ', hw.board], ['BIOS', hw.bios], ['Số serial', hw.serial], ['Địa chỉ IP', (hw.ips || [m.ip]).join(', ')], ['Địa chỉ MAC', (hw.macs || [m.mac]).join(', ')], ['Miền / nhóm làm việc', hw.domain], ['Đăng ký lúc', fmtDT(m.registered)]];
    body.append(card('Thông tin máy', 'agent tự đọc, cập nhật mỗi giờ', el('div', { class: 'cols' }, [rows.slice(0, 8), rows.slice(8)].map(r => el('div', {}, r.map(x => srow(x[0], x[1])))))));
  } else if (route.tab === 'disk') {
    const ds = hw.disks || [];
    if (hw.smartFail) body.append(el('div', { style: 'margin-bottom:12px' }, infoNote('Windows báo có ổ cứng dự báo sắp hỏng (S.M.A.R.T). Hãy sao lưu dữ liệu và thay ổ sớm.')));
    body.append(card('Ổ cứng vật lý', 'sức khỏe theo chỉ số S.M.A.R.T của ổ', table(['Ổ', 'Loại', 'Dung lượng', 'Tình trạng', 'Nhiệt độ', 'Mòn', 'Giờ chạy'], ds.map(d => el('tr', { class: 'nohover' }, el('td', {}, el('div', { style: 'font-weight:600' }, d.model), el('div', { style: 'font-size:11.5px;color:var(--faint)' }, d.serial || '')), el('td', {}, d.type || '—'), el('td', { class: 'mono' }, d.sizeGB ? d.sizeGB + ' GB' : '—'),
      el('td', {}, d.health ? pill(diskPill(d.health), diskNhan(d)) : pill('warn', 'Không rõ'), d.note ? el('div', { style: 'font-size:11.5px;color:var(--muted);margin-top:2px' }, t(d.note)) : null), el('td', { class: 'mono' }, d.tempC != null ? d.tempC + '°C' : '—'),
      el('td', { class: 'mono' }, d.wear != null ? d.wear + '%' : '—'), el('td', { class: 'mono' }, d.hours != null ? t('{0} giờ', d.hours) : '—'))), 'Agent chưa gửi thông tin ổ cứng')));
    if (ctl && !off) {
      const smartBox = el('div', { style: 'margin-top:12px' });
      body.append(el('div', { style: 'margin-top:12px' }, el('button', { class: 'btn', onclick: async () => {
        smartBox.innerHTML = ''; smartBox.append(el('div', { style: 'color:var(--muted);font-size:12.5px' }, 'Đang đọc S.M.A.R.T, có thể mất vài giây…'));
        try {
          const d = await runInfoCmd(m.id, 'smart');
          if (d.status === 'failed') { smartBox.innerHTML = ''; smartBox.append(infoNote(trErr(d.result || 'Lỗi'))); return; }
          const rows = d.hasData ? await api('GET', '/api/machines/' + m.id + '/cmd/' + d.id + '/data') : [];
          smartBox.innerHTML = '';
          smartBox.append(card('Kết quả S.M.A.R.T (trực tiếp)', 'vừa đọc từ ' + m.name, table(['Ổ', 'Loại', 'Tình trạng', 'Nhiệt độ', 'Mòn', 'Giờ chạy'], rows.map(x => el('tr', { class: 'nohover' }, el('td', {}, x.model || x.name), el('td', {}, x.type || x.bus || '—'),
            el('td', {}, x.health ? pill(diskPill(x.health), diskNhan(x)) : pill('warn', x.status || 'Không rõ'), x.note ? el('div', { style: 'font-size:11.5px;color:var(--muted);margin-top:2px' }, t(x.note)) : null),
            el('td', { class: 'mono' }, (x.tempC != null ? x.tempC : x.temp) != null ? (x.tempC != null ? x.tempC : x.temp) + '°C' : '—'), el('td', { class: 'mono' }, x.wear != null ? x.wear + '%' : '—'), el('td', { class: 'mono' }, x.hours != null ? x.hours : '—'))), 'Không đọc được')));
        } catch (e) { smartBox.innerHTML = ''; smartBox.append(infoNote(e.message)); }
      } }, 'Kiểm tra S.M.A.R.T ngay'), smartBox));
    }
  } else if (route.tab === 'apps') {
    const apps = hw.apps || [];
    const box = el('div', {}), q = el('input', { class: 'input', placeholder: 'Tìm phần mềm…', style: 'max-width:280px' });
    const draw = () => { const k = q.value.trim().toLowerCase(); const l = apps.filter(a => !k || (a.n + ' ' + (a.p || '')).toLowerCase().includes(k)); box.innerHTML = ''; box.append(table(['Phần mềm', 'Phiên bản', 'Nhà phát hành'], l.map(a => el('tr', { class: 'nohover' }, el('td', { style: 'font-weight:600' }, a.n), el('td', { class: 'mono' }, a.v || '—'), el('td', {}, a.p || '—'))), apps.length ? 'Không có kết quả' : 'Chưa có dữ liệu (agent báo mỗi giờ, chỉ Windows)')); };
    q.oninput = draw; draw();
    body.append(card('Phần mềm đã cài', t('{0} mục, agent tự đọc mỗi giờ', apps.length), el('div', {}, el('div', { style: 'margin-bottom:10px' }, q), box)));
    if (hw.rebootPending) body.append(el('div', { style: 'margin-top:12px' }, infoNote('Windows đang chờ khởi động lại để hoàn tất cập nhật.')));
  } else if (route.tab === 'procs') {
    if (off) { body.append(infoNote('Máy đang offline, không xem được tiến trình đang chạy.')); }
    else {
      const list = el('div', {});
      function killBtn(x) {
        if (!ctl) return null;
        const go = () => confirmBox('Tắt tiến trình?', t('Tắt {0} (PID {1}) trên {2}.', x.name, x.pid, m.name), 'Tắt', true, async () => {
          try { await api('POST', '/api/machines/' + m.id + '/command', { type: 'kill', args: { pid: String(x.pid), name: x.name } }); toast('Đã gửi lệnh tắt tiến trình'); setTimeout(load, 1500); }
          catch (e) { fail(e); }
        });
        return el('td', { style: 'text-align:right' }, el('button', { class: 'btn danger', style: 'padding:3px 9px;font-size:12px', onclick: go }, 'Tắt'));
      }
      function procRow(x) {
        return el('tr', { class: 'nohover' }, el('td', { class: 'mono' }, x.pid), el('td', { style: 'font-weight:600' }, x.name), el('td', { class: 'mono' }, x.mem), el('td', { class: 'mono' }, x.cpu), el('td', {}, x.title || '—'), killBtn(x));
      }
      const load = async () => {
        list.innerHTML = '';
        list.append(el('div', { style: 'color:var(--muted);font-size:12.5px' }, 'Đang lấy danh sách tiến trình…'));
        try {
          const d = await runInfoCmd(m.id, 'procs');
          if (d.status === 'failed') { list.innerHTML = ''; list.append(infoNote(trErr(d.result || 'Lỗi'))); return; }
          const rows = d.hasData ? await api('GET', '/api/machines/' + m.id + '/cmd/' + d.id + '/data') : [];
          rows.sort((a, b) => b.mem - a.mem);
          const heads = ['PID', 'Tên', 'RAM (MB)', 'CPU (giây)', 'Tiêu đề cửa sổ', ctl ? '' : null];
          list.innerHTML = '';
          list.append(card('Tiến trình (theo RAM, tối đa 80)', m.name, table(heads, rows.map(procRow), 'Không có dữ liệu')));
        } catch (e) { list.innerHTML = ''; list.append(infoNote(e.message)); }
      };
      body.append(el('div', {}, el('button', { class: 'btn primary', onclick: load }, 'Xem tiến trình đang chạy'), el('div', { style: 'margin-top:12px' }, list)));
    }
  } else {
    body.append(card('Lệnh gần đây', 'tối đa 15 lệnh', table(['Lúc', 'Lệnh', 'Người gửi', 'Kết quả'], (m.commands || []).map(c => el('tr', { class: 'nohover' }, el('td', {}, fmtDT(c.created)), el('td', {}, t(cmdLabels[c.type] || c.type) + (c.args && c.args.text ? ': ' + c.args.text : '')), el('td', {}, c.by), el('td', {}, c.status === 'done' ? el('span', { class: 'cmdok' }, 'Đã thực hiện') : c.status === 'failed' ? el('span', { class: 'cmdbad' }, t('Lỗi: {0}', trErr(c.result || ''))) : el('span', { style: 'color:var(--muted)' }, c.status === 'sent' ? 'Đang thực hiện…' : 'Chờ máy nhận')))), 'Chưa có lệnh nào')));
  }
};
function remoteNoteModal(m) {
  const i = input('Ví dụ: TeamViewer 123 456 789, hoặc rdp://192.168.1.20', 'text', m.remoteNote || ''), f = field('ID TeamViewer/AnyDesk hoặc địa chỉ RDP', i);
  modal('Remote desktop', [infoNote('MAM chỉ ghi nhớ thông tin này, không tự kết nối hay điều khiển máy. Mở bằng phần mềm remote desktop đã cài trên máy đại ca.'), f],
    [{ label: 'Hủy', on: c => c() }, { label: 'Lưu', cls: 'primary', on: async c => { try { await api('PUT', '/api/machines/' + m.id + '/remote-note', { note: i.value }); c(); render(); } catch (e) { setErr(f, e.message); } } }]);
}
// screenViewModal: xin xem màn hình (phải được người ngồi máy đồng ý), rồi hiện khung hình liên tục
// và chuyển chuột/phím của admin thành thao tác trên máy đó.
// openRemote: mở cửa sổ riêng để điều khiển; trình duyệt chặn cửa sổ bật lên thì dùng khung phủ kín trang này.
function openRemote(m) {
  // Cửa sổ riêng (có nút thu nhỏ / phóng to / đóng của trình duyệt), cỡ 80% màn hình và căn giữa.
  const sw = screen.availWidth || 1366, sh = screen.availHeight || 800, w = Math.round(sw * .8), h = Math.round(sh * .8);
  let win = null;
  try { win = window.open('/?remote=' + encodeURIComponent(m.id) + '&n=' + encodeURIComponent(m.name), 'mamremote-' + m.id, 'popup=yes,width=' + w + ',height=' + h + ',left=' + Math.round((sw - w) / 2) + ',top=' + Math.round((sh - h) / 2) + ',resizable=yes'); } catch (e) { }
  if (!win) { toast('Trình duyệt chặn cửa sổ bật lên. Cho phép cửa sổ bật lên với địa chỉ này để remote mở thành cửa sổ riêng.', 'err'); screenViewModal(m); } else try { win.focus(); } catch (e) { }
}
function screenViewModal(m, standalone) {
  let sid = null, closed = false, active = false, seq = 0, lastMove = 0, viewOnly = false, lastChatLen = -1, frames = 0, prevURL = null, fitMode = 'fit';
  const held = new Set(), tog = {};
  const base = '/api/machines/' + m.id + '/screen/';
  let mini = false;
  const send = ev => { if (sid && active && !viewOnly && !mini) api('POST', base + sid + '/input', ev).catch(() => { }); };
  const img = el('canvas', { class: 'vnc-img', width: '16', height: '9' }), ictx = img.getContext('2d');
  const stage = el('div', { class: 'vnc-stage', tabindex: '0' }, img);
  const statusEl = el('span', { class: 'vnc-status' }, 'Đang gửi yêu cầu…');
  const fpsEl = el('span', { class: 'vnc-fps' }, '');
  const msgEl = el('div', { class: 'vnc-wait' }, 'Đang gửi yêu cầu…');
  stage.append(msgEl);
  // --- chuột ---
  const relXY = e => { const r = img.getBoundingClientRect(); return { x: Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), y: Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)) }; };
  const btnName = b => b === 2 ? 'right' : b === 1 ? 'middle' : 'left';
  img.addEventListener('mousemove', e => { const n = Date.now(); if (n - lastMove < 40) return; lastMove = n; send(Object.assign({ type: 'move' }, relXY(e))); });
  let fsAuto = false, hookOk = false; // hookOk: Console desktop đang giữ phím Win giúp, khỏi cần toàn màn hình
  // Lần bấm đầu vào màn hình điều khiển: tự vào toàn màn hình để bật khóa phím (không thì phím Win/Alt+Tab thật vẫn mở Start/Run trên máy của bạn). Chỉ tự làm một lần mỗi phiên.
  img.addEventListener('mousedown', e => { if (!fsAuto && !hookOk && !viewOnly && !mini && !document.fullscreenElement) { fsAuto = true; try { root.requestFullscreen().catch(() => { }); } catch (x) { } } });
  img.addEventListener('mousedown', e => { e.preventDefault(); stage.focus(); send(Object.assign({ type: 'down', button: btnName(e.button) }, relXY(e))); });
  window.addEventListener('mouseup', e => { if (closed) return; if (e.target === img) { e.preventDefault(); send({ type: 'up', button: btnName(e.button) }); } });
  img.addEventListener('contextmenu', e => e.preventDefault());
  img.addEventListener('wheel', e => { e.preventDefault(); send({ type: 'wheel', delta: -e.deltaY }); }, { passive: false });
  // --- bàn phím: gửi phím vật lý lên/xuống như VNC, nên Ctrl+C, Alt+Tab, phím mũi tên... đều chạy ---
  stage.addEventListener('keydown', e => { if (viewOnly || e.target !== stage) return; // ô nhập mật khẩu nằm trong khung: không chặn phím của nó
    e.preventDefault(); e.stopPropagation(); if (e.repeat && /^(Shift|Control|Alt|Meta)/.test(e.code)) return; held.add(e.code); send({ type: 'kdown', code: e.code }); });
  stage.addEventListener('keyup', e => { if (viewOnly || e.target !== stage) return; e.preventDefault(); held.delete(e.code); send({ type: 'kup', code: e.code }); });
  stage.addEventListener('blur', () => { held.forEach(c => send({ type: 'kup', code: c })); held.clear(); });
  const keyTap = codes => { codes.forEach(c => send({ type: 'kdown', code: c })); [...codes].reverse().forEach(c => send({ type: 'kup', code: c })); stage.focus(); };
  // --- thanh công cụ ---
  const tbtn = (label, on, cls, title) => el('button', { class: 'vnc-b ' + (cls || ''), title: title ? t(title) : '', onclick: on }, label);
  const sticky = (label, code) => { const b = tbtn(label, () => { tog[code] = !tog[code]; b.classList.toggle('on', tog[code]); send({ type: tog[code] ? 'kdown' : 'kup', code }); stage.focus(); }, '', t('Giữ phím {0} cho các thao tác tiếp theo', label)); return b; };
  const fitSel = el('select', { class: 'vnc-sel', onchange: e => { fitMode = e.target.value; stage.dataset.fit = fitMode; } },
    ...[['fit', 'Vừa khung'], ['one', 'Kích thước thật 1:1'], ['stretch', 'Kéo dãn']].map(([v, l]) => el('option', { value: v }, t(l))));
  stage.dataset.fit = 'fit';
  const voBtn = tbtn(t('Chỉ xem'), () => { viewOnly = !viewOnly; voBtn.classList.toggle('on', viewOnly); stage.classList.toggle('vo', viewOnly); }, '', 'Chỉ nhìn, không gửi chuột/phím');
  const textBox = el('textarea', { class: 'input', rows: 3, maxlength: 500, placeholder: t('Gõ nội dung (cả tiếng Việt) rồi bấm Gõ vào máy…') });
  const textPanel = el('div', { class: 'vnc-panel', hidden: true }, el('b', {}, t('Gõ văn bản vào máy')), textBox,
    el('div', { style: 'display:flex;gap:8px;justify-content:flex-end' }, tbtn(t('Gõ vào máy'), () => { const x = textBox.value; if (x && active && !viewOnly) { send({ type: 'text', text: x }); textBox.value = ''; } stage.focus(); }, 'pri')));
  const chatList = el('div', { class: 'vnc-chatlist' });
  const chatIn = el('input', { class: 'input', placeholder: t('Nhắn trong lúc xem màn hình…'), maxlength: '300', style: 'flex:1' });
  const chatSend = async () => { const v = chatIn.value.trim(); if (!v || !sid) return; chatIn.value = ''; try { await api('POST', base + sid + '/msg', { text: v }); } catch (e) { fail(e); } };
  chatIn.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); chatSend(); } });
  const chatPanel = el('div', { class: 'vnc-panel', hidden: true }, el('b', {}, t('Chat với người ngồi máy')), chatList, el('div', { style: 'display:flex;gap:6px' }, chatIn, tbtn(t('Gửi'), chatSend, 'pri')));
  const drawChat = chat => {
    if (!chat || chat.length === lastChatLen) return; lastChatLen = chat.length;
    chatList.innerHTML = '';
    chat.forEach(c => chatList.append(el('div', {}, el('b', {}, (c.mine ? t('Bạn') : m.name) + ': '), c.text)));
    chatList.scrollTop = chatList.scrollHeight;
    if (chat.length && !chat[chat.length - 1].mine) chatPanel.hidden = false;
  };
  const toggle = (panel, other) => () => { panel.hidden = !panel.hidden; if (!panel.hidden) other.hidden = true; };
  const root = el('div', { class: 'vnc' });
  const fsBtn = tbtn(t('Toàn màn hình'), () => { if (document.fullscreenElement) document.exitFullscreen(); else root.requestFullscreen && root.requestFullscreen().catch(() => { }); }, '', 'Toàn màn hình: phím Win, Alt+Tab, Esc... chỉ gửi sang máy bị điều khiển, không tác động máy của bạn (thoát bằng nút này)');
  // Khóa bàn phím (Keyboard Lock, Chrome/Edge, chỉ hoạt động khi toàn màn hình): giữ các phím hệ thống lại cho trang, khỏi mở Run/Start/chuyển cửa sổ trên máy đang điều khiển
  const lockKeys = () => { try { if (document.fullscreenElement && navigator.keyboard && navigator.keyboard.lock) navigator.keyboard.lock().catch(() => { }); } catch (e) { } };
  const unlockKeys = () => { try { navigator.keyboard && navigator.keyboard.unlock && navigator.keyboard.unlock(); } catch (e) { } };
  document.addEventListener('fullscreenchange', () => { if (closed) return; if (document.fullscreenElement) { lockKeys(); stage.focus(); } else unlockKeys(); });
  const disconnect = () => {
    if (closed) return; closed = true;
    held.forEach(c => { if (sid) api('POST', base + sid + '/input', { type: 'kup', code: c }).catch(() => { }); });
    if (sid) api('POST', base + sid + '/stop', {}).catch(() => { });
    unlockKeys(); if (document.fullscreenElement) document.exitFullscreen().catch(() => { });
    if (prevURL) URL.revokeObjectURL(prevURL);
    clearInterval(poll); clearInterval(fpsT); root.remove(); if (pwResolve) pwResolve(null);
    if (standalone) window.close();
  };
  if (standalone) window.addEventListener('pagehide', () => { if (!closed && sid) fetch(base + sid + '/stop', { method: 'POST', keepalive: true, credentials: 'same-origin', headers: { 'X-MAM': '1', 'Content-Type': 'application/json' }, body: '{}' }); });
  const bar = el('div', { class: 'vnc-bar' },
    el('div', { class: 'vnc-title' }, el('b', {}, m.name), statusEl, fpsEl),
    el('div', { class: 'vnc-tools' }, fitSel, voBtn, sticky('Ctrl', 'ControlLeft'), sticky('Alt', 'AltLeft'), sticky('Shift', 'ShiftLeft'), sticky('Win', 'MetaLeft'),
      tbtn('Ctrl+Shift+Esc', () => keyTap(['ControlLeft', 'ShiftLeft', 'Escape']), '', 'Mở Quản lý tác vụ. Windows không cho gửi Ctrl+Alt+Del từ phiên người dùng'),
      tbtn('Win+R', () => keyTap(['MetaLeft', 'KeyR']), '', 'Mở hộp Run trên máy bị điều khiển. Ngoài chế độ toàn màn hình, phím Win thật vẫn tác động máy của bạn, dùng nút này'),
      tbtn('Win', () => keyTap(['MetaLeft']), '', 'Mở menu Start trên máy bị điều khiển'),
      tbtn('Alt+Tab', () => keyTap(['AltLeft', 'Tab'])),
      tbtn(t('Gõ văn bản'), toggle(textPanel, chatPanel)), tbtn('Chat', toggle(chatPanel, textPanel)), fsBtn,
      standalone ? null : tbtn(t('Thu nhỏ'), () => setMini(true), '', 'Thu nhỏ thành cửa sổ nhỏ ở góc, phiên vẫn chạy'),
      tbtn(t('Đóng'), disconnect, 'danger')));
  // thu nhỏ: cửa sổ nổi ở góc phải dưới, vẫn thấy hình, bấm Mở lại để điều khiển tiếp hoặc Đóng để ngắt
  const miniBar = el('div', { class: 'vnc-minibar' }, el('b', {}, m.name), el('span', { class: 'vnc-status' }, ''), el('span', { style: 'flex:1' }),
    tbtn(t('Mở lại'), () => setMini(false)), tbtn(t('Đóng'), disconnect, 'danger'));
  const setMini = on => { mini = on; root.classList.toggle('mini', on); if (!on) stage.focus(); else { held.forEach(c => api('POST', base + sid + '/input', { type: 'kup', code: c }).catch(() => { })); held.clear(); } };
  // thanh công cụ ẩn: rê chuột vào mũi tên ở giữa phía trên thì thanh trượt xuống, rời chuột thì tự cất (nhờ vậy hình máy kia choán trọn màn hình)
  const hot = el('button', { class: 'vnc-hot', title: t('Hiện thanh công cụ'), 'aria-label': t('Hiện thanh công cụ') });
  hot.innerHTML = '<svg width="16" height="10" viewBox="0 0 16 10" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 2l6 6 6-6"/></svg>';
  let barT; const showBar = on => { clearTimeout(barT); root.classList.toggle('bar-on', on); };
  hot.onmouseenter = hot.onclick = () => showBar(true);
  bar.onmouseenter = () => clearTimeout(barT);
  bar.onmouseleave = () => { barT = setTimeout(() => { if (!document.activeElement || document.activeElement.tagName !== 'SELECT') showBar(false); }, 400); };
  stage.addEventListener('mousedown', () => showBar(false));
  root.append(miniBar, bar, hot, stage, textPanel, chatPanel);
  // Console desktop trên Windows giữ phím Win (Win+R, Win+D...) lại ở mức hệ điều hành rồi đưa qua cổng cục bộ; ở đây nhận và gửi sang máy bị điều khiển
  (async () => {
    const H = 'http://127.0.0.1:47640';
    try { const r = await fetch(H + '/hello', { cache: 'no-store' }); if (!r.ok) return; } catch (e) { return; }
    hookOk = true;
    let n = -1;
    while (!closed) {
      try {
        const d = await (await fetch(H + '/k?after=' + n, { cache: 'no-store' })).json(); n = d.seq;
        if (document.hasFocus() && !viewOnly && !mini) d.ev.forEach(x => { if (x.t === 'kdown') held.add(x.c); else held.delete(x.c); send({ type: x.t, code: x.c }); });
      } catch (e) { await new Promise(r => setTimeout(r, 1000)); }
    }
  })();
  showBar(true); barT = setTimeout(() => showBar(false), 2500); // mở phiên: hiện thanh vài giây cho người dùng thấy rồi cất
  document.body.append(root); stage.focus();
  // --- vòng lấy hình liên tục (server giữ yêu cầu tới khi có hình mới) ---
  let fpsN = 0;
  const fpsT = setInterval(() => { fpsEl.textContent = active ? fpsN + ' fps' : ''; fpsN = 0; }, 1000);
  const frameLoop = async () => {
    while (!closed) {
      if (!active) { await new Promise(r => setTimeout(r, 200)); continue; }
      try {
        const r = await fetch(base + sid + '/frame?after=' + seq, { cache: 'no-store' });
        if (r.status === 204) continue;
        if (!r.ok) { await new Promise(r2 => setTimeout(r2, 300)); continue; }
        seq = +r.headers.get('X-Seq') || seq + 1;
        // gói: u32 độ dài | u16 W | u16 H | u16 số vùng | mỗi vùng u16 x,y,w,h + u32 độ dài JPEG + JPEG (little endian)
        const buf = await r.arrayBuffer(), dv = new DataView(buf);
        let o = 0;
        while (o + 10 <= buf.byteLength) {
          const end = o + 4 + dv.getUint32(o, true);
          let p = o + 4;
          const W = dv.getUint16(p, true), H = dv.getUint16(p + 2, true), n = dv.getUint16(p + 4, true);
          p += 6;
          if (img.width !== W || img.height !== H) { img.width = W; img.height = H; }
          for (let i = 0; i < n; i++) {
            const x = dv.getUint16(p, true), y = dv.getUint16(p + 2, true), jl = dv.getUint32(p + 8, true);
            const bmp = await createImageBitmap(new Blob([new Uint8Array(buf, p + 12, jl)], { type: 'image/jpeg' }));
            ictx.drawImage(bmp, x, y); if (bmp.close) bmp.close();
            p += 12 + jl;
          }
          o = end; fpsN++;
        }
        msgEl.hidden = true;
      } catch (e) { await new Promise(r2 => setTimeout(r2, 500)); }
    }
  };
  // askRemotePw: hộp nhập mật khẩu ngay trong khung màn hình; trả null nếu đóng cửa sổ.
  let pwForm = null, pwResolve = null, noFrame = 0;
  const askRemotePw = e => new Promise(res => {
    pwResolve = res;
    const i = input('Mật khẩu điều khiển từ xa', 'password'), er = el('div', { class: 'vnc-pwerr' }, e || '');
    const go = () => { if (!i.value) return; const f = pwForm; pwForm = null; f.remove(); msgEl.hidden = false; msgEl.textContent = t('Đang kết nối…'); res(i.value); };
    i.onkeydown = ev => { if (ev.key === 'Enter') go(); };
    pwForm = el('div', { class: 'vnc-pw' }, el('b', {}, 'Nhập mật khẩu điều khiển từ xa'), el('span', {}, m.name), i, er, el('button', { class: 'btn primary', onclick: go }, 'Kết nối'));
    msgEl.hidden = true; stage.append(pwForm); i.focus();
  });
  const poll = setInterval(async () => {
    if (closed || !sid) return;
    try {
      const st = await api('GET', base + sid);
      if (st.status === 'pending') { statusEl.textContent = t('Đang chờ máy đồng ý…'); msgEl.textContent = t('Đang chờ người ngồi máy bấm Đồng ý…'); return; }
      if (st.status === 'active') {
        active = true; statusEl.textContent = (st.w && st.h ? st.w + '×' + st.h + ' · ' : '') + t('Đã kết nối'); drawChat(st.chat);
        // đã được đồng ý nhưng chưa có hình: không còn "chờ bấm Đồng ý" nữa, báo đúng tình trạng
        if (!st.w) { noFrame = noFrame || Date.now(); msgEl.hidden = false; msgEl.textContent = st.agentVer && st.agentVer.split('.').map(Number).reduce((a, x) => a * 1000 + x, 0) < 1001010 ? t('Agent trên máy này là bản {0}, cần 1.1.10 trở lên mới báo được lý do. Cài MAM-Server-Setup.exe bản mới trên máy server để các máy tự cập nhật.', st.agentVer) : st.diag ? t('Máy đã đồng ý nhưng chưa gửi được hình. Lý do: {0}', trErr(st.diag)) : t(Date.now() - noFrame > 6000 ? 'Máy đã đồng ý nhưng chưa gửi được hình. Có thể màn hình đang khóa, cửa sổ Remote Desktop bị thu nhỏ hoặc chưa có ai đăng nhập. Xem agent.log trên máy đó.' : 'Máy đã đồng ý, đang chờ hình đầu tiên…'); }
        return;
      }
      active = false; statusEl.textContent = trErr(st.reason) || t('Phiên đã kết thúc'); msgEl.hidden = false; msgEl.textContent = statusEl.textContent; clearInterval(poll);
    } catch (e) { statusEl.textContent = trErr(e.message); }
  }, 700);
  (async () => {
    let pwSet = false, pw = '', err = '';
    try { pwSet = (await api('GET', '/api/remote-password')).set; } catch (e) { }
    for (;;) {
      if (closed) return;
      if (pwSet) pw = await askRemotePw(err); // có mật khẩu điều khiển từ xa: nhập đúng là vào thẳng, không cần máy đồng ý
      if (pw === null) return;
      try { sid = (await api('POST', '/api/machines/' + m.id + '/screen', pwSet ? { password: pw } : {})).id; break; } catch (e) {
        err = trErr(e.message); statusEl.textContent = err; msgEl.textContent = err;
        if (!pwSet) return;
      }
    }
    msgEl.hidden = false; msgEl.textContent = t(pwSet ? 'Đang kết nối…' : 'Đang chờ người ngồi máy bấm Đồng ý…');
    frameLoop();
  })();
}
function renameModal(m) {
  const i = input('Tên máy', 'text', m.name), f = field('Tên máy', i);
  modal('Đổi tên máy', f, [{ label: 'Hủy', on: c => c() }, { label: 'Lưu', cls: 'primary', on: async c => { if (!setErr(f, i.value.trim() ? '' : 'Nhập tên')) return; try { await api('PUT', '/api/machines/' + m.id + '/rename', { name: i.value }); c(); render(); } catch (e) { setErr(f, e.message); } } }]);
}

/* ---------- Nhóm máy ---------- */
VIEWS.groups = async v => {
  const g = await api('GET', '/api/groups'); groups = g.groups.map(x => x.name);
  const add = input('Tên nhóm mới, ví dụ Tầng 4 · Họp'), f = field('', add);
  if (isSuper()) v.append(el('div', { class: 'filters' }, el('div', { class: 'grow' }, add), el('button', { class: 'btn primary', onclick: async () => { if (!add.value.trim()) { toast(t('Nhập tên nhóm'), 'warn'); add.focus(); return; } try { await api('POST', '/api/groups', { name: add.value }); toast('Đã tạo nhóm'); render(); } catch (e) { fail(e); } } }, '+ Tạo nhóm')));
  else v.append(infoNote('Chỉ Super admin tạo và xóa nhóm.'));
  add.onkeydown = e => { if (e.key === 'Enter') { const b = add.closest('.filters') && add.closest('.filters').querySelector('.btn.primary'); if (b) b.click(); } };
  const rows = [...g.groups.map(x => [x.name, x.count, true]), ['Chưa phân nhóm', g.ungrouped, false]];
  v.append(el('div', { class: 'card', style: 'margin-top:12px' }, el('div', { class: 'card-b', style: 'padding:0 16px 8px' }, table(['Nhóm', 'Số máy', ''], rows.map(([n, c, del]) => el('tr', { onclick: () => { MF.group = del ? n : '__none'; go('machines'); } }, el('td', { style: 'font-weight:600' }, n), el('td', { class: 'mono' }, c), el('td', { style: 'text-align:right' }, del && isSuper() ? el('button', { class: 'btn danger', style: 'padding:4px 10px;font-size:12px', onclick: e => { e.stopPropagation(); confirmBox('Xóa nhóm?', t('Xóa nhóm {0}. {1} máy trong nhóm quay về Chưa phân nhóm, không mất máy.', n, c), 'Xóa', true, async () => { try { await api('DELETE', '/api/groups?name=' + encodeURIComponent(n)); toast('Đã xóa nhóm'); render(); } catch (er) { fail(er); } }); } }, 'Xóa') : '')), 'Chưa có nhóm nào')))));
  if (canWrite()) v.append(el('div', { style: 'margin-top:12px' }, await schedCard(groups)));
};

// Lịch hẹn giờ gửi lệnh cho cả nhóm (chạy theo giờ của server)
async function schedCard(g) {
  const list = (await api('GET', '/api/schedules')) || [];
  const dn = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];
  const box = el('div', {});
  const draw = (l) => { l = l || []; box.innerHTML = ''; box.append(table(['Tên', 'Lệnh', 'Nhóm', 'Giờ', 'Ngày', 'Lần cuối', ''], l.map(x => el('tr', { class: 'nohover' },
    el('td', { style: 'font-weight:600' }, x.name), el('td', {}, t(cmdLabels[x.type] || x.type)), el('td', {}, x.group === '' ? t('Tất cả máy') : x.group === '__none' ? t('Chưa phân nhóm') : x.group), el('td', { class: 'mono' }, x.time),
    el('td', {}, (x.days || []).length ? x.days.map(d => dn[d]).join(' ') : t('Mỗi ngày')), el('td', {}, x.lastRun ? x.lastRun + (x.result ? ' · ' + x.result : '') : '—'),
    el('td', { style: 'text-align:right;white-space:nowrap' },
      el('button', { class: 'btn', style: 'padding:3px 9px;font-size:12px', onclick: async () => { try { await api('PUT', '/api/schedules?id=' + x.id); render(); } catch (e) { fail(e); } } }, x.enabled ? 'Tắt' : 'Bật'), ' ',
      el('button', { class: 'btn danger', style: 'padding:3px 9px;font-size:12px', onclick: () => confirmBox('Xóa lịch?', t('Xóa lịch {0}.', x.name), 'Xóa', true, async () => { try { await api('DELETE', '/api/schedules?id=' + x.id); render(); } catch (e) { fail(e); } }) }, 'Xóa')))), 'Chưa có lịch nào')); };
  draw(list);
  const addBtn = el('button', { class: 'btn primary', onclick: () => {
    const nm = input('Tên lịch (tùy chọn)'), ty = select(Object.keys(cmdLabels).map(k => [k, t(cmdLabels[k])]), 'shutdown'),
      gr = select([['', t('Tất cả máy')], ['__none', t('Chưa phân nhóm')], ...g.map(x => [x, x])], ''), tm = input('', 'time', '22:00'), msg = input('Nội dung tin nhắn (chỉ cho lệnh Gửi tin nhắn)');
    const ds = dn.map((d, i) => { const c = el('input', { type: 'checkbox', value: i }); return [c, el('label', { style: 'margin-right:10px;font-size:13px' }, c, ' ' + d)]; });
    modal('Thêm lịch hẹn giờ', el('div', {}, field('Tên', nm), field('Lệnh', ty), field('Nhóm máy', gr), field('Giờ chạy (giờ của server)', tm), field('Nội dung', msg), field('Ngày trong tuần', el('div', {}, ds.map(x => x[1])), 'Không chọn ngày nào = chạy mỗi ngày. Máy offline lúc đó sẽ bị bỏ qua (trừ Bật máy qua WoL).')),
      [{ label: 'Hủy', on: c => c() }, { label: 'Lưu', cls: 'primary', on: async c => { try { await api('POST', '/api/schedules', { name: nm.value, type: ty.value, group: gr.value, time: tm.value, days: ds.filter(x => x[0].checked).map(x => +x[0].value), args: { text: msg.value } }); c(); render(); } catch (e) { fail(e); } } }]);
  } }, 'Thêm lịch');
  return card('Lịch hẹn giờ', 'gửi lệnh tự động cho cả nhóm', el('div', {}, el('div', { style: 'margin-bottom:10px' }, addBtn), box));
}

/* ---------- Cảnh báo ---------- */
// Thanh lọc dùng chung: nút chọn (seg) + ô tìm; đổi là vẽ lại ngay, ô tìm giữ con trỏ nhờ id.
const segBar = (opts, cur, on) => el('div', { class: 'seg' }, opts.map(([k, l]) => el('button', { class: cur === k ? 'on' : '', onclick: () => on(k) }, l)));
const searchBox = (id, val, on, ph) => el('input', { id, class: 'input', value: val, placeholder: ph, style: 'max-width:240px', oninput: e => { on(e.target.value); render(true); } });
const hit = (q, ...f) => !q || f.some(x => String(x || '').toLowerCase().includes(q.trim().toLowerCase()));
const AF = { st: 'open', sev: 'all', q: '', chon: new Set() };
VIEWS.alerts = async v => {
  // hỏi riêng hai loại: server chỉ trả 300 dòng mỗi lượt, gộp chung thì một tab có thể trống trơn
  let [it, mang] = await Promise.all([api('GET', '/api/alerts?loai=it&status=' + AF.st), api('GET', '/api/alerts?loai=mang&status=' + AF.st)]);
  // nghiêm trọng lên đầu, rồi mới nhất; lọc theo mức và tên máy/nội dung
  // mới nhất lên đầu: đại ca muốn thấy ngay cái vừa xảy ra, mức nghiêm trọng đã có ô lọc riêng
  const loc = ds => ds.filter(x => (AF.sev === 'all' || x.sev === AF.sev) && hit(AF.q, x.name, x.msg, x.ip)).sort((p, q) => String(q.opened).localeCompare(String(p.opened)));
  it = loc(it); mang = loc(mang);
  const a = it.concat(mang);
  v.append(el('div', { class: 'filters' }, el('div', { class: 'seg' }, [['open', 'Đang mở'], ['closed', 'Đã đóng']].map(([k, l]) => el('button', { class: AF.st === k ? 'on' : '', onclick: () => { AF.st = k; render(); } }, l))), el('span', { style: 'color:var(--muted);font-size:12.5px' }, t('{0} cảnh báo', a.length))));
  v.append(el('div', { class: 'filters', style: 'margin-top:10px' }, segBar([['all', 'Mọi mức'], ['crit', 'Nghiêm trọng'], ['warn', 'Cảnh báo']], AF.sev, k => { AF.sev = k; render(); }), searchBox('afq', AF.q, x => AF.q = x, t('Tìm máy hoặc nội dung…'))));
  // hai bảng riêng: cảnh báo máy chủ (__server) tính là thiết bị IT
  const laMang = x => x.machine.startsWith('__dev-');
  const chonDuoc = AF.st === 'open' && canWrite();
  const dong = x => el('tr', { onclick: () => x.machine === '__server' ? go('settings') : laMang(x) ? go('devices') : go('detail', x.machine) },
    chonDuoc ? el('td', { onclick: e => e.stopPropagation() }, el('input', { type: 'checkbox', class: 'sel', checked: AF.chon.has(x.id), onclick: e => { e.stopPropagation(); e.target.checked ? AF.chon.add(x.id) : AF.chon.delete(x.id); render(true); } })) : null,
    el('td', {}, pill(x.sev === 'crit' ? 'crit' : 'warn', x.sev === 'crit' ? 'Nghiêm trọng' : 'Cảnh báo')),
    el('td', {}, el('div', { style: 'font-weight:600' }, x.name),
      x.ip ? el('div', { class: 'mono', style: 'font-size:11.5px;color:var(--muted)' }, x.ip) : null,
      x.loai ? el('div', { style: 'margin-top:3px' }, el('span', { class: 'kchip', style: 'background:' + mauLoai(x.loaiMa) }, t(x.loai))) : null),
    el('td', {}, x.msg), el('td', {}, fmtDT(x.opened)), el('td', {}, AF.st === 'closed' ? (x.by || '—') + ' · ' + fmtDT(x.closed) : ''),
    el('td', { style: 'text-align:right' }, AF.st === 'open' && canWrite() ? el('button', { class: 'btn', style: 'padding:4px 10px;font-size:12px', onclick: async e => { e.stopPropagation(); try { await api('POST', '/api/alerts/' + x.id + '/close', {}); render(); } catch (er) { fail(er); } } }, 'Đóng') : ''));
  const bang = (ds, trong) => {
    // "chọn tất cả" chỉ tick những dòng ĐANG hiện (đã lọc), không phải mọi cảnh báo trong hệ thống
    const het = ds.length > 0 && ds.every(x => AF.chon.has(x.id));
    const cbHet = chonDuoc ? el('input', { type: 'checkbox', class: 'sel', title: t('Chọn tất cả'), checked: het, onclick: e => { ds.forEach(x => e.target.checked ? AF.chon.add(x.id) : AF.chon.delete(x.id)); render(true); } }) : null;
    const dau = [...(chonDuoc ? [{ t: cbHet }] : []), 'Mức', 'Máy', 'Nội dung', 'Mở lúc', AF.st === 'closed' ? 'Đóng bởi' : '', ''];
    return el('div', { style: 'padding:0 16px 8px' }, table(dau, ds.map(dong), trong));
  };
  const trong = AF.st === 'open' ? 'Không có cảnh báo đang mở' : 'Chưa có cảnh báo nào đã đóng';
  if (!AF.tab) AF.tab = 'it';
  v.append(el('div', { class: 'tabs', style: 'margin-top:12px' },
    [['it', t('Cảnh báo thiết bị IT'), it.length], ['mang', t('Cảnh báo thiết bị mạng'), mang.length]]
      .map(([k, nhan, n]) => el('button', { class: 'tab' + (AF.tab === k ? ' on' : ''), onclick: () => { AF.tab = k; render(); } }, nhan + ' (' + n + ')'))));
  const dsTab = AF.tab === 'mang' ? mang : it;
  const daChon = dsTab.filter(x => AF.chon.has(x.id));
  const thanh = chonDuoc && daChon.length ? el('div', { class: 'filters', style: 'margin-top:12px' },
    el('span', { style: 'font-size:12.5px' }, t('Đã chọn {0} cảnh báo', daChon.length)),
    el('button', { class: 'btn primary', onclick: async e => {
      e.target.disabled = true;
      try {
        const kq = await api('POST', '/api/alerts/nhieu', { ids: daChon.map(x => x.id) });
        daChon.forEach(x => AF.chon.delete(x.id));
        toast(t('Đã đóng {0} cảnh báo', kq.n));
        render();
      } catch (er) { e.target.disabled = false; fail(er); }
    } }, t('Đóng {0} cảnh báo đã chọn', daChon.length)),
    el('button', { class: 'btn', onclick: () => { AF.chon.clear(); render(true); } }, 'Bỏ chọn')) : null;
  v.append(el('div', { style: 'margin-top:12px' }, card(AF.tab === 'mang' ? t('Cảnh báo thiết bị mạng') : t('Cảnh báo thiết bị IT'),
    AF.tab === 'mang' ? 'camera, máy chấm công, switch' : 'máy tính, máy chủ', el('div', {}, thanh, bang(dsTab, trong)))));
  v.append(el('div', { style: 'margin-top:12px' }, infoNote('Cảnh báo tự mở khi máy vượt ngưỡng (chỉnh ở mục Cài đặt) và tự đóng khi hết vượt ngưỡng. Mất kết nối quá số phút đã đặt cũng tạo cảnh báo.')));
  v.append(el('div', { style: 'margin-top:8px' }, infoNote('Thiết bị mạng bị báo khi không trả lời 2 lượt kiểm liên tiếp (khoảng 2 phút), khi camera còn sống mà không kéo được hình, và khi IP đó đổi sang thiết bị khác (MAC đổi). Thiết bị sống lại thì cảnh báo chỉ ghi thêm giờ có lại chứ KHÔNG tự đóng — bấm "Đã xử lý" ở trang Thiết bị mạng mới đóng.')));
};

/* ---------- Yêu cầu hỗ trợ ---------- */
const RF = { st: 'open', type: 'all', q: '', from: '', to: '' };
const dayOf = s => { const d = new Date(s); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
const reqStatusLabel = { new: 'Mới', working: 'Đang xử lý', done: 'Đã xong' };
function solveModal(q, pre) {
  const ta = el('textarea', { class: 'input', rows: 4, maxlength: 500, placeholder: 'Ví dụ: Cắm lại cáp nguồn, thay nguồn máy 450W; hoặc: Cài lại driver máy quét mã vạch…', style: 'width:100%' }, pre || '');
  modal(t('Đã xử lý xong · {0}', q.name), el('div', {}, el('div', { style: 'font-size:12.5px;margin-bottom:8px;color:var(--muted)' }, 'Ghi lại cách xử lý — lần sau gặp sự cố tương tự hệ thống sẽ gợi ý lại cho cả nhóm kỹ thuật.'), ta),
    [{ label: 'Hủy', on: c => { c(); render(); } }, { label: 'Xác nhận đã xong', cls: 'primary', on: async c => {
      if (!ta.value.trim()) { toast('Hãy nhập cách xử lý'); return; }
      try { await api('PUT', '/api/requests/' + q.id + '/status', { status: 'done', solution: ta.value }); c(); render(); } catch (e) { fail(e); } } }]);
}
let CONTACT = '';
function requestCard(q) {
  const box = el('div', { class: 'card', style: 'margin-top:12px' },
    el('div', { class: 'card-h' }, el('h3', {}, q.name), q.deviceType ? el('span', { class: 'sub', style: 'background:var(--surface-3);color:var(--fg);font-weight:600;font-size:11.5px;padding:3px 9px;border-radius:999px' }, q.deviceType) : null, pill({ new: 'info', working: 'warn', done: 'ok' }[q.status] || 'off', reqStatusLabel[q.status] || q.status), q.urgent ? pill('crit', 'Gấp') : null, el('span', { class: 'sub' }, '· ' + ago(q.created)), el('div', { style: 'flex:1' }),
      canWrite() ? select([['new', 'Mới'], ['working', 'Đang xử lý'], ['done', 'Đã xong']], q.status, async x => { if (x === 'done') return solveModal(q, ''); try { await api('PUT', '/api/requests/' + q.id + '/status', { status: x }); render(); } catch (e) { fail(e); } }) : null),
    el('div', { class: 'card-b' }, el('div', { style: 'font-size:13px;white-space:pre-wrap' }, q.text),
      (q.reporter || q.phone || q.empId || q.badPc) ? el('div', { style: 'font-size:12px;margin-top:8px;display:flex;flex-wrap:wrap;gap:6px 14px' },
        q.reporter ? el('span', {}, el('b', {}, 'Người báo: '), q.reporter) : null,
        q.phone ? el('span', {}, el('b', {}, (CONTACT || 'SĐT/Zalo') + ': '), /^[+\d][\d .-]{5,}$/.test(q.phone) ? el('a', { href: 'tel:' + q.phone.replace(/[ .-]/g, ''), style: 'color:var(--accent)' }, q.phone) : q.phone) : null,
        q.empId ? el('span', {}, el('b', {}, 'Mã NV: '), q.empId) : null,
        q.badPc ? el('span', {}, el('b', {}, 'Máy hư: '), q.badPc) : null) : null,
      el('div', { style: 'font-size:11.5px;color:var(--faint);margin-top:4px' }, t('Máy gửi: {0} · người dùng {1}', q.name || '—', q.user || '—')),
      (q.replies || []).length ? el('div', { class: 'scrollbox short', style: 'margin-top:10px;display:flex;flex-direction:column;gap:7px' }, q.replies.map(rp => el('div', { style: 'font-size:12.5px;background:var(--surface-2);border-radius:8px;padding:7px 10px' }, el('b', {}, rp.client ? q.name : rp.by), ': ', rp.text, el('span', { style: 'color:var(--faint);margin-left:6px' }, ago(rp.at))))) : null));
  if (q.status === 'done' && q.solution) box.lastChild.append(el('div', { style: 'margin-top:10px;font-size:12.5px;background:var(--good-soft);color:var(--fg);border-radius:8px;padding:8px 10px' }, el('b', {}, 'Cách xử lý: '), q.solution, q.solvedBy ? el('span', { style: 'color:var(--faint)' }, ' — ' + q.solvedBy) : null));
  if (q.status !== 'done' && canWrite()) {
    const sg = el('div', { style: 'margin-top:10px;display:none' });
    box.lastChild.append(sg);
    api('GET', '/api/requests/' + q.id + '/suggest').then(list => {
      if (!list.length) return;
      sg.style.display = 'block';
      sg.append(el('div', { style: 'font-size:12px;font-weight:600;margin-bottom:5px' }, 'Gợi ý từ những lần xử lý trước'),
        ...list.map(h => el('div', { style: 'font-size:12.5px;background:var(--accent-soft);border-radius:8px;padding:8px 10px;margin-bottom:6px' },
          el('div', { style: 'color:var(--muted);font-size:11.5px' }, h.name + ' · ' + h.text),
          el('div', { style: 'margin-top:2px' }, el('b', {}, 'Đã xử lý: '), h.solution),
          el('button', { class: 'btn', style: 'padding:3px 9px;font-size:12px;margin-top:6px', onclick: () => solveModal(q, h.solution) }, 'Dùng cách này & đánh dấu xong'))));
    }).catch(() => {});
  }
  if (canWrite()) {
    const ta = el('textarea', { class: 'input', rows: 2, maxlength: 500, placeholder: 'Trả lời…', style: 'width:100%;margin-top:10px' });
    box.lastChild.append(ta, el('div', { style: 'margin-top:6px' }, el('button', { class: 'btn primary', style: 'padding:4px 10px;font-size:12px', onclick: async () => {
      if (!ta.value.trim()) return;
      try { await api('POST', '/api/requests/' + q.id + '/reply', { text: ta.value }); ta.value = ''; render(); } catch (e) { fail(e); } } }, 'Gửi trả lời')));
  }
  return box;
}
let chatSel = null, chatKeep = null;
const chatLen = {};
const CQ = { q: '' };

// Tin nhắn kiểu Messenger: tin liền nhau của một người gom thành cụm; ảnh tròn và giờ chỉ hiện ở tin cuối cụm.
// Thả cảm xúc / thu hồi / sửa tin nhắn — giống Messenger. Chỉ thu hồi và sửa được tin của chính
// Console gửi; tin của người ngồi máy là lời của họ, admin không sửa miệng người khác.
const CAMS = ['👍', '❤️', '😂', '😮', '😢', '😡'];
// Icon trả lời / sửa / thu hồi vẽ bằng SVG: emoji ↩️ ✏️ 🗑️ của Windows mỗi cái một kiểu, có cái
// còn nằm trong ô xanh. Dùng chung bộ với cửa sổ MAM (agent/ui.html) cho hai bên giống nhau.
const SVG1 = d => '<svg viewBox="0 0 20 20">' + d + '</svg>';
const IC = {
  tra: SVG1('<path d="M8.5 14 3.5 9l5-5"/><path d="M3.5 9H11a5.5 5.5 0 0 1 5.5 5.5V16"/>'),
  sua: SVG1('<path d="M4 16v-3.2l8.6-8.6 3.2 3.2L7.2 16H4z"/><path d="M11.4 5.4l3.2 3.2"/>'),
  thu: SVG1('<path d="M3.8 6h12.4"/><path d="M8 6V4h4v2"/><path d="M5.6 6l.9 10h7l.9-10"/>'),
};
let chatTra = null; // đang soạn lời trả lời cho tin nào: {id, by, text}
let chatTep = []; // file đang chờ gửi: xem trước trong khay, bấm × để bỏ, bấm Gửi mới gửi thật
let chatRong = false; // true: giấu danh sách cuộc trò chuyện, khung chat chiếm hết trang
async function chatTin(mid, body) {
  // render(true) = vẽ lại IM LẶNG: giữ nguyên chỗ đang đọc. Gọi render() thường thì khung chat
  // nhảy xuống đáy, thả một cảm xúc mà như tải lại cả trang.
  try { await api('POST', '/api/chat/' + encodeURIComponent(mid) + '/tin', body); render(true); } catch (e) { fail(e); }
}
function suaTin(mid, l) {
  // textarea ngoài .field thì không có width, trình duyệt cho đúng 20 cột — phải tự đặt 100%
  const ta = el('textarea', { class: 'input', rows: 4, maxlength: 300, style: 'width:100%;box-sizing:border-box;resize:vertical;line-height:1.5' });
  ta.value = l.text;
  const dem = el('div', { style: 'font-size:11.5px;color:var(--muted);text-align:right' });
  const veDem = () => { dem.textContent = ta.value.length + '/300'; };
  veDem();
  ta.oninput = veDem;
  const luu = c => { const x = ta.value.trim(); if (!x) return; c(); chatTin(mid, { id: l.id, lam: 'sua', text: x }); };
  ta.onkeydown = e => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); ta.closest('.modal').querySelector('.modal-f .primary').click(); } };
  modal(t('Sửa tin nhắn'), el('div', { style: 'display:flex;flex-direction:column;gap:6px' }, ta, dem,
    infoNote('Người ngồi máy sẽ thấy nội dung mới kèm chữ "đã sửa".')),
    [{ label: 'Hủy', on: c => c() }, { label: 'Lưu', cls: 'primary', on: luu }]);
  setTimeout(() => { ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length); }, 0);
}
const TEP_MAX = 200 * 1024 * 1024; // phải khớp chatTepMax bên server
const coTep = n => n >= 1048576 ? (n / 1048576).toFixed(1) + ' MB' : n >= 1024 ? Math.round(n / 1024) + ' KB' : n + ' B';
// Gửi file bằng XMLHttpRequest chứ không phải fetch: chỉ XHR mới báo được tiến độ tải lên, mà file
// 200 MB thì không có thanh tiến độ là người gửi ngồi nhìn màn hình đứng im, tưởng treo.
function guiTep(mid, file, text, tien) {
  return new Promise((xong, hong) => {
    const x = new XMLHttpRequest();
    x.open('POST', '/api/chat/' + encodeURIComponent(mid) + '/tep?ten=' + encodeURIComponent(file.name || 'file') + (text ? '&text=' + encodeURIComponent(text) : ''));
    x.setRequestHeader('X-MAM', '1');
    x.withCredentials = true;
    x.upload.onprogress = e => { if (e.lengthComputable && tien) tien(e.loaded / e.total); };
    const loi = () => { try { return JSON.parse(x.responseText || '{}').error; } catch (e) { return ''; } };
    x.onload = () => x.status === 200 ? xong(JSON.parse(x.responseText || '{}')) : hong(new Error(loi() || ('Lỗi ' + x.status)));
    x.onerror = () => hong(new Error(t('Không gửi được file')));
    x.send(file);
  });
}
// Một file trong bong bóng: ảnh thì xem thẳng, còn lại là thẻ bấm để tải về.
function tepEl(mid, l) {
  if (l.tepDon) return el('div', { class: 'tep-don' }, '📎 ' + l.tep + ' · ' + t('đã dọn vì hết chỗ'));
  const u = '/api/chat/' + encodeURIComponent(mid) + '/tep?tin=' + encodeURIComponent(l.id);
  if (l.tepAnh) {
    const im = el('img', { class: 'tep-anh', src: u, alt: l.tep || '', title: l.tep + ' · ' + coTep(l.tepCo) });
    im.onclick = () => xemAnh(u, l.tep);
    return im;
  }
  return el('a', { class: 'tep-the', href: u, download: l.tep || 'file' },
    el('span', { class: 'tep-icon' }, '📎'),
    el('span', { style: 'min-width:0' }, el('b', {}, l.tep || 'file'), el('div', { class: 'tep-co' }, coTep(l.tepCo))));
}
function chatRows(d) {
  const L = d.lines, key = l => (l.client ? 'm' : 'u') + '|' + (l.byId || l.by), out = [];
  L.forEach((l, i) => {
    const k = key(l), t0 = Date.parse(l.at), first = !(i > 0 && key(L[i - 1]) === k && t0 - Date.parse(L[i - 1].at) < 5 * 60e3);
    const last = !(i < L.length - 1 && key(L[i + 1]) === k && Date.parse(L[i + 1].at) - t0 < 5 * 60e3);
    const inc = l.client, who = inc ? d.name : l.by;
    const av = inc ? (last ? avatarEl('m', d.id, d.av, d.name, 32) : el('span', { class: 'av-sp' })) : null;
    // Tin đã thu hồi KHÔNG tô màu như tin thật: viền nét đứt, chữ mờ — nhìn phát biết là đã gỡ
    const bub = l.thu
      ? el('div', { class: 'bub thu ' + (inc ? 'in' : 'out') }, t('Tin nhắn đã được thu hồi'))
      : el('div', { class: 'bub ' + (inc ? 'in' : 'out') + (first ? ' gfirst' : '') + (last ? ' glast' : '') + (l.tep && !l.text ? ' chitep' : '') },
          (first && (inc || l.by !== me.name)) ? el('div', { class: 'bub-w' }, who) : null,
          l.tep ? tepEl(d.id, l) : null,
          l.text ? el('div', {}, l.text) : null);
    // Dòng dưới bong bóng cho người xem biết tin này đã bị động vào, khỏi phải đoán. Tin đã thu hồi
    // thì chính bong bóng đã ghi rõ rồi nên không ghi thêm lần nữa.
    const ghi = l.sua && !l.thu ? t('Đã chỉnh sửa') : '';
    const tra = (l.traBy || l.traText) ? el('div', { class: 'btra' }, el('b', {}, l.traBy || ''), l.traText || '') : null;
    // gộp cảm xúc trùng nhau lại thành một cái kèm số lượng
    const dem = {};
    [l.cam, l.camMay].forEach(c => { if (c) dem[c] = (dem[c] || 0) + 1; });
    const cams = Object.keys(dem);
    // Viên hành động nổi như cửa sổ MAM: cảm xúc đang thả được tô sáng, bấm lại là bỏ, bấm cái
    // khác là ĐỔI — một người chỉ có một cảm xúc trên một tin, không bao giờ cộng thêm cái nữa.
    const nut = (nhan, title, on, cls) => el('button', { class: cls || null, title: t(title), onclick: on }, nhan);
    const nutIC = (d2, title, on) => el('button', { title: t(title), onclick: on, html: d2 });
    const act = l.id && !l.thu ? el('div', { class: 'bact' },
      CAMS.map(c => nut(c, l.cam === c ? 'Bỏ cảm xúc' : 'Thả cảm xúc', () => chatTin(d.id, { id: l.id, lam: 'cam', cam: l.cam === c ? '' : c }), l.cam === c ? 'on' : null)),
      el('i', { class: 'sep' }),
      nutIC(IC.tra, 'Trả lời tin nhắn', () => { chatTra = { id: l.id, by: who, text: l.text }; render(true); }),
      !inc ? nutIC(IC.sua, 'Sửa tin nhắn', () => suaTin(d.id, l)) : null,
      !inc ? nutIC(IC.thu, 'Thu hồi tin nhắn', () => confirmBox(t('Thu hồi tin nhắn'), t('Thu hồi tin này? Người ngồi máy sẽ không đọc được nội dung nữa.'), t('Thu hồi'), true, () => chatTin(d.id, { id: l.id, lam: 'thu' }))) : null) : null;
    out.push(el('div', { class: 'brow ' + (inc ? 'in' : 'out') + (first ? ' gfirst' : '') }, av,
      el('div', { class: 'bcol' }, tra, bub,
        cams.length ? el('div', { class: 'cams' }, cams.map(c => el('span', { class: 'cam' }, c + (dem[c] > 1 ? ' ' + dem[c] : '')))) : null,
        ghi ? el('div', { class: 'bub-st' }, ghi) : null,
        last ? el('div', { class: 'bub-t' }, fmtDT(l.at)) : null), act));
  });
  return out;
}
// Trang Chat: giữ một yêu cầu chờ tin mới, có tin là vẽ lại ngay (không đợi lượt làm mới 4 giây)
let chatWaiting = false;
async function chatWaitLoop() {
  if (chatWaiting) return;
  chatWaiting = true;
  let v = '';
  while (me && route.view === 'chat') {
    try {
      const r = await api('GET', '/api/chat-wait?v=' + v);
      const typing = (document.activeElement || {}).tagName === 'TEXTAREA' && document.activeElement.value;
      if (v !== '' && String(r.v) !== v && route.view === 'chat' && !typing && !document.hidden) render(true);
      v = String(r.v);
    } catch (e) { await new Promise(ok => setTimeout(ok, 3000)); }
  }
  chatWaiting = false;
}
VIEWS.chat = async (v, quiet) => {
  chatWaitLoop();
  if (me.role === 'view') { v.append(infoNote('Tài khoản Chỉ xem không nhắn tin được.')); return; }
  const [cv, ml] = await Promise.all([api('GET', '/api/chat'), api('GET', '/api/machines')]);
  cv.convs = cv.convs.filter(c => hit(CQ.q, c.name, c.last)).sort((p, q) => String(q.lastAt).localeCompare(String(p.lastAt))); // như Messenger: chỉ tin mới (gửi hoặc nhận) mới đẩy cuộc trò chuyện lên đầu, đọc thì không đổi chỗ
  const sel = chatSel; // không tự mở cuộc nào: mở là đánh dấu đã đọc, phải do người dùng chọn
  // Tên máy Windows na ná nhau (DESKTOP-xxxx), kèm IP mới biết đang nhắn cho máy nào
  const ipCua = {};
  ml.forEach(m => { if (m.ip) ipCua[m.id] = m.ip; });
  const ipEl = (id, css) => ipCua[id] ? el('span', { class: 'mono', style: 'color:var(--faint);font-weight:400;' + (css || '') }, ipCua[id]) : null;
  const side = el('div', { class: 'chat-side' });
  const picker = el('select', { class: 'input', onchange: e => { if (e.target.value) { chatSel = e.target.value; chatTra = null; chatTep = []; render(); } } }, el('option', { value: '' }, t('+ Nhắn máy khác…')),
    ...ml.filter(m => m.canControl !== false && m.online).map(m => el('option', { value: m.id }, m.name + (m.ip ? ' · ' + m.ip : ''))));
  side.append(picker, searchBox('cq', CQ.q, x => CQ.q = x, t('Tìm cuộc trò chuyện…')));
  cv.convs.forEach(c => side.append(el('button', { class: 'chat-conv' + (c.id === sel ? ' on' : '') + (c.unread ? ' unread' : ''), onclick: () => { chatSel = c.id; chatTra = null; chatTep = []; render(); } },
    el('span', { class: 'avwrap' }, avatarEl('m', c.id, c.av, c.name, 34), el('span', { class: 'dot ' + (c.online ? 'on' : '') })), el('div', { style: 'min-width:0;flex:1' }, el('b', {}, c.name), ipEl(c.id, 'font-size:11.5px;margin-left:6px'), el('div', { class: 'chat-last' }, (c.mine ? t('Bạn: ') : '') + c.last)),
    c.unread ? el('span', { class: 'count badge-red' }, String(c.unread)) : null)));
  const main = el('div', { class: 'chat-main' });
  if (!sel) main.append(el('div', { class: 'empty' }, cv.convs.length ? 'Chọn một cuộc trò chuyện ở bên trái để đọc và trả lời.' : 'Chưa có cuộc trò chuyện nào. Chọn một máy đang online ở ô bên trái để bắt đầu.'));
  else {
    const d = await api('GET', '/api/chat/' + sel);
    const log = el('div', { class: 'chat-log' }, d.lines.length ? chatRows(d) : el('div', { class: 'empty' }, 'Chưa có tin nhắn.'));
    const ta = el('textarea', { class: 'input', rows: 2, maxlength: 300, placeholder: t('Nhập tin nhắn… (Enter để gửi)') });
    const send = async () => { if (chatTep.length) return guiHet(); const x = ta.value.trim(); if (!x) return; try { await api('POST', '/api/chat/' + sel, { text: x, traId: chatTra ? chatTra.id : '' }); ta.value = ''; chatTra = null; render(); } catch (e) { fail(e); } };
    // Gửi file: bấm kẹp giấy, dán thẳng ảnh vào ô nhập, hoặc kéo file thả vào khung chat
    const tienBar = el('i', { style: 'display:block;height:100%;width:0;background:var(--accent);border-radius:999px;transition:width .15s' });
    const tienBox = el('div', { style: 'display:none;height:4px;background:var(--surface-3);border-radius:999px;margin:8px 20px 0' }, tienBar);
    const kep = el('input', { type: 'file', multiple: true, style: 'display:none' });
    let dangGui = false;
    // Khay file chờ gửi: chọn bao nhiêu cũng được, xem trước rồi bấm Gửi một lần. Gửi lần lượt
    // từng file (server nhận mỗi lần một file); xong cái nào bỏ cái đó khỏi khay, hỏng giữa chừng
    // thì mấy cái còn lại vẫn nằm trong khay, bấm Gửi lần nữa là đi tiếp.
    const themTep = raw => {
      const ds = [...(raw || [])].filter(Boolean);
      const vua = ds.filter(f => f.size <= TEP_MAX);
      if (vua.length < ds.length) toast(t('File quá lớn, tối đa {0}', coTep(TEP_MAX)), 'warn');
      if (!vua.length) return;
      chatTep = chatTep.concat(vua).slice(0, 20); // trần 20 file một lượt cho khỏi loạn khay
      render();
    };
    const guiHet = async () => {
      if (dangGui || !chatTep.length) return;
      dangGui = true;
      tienBox.style.display = ''; tienBar.style.width = '0';
      const tong = chatTep.length;
      let text = ta.value.trim();
      try {
        while (chatTep.length) {
          const i = tong - chatTep.length;
          await guiTep(sel, chatTep[0], text, p => { tienBar.style.width = Math.round((i + p) / tong * 100) + '%'; });
          text = ''; ta.value = ''; chatTep.shift();
        }
        chatTra = null;
      } catch (e) { fail(e); } finally { dangGui = false; tienBox.style.display = 'none'; render(); }
    };
    kep.onchange = () => { themTep(kep.files); kep.value = ''; };
    ta.onpaste = e => { // chỉ cướp phím dán khi trong bộ nhớ tạm có FILE, dán chữ vẫn bình thường
      const its = [...((e.clipboardData || {}).items || [])].filter(x => x.kind === 'file');
      if (its.length) { e.preventDefault(); themTep(its.map(x => x.getAsFile())); }
    };
    main.ondragover = e => { e.preventDefault(); main.classList.add('tha'); };
    main.ondragleave = () => main.classList.remove('tha');
    main.ondrop = e => { e.preventDefault(); main.classList.remove('tha'); themTep(e.dataTransfer.files); };
    // đang trả lời tin nào thì hiện ngay trên ô nhập, bấm × là thôi
    const thanhTra = chatTra ? el('div', { class: 'tra-bar' }, el('div', { style: 'flex:1;min-width:0' },
      el('b', {}, t('Trả lời {0}', chatTra.by || '')), el('div', { class: 'tra-txt' }, chatTra.text || '')),
      el('button', { class: 'btn', style: 'padding:2px 9px;font-size:14px;line-height:1.3', title: t('Bỏ trả lời'), onclick: () => { chatTra = null; render(); } }, '×')) : null;
    // Xem trước từng file trong khay; ảnh thì hiện thu nhỏ, còn lại là thẻ tên + dung lượng.
    const khay = chatTep.length ? el('div', { class: 'tep-khay' }, chatTep.map((f, i) => {
      const anh = /^image\//.test(f.type);
      if (anh && !f.__u) f.__u = URL.createObjectURL(f);
      return el('div', { class: 'tep-cho' + (anh ? ' anh' : ''), title: (f.name || 'file') + ' · ' + coTep(f.size) },
        anh ? el('img', { src: f.__u, alt: '' })
          : el('span', { class: 'tep-chot' }, el('b', {}, f.name || 'file'), el('i', {}, coTep(f.size))),
        el('button', { class: 'tep-x', title: t('Bỏ file này'), onclick: () => { if (f.__u) URL.revokeObjectURL(f.__u); chatTep.splice(i, 1); render(); } }, '×'));
    })) : null;
    ta.onkeydown = e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } };
    // bấm vào tên máy là sang thẳng trang máy đó (xem thông tin, điều khiển màn hình)
    const tenMay = el('b', { style: 'cursor:pointer', title: t('Mở trang máy này'), onclick: () => go('detail', sel) }, d.name);
    main.append(el('div', { class: 'chat-head' }, tenMay, ipEl(sel, 'font-size:12.5px'), el('span', { style: 'color:var(--faint);font-size:12.5px' }, d.online ? 'Online' : 'Offline, chưa gửi được'),
      el('div', { style: 'flex:1' }),
      el('button', { class: 'btn', style: 'padding:4px 10px;font-size:12px', title: t(chatRong ? 'Hiện lại danh sách cuộc trò chuyện' : 'Ẩn danh sách, cho khung chat rộng hết trang'), onclick: () => { chatRong = !chatRong; render(); } },
        chatRong ? '⟨ ' + t('Thu nhỏ') : t('Mở rộng') + ' ⟩')), log,
      el('div', { class: 'chat-foot' }, thanhTra, khay, tienBox,
        el('div', { class: 'chat-in' }, kep,
          el('button', { class: 'btn kep-btn', title: t('Gửi file hoặc ảnh (tối đa {0})', coTep(TEP_MAX)), onclick: () => kep.click(), html: '<svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M20 11.5 12.3 19.2a4.6 4.6 0 0 1-6.5-6.5l7.9-7.9a3.1 3.1 0 0 1 4.3 4.3l-7.9 7.9a1.5 1.5 0 0 1-2.2-2.2l7.3-7.3"/></svg>' }),
          ta, el('button', { class: 'btn primary', disabled: !d.online, onclick: send }, 'Gửi'))));
    // tự kéo xuống cuối khi mở hoặc có tin mới; làm mới định kỳ thì giữ nguyên chỗ đang đọc
    const grew = chatLen[sel] !== d.lines.length; chatLen[sel] = d.lines.length;
    if (!quiet || grew) setTimeout(() => { log.scrollTop = log.scrollHeight; }, 0); else chatKeep = log;
  }
  v.append(el('div', { class: 'chat-wrap' + (chatRong && sel ? ' rong' : '') }, side, main));
};
VIEWS.requests = async v => {
  const all = await api('GET', '/api/requests?status=' + RF.st);
  // gấp lên đầu, rồi mới > đang xử lý > đã xong, trong cùng nhóm thì mới nhất trước
  const ord = { new: 0, working: 1, done: 2 };
  const list = all.filter(q => (RF.type === 'all' || (q.deviceType || '') === RF.type) && (!RF.from || dayOf(q.created) >= RF.from) && (!RF.to || dayOf(q.created) <= RF.to) && hit(RF.q, q.name, q.text, q.reporter, q.phone, q.empId)).sort((p, q) => (!!q.urgent) - (!!p.urgent) || ord[p.status] - ord[q.status] || String(q.created).localeCompare(String(p.created)));
  const kinds = [...new Set(all.map(q => q.deviceType || '').filter(Boolean))];
  if (me.role === 'super') {
    const types = await api('GET', '/api/device-types');
    const save = async arr => { try { await api('PUT', '/api/device-types', { types: arr }); render(); } catch (e) { fail(e); } };
    const inp = el('input', { class: 'input', maxlength: 30, placeholder: 'Thêm loại thiết bị, ví dụ: Máy chiếu', style: 'flex:1;min-width:180px' });
    const cl = el('input', { class: 'input', maxlength: 30, placeholder: 'SĐT/Zalo', value: CONTACT === 'SĐT/Zalo' ? '' : CONTACT, style: 'flex:1;min-width:180px' });
    const add = () => { const x = inp.value.trim(); if (x) save(types.concat(x)); };
    inp.onkeydown = e => { if (e.key === 'Enter') add(); };
    v.append(el('div', { class: 'card', style: 'margin-bottom:12px' }, el('div', { class: 'card-h' }, el('h3', {}, 'Loại thiết bị trong yêu cầu hỗ trợ'), el('span', { class: 'sub' }, '· hiện trong ô chọn ở cửa sổ MAM của người dùng')),
      el('div', { class: 'card-b' }, el('div', { style: 'display:flex;flex-wrap:wrap;gap:8px' }, types.map(x => el('span', { style: 'display:inline-flex;align-items:center;gap:6px;background:var(--surface-3);border-radius:999px;padding:5px 6px 5px 12px;font-size:13px;font-weight:600' }, x,
        types.length > 1 ? el('button', { class: 'btn', title: 'Xóa', style: 'padding:0 7px;font-size:13px;line-height:20px;border-radius:999px', onclick: () => save(types.filter(y => y !== x)) }, '×') : null))),
        el('div', { style: 'display:flex;gap:8px;margin-top:12px;flex-wrap:wrap' }, inp, el('button', { class: 'btn primary', onclick: add }, 'Thêm')),
        el('div', { style: 'border-top:1px solid var(--border);margin-top:14px;padding-top:12px' }, el('b', { style: 'font-size:13px' }, 'Tên ô liên hệ của người báo'), el('span', { class: 'sub', style: 'margin-left:8px' }, '· ví dụ: WeChat ID, Telegram. Để trống = SĐT/Zalo'),
          el('div', { style: 'display:flex;gap:8px;margin-top:8px;flex-wrap:wrap' }, cl, el('button', { class: 'btn primary', onclick: async () => { try { CONTACT = (await api('PUT', '/api/contact-label', { label: cl.value })).label; toast('Đã lưu tên ô liên hệ'); render(); } catch (e) { fail(e); } } }, 'Lưu'))))));
  }
  // Thanh lọc: hàng 1 = trạng thái + loại thiết bị + tìm; hàng 2 = ngày gửi (nút nhanh Hôm nay/Hôm qua/7 ngày/30 ngày + khoảng ngày)
  const ymd = d => dayOf(d.toISOString());
  const daysAgo = n => ymd(new Date(Date.now() - n * 864e5));
  const today = ymd(new Date()), yest = daysAgo(1);
  const quick = [['Hôm nay', today, today], ['Hôm qua', yest, yest], ['7 ngày', daysAgo(6), today], ['30 ngày', daysAgo(29), today]];
  const setRange = (f, tt) => { RF.from = f; RF.to = tt; render(); };
  const chip = ([l, f, tt]) => el('button', { class: 'chip' + (RF.from === f && RF.to === tt ? ' on' : ''), onclick: () => RF.from === f && RF.to === tt ? setRange('', '') : setRange(f, tt) }, l);
  v.append(el('div', { class: 'fbar' },
    el('div', { class: 'frow' }, el('div', { class: 'seg' }, [['open', 'Chưa xong'], ['done', 'Đã xong'], ['', 'Tất cả']].map(([k, l]) => el('button', { class: RF.st === k ? 'on' : '', onclick: () => { RF.st = k; render(); } }, l))),
      el('span', { style: 'color:var(--muted);font-size:12.5px' }, t('{0} yêu cầu', list.length)), el('div', { style: 'flex:1' }),
      el('select', { class: 'input', style: 'max-width:200px', onchange: e => { RF.type = e.target.value; render(); } }, el('option', { value: 'all' }, t('Mọi loại thiết bị')), ...kinds.map(k => el('option', { value: k, selected: RF.type === k }, k))),
      searchBox('rfq', RF.q, x => RF.q = x, t('Tìm máy, người báo, nội dung…'))),
    el('div', { class: 'frow fdate' }, el('span', { class: 'flab' }, 'Ngày gửi'), ...quick.map(chip), el('span', { class: 'fsep' }), rangePicker(RF.from, RF.to, setRange),
      RF.from || RF.to ? el('button', { class: 'btn fclr', onclick: () => setRange('', '') }, 'Xóa lọc ngày') : null)));
  if (!list.length) v.append(el('div', { style: 'margin-top:12px' }, el('div', { class: 'empty' }, 'Không có yêu cầu nào')));
  v.append(...list.map(requestCard));
  v.append(el('div', { style: 'margin-top:12px' }, infoNote('Người ngồi máy gửi yêu cầu từ cửa sổ MAM (icon khay hệ thống). Trả lời ở đây sẽ hiện ngay trong cửa sổ đó.')));
};

/* ---------- Kiểm kê ---------- */
// một ổ cứng: tên, loại (SSD/HDD), dung lượng, tình trạng theo Windows; rê chuột xem nhiệt độ, độ mòn, giờ chạy
// RAM: dung lượng, loại, và cắm mấy thanh trên tổng số khe. Agent cũ chưa gửi số thanh thì chỉ hiện dung lượng.
// Số thanh luôn đúng. Số khe thì tin BIOS, mà có bo khai dư (H310M DS2 có 2 khe, BIOS khai 4),
// nên chỉ nói ở tab Phần cứng và ghi rõ là BIOS khai.
const ramText = (h, full) => !h || !h.ramGB ? '' : h.ramGB + ' GB' + (h.ramType ? ' ' + h.ramType : '')
  + (h.ramSticks ? ' · ' + t('{0} thanh', h.ramSticks) : '')
  + (full && h.ramSlots > h.ramSticks ? ' · ' + t('BIOS khai {0} khe', h.ramSlots) : '');
const diskLine = d => {
  const tip = [];
  if (d.note) tip.push(t(d.note));
  if (d.healthPct != null) tip.push(t('Sức khỏe {0}%', Math.round(d.healthPct)));
  if (d.lifeLeft != null) tip.push(t('Tuổi thọ còn {0}%', Math.round(d.lifeLeft)));
  if (d.tempC != null) tip.push(t('Nhiệt độ {0}°C', Math.round(d.tempC)));
  if (d.wear != null) tip.push(t('Mòn {0}%', Math.round(d.wear)));
  if (d.hours != null) tip.push(t('{0} giờ chạy', d.hours));
  if (d.serial) tip.push(d.serial);
  return el('div', { style: 'display:flex;gap:6px;align-items:center;flex-wrap:wrap;padding:1px 0', title: tip.join(' · ') },
    el('span', { class: 'mono', style: 'font-size:12px' }, (d.sizeGB ? d.sizeGB + ' GB' : '') + (d.type ? ' ' + d.type : '')),
    el('span', { style: 'font-size:12px;color:var(--muted)' }, d.model || ''),
    d.health ? el('span', { title: d.note ? t(d.note) : '' }, pill(diskPill(d.health), diskNhan(d))) : null,
    // tuổi thọ còn 100% mà vẫn "Cần chú ý" thì lý do nằm ở đây (khối hỏng đã thay chẳng hạn)
    d.note ? el('div', { style: 'font-size:11.5px;color:var(--muted);margin-top:2px' }, t(d.note)) : null);
};
const IV = { group: 'all', q: '' };
VIEWS.inventory = async v => {
  const [all, g] = await Promise.all([api('GET', '/api/inventory'), api('GET', '/api/groups')]);
  groups = g.groups.map(x => x.name);
  const q = IV.q.trim().toLowerCase();
  const dtxt = it => (it.disks || []).map(d => [d.model, d.type, d.sizeGB].join(' ')).join(' ');
  const list = all.filter(it => (IV.group === 'all' || (IV.group === '__none' ? !it.group : it.group === IV.group)) && (!q || [it.name, it.ip, it.os, it.board, it.cpu, it.ramType, dtxt(it)].join(' ').toLowerCase().includes(q)));
  v.append(el('div', { class: 'fbar' }, el('div', { class: 'frow' },
    select([['all', 'Tất cả nhóm'], ['__none', 'Chưa phân nhóm'], ...groups.map(x => [x, x])], IV.group, x => { IV.group = x; render(); }),
    el('span', { style: 'color:var(--muted);font-size:12.5px' }, t('{0} máy', list.length)), el('div', { style: 'flex:1' }),
    el('a', { class: 'btn', href: '/api/export/inventory.xlsx' + grpQ(IV.group) }, 'Xuất Excel'), el('a', { class: 'btn', href: '/api/export/inventory.csv' + grpQ(IV.group) }, 'Xuất CSV'),
    searchBox('ivq', IV.q, x => IV.q = x, t('Tìm máy, IP, main, chip, ổ cứng…')))));
  v.append(el('div', { class: 'card' }, el('div', { class: 'card-b', style: 'padding:0 16px 8px' }, table(['Máy', 'Nhóm', 'Main', 'Chip', 'RAM', 'Ổ cứng', 'Windows', 'IP'], list.map(it => el('tr', { class: 'nohover' },
    el('td', { style: 'font-weight:600' }, it.name),
    el('td', {}, it.group || el('span', { style: 'color:var(--faint)' }, 'Chưa phân nhóm')),
    el('td', { style: 'font-size:12.5px' }, it.board || '—'),
    el('td', { style: 'font-size:12.5px' }, it.cpu || '—'),
    el('td', { class: 'mono', style: 'white-space:nowrap' }, ramText(it) || '—'),
    el('td', {}, (it.disks || []).length ? (it.disks || []).map(diskLine) : '—'),
    el('td', { style: 'font-size:12.5px' }, it.os || '—'),
    el('td', { class: 'mono' }, it.ip || '—'))), 'Không có máy nào'))));
  v.append(el('div', { style: 'margin-top:12px' }, infoNote('Phần cứng và tình trạng ổ cứng lấy tự động từ agent (tình trạng, nhiệt độ, độ mòn theo Windows). Rê chuột vào ổ cứng để xem nhiệt độ, độ mòn, giờ chạy và số sê-ri.')));
};

/* ---------- Bảo mật & bản vá ---------- */
VIEWS.security = async v => {
  const list = await api('GET', '/api/security');
  const avPill = x => !x.av ? el('span', { style: 'color:var(--faint)' }, 'Chưa rõ') : /TẮT/.test(x.av) ? pill('crit', x.av) : pill('ok', x.av);
  v.append(el('div', { class: 'card' }, el('div', { class: 'card-b', style: 'padding:0 16px 8px' }, table(['Máy', 'Nhóm', 'Trạng thái', 'Diệt virus', 'Cập nhật diệt virus', 'Windows Update gần nhất'], list.map(x => el('tr', { onclick: () => go('detail', x.id) },
    el('td', { style: 'font-weight:600' }, x.name), el('td', {}, x.group || 'Chưa phân nhóm'), el('td', {}, x.online ? pill('ok', 'Online') : pill('off', 'Offline')),
    el('td', {}, avPill(x)), el('td', { class: 'mono' }, x.avUpdated ? fmtDT(x.avUpdated) : '—'), el('td', { class: 'mono' }, x.lastPatch || '—'))), 'Chưa có máy nào'))));
  v.append(el('div', { style: 'margin-top:12px' }, infoNote('Chỉ xem tình trạng Windows Defender và bản vá Windows Update do agent đọc được, không ép cài hay chạy cập nhật từ xa. Máy dùng diệt virus khác Defender sẽ hiện "Chưa rõ".')));
};

/* ---------- Qua Internet ---------- */
VIEWS.net = async v => {
  v.append(infoNote('MAM Console chạy trong mạng công ty (LAN) theo mặc định. Muốn mở từ nhà hoặc đang đi công tác, chọn một trong các cách dưới — tất cả đều làm trên máy chạy mam-server, không cần đổi gì ở Console hay agent.'));
  v.append(el('div', { style: 'margin-top:12px;display:flex;flex-direction:column;gap:12px' },
    card('Cách 1 — VPN công ty (khuyên dùng)', 'an toàn nhất', el('div', { style: 'font-size:13px;line-height:1.7;color:var(--muted)' }, 'Cài VPN (WireGuard, Tailscale, OpenVPN...) cho máy chạy mam-server và cho máy đại ca. Khi bật VPN, máy đại ca coi như đang ở trong mạng công ty, vào Console bằng địa chỉ IP nội bộ như bình thường. Không mở cổng nào ra Internet.')),
    card('Cách 2 — Mở cổng router (port-forward) + HTTPS', 'cần biết cấu hình router, có rủi ro nếu làm sai', el('div', { style: 'font-size:13px;line-height:1.7;color:var(--muted)' },
      el('p', { style: 'margin:0 0 8px' }, '1. Trên router công ty, chuyển tiếp (port forward) một cổng ngoài (ví dụ 8443) vào địa chỉ IP nội bộ và cổng của mam-server (mặc định 7070).'),
      el('p', { style: 'margin:0 0 8px' }, '2. Bắt buộc chạy HTTPS (không dùng HTTP thuần qua Internet): xin chứng chỉ miễn phí (Let\'s Encrypt) cho một tên miền trỏ về IP công ty, rồi chạy server kèm chứng chỉ:'),
      el('div', { class: 'pre' }, 'mam-server -addr :8443 -cert fullchain.pem -key privkey.pem'),
      el('p', { style: 'margin:8px 0 0' }, '3. Đổi tài khoản Super admin sang mật khẩu thật mạnh, và đặt Mã đăng ký ở mục Cài đặt để máy lạ không tự đăng ký được.'))),
    card('Cách 3 — Dịch vụ tunnel (Cloudflare Tunnel, Tailscale Funnel...)', 'nhanh, không cần mở cổng router', el('div', { style: 'font-size:13px;line-height:1.7;color:var(--muted)' }, 'Các dịch vụ này tự tạo đường hầm HTTPS ra ngoài mà không cần mở cổng. Cài theo hướng dẫn của dịch vụ, trỏ vào cổng mam-server đang chạy nội bộ (mặc định 7070). Đây là dịch vụ của bên thứ ba, cân nhắc trước khi dùng cho dữ liệu công ty.'))));
  v.append(el('div', { style: 'margin-top:12px' }, infoNote('Dù chọn cách nào, luôn bật mật khẩu mạnh cho mọi tài khoản, và cân nhắc đặt Mã đăng ký (mục Cài đặt) để chặn máy lạ tự ghi danh khi Console lộ ra Internet.')));
};

/* ---------- Chính sách ---------- */
VIEWS.policy = async v => {
  const [list, g] = await Promise.all([api('GET', '/api/policies'), api('GET', '/api/groups')]);
  groups = g.groups.map(x => x.name);
  const gsel = select([['', 'Chưa phân nhóm'], ...groups.map(x => [x, x])], VIEWS.policy.cur || '', x => { VIEWS.policy.cur = x; render(); });
  const cur = VIEWS.policy.cur || '';
  const nmay = cur === '' ? (g.ungrouped || 0) : ((g.groups.find(x => x.name === cur) || {}).count || 0);
  const p = list.find(x => x.group === cur) || { group: cur, usb: false, sitesOn: false, sites: [], appsOn: false, apps: [], hoursOn: false, from: '08:00', to: '18:00' };
  const usb = el('input', { type: 'checkbox', checked: p.usb });
  const sitesOn = el('input', { type: 'checkbox', checked: p.sitesOn }), sites = el('textarea', { class: 'input', rows: 4, placeholder: 'Ô đang trống. Mỗi dòng một tên miền, ví dụ: facebook.com', style: 'width:100%' }, (p.sites || []).join('\n'));
  const appsOn = el('input', { type: 'checkbox', checked: p.appsOn }), apps = el('textarea', { class: 'input', rows: 4, placeholder: 'Ô đang trống. Mỗi dòng một tên tiến trình, ví dụ: steam.exe', style: 'width:100%' }, (p.apps || []).join('\n'));
  const hoursOn = el('input', { type: 'checkbox', checked: p.hoursOn }), from = input('', 'time', p.from || '08:00'), to = input('', 'time', p.to || '18:00');
  const dis = !isSuper();
  [usb, sitesOn, sites, appsOn, apps, hoursOn, from, to].forEach(x => x.disabled = dis);
  v.append(el('div', { class: 'filters' }, el('div', { class: 'grow' }, field('Áp dụng cho nhóm máy', gsel))));
  v.append(el('div', { style: 'font-size:12.5px;margin-top:2px;color:var(--' + (nmay ? 'muted' : 'warn') + ')' },
    nmay ? t('Chính sách này áp cho {0} máy trong nhóm.', nmay) : 'Nhóm này chưa có máy nào, lưu chính sách cũng không máy nào bị áp.'));
  if (!isSuper()) v.append(infoNote('Chỉ Super admin đổi chính sách. Bạn đang xem.'));
  v.append(el('div', { style: 'margin-top:12px;display:flex;flex-direction:column;gap:12px' },
    card('Khóa ổ USB', 'chặn mọi USB lưu trữ cắm vào máy trong nhóm này', el('div', { style: 'display:flex;flex-direction:column;gap:8px' }, el('label', { class: 'chk' }, usb, 'Bật khóa USB'), el('div', { style: 'font-size:11.5px;color:var(--faint)' }, 'Chỉ chặn ổ cắm vào SAU khi máy nhận chính sách. Ổ đang cắm sẵn phải rút ra cắm lại mới bị chặn.'))),
    card('Chặn trang web', 'theo tên miền, mỗi dòng một trang', el('div', { style: 'display:flex;flex-direction:column;gap:8px' }, el('label', { class: 'chk' }, sitesOn, 'Bật chặn web'), sites, el('div', { style: 'font-size:11.5px;color:var(--faint)' }, 'Khi bật, agent chặn bằng bộ lọc DNS ngay trên máy: chặn cả mọi tên miền phụ (m., web., video, ảnh) trên mọi trình duyệt, kèm các máy chủ DNS mã hóa trình duyệt hay dùng để lách. Có tác dụng trên Windows và macOS chạy agent 1.1.43 trở lên; Linux chỉ chặn qua file hosts. Trình duyệt đang mở cần tải lại trang.'))),
    card('Chặn ứng dụng', 'theo tên tiến trình .exe, mỗi dòng một ứng dụng', el('div', { style: 'display:flex;flex-direction:column;gap:8px' }, el('label', { class: 'chk' }, appsOn, 'Bật chặn ứng dụng'), apps, el('div', { style: 'font-size:11.5px;color:var(--faint)' }, 'Không chặn lúc mở: agent tắt ứng dụng trong vòng 8 giây sau khi nó chạy. Đổi tên file .exe thì không chặn được.'))),
    card('Giờ được dùng máy', 'ngoài khoảng này máy bị đẩy về màn hình đăng nhập', el('div', { style: 'display:flex;flex-direction:column;gap:8px' }, el('label', { class: 'chk' }, hoursOn, 'Bật giới hạn giờ'), el('div', { style: 'display:flex;gap:10px;align-items:center' }, field('Từ', from), field('Đến', to)), el('div', { style: 'font-size:11.5px;color:var(--faint)' }, 'Đây là khoảng giờ ĐƯỢC dùng máy. Mặc định 08:00–18:00 chính là giờ làm việc, nên để nguyên rồi bật trong giờ làm sẽ không thấy gì xảy ra. Chạy được trên mọi bản Windows, kể cả Home. Máy nào không khóa được thì ghi lý do vào tab Lỗi của máy.'))),
    isSuper() ? el('div', {}, el('button', { class: 'btn primary', onclick: async () => {
      const sl = sites.value.split('\n'), al = apps.value.split('\n');
      try { await api('PUT', '/api/policies', { group: cur, usb: usb.checked, sitesOn: sitesOn.checked, sites: sl, appsOn: appsOn.checked, apps: al, hoursOn: hoursOn.checked, from: from.value, to: to.value }); toast('Đã lưu chính sách'); render(); } catch (e) { fail(e); } } }, 'Lưu chính sách')) : null));
  v.append(el('div', { style: 'margin-top:12px' }, infoNote('Chính sách gửi tới máy mỗi lần agent báo cáo (vài giây). Chưa đặt chính sách cho nhóm nào = nhóm đó không bị hạn chế.')));
};

/* ---------- Phát hiện máy trong LAN ---------- */
const kindIcon = { Windows: '🖥️', 'iPhone/iPad': '📱', 'Linux/macOS': '🐧', 'Thiết bị mạng': '📶', Khác: '❓' };
VIEWS.discover = async v => {
  const sg = await api('GET', '/api/discover');
  const cidr = input('ví dụ 192.168.1.0/24', 'text', VIEWS.discover.cidr || (sg.suggest && sg.suggest[0]) || '');
  const btn = el('button', { class: 'btn primary', onclick: scan }, 'Quét mạng');
  const box = el('div', { style: 'margin-top:12px' });
  v.append(el('div', { class: 'filters' }, field('Dải mạng nội bộ (tối đa 1.024 địa chỉ)', cidr), btn));
  if (sg.suggest && sg.suggest.length) v.append(el('div', { style: 'font-size:12px;color:var(--muted);margin-top:4px' }, t('Gợi ý theo máy server: {0}', sg.suggest.join(', '))));
  // Tự cài hàng loạt: tải file agent đã gắn sẵn địa chỉ server, đưa tới từng máy cho người dùng bấm đúp (không cần mật khẩu máy)
  const riDl = async osKey => {
    try {
      const r = await fetch('/api/agent-download?lang=' + MAMI.lang() + (osKey === 'windows32' ? '&os=windows32' : ''), { credentials: 'same-origin' });
      if (!r.ok) { let m = 'Lỗi ' + r.status; try { m = (await r.json()).error || m; } catch (e) { } throw new Error(trErr(m)); }
      const a = el('a', { href: URL.createObjectURL(await r.blob()), download: osKey === 'windows32' ? 'Cai-MAM-Agent-x86.exe' : 'Cai-MAM-Agent.exe' }); document.body.append(a); a.click(); a.remove();
      toast(t('Đã tải file cài agent'));
    } catch (e) { fail(e); }
  };
  if (isSuper()) v.append(el('div', { style: 'margin-top:12px' }, card('Tự cài hàng loạt (không cần mật khẩu máy)', 'cách chắc ăn, hợp mạng không có domain', el('div', { style: 'display:flex;flex-direction:column;gap:8px' },
    el('div', { style: 'font-size:12.5px;color:var(--muted);line-height:1.6' }, t('Tải file dưới đây (đã gắn sẵn địa chỉ server và mã đăng ký), bỏ vào thư mục chia sẻ / USB / gửi Zalo. Trên mỗi máy bấm đúp file rồi bấm Yes ở hộp quyền Administrator — máy hiện trên Console sau vài giây. Cách này không cần mật khẩu máy, chạy được cả máy không mật khẩu hay tài khoản admin tự tạo.')),
    el('div', { style: 'display:flex;gap:8px;flex-wrap:wrap' },
      el('button', { class: 'btn primary', style: 'padding:6px 12px;font-size:12.5px', onclick: () => riDl() }, 'Tải file cài agent'),
      el('button', { class: 'btn', style: 'padding:6px 12px;font-size:12.5px', onclick: () => riDl('windows32') }, 'Bản 32-bit (máy cũ)'))))));
  v.append(box);
  async function scan() {
    VIEWS.discover.cidr = cidr.value;
    btn.disabled = true; btn.textContent = t('Đang quét… (tối đa 40 giây)');
    box.innerHTML = '';
    try {
      const r = await api('POST', '/api/discover', { cidr: cidr.value });
      // Cài từ xa (Super admin): máy Windows mở cổng 445, chưa cài MAM
      const canRI = f => isSuper() && !f.agent && f.ports.indexOf(445) >= 0;
      const ri = VIEWS.discover.ri = { cells: {}, picks: new Set() };
      const riCell = f => { const c = el('td', { style: 'white-space:nowrap' }); ri.cells[f.ip] = c; c.append(el('button', { class: 'btn', style: 'padding:4px 10px;font-size:12px', onclick: () => riAsk([f.ip]) }, 'Cài agent')); return c; };
      const foundRow = f => el('tr', { class: 'nohover' },
        isSuper() ? el('td', {}, canRI(f) ? el('input', { type: 'checkbox', onchange: e => { e.target.checked ? ri.picks.add(f.ip) : ri.picks.delete(f.ip); bulk.disabled = !ri.picks.size; } }) : null) : null,
        el('td', {}, kindIcon[f.kind] || '❓'), el('td', { class: 'mono' }, f.ip), el('td', {}, f.host || '—'), el('td', { class: 'mono' }, f.ports.join(', ')),
        el('td', {}, f.agent ? pill('ok', f.agent) : pill('warn', 'Chưa')),
        isSuper() ? (canRI(f) ? riCell(f) : el('td', {})) : null);
      const bulk = el('button', { class: 'btn primary', disabled: true, onclick: () => riAsk([...ri.picks]) }, 'Cài agent cho các máy đã chọn');
      const tb = table([...(isSuper() ? [''] : []), '', 'IP', 'Tên máy (DNS)', 'Cổng mở', 'Đã cài MAM?', ...(isSuper() ? ['Cài từ xa'] : [])], r.found.map(foundRow), 'Không thấy thiết bị nào phản hồi');
      if (isSuper() && r.found.some(canRI)) box.append(el('div', { style: 'display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin:10px 0' }, bulk,
        el('span', { style: 'font-size:12.5px;color:var(--muted)' }, t('Chỉ máy Windows mở cổng 445. Cần tài khoản quản trị của máy đó.'))));
      riPoll();
      box.append(el('div', { style: 'margin:10px 0;color:var(--muted);font-size:12.5px' }, t('Đã quét {0} địa chỉ trong {1}, thấy {2} thiết bị có phản hồi.', r.scanned, r.cidr, r.found.length) + (r.partial ? ' ' + t('(hết thời gian, có thể chưa quét xong)') : '')));
      box.append(card('Kết quả', null, tb));
    } catch (e) { fail(e); } finally { btn.disabled = false; btn.textContent = t('Quét mạng'); }
  }
  v.append(el('div', { style: 'margin-top:12px' }, infoNote('Dò cổng TCP thường gặp (135, 445, 3389, 22, 80, 443, 5900, 62078) để đoán có máy đang chạy, không đọc được nội dung máy. Dùng để tìm máy chưa cài MAM Agent trong mạng nội bộ.')));
  if (isSuper()) v.append(el('div', { style: 'margin-top:8px' }, infoNote('Cài agent từ xa: server chép agent qua ổ quản trị ẩn ADMIN$ (cổng 445) rồi chạy cài bằng quyền SYSTEM, như PsExec. Cần tài khoản quản trị của máy đó: tài khoản quản trị domain, hoặc tài khoản Administrator gốc của máy. Máy Windows 7/8 được cài bản agent PowerShell. Người dùng máy đó không phải bấm gì, chỉ thấy cửa sổ MAM hiện lên khi cài xong. Mật khẩu không được lưu.')));
  // hộp nhập tài khoản quản trị; "nhớ tạm" chỉ giữ trong trang này, tải lại trang là mất
  function riAsk(ips) {
    if (!ips.length) return;
    const u = input('Administrator, hoặc TENMIEN\\admin', 'text', (VIEWS.discover.cred || {}).user || '');
    const p = input('', 'password', (VIEWS.discover.cred || {}).password || '');
    const keep = el('input', { type: 'checkbox', checked: !!VIEWS.discover.cred });
    const err = el('div', { style: 'color:var(--crit);font-size:12.5px;min-height:16px' });
    modal(t('Cài agent lên {0} máy', ips.length), el('div', {},
      el('div', { style: 'font-size:12.5px;color:var(--muted);margin-bottom:10px;word-break:break-all' }, ips.join(', ')),
      field('Tài khoản quản trị của máy', u, 'Tài khoản quản trị domain, hoặc Administrator gốc của máy. Tài khoản quản trị tự tạo thường bị Windows chặn quản trị từ xa.'),
      field('Mật khẩu', p),
      el('div', { style: 'font-size:12px;color:var(--muted);margin:2px 0 6px;line-height:1.5' }, t('Để trống cả hai ô để dùng chính tài khoản đang chạy server MAM — chỉ được khi server chạy bằng tài khoản quản trị domain có quyền trên máy đích.')),
      el('label', { style: 'display:flex;gap:8px;align-items:center;font-size:13px;margin:6px 0' }, keep, t('Nhớ tạm cho các máy tiếp theo (mất khi tải lại trang)')), err),
      [{ label: 'Hủy', on: c => c() }, { label: 'Cài', cls: 'primary', on: async c => {
        const uu = u.value.trim();
        if ((uu === '') !== (p.value === '')) { err.textContent = t('Nhập cả tài khoản và mật khẩu, hoặc để trống cả hai'); return; }
        VIEWS.discover.cred = keep.checked && uu ? { user: uu, password: p.value } : null;
        try { await api('POST', '/api/remote-install', { ips, user: uu, password: p.value, lang: MAMI.lang() }); c(); riPoll(); } catch (e) { err.textContent = trErr(e.message); }
      } }]);
  }
  // cập nhật cột "Cài từ xa" mỗi 2 giây cho tới khi không còn máy đang cài
  async function riPoll() {
    const ri = VIEWS.discover.ri;
    if (!ri || !isSuper() || ri.timer) return;
    let jobs = [];
    try { jobs = await api('GET', '/api/remote-install'); } catch (e) { return; }
    let running = false;
    jobs.forEach(j => {
      const c = ri.cells[j.ip]; if (!c) return;
      if (j.state === 'running') running = true;
      c.innerHTML = '';
      c.append(el('div', { style: 'display:flex;gap:8px;align-items:center;white-space:normal;max-width:360px' },
        j.state === 'running' ? pill('warn', t('Đang cài')) : j.state === 'ok' ? pill('ok', t('Xong')) : pill('crit', t('Lỗi')),
        el('span', { style: 'font-size:12px;color:var(--muted)' }, t(j.status)),
        j.state === 'fail' ? el('button', { class: 'btn', style: 'padding:3px 9px;font-size:12px', onclick: () => riAsk([j.ip]) }, 'Thử lại') : null));
    });
    if (running && document.body.contains(Object.values(ri.cells)[0] || document.body)) ri.timer = setTimeout(() => { ri.timer = null; riPoll(); }, 2000);
  }
};

/* ---------- Thiết bị mạng (camera, máy chấm công, switch) ---------- */
// Không cài được agent lên các thiết bị này nên chỉ kiểm IP còn sống hay không (gõ cổng TCP, không
// được thì ping). Riêng camera có nhập tài khoản thì server đo luồng hình RTSP để biết còn ra hình.
const DEVK = [['camera', 'Camera'], ['attend', 'Máy chấm công'], ['printer', 'Máy in & máy photo'], ['switch', 'Switch'], ['router', 'Router'], ['wifi', 'Thiết bị WiFi'], ['led', 'Bảng LED'], ['other', 'Khác']];
const devKind = k => ((DEVK.find(x => x[0] === k) || [0, 'Khác'])[1]);
const DEVF = { g: 'all', k: 'all', st: 'all', sx: 'loi', nguoc: false, q: '', chon: new Set() };
// Một thiết bị thuộc nhiều nhóm: camera khu Hải Quan vừa nằm trong nhóm Hải Quan để xem riêng,
// vừa nằm trong nhóm chung của công ty để đếm chung.
const nhomCua = d => (d && d.groups) || [];
// Tên thiết bị: bản tiếng Việt là chính, Console để tiếng Trung thì hiện tên gốc trong file công ty.
const tenTB = d => (MAMI.lang() === 'zh' && d && d.nameZh) ? d.nameZh : ((d && d.name) || '');
const coNhom = (d, g) => nhomCua(d).indexOf(g) >= 0;
// Tình trạng để lọc, và cách sắp xếp. 'loi' = cái đang hỏng lên đầu.
const DEVST = [['all', 'Mọi tình trạng'], ['up', 'Đang hoạt động'], ['down', 'Mất kết nối'], ['tung', 'Đã từng mất kết nối'], ['novideo', 'Camera không ra hình'], ['new', 'Chưa kiểm']];
const DEVSX = [['loi', 'Đang hỏng lên đầu'], ['name', 'Tên A→Z'], ['ip', 'Địa chỉ IP'], ['group', 'Nhóm'], ['kind', 'Loại'], ['checked', 'Kiểm gần nhất']];
// "tung" = đang chạy nhưng còn cảnh báo chưa ai bấm Đã xử lý, tức là đã từng rớt
const devTung = d => d.done && d.up && d.canhBao > 0;
// "treo" = đo được luồng hình và không có hình. Camera không cho vào hoặc gọi không tới là CHƯA ĐO ĐƯỢC,
// đếm nó vào đám "không ra hình" là vũ oan — đại ca chỉ cần biết hoạt động hay hoạt động mà bị treo.
const devTreo = d => d.vid && !d.video && !d.saiTK && !d.khongDo;
const devHop = (d, st) => st === 'all' || (st === 'up' ? d.done && d.up : st === 'down' ? d.done && !d.up
  : st === 'tung' ? devTung(d) : st === 'new' ? !d.done : d.done && d.up && devTreo(d));
// điểm xấu: càng hỏng càng nhỏ, để xếp lên đầu. Cái đã từng rớt nằm trên cái vẫn chạy ngon.
const devXau = d => !d.done ? 4 : !d.up ? 0 : devTreo(d) ? 1 : devTung(d) ? 2 : 3;
const devSoIP = d => String(d.ip).split('.').reduce((a, b) => a * 256 + (+b || 0), 0);
// Trạng thái một thiết bị: [màu, chữ, chi tiết]
function devState(d) {
  if (!d.done) return ['off', 'Chưa kiểm', ''];
  if (!d.up) return ['crit', 'Mất kết nối', d.since ? t('từ {0}', fmtDT(d.since)) : ''];
  const openPorts = d.ports && d.ports.length ? t('mở cổng {0}', d.ports.join(', ')) : d.way === 'ping' ? t('trả lời ping') : '';
  // đang chạy nhưng còn cảnh báo chưa xác nhận = đã từng rớt, phải thấy được chứ không im lặng
  const tung = !d.canhBao ? '' : (d.rot
    ? t('ngắt {0}, có lại {1}', gioNgan(d.rot), d.lai ? gioNgan(d.lai) : gioNgan(d.since))
    : t('đã từng mất kết nối')) + ' · ';
  // Camera không cho vào: nó vẫn trả lời trên mạng nên là ĐANG HOẠT ĐỘNG. Đại ca không muốn
  // thấy chuyện tài khoản ở đây; ô điền tài khoản vẫn nằm trong hộp chi tiết thiết bị.
  if (d.saiTK) return ['ok', 'Hoạt động', tung + openPorts];
  // hỏi không tới camera thì CHƯA BIẾT nó có hình hay không — đừng nói như thể đã biết
  if (d.khongDo) return ['off', 'Chưa đo được luồng hình', tung + (d.vidLoi ? trErr(d.vidLoi) : openPorts)];
  // nói rõ ĐO ĐƯỢC GÌ chứ không chỉ kết luận: "không ra hình" mà không nói vì sao thì không ai tin
  if (d.vid) return d.video ? ['ok', 'Có hình', tung + t('{0} kbps', d.kbps)] : ['warn', 'Sống nhưng không ra hình', tung + (d.vidLoi ? trErr(d.vidLoi) : openPorts)];
  return ['ok', 'Hoạt động', tung + openPorts];
}
VIEWS.devices = async v => {
  let list = await api('GET', '/api/devices');
  const grps = [...new Set(list.flatMap(nhomCua))].sort();
  if (DEVF.g !== 'all' && DEVF.g !== '__none' && grps.indexOf(DEVF.g) < 0) DEVF.g = 'all';
  const xep = {
    loi: (a, b) => devXau(a) - devXau(b) || tenTB(a).localeCompare(tenTB(b)),
    name: (a, b) => tenTB(a).localeCompare(tenTB(b)),
    ip: (a, b) => devSoIP(a) - devSoIP(b),
    group: (a, b) => (nhomCua(a)[0] || '\uffff').localeCompare(nhomCua(b)[0] || '\uffff') || tenTB(a).localeCompare(tenTB(b)),
    kind: (a, b) => t(devKind(a.kind)).localeCompare(t(devKind(b.kind))) || tenTB(a).localeCompare(tenTB(b)),
    checked: (a, b) => String(b.checked).localeCompare(String(a.checked)),
  };
  const shown = list.filter(d => (DEVF.g === 'all' || (DEVF.g === '__none' ? !nhomCua(d).length : coNhom(d, DEVF.g)))
    && (DEVF.k === 'all' || d.kind === DEVF.k) && devHop(d, DEVF.st) && hit(DEVF.q, d.name, d.nameZh, d.ip, nhomCua(d).join(' ')))
    .sort((a, b) => (xep[DEVF.sx] || xep.loi)(a, b) * (DEVF.nguoc ? -1 : 1));
  const noVid = list.filter(d => d.done && d.up && devTreo(d)).length;
  v.append(el('div', { class: 'kpis' },
    kpi(t('Tổng thiết bị'), 'var(--accent)', String(list.length), t('{0} nhóm', grps.length)),
    kpi(t('Đang hoạt động'), 'var(--good)', String(list.filter(d => d.done && d.up).length), ''),
    kpi(t('Mất kết nối'), 'var(--crit)', String(list.filter(d => d.done && !d.up).length), ''),
    kpi(t('Camera không ra hình'), 'var(--warn)', String(noVid), t('cổng mở nhưng không có luồng hình'))));
  const recheck = el('button', { class: 'btn', onclick: async () => {
    recheck.disabled = true; recheck.textContent = t('Đang kiểm…');
    try { await api('POST', '/api/devices/check'); toast(t('Đã kiểm lại')); render(); } catch (e) { fail(e); recheck.disabled = false; recheck.textContent = t('Kiểm lại tất cả'); }
  } }, 'Kiểm lại tất cả');
  const dem = f => ' (' + list.filter(f).length + ')'; // số lượng hiện ngay trong ô lọc, khỏi phải chọn mới biết
  // Thanh tab theo nhóm: mỗi danh sách thiết bị của công ty là một nhóm, bấm một cái là lọc ngay.
  if (grps.length) v.append(el('div', { class: 'tabs', style: 'margin-top:12px' },
    [['all', t('Tất cả')], ...grps.map(g => [g, t(g)]), ...(list.some(d => !nhomCua(d).length) ? [['__none', t('Chưa phân nhóm')]] : [])]
      .map(([k, l]) => {
        const thuoc = k === 'all' ? () => true : k === '__none' ? d => !nhomCua(d).length : d => coNhom(d, k);
        // Số thiết bị đang đỏ/vàng, dán ngay lên tab: khỏi phải bấm từng nhóm mới biết nhóm nào đang hỏng
        const nLoi = list.filter(d => thuoc(d) && ['crit', 'warn'].includes(devState(d)[0])).length;
        return el('button', { class: 'tab' + (DEVF.g === k ? ' on' : ''), onclick: () => { DEVF.g = k; render(); } },
          l + ' (' + list.filter(thuoc).length + ')',
          nLoi ? el('span', { class: 'count badge-red', style: 'margin-left:6px', title: t('{0} thiết bị đang lỗi', nLoi) }, String(nLoi)) : null);
      })));
  v.append(el('div', { class: 'filters', style: 'margin-top:12px' },
    field('Nhóm', select([['all', t('Tất cả nhóm') + dem(() => true)], ...grps.map(g => [g, t(g) + dem(d => coNhom(d, g))]), ['__none', t('Chưa phân nhóm') + dem(d => !nhomCua(d).length)]], DEVF.g, x => { DEVF.g = x; render(); })),
    field('Loại', select([['all', t('Tất cả loại') + dem(() => true)], ...DEVK.map(([k, l]) => [k, t(l) + dem(d => d.kind === k)])], DEVF.k, x => { DEVF.k = x; render(); })),
    field('Tình trạng', select(DEVST.map(([k, l]) => [k, t(l) + (k === 'all' ? dem(() => true) : dem(d => devHop(d, k)))]), DEVF.st, x => { DEVF.st = x; render(); })),
    // ô này phải nói đúng chiều đang sắp, không thì bấm cột đảo ngược rồi mà ô vẫn ghi 'Tên A→Z'
    field('Sắp xếp', select(DEVSX.map(([k, l]) => [k, t(l) + (DEVF.nguoc && DEVF.sx === k ? ' ' + t('(ngược)') : '')]), DEVF.sx, x => { DEVF.sx = x; DEVF.nguoc = false; render(); })),
    field('Tìm', searchBox('dvq', DEVF.q, x => DEVF.q = x, t('Tìm tên, IP, nhóm…'))),
    el('div', { style: 'flex:1' }),
    canWrite() ? recheck : null,
    isSuper() ? el('button', { class: 'btn', onclick: camChung }, 'Tài khoản camera chung') : null,
    isSuper() ? el('button', { class: 'btn', onclick: () => devScan(grps) }, 'Quét mạng') : null,
    isSuper() ? el('button', { class: 'btn', onclick: () => nhapFile(grps) }, 'Nhập từ file') : null,
    el('button', { class: 'btn', onclick: () => { location.href = '/api/export/devices.xlsx'; } }, 'Xuất Excel'),
    el('button', { class: 'btn', onclick: () => { location.href = '/api/export/devices.csv'; } }, 'Xuất CSV'),
    isSuper() ? el('button', { class: 'btn primary', onclick: () => devAsk(null, grps) }, 'Thêm thiết bị') : null));
  const row = d => {
    const [cls, lbl, sub] = devState(d);
    const macBad = d.mac && d.macNow && d.mac !== d.macNow;
    return el('tr', { onclick: e => { if (!e.target.closest('button,input')) devChiTiet(d); } },
      isSuper() ? el('td', {}, el('input', { type: 'checkbox', checked: DEVF.chon.has(d.id), onchange: e => { e.target.checked ? DEVF.chon.add(d.id) : DEVF.chon.delete(d.id); render(); } })) : null,
      el('td', {}, pill(cls, t(lbl)), sub ? el('div', { style: 'font-size:11.5px;color:var(--muted);margin-top:3px' }, sub) : null),
      el('td', { style: 'cursor:pointer' }, el('b', {}, tenTB(d)),
        d.canhBao ? el('span', { class: 'count badge-red', style: 'margin-left:7px' }, String(d.canhBao)) : null,
        macBad ? el('div', { style: 'font-size:11.5px;color:var(--crit);margin-top:3px' }, t('IP này đang là thiết bị khác (MAC đổi)')) : null),
      el('td', {}, nhomCua(d).length ? nhomCua(d).map(g => t(g)).join(', ') : el('span', { style: 'color:var(--faint)' }, t('Chưa phân nhóm'))),
      el('td', {}, t(devKind(d.kind))),
      el('td', { class: 'mono' }, d.ip + (d.port ? ':' + d.port : '')),
      el('td', { style: 'font-size:12.5px;color:var(--muted)' }, d.done ? ago(d.checked) : '—'),
      canWrite() ? el('td', { style: 'white-space:nowrap' },
        el('button', { class: 'btn', style: 'padding:4px 10px;font-size:12px', onclick: async e => {
          e.target.disabled = true;
          try { await api('POST', '/api/devices/check?id=' + encodeURIComponent(d.id)); render(); } catch (x) { fail(x); e.target.disabled = false; }
        } }, 'Kiểm lại'),
        el('button', { class: 'btn', style: 'padding:4px 10px;font-size:12px;margin-left:6px', onclick: () => devChiTiet(d) }, 'Chi tiết'),
        d.canhBao ? el('button', { class: 'btn primary', style: 'padding:4px 10px;font-size:12px;margin-left:6px', onclick: async e => {
          e.target.disabled = true;
          try { const r2 = await api('POST', '/api/devices/ack?id=' + encodeURIComponent(d.id)); toast(t('Đã đóng {0} cảnh báo', r2.n)); render(); } catch (x) { fail(x); e.target.disabled = false; }
        } }, 'Đã xử lý') : null,
        isSuper() ? el('button', { class: 'btn', style: 'padding:4px 10px;font-size:12px;margin-left:6px', onclick: () => devAsk(d, grps) }, 'Sửa') : null,
        isSuper() ? el('button', { class: 'btn danger', style: 'padding:4px 10px;font-size:12px;margin-left:6px', onclick: () => confirmBox(t('Xóa thiết bị'), t('Xóa {0} khỏi danh sách theo dõi?', d.name), t('Xóa'), true, async () => {
          try { await api('DELETE', '/api/devices?id=' + encodeURIComponent(d.id)); toast(t('Đã xóa')); render(); } catch (x) { fail(x); }
        }) }, 'Xóa') : null) : null);
  };
  // bỏ khỏi tập đã chọn những thiết bị không còn trong danh sách (vừa xóa, hoặc bị lọc mất)
  const hienCo = new Set(shown.map(d => d.id));
  [...DEVF.chon].forEach(id => { if (!hienCo.has(id)) DEVF.chon.delete(id); });
  const soChon = () => DEVF.chon.size;
  const cbTatCaDS = el('input', { type: 'checkbox', title: 'Chọn tất cả', onchange: e => {
    shown.forEach(d => e.target.checked ? DEVF.chon.add(d.id) : DEVF.chon.delete(d.id));
    render();
  } });
  cbTatCaDS.checked = shown.length > 0 && soChon() === shown.length;
  const lamHangLoat = async (hanhDong, nhom, them) => {
    try {
      const r2 = await api('POST', '/api/devices/bulk', { ids: [...DEVF.chon], action: hanhDong, groups: (nhom || '').split(',').map(x => x.trim()).filter(Boolean), them: !!them });
      DEVF.chon.clear();
      toast(hanhDong === 'delete' ? t('Đã xóa {0} thiết bị', r2.n) : t('Đã xếp {0} thiết bị vào nhóm', r2.n));
      render();
    } catch (e) { fail(e); }
  };
  if (isSuper() && soChon()) v.append(el('div', { class: 'filters', style: 'margin-top:12px' },
    el('b', { style: 'font-size:13px' }, t('Đã chọn {0} thiết bị', soChon())),
    el('button', { class: 'btn', style: 'padding:5px 11px;font-size:12.5px', onclick: () => { DEVF.chon.clear(); render(); } }, 'Bỏ chọn'),
    el('div', { style: 'flex:1' }),
    el('button', { class: 'btn', style: 'padding:5px 11px;font-size:12.5px', onclick: () => xepNhomHangLoat(grps, lamHangLoat) }, 'Xếp vào nhóm'),
    el('button', { class: 'btn danger', style: 'padding:5px 11px;font-size:12.5px', onclick: () => confirmBox(t('Xóa thiết bị'),
      t('Xóa {0} thiết bị khỏi danh sách theo dõi? Chỉ bỏ theo dõi, không đụng gì tới thiết bị thật.', soChon()), t('Xóa'), true, () => lamHangLoat('delete')) }, 'Xóa các thiết bị đã chọn')));
  v.append(el('div', { style: 'margin-top:12px' }, card(t('Danh sách') + ' (' + shown.length + (shown.length !== list.length ? '/' + list.length : '') + ')', null,
    table([...(isSuper() ? [{ t: cbTatCaDS }] : []), ...[['Trạng thái', 'loi'], ['Tên', 'name'], ['Nhóm', 'group'], ['Loại', 'kind'], ['IP', 'ip'], ['Kiểm lúc', 'checked']]
      .map(([nhan, khoa]) => ({ t: el('button', { class: 'thsort' + (DEVF.sx === khoa ? ' on' : ''), title: t('Bấm để sắp xếp, bấm lần nữa để đảo chiều'), onclick: () => { DEVF.nguoc = DEVF.sx === khoa ? !DEVF.nguoc : false; DEVF.sx = khoa; render(); } }, t(nhan), DEVF.sx === khoa ? (DEVF.nguoc ? ' ▴' : ' ▾') : '') })),
      ...(canWrite() ? [''] : [])], shown.map(row),
      list.length ? 'Không có thiết bị nào khớp bộ lọc' : 'Chưa khai thiết bị nào. Bấm Thêm thiết bị để theo dõi camera, máy chấm công, switch.'))));
  v.append(el('div', { style: 'margin-top:12px' }, infoNote('Server gõ cổng TCP của thiết bị mỗi phút, không được thì ping. Camera có nhập tài khoản thì 5 phút một lần server kéo thử luồng RTSP vài giây để biết camera còn ra hình. Chỉ biết thiết bị sống hay chết: không biết đầu ghi có lưu lại hay không, cũng không biết ống kính có bị che hay không. Thiết bị phải ở dải mạng mà máy chủ vào được.')));
};
// Một tài khoản dùng cho mọi camera chưa khai riêng. Công ty thường đặt cùng mật khẩu cho cả trăm
// camera, nên khai một lần ở đây là biết được camera nào đang xuất hình, camera nào treo.
async function camChung() {
  let st;
  try { st = await api('GET', '/api/settings'); } catch (e) { fail(e); return; }
  const us = input('admin', 'text', st.camUser || '');
  const pw = input(st.camUser ? t('(giữ mật khẩu đang lưu)') : '', 'password', '');
  const err = el('div', { style: 'color:var(--crit);font-size:12.5px;min-height:16px' });
  modal(t('Tài khoản camera chung'), el('div', {},
    field('Tài khoản', us, 'Dùng cho mọi camera chưa khai tài khoản riêng. Camera nào có tài khoản riêng thì vẫn giữ của nó.'),
    field('Mật khẩu', pw),
    infoNote('Có tài khoản thì mỗi 5 phút server kéo thử vài giây hình của từng camera: ra byte là đang xuất hình, không ra là camera treo. Chưa khai tài khoản thì chỉ biết camera còn sống hay chết.'),
    infoNote('Đường RTSP vẫn khai riêng cho từng camera (sửa thiết bị). Camera khác hãng thì đường khác nhau nên không đặt chung được.'),
    err),
    [{ label: 'Hủy', on: c => c() },
     { label: 'Xóa tài khoản chung', on: async c => {
       try { await api('PUT', '/api/settings', Object.assign({}, st, { camUser: '', camPass: '' })); toast(t('Đã xóa')); c(); render(); } catch (e) { err.textContent = trErr(e.message); }
     } },
     { label: 'Lưu', cls: 'primary', on: async c => {
       try { await api('PUT', '/api/settings', Object.assign({}, st, { camUser: us.value.trim(), camPass: pw.value })); toast(t('Đã lưu')); c(); render(); } catch (e) { err.textContent = trErr(e.message); }
     } }]);
}
// Nhập thiết bị từ file Excel công ty đã có sẵn. Server đọc file (xlsx là zip chứa XML, thư viện
// chuẩn đọc được), Console cho chọn sheet và cột rồi mới thêm.
const laIP = x => /^\s*(\d{1,3}\.){3}\d{1,3}\s*$/.test(String(x || ''));
function nhapFile(grps) {
  const inp = el('input', { type: 'file', accept: '.xlsx', style: 'display:none' });
  document.body.append(inp);
  inp.onchange = async () => {
    const f = inp.files && inp.files[0];
    inp.remove();
    if (!f) return;
    let rs;
    const cho = toast(t('Đang đọc file…'));
    try {
      const resp = await fetch('/api/devices/parse', { method: 'POST', headers: { 'X-MAM': '1' }, body: f, credentials: 'same-origin' });
      rs = await resp.json();
      if (!resp.ok) throw new Error(rs.error || ('Lỗi ' + resp.status));
    } catch (e) { fail(e); return; }
    void cho;
    chonCot(rs.sheets, grps);
  };
  inp.click();
}
// Hộp chọn sheet và cột. Đoán sẵn: cột nào nhiều ô dạng IP nhất là cột IP, cột chữ dài nhất là cột tên.
function chonCot(sheets, grps) {
  if (!sheets || !sheets.length) { toast(t('File không có dữ liệu đọc được'), 'err'); return; }
  let iSheet = 0, iIP = 0, iTen = 0, iNhom = -1;
  const than = el('div', {});
  const err = el('div', { style: 'color:var(--crit);font-size:12.5px;min-height:16px' });
  const kd = select(DEVK.map(([k, l]) => [k, t(l)]), 'camera');
  const gr = el('input', { class: 'input', list: 'devgrps4', placeholder: t('ví dụ Camera Hải Quan') });
  const dl = el('datalist', { id: 'devgrps4' }, (grps || []).map(g => el('option', { value: g })));
  // số ô dạng IP của từng cột, dùng để đoán cột IP
  const demIP = rows => { const d = []; rows.forEach(r2 => (r2 || []).forEach((v, i) => { if (laIP(v)) d[i] = (d[i] || 0) + 1; })); return d; };
  const demChu = rows => { const d = []; rows.forEach(r2 => (r2 || []).forEach((v, i) => { if (v && !laIP(v) && String(v).length >= 3) d[i] = (d[i] || 0) + 1; })); return d; };
  const lonNhat = d => { let b = 0, k = -1; (d || []).forEach((v, i) => { if (v > b) { b = v; k = i; } }); return k; };
  function ve() {
    const sh = sheets[iSheet] || { rows: [] };
    const rows = sh.rows || [];
    const soCot = rows.reduce((a, r2) => Math.max(a, (r2 || []).length), 0);
    const cot = Array.from({ length: soCot }, (_, i) => i);
    const dIP = demIP(rows), dChu = demChu(rows);
    const dong = rows.filter(r2 => laIP((r2 || [])[iIP]) && String((r2 || [])[iTen] || '').trim());
    const nhan = i => t('Cột {0}', String.fromCharCode(65 + (i % 26))) + (dIP[i] ? ' · ' + t('{0} ô dạng IP', dIP[i]) : '') + ((rows[0] || [])[i] ? ' · ' + String(rows[0][i]).slice(0, 18) : '');
    than.innerHTML = '';
    than.append(
      el('div', { class: 'filters' },
        field('Sheet', select(sheets.map((x, i) => [String(i), x.name + ' (' + (x.rows || []).length + ')']), String(iSheet), v => { iSheet = +v; doan(); ve(); })),
        field('Cột địa chỉ IP', select(cot.map(i => [String(i), nhan(i)]), String(iIP), v => { iIP = +v; ve(); })),
        field('Cột tên thiết bị', select(cot.map(i => [String(i), nhan(i)]), String(iTen), v => { iTen = +v; ve(); })),
        field('Cột nhóm (tuỳ chọn)', select([['-1', t('(không dùng)')], ...cot.map(i => [String(i), nhan(i)])], String(iNhom), v => { iNhom = +v; ve(); }), 'Lấy cột vị trí trong file làm nhóm con, ví dụ Hành Chính, Nhuộm 2, Dệt 1')),
      el('div', { class: 'filters', style: 'margin-top:8px' }, field('Loại', kd), field('Nhóm tổng cho cả lô', gr, 'Áp cho mọi dòng trong file, ví dụ Camera CTC. Nhiều nhóm thì cách nhau bằng dấu phẩy.')),
      el('div', { style: 'margin-top:10px;font-size:13px' }, el('b', {}, t('Lấy được {0} dòng', dong.length))),
      el('div', { style: 'margin-top:6px' }, table(['Tên thiết bị', 'Địa chỉ IP', 'Nhóm con'], dong.slice(0, 8).map(r2 => el('tr', { class: 'nohover' },
        el('td', {}, String(r2[iTen]).slice(0, 60)), el('td', { class: 'mono' }, String(r2[iIP]).trim()),
        el('td', {}, nhomDong(r2) || el('span', { style: 'color:var(--faint)' }, '—')))), 'Chưa chọn đúng cột — xem lại cột IP và cột tên')),
      dong.length > 8 ? el('div', { style: 'font-size:12px;color:var(--muted);margin-top:6px' }, t('… và {0} dòng nữa', dong.length - 8)) : null);
    than.lay = () => dong.map(r2 => ({ name: String(r2[iTen]).trim(), ip: String(r2[iIP]).trim(), group: nhomDong(r2) }));
  }
  // nhóm của một dòng: ô ở cột nhóm; ô kiểu "漂染一车间 (Nhuộm 1)" thì lấy phần trong ngoặc cho gọn
  const nhomDong = r2 => {
    if (iNhom < 0) return '';
    const v = String((r2 || [])[iNhom] || '').trim();
    const m = /\(([^)]{1,40})\)\s*$/.exec(v);
    return (m ? m[1] : v).trim().slice(0, 40);
  };
  function doan() {
    const rows = (sheets[iSheet] || {}).rows || [];
    iIP = Math.max(0, lonNhat(demIP(rows)));
    const dChu = demChu(rows);
    dChu[iIP] = 0;
    // ưu tiên cột mà tiêu đề có chữ Tên / Vị trí / Name — file công ty hay có cả cột tiếng Trung
    let theoTieuDe = -1;
    rows.slice(0, 4).forEach(r2 => (r2 || []).forEach((v, i) => {
      if (theoTieuDe < 0 && i !== iIP && dChu[i] && /t[êe]n|v[ịi] tr[íi]|name|location/i.test(String(v || ''))) theoTieuDe = i;
    }));
    iTen = theoTieuDe >= 0 ? theoTieuDe : Math.max(0, lonNhat(dChu));
  }
  doan(); ve();
  modal(t('Nhập thiết bị từ file'), el('div', {}, dl, than, err,
    infoNote('Server chỉ lấy tên và địa chỉ IP. Những cột khác trong file (tài khoản, mật khẩu, ghi chú) không được đọc vào MAM.'),
    infoNote('Dòng trùng IP với thiết bị đã có thì không thêm trùng, nhưng vẫn được GỘP THÊM NHÓM — nên camera khu Hải Quan vừa nằm trong nhóm Hải Quan vừa còn nguyên trong nhóm tổng CTC.')),
    [{ label: 'Hủy', on: c => c() }, { label: 'Nhập', cls: 'primary', on: async c => {
      const ds = than.lay ? than.lay() : [];
      if (!ds.length) { err.textContent = t('Chưa lấy được dòng nào — xem lại cột IP và cột tên'); return; }
      try {
        const r2 = await api('POST', '/api/devices/import', { devices: ds, kind: kd.value, groups: gr.value.split(',').map(x => x.trim()).filter(Boolean) });
        c(); toast(t('Đã thêm {0} thiết bị, gộp nhóm cho {1} cái đã có, bỏ qua {2} dòng', r2.them, r2.gop, r2.boQua)); render();
      } catch (e) { err.textContent = trErr(e.message); }
    } }], true);
}
// Xếp cả lô thiết bị đã chọn vào một nhóm.
function xepNhomHangLoat(grps, lam) {
  const gr = el('input', { class: 'input', list: 'devgrps3', placeholder: t('ví dụ Camera tầng 1') });
  const dl = el('datalist', { id: 'devgrps3' }, (grps || []).map(g => el('option', { value: g })));
  modal(t('Xếp vào nhóm'), el('div', {}, dl,
    field('Nhóm', gr, 'Nhiều nhóm thì cách nhau bằng dấu phẩy. Để trống rồi bấm Thay nhóm là bỏ hết nhóm.'),
    infoNote('Thêm vào nhóm: giữ nguyên nhóm cũ, chỉ thêm nhóm mới — dùng khi một camera vừa thuộc nhóm tổng vừa thuộc nhóm khu vực. Thay nhóm: bỏ hết nhóm cũ.')),
    [{ label: 'Hủy', on: c => c() },
     { label: 'Thay nhóm', on: c => { c(); lam('group', gr.value, false); } },
     { label: 'Thêm vào nhóm', cls: 'primary', on: c => { c(); lam('group', gr.value, true); } }]);
}
// Lịch sử rớt / sống lại của một thiết bị. Server ghi lại mỗi lần đổi trạng thái nên xem được
// đúng ngày giờ phút giây, giống phần mềm quản lý camera.
const hai = n => String(n).padStart(2, '0');
const gioDayDu = x => { const d = new Date(x); return isNaN(d) || d.getFullYear() < 2000 ? '—'
  : hai(d.getDate()) + '/' + hai(d.getMonth() + 1) + '/' + d.getFullYear() + ' ' + hai(d.getHours()) + ':' + hai(d.getMinutes()) + ':' + hai(d.getSeconds()); };
// ngày dạng dd/MM/yyyy
const ngayVN = x => { const d = new Date(x); return hai(d.getDate()) + '/' + hai(d.getMonth() + 1) + '/' + d.getFullYear(); };
// giờ ngắn: cùng ngày thì chỉ HH:mm:ss, khác ngày thì kèm ngày/tháng cho khỏi nhầm
const gioNgan = x => { const d = new Date(x); if (isNaN(d) || d.getFullYear() < 2000) return '—';
  const n = new Date(); const cungNgay = d.toDateString() === n.toDateString();
  const gio = hai(d.getHours()) + ':' + hai(d.getMinutes()) + ':' + hai(d.getSeconds());
  return cungNgay ? gio : hai(d.getDate()) + '/' + hai(d.getMonth() + 1) + ' ' + gio; };
// khoảng thời gian dạng '2 ngày 3 giờ 15 phút 4 giây', bỏ phần bằng 0 ở đầu
function khoang(ms) {
  const g = Math.max(0, Math.round(ms / 1000));
  const n = Math.floor(g / 86400), h = Math.floor(g % 86400 / 3600), p = Math.floor(g % 3600 / 60), s = g % 60;
  const ra = [];
  if (n) ra.push(t('{0} ngày', n));
  if (n || h) ra.push(t('{0} giờ', h));
  if (n || h || p) ra.push(t('{0} phút', p));
  ra.push(t('{0} giây', s));
  return ra.join(' ');
}
// Khung xem hình camera. Trình duyệt không phát RTSP được nên server lấy ảnh JPEG camera nén sẵn,
// đây chỉ thay ảnh mỗi giây — đủ biết camera quay gì, không mượt như đầu ghi.
function khungHinh(d) {
  // Hai đường xem: video mượt (server gói luồng RTSP thành fMP4) và ảnh mỗi giây. Thử đường mượt
  // trước; camera nào không ra video thì tự lùi về ảnh, người dùng không phải bấm gì.
  const img = el('img', { alt: t('Hình camera'), style: 'width:100%;display:block' });
  const vid = el('video', { muted: true, autoplay: true, playsinline: true, style: 'width:100%;display:block' });
  // giờ thật của máy đang xem, đè lên hình để đối chiếu với giờ camera tự in trong ảnh
  const gio = el('div', { style: 'position:absolute;left:8px;bottom:8px;padding:2px 8px;border-radius:6px;background:rgba(0,0,0,.6);color:#fff;font:600 12px/1.7 ui-monospace,SFMono-Regular,Menlo,monospace;letter-spacing:.3px;pointer-events:none' });
  const khung = el('div', { style: 'position:relative;background:#000;border-radius:10px;overflow:hidden;min-height:140px' }, img, gio);
  const bao = el('div', { style: 'font-size:12.5px;color:var(--muted);margin-top:6px' }, t('Đang mở video…'));
  const oTK = el('div', { style: 'display:none;margin-top:8px' });
  let chay = true, lan = 0, dut = 0, huy = null, daLui = false, viAnh = '';
  let tuaLuc = ''; // rỗng = xem trực tiếp; có giờ = xem lại đoạn đã lưu trong đầu ghi
  let quaGhi = false; // hình đang đi qua đầu ghi chứ không gọi thẳng camera

  const veGio = () => { const n = new Date(); gio.textContent = hai(n.getHours()) + ':' + hai(n.getMinutes()) + ':' + hai(n.getSeconds()); };
  veGio();
  const nhipGio = setInterval(veGio, 1000);
  const doiTK = m => /đăng nhập|mật khẩu|login|password|登录|密码/i.test(String(m));

  // Camera đòi đăng nhập thì khai ngay tại đây. Lưu RIÊNG cho camera này chứ không đụng tài khoản
  // chung: mỗi dải camera một mật khẩu, ghi đè tài khoản chung là mất luôn những camera đang xem được.
  const moTK = () => {
    if (!isSuper() || oTK.dataset.mo) return;
    oTK.dataset.mo = '1';
    oTK.style.display = '';
    const us = input('admin', 'text', ''), pw = input('', 'password', '');
    const loi = el('div', { style: 'color:var(--crit);font-size:12.5px;min-height:16px' });
    const nut = el('button', { class: 'btn primary', onclick: async () => {
      nut.disabled = true;
      loi.textContent = '';
      bao.textContent = t('Đang thử tài khoản…');
      try {
        // server thử thật trước, ĐÚNG MỚI LƯU — sai thì không ghi gì vào camera cả
        await api('POST', '/api/devices/tai-khoan', { id: d.id, user: us.value.trim(), pass: pw.value });
        toast(t('Đã nhớ tài khoản cho camera này, lần sau khỏi nhập'));
        oTK.style.display = 'none'; delete oTK.dataset.mo;
        chay = true; dut = 0; daLui = false; viAnh = '';
        bao.textContent = t('Đang mở video…'); video();
      } catch (e) { loi.textContent = trErr(e.message); nut.disabled = false; }
    } }, 'Thử và nhớ cho camera này');
    oTK.replaceChildren(el('div', { class: 'filters', style: 'margin:0' },
      field('Tài khoản camera', us), field('Mật khẩu', pw), nut), loi,
      infoNote('Chỉ lưu cho riêng camera này, không ảnh hưởng camera khác. Server thử trước, đúng mới nhớ; từ lần sau mở là xem được ngay.'));
  };

  // ---- đường 1: video mượt ----
  const video = () => {
    if (!chay || daLui) return;
    if (!window.MediaSource) return lui(t('trình duyệt không mở được video'));
    khung.replaceChildren(vid, gio);
    const ms = new MediaSource();
    vid.src = URL.createObjectURL(ms);
    ms.addEventListener('sourceopen', async () => {
      try {
        huy = new AbortController();
        const rp = await fetch('/api/devices/video?id=' + encodeURIComponent(d.id) + (tuaLuc ? '&tua=' + encodeURIComponent(tuaLuc) : ''), { credentials: 'same-origin', signal: huy.signal });
        if (!rp.ok) throw new Error((await rp.json().catch(() => ({}))).error || rp.status);
        quaGhi = rp.headers.get('X-Qua') === 'daughi';
        const ma = 'video/mp4; codecs="' + (rp.headers.get('X-Codec') || 'avc1.42E01E') + '"';
        if (!MediaSource.isTypeSupported(ma)) throw new Error(t('trình duyệt không phát được {0}', ma));
        const sb = ms.addSourceBuffer(ma);
        sb.mode = 'segments';
        const hang = [];
        let doi = 0; // số byte đang chờ nạp
        const day = () => {
          if (!chay || sb.updating || ms.readyState !== 'open') return;
          if (sb.buffered.length) {
            // Cắt theo ĐỘ DÀI vùng đệm, không theo chỗ đang xem: máy nào chưa chạy được video thì
            // chỗ đang xem đứng im, cắt theo nó là vùng đệm phình mãi cho tới khi hết bộ nhớ.
            const dau = sb.buffered.start(0), cuoi = sb.buffered.end(0);
            if (cuoi - dau > 30) { sb.remove(dau, cuoi - 10); return; }
            // tụt lại (tab bị ẩn chẳng hạn) thì nhảy tới chỗ mới nhất, đây là xem trực tiếp
            if (!tuaLuc && cuoi - vid.currentTime > 2) vid.currentTime = cuoi - 0.3;
            if (vid.paused) vid.play().catch(() => {});
          }
          if (hang.length) { doi -= hang[0].length; try { sb.appendBuffer(hang.shift()); } catch (e) { lui(trErr(String(e.message || e))); } }
        };
        sb.addEventListener('updateend', day);
        const rd = rp.body.getReader();
        for (;;) {
          const r = await rd.read();
          if (r.done || !chay) break;
          if (!lan++) { dut = 0; bao.textContent = tuaLuc ? t('Đang xem lại từ {0}', tuaLuc.replace('T', ' ')) : (quaGhi ? t('Video trực tiếp qua đầu ghi') : t('Video trực tiếp')); }
          hang.push(r.value); doi += r.value.length;
          // Khúc dữ liệu không cắt theo ranh giới khung hình nên bỏ bớt là hỏng luồng; dồn quá
          // nhiều thì bỏ hẳn video chứ không ôm tiếp cho tới lúc hết bộ nhớ.
          if (doi > 12 << 20) { lui(t('máy không theo kịp luồng video')); return; }
          day();
        }
        if (!chay) return;
        // Hết đoạn đã tua thì DỪNG HẲN: nối lại là đầu ghi phát lại đúng từ mốc cũ, thành vòng lặp vô tận.
        if (tuaLuc) { bao.textContent = t('Hết đoạn đã xem lại'); return; }
        // server cắt luồng sau 10 phút, hoặc camera tự ngắt: nối lại vài lần rồi mới chịu thua
        if (++dut > 3) return lui(t('video đứt nhiều lần'));
        bao.textContent = t('Nối lại video…');
        setTimeout(video, 1000);
      } catch (e) {
        if (!chay) return;
        const m = trErr(String(e.message || e));
        if (doiTK(m)) { chay = false; moTK(); return; }
        lui(m);
      }
    });
  };

  // ---- đường 2: ảnh mỗi giây ----
  const lui = vi => {
    if (daLui || !chay) return;
    // đang xem lại thì không lùi về ảnh: ảnh là hình HIỆN TẠI, đưa ra lúc này là đánh lừa người xem
    if (tuaLuc) { chay = false; bao.textContent = t('Không xem lại được: {0}', vi); return; }
    daLui = true; viAnh = vi; lan = 0;
    if (huy) { try { huy.abort(); } catch (e) {} huy = null; }
    try { vid.pause(); } catch (e) {}
    if (vid.src && vid.src.startsWith('blob:')) URL.revokeObjectURL(vid.src);
    vid.removeAttribute('src');
    khung.replaceChildren(img, gio);
    bao.textContent = t('Xem bằng ảnh: {0}', vi);
    lay();
  };
  const lay = async () => {
    if (!chay || !daLui) return;
    const t0 = Date.now();
    try {
      const rp = await fetch('/api/devices/snapshot?id=' + encodeURIComponent(d.id) + '&_=' + t0, { credentials: 'same-origin' });
      if (!rp.ok) throw new Error((await rp.json().catch(() => ({}))).error || rp.status);
      const b = await rp.blob();
      if (!chay) return;
      const cu = img.src;
      img.src = URL.createObjectURL(b);
      if (cu && cu.startsWith('blob:')) URL.revokeObjectURL(cu); // không thì mỗi giây rò một tấm
      lan++; dut = 0;
      bao.textContent = t('Xem bằng ảnh: {0}', viAnh) + ' · ' + t('làm mới {0} lần', lan);
    } catch (e) {
      const m = trErr(String(e.message || e));
      bao.textContent = t('Không lấy được hình: {0}', m);
      if (doiTK(m)) { chay = false; moTK(); return; }
      if (++dut >= 3) { chay = false; bao.textContent += ' · ' + t('đã dừng thử'); return; }
    }
    if (chay) setTimeout(lay, Math.max(300, 1000 - (Date.now() - t0)));
  };

  // ---- tua lại: hình lấy từ đầu ghi, camera không lưu gì cả ----
  const datTua = v => {
    tuaLuc = v;
    chay = true; daLui = false; dut = 0; lan = 0; viAnh = '';
    if (huy) { try { huy.abort(); } catch (e) {} huy = null; }
    bao.textContent = v ? t('Đang mở đoạn đã lưu…') : t('Đang mở video…');
    video();
  };
  const oGio = el('input', { class: 'input', type: 'datetime-local', style: 'max-width:215px' });
  const truoc = phut => { const n = new Date(Date.now() - phut * 60000); return n.getFullYear() + '-' + hai(n.getMonth() + 1) + '-' + hai(n.getDate()) + 'T' + hai(n.getHours()) + ':' + hai(n.getMinutes()); };
  const nhanh = (nhan, phut) => el('button', { class: 'btn', style: 'padding:5px 11px;font-size:12.5px', onclick: () => { oGio.value = truoc(phut); datTua(oGio.value); } }, nhan);
  const thanhTua = d.nvrCh ? el('div', { class: 'filters', style: 'margin:8px 0 0' },
    el('b', { style: 'font-size:12.5px' }, t('Tua lại')), nhanh(t('5 phút trước'), 5), nhanh(t('15 phút trước'), 15), nhanh(t('1 giờ trước'), 60),
    oGio, el('button', { class: 'btn', style: 'padding:5px 11px;font-size:12.5px', onclick: () => { if (oGio.value) datTua(oGio.value.slice(0, 16)); } }, 'Xem từ giờ này'),
    el('button', { class: 'btn primary', style: 'padding:5px 11px;font-size:12.5px', onclick: () => { oGio.value = ''; datTua(''); } }, 'Về trực tiếp')) : null;
  video();
  return { el: el('div', {}, khung, bao, thanhTua, oTK), dung: () => {
    chay = false;
    clearInterval(nhipGio);
    if (huy) { try { huy.abort(); } catch (e) {} huy = null; } // không thì server còn kéo RTSP cả 10 phút
    try { vid.pause(); } catch (e) {}
    if (vid.src && vid.src.startsWith('blob:')) URL.revokeObjectURL(vid.src);
    if (img.src && img.src.startsWith('blob:')) URL.revokeObjectURL(img.src);
  } };
}

async function devChiTiet(d) {
  let r;
  try { r = await api('GET', '/api/devices/log?id=' + encodeURIComponent(d.id)); } catch (e) { fail(e); return; }
  const lg = r.log || [];
  // ghép thành từng đoạn: mốc này tới mốc kế tiếp (mốc mới nhất thì tới bây giờ)
  const doan = lg.map((e, i) => ({ tr: e.trang || (e.up ? 'up' : 'down'), tu: e.at, den: i === 0 ? null : lg[i - 1].at }));
  const het = x => x.den ? new Date(x.den) : new Date();
  const rot = doan.filter(x => x.tr === 'down');
  const treo = doan.filter(x => x.tr === 'novideo');
  const tong = rot.reduce((a, x) => a + (het(x) - new Date(x.tu)), 0);
  // Ba trạng thái: mất kết nối / còn sống mà treo không ra hình / hoạt động.
  const TR = { down: ['crit', 'Mất kết nối'], novideo: ['warn', 'Treo, không ra hình'], up: ['ok', 'Hoạt động'] };
  const bang = table(['Trạng thái', 'Từ lúc', 'Đến lúc', 'Kéo dài'], doan.map(x => el('tr', { class: 'nohover' },
    el('td', {}, pill(TR[x.tr][0], t(TR[x.tr][1]))),
    el('td', { class: 'mono', style: 'font-size:12.5px' }, gioDayDu(x.tu)),
    el('td', { class: 'mono', style: 'font-size:12.5px' }, x.den ? gioDayDu(x.den) : el('span', { style: 'color:var(--muted)' }, t('tới bây giờ'))),
    el('td', { style: 'font-size:12.5px' }, khoang(het(x) - new Date(x.tu))))),
    'Chưa có mốc nào — server mới bắt đầu theo dõi thiết bị này');
  // Dải giờ của MỘT ngày, xem lùi được để biết thiết bị rớt ngày nào giờ nào.
  const dauNgay = x => { const n = new Date(x); n.setHours(0, 0, 0, 0); return n; };
  let ngay = dauNgay(new Date());
  const somNhat = doan.length ? dauNgay(doan[doan.length - 1].tu) : ngay; // mốc cũ nhất còn giữ
  const oNgay = el('div'), oNav = el('div', { class: 'filters', style: 'margin:0;gap:6px' });
  const veNgay = () => {
    const d0 = ngay, d1 = new Date(+ngay + 864e5);
    const phut = tt => Math.max(0, Math.min(1440, (new Date(tt) - d0) / 60000));
    const trong = doan.filter(x => het(x) > d0 && new Date(x.tu) < d1).reverse(); // cũ → mới
    const ss = trong.filter(x => x.tr !== 'down').map(x => [phut(x.tu), phut(het(x)), !x.den && +d1 > Date.now()]);
    const rots = trong.filter(x => x.tr === 'down');
    const tongNay = ss.reduce((a, x) => a + (x[1] - x[0]), 0);
    const lanRot = rots[rots.length - 1];
    const homNay = +ngay === +dauNgay(new Date());
    oNav.replaceChildren(...[
        el('button', { class: 'btn', disabled: +ngay <= +somNhat, onclick: () => { ngay = new Date(+ngay - 864e5); veNgay(); } }, '‹'),
        el('input', { type: 'date', class: 'input', style: 'max-width:160px',
          value: ngay.getFullYear() + '-' + hai(ngay.getMonth() + 1) + '-' + hai(ngay.getDate()),
          min: somNhat.getFullYear() + '-' + hai(somNhat.getMonth() + 1) + '-' + hai(somNhat.getDate()),
          max: new Date().getFullYear() + '-' + hai(new Date().getMonth() + 1) + '-' + hai(new Date().getDate()),
          onchange: e => { const v = e.target.value; if (!v) return; const [y, m, d] = v.split('-').map(Number); ngay = new Date(y, m - 1, d); veNgay(); } }),
        el('button', { class: 'btn', disabled: homNay, onclick: () => { ngay = new Date(+ngay + 864e5); veNgay(); } }, '›'),
        homNay ? null : el('button', { class: 'btn', onclick: () => { ngay = dauNgay(new Date()); veNgay(); } }, 'Về hôm nay'),
      ].filter(Boolean));
    oNgay.replaceChildren(
      el('div', { class: 'kpis gon', style: 'grid-template-columns:repeat(3,1fr);margin:0 0 10px' },
        kpi(t('Thời gian hoạt động'), 'var(--good)', upDur(tongNay), t('trong ngày này')),
        kpi(t('Số lần rớt'), rots.length ? 'var(--crit)' : 'var(--muted)', String(rots.length), t('trong ngày này')),
        kpi(t('Rớt gần nhất'), 'var(--warn)', lanRot ? gioNgan(lanRot.tu) : '—', lanRot ? t('kéo dài {0}', khoang(het(lanRot) - new Date(lanRot.tu))) : t('ngày này không rớt lần nào'))),
      upTimeline(ss, true));
  };
  veNgay();
  const dong = (nhan, giaTri) => el('div', { style: 'display:flex;gap:10px;padding:6px 0;border-top:1px solid var(--border);font-size:13px' },
    el('div', { style: 'width:150px;color:var(--muted);flex:none' }, t(nhan)), el('div', { style: 'flex:1;min-width:0' }, giaTri));
  const [cls2, lbl2, sub2] = devState(d);
  const hinh = d.kind === 'camera' ? khungHinh(d) : null;
  modal(t('Chi tiết thiết bị') + ' · ' + tenTB(d), el('div', {},
    // Một dòng tóm tắt: tình trạng + loại + IP. Mấy thứ này trước đây nằm rải ở ba chỗ khác nhau.
    el('div', { class: 'dlg-top' },
      pill(cls2, t(lbl2)),
      el('span', { class: 'kchip', style: 'background:' + mauLoai(d.kind) }, t(devKind(d.kind))),
      el('span', { class: 'mono', style: 'font-size:13px' }, d.ip + (d.port ? ':' + d.port : '')),
      el('div', { style: 'flex:1' }),
      el('span', { style: 'font-size:12.5px;color:var(--muted)' }, sub2 || (r.since ? t('từ {0}', gioDayDu(r.since)) : ''))),
    el('div', { class: 'dlg-stack' },
      hinh ? card(t('Hình camera'), null, hinh.el) : null, // dòng dưới ảnh tự nói đang xem video hay xem ảnh
      card(t('Khoảng giờ hoạt động'), t('rê chuột lên từng khúc để xem giờ'), oNgay, oNav),
      card(t('Lịch sử hoạt động'),
        t('{0} lần rớt · tổng {1}', rot.length, khoang(tong)) + (treo.length ? ' · ' + t('{0} lần treo không ra hình', treo.length) : ''),
        bang),
      card(t('Thông tin thiết bị'), null, el('div', { class: 'dlg-info' },
        dong('Tên thiết bị', tenTB(d)),
        d.nameZh && d.nameZh !== d.name ? dong('Tên trong file gốc', d.nameZh) : null,
        dong('Nhóm', nhomCua(d).map(g => t(g)).join(', ') || t('Chưa phân nhóm')),
        dong('Kiểm lần cuối', d.done ? gioDayDu(d.checked) : t('Chưa kiểm')),
        d.mac ? dong('Địa chỉ MAC', el('span', { class: 'mono' }, d.mac)) : null,
        d.path ? dong('Đường RTSP', d.path) : null)),
      infoNote('Server kiểm thiết bị mỗi phút nên mốc ghi lại có thể lệch tối đa một phút so với lúc thiết bị rớt thật. Giữ 500 mốc gần nhất cho mỗi thiết bị.'))),
    [{ label: 'Đóng', on: c => { if (hinh) hinh.dung(); c(); } },
     ...(d.canhBao ? [{ label: 'Đã xử lý', cls: 'primary', on: async c => {
       try { const r2 = await api('POST', '/api/devices/ack?id=' + encodeURIComponent(d.id)); if (hinh) hinh.dung(); c(); toast(t('Đã đóng {0} cảnh báo', r2.n)); render(); } catch (x) { fail(x); }
     } }] : [])], true);
}
// Quét dải mạng tìm thiết bị chưa khai. Không tự thêm: người dùng tick cái nào mới thêm cái đó.
// Quét chạy nền ở server (vài VLAN mất vài phút, dài hơn mức server cho phép một phản hồi), nên
// ở đây hỏi tiến độ mỗi 2 giây.
// chiMayIn: mở từ tab Máy in — điền sẵn hết mạng công ty (máy in nằm rải khắp các dải, gợi ý theo
// dải có agent là bỏ sót), chỉ hiện máy in và tick sẵn giúp.
async function devScan(grps, chiMayIn) {
  let sg = { suggest: [] };
  try { sg = await api('GET', '/api/devices/scan'); } catch (e) { }
  const goiY = (sg.suggest || []).join(', ');
  const cidr = el('textarea', { class: 'input', rows: '2', style: 'resize:vertical;font-family:ui-monospace,monospace;font-size:12.5px', placeholder: t('mỗi dải một dòng hoặc cách nhau bằng dấu phẩy') });
  cidr.value = devScan.cidr || (chiMayIn && (sg.all || []).length ? sg.all.join(', ') : goiY);
  const btnGoiY = el('button', { class: 'btn', style: 'padding:5px 11px;font-size:12.5px', onclick: () => { cidr.value = goiY; } }, 'Lấy tất cả dải đang có máy');
  const btnHet = !(sg.all || []).length ? null : el('button', { class: 'btn', style: 'padding:5px 11px;font-size:12.5px', onclick: () => { cidr.value = sg.all.join(', '); } }, 'Quét hết mạng công ty');
  const gr = el('input', { class: 'input', list: 'devgrps2', placeholder: t('đặt chung cho các thiết bị thêm lần này') });
  const dl = el('datalist', { id: 'devgrps2' }, (grps || []).map(g => el('option', { value: g })));
  const tiendo = el('div', { style: 'font-size:12.5px;color:var(--muted);margin-top:8px' });
  const box = el('div', { style: 'margin-top:8px' });
  const err = el('div', { style: 'color:var(--crit);font-size:12.5px;min-height:16px' });
  const picks = new Map(); // ip -> { kind, name }
  const daTick = new Set(); // IP đã tự tick một lần, khỏi tick lại sau mỗi lượt vẽ
  const btnAdd = el('button', { class: 'btn primary', disabled: true }, 'Thêm các thiết bị đã chọn');
  const btnScan = el('button', { class: 'btn primary', onclick: quet }, 'Quét');
  let timer = null, veSo = -1, ketQua = [];
  // Giấu máy tính, máy in và thứ đã khai rồi — chỉ còn thứ đại ca có thể thêm. Vẫn xem được nếu cần.
  // Máy in KHÔNG giấu nữa: từ 1.1.130 nó là thứ theo dõi được (bộ đếm, mực), phải khai vào mới theo dõi.
  const boQua = f => f.kind === 'pc' || !!f.taken || (chiMayIn && f.kind !== 'printer');
  const cbHet = el('input', { type: 'checkbox', onchange: () => { ve(); } });
  const cbTatCa = el('input', { type: 'checkbox', onchange: e => { chonTatCa(e.target.checked); } });
  const dem = () => { btnAdd.disabled = !picks.size; btnAdd.textContent = picks.size ? t('Thêm {0} thiết bị', picks.size) : t('Thêm các thiết bị đã chọn'); };
  const chonTatCa = on => {
    box.querySelectorAll('tbody input[type=checkbox]').forEach(c => { if (c.checked !== on) { c.checked = on; c.dispatchEvent(new Event('change')); } });
  };
  btnAdd.onclick = async () => {
    btnAdd.disabled = true; err.textContent = '';
    let ok = 0, loi = [];
    for (const [ip, v] of picks) {
      try { await api('POST', '/api/devices', { name: v.name, ip, kind: v.kind, group: gr.value }); ok++; }
      catch (e) { loi.push(ip + ': ' + trErr(e.message)); }
    }
    toast(t('Đã thêm {0} thiết bị', ok));
    if (loi.length) { err.textContent = loi.join(' · '); btnAdd.disabled = false; } else { if (timer) clearInterval(timer); close(); render(); }
  };
  // vẽ lại bảng kết quả, giữ nguyên những dòng đã tick
  const ve = job => {
    box.innerHTML = '';
    const dong = f => {
      const dungDuoc = !f.taken && !boQua(f);
      // mở từ tab Máy in thì tick sẵn, nhưng chỉ lần đầu gặp IP đó — bảng vẽ lại mỗi 2 giây, tick
      // lại cái người ta vừa bỏ tick thì không bỏ được cái nào.
      if (chiMayIn && dungDuoc && !daTick.has(f.ip)) { daTick.add(f.ip); picks.set(f.ip, { kind: f.kind, name: t(devKind(f.kind)) + ' ' + f.ip }); }
      const cu = picks.get(f.ip);
      const ten = input('', 'text', cu ? cu.name : t(devKind(f.kind)) + ' ' + f.ip);
      ten.style.cssText = 'padding:4px 8px;font-size:12.5px';
      ten.oninput = () => { if (picks.has(f.ip)) picks.get(f.ip).name = ten.value; };
      const tick = el('input', { type: 'checkbox', checked: !!cu, onchange: e => { e.target.checked ? picks.set(f.ip, { kind: f.kind, name: ten.value }) : picks.delete(f.ip); dem(); } });
      return el('tr', { class: 'nohover' },
        el('td', {}, dungDuoc ? tick : null),
        el('td', { class: 'mono' }, f.ip),
        el('td', { style: 'font-size:12.5px' }, f.vendor || el('span', { style: 'color:var(--faint)' }, f.mac || '—')),
        el('td', { class: 'mono', style: 'font-size:12px' }, f.ports.join(', ')),
        el('td', {}, f.taken ? pill('ok', t('Đã có: {0}', f.taken)) : f.kind === 'pc' ? pill('off', t('Máy tính')) : pill('warn', t(devKind(f.kind))),
          el('div', { style: 'font-size:11.5px;color:var(--muted);margin-top:3px' }, t(f.why))),
        el('td', {}, dungDuoc ? ten : null));
    };
    const soIP = x => x.ip.split('.').reduce((a, b) => a * 256 + (+b), 0);
    const ds = ketQua.filter(f => cbHet.checked || !boQua(f)).sort((a, b) => soIP(a) - soIP(b));
    box.append(table([{ t: cbTatCa }, 'IP', 'Hãng / MAC', 'Cổng mở', 'Đoán là', 'Tên khi thêm'], ds.map(dong), 'Chưa thấy thiết bị nào phản hồi'));
    dem(); // picks vừa đổi ngoài onchange (tự tick): không gọi thì nút Thêm còn xám, bấm không được
  };
  const capNhat = job => {
    if (!job) return;
    ketQua = ketQua.concat(job.found || []); // server chỉ gửi phần mới từ vị trí đã nhận
    const moiCai = ketQua.filter(f => !f.taken && !boQua(f)).length;
    tiendo.textContent = job.running
      ? t('Đang quét {0} · xong {1}/{2} dải · đã dò {3} địa chỉ · thấy {4} thiết bị', job.now || '…', job.done, job.nets.length, job.scanned, ketQua.length)
      : t('Xong {0} dải, dò {1} địa chỉ, thấy {2} thiết bị có phản hồi, trong đó {3} cái chưa khai.', job.done, job.scanned, ketQua.length, moiCai);
    if (job.err) err.textContent = t(job.err);
    if (ketQua.length !== veSo) { veSo = ketQua.length; ve(job); }
    btnScan.disabled = !!job.running;
    btnScan.textContent = job.running ? t('Đang quét…') : t('Quét');
  };
  async function hoi() {
    if (!document.body.contains(box)) { clearInterval(timer); timer = null; return; } // đã đóng hộp
    try { const r = await api('GET', '/api/devices/scan?since=' + ketQua.length); capNhat(r.job); if (r.job && !r.job.running) { clearInterval(timer); timer = null; } }
    catch (e) { clearInterval(timer); timer = null; err.textContent = trErr(e.message); }
  }
  async function quet() {
    btnScan.disabled = true; err.textContent = ''; picks.clear(); dem(); veSo = -1; ketQua = [];
    try {
      devScan.cidr = cidr.value;
      const r = await api('POST', '/api/devices/scan', { cidr: cidr.value, chiMayIn: !!chiMayIn });
      capNhat(r.job);
      if (timer) clearInterval(timer);
      timer = setInterval(hoi, 2000);
    } catch (e) { err.textContent = trErr(e.message); btnScan.disabled = false; btnScan.textContent = t('Quét'); }
  }
  const close = modal(t(chiMayIn ? 'Quét tìm máy in và máy photo' : 'Quét mạng tìm thiết bị'), el('div', {}, dl,
    field(chiMayIn ? 'Các dải mạng cần tìm máy in (tối đa 200 dải, mỗi dải 256 địa chỉ)' : 'Các dải mạng nội bộ cần quét (tối đa 200 dải, mỗi dải 256 địa chỉ)', cidr, 'Nhận mọi dải nội bộ: 10.x, 172.16–31.x, 192.168.x. Gõ nhiều dải liền nhau bằng dấu gạch: 172.20.5-200.0/24 là quét từ 172.20.5.x tới 172.20.200.x. Quét cả trăm dải mất vài phút và làm mạng bận, nên chỉ quét dải thật sự có thiết bị.'),
    el('div', { class: 'filters' }, btnGoiY, btnHet, el('div', { style: 'flex:1' }), btnScan),
    el('div', { class: 'filters', style: 'margin-top:10px' }, field('Nhóm cho các thiết bị thêm lần này', gr), btnAdd,
      el('label', { style: 'display:flex;gap:7px;align-items:center;font-size:12.5px;color:var(--muted)' }, cbHet, t(chiMayIn ? 'Hiện cả thiết bị khác và thứ đã khai' : 'Hiện cả máy tính và thiết bị đã khai'))),
    tiendo, box, err,
    infoNote('Máy tính đã cài agent và thiết bị đã khai vẫn hiện nhưng không tick được, khỏi thêm trùng. Loại chỉ là đoán theo cổng mở và hãng của card mạng — tick xong đại ca sửa lại tên và loại cho đúng.'),
    infoNote('Server phải vào được VLAN đó thì mới quét được. VLAN nào bị router chặn sẽ ra 0 thiết bị dù camera vẫn sống — và thiết bị ở VLAN đó cũng không theo dõi được, phải mở đường cho máy chủ MAM trước.')),
    [{ label: 'Đóng', on: c => { if (timer) clearInterval(timer); c(); } }], true);
  // đang có lượt quét chạy dở (mở lại hộp hoặc người khác bấm) thì bám theo luôn
  if (sg.job) { capNhat(sg.job); if (sg.job.running) timer = setInterval(hoi, 2000); }
}
// hộp thêm/sửa thiết bị; d = null là thêm mới
function devAsk(d, grps) {
  d = d || {};
  const nm = input('ví dụ Camera cổng trước', 'text', d.name || '');
  const ip = input('192.168.1.50', 'text', d.ip || '');
  const kd = select(DEVK.map(([k, l]) => [k, t(l)]), d.kind || 'camera', () => toggle());
  const gr = el('input', { class: 'input', list: 'devgrps', placeholder: t('ví dụ Camera tầng 1'), value: nhomCua(d).join(', ') });
  const dl = el('datalist', { id: 'devgrps' }, (grps || []).map(g => el('option', { value: g })));
  const pt = input('', 'number', d.port ? String(d.port) : '');
  const pa = input('/Streaming/Channels/102', 'text', d.path || '');
  const us = input('admin', 'text', d.user || '');
  const pw = input(d.hasPass ? t('(giữ mật khẩu đang lưu)') : '', 'password', '');
  const cam = el('div', {}, field('Đường RTSP', pa, 'Hikvision: /Streaming/Channels/102 · Dahua: /cam/realmonitor?channel=1&subtype=1. Nên dùng luồng phụ cho nhẹ mạng.'),
    field('Tài khoản camera', us, 'Để trống thì chỉ kiểm sống/chết, không đo luồng hình'), field('Mật khẩu camera', pw));
  const toggle = () => { cam.hidden = kd.value !== 'camera'; };
  toggle();
  const err = el('div', { style: 'color:var(--crit);font-size:12.5px;min-height:16px' });
  modal(t(d.id ? 'Sửa thiết bị' : 'Thêm thiết bị'), el('div', {}, dl,
    field('Tên thiết bị', nm), field('Địa chỉ IP', ip, 'Phải là IP nội bộ. Nên đặt IP tĩnh cho thiết bị, nếu không IP đổi là mất dấu.'),
    field('Loại', kd), field('Nhóm', gr, 'Nhiều nhóm thì cách nhau bằng dấu phẩy. Một camera có thể vừa thuộc nhóm tổng vừa thuộc nhóm khu vực.'),
    field('Cổng', pt, 'Để trống là tự thử các cổng thường gặp của loại thiết bị. Với camera đây là cổng RTSP (mặc định 554).'), cam, err),
    [{ label: 'Hủy', on: c => c() }, { label: d.id ? 'Lưu' : 'Thêm', cls: 'primary', on: async c => {
      const body = { id: d.id, name: nm.value, ip: ip.value, kind: kd.value, groups: gr.value.split(',').map(x => x.trim()).filter(Boolean), port: Number(pt.value) || 0, path: pa.value, user: us.value, pass: pw.value };
      try { await api(d.id ? 'PUT' : 'POST', '/api/devices', body); c(); toast(t(d.id ? 'Đã lưu' : 'Đã thêm thiết bị')); render(); } catch (x) { err.textContent = trErr(x.message); }
    } }]);
}

/* ---------- Báo cáo ---------- */
const hesc = x => String(x == null ? '' : x).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
// Xuất PDF: mở trang A4 đã dàn trang sẵn rồi gọi hộp thoại in (chọn "Lưu thành PDF").
const grpQ = g => g && g !== 'all' ? '?group=' + encodeURIComponent(g) : '';
const grpLabel = g => g === '__none' ? t('Chưa phân nhóm') : g;
async function printReport(r, days, group) {
  const gm = grpQ(group) ? await api('GET', '/api/machines') : null;
  const ids = gm ? new Set(gm.filter(m => group === '__none' ? !m.group : m.group === group).map(m => m.id)) : null;
  let [al, rq] = await Promise.all([api('GET', '/api/alerts?status=open'), api('GET', '/api/requests?status=')]);
  if (ids) { al = al.filter(a => ids.has(a.machine)); rq = rq.filter(q => ids.has(q.machine)); }
  const w = window.open('', '_blank');
  if (!w) { toast('Trình duyệt chặn cửa sổ in. Hãy cho phép cửa sổ bật lên rồi thử lại.', 'err'); return; }
  const st = { new: ['Mới', '#E8F0FE', '#1556c0'], working: ['Đang xử lý', '#FDF0D5', '#946006'], done: ['Đã xong', '#DDF3E6', '#177a44'] };
  const now = new Date(r.to + 'T00:00'), from = new Date(r.from + 'T00:00'), f = d => d.toLocaleDateString('vi-VN');
  const kp = [['Tổng số máy', r.machines, t('{0} đang online', r.online), '#0E2A4D'], ['Cảnh báo trong kỳ', r.alerts, t('{0} đang mở', r.alertsOpen), '#b42323'], ['Đóng cảnh báo TB', r.avgCloseMin ? t('{0} phút', Math.round(r.avgCloseMin)) : '—', '', '#177a44'], ['Yêu cầu hỗ trợ', r.requests, t('{0} đã xong', r.requestsDone), '#1556c0']];
  w.document.write(`<!doctype html><html lang="${MAMI.lang() === 'zh' ? 'zh-CN' : MAMI.lang()}"><head><meta charset="utf-8"><title>MAM - ${t('Báo cáo {0} ngày', days)}</title><style>
@page{size:A4;margin:0}*{box-sizing:border-box}body{margin:0;font-family:"Be Vietnam Pro","Segoe UI",system-ui,sans-serif;color:#172030;-webkit-print-color-adjust:exact;print-color-adjust:exact}
.hd{background:#0E2A4D;color:#fff;padding:36px 48px 30px;display:flex;justify-content:space-between;align-items:flex-end}.hd small{letter-spacing:.14em;text-transform:uppercase;color:#9CC4FF;font-weight:600;font-size:12px}.hd h1{margin:6px 0 4px;font-size:28px}.hd p{margin:0;color:#C7D7EE;font-size:13px}.hd .r{text-align:right;font-size:12px;color:#C7D7EE;line-height:1.6}
.bd{padding:26px 48px}.k{display:grid;grid-template-columns:repeat(4,1fr);gap:12px}.k div{border:1px solid #DCE4EE;border-radius:12px;padding:14px 16px}.k small{font-size:11px;font-weight:600;color:#5a6676}.k b{display:block;font-size:26px;margin:6px 0 2px}.k span{font-size:11px;color:#8b97a7}
h2{font-size:14px;color:#0E2A4D;margin:26px 0 10px;padding-bottom:8px;border-bottom:2px solid #1f6feb}table{width:100%;border-collapse:collapse;font-size:11.5px}th{background:#F1F5FA;text-align:left;padding:8px 10px;color:#46515f}td{padding:8px 10px;border-bottom:1px solid #E6ECF3;vertical-align:top}
.p{font-size:10.5px;font-weight:700;padding:2px 8px;border-radius:999px;white-space:nowrap}.fx{color:#177a44;font-size:11.5px;margin-top:3px}.ft{padding:14px 48px;font-size:10.5px;color:#8b97a7}
button{position:fixed;right:20px;top:20px;padding:10px 18px;border:0;border-radius:10px;background:#1f6feb;color:#fff;font:600 14px inherit;cursor:pointer}@media print{button{display:none}}
</style></head><body><button onclick="print()">${t('In / Lưu PDF')}</button>
<div class="hd"><div><small>MAM Console</small><h1>${t('Báo cáo {0} ngày', days)}</h1><p>${t('{0} đến {1}', f(from), f(now))}${group && group !== 'all' ? ' · ' + hesc(t('Nhóm:')) + ' ' + hesc(grpLabel(group)) : ''}</p></div><div class="r">${t('Xuất lúc')} ${now.toLocaleString(MAMI.lang() === 'zh' ? 'zh-CN' : MAMI.lang() === 'en' ? 'en-GB' : 'vi-VN')}<br>${t('Người xuất:')} ${hesc(me.name)}</div></div>
<div class="bd"><div class="k">${kp.map(k => `<div><small>${hesc(t(k[0]))}</small><b style="color:${k[3]}">${hesc(k[1])}</b><span>${hesc(k[2])}</span></div>`).join('')}</div>
<h2>${t('Cảnh báo đang mở')}</h2>${al.length ? `<table><tr><th>${t('Máy')}</th><th>${t('Nội dung')}</th><th>${t('Mở lúc')}</th></tr>${al.map(a => `<tr><td><b>${hesc(a.name)}</b></td><td>${hesc(a.msg)}</td><td>${hesc(new Date(a.opened).toLocaleString(MAMI.lang() === 'zh' ? 'zh-CN' : MAMI.lang() === 'en' ? 'en-GB' : 'vi-VN'))}</td></tr>`).join('')}</table>` : `<p style="font-size:12px;color:#5a6676">${t('Không có cảnh báo đang mở.')}</p>`}
<h2>${t('Yêu cầu hỗ trợ và cách xử lý')}</h2>${rq.slice(0, 15).map(q => { const s = st[q.status] || st.new; return `<table style="margin-bottom:8px"><tr><td><b>${hesc(q.name)}</b> <span style="color:#8b97a7">· ${hesc(t(q.deviceType || 'Không rõ loại'))}</span> <span class="p" style="float:right;background:${s[1]};color:${s[2]}">${t(s[0])}</span><div>${hesc(q.text)}</div>${q.solution ? `<div class="fx"><b>${t('Cách xử lý:')}</b> ${hesc(q.solution)}</div>` : ''}</td></tr></table>`; }).join('') || `<p style="font-size:12px;color:#5a6676">${t('Chưa có yêu cầu.')}</p>`}
</div><div class="ft">${t('Bản quyền © 2026 Nguyễn Tấn Tài (Missing)')}</div></body></html>`);
  w.document.close();
}
// Lịch chọn khoảng ngày (thay <input type=date>): bấm 2 ngày = 1 khoảng, có mốc nhanh. Ngày dạng 'YYYY-MM-DD' theo giờ máy.
const isoL = d => new Date(d.getTime() - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
const pdate = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const fmtVN = s => s ? s.split('-').reverse().join('/') : '';
function rangePicker(from, to, apply, opts) {
  opts = opts || {};
  const today = isoL(new Date()), ago = n => isoL(new Date(Date.now() - n * 864e5));
  const n0 = new Date(), dauThg = k => isoL(new Date(n0.getFullYear(), n0.getMonth() + k, 1)), cuoiThg = k => isoL(new Date(n0.getFullYear(), n0.getMonth() + k + 1, 0));
  const presets = [['Hôm nay', today, today], ['Hôm qua', ago(1), ago(1)], ['7 ngày qua', ago(6), today], ['30 ngày qua', ago(29), today],
    ['Tháng này', dauThg(0), today], ['Tháng trước', dauThg(-1), cuoiThg(-1)]];
  let s = from || today, e = to || s, picking = false, pop = null;
  let vm = pdate(e); vm.setDate(1);
  const btn = el('button', { class: 'input rp-btn', type: 'button', onclick: () => pop ? close() : open() }, from ? fmtVN(from) + ' → ' + fmtVN(to) : to ? t('Đến hết {0}', fmtVN(to)) : 'Chọn khoảng ngày');
  const wrap = el('div', { class: 'rp' }, btn);
  const out = ev => { if (!wrap.contains(ev.target)) close(); }, key = ev => { if (ev.key === 'Escape') close(); };
  function close() { if (pop) { pop.remove(); pop = null; document.removeEventListener('mousedown', out, true); document.removeEventListener('keydown', key, true); } }
  function open() {
    // Mỗi lần mở phải quay về đúng khoảng đang áp dụng: lần trước có thể đã bấm dở một ngày rồi bỏ
    // ngang, để nguyên thì lịch hiện một khoảng khác hẳn chữ ghi trên nút.
    s = from || today; e = to || s; picking = false; vm = pdate(e); vm.setDate(1);
    pop = el('div', { class: 'rp-pop' }); wrap.append(pop); document.addEventListener('mousedown', out, true); document.addEventListener('keydown', key, true); draw(); const r = pop.getBoundingClientRect(), over = r.right - (innerWidth - 12); if (over > 0) pop.style.left = Math.max(-over, 12 - r.left) + 'px'; }
  const nav = (d, label, path) => el('button', { class: 'rp-nav', type: 'button', 'aria-label': label, html: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="' + path + '"/></svg>', onclick: () => { vm.setMonth(vm.getMonth() + d); draw(); } });
  function draw() {
    const y = vm.getFullYear(), m = vm.getMonth(), off = (new Date(y, m, 1).getDay() + 6) % 7, n = Math.ceil((off + new Date(y, m + 1, 0).getDate()) / 7) * 7;
    const cells = [];
    for (let i = 0; i < n; i++) {
      const dt = new Date(y, m, 1 - off + i), k = isoL(dt), inR = k >= s && k <= e, end = k === s || k === e;
      const band = 'rp-c' + (inR ? ' in' : '') + (k === s ? ' first' : '') + (k === e ? ' last' : '');
      cells.push(el('div', { class: band }, el('button', { type: 'button', class: 'rp-d' + (end ? ' end' : '') + (dt.getMonth() !== m ? ' out' : '') + (k === today && !end ? ' today' : ''), onclick: () => { if (!picking) { s = e = k; picking = true; } else { if (k < s) { e = s; s = k; } else e = k; picking = false; } draw(); } }, String(dt.getDate()))));
    }
    const days = Math.round((pdate(e) - pdate(s)) / 864e5) + 1;
    pop.replaceChildren(
      el('div', { class: 'rp-main' },
        el('div', { class: 'rp-side' }, ...presets.map(([l, f, tt]) => el('button', { type: 'button', class: s === f && e === tt ? 'on' : '', onclick: () => { s = f; e = tt; picking = false; vm = pdate(tt); vm.setDate(1); draw(); } }, l))),
        el('div', { class: 'rp-cal' },
          el('div', { class: 'rp-head' }, nav(-1, 'Tháng trước', 'M15 5l-7 7 7 7'), el('b', null, t('Tháng {0}, {1}', m + 1, y)), nav(1, 'Tháng sau', 'M9 5l7 7-7 7')),
          el('div', { class: 'rp-wd' }, ...['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'].map((w, i) => el('span', { class: i > 4 ? 'we' : '' }, w))),
          el('div', { class: 'rp-grid' }, ...cells))),
      el('div', { class: 'rp-foot' }, el('div', { class: 'rp-sum' }, el('b', null, fmtVN(s) + ' → ' + fmtVN(e)), ' · ' + t('{0} ngày', days)),
        opts.clearable === false ? null : el('button', { type: 'button', class: 'btn fclr', onclick: () => { close(); apply('', ''); } }, 'Xóa lọc ngày'),
        el('button', { type: 'button', class: 'btn primary', onclick: () => { close(); apply(s, e); } }, 'Áp dụng')));
  }
  return wrap;
}
/* ---------- Sao lưu sang ổ khác + ổ cứng máy chủ ---------- */
async function mirrorCard() {
  const st = await api('GET', '/api/backups/mirror');
  const inp = el('input', { class: 'input', id: 'bkdir', placeholder: 'D:\\MAM-backup hoặc \\\\NAS\\MAM-backup', value: st.dir || '', style: 'flex:1;min-width:220px' });
  const go2 = async body => { try { await api('POST', '/api/backups/mirror', body); toast('Đã sao lưu'); } catch (e) { fail(e); } render(); };
  const stat = !st.dir ? infoNote('Chưa bật. Bản sao lưu hằng ngày đang nằm cùng ổ với dữ liệu: ổ máy chủ hỏng là mất cả hai. Hãy chọn một thư mục ở ổ khác, USB hoặc NAS.')
    : !st.at || new Date(st.at).getFullYear() < 2000 ? el('div', { style: 'color:var(--muted)' }, 'Chưa sao lưu lần nào, bản đầu tiên sẽ chạy trong vài phút.')
    : st.ok ? el('div', {}, pill('ok', 'Hoạt động tốt'), ' ', t('Lần cuối {0} · {1} · {2}', fmtDT(st.at), st.file, st.size < 1e6 ? Math.ceil(st.size / 1024) + ' KB' : (st.size / 1e6).toFixed(1) + ' MB'))
    : el('div', {}, pill('crit', 'Lỗi'), ' ', el('span', { style: 'color:var(--crit)' }, t('Lần cuối {0}: {1}', fmtDT(st.at), st.err)));
  const disks = (st.disk || []).map(d => el('div', { class: 'srow' }, el('span', {}, d.name),
    el('b', {}, d.totalGB ? t('{0} / {1} GB trống', num(d.freeGB, 0), num(d.totalGB, 0)) : [d.health ? pill(/^healthy$/i.test(d.health) ? 'ok' : 'crit', diskNhan(d)) : pill('crit', 'Không rõ'), d.wear ? ' · ' + t('mòn {0}%', num(d.wear, 0)) : '', d.readErr ? ' · ' + t('{0} lỗi đọc', d.readErr) : ''])));
  return card('Sao lưu sang ổ khác', 'mỗi giờ, giữ 24 bản theo giờ, 7 theo ngày, 4 theo tuần, 12 theo tháng', el('div', { style: 'display:flex;flex-direction:column;gap:12px' },
    el('div', { style: 'display:flex;gap:8px;flex-wrap:wrap' }, inp, el('button', { class: 'btn primary', onclick: () => go2({ dir: inp.value }) }, 'Lưu và sao lưu ngay'), st.dir ? el('button', { class: 'btn', onclick: () => go2({ run: true }) }, 'Sao lưu ngay') : null, st.dir ? el('button', { class: 'btn', onclick: () => go2({ dir: '' }) }, 'Tắt') : null),
    stat,
    (st.files || []).length ? el('div', { class: 'scrollbox short' }, table(['Bản sao lưu', 'Dung lượng', ''], st.files.map(f => el('tr', { class: 'nohover' }, el('td', { class: 'mono' }, fmtDT(f.time)), el('td', { class: 'mono' }, f.size < 1e6 ? Math.ceil(f.size / 1024) + ' KB' : (f.size / 1e6).toFixed(1) + ' MB'), el('td', { style: 'text-align:right' }, el('button', { class: 'btn', style: 'padding:3px 9px;font-size:12px', onclick: () => restoreAsk(fmtDT(f.time), '?mirror=' + encodeURIComponent(f.name)) }, 'Khôi phục')))))) : null,
    el('div', {}, el('button', { class: 'btn', onclick: () => pickFile(f => restoreAsk(f.name, '', f)) }, 'Khôi phục từ file trên máy tính…')),
    el('div', { style: 'font-size:12px;color:var(--faint)' }, 'Mỗi bản là một file zip gồm toàn bộ dữ liệu (máy, tài khoản, cài đặt, lịch sử bật máy, lỗi của máy, nhật ký thao tác, ảnh đại diện) và được mở lại kiểm tra ngay sau khi ghi. Sao lưu lỗi thì có cảnh báo đỏ. Thư mục mạng (NAS) phải cho tài khoản chạy dịch vụ MAM ghi vào. Máy chủ chết hẳn: cài MAM trên máy mới, ở màn hình tạo tài khoản đầu tiên bấm Khôi phục từ bản sao lưu và chọn file zip.'),
    el('div', {}, el('div', { style: 'font-weight:600;margin-bottom:4px' }, 'Ổ cứng máy chủ'), disks.length ? disks : el('div', { style: 'color:var(--faint)' }, 'Đang kiểm tra…'),
      el('div', { style: 'font-size:12px;color:var(--faint);margin-top:6px' }, st.diskAt && new Date(st.diskAt).getFullYear() > 2000 ? t('Kiểm tra mỗi 6 giờ, lần cuối {0}. Ổ có dấu hiệu hỏng hoặc sắp đầy thì có cảnh báo.', fmtDT(st.diskAt)) : 'Kiểm tra mỗi 6 giờ. Ổ có dấu hiệu hỏng hoặc sắp đầy thì có cảnh báo.'))));
}
/* ---------- Thời gian hoạt động (máy bật lúc nào, bao lâu) ---------- */
// Server trả các lần bật [bắt đầu, kết thúc] (giây unix); chia theo ngày bằng giờ của trình duyệt.
const UP = { per: 'day', ref: null };
const DOWS = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];
const upAdd = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const upMon = d => upAdd(d, -((d.getDay() + 6) % 7));
const upDD = d => pad(d.getDate()) + '/' + pad(d.getMonth() + 1);
const upISO = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const upClock = m => m >= 1440 ? '24:00' : pad(Math.floor(m / 60)) + ':' + pad(Math.floor(m % 60));
const upH = m => t('{0}g', (m / 60).toFixed(1));
function upDur(min) { const m = Math.round(min), h = Math.floor(m / 60); return h ? (m % 60 ? t('{0} giờ {1} phút', h, m % 60) : t('{0} giờ', h)) : t('{0} phút', m); }
function upToday() { const n = new Date(); return new Date(n.getFullYear(), n.getMonth(), n.getDate()); }
function upDays() {
  const r = UP.ref || (UP.ref = upToday());
  if (UP.per === 'day') return [r];
  if (UP.per === 'week') { const m = upMon(r); return [0, 1, 2, 3, 4, 5, 6].map(i => upAdd(m, i)); }
  const out = [], y = r.getFullYear();
  for (let d = UP.per === 'month' ? new Date(y, r.getMonth(), 1) : new Date(y, 0, 1); UP.per === 'month' ? d.getMonth() === r.getMonth() : d.getFullYear() === y; d = upAdd(d, 1)) out.push(d);
  return out;
}
function upLabel() {
  const r = UP.ref || upToday();
  if (UP.per === 'day') return (+r === +upToday() ? t('Hôm nay') : t(DOWS[r.getDay()])) + ', ' + upDD(r) + '/' + r.getFullYear();
  if (UP.per === 'week') { const m = upMon(r), e = upAdd(m, 6); return upDD(m) + ' – ' + upDD(e) + '/' + e.getFullYear(); }
  if (UP.per === 'month') return t('Tháng {0}, {1}', r.getMonth() + 1, r.getFullYear());
  return t('Năm {0}', r.getFullYear());
}
function upShift(n) {
  const r = UP.ref || upToday();
  UP.ref = UP.per === 'day' ? upAdd(r, n) : UP.per === 'week' ? upAdd(r, 7 * n) : UP.per === 'month' ? new Date(r.getFullYear(), r.getMonth() + n, 1) : new Date(r.getFullYear() + n, 0, 1);
  if (UP.ref > upToday()) UP.ref = upToday();
  render();
}
// Thanh chọn kỳ: Ngày / Tuần / Tháng / Năm và nút lùi/tới
function upBar(...extra) {
  const ds = upDays(), atEnd = ds.some(d => +d === +upToday());
  return el('div', { class: 'filters' },
    el('div', { class: 'seg' }, [['day', 'Ngày'], ['week', 'Tuần'], ['month', 'Tháng'], ['year', 'Năm']].map(([k, l]) => el('button', { class: UP.per === k ? 'on' : '', onclick: () => { UP.per = k; render(); } }, l))),
    el('div', { class: 'up-nav' }, el('button', { class: 'btn', 'aria-label': 'Kỳ trước', onclick: () => upShift(-1) }, '‹'), el('b', {}, upLabel()), el('button', { class: 'btn', 'aria-label': 'Kỳ sau', disabled: atEnd, onclick: () => upShift(1) }, '›')),
    el('div', { style: 'flex:1' }), ...extra);
}
async function upFetch(q) {
  const ds = upDays(), from = ds[0].getTime() / 1000, to = upAdd(ds[ds.length - 1], 1).getTime() / 1000;
  const r = await api('GET', '/api/uptime?from=' + from + '&to=' + to + q);
  // lần bật còn mới (agent vẫn đang báo) thì kéo tới hiện tại và đánh dấu đang bật
  r.machines.forEach(m => { m.s = m.s.map(x => r.now - x[1] <= r.gap ? [x[0], r.now, 1] : [x[0], x[1], 0]); });
  r.nowMs = r.now * 1000;
  return r;
}
// các lần bật trong ngày d, tính bằng phút từ 0h: [bắt đầu, kết thúc, đang bật]
function upDaySes(S, d) {
  const a = d.getTime() / 1000, b = upAdd(d, 1).getTime() / 1000, out = [];
  for (const x of S) { const s = Math.max(x[0], a), e = Math.min(x[1], b); if (e > s) out.push([(s - a) / 60, (e - a) / 60, x[2] && e === x[1]]); }
  return out;
}
const upSum = ss => ss.reduce((a, s) => a + s[1] - s[0], 0);
function upStats(S, nowMs) {
  const ds = upDays().map(d => ({ d, fut: d.getTime() > nowMs, ss: upDaySes(S, d) }));
  const used = ds.filter(x => x.ss.length), tot = ds.reduce((a, x) => a + upSum(x.ss), 0);
  // Chỉ tính lần bật/tắt THẬT: phiên bắt đầu đúng 00:00 là nối từ hôm trước (không phải vừa bật máy),
  // phiên chạm 24:00 hoặc còn đang chạy là chưa tắt. Máy bật suốt thì hai cột này để trống, không bịa giờ.
  return {
    ds, used, tot, live: S.some(x => x[2]),
    firsts: used.map(x => x.ss[0]).filter(s => s[0] > 0).map(s => s[0]),
    lasts: used.map(x => x.ss[x.ss.length - 1]).filter(s => !s[2] && s[1] < 1440).map(s => s[1]),
  };
}
const upAvg = a => a.length ? upClock(Math.round(a.reduce((x, y) => x + y, 0) / a.length)) : '—';
// giờ tắt trung bình: chưa tắt lần nào thì nói rõ "Bật liên tục" thay vì dấu gạch
const upAvgOff = st => st.lasts.length ? upAvg(st.lasts) : (st.used.length ? t('Bật liên tục') : '—');
// thanh 24 giờ nhỏ (dùng trong bảng)
function upStrip(ss) {
  let o = '<rect x="0" y="7" width="1440" height="2" fill="var(--border)"/>' + [360, 720, 1080].map(x => `<rect x="${x}" y="0" width="3" height="16" fill="var(--border)"/>`).join('');
  // hesc cho mọi chữ nhúng vào SVG: hôm nay nhãn chỉ là ngày giờ và chuỗi i18n của dự án, nhưng ba
  // hàm này vẽ bằng innerHTML nên ngày nào có ai truyền tên máy/tên nhóm vào là thành lỗ XSS ngay.
  ss.forEach(s => o += `<rect class="up-ses${s[2] ? ' live' : ''}" x="${s[0]}" y="2" width="${Math.max(6, s[1] - s[0])}" height="12" rx="4"><title>${hesc(upClock(s[0]))} – ${hesc(s[2] ? t('đang bật') : upClock(s[1]))}</title></rect>`);
  return el('div', { class: 'up-strip', html: `<svg viewBox="0 0 1440 16" preserveAspectRatio="none">${o}</svg>` });
}
// trục 24 giờ lớn của một ngày
// to = true: vẽ dải cao gấp đôi, dùng trong hộp Chi tiết thiết bị cho dễ nhìn từng khúc ngắn.
function upTimeline(ss, to) {
  const W = 960, L = 10, x = m => L + m / 1440 * (W - 2 * L);
  const H = to ? 46 : 22, Y = 22, D = Y + H, HV = D + 30; // chiều cao thanh, đáy thanh, cả khung
  let o = `<rect x="${L}" y="${Y}" width="${W - 2 * L}" height="${H}" rx="6" fill="var(--surface-2)"/>`;
  for (let h = 0; h <= 24; h += 2) o += `<line class="up-grid" x1="${x(h * 60)}" x2="${x(h * 60)}" y1="${Y - 8}" y2="${D + 8}"/><text x="${x(h * 60)}" y="${D + 24}" text-anchor="middle">${h}h</text>`;
  ss.forEach(s => {
    o += `<rect class="up-ses${s[2] ? ' live' : ''}" x="${x(s[0])}" y="${Y}" width="${Math.max(3, x(s[1]) - x(s[0]))}" height="${H}" rx="6"><title>${hesc(upClock(s[0]))} – ${hesc(s[2] ? t('đang bật') : upClock(s[1]))} (${hesc(upDur(s[1] - s[0]))})</title></rect>`;
    if (x(s[1]) - x(s[0]) > 80) o += `<text class="up-in" x="${(x(s[0]) + x(s[1])) / 2}" y="${Y + H / 2 + 5}" text-anchor="middle">${hesc(upDur(s[1] - s[0]))}</text>`;
  });
  return el('div', { class: 'up-chart', html: `<svg viewBox="0 0 ${W} ${HV}">${o}</svg>` });
}
// biểu đồ cột tổng giờ: items [{lb, sub, v (phút), dim}]
// n = true: cột là số lần (lỗi), không phải phút
function upBars(items, n) {
  const W = 960, H = 230, L = 34, B = 40, T = 22, max = Math.max(n ? 4 : 60, ...items.map(i => i.v));
  const p10 = 10 ** Math.floor(Math.log10(max / 4)), q = max / 4 / p10;
  const step = n ? Math.max(1, (q <= 1 ? 1 : q <= 2 ? 2 : q <= 5 ? 5 : 10) * p10) : max > 6000 ? 3000 : max > 2400 ? 1200 : max > 900 ? 240 : 120, top = Math.ceil(max / step) * step;
  const y = v => H - B - v / top * (H - B - T), bw = (W - L) / items.length;
  let o = '';
  for (let v = 0; v <= top; v += step) o += `<line class="up-grid" x1="${L}" x2="${W}" y1="${y(v)}" y2="${y(v)}"/><text x="${L - 6}" y="${y(v) + 4}" text-anchor="end">${hesc(n ? v : t('{0}g', v / 60))}</text>`;
  items.forEach((it, i) => {
    const cx = L + bw * i + bw / 2, w = Math.min(46, bw * .62), hg = Math.max(it.v ? 2 : 0, H - B - y(it.v));
    o += `<rect class="up-b${it.dim ? ' dim' : ''}" x="${cx - w / 2}" y="${H - B - hg}" width="${w}" height="${hg}" rx="4"><title>${hesc(it.lb)} ${hesc(it.sub || '')}: ${hesc(n ? t('{0} lỗi', it.v) : upDur(it.v))}</title></rect>`;
    if (it.v && bw > 26) o += `<text class="up-val" x="${cx}" y="${H - B - hg - 6}" text-anchor="middle">${hesc(n ? it.v : upH(it.v))}</text>`;
    o += `<text class="up-lb" x="${cx}" y="${H - B + 16}" text-anchor="middle">${hesc(it.lb)}</text>`;
    if (it.sub) o += `<text x="${cx}" y="${H - B + 31}" text-anchor="middle">${hesc(it.sub)}</text>`;
  });
  return el('div', { class: 'up-chart', html: `<svg viewBox="0 0 ${W} ${H}">${o}</svg>` });
}
// upDHMS: 192845 giây -> "2 ngày 5 giờ 34 phút 5 giây". Bỏ phần đầu bằng 0 cho đỡ rườm rà,
// nhưng giây thì luôn hiện — đại ca muốn thấy nó chạy.
function upDHMS(gi) {
  const d = Math.floor(gi / 86400), h = Math.floor(gi % 86400 / 3600), p = Math.floor(gi % 3600 / 60), g = gi % 60, o = [];
  if (d) o.push(t('{0} ngày', d));
  if (d || h) o.push(t('{0} giờ', h));
  if (d || h || p) o.push(t('{0} phút', p));
  o.push(t('{0} giây', g));
  return o.join(' ');
}
// upChay: một con số giây tự chạy tiếp từ mốc server gửi về. Dùng cho "Tổng thời gian bật" hôm nay
// và cho đồng hồ bên dưới. Nhịp tự chết khi ô bị gỡ khỏi trang, khỏi phải dọn timer.
function upChay(giay0, nowMs) {
  const lech = Date.now() - nowMs, o = el("b", { class: "up-chay" }, upDHMS(Math.floor(giay0)));
  const nhip = () => {
    if (!o.isConnected) return;
    o.textContent = upDHMS(Math.max(0, Math.floor(giay0 + (Date.now() - lech - nowMs) / 1000)));
    setTimeout(nhip, 1000);
  };
  // Đừng gọi nhip() thẳng ở đây: ô vừa tạo xong, chưa gắn vào trang nên isConnected còn false,
  // nhịp thoát ngay lượt đầu và con số đứng im. Hẹn lượt đầu sau 1 giây, lúc đó ô đã nằm trong trang.
  setTimeout(nhip, 1000);
  return o;
}
// Thẻ đồng hồ: máy đã bật liên tục bao lâu kể từ lúc mở máy. Agent gửi kèm uptime (giây kể từ
// lúc Windows khởi động) trong mỗi lượt báo, nên chỉ cần lấy mốc bật rồi tự chạy tiếp ở trình duyệt.
// Không dùng setInterval: cứ 4 giây trang tự vẽ lại một lần, chồng nhịp là chạy loạn. Nhịp tự dừng
// khi ô bị gỡ khỏi trang (isConnected).
function upDongHo(m, nowMs) {
  // uptime agent gửi là tính tới lúc máy báo về lần cuối, nên cộng thêm quãng từ đó tới nowMs.
  const mocMs = m.online && m.uptime ? Date.parse(m.lastSeen) - m.uptime * 1000 : 0;
  if (!mocMs) {
    const tat = el('div', { class: 'up-dem tat' }, m.online ? t('Chưa đo được') : t('Máy đang tắt'));
    const vi = m.online ? t('Agent chưa gửi thời gian bật; cần agent 1.1.47 trở lên') : (m.lastSeen ? t('Lần cuối thấy máy: {0}', fmtDT(m.lastSeen)) : '');
    return card('Máy đã bật liên tục', 'tính từ lúc mở máy, chạy theo từng giây', el('div', {}, tat, el('div', { class: 'up-dem-s' }, vi)));
  }
  return card('Máy đã bật liên tục', 'tính từ lúc mở máy, chạy theo từng giây', el('div', {},
    el('div', { class: 'up-dem' }, upChay((nowMs - mocMs) / 1000, nowMs)),
    el('div', { class: 'up-dem-s' }, t('Mở máy lúc {0}', fmtDT(new Date(mocMs))))));
}
// Tab "Thời gian hoạt động" trong chi tiết máy
async function upDetail(id) {
  const r = await upFetch('&id=' + encodeURIComponent(id)), S = r.machines[0].s, st = upStats(S, r.nowMs), one = UP.per === 'day';
  const may = await api('GET', '/api/machines/' + encodeURIComponent(id));
  const wrap = el('div', { style: 'display:flex;flex-direction:column;gap:12px' }, upBar(), upDongHo(may, r.nowMs));
  const ss = one ? st.ds[0].ss : [], last = ss[ss.length - 1];
  const offs = ss.slice(1).reduce((a, s, i) => a + s[0] - ss[i][1], 0);
  wrap.append(el('div', { class: 'kpis up-kpis' }, one ? [
    // Máy đang bật thì ô này cũng chạy luôn, có cả phút lẫn giây — đại ca nhìn một chỗ là thấy hết.
    kpi('Tổng thời gian bật', 'var(--accent)', last && last[2] ? upChay(st.tot, r.nowMs) : upDur(st.tot), last && last[2] ? t('đang bật') : ''),
    kpi('Bật lúc', 'var(--good)', ss.length ? upClock(ss[0][0]) : '—', 'Lần bật đầu tiên trong ngày'),
    kpi('Tắt lúc', 'var(--muted)', !last ? '—' : last[2] ? t('Chưa tắt') : upClock(last[1]), 'Lần tắt cuối cùng'),
    kpi('Số lần bật', 'var(--warn)', ss.length, ss.length > 1 ? t('Tắt giữa chừng {0} lần, tổng {1}', ss.length - 1, upDur(offs)) : ss.length ? 'Bật liên tục' : '')] : [
    kpi('Tổng thời gian bật', 'var(--accent)', upDur(st.tot), t('{0} ngày có bật máy', st.used.length)),
    kpi('Trung bình mỗi ngày', 'var(--good)', st.used.length ? upDur(st.tot / st.used.length) : '—', 'Tính trên ngày có bật máy'),
    kpi('Bật trung bình lúc', 'var(--muted)', upAvg(st.firsts), st.firsts.length ? t('Sớm nhất {0}', upClock(Math.min(...st.firsts))) : t('Không có lần bật nào trong kỳ (máy bật sẵn từ trước)')),
    kpi('Tắt trung bình lúc', 'var(--warn)', upAvgOff(st), st.lasts.length ? t('Muộn nhất {0}', upClock(Math.max(...st.lasts))) : t('Chưa tắt lần nào trong kỳ'))]));
  if (one) {
    wrap.append(card('Các khoảng giờ hoạt động', 'rê chuột lên từng khúc để xem giờ', upTimeline(ss)),
      card('Chi tiết từng lần bật', '', ss.length ? el('div', { class: 'up-list' }, ss.flatMap((s, i) => [
        i ? el('div', { class: 'gap' }, el('span', {}, s[0] - ss[i - 1][1] <= 30 ? 'Khởi động lại' : 'Tắt máy'), el('span', { class: 'mono' }, t('nghỉ {0}', upDur(s[0] - ss[i - 1][1])))) : null,
        el('div', {}, el('span', {}, t('Lần {0}', i + 1) + ': ', el('b', { class: 'mono' }, upClock(s[0]) + ' – ' + (s[2] ? t('nay') : upClock(s[1])))), el('span', { class: 'mono' }, upDur(s[1] - s[0])))])) : el('div', { class: 'empty' }, 'Máy không bật trong ngày này')));
  } else if (UP.per === 'week') {
    wrap.append(card('Tổng giờ từng ngày trong tuần', '', upBars(st.ds.map(x => ({ lb: t(DOWS[x.d.getDay()]), sub: upDD(x.d), v: upSum(x.ss), dim: x.fut })))),
      card('Khoảng giờ bật máy từng ngày', 'mỗi hàng là 24 giờ, vạch mờ là 6h, 12h, 18h', table(['Ngày', 'Các khoảng giờ bật (0h – 24h)', { t: 'Tổng giờ', cls: 'r' }], st.ds.map(x => el('tr', { class: 'nohover' }, el('td', { style: 'white-space:nowrap' }, t(DOWS[x.d.getDay()]) + ' ' + upDD(x.d)), el('td', { style: 'width:100%' }, x.fut ? el('span', { style: 'color:var(--faint)' }, 'Chưa tới') : upStrip(x.ss)), el('td', { class: 'r mono' }, x.fut ? '' : upDur(upSum(x.ss))))))));
  } else if (UP.per === 'month') {
    const wk = []; st.ds.forEach(x => { const k = +upMon(x.d); let w = wk.find(w => w.k === k); if (!w) wk.push(w = { k, ds: [] }); w.ds.push(x); });
    wrap.append(card('Tổng giờ từng tuần trong tháng', '', upBars(wk.map((w, i) => ({ lb: t('Tuần {0}', i + 1), sub: upDD(w.ds[0].d) + '–' + upDD(w.ds[w.ds.length - 1].d), v: w.ds.reduce((a, x) => a + upSum(x.ss), 0), dim: w.ds[0].fut })))),
      card('Lịch tháng', 'màu đậm là bật lâu', el('div', { class: 'up-cal' }, ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'].map(x => el('span', {}, x)),
        Array.from({ length: (st.ds[0].d.getDay() + 6) % 7 }, () => el('div', { class: 'x' })),
        st.ds.map(x => { const v = upSum(x.ss), dark = v > 360; return el('div', { title: upDD(x.d) + ': ' + (x.fut ? t('Chưa tới') : upDur(v)), class: dark ? 'dk' : '', style: v ? `background:color-mix(in srgb,var(--accent) ${15 + Math.min(85, v / 720 * 85) | 0}%,var(--surface-2))` : '' }, el('span', {}, String(x.d.getDate())), el('b', {}, v ? upH(v) : '')); }))));
  } else {
    wrap.append(card('Tổng giờ từng tháng trong năm', '', upBars(Array.from({ length: 12 }, (_, i) => { const ds = st.ds.filter(x => x.d.getMonth() === i); return { lb: t('T{0}', i + 1), v: ds.reduce((a, x) => a + upSum(x.ss), 0), dim: ds[0].fut }; }))));
  }
  wrap.append(el('div', { style: 'font-size:12px;color:var(--faint)' }, 'Máy tính là đang bật khi agent còn báo về server. Mất liên lạc quá 2 phút là tắt; khởi động lại được tách thành lần bật mới. Dữ liệu có từ khi cài bản 1.1.47 và giữ 1 năm.'));
  return wrap;
}
/* ---------- Lỗi của máy (180 ngày) ---------- */
// Nhóm lỗi theo nguồn trong nhật ký sự kiện Windows; tên nguồn/mã sự kiện là chuẩn của Microsoft.
const ERRCAT = { crash: ['Màn hình xanh, tắt đột ngột', 'crit'], disk: ['Ổ cứng', 'crit'], hw: ['Phần cứng', 'crit'], app: ['Ứng dụng bị đóng, treo', 'warn'], drv: ['Driver', 'warn'], update: ['Cập nhật Windows', 'warn'], svc: ['Dịch vụ Windows', 'warn'], mam: ['Cảnh báo MAM', 'info'], other: ['Lỗi khác', 'off'] };
function errCat(e) {
  const s = e.src || '', id = e.eid;
  if (e.mam) return 'mam';
  if ((/Kernel-Power$/.test(s) && id === 41) || (s === 'EventLog' && id === 6008) || /BugCheck|WER-SystemErrorReporting/.test(s)) return 'crash';
  if (/WHEA-Logger/.test(s)) return 'hw';
  if (/^(disk|Ntfs|volmgr|storahci|stornvme|iaStorA?V?|Microsoft-Windows-Ntfs|Microsoft-Windows-StorPort)$/i.test(s)) return 'disk';
  if (s === 'Application Error' || s === 'Application Hang') return 'app';
  if (/WindowsUpdateClient/.test(s)) return 'update';
  if (s === 'Service Control Manager') return 'svc';
  if (/^Display$|nvlddmkm|amdkmdag|igfx|Kernel-PnP/i.test(s)) return 'drv';
  return 'other';
}
function errTitle(e, c) {
  if (c === 'mam') return e.msg;
  if (c === 'crash') return e.eid === 41 ? 'Máy tắt đột ngột (mất điện, treo hoặc giữ nút nguồn)' : e.eid === 6008 ? 'Lần tắt máy trước không đúng cách' : 'Màn hình xanh (BSOD)';
  return { disk: 'Ổ cứng báo lỗi đọc/ghi', hw: 'Lỗi phần cứng (CPU, RAM, bo mạch)', app: e.src === 'Application Hang' ? 'Ứng dụng bị treo (Not Responding)' : 'Ứng dụng bị đóng đột ngột', drv: 'Driver bị lỗi', update: 'Cài bản cập nhật Windows thất bại', svc: 'Dịch vụ Windows bị lỗi hoặc dừng đột ngột' }[c] || e.src;
}
async function errTab(m) {
  const r = await api('GET', '/api/machines/' + m.id + '/events');
  const all = r.events.map(e => ({ ...e })).concat(r.alerts.map(a => ({ at: a.at, mam: 1, src: 'MAM', eid: '', lvl: a.sev === 'crit' ? 1 : 2, msg: a.msg })));
  all.forEach(e => { e.c = errCat(e); });
  all.sort((a, b) => b.at - a.at);
  // gom lỗi giống nhau trong cùng một ngày thành một dòng
  const rows = [], idx = {};
  for (const e of all) {
    const d = new Date(e.at * 1000), k = d.toDateString() + '|' + e.src + '|' + e.eid + '|' + e.msg;
    if (idx[k]) { idx[k].n++; idx[k].first = e.at; continue; }
    rows.push(idx[k] = { ...e, n: 1, first: e.at });
  }
  const cnt = c => all.filter(e => e.c === c).length;
  const wrap = el('div', { style: 'display:flex;flex-direction:column;gap:12px' });
  if (!/win/i.test(r.os || m.os || '')) wrap.append(infoNote('Nhật ký lỗi chỉ đọc được trên máy Windows. Máy này chỉ có cảnh báo của MAM.'));
  wrap.append(el('div', { class: 'kpis up-kpis' },
    kpi('Tổng số lỗi', 'var(--accent)', all.length, t('trong {0} ngày qua', r.days)),
    kpi('Màn hình xanh, tắt đột ngột', 'var(--crit)', cnt('crash'), 'Kernel-Power 41, BugCheck, EventLog 6008'),
    kpi('Ổ cứng và phần cứng', 'var(--warn)', cnt('disk') + cnt('hw'), 'Nên sao lưu dữ liệu nếu tăng dần'),
    kpi('Ứng dụng bị đóng, treo', 'var(--muted)', cnt('app'), 'Application Error, Application Hang')));
  // số lỗi theo tuần, 26 tuần gần nhất
  const w0 = upMon(upToday()), weeks = Array.from({ length: 26 }, (_, i) => ({ d: upAdd(w0, -7 * (25 - i)), v: 0 }));
  for (const e of all) { const k = Math.floor((e.at * 1000 - weeks[0].d.getTime()) / (7 * 864e5)); if (k >= 0 && k < 26) weeks[k].v++; }
  wrap.append(card('Số lỗi theo tuần', '26 tuần gần nhất', upBars(weeks.map((w, i) => ({ lb: i % 2 ? '' : upDD(w.d), v: w.v })), true)));
  const sel = select([['all', t('Tất cả') + ' (' + all.length + ')'], ...Object.keys(ERRCAT).filter(c => cnt(c)).map(c => [c, t(ERRCAT[c][0]) + ' (' + cnt(c) + ')'])], 'all', () => draw());
  const q = el('input', { class: 'input', id: 'errq', placeholder: 'Tìm theo nội dung, nguồn, mã lỗi…', style: 'max-width:300px' });
  const box = el('div', {});
  function draw() {
    const c = sel.value, k = q.value.trim().toLowerCase();
    const l = rows.filter(e => (c === 'all' || e.c === c) && (!k || (e.msg + ' ' + e.src + ' ' + e.eid + ' ' + t(errTitle(e, e.c))).toLowerCase().includes(k)));
    box.replaceChildren(table(['Thời gian', 'Loại', 'Lỗi', 'Nguồn', { t: 'Số lần', cls: 'r' }], l.slice(0, 500).map(e => el('tr', { class: 'nohover' },
      el('td', { class: 'mono', style: 'white-space:nowrap' }, fmtDT(e.at * 1000)),
      el('td', { style: 'white-space:nowrap' }, pill(ERRCAT[e.c][1], ERRCAT[e.c][0])),
      el('td', { style: 'min-width:260px' }, el('div', { style: 'font-weight:600' }, errTitle(e, e.c)), e.mam ? null : el('div', { style: 'font-size:12px;color:var(--faint);margin-top:2px;white-space:normal' }, e.msg)),
      el('td', { style: 'font-size:12.5px;color:var(--muted)' }, e.mam ? 'MAM' : e.src + ' · ' + e.eid),
      el('td', { class: 'r mono' }, e.n > 1 ? '×' + e.n : '1'))), all.length ? 'Không có lỗi nào khớp' : 'Không ghi nhận lỗi nào trong 180 ngày qua'));
    if (l.length > 500) box.append(el('div', { style: 'margin-top:8px;font-size:12px;color:var(--faint)' }, t('Đang hiện 500 dòng mới nhất trong {0} dòng. Dùng ô tìm kiếm để lọc.', l.length)));
  }
  draw(); q.oninput = draw;
  wrap.append(card('Danh sách lỗi', 'lỗi giống nhau trong cùng ngày được gộp một dòng', el('div', {}, el('div', { class: 'filters', style: 'margin-bottom:10px' }, sel, q), box)),
    el('div', { style: 'font-size:12px;color:var(--faint)' }, 'Đọc từ nhật ký sự kiện Windows (System, Application) ở mức Lỗi và Nghiêm trọng, cập nhật khoảng 10 phút một lần, giữ 180 ngày. Cần agent 1.1.48 trở lên; lần đầu agent lấy lại lỗi cũ còn trong nhật ký Windows.'));
  return wrap;
}
// Trang "Thời gian hoạt động": mọi máy trong phạm vi
VIEWS.uptime = async v => {
  if (!UP.group) UP.group = 'all';
  const ds = upDays(), last = ds[ds.length - 1] > upToday() ? upToday() : ds[ds.length - 1];
  const [r, gl] = await Promise.all([upFetch(UP.group !== 'all' ? '&group=' + encodeURIComponent(UP.group) : ''), api('GET', '/api/groups')]);
  groups = gl.groups.map(x => x.name);
  const xq = '?from=' + upISO(ds[0]) + '&to=' + upISO(last) + (UP.group !== 'all' ? '&group=' + encodeURIComponent(UP.group) : '');
  v.append(upBar(select([['all', 'Tất cả nhóm'], ['__none', 'Chưa phân nhóm'], ...groups.map(x => [x, x])], UP.group, x => { UP.group = x; render(); }),
    el('a', { class: 'btn', href: '/api/export/uptime.xlsx' + xq }, 'Xuất Excel'), el('a', { class: 'btn', href: '/api/export/uptime.csv' + xq }, 'Xuất CSV')));
  const one = UP.per === 'day';
  const rows = r.machines.map(m => ({ m, st: upStats(m.s, r.nowMs) })).sort((a, b) => b.st.tot - a.st.tot).map(({ m, st }) => {
    const ss = one ? st.ds[0].ss : [], lt = ss[ss.length - 1];
    return el('tr', { onclick: () => { route.tab = 'up'; route.view = 'detail'; route.id = m.id; renderNav(); render(); scrollTo(0, 0); } },
      el('td', {}, el('div', { style: 'font-weight:600' }, m.name), el('div', { style: 'font-size:11.5px;color:var(--faint)' }, m.group || t('Chưa phân nhóm'))),
      one ? [el('td', { style: 'width:42%;min-width:220px' }, upStrip(ss)), el('td', { class: 'mono' }, ss.length ? upClock(ss[0][0]) : '—'), el('td', {}, !lt ? '—' : lt[2] ? pill('ok', 'Đang bật') : el('span', { class: 'mono' }, upClock(lt[1]))), el('td', { class: 'r mono' }, ss.length)]
        : [el('td', { class: 'r mono' }, st.used.length), el('td', { class: 'r mono' }, st.used.length ? upDur(st.tot / st.used.length) : '—'), el('td', { class: 'mono' }, upAvg(st.firsts)), el('td', { class: st.lasts.length ? 'mono' : '' }, upAvgOff(st))],
      el('td', { class: 'r mono', style: 'font-weight:600' }, upDur(st.tot)));
  });
  const heads = one ? ['Máy', 'Các khoảng giờ bật (0h – 24h)', 'Bật lúc', 'Tắt lúc', { t: 'Số lần bật', cls: 'r' }, { t: 'Tổng giờ bật', cls: 'r' }]
    : ['Máy', { t: 'Số ngày bật', cls: 'r' }, { t: 'Trung bình mỗi ngày', cls: 'r' }, 'Bật trung bình lúc', 'Tắt trung bình lúc', { t: 'Tổng giờ bật', cls: 'r' }];
  v.append(el('div', { style: 'margin-top:12px' }, card('Thời gian hoạt động của các máy', 'bấm một máy để xem chi tiết', table(heads, rows, 'Không có máy nào'))));
};
/* ---------- Máy in & máy photo ---------- */
// Bộ đếm máy in trả về là TỔNG từ đầu đời, nên cột "đã in (kỳ)" là hiệu hai mốc server tự ghi mỗi ngày.
// Ngày nào máy tắt thì không có mốc: chỗ đó hiện dấu gạch chứ KHÔNG hiện 0 — không đo được và in 0 bản
// là hai chuyện khác nhau.
const PRN = { chon: new Set(), ky: '', from: '', to: '', q: '', hang: '', nhom: '', gop: 'ngay', sx: '', nguoc: false };
const prnISO = d => { const z = new Date(d.getTime() - d.getTimezoneOffset() * 6e4); return z.toISOString().slice(0, 10); };
const prnKy = k => {
  const n = new Date();
  let f = n;
  if (k === 'tuan') f = new Date(n.getTime() - ((n.getDay() + 6) % 7) * 864e5);
  else if (k === 'thang') f = new Date(n.getFullYear(), n.getMonth(), 1);
  else if (k === 'nam') f = new Date(n.getFullYear(), 0, 1);
  return [prnISO(f), prnISO(n)];
};
const prnSo = n => (n || 0).toLocaleString('vi');
const prnNhom = list => [...new Set([...(groups || []), ...list.flatMap(p => p.groups || [])])].sort();
// Hãng lấy từ chữ đầu của model: "Brother HL-L2360D series" → "Brother". Đủ để lọc, khỏi cần bảng hãng.
const prnHang = m => (m || '').trim().split(/\s+/)[0] || '';
// Trống còn in được bao nhiêu bản. Chỉ máy nào báo đơn vị "số bản" mới có (Brother); máy chỉ báo phần
// trăm thì để trống, KHÔNG quy phần trăm ra số bản vì mỗi máy một định mức.
const prnConMau = n => n < 500 ? 'var(--crit)' : n < 2000 ? 'var(--warn)' : 'var(--good)';
const prnCon = p => p.conBan >= 0
  ? el('span', { style: 'color:' + prnConMau(p.conBan) + ';font-weight:600' }, prnSo(p.conBan))
  : el('span', { style: 'color:var(--faint)', title: t('Máy này chỉ báo phần trăm, không báo số bản còn in được') }, '—');

// Mực: máy nào báo phần trăm thì vẽ thanh, máy nào chỉ nói "còn dùng được" thì ghi chữ. Brother không
// báo phần trăm mực, nên ép nó thành số là bịa.
const prnMuc = p => {
  const ss = p.supplies || [];
  if (!ss.length) return el('span', { style: 'color:var(--faint)' }, '—');
  return el('div', { style: 'display:flex;flex-direction:column;gap:4px' }, ss.map(s => {
    const mau = s.percent < 0 ? 'var(--muted)' : s.percent < 20 ? 'var(--crit)' : s.percent < 40 ? 'var(--warn)' : 'var(--good)';
    return el('div', { style: 'display:flex;align-items:center;gap:7px;font-size:11.5px' },
      el('span', { style: 'min-width:96px;color:var(--muted)' }, s.name),
      s.percent >= 0 ? el('span', { style: 'width:54px;height:6px;border-radius:999px;background:var(--surface-3);overflow:hidden;flex:none' },
        el('i', { style: 'display:block;height:100%;border-radius:999px;width:' + s.percent + '%;background:' + mau })) : null,
      el('span', { style: 'color:' + mau, title: s.note || '' }, s.percent >= 0 ? s.percent + '%' : t(s.note || '')),
      s.conBan >= 0 ? el('span', { style: 'color:var(--faint)' }, t('còn {0} bản', prnSo(s.conBan))) : null);
  }));
};
// Máy đang làm gì. Trạng thái chuẩn SNMP chỉ biết rảnh / đang in — tên việc thật (photo, scan) suy ra
// từ bộ đếm nào vừa tăng, nên máy không có bộ đếm riêng (Brother) vẫn chỉ ra "Đang in".
const prnLamGi = p => p.prStatus === 'Đang in' ? t('Đang {0}', t(p.lam || 'in'))
  : p.lam ? t('Vừa {0} xong', t(p.lam))
  : p.prStatus || t('Đang hoạt động');

// Lỗi KHÔNG được nuốt mất trạng thái: máy hết giấy vẫn có thể đang photo dở, mà người trực cần thấy
// cả hai. Hai viên xếp chồng trong cùng một ô.
const prnTT = p => !p.done ? pill('', 'Chưa kiểm')
  : !p.up ? pill('crit', 'Mất kết nối')
  : p.counter < 0 ? pill('warn', 'Không hỏi được SNMP')
  : el('div', { style: 'display:flex;flex-direction:column;gap:4px;align-items:flex-start' },
    pill(p.prStatus === 'Đang in' || p.lam ? 'info' : 'ok', prnLamGi(p)),
    (p.prAlerts || []).length ? pill('warn', p.prAlerts.join('; ')) : null);

// Biểu đồ cột kèm nhãn dưới chân. Cột chặn 56px để một kỳ duy nhất không kéo rộng thành cục màu.
const prnBieuDo = cot => {
  if (!cot.length) return el('div', { class: 'empty' }, t('Chưa kỳ nào đo được bộ đếm trong khoảng này'));
  const max = Math.max(1, ...cot.map(c => c.ban));
  return el('div', { style: 'display:flex;align-items:flex-end;gap:6px;height:186px;padding-top:8px;overflow-x:auto' }, cot.map(c =>
    el('div', { style: 'flex:1;min-width:26px;max-width:56px;display:flex;flex-direction:column;align-items:center;gap:4px;height:100%;justify-content:flex-end' },
      el('span', { style: 'font-size:10.5px;color:var(--muted);white-space:nowrap' }, prnSo(c.ban)),
      el('div', { title: c.ngay + ': ' + prnSo(c.ban) + ' ' + t('bản'),
        style: 'width:100%;border-radius:4px 4px 0 0;background:var(--accent);height:' + Math.max(2, Math.round(c.ban / max * 100)) + '%' }),
      el('span', { style: 'font-size:10.5px;color:var(--faint);white-space:nowrap' }, c.nhan || c.ngay))));
};

// Hình máy in vẽ sẵn, dùng khi model chưa ai tải ảnh thật lên.
const svgMayIn = px => '<svg width="' + px + '" height="' + px + '" viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 18V7h20v11"/><rect x="6" y="18" width="36" height="15" rx="2"/><path d="M14 27h20v14H14z" fill="var(--surface)"/><path d="M18 32h12M18 36h8"/><circle cx="36" cy="23" r="1.6" fill="currentColor" stroke="none"/></svg>';

// Ô đầu bảng: ảnh model thay cho ô tick. Bấm vào là chọn / bỏ chọn — ảnh phải gánh luôn việc của ô
// tick, không thì mất cách lọc thống kê theo máy.
const prnOTick = (p, on) => {
  const b = el('button', { class: 'prn-pick' + (on ? ' on' : ''), 'aria-pressed': on ? 'true' : 'false',
    title: t(on ? 'Bỏ chọn máy này' : 'Chọn máy này để lọc thống kê'), 'aria-label': t('Chọn {0}', p.name),
    onclick: () => { on ? PRN.chon.delete(p.id) : PRN.chon.add(p.id); render(); } });
  if (p.mav > 0) b.append(el('img', { src: '/api/avatar/p/' + p.mid + '?v=' + p.mav, alt: '' }));
  else b.innerHTML = svgMayIn(34);
  return b;
};

// Ô ảnh bên phải khung chi tiết. Ảnh lưu theo MODEL chứ không theo từng máy: tải một lần là cả chục
// máy cùng model đều có ảnh. Chưa ai tải thì vẽ hình máy in cho cân khung.
const prnAnh = d => {
  const khung = el('div', { style: 'width:150px;height:150px;display:flex;align-items:center;justify-content:center;color:var(--faint);line-height:0' });
  const ve = mav => {
    if (mav > 0) {
      const im = el('img', { src: '/api/avatar/p/' + d.mid + '?v=' + mav, alt: '', title: t('Bấm để xem lớn'),
        style: 'max-width:100%;max-height:100%;border-radius:8px;cursor:zoom-in', onclick: () => xemAnh('/api/avatar/p/' + d.mid + '?v=' + mav, d.model || '') });
      khung.replaceChildren(im);
    } else {
      khung.innerHTML = svgMayIn(118);
    }
  };
  ve(d.mav || 0);
  const o = el('div', { style: 'width:190px;flex:none;display:flex;flex-direction:column;align-items:center;gap:8px;padding:12px;border:1px solid var(--border);border-radius:10px;background:var(--surface)' },
    khung, el('div', { style: 'font-size:12px;color:var(--muted);text-align:center;word-break:break-word' }, d.model || t('Chưa đọc được model')));
  if (isSuper() && d.mid) o.append(el('button', { class: 'btn', style: 'font-size:12px;padding:3px 10px',
    title: t('Ảnh dùng chung cho mọi máy cùng model này'),
    onclick: () => pickImage(async b => {
      try {
        const r = await fetch('/api/avatar/p/' + d.mid, { method: 'POST', headers: { 'X-MAM': '1' }, body: b });
        const j = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(j.error || 'Lỗi');
        ve(j.av); toast(t('Đã đổi ảnh model'));
      } catch (e) { fail(e); }
    }) }, d.mav ? 'Đổi ảnh' : 'Tải ảnh lên'));
  return o;
};

// Gửi một trang thử thật vào cổng in 9100. Tốn một tờ giấy nên phải hỏi trước; máy in NHÃN (SATO,
// Zebra…) nói ngôn ngữ riêng, gửi chữ thường vào là nó nhả ra mấy con tem rác — nói rõ trong lời hỏi.
function prnInThu(d) {
  confirmBox(t('In thử máy này?'), t('MAM sẽ gửi một trang chữ thật vào {0}. Máy in nhãn (SATO, Zebra…) dùng ngôn ngữ riêng nên có thể nhả ra tem rác.', d.ip), t('In thử'), false, async () => {
    try { await api('POST', '/api/printers/' + d.id + '/test', {}); toast(t('Đã gửi trang thử — ra kiểm máy in xem có giấy chưa')); } catch (e) { fail(e); }
  });
}

// Lịch sử lỗi của một máy in. Chỉ ghi từ lúc nâng lên 1.1.134, trước đó MAM không lưu lỗi máy in.
// Bộ đếm chia theo việc. Chuẩn SNMP chỉ có một con số tổng; mấy máy photo Ricoh phơi thêm bảng riêng
// nên mới tách được in / photo / scan / fax. Máy không nói thì ẩn hẳn phần này, đừng vẽ bảng toàn dấu —.
const PRNVIEC = [['in', 'In qua mạng'], ['photo', 'Photo tại máy'], ['scan', 'Scan'], ['fax', 'Fax']];
const prnViec = d => {
  const v = d.viec;
  if (!v) return null;
  const co = PRNVIEC.filter(([k]) => v[k] >= 0);
  if (!co.length) return null;
  return el('div', { style: 'margin-top:12px' },
    el('div', { style: 'font-weight:600;margin-bottom:6px' }, t('Chia theo việc')),
    el('div', { style: 'display:flex;gap:8px;flex-wrap:wrap' }, co.map(([k, nhan]) =>
      el('div', { style: 'flex:1;min-width:92px;padding:8px 10px;border:1px solid var(--border);border-radius:8px' },
        el('div', { style: 'font-size:11.5px;color:var(--muted)' }, t(nhan)),
        el('div', { style: 'font-size:15px;font-weight:600' }, prnSo(v[k]))))));
};

function prnLichSuLoi(id) {
  const o = el('div', { style: 'margin-top:14px' }, el('div', { style: 'font-weight:600;margin-bottom:4px' }, t('Lịch sử lỗi và thay mực, thay trống')),
    el('div', { class: 'empty' }, t('Đang đọc…')));
  api('GET', '/api/printers/' + id + '/loi').then(r => {
    const l = r.log || [];
    o.replaceChildren(el('div', { style: 'font-weight:600;margin-bottom:4px' }, t('Lịch sử lỗi và thay mực, thay trống')),
      l.length ? table([{ t: 'Lúc', cls: '' }, 'Việc'], l.map(e => el('tr', {},
        el('td', { class: 'mono', style: 'white-space:nowrap' }, fmtDT(e.at)),
        el('td', {}, (e.thay || []).length
          ? el('div', { style: 'display:flex;gap:6px;flex-wrap:wrap' }, e.thay.map(a => pill('ok', t('Đã thay {0}', a))))
          : (e.loi || []).length
          ? el('div', { style: 'display:flex;gap:6px;flex-wrap:wrap' }, e.loi.map(a => pill(a.indexOf('Nặng') === 0 ? 'crit' : 'warn', a)))
          : el('span', { style: 'color:var(--good)' }, t('Hết lỗi'))))), '')
        : el('div', { class: 'empty' }, t('Chưa ghi được lần đổi lỗi nào — MAM chỉ ghi từ lúc nâng bản này.')));
  }).catch(() => o.replaceChildren(el('div', { class: 'empty' }, t('Không đọc được lịch sử lỗi'))));
  return o;
}

// Chi tiết một máy in: số liệu máy đó, mực, lỗi và biểu đồ riêng của nó trong khoảng đang xem.
async function prnChiTiet(p, list) {
  const than = el('div', {}, el('div', { class: 'empty' }, t('Đang đọc…')));
  modal(p.name, than, [{ label: t('Đóng'), on: c => c() }], true);
  let r;
  try {
    r = await api('GET', '/api/printers?from=' + PRN.from + '&to=' + PRN.to + '&gop=' + PRN.gop + '&ids=' + encodeURIComponent(p.id));
  } catch (e) { than.replaceChildren(el('div', { class: 'empty' }, t('Không đọc được'))); return; }
  const d = (r.list || []).find(x => x.id === p.id) || p;
  const dong = (nhan, giatri) => el('div', { style: 'display:flex;gap:10px;padding:5px 0;border-bottom:1px solid var(--border)' },
    el('span', { style: 'min-width:150px;color:var(--muted);font-size:12.5px' }, t(nhan)), el('span', { style: 'font-size:12.5px' }, giatri));
  // replaceChildren KHÔNG bỏ qua null như el(), để lọt là nó in ra chữ 'null' giữa trang
  than.replaceChildren(...[
    el('div', { style: 'display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin-bottom:10px' }, prnTT(d),
      isSuper() ? el('button', { class: 'btn', onclick: () => devAsk(d, prnNhom(list)) }, t('Đổi tên, nhóm, IP')) : null,
      canWrite() ? el('button', { class: 'btn', title: t('Gửi một trang thử thật vào cổng in của máy'), onclick: () => prnInThu(d) }, t('In thử')) : null),
    el('div', { style: 'display:flex;gap:14px;align-items:flex-start;flex-wrap:wrap' },
      el('div', { style: 'flex:1;min-width:280px' },
        dong('Model', d.model || '—'),
        dong('Số sê-ri', d.serial || '—'),
        dong('Tên máy tự đặt', d.prName || '—'),
        dong('Chỗ đặt máy khai trong máy in', d.prWhere || '—'),
        dong('Địa chỉ IP', d.ip),
        dong('Nhóm', (d.groups || []).join(', ') || t('Chưa phân nhóm')),
        dong('Bộ đếm từ đầu đời máy', d.counter >= 0 ? prnSo(d.counter) + ' ' + t('bản') : t('chưa đọc được')),
        dong('Đã in trong khoảng đang xem', d.kyNgay ? prnSo(d.kyBan) + ' ' + t('bản') : '—'),
        dong('Còn in được', d.conBan >= 0 ? el('span', { style: 'color:' + prnConMau(d.conBan) + ';font-weight:600' }, prnSo(d.conBan) + ' ' + t('bản')) : t('máy không báo'))),
      prnAnh(d)),
    prnViec(d),
    el('div', { style: 'margin-top:12px' }, el('div', { style: 'font-weight:600;margin-bottom:6px' }, t('Mực và trống')), prnMuc(d)),
    (d.prAlerts || []).length ? el('div', { style: 'margin-top:12px' }, el('div', { style: 'font-weight:600;margin-bottom:6px' }, t('Lỗi máy đang báo')),
      el('div', { style: 'display:flex;gap:6px;flex-wrap:wrap' }, d.prAlerts.map(a => pill(a.indexOf('Nặng') === 0 ? 'crit' : 'warn', a)))) : null,
    d.prLoi ? el('div', { style: 'margin-top:12px;color:var(--warn);font-size:12.5px' }, d.prLoi) : null,
    prnLichSuLoi(d.id),
    el('div', { style: 'margin-top:14px' }, el('div', { style: 'font-weight:600;margin-bottom:4px' }, t('Số bản đã in của riêng máy này')),
      el('div', { style: 'font-size:12px;color:var(--muted);margin-bottom:4px' }, r.from + ' → ' + r.to), prnBieuDo(r.cot || []))].filter(Boolean));
}

// Xếp mấy máy đang chọn vào một bộ phận. Không có cái này thì ô lọc bộ phận vô dụng: 39 máy mà phải
// mở từng cái ra sửa tay.
function prnXepNhom(list) {
  const cu = prnNhom(list);
  const o = input('', 'text', PRN.nhom || '');
  o.setAttribute('list', 'prnnhomds');
  const ds = el('datalist', { id: 'prnnhomds' }, cu.map(g => el('option', { value: g })));
  const them = el('input', { type: 'checkbox' });
  const than = el('div', {},
    el('div', { style: 'font-size:12.5px;color:var(--muted);margin-bottom:8px' }, t('{0} máy đang chọn.', PRN.chon.size)),
    field('Tên bộ phận', el('span', {}, o, ds), t('Gõ tên mới hoặc chọn bộ phận đã có. Để trống = bỏ khỏi mọi bộ phận.')),
    el('label', { class: 'chk', style: 'display:flex;align-items:center;gap:8px;margin-top:8px;font-size:12.5px' }, them,
      el('span', {}, t('Giữ cả bộ phận cũ (thêm vào chứ không thay)'))));
  const close = modal(t('Xếp vào bộ phận'), than, [{ label: 'Huỷ', on: c => c() }, { label: 'Xếp', cls: 'primary', on: async c => {
    try {
      await api('POST', '/api/devices/bulk', { ids: [...PRN.chon], action: 'group', groups: o.value.split(',').map(x => x.trim()).filter(Boolean), them: them.checked });
      c(); toast(t('Đã xếp {0} máy', PRN.chon.size)); render();
    } catch (e) { fail(e); }
  } }]);
  return close;
}

// Sắp xếp bảng máy in: mỗi cột một cách lấy khoá. Số âm nghĩa là máy không nói được con số đó, nên
// luôn bị đẩy xuống cuối — sắp tăng dần mà để mấy máy chưa đo được chen lên đầu thì bảng vô dụng.
const PRNSX = {
  name: p => p.name || '',
  model: p => p.model || '',
  // IP phải so theo số từng nhóm, không thì 172.20.9.5 lại đứng sau 172.20.40.1
  ip: p => (p.ip || '').split('.').map(x => String(parseInt(x, 10) || 0).padStart(3, '0')).join('.'),
  counter: p => p.counter,
  kyBan: p => p.kyNgay ? p.kyBan : -1,
  conBan: p => p.conBan,
  // Máy nhiều hộp mực thì tính hộp thấp nhất — cái sắp hết mới là cái phải đi thay
  muc: p => { const ss = (p.supplies || []).filter(x => x.percent >= 0); return ss.length ? Math.min(...ss.map(x => x.percent)) : -1; },
  // Tăng dần = tệ trước: mất kết nối, đang lỗi, chưa đo được, đang chạy, rảnh
  tt: p => p.done && !p.up ? 0 : (p.prAlerts || []).length ? 1 : !p.done || p.counter < 0 ? 2 : (p.prStatus === 'Đang in' || p.lam) ? 3 : 4,
};
const prnSapXep = ds => {
  const lay = PRNSX[PRN.sx];
  if (!lay) return ds;
  const chieu = PRN.nguoc ? -1 : 1;
  return ds.slice().sort((a, b) => {
    const x = lay(a), y = lay(b);
    if (typeof x === 'number') return ((x < 0) - (y < 0)) || (x - y) * chieu;
    return x.localeCompare(y, 'vi') * chieu;
  });
};
// Tiêu đề bấm được: bấm cột khác thì sắp theo cột đó, bấm lại cột đang sắp thì đảo chiều. Dùng nút chứ
// không phải chữ trơn để bàn phím cũng bấm được.
const prnTh = (k, nhan, cls) => ({ cls: cls || '', t: el('button', { class: 'thsx', title: 'Bấm để sắp xếp theo cột này',
  onclick: () => { if (PRN.sx === k) PRN.nguoc = !PRN.nguoc; else { PRN.sx = k; PRN.nguoc = false; } render(); } },
  nhan, PRN.sx === k ? (PRN.nguoc ? ' \u25BC' : ' \u25B2') : null) });

/* ---------- Máy in nhiều nhất ---------- */
// Xếp theo SỐ BẢN IN RA TRONG KỲ (hiệu bộ đếm đầu kỳ và cuối kỳ), không phải bộ đếm từ đầu đời máy —
// máy mua lâu năm lúc nào cũng có bộ đếm to, xếp theo nó thì bảng đứng yên quanh năm.
const TOP = { ky: 'thang', from: '', to: '', nhom: '', hang: '', het: false };
const TOPSO = 10; // hiện bấy nhiêu máy, còn lại giấu sau một nút: 37 dòng thanh ngang thì rối mắt

// So với kỳ trước. Kỳ trước không có số thì đừng vẽ phần trăm — chia cho 0 ra vô nghĩa.
const topBD = (ban, truoc) => {
  if (!truoc) return { txt: '—', mau: 'var(--faint)' };
  const p = Math.round((ban - truoc) / truoc * 100);
  return { txt: (p > 0 ? '+' : '') + p + '%', mau: p > 0 ? 'var(--accent)' : p < 0 ? 'var(--warn)' : 'var(--muted)' };
};

// Đường diễn biến nhỏ. Chỉ cho thấy máy đang in nhiều lên hay ít đi, không ai đọc giá trị từng điểm.
// Dùng html: được vì mọi thứ nhét vào đây đều đã qua Number rồi toFixed, không còn chữ của server.
const topXu = (xu, mau) => {
  const v = (xu || []).map(x => Number(x) || 0);
  if (v.length < 2) return el('span', {});
  const lo = Math.min(...v), hi = Math.max(...v), W = 76, H = 22;
  const pts = v.map((x, i) => (i * W / (v.length - 1)).toFixed(1) + ','
    + (hi === lo ? H / 2 : H - 2 - (x - lo) / (hi - lo) * (H - 4)).toFixed(1)).join(' ');
  return el('span', { class: 'tpxu', html: '<svg viewBox="0 0 ' + W + ' ' + H + '" width="' + W
    + '" height="' + H + '" fill="none"><polyline points="' + pts + '" stroke="' + mau
    + '" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round"/></svg>' });
};

VIEWS.prntop = async v => {
  if (!TOP.to) [TOP.from, TOP.to] = prnKy(TOP.ky || 'thang');
  const r = await api('GET', '/api/printers?xu=1&from=' + TOP.from + '&to=' + TOP.to);
  const hangs = [...new Set(r.list.map(p => prnHang(p.model)).filter(Boolean))].sort();
  if (TOP.hang && !hangs.includes(TOP.hang)) TOP.hang = '';
  const list = r.list.filter(p => (!TOP.nhom || (p.groups || []).includes(TOP.nhom))
    && (!TOP.hang || prnHang(p.model) === TOP.hang));
  // Máy cả kỳ không đo được bộ đếm lần nào (tắt suốt, hoặc mới khai) thì không lên bảng: số 0 của nó
  // không phải "không in", mà là "không biết".
  const co = list.filter(p => p.kyNgay && p.kyBan > 0).sort((a, b) => b.kyBan - a.kyBan);
  const tong = co.reduce((x, p) => x + p.kyBan, 0);
  const ngay = Math.max(1, Math.round((pdate(TOP.to) - pdate(TOP.from)) / 864e5) + 1);
  const dau = co[0];
  const hien = TOP.het ? co : co.slice(0, TOPSO);

  v.append(el('div', { class: 'kpis' },
    kpi(t('Tổng số bản đã in'), 'var(--accent)', prnSo(tong),
      co.length ? t('{0} máy có in trong kỳ', co.length) : t('chưa máy nào đo được bộ đếm')),
    kpi(t('Máy in nhiều nhất'), 'var(--good)', dau ? prnSo(dau.kyBan) : '—', dau ? dau.name : ''),
    kpi(t('Trung bình mỗi máy'), 'var(--warn)', co.length ? prnSo(Math.round(tong / co.length)) : '—', t('tính trên máy có in')),
    kpi(t('Trung bình mỗi ngày'), 'var(--muted)', prnSo(Math.round(tong / ngay)), t('cả công ty'))));

  v.append(el('div', { class: 'filters', style: 'margin-top:12px' },
    el('div', { class: 'seg' }, [['ngay', 'Hôm nay'], ['tuan', 'Tuần này'], ['thang', 'Tháng này'], ['nam', 'Năm nay']].map(([k, l]) =>
      el('button', { class: TOP.ky === k ? 'on' : '', onclick: () => { TOP.ky = k; [TOP.from, TOP.to] = prnKy(k); render(); } }, l))),
    rangePicker(TOP.from, TOP.to, (a, b) => { TOP.ky = ''; TOP.from = a; TOP.to = b; render(); }, { clearable: false }),
    select([['', t('Tất cả các hãng')]].concat(hangs.map(h => [h, h])), TOP.hang, x => { TOP.hang = x; render(); }),
    select([['', t('Tất cả bộ phận')]].concat(prnNhom(r.list).map(g => [g, g])), TOP.nhom, x => { TOP.nhom = x; render(); })));

  const dong = (p, i) => {
    const rong = dau && dau.kyBan ? Math.max(2, p.kyBan / dau.kyBan * 100) : 0;
    const bd = topBD(p.kyBan, p.banTruoc);
    return el('div', { class: 'tprow' },
      el('span', { class: 'tpno' + (i === 0 ? ' dau' : '') }, String(i + 1)),
      el('div', { style: 'min-width:0' },
        el('button', { class: 'lnk', style: 'font-size:12.5px', onclick: () => prnChiTiet(p, r.list) }, p.name),
        el('div', { class: 'tpphu' }, ((p.groups || []).join(', ') || t('Chưa phân nhóm')) + ' · ' + (p.model || '—'))),
      el('div', { class: 'tbar' }, el('i', { style: 'width:' + rong + '%' })),
      el('span', { class: 'mono tpso' }, prnSo(p.kyBan)),
      el('span', { class: 'mono tppc' }, (tong ? Math.round(p.kyBan / tong * 1000) / 10 : 0) + '%'),
      topXu(p.xu, bd.mau),
      el('span', { class: 'mono tpbd', style: 'color:' + bd.mau }, bd.txt));
  };

  v.append(el('div', { style: 'margin-top:12px' }, card('Số bản đã in theo máy',
    (TOP.hang ? TOP.hang + ' · ' : '') + (TOP.nhom ? TOP.nhom + ' · ' : '') + r.from + ' → ' + r.to,
    el('div', {},
    co.length ? el('div', { style: 'display:flex;flex-direction:column;gap:10px' },
      el('div', { class: 'tprow tphead' }, el('span', {}), el('span', {}, 'Máy'), el('span', {}, 'Số bản in ra trong kỳ'),
        el('span', { class: 'tpso' }, 'Số bản'), el('span', { class: 'tppc' }, '% tổng'), el('span', {}, 'Diễn biến'),
        el('span', { class: 'tpbd' }, 'So kỳ trước')),
      ...hien.map(dong),
      co.length > TOPSO ? el('div', {}, el('button', { class: 'btn', onclick: () => { TOP.het = !TOP.het; render(); } },
        TOP.het ? t('Rút gọn') : t('Hiện tất cả {0} máy', co.length))) : null)
      : el('div', { class: 'empty' }, 'Chưa máy nào đo được bộ đếm trong khoảng này — máy tắt suốt, hoặc mới khai.'),
    el('div', { style: 'margin-top:12px;font-size:12px;color:var(--faint)' },
      'Số bản in ra trong kỳ là hiệu bộ đếm đầu kỳ và cuối kỳ, không phải bộ đếm từ đầu đời máy. Đường nhỏ là diễn biến trong chính khoảng đang xem; cột cuối so với khoảng dài y hệt ngay trước đó.')))));

  v.append(el('div', { style: 'margin-top:12px' }, card('Chi tiết từng máy', 'bấm tên máy để xem chi tiết và đổi tên',
    table(['Máy', 'Model', 'IP', { t: 'Số bản', cls: 'r' }, { t: '% tổng', cls: 'r' }, { t: 'TB/ngày', cls: 'r' }, 'Tình trạng'],
      hien.map(p => el('tr', {},
        el('td', {}, el('button', { class: 'lnk', onclick: () => prnChiTiet(p, r.list) }, p.name),
          el('div', { style: 'font-size:11px;color:var(--faint)' }, (p.groups || []).join(', ') || t('Chưa phân nhóm'))),
        el('td', {}, p.model || '—'),
        el('td', { class: 'mono' }, p.ip),
        el('td', { class: 'r mono', style: 'font-weight:600' }, prnSo(p.kyBan)),
        el('td', { class: 'r mono' }, (tong ? Math.round(p.kyBan / tong * 1000) / 10 : 0) + '%'),
        el('td', { class: 'r mono' }, prnSo(Math.round(p.kyBan / ngay))),
        el('td', {}, prnTT(p)))),
      'Chưa có máy nào'))));
};

VIEWS.printers = async v => {
  if (!PRN.to) { PRN.ky = 'thang'; [PRN.from, PRN.to] = prnKy('thang'); }
  const ids = [...PRN.chon];
  const [r, qua] = await Promise.all([api('GET', '/api/printers?from=' + PRN.from + '&to=' + PRN.to + '&gop=' + PRN.gop + (ids.length ? '&ids=' + encodeURIComponent(ids.join(',')) : '')
      + (PRN.nhom ? '&group=' + encodeURIComponent(PRN.nhom) : '')
      + (PRN.hang ? '&hang=' + encodeURIComponent(PRN.hang) : '')),
    api('GET', '/api/printers/qua?from=' + PRN.from + '&to=' + PRN.to)]);
  const list = r.list;
  ids.forEach(id => { if (!list.some(p => p.id === id)) PRN.chon.delete(id); }); // máy đã bị xóa thì bỏ khỏi danh sách chọn
  const hangs = [...new Set(list.map(p => prnHang(p.model)).filter(Boolean))].sort();
  if (PRN.hang && !hangs.includes(PRN.hang)) PRN.hang = '';
  const hien = list.filter(p => (!PRN.hang || prnHang(p.model) === PRN.hang)
    && (!PRN.nhom || (p.groups || []).includes(PRN.nhom))
    && hit(PRN.q, p.name, p.model, p.ip, p.serial, p.prName, (p.groups || []).join(' ')));
  const nLoi = list.filter(p => (p.prAlerts || []).length).length;
  const sapHet = list.filter(p => p.conBan >= 0 && p.conBan < 2000).length;

  v.append(el('div', { class: 'kpis' },
    kpi(t('Tổng máy in'), 'var(--accent)', String(list.length), t('cả máy in và máy photo')),
    kpi(t('Đang hoạt động'), 'var(--good)', String(list.filter(p => p.done && p.up).length), ''),
    kpi(t('Đang có lỗi'), 'var(--crit)', String(nLoi), t('máy tự báo lỗi hoặc sắp hết mực')),
    kpi(t('Sắp hết trống'), 'var(--warn)', String(sapHet), t('máy còn dưới 2.000 bản'))));

  const xq = '?from=' + PRN.from + '&to=' + PRN.to;
  const lai = el('button', { class: 'btn', onclick: async () => {
    lai.disabled = true; lai.textContent = t('Đang kiểm…');
    try { await api('POST', '/api/devices/check'); toast(t('Đã kiểm lại')); render(); } catch (e) { fail(e); lai.disabled = false; lai.textContent = t('Kiểm lại tất cả'); }
  } }, 'Kiểm lại tất cả');
  v.append(el('div', { class: 'filters', style: 'margin-top:12px' },
    el('div', { class: 'seg' }, [['ngay', 'Hôm nay'], ['tuan', 'Tuần này'], ['thang', 'Tháng này'], ['nam', 'Năm nay']].map(([k, l]) =>
      el('button', { class: PRN.ky === k ? 'on' : '', onclick: () => { PRN.ky = k; [PRN.from, PRN.to] = prnKy(k); render(); } }, l))),
    rangePicker(PRN.from, PRN.to, (f, tt) => { PRN.ky = ''; PRN.from = f; PRN.to = tt; render(); }, { clearable: false }),
    el('div', { style: 'flex:1' }),
    isSuper() ? el('button', { class: 'btn primary', title: t('Dò cả mạng công ty tìm máy in, máy photo chưa khai'), onclick: () => devScan(prnNhom(list), true) }, 'Quét tìm máy in') : null,
    canWrite() ? lai : null,
    el('a', { class: 'btn', href: '/api/export/printers.xlsx' + xq }, 'Xuất Excel'),
    el('a', { class: 'btn', href: '/api/export/printers.csv' + xq }, 'Xuất CSV')));

  const het = hien.length > 0 && hien.every(p => PRN.chon.has(p.id));
  v.append(el('div', { class: 'filters', style: 'margin-top:10px' },
    searchBox('prnq', PRN.q, x => PRN.q = x, t('Tìm tên máy, model, IP, số sê-ri…')),
    select([['', t('Tất cả các hãng') + ' (' + list.length + ')']].concat(hangs.map(h => [h, h + ' (' + list.filter(p => prnHang(p.model) === h).length + ')'])), PRN.hang, x => { PRN.hang = x; render(); }),
    select([['', t('Tất cả bộ phận')]].concat(prnNhom(list).map(g => [g, g + ' (' + list.filter(p => (p.groups || []).includes(g)).length + ')'])), PRN.nhom, x => { PRN.nhom = x; render(); }),
    el('button', { class: 'btn', onclick: () => { if (het) hien.forEach(p => PRN.chon.delete(p.id)); else hien.forEach(p => PRN.chon.add(p.id)); render(); } }, het ? 'Bỏ chọn tất cả' : 'Chọn tất cả'),
    isSuper() && PRN.chon.size ? el('button', { class: 'btn', title: t('Xếp mấy máy đang chọn vào một bộ phận'), onclick: () => prnXepNhom(list) }, 'Xếp vào bộ phận') : null,
    el('span', { style: 'font-size:12.5px;color:var(--muted)' }, PRN.chon.size
      ? t('Đang chọn {0} máy — thống kê bên dưới chỉ tính mấy máy này.', PRN.chon.size)
      : t('Chưa chọn máy nào — tick vào máy để lọc thống kê theo máy đó.'))));

  const rows = prnSapXep(hien).map(p => {
    const on = PRN.chon.has(p.id);
    return el('tr', { style: on ? 'background:var(--surface-2)' : '' },
      el('td', {}, prnOTick(p, on)),
      el('td', {}, el('button', { class: 'lnk', title: t('Xem chi tiết máy in này'), onclick: () => prnChiTiet(p, list) }, p.name),
        el('div', { style: 'font-size:11.5px;color:var(--faint)' }, (p.groups || []).join(', ') || t('Chưa phân nhóm'))),
      el('td', {}, p.model || '—', p.serial ? el('div', { style: 'font-size:11.5px;color:var(--faint)' }, p.serial) : null),
      el('td', { class: 'mono' }, p.ip),
      el('td', { class: 'r mono' }, p.counter >= 0 ? prnSo(p.counter) : el('span', { style: 'color:var(--faint)' }, t('chưa đọc được'))),
      el('td', { class: 'r mono', style: 'font-weight:600' }, p.kyNgay
        ? prnSo(p.kyBan)
        : el('span', { style: 'color:var(--faint)', title: t('Không ngày nào trong khoảng này đo được bộ đếm (máy tắt, hoặc chưa theo dõi)') }, '—')),
      el('td', { class: 'r mono' }, prnCon(p)),
      el('td', {}, prnMuc(p)),
      el('td', {}, prnTT(p)));
  });
  v.append(el('div', { style: 'margin-top:10px' }, card('Máy in & máy photo',
    'bộ đếm là tổng số bản từ đầu đời máy; bấm tên máy in để xem chi tiết và đổi tên',
    table([{ t: ' ', cls: '' }, prnTh('name', 'Máy'), prnTh('model', 'Model'), prnTh('ip', 'IP'), prnTh('counter', 'Bộ đếm', 'r'),
      prnTh('kyBan', 'Đã in (kỳ)', 'r'), prnTh('conBan', 'Còn in được', 'r'), prnTh('muc', 'Mực'), prnTh('tt', 'Tình trạng')], rows,
      'Chưa có máy in nào — bấm Quét tìm máy in ở trên, hoặc bỏ bớt ô tìm kiếm nếu đang lọc.'))));

  v.append(el('div', { style: 'margin-top:12px' }, card('Số bản đã in',
    (PRN.chon.size ? t('{0} máy đang chọn', PRN.chon.size) : PRN.nhom ? t('bộ phận {0}', PRN.nhom) : t('tất cả máy in'))
    + (PRN.hang ? ' · ' + t('hãng {0}', PRN.hang) : '') + ' · ' + r.from + ' → ' + r.to,
    prnBieuDo(r.cot || []),
    segBar([['ngay', 'Theo ngày'], ['tuan', 'Theo tuần'], ['thang', 'Theo tháng'], ['nam', 'Theo năm']], PRN.gop, k => { PRN.gop = k; render(); }))));

  const loi = [];
  list.forEach(p => (p.prAlerts || []).forEach(a => loi.push([p, a])));
  if (loi.length) v.append(el('div', { style: 'margin-top:12px' }, card('Lỗi máy in đang báo', 'lấy thẳng từ máy in, chỉ lấy mức cảnh báo và nặng',
    table(['Máy', 'Lỗi'], loi.map(([p, a]) => el('tr', {},
      el('td', {}, el('button', { class: 'lnk', onclick: () => prnChiTiet(p, list) }, p.name)),
      el('td', {}, pill(a.indexOf('Nặng') === 0 ? 'crit' : 'warn', a)))), ''))));

  // Máy in cắm USB rồi chia sẻ thì SNMP không hỏi tới được, số liệu này do agent trên máy chia sẻ đọc từ
  // nhật ký in của Windows: không có bộ đếm đời máy, bù lại biết ai in.
  v.append(el('div', { style: 'margin-top:12px' }, card('In qua máy tính', 'máy in cắm USB được chia sẻ — đếm theo nhật ký in của Windows, biết cả người in',
    table(['Máy tính chia sẻ', 'Máy in', 'Người in', { t: 'Số trang', cls: 'r' }, { t: 'Số lệnh in', cls: 'r' }],
      qua.list.map(x => el('tr', {},
        el('td', {}, el('div', { style: 'font-weight:600' }, x.may), el('div', { style: 'font-size:11.5px;color:var(--faint)' }, x.nhom || t('Chưa phân nhóm'))),
        el('td', {}, x.printer),
        el('td', { class: 'mono' }, x.user),
        el('td', { class: 'r mono', style: 'font-weight:600' }, prnSo(x.ban)),
        el('td', { class: 'r mono' }, prnSo(x.lenh)))),
      'Chưa máy nào báo về — máy chia sẻ máy in phải chạy agent 1.1.130 trở lên.'),
    el('a', { class: 'btn', href: '/api/export/printuse.xlsx' + xq }, 'Xuất Excel'))));

  v.append(el('div', { style: 'margin-top:12px;font-size:12.5px;color:var(--muted);line-height:1.5' },
    t('Số liệu tự làm mới mỗi 4 giây; bộ đếm thì server hỏi lại máy in mỗi phút nên in xong khoảng một phút sau là thấy.'),
    el('br', {}),
    t('Ngày đầu theo dõi một máy luôn thiếu số: mốc đầu là số đo được lần đầu, nên những bản in trước đó trong ngày hôm ấy không tính.')));
};
VIEWS.report = async v => {
  const R = VIEWS.report, iso = d => { const z = new Date(d.getTime() - d.getTimezoneOffset() * 6e4); return z.toISOString().slice(0, 10); };
  if (!R.to) { R.to = iso(new Date()); R.from = iso(new Date(Date.now() - 6 * 864e5)); }
  if (!R.group) R.group = 'all';
  const [r, gl] = await Promise.all([api('GET', '/api/report?from=' + R.from + '&to=' + R.to + (R.group !== 'all' ? '&group=' + encodeURIComponent(R.group) : '')), api('GET', '/api/groups')]), days = r.days;
  groups = gl.groups.map(x => x.name);
  const gq = grpQ(R.group);
  const preset = n => { R.to = iso(new Date()); R.from = iso(new Date(Date.now() - (n - 1) * 864e5)); render(); };
  v.append(el('div', { class: 'filters' }, el('div', { class: 'seg' }, [[7, '7 ngày'], [30, '30 ngày'], [90, '90 ngày']].map(([k, l]) => el('button', { class: days === k && R.to === iso(new Date()) ? 'on' : '', onclick: () => preset(k) }, l))), rangePicker(R.from, R.to, (f, tt) => { R.from = f; R.to = tt; render(); }, { clearable: false }), select([['all', 'Tất cả nhóm'], ['__none', 'Chưa phân nhóm'], ...groups.map(x => [x, x])], R.group, x => { R.group = x; render(); }), el('div', { style: 'flex:1' }),
    el('button', { class: 'btn primary', onclick: () => printReport(r, days, R.group).catch(fail) }, 'Xuất PDF'),
    el('a', { class: 'btn', href: '/api/export/all.xlsx' + gq }, 'Xuất Excel')));
  v.append(el('div', { class: 'kpis', style: 'margin-top:12px' },
    kpi('Tổng máy', 'var(--accent)', r.machines, t('{0} đang online', r.online)),
    kpi('Cảnh báo trong kỳ', 'var(--crit)', r.alerts, t('{0} đang mở hiện tại', r.alertsOpen)),
    kpi('Đóng cảnh báo trung bình', 'var(--good)', r.avgCloseMin ? t('{0} phút', Math.round(r.avgCloseMin)) : '—', 'từ lúc mở đến lúc đóng'),
    kpi('Yêu cầu hỗ trợ', 'var(--warn)', r.requests, t('{0} mới · {1} đã xong', r.requestsNew, r.requestsDone))));
  const kindLabel = { temp: 'Nhiệt độ bo mạch', cpu: 'CPU cao liên tục', disk: 'Ổ đĩa sắp đầy', offline: 'Mất kết nối', virus: 'Phát hiện virus', suspect: 'Nghi ngờ mã độc', patch: 'Thiếu bản vá Windows' }, kindCol = { temp: 'var(--warn)', cpu: 'var(--accent)', disk: 'var(--crit)', offline: 'var(--faint)', virus: 'var(--crit)', suspect: 'var(--warn)', patch: 'var(--warn)' };
  const hbar = (label, n, max, color) => el('div', { class: 'hrow' }, el('div', { class: 't' }, el('b', {}, label), el('span', { style: 'color:var(--muted)' }, n)), el('div', { class: 'bar' }, el('i', { style: 'width:' + (max ? n / max * 100 : 0) + '%;background:' + color })));
  const byK = Object.entries(r.byKind || {}), maxK = Math.max(0, ...byK.map(x => x[1]));
  const byD = r.byDay || [], maxD = Math.max(1, ...byD.map(x => x.n));
  const chart = el('div', {}, el('div', { class: 'bcols' }, byD.map(d => el('div', { class: 'c' }, el('b', {}, d.n), el('i', { style: 'height:' + Math.round(d.n / maxD * 78) + '%;background:' + (d.n === maxD && d.n > 1 ? 'var(--crit)' : d.n ? 'var(--accent)' : 'var(--surface-3)') })))), el('div', { class: 'collabels' }, byD.map(d => el('span', {}, d.label))));
  v.append(el('div', { class: 'grid2', style: 'margin-top:14px' },
    card(days > 14 ? 'Cảnh báo theo tuần' : 'Cảnh báo theo ngày', null, chart),
    card('Theo loại cảnh báo', null, byK.length ? byK.map(([k, c]) => hbar(kindLabel[k] || k, c, maxK, kindCol[k] || 'var(--accent)')) : el('div', { class: 'empty' }, 'Không có'))));
  const top = r.top || [], maxT = Math.max(1, ...top.map(x => x.count));
  const byT = Object.entries(r.byType || {});
  v.append(el('div', { class: 'grid2', style: 'margin-top:14px' },
    card('Máy phát sinh nhiều cảnh báo nhất', null, top.length ? top.map(x => hbar(x.name, x.count, maxT, 'var(--accent)')) : el('div', { class: 'empty' }, 'Không có')),
    card('Yêu cầu hỗ trợ theo loại thiết bị', null, byT.length ? byT.map(([k, c]) => el('div', { style: 'display:flex;align-items:center;gap:10px;padding:9px 0;border-top:1px solid var(--border)' }, el('b', { style: 'flex:1' }, k), pill('ok', t('{0} xong', c.done || 0)), pill((c.open || 0) ? 'warn' : 'off', t('{0} chưa xong', c.open || 0)))) : el('div', { class: 'empty' }, 'Chưa có yêu cầu'))));
  v.append(el('div', { style: 'margin-top:14px' }, card('Xuất từng bảng', R.group === 'all' ? 'CSV mở được bằng Excel · Excel có định dạng màu' : t('Chỉ gồm nhóm: {0}', grpLabel(R.group)), el('div', { style: 'display:flex;gap:8px;flex-wrap:wrap' },
    ['machines', 'alerts', 'requests'].map(k => el('a', { class: 'btn', href: '/api/export/' + k + '.xlsx' + gq }, { machines: 'Danh sách máy (Excel)', alerts: 'Cảnh báo (Excel)', requests: 'Yêu cầu hỗ trợ (Excel)' }[k])),
    ['machines', 'alerts', 'requests'].map(k => el('a', { class: 'btn', href: '/api/export/' + k + '.csv' + gq }, { machines: 'Máy (CSV)', alerts: 'Cảnh báo (CSV)', requests: 'Yêu cầu (CSV)' }[k]))))));
};


/* ---------- Ảnh đại diện ---------- */
const AVCOL = ['#2563EB', '#0891B2', '#059669', '#D97706', '#DC2626', '#7C3AED', '#DB2777', '#4F46E5'];
function avatarEl(kind, id, ver, name, size) {
  const sz = (size || 32) + 'px', st = 'width:' + sz + ';height:' + sz + ';';
  const w = String(name || '?').trim().split(/\s+/), ini = ((w[0][0] || '') + (w.length > 1 ? w[w.length - 1][0] : '')).toUpperCase();
  let h = 0; for (const c of String(name || id)) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  const ph = el('span', { class: 'av', style: st + 'background:' + AVCOL[h % AVCOL.length] + ';font-size:' + Math.round((size || 32) * .38) + 'px' }, ini);
  // Chưa có ảnh thì bấm vào vẫn phải đi đâu đó — mở trang của máy, như bấm ảnh đại diện trên Facebook
  if (!ver) {
    if (kind === 'm') {
      ph.style.cursor = 'pointer';
      ph.title = t('Mở trang máy này');
      ph.onclick = e => { e.stopPropagation(); go('detail', id); };
    }
    return ph;
  }
  const u = '/api/avatar/' + kind + '/' + id + '?v=' + ver;
  const img = el('img', { class: 'av', alt: '', style: st + 'cursor:zoom-in', title: t('Bấm để xem ảnh lớn'), src: u });
  img.onerror = () => img.replaceWith(ph);
  img.onclick = e => { e.stopPropagation(); xemAnh(u, name); };
  return img;
}
// Bấm vào ảnh đại diện là xem ảnh lớn, khỏi phải vào trang riêng của máy/người đó.
function xemAnh(src, ten) {
  modal(ten || t('Ảnh đại diện'), el('div', { style: 'display:flex;justify-content:center;background:var(--surface-2);border-radius:14px;padding:16px' },
    el('img', { src: src, alt: '', style: 'width:min(512px,100%);max-height:70vh;object-fit:contain;border-radius:12px;display:block' })),
    [{ label: 'Đóng', cls: 'primary', on: c => c() }], true);
}
// Chọn ảnh, cắt vuông ở giữa và thu về 256px ngay trên máy (ảnh điện thoại vài MB thành vài chục KB trước khi gửi)
function pickImage(cb) {
  const f = el('input', { type: 'file', accept: 'image/*' });
  f.onchange = () => {
    const file = f.files[0]; if (!file) return;
    const im = new Image(), u = URL.createObjectURL(file);
    im.onload = () => {
      // 512 chứ không phải 256: mở ảnh lớn ra xem mà chỉ có 256 thì nhòe. Ảnh vẫn chỉ vài chục KB.
      const S = 512;
      const c = document.createElement('canvas'), g = c.getContext('2d'), W = im.naturalWidth, H = im.naturalHeight; c.width = c.height = S;
      // giữ trọn cả bức ảnh (không cắt): ảnh nằm vừa khung, phần thừa phủ bằng chính ảnh đó làm mờ
      const k = Math.max(S / W, S / H), f = Math.min(S / W, S / H);
      try { g.filter = 'blur(28px)'; } catch (e) { }
      g.drawImage(im, (S - W * k) / 2, (S - H * k) / 2, W * k, H * k); g.filter = 'none';
      g.drawImage(im, (S - W * f) / 2, (S - H * f) / 2, W * f, H * f);
      URL.revokeObjectURL(u); c.toBlob(b => cb(b), 'image/jpeg', .88);
    };
    im.onerror = () => { URL.revokeObjectURL(u); toast('Không đọc được ảnh này', 'warn'); };
    im.src = u;
  };
  f.click();
}
async function putAvatar(blob) {
  const r = await fetch('/api/avatar/u/' + me.id, { method: 'POST', headers: { 'X-MAM': '1' }, body: blob });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error || 'Lỗi');
  return d.av;
}
function avatarCard() {
  const box = el('div', {});
  const draw = async () => {
    box.innerHTML = '';
    let pol = { machines: true }; try { pol = await api('GET', '/api/avatar-policy'); } catch (e) { }
    const row = el('div', { style: 'display:flex;align-items:center;gap:14px;flex-wrap:wrap' }, avatarEl('u', me.id, me.av, me.name, 64),
      el('div', { style: 'display:flex;gap:8px;flex-wrap:wrap' },
        el('button', { class: 'btn primary', onclick: () => pickImage(async b => { try { me.av = await putAvatar(b); setWho(); toast('Đã đổi ảnh đại diện'); render(); } catch (e) { fail(e); } }) }, 'Chọn ảnh'),
        me.av ? el('button', { class: 'btn', onclick: async () => { try { await api('DELETE', '/api/avatar/u/' + me.id); me.av = 0; setWho(); render(); } catch (e) { fail(e); } } }, 'Xóa ảnh') : null));
    box.append(row);
    if (isSuper()) { const cb = el('input', { type: 'checkbox', checked: pol.machines, onchange: async () => { try { await api('PUT', '/api/avatar-policy', { machines: cb.checked }); toast(cb.checked ? 'Máy được tự đổi ảnh' : 'Máy không được tự đổi ảnh nữa'); } catch (e) { fail(e); } } });
      box.append(el('label', { style: 'display:flex;align-items:center;gap:8px;margin-top:14px;font-size:13px' }, cb, t('Cho phép máy tự đổi ảnh đại diện (ngay trong cửa sổ MAM trên máy)'))); }
  };
  draw();
  return card('Ảnh đại diện', 'hiện cạnh tin nhắn chat', box);
}
/* ---------- Tài khoản ---------- */
function passModal() {
  const cur = input('', 'password'), np = input('', 'password'), cp = input('', 'password');
  const f1 = field('Mật khẩu hiện tại', cur), f2 = field('Mật khẩu mới', np, 'Ít nhất 8 ký tự, có chữ và số'), f3 = field('Nhập lại mật khẩu mới', cp);
  modal('Đổi mật khẩu của tôi', el('div', { style: 'display:flex;flex-direction:column;gap:12px' }, f1, f2, f3), [{ label: 'Hủy', on: c => c() }, { label: 'Lưu', cls: 'primary', on: async c => {
    const a = setErr(f2, np.value.length < 8 ? 'Ít nhất 8 ký tự' : !/[A-Za-z]/.test(np.value) || !/\d/.test(np.value) ? 'Cần có cả chữ và số' : np.value === cur.value ? 'Phải khác mật khẩu cũ' : ''), b = setErr(f3, cp.value === np.value ? '' : 'Hai mật khẩu không khớp');
    if (!(a && b)) return;
    try { await api('POST', '/api/me/password', { current: cur.value, new: np.value }); c(); toast('Đã đổi mật khẩu'); } catch (e) { setErr(f1, e.message); } } }]);
}
function tfaModal() {
  if (me.totp) {
    const pw = input('', 'password'), cd = input('6 số trong ứng dụng xác thực'), f1 = field('Mật khẩu hiện tại', pw), f2 = field('Mã xác thực hiện tại', cd);
    modal('Tắt xác thực hai bước', el('div', { style: 'display:flex;flex-direction:column;gap:12px' }, f1, f2), [{ label: 'Hủy', on: c => c() }, { label: 'Tắt', cls: 'danger', on: async c => {
      try { await api('POST', '/api/me/2fa/disable', { password: pw.value, code: cd.value }); me.totp = false; c(); toast('Đã tắt xác thực hai bước'); render(); } catch (e) { setErr(f2, e.message); } } }]);
    return;
  }
  api('POST', '/api/me/2fa/start').then(r => {
    const cd = input('6 số trong ứng dụng xác thực'), f = field('Mã xác nhận', cd);
    modal('Bật xác thực hai bước', el('div', { style: 'font-size:13px;line-height:1.6;display:flex;flex-direction:column;gap:12px' },
      el('div', {}, 'Mở Google Authenticator (hoặc Microsoft Authenticator, Authy), chọn thêm tài khoản bằng khóa nhập tay, rồi nhập khóa dưới đây. Loại khóa: theo thời gian.'),
      el('div', { class: 'mono', style: 'font-size:17px;font-weight:600;letter-spacing:1px;user-select:all;word-break:break-all' }, r.secret), f),
      [{ label: 'Hủy', on: c => c() }, { label: 'Bật', cls: 'primary', on: async c => {
        try { await api('POST', '/api/me/2fa/enable', { code: cd.value }); me.totp = true; c(); toast('Đã bật xác thực hai bước'); render(); } catch (e) { setErr(f, e.message); } } }]);
  }).catch(fail);
}
const tfaCard = () => card('Xác thực hai bước', me.totp ? 'đang bật' : 'đang tắt', infoNote('Sau mật khẩu, đăng nhập còn cần mã 6 số đổi mỗi 30 giây từ điện thoại. Nên bật cho Super admin, nhất là khi server mở ra ngoài mạng nội bộ.'), el('button', { class: me.totp ? 'btn' : 'btn primary', style: 'padding:6px 12px;font-size:12.5px', onclick: tfaModal }, me.totp ? 'Tắt' : 'Bật'));
const passCard = () => card('Mật khẩu của tôi', t('đang đăng nhập: {0} ({1})', me.name, me.user), infoNote('Đổi mật khẩu của chính bạn ở đây.'), el('button', { class: 'btn primary', style: 'padding:6px 12px;font-size:12.5px', onclick: passModal }, 'Đổi mật khẩu'));
function accModal(a) {
  const nm = input('Họ tên', 'text', a && a.name), un = input('vd phuc.le', 'text', a && a.user), pw = input('Ít nhất 8 ký tự, có chữ và số', 'password');
  if (a) un.disabled = true;
  const rl = select([['tech', 'Kỹ thuật viên'], ['view', 'Chỉ xem'], ['super', 'Super admin']], a ? a.role : 'tech');
  const chks = groups.map(g => el('label', { class: 'chk' }, el('input', { type: 'checkbox', class: 'sel', value: g, checked: a && (a.scope || []).includes(g) }), g));
  const fn = field('Họ tên', nm), fu = field('Tài khoản đăng nhập', un, a ? null : 'Chữ thường, số, dấu . _'), fp = a ? null : field('Mật khẩu ban đầu', pw, 'Người dùng sẽ bị bắt đổi ngay khi đăng nhập lần đầu'), fr = field('Vai trò', rl), fs = field('Phạm vi nhóm máy (Kỹ thuật viên)', el('div', { style: 'display:flex;flex-direction:column;gap:6px' }, chks.length ? chks : el('span', { style: 'color:var(--faint);font-size:12.5px' }, 'Chưa có nhóm nào')), 'Không tick nhóm nào = tất cả các nhóm');
  const sync = () => { fs.style.display = rl.value === 'tech' ? '' : 'none'; }; rl.addEventListener('change', sync); sync();
  const actions = [{ label: 'Hủy', on: c => c() }];
  if (a) actions.unshift({ label: 'Xóa', cls: 'danger', on: c => { c(); confirmBox('Xóa tài khoản?', t('Xóa {0} khỏi hệ thống. Không hoàn tác được.', a.user), 'Xóa', true, async () => { try { await api('DELETE', '/api/accounts/' + a.id); toast(t('Đã xóa {0}', a.user)); render(); } catch (e) { fail(e); } }); } },
    { label: 'Đặt lại mật khẩu', on: c => { c(); confirmBox('Đặt lại mật khẩu?', t('{0} sẽ nhận một mật khẩu tạm và bị đăng xuất ngay. Họ phải đổi mật khẩu khi đăng nhập lại.', a.user), 'Đặt lại', false, async () => { try { const r = await api('POST', '/api/accounts/' + a.id + '/reset', {}); tempShow(a.user, r.tempPassword); } catch (e) { fail(e); } }); } });
  if (a && a.totp) actions.unshift({ label: 'Gỡ 2FA', on: c => { c(); confirmBox('Gỡ xác thực hai bước?', t('{0} sẽ đăng nhập chỉ bằng mật khẩu cho tới khi tự bật lại. Dùng khi họ mất điện thoại.', a.user), 'Gỡ', false, async () => { try { await api('POST', '/api/accounts/' + a.id + '/reset2fa'); toast('Đã gỡ xác thực hai bước'); render(); } catch (e) { fail(e); } }); } });
  actions.push({ label: 'Lưu', cls: 'primary', on: async c => {
    let ok = true;
    if (!setErr(fn, nm.value.trim().length >= 2 ? '' : 'Nhập họ tên')) ok = false;
    if (!a && !setErr(fu, /^[a-z0-9._]{3,32}$/.test(un.value.trim()) ? '' : 'Tài khoản 3 đến 32 ký tự: chữ thường, số, dấu . _')) ok = false;
    if (!a && !setErr(fp, pw.value.length < 8 ? 'Ít nhất 8 ký tự' : !/[A-Za-z]/.test(pw.value) || !/\d/.test(pw.value) ? 'Cần có cả chữ và số' : '')) ok = false;
    if (!ok) return;
    const scope = rl.value === 'tech' ? chks.map(l => l.firstChild).filter(i => i.checked).map(i => i.value) : [];
    try { if (a) await api('PUT', '/api/accounts/' + a.id, { name: nm.value, role: rl.value, scope }); else await api('POST', '/api/accounts', { name: nm.value, user: un.value.trim(), password: pw.value, role: rl.value, scope }); c(); toast(a ? t('Đã cập nhật {0}', a.user) : t('Đã thêm tài khoản')); render(); } catch (e) { setErr(a ? fn : fu, e.message); } } });
  modal(a ? t('Sửa tài khoản · {0}', a.user) : t('Thêm tài khoản'), el('div', { style: 'display:flex;flex-direction:column;gap:12px' }, fn, fu, fp, fr, fs), actions);
}
function tempShow(user, tp) {
  modal('Mật khẩu tạm', el('div', { style: 'line-height:1.6;font-size:13px' }, t('Mật khẩu tạm của {0} (chỉ hiện một lần):', user), el('div', { class: 'mono', style: 'font-size:20px;font-weight:600;margin:10px 0;letter-spacing:.5px;user-select:all' }, tp), el('div', { style: 'color:var(--muted);font-size:12.5px' }, 'Đưa cho họ qua kênh an toàn. Đăng nhập xong hệ thống bắt đặt mật khẩu mới.')),
    [{ label: 'Sao chép', on: () => { try { navigator.clipboard.writeText(tp); toast('Đã sao chép'); } catch (e) { toast('Hãy chọn và chép thủ công', 'warn'); } } }, { label: 'Xong', cls: 'primary', on: c => c() }]);
}
VIEWS.accounts = async v => {
  if (!isSuper()) { v.append(infoNote('Chỉ Super admin quản lý tài khoản và quyền. Bạn đổi được mật khẩu của chính mình ở đây.'), el('div', { style: 'margin-top:14px' }, avatarCard()), el('div', { style: 'margin-top:14px' }, tfaCard()), el('div', { style: 'margin-top:14px' }, passCard())); return; }
  const list = await api('GET', '/api/accounts');
  v.append(passCard(), el('div', { style: 'margin-top:14px' }, avatarCard()), el('div', { style: 'margin-top:14px' }, tfaCard()), el('div', { style: 'margin-top:14px' }, card('Tài khoản admin', 'bấm vào dòng để sửa quyền', el('div', { style: 'margin:0 -16px -8px' }, table(['Tên', { t: 'Tên đăng nhập', cls: 'hide-s' }, 'Vai trò', { t: 'Phạm vi', cls: 'hide-s' }, { t: 'Đăng nhập cuối', cls: 'hide-s' }], list.map(a => el('tr', { onclick: () => accModal(a) }, el('td', { style: 'font-weight:600' }, a.name, a.mustChange ? el('div', { style: 'font-size:11.5px;color:var(--warn)' }, 'Chờ đổi mật khẩu') : ''), el('td', { class: 'hide-s mono' }, a.user), el('td', {}, el('span', { class: 'rolechip ' + a.role }, ROLE[a.role])), el('td', { class: 'hide-s' }, a.role === 'super' ? 'Toàn bộ' : (a.scope || []).length ? a.scope.join(', ') : 'Tất cả nhóm'), el('td', { class: 'hide-s' }, ago(a.lastLogin)))))), el('button', { class: 'btn primary', style: 'padding:6px 12px;font-size:12.5px', onclick: () => accModal(null) }, '+ Thêm tài khoản'))));
  v.append(el('div', { style: 'margin-top:12px' }, infoNote('Super admin: toàn quyền. Kỹ thuật viên: xem máy, xử lý cảnh báo, ra lệnh cho máy trong nhóm được giao; không quản lý tài khoản, nhóm, cài đặt. Chỉ xem: chỉ theo dõi. Server kiểm tra quyền ở từng thao tác.')));
};

/* ---------- Nhật ký ---------- */
const UF = { q: '', who: '' };
VIEWS.audit = async v => {
  const qs = '?q=' + encodeURIComponent(UF.q) + '&who=' + encodeURIComponent(UF.who);
  const [list, accs] = await Promise.all([api('GET', '/api/audit' + qs), isSuper() ? api('GET', '/api/accounts') : Promise.resolve([])]);
  v.append(infoNote(isSuper() ? 'Mọi thao tác trong Console đều được ghi: ai làm, lúc nào, từ IP nào, lên đối tượng nào. Nhật ký chỉ ghi thêm, không có nút sửa hay xóa, kể cả với Super admin. Hiện tối đa 500 dòng mới nhất.' : 'Bạn đang xem nhật ký của riêng mình. Chỉ Super admin xem được thao tác của thành viên khác.'));
  v.append(el('div', { class: 'filters', style: 'margin-top:12px' }, el('input', { class: 'input grow', id: 'asearch', type: 'search', placeholder: 'Tìm theo người, nội dung, máy, IP…', value: UF.q, onchange: e => { UF.q = e.target.value; render(); } }),
    isSuper() ? select([['', 'Mọi thành viên'], ...accs.map(a => [a.user, a.name]), ['system', 'Hệ thống']], UF.who, x => { UF.who = x; render(); }) : null,
    el('span', { style: 'color:var(--muted);font-size:12.5px' }, t('{0} dòng', list.length))));
  v.append(el('div', { class: 'card', style: 'margin-top:12px' }, el('div', { class: 'card-b', style: 'padding:0 16px 8px' }, table(['Thời gian', 'Thành viên', { t: 'IP', cls: 'hide-s' }, 'Loại', 'Nội dung'], list.map(e => el('tr', { class: 'nohover' }, el('td', { class: 'mono', style: 'white-space:nowrap' }, fmtDT(e.t)), el('td', {}, e.name, el('div', { style: 'font-size:11.5px;color:var(--faint)' }, e.user)), el('td', { class: 'hide-s mono' }, e.ip), el('td', {}, e.kind, e.sens ? el('div', {}, pill('warn', 'Nhạy cảm')) : ''), el('td', {}, e.msg))), 'Chưa có thao tác nào'))));
};

/* ---------- Cài đặt ---------- */
VIEWS.settings = async v => {
  settings = await api('GET', '/api/settings');
  const f = k => { const i = input('', 'number', settings[k]); if (!isSuper()) i.disabled = true; return i; };
  const ft = f('temp'), c = f('cpu'), d = f('disk'), o = f('offline'), od = f('offlineDays');
  const key = input('Để trống = máy nào cài agent cũng tự đăng ký', 'text', settings.enrollKey || ''); if (!isSuper()) key.style.display = 'none';
  const fe = field('Nhiệt độ bo mạch cảnh báo (°C)', ft, 'Số này do BIOS bo mạch khai báo (vùng nhiệt ACPI), không phải cảm biến trong lõi CPU. Nhiều máy bàn báo một con số cố định, máy nào BIOS cho số vô lý thì MAM để trống.'), fc = field('CPU cảnh báo (%) khi cao liên tục khoảng 30 giây', c), fd = field('Ổ cứng cảnh báo khi trống còn (%)', d), fo = field('Mất kết nối cảnh báo sau (phút)', o);
  const fod = field('Máy không bật cảnh báo sau (ngày)', od, '0 = tắt. Ví dụ 3, 5, 7 — máy không báo về quá số ngày này thì mở cảnh báo, máy bật lại thì tự đóng.');
  v.append(card('Ngưỡng cảnh báo', isSuper() ? null : 'chỉ Super admin được sửa', el('div', { class: 'row2 lbl2' }, fe, fc, fd, fo, fod), isSuper() ? el('button', { class: 'btn primary', style: 'padding:6px 12px;font-size:12.5px', onclick: async () => {
    try { await api('PUT', '/api/settings', { temp: +ft.value, cpu: +c.value, disk: +d.value, offline: +o.value, offlineDays: +od.value, enrollKey: key.value }); toast('Đã lưu ngưỡng cảnh báo'); settings = await api('GET', '/api/settings'); } catch (e) { fail(e); } } }, 'Lưu') : null));
  if (isSuper()) {
    // Đầu ghi camera: khai được NHIỀU cái, server đăng nhập thử thật rồi mới lưu từng cái
    const ghis = settings.nvrs || [];
    const nip = input('vd 172.20.1.10', 'text', ''), npo = input('80', 'text', '');
    const nus = input('admin', 'text', ''), npw = input('', 'password', '');
    const nerr = el('div', { style: 'color:var(--crit);font-size:12.5px;min-height:16px' });
    const nvrLuu = async e => {
      nerr.textContent = '';
      e.target.disabled = true;
      toast(t('Đang kết nối đầu ghi…'));
      try {
        const r2 = await api('POST', '/api/nvr', { ip: nip.value.trim(), port: +npo.value || 80, user: nus.value.trim(), pass: npw.value });
        toast(r2.gan ? t('Đã kết nối đầu ghi, gắn được {0} camera để tua lại', r2.gan) : t('Đã kết nối đầu ghi'));
        render();
      } catch (x) { nerr.textContent = trErr(x.message); e.target.disabled = false; }
    };
    const dongGhi = g => el('div', { style: 'display:flex;gap:10px;align-items:center;padding:9px 11px;border-top:1px solid var(--border)' },
      el('div', { style: 'flex:1;min-width:0' },
        el('b', {}, g.ten || g.ip), el('div', { style: 'font-size:12.5px;color:var(--muted)' },
          el('span', { class: 'mono' }, g.ip + (g.port && g.port !== 80 ? ':' + g.port : '')),
          ' · ' + (g.kenh ? t('{0} kênh', g.kenh) : t('không đọc được số kênh')),
          ' · ' + t('gắn {0} camera', g.gan || 0),
          g.at ? ' · ' + t('đăng nhập được lúc {0}', fmtDT(g.at)) : '')),
      el('button', { class: 'btn', style: 'padding:4px 10px;font-size:12px', onclick: () => { nip.value = g.ip; npo.value = String(g.port || 80); nus.value = g.user || ''; npw.value = ''; npw.placeholder = t('(giữ mật khẩu đang lưu)'); nip.focus(); } }, 'Khai lại'),
      el('button', { class: 'btn danger', style: 'padding:4px 10px;font-size:12px', onclick: () => confirmBox(t('Xóa đầu ghi'),
        t('Bỏ đầu ghi {0} khỏi MAM? Camera của nó sẽ không tua lại được nữa. Không đụng gì tới đầu ghi thật.', g.ten || g.ip), t('Xóa'), true, async () => {
          try { await api('DELETE', '/api/nvr?ip=' + encodeURIComponent(g.ip)); toast(t('Đã xóa')); render(); } catch (x) { fail(x); }
        }) }, 'Xóa'));
    v.append(card('Đầu ghi camera', ghis.length ? t('{0} đầu ghi', ghis.length) : 'chưa khai',
      el('div', {},
        ghis.length ? el('div', { style: 'border:1px solid var(--border);border-radius:10px;overflow:hidden;margin-bottom:12px' }, ghis.map(dongGhi)) : null,
        el('div', { class: 'row2 lbl2' }, field('IP đầu ghi', nip), field('Cổng web', npo, 'Thường là 80. Đầu ghi Hikvision để cổng khác thì sửa lại.'),
          field('Tài khoản', nus), field('Mật khẩu', npw)),
        infoNote('Server gọi thật vào đầu ghi để đọc tên máy và số kênh: đăng nhập được mới lưu, sai thì không ghi gì. Khai được đầu ghi là sau này chỉ cần một tài khoản cho cả dàn camera thay vì mỗi dải một mật khẩu.'),
        infoNote('Khai bao nhiêu đầu ghi cũng được — một cái 16 hay 32 kênh không ôm hết cả dàn camera. Khai xong, MAM tự gắn camera vào đúng đầu ghi và đúng kênh theo IP; camera nào gắn được thì trong khung xem có thêm thanh Tua lại. Hiện chỉ nói chuyện được với đầu ghi Hikvision.'),
        nerr,
        el('div', { style: 'display:flex;gap:8px;flex-wrap:wrap' },
          el('button', { class: 'btn primary', style: 'padding:6px 12px;font-size:12.5px', onclick: nvrLuu }, ghis.length ? 'Thêm đầu ghi' : 'Kết nối và lưu')))));
    const rp = (await api('GET', '/api/remote-password')).set, pwi = input(rp ? 'Nhập mật khẩu mới để đổi' : 'Ít nhất 8 ký tự', 'password');
    const sv = async v => { try { await api('PUT', '/api/remote-password', { password: v }); toast(v ? 'Đã lưu mật khẩu điều khiển từ xa' : 'Đã tắt mật khẩu điều khiển từ xa'); render(); } catch (e) { fail(e); } };
    v.append(card('Mật khẩu điều khiển từ xa', rp ? 'đang bật' : 'đang tắt: máy phải bấm Đồng ý', field('Mật khẩu', pwi, 'Admin nhập đúng mật khẩu này khi mở điều khiển màn hình là vào thẳng, không cần người ngồi máy đồng ý. Máy vẫn hiện thanh báo và nút Dừng. Để tắt thì bấm Tắt.'),
      el('div', { style: 'display:flex;gap:8px;margin-top:10px' }, el('button', { class: 'btn primary', style: 'padding:6px 12px;font-size:12.5px', onclick: () => pwi.value && sv(pwi.value) }, 'Lưu'), rp ? el('button', { class: 'btn', style: 'padding:6px 12px;font-size:12.5px', onclick: () => sv('') }, 'Tắt') : null)));
    // Mật khẩu gỡ agent: người ngồi máy nhập để gỡ, khỏi lộ tài khoản quản trị
    const up = await api('GET', '/api/uninstall-password').catch(() => ({ set: false }));
    const u1 = input('Ít nhất 8 ký tự', 'password'), u2 = input('Nhập lại mật khẩu gỡ', 'password');
    const usv = async () => {
      if (u1.value.length < 8) { toast(t('Mật khẩu gỡ ít nhất 8 ký tự'), 'warn'); return; }
      if (u1.value !== u2.value) { toast(t('Hai ô mật khẩu gỡ không khớp'), 'warn'); return; }
      const val = u1.value;
      try { await api('PUT', '/api/uninstall-password', { password: val }); } catch (e) { fail(e); return; }
      // server chỉ giữ bản băm: hiện mật khẩu một lần để admin ghi lại
      modal('Đã lưu mật khẩu gỡ', el('div', { style: 'display:flex;flex-direction:column;gap:10px' },
        el('div', { style: 'font-size:13px;color:var(--muted)' }, 'Ghi lại mật khẩu này ngay. Sau khi đóng, không ai xem lại được.'),
        el('div', { class: 'mono', style: 'font-size:20px;font-weight:700;letter-spacing:1px;padding:12px 14px;border-radius:10px;background:var(--surface-2);user-select:all' }, val)),
        [{ label: 'Đã ghi lại', cls: 'primary', on: c => { c(); render(); } }]);
    };
    const rnd = () => { const c = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789', b = new Uint32Array(12); crypto.getRandomValues(b); const s = Array.from(b, x => c[x % c.length]).join(''); const v = s.slice(0, 4) + '-' + s.slice(4, 8) + '-' + s.slice(8); u1.value = u2.value = v; u1.type = u2.type = 'text'; };
    const upill = el('span', { style: 'display:inline-flex;align-items:center;gap:6px;padding:3px 10px;border-radius:999px;font-size:12px;font-weight:700;' + (up.set ? 'background:rgba(22,163,74,.14);color:var(--good)' : 'background:var(--surface-3);color:var(--muted)') }, up.set ? t('Đã đặt') : t('Chưa đặt'));
    v.append(el('div', { style: 'margin-top:14px' }, card('Mật khẩu gỡ agent', 'người ngồi máy nhập để gỡ MAM Agent, không cần tài khoản quản trị', el('div', { style: 'display:flex;flex-direction:column;gap:12px' },
      el('div', { style: 'font-size:13px;color:var(--muted)' }, up.set && up.at ? t('Đổi lần cuối {0} bởi {1}. Server chỉ lưu bản băm, không ai xem lại được mật khẩu cũ.', fmtDT(up.at), up.by || '—') : t('Chưa đặt thì không ai gỡ được agent trên máy, chỉ gỡ được bằng nút Gỡ máy trong Console.')),
      el('div', { class: 'row2' }, field('Mật khẩu gỡ mới', u1), field('Nhập lại', u2)),
      el('div', { style: 'font-size:12px;color:var(--muted)' }, 'Đổi xong, mật khẩu cũ hết hiệu lực ngay trên mọi máy. Đưa mật khẩu này cho người cần gỡ, đổi lại sau khi gỡ xong.'),
      el('div', { style: 'display:flex;gap:8px;flex-wrap:wrap' },
        el('button', { class: 'btn primary', style: 'padding:6px 12px;font-size:12.5px', onclick: usv }, 'Lưu mật khẩu gỡ'),
        el('button', { class: 'btn', style: 'padding:6px 12px;font-size:12.5px', onclick: rnd }, 'Tạo ngẫu nhiên'),
        up.set ? el('button', { class: 'btn danger', style: 'padding:6px 12px;font-size:12.5px;margin-left:auto', onclick: () => confirmBox('Xóa mật khẩu gỡ?', 'Sau khi xóa, không ai gỡ được agent trên máy.', 'Xóa', true, async () => { try { await api('DELETE', '/api/uninstall-password'); toast('Đã xóa mật khẩu gỡ'); render(); } catch (e) { fail(e); } }) }, 'Xóa mật khẩu gỡ') : null)), upill)));
    // Cập nhật agent: server giữ bản agent mới, máy tự tải khi báo cáo (có thể tắt)
    const au = await api('GET', '/api/agent-update').catch(() => null);
    if (au) {
      const auCb = el('input', { type: 'checkbox', checked: au.auto, onchange: async e => { try { await api('PUT', '/api/agent-update', { auto: e.target.checked }); toast(e.target.checked ? 'Đã bật tự cập nhật agent' : 'Đã tắt tự cập nhật agent'); } catch (er) { e.target.checked = !e.target.checked; fail(er); } } });
      v.append(el('div', { style: 'margin-top:14px' }, card('Cập nhật agent', 'máy tự tải bản mới từ server, không cần đến từng máy', el('div', { style: 'display:flex;flex-direction:column;gap:10px;font-size:13px' },
        el('label', { style: 'display:flex;gap:8px;align-items:center' }, auCb, 'Tự cập nhật agent khi server có bản mới'),
        el('div', { style: 'color:var(--muted)' }, au.agentVer ? t('Bản agent trên server: {0} · Máy đang dùng bản cũ: {1}', au.agentVer, au.outdated) : 'Server chưa có file mam-agent.exe nên chưa cập nhật được.'),
        (au.old || []).length ? el('div', { style: 'border:1px solid var(--border);border-radius:10px;overflow:hidden' },
          (au.old || []).map(m => el('div', { style: 'display:flex;gap:10px;align-items:flex-start;padding:9px 11px;border-top:1px solid var(--border);cursor:pointer', onclick: () => go('detail', m.id) },
            pill(m.online ? 'warn' : 'off', m.online ? t('Đang bật') : t('Offline')),
            el('div', { style: 'flex:1;min-width:0' }, el('b', {}, m.name),
              el('div', { style: 'font-size:12.5px;color:var(--muted)' }, t('bản {0}', m.ver) + ' · ' + m.ip),
              m.note ? el('div', { style: 'font-size:12.5px;margin-top:2px;color:' + (/đã đặt sẵn/.test(m.note) ? 'var(--muted)' : 'var(--crit)') }, t(m.note)) : null),
            el('span', { style: 'font-size:12px;color:var(--faint);white-space:nowrap' }, m.online ? '' : ago(m.lastSeen)))) ) : null,
        (au.old || []).some(m => !m.note) ? infoNote('Máy chưa có dòng lý do nghĩa là agent chưa chạy tới lượt cập nhật (mỗi máy thử lại tối đa một lần mỗi giờ) hoặc máy đang tắt. Để ý lại sau một tiếng; còn kẹt thì mở chi tiết máy xem nhật ký.') : null,
        infoNote('Cách cập nhật: chạy bộ cài MAM-Server-Setup.exe bản mới trên máy server (dữ liệu giữ nguyên). Mỗi máy sẽ tự tải bản agent mới, kiểm tra SHA-256 rồi tự thay thế và khởi động lại trong vài phút. Chỉ cập nhật khi số phiên bản mới cao hơn.')))));
    }
    // Dọn dữ liệu cũ: chọn loại + khoảng ngày, xem trước số mục rồi mới xóa (server tự sao lưu trước)
    const PG = VIEWS.settings.pg || (VIEWS.settings.pg = { kinds: new Set(['requests']), from: '', to: '', counts: null });
    const pgKinds = [['requests', 'Yêu cầu hỗ trợ đã xong'], ['alerts', 'Cảnh báo đã đóng'], ['chat', 'Tin nhắn chat với máy'], ['commands', 'Lệnh đã gửi tới máy (xong/lỗi)'], ['audit', 'Nhật ký thao tác (chỉ xóa được mục cũ hơn 30 ngày)']];
    const agoD = n => isoL(new Date(Date.now() - n * 864e5));
    const setPg = (f, tt) => { PG.from = f; PG.to = tt; PG.counts = null; render(); };
    const runPg = async dry => { try { const r = await api('POST', '/api/purge', { kinds: [...PG.kinds], from: PG.from, to: PG.to, dry }); if (dry) PG.counts = r.counts; else { toast(t('Đã xóa {0} mục', Object.values(r.counts).reduce((x, y) => x + y, 0))); PG.counts = null; } render(); } catch (e) { fail(e); } };
    const pgTot = PG.counts ? Object.values(PG.counts).reduce((x, y) => x + y, 0) : 0;
    v.append(card('Dọn dữ liệu', 'xóa bớt dữ liệu cũ theo khoảng ngày', el('div', {},
      el('div', { style: 'font-size:12.5px;color:var(--muted);margin-bottom:8px' }, 'Chỉ xóa mục đã xong/đã đóng; yêu cầu đang xử lý và cảnh báo đang mở luôn được giữ lại.'),
      el('div', { style: 'display:flex;flex-direction:column;gap:6px;margin-bottom:12px' }, ...pgKinds.map(([k, l]) => el('label', { style: 'display:flex;gap:8px;align-items:center;font-size:13px' }, el('input', { type: 'checkbox', checked: PG.kinds.has(k), onchange: e => { e.target.checked ? PG.kinds.add(k) : PG.kinds.delete(k); PG.counts = null; render(); } }), l))),
      el('div', { class: 'frow' }, el('span', { class: 'flab' }, 'Khoảng ngày cần xóa'), ...[['Cũ hơn 30 ngày', 30], ['Cũ hơn 90 ngày', 90], ['Cũ hơn 6 tháng', 180], ['Cũ hơn 1 năm', 365]].map(([l, n]) => el('button', { class: 'chip' + (!PG.from && PG.to === agoD(n) ? ' on' : ''), onclick: () => setPg('', agoD(n)) }, l)), el('span', { class: 'fsep' }), rangePicker(PG.from, PG.to, setPg, { clearable: false })),
      el('div', { style: 'display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-top:12px' },
        el('button', { class: 'btn', disabled: !PG.to || !PG.kinds.size, onclick: () => runPg(true) }, 'Xem trước'),
        PG.counts ? el('span', { style: 'font-size:13px' }, pgTot ? t('Sẽ xóa {0} mục', pgTot) + ': ' + pgKinds.filter(([k]) => PG.counts[k]).map(([k, l]) => t(l.replace(/ \(.*\)$/, '')) + ' ' + PG.counts[k]).join(', ') : t('Không có mục nào trong khoảng này')) : null,
        PG.counts && pgTot ? el('button', { class: 'btn danger', onclick: () => confirmBox('Xóa vĩnh viễn?', t('Sẽ xóa {0} mục. Hệ thống tự sao lưu một bản ngay trước khi xóa, nên lỡ tay vẫn khôi phục được.', pgTot), 'Xóa', true, () => runPg(false)) }, 'Xóa vĩnh viễn') : null))));
  }
  const origin = location.origin;
  const dl = async (osKey) => {
    try {
      const r = await fetch('/api/agent-download?lang=' + MAMI.lang() + (osKey === 'windows32' ? '&os=windows32' : ''), { credentials: 'same-origin' });
      if (!r.ok) { let m = 'Lỗi ' + r.status; try { m = (await r.json()).error || m; } catch (e) { } throw new Error(m); }
      const a = el('a', { href: URL.createObjectURL(await r.blob()), download: osKey === 'windows32' ? 'MAM-Agent-x86.exe' : 'MAM-Agent.exe' }); document.body.append(a); a.click(); a.remove();
      toast('Đã tải MAM-Agent.exe');
    } catch (e) { fail(e); }
  };
  if (isSuper()) v.append(el('div', { style: 'margin-top:14px' }, card('Cách dễ nhất: tải agent đã cài sẵn', 'Windows 10, 11, Server 2016 trở lên', el('div', { style: 'display:flex;flex-direction:column;gap:10px' },
    el('div', { style: 'font-size:12.5px;color:var(--muted)' }, 'File này đã có sẵn địa chỉ server và mã đăng ký. Chép sang máy client, bấm đúp, chọn Yes ở hộp thoại quyền Administrator. Máy sẽ hiện trên Console sau vài giây. Cài ngầm không hỏi: MAM-Agent.exe /S'),
    el('div', {}, el('button', { class: 'btn primary', style: 'padding:6px 12px;font-size:12.5px', onclick: () => dl() }, 'Tải MAM-Agent.exe'))))));
  if (isSuper()) {
    let have = {}; try { have = await api('GET', '/api/agent-downloads'); } catch (e) { }
    const kq = settings && settings.enrollKey ? ' ' + settings.enrollKey : '';
    const cmd = (os, h) => el('div', { style: 'display:flex;gap:8px;align-items:flex-start;margin-top:6px' }, el('div', { class: 'pre', style: 'flex:1;min-width:0;margin:0;overflow-x:auto' }, h),
      el('button', { class: 'btn', style: 'padding:4px 10px;font-size:12px;flex:none', onclick: () => { try { navigator.clipboard.writeText(h); toast('Đã sao chép'); } catch (e) { toast('Hãy chọn và chép thủ công', 'warn'); } } }, 'Sao chép'));
    const miss = (k, what) => have[k] ? null : el('div', { style: 'font-size:12.5px;color:var(--warn);margin-top:4px' }, t('Server chưa có file {0}. Đặt file này cạnh mam-server rồi tải lại trang.', what));
    const linuxOk = have['linux-amd64'] || have['linux-arm64'], macOk = have['mac-amd64'] || have['mac-arm64'];
    v.append(el('div', { style: 'margin-top:14px' }, card('Tải agent cho hệ điều hành khác', 'Windows 32-bit, Linux, macOS, Android', el('div', { style: 'display:flex;flex-direction:column;gap:14px' },
      el('div', {}, el('b', {}, 'Windows 32-bit (bản cũ)'), el('div', { style: 'margin-top:6px' }, el('button', { class: 'btn', disabled: !have.windows32, onclick: () => dl('windows32') }, 'Tải MAM-Agent-x86.exe')), miss('windows32', 'mam-agent-x86.exe')),
      el('div', {}, el('b', {}, 'Linux (x86-64 và ARM64)'), el('div', { style: 'font-size:12.5px;color:var(--muted);margin-top:4px' }, 'Chạy dòng lệnh này trên máy Linux. Máy tự tải agent từ server rồi cài thành dịch vụ.'), cmd('linux', 'curl -fsSL ' + origin + '/install/linux.sh | sudo sh -s --' + kq), linuxOk ? null : miss('linux-amd64', 'mam-agent-linux-amd64')),
      el('div', {}, el('b', {}, 'macOS (Apple Silicon và Intel)'), el('div', { style: 'font-size:12.5px;color:var(--muted);margin-top:4px' }, 'Chạy dòng lệnh này trong Terminal của máy Mac. Cần cấp quyền Ghi màn hình cho agent nếu muốn xem màn hình từ xa.'), cmd('mac', 'curl -fsSL ' + origin + '/install/mac.sh | sudo sh -s --' + kq), macOk ? null : miss('mac-arm64', 'mam-agent-mac-arm64')),
      el('div', {}, el('b', {}, 'Android'), have.android ? el('div', { style: 'margin-top:6px' }, el('a', { class: 'btn', href: '/dl/MAM-Agent.apk' }, 'Tải MAM-Agent.apk')) : el('div', { style: 'font-size:12.5px;color:var(--muted);margin-top:4px' }, 'Chưa có file APK. App Android nằm ở thư mục agent/android trong gói cài, cần build bằng Android Studio rồi đặt file MAM-Agent.apk cạnh mam-server.'),
        el('div', { style: 'font-size:12.5px;color:var(--muted);margin-top:4px' }, t('App chỉ báo trạng thái máy và nhận tin nhắn, không xem hay điều khiển màn hình được (Android không cho phép). Mở app, nhập {0} rồi bấm Bật quản lý.', origin.replace(/^https?:\/\//, ''))))))));
  }
  v.append(el('div', { style: 'margin-top:14px' }, card('Cài thủ công bằng dòng lệnh', 'chạy bằng quyền Administrator', el('div', { style: 'display:flex;flex-direction:column;gap:10px' },
    el('div', {}, el('b', {}, 'Windows 10, 11, Server 2016 trở lên'), el('div', { class: 'pre', style: 'margin-top:6px' }, 'mam-agent.exe install -server ' + origin)),
    el('div', {}, el('b', {}, 'Windows 7, 8, Server 2008 R2 trở lên (PowerShell)'), el('div', { class: 'pre', style: 'margin-top:6px' }, 'powershell -ExecutionPolicy Bypass -File MAM-Agent.ps1 -Install -Server ' + origin)),
    el('div', {}, el('b', {}, 'Gỡ agent'), el('div', { style: 'font-size:12.5px;color:var(--muted);margin-top:4px' }, 'Chạy mam-agent.exe uninstall (hoặc MAM-Agent.ps1 -Uninstall) trên máy đó. Phải nhập tài khoản và mật khẩu Super admin, người dùng thường không gỡ được.')),
    isSuper() ? el('div', {}, field('Mã đăng ký (tùy chọn)', key, 'Nếu đặt, mọi máy phải có mã này khi cài (thêm -key MÃ vào lệnh cài). Bấm Lưu ở khung trên để áp dụng.')) : null))));
  if (isSuper()) {
    let cur = ''; try { cur = (await api('GET', '/api/data-dir')).dir; } catch (e) { }
    const curEl = el('div', { class: 'pre', style: 'margin-top:6px' }, cur);
    const np = input('Ví dụ D:\\MAMdata (thư mục mới phải trống hoặc chưa có)', 'text', '');
    v.append(el('div', { style: 'margin-top:14px' }, card('Nơi lưu dữ liệu', 'chỉ Super admin', el('div', { style: 'display:flex;flex-direction:column;gap:10px' },
      el('div', {}, el('b', {}, 'Thư mục dữ liệu hiện tại'), curEl),
      field('Chuyển dữ liệu sang thư mục mới', np, 'Server chép tài khoản, máy, nhật ký và bản sao lưu sang thư mục mới rồi dùng ngay chỗ đó, không cần chạy lại. Dữ liệu cũ được giữ nguyên để đại ca tự xóa sau khi kiểm tra.'),
      el('div', {}, el('button', { class: 'btn primary', style: 'padding:6px 12px;font-size:12.5px', onclick: async () => {
        try { const r = await api('POST', '/api/data-dir', { path: np.value }); curEl.textContent = r.dir; np.value = ''; toast('Đã chuyển dữ liệu sang thư mục mới'); } catch (e) { fail(e); } } }, 'Chuyển dữ liệu'))))));
  }
  if (isSuper()) {
    const tg = input('Token bot (nói chuyện với @BotFather để tạo)', 'text', settings.telegram || ''), tgc = input('Chat ID nhận tin (số, hoặc @tenkenh)', 'text', settings.tgChat || '');
    const wh = input('https://...', 'text', settings.webhook || '');
    const sh = input('vd smtp.gmail.com', 'text', settings.smtpHost || ''), sp = input('587', 'text', settings.smtpPort || ''), su = input('tài khoản gửi', 'text', settings.smtpUser || ''), spw = input('mật khẩu / app password', 'password', ''), st2 = input('nơi nhận, cách nhau bằng dấu phẩy', 'text', settings.smtpTo || '');
    // công tắc bật/tắt từng kênh (checked = bật = !xOff)
    const tgOn = el('input', { type: 'checkbox' }), whOn = el('input', { type: 'checkbox' }), smtpOn = el('input', { type: 'checkbox' });
    tgOn.checked = !settings.tgOff; whOn.checked = !settings.whOff; smtpOn.checked = !settings.smtpOff;
    const toggle = (cb, text) => el('label', { style: 'display:inline-flex;align-items:center;gap:6px;font-size:12px;color:var(--muted);cursor:pointer;font-weight:400;margin-left:10px' }, cb, text);
    const head = (title, cb) => el('div', { style: 'display:flex;align-items:center' }, el('b', { style: 'font-size:12.5px' }, title), toggle(cb, 'Bật gửi'));
    v.append(el('div', { style: 'margin-top:14px' }, card('Thông báo cảnh báo ra ngoài', 'gửi khi có cảnh báo mới mở hoặc yêu cầu hỗ trợ gấp', el('div', { style: 'display:flex;flex-direction:column;gap:14px' },
      el('div', {}, head('Telegram', tgOn), el('div', { class: 'row2', style: 'margin-top:8px' }, field('Token bot', tg), field('Chat ID', tgc))),
      el('div', {}, head('Webhook chung (Zalo OA qua trung gian, Slack, n8n...)', whOn), field('', wh, 'Server sẽ POST JSON {"text":"..."} tới địa chỉ này')),
      el('div', {}, head('Email (SMTP)', smtpOn), el('div', { class: 'row2', style: 'margin-top:8px' }, field('Máy chủ SMTP', sh), field('Cổng', sp), field('Tài khoản', su), field('Mật khẩu', spw, 'Để trống = giữ mật khẩu cũ'), field('Gửi tới', st2))),
      el('div', {}, el('button', { class: 'btn primary', style: 'padding:6px 12px;font-size:12.5px', onclick: async () => {
        try { await api('PUT', '/api/settings', Object.assign({}, settings, { telegram: tg.value, tgChat: tgc.value, webhook: wh.value, smtpHost: sh.value, smtpPort: sp.value, smtpUser: su.value, smtpPass: spw.value || undefined, smtpTo: st2.value, tgOff: !tgOn.checked, whOff: !whOn.checked, smtpOff: !smtpOn.checked })); toast('Đã lưu cài đặt thông báo'); settings = await api('GET', '/api/settings'); } catch (e) { fail(e); } } }, 'Lưu thông báo'))))));
  }
  {
    const backups = await api('GET', '/api/backups');
    const list2 = el('div', {});
    const renderBk = () => { list2.innerHTML = ''; list2.append(table(['Thời điểm', 'Dung lượng', ''], backups.map(b => el('tr', { class: 'nohover' }, el('td', { class: 'mono' }, fmtDT(b.time)), el('td', { class: 'mono' }, Math.round(b.size / 1024) + ' KB'), el('td', { style: 'text-align:right' }, isSuper() ? [el('a', { class: 'btn', style: 'padding:3px 9px;font-size:12px', href: '/api/backups/' + b.name }, 'Tải'), ' ', el('button', { class: 'btn', style: 'padding:3px 9px;font-size:12px', onclick: () => restoreAsk(fmtDT(b.time), '?name=' + encodeURIComponent(b.name)) }, 'Khôi phục')] : null))), 'Chưa có bản sao lưu nào')); };
    renderBk();
    v.append(el('div', { style: 'margin-top:14px' }, card('Sao lưu dữ liệu', 'tự động mỗi ngày, giữ 30 bản gần nhất, cùng ổ với dữ liệu', el('div', {}, isSuper() ? el('div', { style: 'margin-bottom:10px' }, el('button', { class: 'btn', style: 'padding:6px 12px;font-size:12.5px', onclick: async () => { try { await api('POST', '/api/backups', {}); toast('Đã sao lưu'); render(); } catch (e) { fail(e); } } }, 'Sao lưu ngay')) : null, list2))));
    if (isSuper()) v.append(el('div', { style: 'margin-top:14px' }, await mirrorCard()));
  }
  v.append(el('div', { style: 'margin-top:14px' }, card('Về MAM', null, el('div', {}, srow('Phiên bản server', (await (await fetch('/api/status')).json()).version), srow('Bản quyền', '© 2026 Nguyễn Tấn Tài (Missing)')))));
};

/* ---------- khởi động ---------- */
$('#theme').addEventListener('click', () => { const n = isDark() ? 'light' : 'dark'; try { localStorage.setItem('mam-theme', n); } catch (e) { } applyTheme(n); });
$('#logout').addEventListener('click', async () => { try { await api('POST', '/api/logout', {}); } catch (e) { } showAuth(); });
$('#menu').addEventListener('click', () => { $('#side').classList.toggle('open'); $('#scrim').classList.toggle('on'); });
$('#scrim').addEventListener('click', () => { $('#side').classList.remove('open'); $('#scrim').classList.remove('on'); });
MAMI.staticPage();
$('#theme').before(MAMI.picker());
try { const th = localStorage.getItem('mam-theme'); if (th) applyTheme(th); } catch (e) { }
(async function boot() {
  const qs = new URLSearchParams(location.search), rid = qs.get('remote');
  try {
    me = await api('GET', '/api/me');
    if (rid) { document.title = 'MAM · ' + (qs.get('n') || ''); screenViewModal({ id: rid, name: qs.get('n') || rid }, true); return; } // cửa sổ điều khiển riêng
    CONTACT = (await api('GET', '/api/contact-label')).label; enter();
  } catch (e) { showAuth(); }
})();
})();
