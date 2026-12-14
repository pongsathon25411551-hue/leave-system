/* เชื่อมต่อ Apps Script — ถ้ายังไม่ได้ตั้ง API_URL ใน config.js จะทำงานแบบ "โหมดทดลอง" (เก็บในเครื่อง) */
(function () {
  const URL_ = (window.LEAVE_CONFIG && window.LEAVE_CONFIG.API_URL || '').trim();
  const DEMO = !URL_;

  async function call(action, params, usePost) {
    if (DEMO) return Demo.handle(action, params || {});
    let res;
    if (usePost) {
      // text/plain เพื่อไม่ให้เกิด CORS preflight กับ Apps Script
      res = await fetch(URL_, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify(Object.assign({ action }, params)) });
    } else {
      const q = new URLSearchParams(Object.assign({ action }, params || {}));
      res = await fetch(URL_ + '?' + q.toString());
    }
    if (!res.ok) throw new Error('เชื่อมต่อเซิร์ฟเวอร์ไม่สำเร็จ (' + res.status + ')');
    const json = await res.json();
    if (!json.ok) throw new Error(json.error || 'เกิดข้อผิดพลาด');
    return json.data;
  }

  /* ---------------- โหมดทดลอง ---------------- */
  const Demo = (function () {
    const KEY = 'leave-demo-db-v1';
    let mem = null;
    function today() {
      const d = new Date(); const z = n => String(n).padStart(2, '0');
      return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}`;
    }
    function seed() {
      return {
        config: {
          schoolName: 'โรงเรียนบ้านเลิง', writeAt: 'โรงเรียนบ้านเลิง',
          affiliation: 'สำนักงานเขตพื้นที่การศึกษาประถมศึกษาขอนแก่น เขต 1',
          directorName: 'นางอุไร ปัทถาพงษ์', directorTitle1: 'ผู้อำนวยการโรงเรียนบ้านหนองไหลหนองบัวทอง',
          directorTitle2: 'รักษาการในตำแหน่งผู้อำนวยการโรงเรียนบ้านเลิง', siteUrl: '',
          directorPin: '5895', directorSignature: null,
        },
        teachers: [
          { id: 't1', prefix: 'นาย', firstName: 'พงศธร', lastName: 'ตะโนนทอง', position: 'ครู', level: 'คศ.1', phone: '' },
          { id: 't2', prefix: 'นาง', firstName: 'สมใจ', lastName: 'ตัวอย่าง', position: 'ครู', level: 'คศ.3', phone: '0812345678' },
          { id: 't3', prefix: 'นางสาว', firstName: 'มาลี', lastName: 'ทดลองระบบ', position: 'ครู', level: 'คศ.2', phone: '0898765432' },
        ],
        leaves: [
          { id: 'demo1', token: 'x', createdAt: '2026-11-03T08:00:00Z', teacherId: 't2', teacherName: 'นางสมใจ ตัวอย่าง',
            type: 'sick', startDate: '2026-11-03', endDate: '2026-11-04', days: 2, docDate: '2026-11-03',
            fiscalYear: 2570, half: 1, status: 'approved', decidedAt: '2026-11-03T10:00:00Z', form: null },
        ],
      };
    }
    function load() {
      if (mem) return mem;
      try { mem = JSON.parse(localStorage.getItem(KEY)) || seed(); } catch (e) { mem = seed(); }
      return mem;
    }
    function save() { try { localStorage.setItem(KEY, JSON.stringify(mem)); } catch (e) { /* โหมดส่วนตัว */ } }
    function period(iso) { return LeaveForm.fiscalPeriod(iso); }
    function sum(list) {
      const s = { sick: { times: 0, days: 0 }, personal: { times: 0, days: 0 }, maternity: { times: 0, days: 0 } };
      list.forEach(l => { s[l.type].times++; s[l.type].days += Number(l.days) || 0; });
      return s;
    }
    function find(id, t) {
      const l = load().leaves.find(x => x.id === id);
      if (!l || l.token !== t) throw new Error('ไม่พบใบลานี้ หรือลิงก์ไม่ถูกต้อง');
      return l;
    }
    let pinFails = 0;
    function checkPin(pin) {
      if (pinFails >= 5) throw new Error('ใส่ PIN ผิดหลายครั้ง กรุณารอ 15 นาทีแล้วลองใหม่');
      if (String(pin) !== load().config.directorPin) { pinFails++; throw new Error('PIN ไม่ถูกต้อง'); }
      pinFails = 0;
    }
    const wait = ms => new Promise(r => setTimeout(r, ms));

    async function handle(action, p) {
      await wait(250);
      const db = load();
      switch (action) {
        case 'bootstrap': {
          const c = Object.assign({}, db.config); delete c.directorPin; delete c.directorSignature;
          return { config: c, teachers: db.teachers, today: today() };
        }
        case 'teacherContext': {
          const per = period(p.docDate || today());
          const ap = db.leaves.filter(l => l.teacherId === p.teacherId && l.status === 'approved')
            .sort((a, b) => (a.startDate < b.startDate ? 1 : -1));
          const last = ap[0];
          return { period: per,
            prevLeave: last ? { type: last.type, startDate: last.startDate, endDate: last.endDate, days: last.days } : null,
            stats: sum(ap.filter(l => l.fiscalYear === per.fiscalYear && l.half === per.half)) };
        }
        case 'submit': {
          const f = p.form; const per = period(f.docDate);
          const id = 'L' + Date.now().toString(36);
          const token = Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2);
          db.leaves.push({ id, token, createdAt: new Date().toISOString(), teacherId: f.teacherId, teacherName: f.teacherName,
            type: f.type, startDate: f.startDate, endDate: f.endDate, days: f.days, docDate: f.docDate,
            fiscalYear: per.fiscalYear, half: per.half, status: 'pending', decidedAt: '', form: f,
            teacherSignature: p.signature, pdf: p.pdf });
          const t = db.teachers.find(x => x.id === f.teacherId); if (t && f.phone) t.phone = f.phone;
          save(); return { id, token };
        }
        case 'getLeave': {
          const l = find(p.id, p.t);
          return { id: l.id, status: l.status, decidedAt: l.decidedAt, rejectReason: l.rejectReason,
            form: l.form, teacherSignature: l.teacherSignature, hasPdf: !!l.pdf, directorSignature: l.directorSignature || null };
        }
        case 'getPdf': { const l = find(p.id, p.t); return { name: 'ใบลา_' + l.teacherName + '.pdf', base64: l.pdf }; }
        case 'verifyPin': checkPin(p.pin); return { directorSignature: db.config.directorSignature };
        case 'decide': {
          checkPin(p.pin); const l = find(p.id, p.t);
          if (l.status !== 'pending') throw new Error('ใบลานี้พิจารณาไปแล้ว');
          l.decidedAt = new Date().toISOString();
          if (p.decision === 'approve') {
            if (p.saveSignature) db.config.directorSignature = p.signature;
            l.status = 'approved'; l.pdf = p.pdf; l.form.decision = { result: 'approve', date: p.decisionDate }; l.directorSignature = p.signature;
          } else {
            l.status = 'rejected'; l.rejectReason = String(p.reason || '').trim() || '-'; l.form = null; l.pdf = null; l.teacherSignature = null;
          }
          save(); return { status: l.status };
        }
        case 'dashboard': {
          const per = period(today());
          return { period: per,
            leaves: db.leaves.map(l => ({ id: l.id, teacherId: l.teacherId, teacherName: l.teacherName, type: l.type,
              startDate: l.startDate, endDate: l.endDate, days: l.days, status: l.status, createdAt: l.createdAt,
              decidedAt: l.decidedAt, fiscalYear: l.fiscalYear, half: l.half, token: l.status === 'approved' ? l.token : '' }))
              .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1)),
            perTeacher: db.teachers.map(t => ({ teacherId: t.id, name: t.prefix + t.firstName + ' ' + t.lastName,
              stats: sum(db.leaves.filter(l => l.teacherId === t.id && l.status === 'approved'
                && l.fiscalYear === per.fiscalYear && l.half === per.half)) })) };
        }
        case 'myLeaves': {
          const ids = String(p.ids || '').split(',');
          return db.leaves.filter(l => ids.indexOf(l.id) >= 0).map(l => ({ id: l.id, status: l.status, rejectReason: l.rejectReason }));
        }
      }
      throw new Error('ไม่รู้จักคำสั่ง');
    }
    return { handle, reset() { mem = seed(); save(); } };
  })();

  /* ใบลาที่ส่งจากเครื่องนี้ (เก็บลิงก์ไว้ให้ครูกลับมาดู) */
  const MINE = 'leave-mine-v1';
  function myList() { try { return JSON.parse(localStorage.getItem(MINE)) || []; } catch (e) { return []; } }
  function addMine(item) {
    const list = myList().filter(x => x.id !== item.id); list.unshift(item);
    try { localStorage.setItem(MINE, JSON.stringify(list.slice(0, 50))); } catch (e) { /* ignore */ }
  }

  function removeMine(ids) {
    const list = myList().filter(x => ids.indexOf(x.id) < 0);
    try { localStorage.setItem(MINE, JSON.stringify(list)); } catch (e) { /* ignore */ }
  }

  function shareUrl(id, token) {
    const base = location.href.replace(/[^/]*([?#].*)?$/, '');
    return `${base}view.html?id=${encodeURIComponent(id)}&t=${encodeURIComponent(token)}`;
  }

  window.LeaveAPI = { call, DEMO, resetDemo: () => Demo.reset(), myList, addMine, removeMine, shareUrl };
})();
