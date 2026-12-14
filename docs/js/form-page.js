(function () {
  const $ = id => document.getElementById(id);
  const F = LeaveForm;
  const state = {
    config: {}, teachers: [], ctx: null, ctxKey: '', sigMode: 'draw', uploadedSig: null, sigImg: null,
    daysTouched: false, lastPdf: null, result: null,
  };
  const pad = UI.SignaturePad($('sigPad'));
  UI.demoBanner();

  /* ---------- init ---------- */
  async function init() {
    $('docDate').value = UI.todayISO();
    try {
      const b = await LeaveAPI.call('bootstrap');
      state.config = b.config; state.teachers = b.teachers;
      $('schoolLabel').textContent = b.config.schoolName;
      $('writeAt').value = b.config.writeAt || b.config.schoolName;
      $('affiliation').value = b.config.affiliation || '';
      const sel = $('teacherId');
      sel.innerHTML = '<option value="">— เลือกชื่อ —</option>' + b.teachers
        .map(t => `<option value="${UI.esc(t.id)}">${UI.esc(t.prefix + t.firstName + ' ' + t.lastName)}</option>`).join('');
    } catch (e) {
      UI.toast('โหลดข้อมูลไม่สำเร็จ: ' + e.message, 'error');
      $('teacherId').innerHTML = '<option value="">โหลดรายชื่อไม่สำเร็จ — ลองรีเฟรช</option>';
    }
    updatePosition(); schedule();
  }

  /* ---------- อ่านค่าฟอร์ม ---------- */
  function teacher() { return state.teachers.find(t => t.id === $('teacherId').value); }
  function type() { const r = document.querySelector('input[name=type]:checked'); return r ? r.value : ''; }
  function formData() {
    const t = teacher();
    return {
      writeAt: $('writeAt').value.trim(), docDate: $('docDate').value,
      teacherId: t ? t.id : '', teacherName: t ? t.prefix + t.firstName + ' ' + t.lastName : '',
      positionRaw: $('position').value.trim(), level: $('level').value,
      position: t ? F.positionText($('position').value.trim(), $('level').value) : '',
      affiliation: $('affiliation').value.trim(), type: type(),
      reason: type() === 'maternity' ? '' : $('reason').value.trim(),
      startDate: $('startDate').value, endDate: $('endDate').value, days: Number($('days').value) || 0,
      phone: $('phone').value.replace(/[^\d]/g, ''),
      prevLeave: state.ctx ? state.ctx.prevLeave : undefined,
      stats: state.ctx ? state.ctx.stats : null,
    };
  }
  function renderData() {
    const d = formData();
    return Object.assign(d, { config: state.config, teacherSigImg: state.sigImg, phone: formatPhone(d.phone) });
  }
  function formatPhone(p) { return p.length === 10 ? `${p.slice(0, 3)}-${p.slice(3, 6)}-${p.slice(6)}` : p; }

  /* ---------- พรีวิวสด ---------- */
  let timer = null, rendering = false, again = false;
  function schedule() { clearTimeout(timer); timer = setTimeout(draw, 90); }
  async function draw() {
    if (rendering) { again = true; return; }
    rendering = true;
    const cv = $('previewCanvas');
    const w = cv.getBoundingClientRect().width || 460;
    const scale = Math.min(4, (w / F.W) * Math.max(window.devicePixelRatio || 1, 1.5));
    await F.render(cv, renderData(), scale);
    rendering = false;
    updateBar();
    if (again) { again = false; draw(); }
  }
  function updateBar() {
    const d = formData();
    const parts = [d.teacherName, d.type && F.TYPE_LABEL[d.type], d.days ? d.days + ' วัน' : ''].filter(Boolean);
    $('barSummary').textContent = parts.length ? parts.join(' · ') : 'ยังไม่ได้กรอกข้อมูล';
  }

  /* ---------- เมื่อเลือกครู ---------- */
  async function onTeacher() {
    const t = teacher();
    if (t) {
      $('position').value = t.position || 'ครู';
      $('level').value = t.level && F.LEVELS[t.level] !== undefined && t.level !== 'ไม่มี' ? t.level : 'คศ.1';
      if (t.phone) $('phone').value = t.phone;
    }
    updatePosition();
    await loadContext();
  }
  async function loadContext() {
    const t = teacher(); const docDate = $('docDate').value || UI.todayISO();
    const key = (t ? t.id : '') + '|' + docDate;
    if (!t) { state.ctx = null; renderDbInfo(); schedule(); return; }
    if (key === state.ctxKey) return;
    state.ctxKey = key;
    $('dbInfo').innerHTML = '<div class="skeleton" style="height:22px;margin-bottom:8px"></div><div class="skeleton" style="height:80px"></div>';
    try {
      const ctx = await LeaveAPI.call('teacherContext', { teacherId: t.id, docDate });
      if (state.ctxKey !== key) return;
      state.ctx = ctx;
    } catch (e) { state.ctx = null; UI.toast('ดึงข้อมูลการลาไม่สำเร็จ: ' + e.message, 'error'); }
    renderDbInfo(); schedule();
  }
  function renderDbInfo() {
    const box = $('dbInfo'); const c = state.ctx;
    if (!c) { box.innerHTML = '<p class="hint" style="margin:0">เลือกชื่อผู้ขอลาก่อน</p>'; return; }
    const pv = c.prevLeave;
    const prev = pv
      ? `${F.TYPE_LABEL[pv.type]} · ${F.thaiDate(pv.startDate)} – ${F.thaiDate(pv.endDate)} (${pv.days} วัน)`
      : 'ยังไม่มีประวัติการลา';
    const row = (k, label) => `<tr><td>${label}</td><td>${c.stats[k].times}</td><td>${c.stats[k].days}</td></tr>`;
    box.innerHTML = `<dl><dt>ลาครั้งสุดท้าย</dt><dd>${UI.esc(prev)}</dd><dt>ช่วงที่นับสถิติ</dt><dd>${UI.esc(F.periodLabel(c.period))}</dd></dl>
      <table class="mini-table"><thead><tr><th>ประเภท</th><th>ลามาแล้ว (ครั้ง)</th><th>รวม (วัน)</th></tr></thead>
      <tbody>${row('sick', 'ป่วย')}${row('personal', 'กิจส่วนตัว')}${row('maternity', 'คลอดบุตร')}</tbody></table>`;
  }

  function updatePosition() {
    const t = teacher();
    $('positionPreview').textContent = 'จะแสดงในใบลาว่า: ' + F.positionText($('position').value.trim(), $('level').value);
    if (!t) $('positionPreview').textContent = '';
  }

  function onType() {
    const tp = type();
    $('reasonField').hidden = !tp || tp === 'maternity';
    if (!state.daysTouched) autoDays();
    $('typeField').classList.remove('invalid');
  }
  function autoDays() {
    const n = F.countDays($('startDate').value, $('endDate').value, type() || 'sick');
    $('days').value = n || '';
  }

  /* ---------- ลายเซ็น ---------- */
  pad.onChange(async () => {
    $('sigPh').hidden = !pad.isEmpty();
    if (state.sigMode !== 'draw') return;
    await refreshSig();
  });
  let sigTimer = null;
  $('sigPad').addEventListener('pointerup', () => { clearTimeout(sigTimer); sigTimer = setTimeout(refreshSig, 60); });
  async function refreshSig() {
    const url = state.sigMode === 'draw' ? pad.toDataURL() : state.uploadedSig;
    state.sigImg = await F.loadImage(url);
    state.sigUrl = url;
    if (url) $('sigField').classList.remove('invalid');
    schedule();
  }
  $('sigClear').onclick = () => { pad.clear(); refreshSig(); };
  function setSigMode(mode) {
    state.sigMode = mode;
    $('tabDraw').setAttribute('aria-selected', mode === 'draw');
    $('tabUpload').setAttribute('aria-selected', mode === 'upload');
    $('sigDraw').hidden = mode !== 'draw'; $('sigUpload').hidden = mode !== 'upload';
    if (mode === 'draw') pad.resize();
    refreshSig();
  }
  $('tabDraw').onclick = () => setSigMode('draw');
  $('tabUpload').onclick = () => setSigMode('upload');
  $('sigFile').onchange = async e => {
    const file = e.target.files[0]; if (!file) return;
    try {
      state.uploadedSig = await UI.signatureFromFile(file);
      const p = $('sigUpPreview'); p.hidden = false; p.querySelector('img').src = state.uploadedSig;
      refreshSig();
    } catch (err) { UI.toast(err.message, 'error'); }
    e.target.value = '';
  };

  /* ---------- events ---------- */
  $('leaveForm').addEventListener('input', e => {
    const f = e.target.closest('.field'); if (f) f.classList.remove('invalid');
    if (e.target.id === 'days') state.daysTouched = true;
    if (e.target.id === 'startDate' || e.target.id === 'endDate') {
      if (e.target.id === 'startDate' && (!$('endDate').value || $('endDate').value < $('startDate').value)) $('endDate').value = $('startDate').value;
      state.daysTouched = false; autoDays();
    }
    if (e.target.id === 'position' || e.target.id === 'level') updatePosition();
    schedule();
  });
  $('leaveForm').addEventListener('change', e => {
    if (e.target.name === 'type') onType();
    if (e.target.id === 'teacherId') onTeacher();
    if (e.target.id === 'docDate') loadContext();
    if (e.target.id === 'level') updatePosition();
    schedule();
  });
  $('leaveForm').addEventListener('submit', e => e.preventDefault());
  window.addEventListener('resize', schedule);

  /* ---------- ตรวจสอบ ---------- */
  function validate() {
    const d = formData(); const bad = [];
    const mark = (id, cond) => { const el = $(id); const f = el.closest('.field') || el; f.classList.toggle('invalid', !cond); if (!cond) bad.push(el); };
    mark('writeAt', !!d.writeAt);
    mark('docDate', !!d.docDate);
    mark('teacherId', !!d.teacherId);
    mark('affiliation', !!d.affiliation);
    mark('typeField', !!d.type);
    if (d.type && d.type !== 'maternity') mark('reason', !!d.reason);
    mark('startDate', !!d.startDate);
    mark('endDate', !!d.endDate && d.endDate >= d.startDate);
    mark('days', d.days > 0);
    mark('phone', /^\d{9,10}$/.test(d.phone));
    mark('sigField', !!state.sigUrl);
    if (bad.length) {
      const first = bad[0];
      first.scrollIntoView({ behavior: 'smooth', block: 'center' });
      const focusable = first.matches('input,select') ? first : first.querySelector('input,select,button,canvas');
      if (focusable) setTimeout(() => focusable.focus({ preventScroll: true }), 300);
      UI.toast(`กรอกข้อมูลยังไม่ครบ ${bad.length} รายการ`, 'error');
      return false;
    }
    if (!state.ctx) { UI.toast('กำลังดึงข้อมูลการลาจากฐานข้อมูล กรุณารอสักครู่', 'error'); return false; }
    return true;
  }

  $('btnReview').onclick = async () => {
    if (!validate()) return;
    const btn = $('btnReview'); UI.busy(btn, true, 'กำลังเตรียม…');
    try {
      const d = renderData();
      const cv = document.createElement('canvas');
      await F.render(cv, d, 2.2);
      $('confirmImg').src = cv.toDataURL('image/jpeg', 0.92);
      $('confirmSummary').innerHTML = `<dl>
        <dt>ผู้ขอลา</dt><dd>${UI.esc(d.teacherName)} (${UI.esc(d.position)})</dd>
        <dt>ประเภท</dt><dd>${F.TYPE_LABEL[d.type]}${d.reason ? ' · ' + UI.esc(d.reason) : ''}</dd>
        <dt>วันที่ลา</dt><dd>${F.thaiDate(d.startDate)} – ${F.thaiDate(d.endDate)} (${d.days} วัน)</dd>
        <dt>โทร</dt><dd>${UI.esc(d.phone)}</dd></dl>`;
      UI.openModal('dlgConfirm');
    } finally { UI.busy(btn, false); }
  };

  $('btnSubmit').onclick = async () => {
    const btn = $('btnSubmit'); UI.busy(btn, true, 'กำลังบันทึก…');
    try {
      const d = renderData();
      const pdf = await F.toPdfBase64(d);
      const form = formData(); form.phone = d.phone; form.config = state.config;
      const res = await LeaveAPI.call('submit', { form, signature: state.sigUrl, pdf }, true);
      state.lastPdf = pdf; state.result = res;
      LeaveAPI.addMine({ id: res.id, token: res.token, name: form.teacherName, type: form.type,
        startDate: form.startDate, endDate: form.endDate, days: form.days, createdAt: new Date().toISOString() });
      UI.closeModal('dlgConfirm');
      showDone(res, form);
    } catch (e) { UI.toast('บันทึกไม่สำเร็จ: ' + e.message, 'error'); }
    finally { UI.busy(btn, false); }
  };

  function showDone(res, form) {
    const url = LeaveAPI.shareUrl(res.id, res.token);
    const msg = `เรียน ผอ. ${form.teacherName} ขออนุญาต${F.TYPE_LABEL[form.type]} ${F.thaiDate(form.startDate)}` +
      (form.endDate !== form.startDate ? ` – ${F.thaiDate(form.endDate)}` : '') + ` (${form.days} วัน)\nกดเพื่อพิจารณาใบลา: ${url}`;
    $('shareLink').value = url;
    $('shareLine').href = 'https://line.me/R/share?text=' + encodeURIComponent(msg);
    $('shareNative').hidden = !navigator.share;
    $('shareNative').onclick = () => navigator.share({ title: 'ใบลา ' + form.teacherName, text: msg.split('\n')[0], url }).catch(() => {});
    $('copyLink').onclick = async () => {
      try { await navigator.clipboard.writeText(msg); UI.toast('คัดลอกข้อความและลิงก์แล้ว', 'success'); }
      catch (e) { $('shareLink').select(); document.execCommand('copy'); UI.toast('คัดลอกลิงก์แล้ว', 'success'); }
    };
    $('btnDownload').onclick = () => UI.downloadBase64(state.lastPdf, `ใบลา_${form.teacherName}_${form.startDate}.pdf`);
    UI.openModal('dlgDone');
  }

  document.querySelectorAll('[data-close]').forEach(b => b.onclick = () => b.closest('dialog').close());
  $('toPreview').onclick = e => { e.preventDefault(); $('preview').scrollIntoView({ behavior: 'smooth' }); };

  init();
})();
