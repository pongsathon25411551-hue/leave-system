(function () {
  const $ = id => document.getElementById(id);
  const F = LeaveForm;
  let all = [], period = null, filter = 'all';
  UI.demoBanner();

  async function load() {
    try {
      const [b, d] = await Promise.all([LeaveAPI.call('bootstrap'), LeaveAPI.call('dashboard')]);
      $('schoolLabel').textContent = b.config.schoolName;
      const sn = b.config.schoolName || '';
      const name = document.createElement('span'); name.style.whiteSpace = 'nowrap';
      name.textContent = sn.startsWith('โรงเรียน') ? sn : 'โรงเรียน' + sn;
      $('heroTitle').replaceChildren('สถิติการลาของ', document.createElement('wbr'), name);
      period = d.period; all = d.leaves;
      $('periodLabel').textContent = F.periodLabel(period);
      const inPeriod = all.filter(l => l.fiscalYear === period.fiscalYear && l.half === period.half);
      $('kPending').textContent = all.filter(l => l.status === 'pending').length;
      $('kApproved').textContent = inPeriod.filter(l => l.status === 'approved').length;
      $('kRejected').textContent = inPeriod.filter(l => l.status === 'rejected').length;
      $('kDays').textContent = inPeriod.filter(l => l.status === 'approved').reduce((s, l) => s + (Number(l.days) || 0), 0);
      renderRows(); renderStats(d.perTeacher); renderMine();
    } catch (e) {
      UI.toast('โหลดข้อมูลไม่สำเร็จ: ' + e.message, 'error');
      $('leaveRows').innerHTML = `<tr><td colspan="4" class="empty">โหลดข้อมูลไม่สำเร็จ <button class="btn btn-outline" onclick="location.reload()">ลองใหม่</button></td></tr>`;
    }
  }

  function renderRows() {
    const rows = all.filter(l => filter === 'all' || l.status === filter);
    if (!rows.length) {
      $('leaveRows').innerHTML = `<tr><td colspan="4"><div class="empty"><svg viewBox="0 0 24 24"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/></svg><p>ยังไม่มีใบลาในหมวดนี้</p></div></td></tr>`;
      return;
    }
    $('leaveRows').innerHTML = rows.map(l => `<tr>
      <td data-k="name" style="white-space:nowrap">${UI.esc(l.teacherName)}</td>
      <td data-k="type">${F.TYPE_LABEL[l.type] || ''}</td>
      <td data-k="dates">${F.thaiDateShort(l.startDate)}${l.endDate !== l.startDate ? ' – ' + F.thaiDateShort(l.endDate) : ''}<br><small style="color:var(--muted-fg)">${l.days} วัน</small></td>
      <td data-k="status"><div class="st-cell">${UI.statusChip(l.status)}${l.status === 'approved' && l.token
        ? `<a class="view-link" href="${LeaveAPI.shareUrl(l.id, l.token)}" aria-label="ดูใบลาของ ${UI.esc(l.teacherName)}"><svg viewBox="0 0 24 24"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>ดูใบลา</a>` : ''}</div></td></tr>`).join('');
  }

  function renderStats(list) {
    if (!list.length) { $('statRows').innerHTML = '<tr><td colspan="4" class="empty">ยังไม่มีรายชื่อครู</td></tr>'; return; }
    const tot = t => t.stats.sick.days + t.stats.personal.days + t.stats.maternity.days;
    const max = Math.max(1, ...list.map(tot));
    $('statRows').innerHTML = list.map(t => `<tr><td>${UI.esc(t.name)}<div class="bar" role="img" aria-label="รวม ${tot(t)} วัน"><i style="width:${Math.round(tot(t) / max * 100)}%"></i></div></td>
      <td class="num">${t.stats.sick.days}<small style="color:var(--muted-fg)"> (${t.stats.sick.times})</small></td>
      <td class="num">${t.stats.personal.days}<small style="color:var(--muted-fg)"> (${t.stats.personal.times})</small></td>
      <td class="num">${t.stats.maternity.days}<small style="color:var(--muted-fg)"> (${t.stats.maternity.times})</small></td></tr>`).join('')
      + '<tr><td colspan="4" class="hint">ตัวเลข = วัน, (ในวงเล็บ) = ครั้ง</td></tr>';
  }

  async function renderMine() {
    let mine = LeaveAPI.myList();
    const empty = '<p class="empty" style="padding:16px">ยังไม่มีใบลาจากเครื่องนี้</p>';
    if (!mine.length) { $('mineList').innerHTML = empty; return; }
    const status = {};
    try {
      (await LeaveAPI.call('myLeaves', { ids: mine.map(m => m.id).join(',') })).forEach(s => { status[s.id] = s; });
      // ใบที่ถูกลบออกจากฐานข้อมูลแล้ว → เอาออกจากรายการเงียบ ๆ
      const gone = mine.filter(m => !status[m.id]).map(m => m.id);
      if (gone.length) { LeaveAPI.removeMine(gone); mine = mine.filter(m => status[m.id]); }
    } catch (e) { /* ออฟไลน์: แสดงรายการเดิมโดยไม่มีสถานะ */ }
    if (!mine.length) { $('mineList').innerHTML = empty; return; }
    $('mineList').innerHTML = mine.slice(0, 8).map(m => {
      const s = status[m.id];
      const chip = s ? UI.statusChip(s.status) : '';
      const reason = s && s.status === 'rejected' && s.rejectReason && s.rejectReason !== '-'
        ? `<small style="color:var(--danger)">เหตุผล: ${UI.esc(s.rejectReason)} — กรุณากรอกใหม่</small>`
        : (s && s.status === 'rejected' ? '<small style="color:var(--danger)">กรุณากรอกใบลาใหม่</small>' : '');
      return `<div class="mine-item"><div class="meta"><a href="${LeaveAPI.shareUrl(m.id, m.token)}"><strong>${F.TYPE_LABEL[m.type]}</strong></a>
        <small>${F.thaiDateShort(m.startDate)}${m.endDate !== m.startDate ? ' – ' + F.thaiDateShort(m.endDate) : ''} · ${m.days} วัน · ${UI.esc(m.name)}</small>${reason}</div>${chip}</div>`;
    }).join('');
  }

  document.querySelectorAll('.tab').forEach(b => b.onclick = () => {
    filter = b.dataset.f;
    document.querySelectorAll('.tab').forEach(x => x.setAttribute('aria-pressed', x === b));
    renderRows();
  });
  load();
})();
