(function () {
  const $ = id => document.getElementById(id);
  const F = LeaveForm;
  const q = new URLSearchParams(location.search);
  const id = q.get('id'), token = q.get('t');
  const st = { leave: null, teacherSigImg: null, mode: null, pin: '', savedSig: null, sigTab: 'saved' };
  let pad = null;
  UI.demoBanner();

  async function load() {
    if (!id || !token) return fail('ลิงก์ไม่สมบูรณ์ กรุณาขอลิงก์ใหม่จากครูผู้ขอลา');
    try {
      st.leave = await LeaveAPI.call('getLeave', { id, t: token });
    } catch (e) { return fail(e.message); }
    const L = st.leave;
    $('loading').hidden = true; $('content').hidden = false;
    $('statusChip').innerHTML = UI.statusChip(L.status);
    if (L.status === 'rejected' || !L.form) {
      $('sumList').innerHTML = '';
      $('rejectNote').hidden = false;
      $('rejectNote').textContent = 'ใบลานี้ไม่ได้รับอนุญาต' + (L.rejectReason && L.rejectReason !== '-' ? ' · เหตุผล: ' + L.rejectReason : '') + ' · ข้อมูลและไฟล์ถูกลบแล้ว ครูต้องกรอกใบลาใหม่';
      document.querySelector('.zoom-hint').hidden = true; $('openViewer').hidden = true;
      return;
    }
    const f = L.form;
    document.title = `ใบลา ${f.teacherName} · ${L.status === 'pending' ? 'รอ ผอ. พิจารณา' : 'อนุญาตแล้ว'}`;
    $('schoolLabel').textContent = (f.config && f.config.schoolName) || 'คำขออนุญาตลา';
    $('sumList').innerHTML = `
      <dt>ผู้ขอลา</dt><dd>${UI.esc(f.teacherName)}</dd>
      <dt>ตำแหน่ง</dt><dd>${UI.esc(f.position)}</dd>
      <dt>ขอ</dt><dd>${F.TYPE_LABEL[f.type]}${f.reason ? ' · เนื่องจาก ' + UI.esc(f.reason) : ''}</dd>
      <dt>วันที่ลา</dt><dd>${F.thaiDate(f.startDate)}${f.endDate !== f.startDate ? ' – ' + F.thaiDate(f.endDate) : ''}</dd>
      <dt>มีกำหนด</dt><dd>${f.days} วัน</dd>
      <dt>ลามาแล้วช่วงนี้</dt><dd>${statLine(f.stats)}</dd>
      <dt>ติดต่อ</dt><dd><a href="tel:${UI.esc(f.phone)}">${UI.esc(f.phone)}</a></dd>`;
    st.teacherSigImg = await F.loadImage(L.teacherSignature);
    st.dirSigImg = await F.loadImage(L.directorSignature);
    await draw();
    if (L.status === 'pending') {
      $('actionBar').hidden = false;
      $('actionSummary').textContent = `${f.teacherName} · ${F.TYPE_LABEL[f.type]} ${f.days} วัน`;
    } else if (L.status === 'approved') {
      $('doneBar').hidden = false;
      $('doneSummary').textContent = 'อนุญาตแล้ว' + (L.decidedAt ? ' เมื่อ ' + F.thaiDate(L.decidedAt.slice(0, 10)) : '');
    }
  }
  function statLine(s) {
    if (!s) return '-';
    const p = [['sick', 'ป่วย'], ['personal', 'กิจ'], ['maternity', 'คลอด']].map(([k, l]) => `${l} ${s[k].days} วัน`);
    return p.join(' · ');
  }
  function fail(msg) { $('loading').hidden = true; $('errorBox').hidden = false; $('errorMsg').textContent = msg; }

  function data(decision) {
    const f = st.leave.form;
    const dec = decision || (f.decision ? Object.assign({}, f.decision, { sigImg: st.dirSigImg }) : null);
    return Object.assign({}, f, { teacherSigImg: st.teacherSigImg, decision: dec });
  }
  async function draw(decision) {
    const cv = $('viewCanvas');
    const w = cv.getBoundingClientRect().width || 760;
    await F.render(cv, data(decision), Math.min(4, (w / F.W) * Math.max(window.devicePixelRatio || 1, 1.5)));
  }

  /* ---------- เต็มจอ ---------- */
  $('openViewer').onclick = async () => {
    const cv = document.createElement('canvas');
    await F.render(cv, data(), 3);
    $('viewerImg').src = cv.toDataURL('image/jpeg', 0.92);
    $('viewer').classList.add('open'); document.body.classList.add('modal-open'); $('closeViewer').focus();
  };
  function closeViewer() { $('viewer').classList.remove('open'); document.body.classList.remove('modal-open'); $('openViewer').focus(); }
  $('closeViewer').onclick = closeViewer;
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && $('viewer').classList.contains('open')) closeViewer(); });

  /* ---------- PIN ---------- */
  function openPin(mode) {
    st.mode = mode;
    $('pin').value = ''; $('pinField').classList.remove('invalid');
    $('pinTitle').textContent = mode === 'approve' ? 'ยืนยันตัวตน ผอ.' : 'ไม่อนุญาตใบลา';
    $('pinLead').textContent = mode === 'approve' ? 'ใส่ PIN 4 หลักเพื่ออนุญาตใบลา' : 'ใส่ PIN 4 หลัก (ระบุเหตุผลหรือไม่ก็ได้)';
    $('reasonWrap').hidden = mode !== 'reject'; $('reasonWrap').classList.remove('invalid');
    $('pinOk').textContent = mode === 'approve' ? 'ถัดไป' : 'ยืนยันไม่อนุญาต';
    $('pinOk').className = 'btn ' + (mode === 'approve' ? 'btn-primary' : 'btn-danger-solid');
    UI.openModal('dlgPin'); setTimeout(() => $('pin').focus(), 50);
  }
  $('btnApprove').onclick = () => openPin('approve');
  $('btnReject').onclick = () => openPin('reject');
  $('pin').addEventListener('input', e => { e.target.value = e.target.value.replace(/\D/g, '').slice(0, 4); $('pinField').classList.remove('invalid'); });

  $('pinForm').addEventListener('submit', async e => {
    e.preventDefault();
    const pin = $('pin').value;
    if (!/^\d{4}$/.test(pin)) { $('pinErr').textContent = 'กรุณาใส่ PIN 4 หลัก'; $('pinField').classList.add('invalid'); $('pin').focus(); return; }
    const btn = $('pinOk');
    if (st.mode === 'reject') {
      const reason = $('rejectReason').value.trim() || '-';
      UI.busy(btn, true, 'กำลังบันทึก…');
      try {
        await LeaveAPI.call('decide', { id, t: token, pin, decision: 'reject', reason }, true);
        UI.closeModal('dlgPin');
        showResult(false);
      } catch (err) { pinError(err); } finally { UI.busy(btn, false); }
      return;
    }
    UI.busy(btn, true, 'กำลังตรวจสอบ…');
    try {
      const r = await LeaveAPI.call('verifyPin', { pin }, true);
      st.pin = pin; st.savedSig = r.directorSignature;
      UI.closeModal('dlgPin');
      openSign();
    } catch (err) { pinError(err); } finally { UI.busy(btn, false); }
  });
  function pinError(err) {
    $('pinErr').textContent = err.message; $('pinField').classList.add('invalid');
    $('pin').value = ''; $('pin').focus();
  }

  /* ---------- ลายเซ็น ผอ. ---------- */
  function openSign() {
    const has = !!st.savedSig;
    $('tabSaved').hidden = !has;
    if (has) $('savedSigBox').querySelector('img').src = st.savedSig;
    $('saveSig').checked = !has;
    UI.openModal('dlgSign');
    if (!pad) {
      pad = UI.SignaturePad($('dirPad'));
      pad.onChange(() => { $('dirPh').hidden = !pad.isEmpty(); });
      $('dirClear').onclick = () => { pad.clear(); livePreview(); };
      $('dirPad').addEventListener('pointerup', () => { clearTimeout(st.lpTimer); st.lpTimer = setTimeout(livePreview, 40); });
      $('dlgSign').addEventListener('close', () => { if (st.leave.status === 'pending') draw(); });
    }
    setTab(has ? 'saved' : 'live');
  }
  function setTab(t) {
    st.sigTab = t;
    $('tabSaved').setAttribute('aria-selected', t === 'saved'); $('tabLive').setAttribute('aria-selected', t === 'live');
    $('panelSaved').hidden = t !== 'saved'; $('panelLive').hidden = t !== 'live';
    if (t === 'live') requestAnimationFrame(() => pad.resize());
    livePreview();
  }
  /** วาดลายเซ็นลงใบลาทันที: ทั้งภาพย่อในกล่องเซ็น และใบลาหลักด้านหลัง */
  async function livePreview() {
    if (!pad) return;
    const url = st.sigTab === 'saved' ? st.savedSig : pad.toDataURL();
    const decision = { result: 'approve', date: UI.todayISO(), sigImg: await F.loadImage(url) };
    const full = document.createElement('canvas');
    const S = 3;
    await F.render(full, data(decision), S);
    // ตัดเฉพาะส่วน ผอ. (เห็นสมควร → คำสั่ง)
    const x = 330 * S, y = 478 * S, w = 250 * S, h = 320 * S;
    const pv = $('signPreview'); pv.width = w; pv.height = h;
    pv.getContext('2d').drawImage(full, x, y, w, h, 0, 0, w, h);
    draw(decision);
  }
  $('tabSaved').onclick = () => setTab('saved');
  $('tabLive').onclick = () => setTab('live');

  $('btnSignOk').onclick = async () => {
    const sigUrl = st.sigTab === 'saved' ? st.savedSig : pad.toDataURL();
    if (!sigUrl) { UI.toast('กรุณาเซ็นชื่อก่อน', 'error'); return; }
    const btn = $('btnSignOk'); UI.busy(btn, true, 'กำลังบันทึก…');
    try {
      const decision = { result: 'approve', date: UI.todayISO(), sigImg: await F.loadImage(sigUrl) };
      const pdf = await F.toPdfBase64(data(decision));
      await LeaveAPI.call('decide', { id, t: token, pin: st.pin, decision: 'approve', signature: sigUrl,
        saveSignature: st.sigTab === 'live' && $('saveSig').checked, decisionDate: decision.date, pdf }, true);
      st.approvedPdf = pdf;
      UI.closeModal('dlgSign');
      showResult(true);
    } catch (err) { UI.toast('บันทึกไม่สำเร็จ: ' + err.message, 'error'); }
    finally { UI.busy(btn, false); }
  };

  function showResult(ok) {
    $('resIcon').className = 'result-icon ' + (ok ? 'ok' : 'no');
    $('resIcon').innerHTML = ok ? '<svg viewBox="0 0 24 24"><path d="m5 12 5 5L20 7"/></svg>' : '<svg viewBox="0 0 24 24"><path d="M18 6 6 18M6 6l12 12"/></svg>';
    $('resTitle').textContent = ok ? 'อนุญาตเรียบร้อย' : 'บันทึก "ไม่อนุญาต" แล้ว';
    $('resText').textContent = ok ? 'ใบลาและจำนวนวันลาถูกบันทึกในฐานข้อมูลแล้ว ครูดาวน์โหลดไฟล์ได้จากลิงก์เดิม'
      : 'ไฟล์ใบลาถูกลบและไม่นับในสถิติ ครูจะเห็นเหตุผลใน Dashboard';
    UI.openModal('dlgResult');
    $('dlgResult').addEventListener('close', () => location.reload(), { once: true });
  }

  $('btnPdf').onclick = async () => {
    const btn = $('btnPdf'); UI.busy(btn, true, 'กำลังโหลด…');
    try {
      const r = await LeaveAPI.call('getPdf', { id, t: token });
      UI.downloadBase64(r.base64, r.name.endsWith('.pdf') ? r.name : r.name + '.pdf');
    } catch (e) { UI.toast(e.message, 'error'); } finally { UI.busy(btn, false); }
  };

  document.querySelectorAll('[data-close]').forEach(b => b.onclick = () => b.closest('dialog').close());
  load();
})();
