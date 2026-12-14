/* ส่วนประกอบที่ใช้ร่วมกัน: แผ่นเซ็นชื่อ, อัปโหลดลายเซ็น, toast, modal, ดาวน์โหลด */
(function () {
  /* ---------- แผ่นเซ็นชื่อ ---------- */
  function SignaturePad(canvas) {
    const ctx = canvas.getContext('2d');
    let drawing = false, pts = [], empty = true;
    const listeners = [];
    function resize() {
      const r = canvas.getBoundingClientRect();
      const dpr = Math.max(window.devicePixelRatio || 1, 2);
      const snapshot = empty ? null : canvas.toDataURL();
      canvas.width = Math.round(r.width * dpr); canvas.height = Math.round(r.height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.strokeStyle = '#0b2a8a';
      if (snapshot) { const im = new Image(); im.onload = () => ctx.drawImage(im, 0, 0, r.width, r.height); im.src = snapshot; }
    }
    function pos(e) { const r = canvas.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top, p: e.pressure || 0.5 }; }
    canvas.addEventListener('pointerdown', e => {
      e.preventDefault(); canvas.setPointerCapture(e.pointerId); drawing = true; pts = [pos(e)];
      const p = pts[0]; ctx.beginPath(); ctx.arc(p.x, p.y, 1.2, 0, Math.PI * 2); ctx.fillStyle = '#0b2a8a'; ctx.fill();
    });
    canvas.addEventListener('pointermove', e => {
      if (!drawing) return; e.preventDefault();
      const events = e.getCoalescedEvents ? e.getCoalescedEvents() : [e];
      events.forEach(ev => {
        pts.push(pos(ev));
        if (pts.length < 3) return;
        const [a, b, c] = pts.slice(-3);
        ctx.lineWidth = e.pointerType === 'pen' ? 1.4 + b.p * 2.2 : 2.6;
        ctx.beginPath();
        ctx.moveTo((a.x + b.x) / 2, (a.y + b.y) / 2);
        ctx.quadraticCurveTo(b.x, b.y, (b.x + c.x) / 2, (b.y + c.y) / 2);
        ctx.stroke();
      });
      if (empty) { empty = false; listeners.forEach(f => f()); }
    });
    ['pointerup', 'pointercancel', 'pointerleave'].forEach(n => canvas.addEventListener(n, () => { drawing = false; pts = []; }));
    window.addEventListener('resize', resize);
    requestAnimationFrame(resize);
    return {
      resize,
      clear() { ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, canvas.width, canvas.height); ctx.restore(); empty = true; listeners.forEach(f => f()); },
      isEmpty: () => empty,
      onChange(f) { listeners.push(f); },
      toDataURL() { return empty ? null : trimCanvas(canvas); },
    };
  }

  /** ตัดขอบว่างและคืน PNG พื้นโปร่งใส */
  function trimCanvas(src) {
    const ctx = src.getContext('2d');
    const { width: w, height: h } = src;
    const data = ctx.getImageData(0, 0, w, h).data;
    let x0 = w, y0 = h, x1 = 0, y1 = 0;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      if (data[(y * w + x) * 4 + 3] > 10) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    }
    if (x1 < x0) return null;
    const pad = 6, out = document.createElement('canvas');
    out.width = x1 - x0 + pad * 2; out.height = y1 - y0 + pad * 2;
    out.getContext('2d').drawImage(src, x0 - pad, y0 - pad, out.width, out.height, 0, 0, out.width, out.height);
    // ย่อให้ไม่เกินกว้าง 800px เพื่อให้ไฟล์เล็ก
    if (out.width > 800) {
      const k = 800 / out.width, sm = document.createElement('canvas');
      sm.width = 800; sm.height = Math.round(out.height * k);
      sm.getContext('2d').drawImage(out, 0, 0, sm.width, sm.height);
      return sm.toDataURL('image/png');
    }
    return out.toDataURL('image/png');
  }

  /** ไฟล์ลายเซ็นที่อัปโหลด (PNG/JPG/PDF) → PNG โปร่งใส ตัดขอบ */
  async function signatureFromFile(file) {
    let canvas = document.createElement('canvas');
    if (file.type === 'application/pdf' || /\.pdf$/i.test(file.name)) {
      await loadScript('https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js');
      window.pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
      const doc = await window.pdfjsLib.getDocument({ data: await file.arrayBuffer() }).promise;
      const page = await doc.getPage(1);
      const vp = page.getViewport({ scale: 2.5 });
      canvas.width = vp.width; canvas.height = vp.height;
      await page.render({ canvasContext: canvas.getContext('2d'), viewport: vp }).promise;
    } else {
      const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = URL.createObjectURL(file); });
      const k = Math.min(1, 1600 / img.width);
      canvas.width = Math.round(img.width * k); canvas.height = Math.round(img.height * k);
      canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
    }
    // พื้นขาว → โปร่งใส, เส้นเข้ม → คงไว้
    const ctx = canvas.getContext('2d');
    const im = ctx.getImageData(0, 0, canvas.width, canvas.height); const d = im.data;
    for (let i = 0; i < d.length; i += 4) {
      const lum = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
      if (d[i + 3] < 10 || lum > 215) d[i + 3] = 0;
      else if (lum > 160) d[i + 3] = Math.round(d[i + 3] * (215 - lum) / 55);
    }
    ctx.putImageData(im, 0, 0);
    const out = trimCanvas(canvas);
    if (!out) throw new Error('ไม่พบลายเซ็นในไฟล์ (ลองใช้ไฟล์ที่เป็นเส้นหมึกเข้มบนพื้นขาว)');
    return out;
  }

  const loaded = {};
  function loadScript(src) {
    if (!loaded[src]) loaded[src] = new Promise((res, rej) => {
      const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = () => rej(new Error('โหลดไลบรารีไม่สำเร็จ')); document.head.appendChild(s);
    });
    return loaded[src];
  }

  /* ---------- toast ---------- */
  function toast(msg, kind) {
    let box = document.getElementById('toasts');
    if (!box) { box = document.createElement('div'); box.id = 'toasts'; box.setAttribute('aria-live', 'polite'); document.body.appendChild(box); }
    const t = document.createElement('div'); t.className = 'toast ' + (kind || ''); t.textContent = msg; box.appendChild(t);
    setTimeout(() => { t.classList.add('out'); setTimeout(() => t.remove(), 250); }, kind === 'error' ? 5000 : 3200);
  }

  /* ---------- modal (ใช้ <dialog>) ---------- */
  function openModal(id) {
    const d = document.getElementById(id);
    if (!d.open) d.showModal();
    document.body.classList.add('modal-open');
    d.addEventListener('close', () => document.body.classList.remove('modal-open'), { once: true });
    return d;
  }
  function closeModal(id) { const d = document.getElementById(id); if (d.open) d.close(); }

  function busy(btn, on, label) {
    if (!btn) return;
    if (on) { btn.dataset.label = btn.innerHTML; btn.disabled = true; btn.innerHTML = '<span class="spinner" aria-hidden="true"></span>' + (label || 'กำลังบันทึก…'); }
    else { btn.disabled = false; if (btn.dataset.label) btn.innerHTML = btn.dataset.label; }
  }

  function downloadBase64(b64, name) {
    const bytes = atob(b64); const arr = new Uint8Array(bytes.length);
    for (let i = 0; i < bytes.length; i++) arr[i] = bytes.charCodeAt(i);
    const url = URL.createObjectURL(new Blob([arr], { type: 'application/pdf' }));
    const a = document.createElement('a'); a.href = url; a.download = name; document.body.appendChild(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(url); a.remove(); }, 1000);
  }

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }

  function todayISO() {
    const d = new Date(); const z = n => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}`;
  }

  function demoBanner() {
    if (!window.LeaveAPI.DEMO) return;
    const b = document.createElement('div'); b.className = 'demo-banner'; b.setAttribute('role', 'note');
    b.innerHTML = '<strong>โหมดทดลอง</strong> ข้อมูลเก็บไว้ในเครื่องนี้เท่านั้น (ยังไม่ได้เชื่อม Google Sheet) · PIN ผอ. สำหรับทดลอง: 5895 <button type="button" class="link-btn" id="demoReset">ล้างข้อมูลทดลอง</button>';
    document.body.prepend(b);
    b.querySelector('#demoReset').onclick = () => { window.LeaveAPI.resetDemo(); try { localStorage.removeItem('leave-mine-v1'); } catch (e) { /* ignore */ } location.reload(); };
  }

  const STATUS = {
    pending: { label: 'รอ ผอ. พิจารณา', cls: 'st-pending', icon: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>' },
    approved: { label: 'อนุญาตแล้ว', cls: 'st-approved', icon: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="m8 12.5 2.8 2.8L16.5 9.5"/></svg>' },
    rejected: { label: 'ไม่อนุญาต', cls: 'st-rejected', icon: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="m9 9 6 6M15 9l-6 6"/></svg>' },
  };
  function statusChip(s) { const m = STATUS[s] || STATUS.pending; return `<span class="chip ${m.cls}">${m.icon}${m.label}</span>`; }

  window.UI = { SignaturePad, signatureFromFile, toast, openModal, closeModal, busy, downloadBase64, esc, todayISO, demoBanner, statusChip, loadScript };
})();
