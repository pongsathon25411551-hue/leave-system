/* วาดใบลาลงบน canvas — ใช้ทั้งพรีวิวสด, หน้า ผอ., และสร้าง PDF
 * หน่วยพิกัด = point ของหน้า A4 (595.44 x 841.68) ตรงกับไฟล์ต้นฉบับ */
(function () {
  const W = 595.44, H = 841.68;
  const FONT = 'THSarabun';
  const SIZE = 16;               // 16 pt ตามต้นฉบับ
  const BASE = 12.4;             // ระยะจากขอบบนบรรทัดถึงเส้นฐานตัวอักษร
  const MONTHS = ['มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน', 'กรกฎาคม',
    'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม'];
  const MONTHS_SHORT = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
  const LEVELS = { 'คศ.1': '', 'คศ.2': 'ชำนาญการ', 'คศ.3': 'ชำนาญการพิเศษ', 'คศ.4': 'เชี่ยวชาญ', 'คศ.5': 'เชี่ยวชาญพิเศษ', 'ไม่มี': '' };
  const TYPE_LABEL = { sick: 'ลาป่วย', personal: 'ลากิจส่วนตัว', maternity: 'ลาคลอดบุตร' };

  // จุดศูนย์กลางวงกลมสำหรับติ๊ก (วัดจากไฟล์ต้นฉบับ)
  const CIRCLES = {
    subject: { sick: [151.3, 124.0], personal: [191.3, 124.0], maternity: [266.3, 124.0] },
    type: { sick: [193.5, 224.5], personal: [193.5, 245.5], maternity: [193.5, 266.3] },
    prev: { sick: [283.5, 314.3], personal: [344.2, 314.3], maternity: [428.7, 314.3] },
    opinion: { approve: [430.3, 498.3], reject: [495.3, 498.3] },
    order: { approve: [377.3, 661.0], reject: [444.3, 661.0] },
  };

  function parseISO(iso) {
    if (!iso) return null;
    const [y, m, d] = iso.split('-').map(Number);
    return { y, m, d };
  }
  function thaiParts(iso) {
    const p = parseISO(iso);
    if (!p) return { day: '', month: '', year: '' };
    return { day: String(p.d), month: MONTHS[p.m - 1], year: String(p.y + 543) };
  }
  function thaiDate(iso) {
    const t = thaiParts(iso);
    return iso ? `${t.day} ${t.month} ${t.year}` : '';
  }
  function thaiDateShort(iso) {
    const p = parseISO(iso);
    return p ? `${p.d} ${MONTHS_SHORT[p.m - 1]} ${String(p.y + 543).slice(2)}` : '';
  }
  function positionText(position, level) {
    const t = LEVELS[level] || '';
    return (position || 'ครู') + (t ? ' ' + t : '');
  }
  /** นับวันลา: ลาป่วย/ลากิจ นับเฉพาะ จ.–ศ., ลาคลอดนับทุกวัน */
  function countDays(startISO, endISO, type) {
    if (!startISO || !endISO || endISO < startISO) return 0;
    const s = new Date(startISO + 'T00:00:00'), e = new Date(endISO + 'T00:00:00');
    let n = 0;
    for (let d = new Date(s); d <= e; d.setDate(d.getDate() + 1)) {
      const wd = d.getDay();
      if (type === 'maternity' || (wd !== 0 && wd !== 6)) n++;
    }
    return n;
  }
  function fiscalPeriod(iso) {
    const p = parseISO(iso);
    const fy = (p.m >= 10 ? p.y + 1 : p.y) + 543;
    const half = (p.m >= 10 || p.m <= 3) ? 1 : 2;
    return { fiscalYear: fy, half };
  }
  function periodLabel(period) {
    const ce = period.fiscalYear - 543;
    return period.half === 1
      ? `ช่วงที่ 1 ปีงบประมาณ ${period.fiscalYear} (1 ต.ค. ${String(ce + 542).slice(2)} – 31 มี.ค. ${String(ce + 543).slice(2)})`
      : `ช่วงที่ 2 ปีงบประมาณ ${period.fiscalYear} (1 เม.ย. – 30 ก.ย. ${String(ce + 543).slice(2)})`;
  }

  let bgPromise = null;
  function loadBackground(src) {
    if (!bgPromise) {
      bgPromise = new Promise((resolve, reject) => {
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = reject;
        img.src = src || 'assets/form-bg.png';
      });
    }
    return bgPromise;
  }
  let fontPromise = null;
  function loadFonts() {
    if (!fontPromise) {
      fontPromise = Promise.all([
        document.fonts.load(`16px ${FONT}`, 'ก'),
        document.fonts.load(`bold 16px ${FONT}`, 'ก'),
      ]).catch(() => null);
    }
    return fontPromise;
  }
  function loadImage(src) {
    return new Promise(resolve => {
      if (!src) return resolve(null);
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => resolve(null);
      img.src = src;
    });
  }

  /** วาดใบลา  data = ข้อมูลทั้งหมด, scale = จำนวนพิกเซลต่อ 1 pt */
  async function render(canvas, data, scale) {
    await Promise.all([loadFonts(), loadBackground()]);
    const bg = await loadBackground();
    const S = scale || 2;
    canvas.width = Math.round(W * S);
    canvas.height = Math.round(H * S);
    const ctx = canvas.getContext('2d');
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(bg, 0, 0, canvas.width, canvas.height);
    ctx.scale(S, S);
    ctx.textBaseline = 'alphabetic';
    const ink = '#0b2a8a'; // สีน้ำเงินแบบปากกา ให้แยกจากข้อความในแบบฟอร์ม
    const black = '#000';

    function font(size, bold) { ctx.font = `${bold ? 'bold ' : ''}${size}px ${FONT}`; }
    /** เขียนข้อความ: align = 'left' | 'center', ถ้ายาวเกินช่องจะย่อขนาดอัตโนมัติ */
    function text(str, x0, x1, yMin, opt) {
      if (str === undefined || str === null || str === '') return;
      opt = opt || {};
      let size = opt.size || SIZE;
      font(size, opt.bold);
      const maxW = x1 - x0;
      while (ctx.measureText(str).width > maxW && size > 11) { size -= 0.5; font(size, opt.bold); }
      const w = ctx.measureText(str).width;
      const x = opt.align === 'left' ? x0 : x0 + (maxW - w) / 2;
      ctx.fillStyle = opt.color || ink;
      ctx.fillText(str, x, yMin + BASE);
    }
    function check(pos) {
      if (!pos) return;
      const [cx, cy] = pos;
      ctx.save();
      ctx.strokeStyle = ink; ctx.lineWidth = 1.6; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(cx - 4.2, cy - 0.2);
      ctx.lineTo(cx - 0.8, cy + 3.6);
      ctx.lineTo(cx + 6.5, cy - 7.5);
      ctx.stroke();
      ctx.restore();
    }
    function sig(img, x0, x1, baselineY, maxH) {
      if (!img) return;
      const boxW = x1 - x0;
      let h = maxH, w = img.width * (h / img.height);
      if (w > boxW) { w = boxW; h = img.height * (w / img.width); }
      ctx.drawImage(img, x0 + (boxW - w) / 2, baselineY - h + 3, w, h);
    }
    function dateRow(iso, y, cols) {
      const t = thaiParts(iso);
      text(t.day, cols[0], cols[1], y);
      text(t.month, cols[2], cols[3], y);
      text(t.year, cols[4], cols[5], y);
    }

    const d = data || {};
    const c = d.config || {};

    // ---- ส่วนหัว ----
    text(d.writeAt, 375, 560, 62.5);
    dateRow(d.docDate, 89.4, [314, 365, 389, 473, 493, 560]);
    if (d.type) check(CIRCLES.subject[d.type]);
    text('ผู้อำนวยการ' + (c.schoolName || ''), 114, 560, 143.4, { align: 'left', color: black });

    // ---- ผู้ขอลา ----
    text(d.teacherName, 186, 364, 174.9);
    text(d.position, 402, 560, 174.9);
    text(d.affiliation, 102, 560, 195.7);

    // ---- ประเภทและวันลา ----
    if (d.type) check(CIRCLES.type[d.type]);
    if (d.type !== 'maternity') text(d.reason, 333, 560, 237.7);
    text(d.startDate ? thaiDate(d.startDate) : '', 193, 364, 285.6);
    text(d.endDate ? thaiDate(d.endDate) : '', 396, 560, 285.6);
    text(d.days ? String(d.days) : '', 116, 185, 306.6);

    // ---- ลาครั้งสุดท้าย ----
    const pv = d.prevLeave;
    if (pv) {
      check(CIRCLES.prev[pv.type]);
      text(thaiDate(pv.startDate), 121, 262, 327.5);
      text(thaiDate(pv.endDate), 294, 435, 327.5);
      text(String(pv.days), 475, 528, 327.5);
    } else if (d.prevLeave === null && d.teacherName) {
      text('-', 121, 262, 327.5); text('-', 294, 435, 327.5); text('-', 475, 528, 327.5);
    }

    // ---- ติดต่อ / ลายเซ็นครู ----
    text(d.phone, 242, 473, 354.5);
    sig(d.teacherSigImg, 368, 556, 441.5, 30);
    text(d.teacherName, 375, 542, 448.9);

    // ---- สถิติการลา (ลามาแล้ว ไม่นับครั้งนี้) ----
    if (d.stats && d.teacherName) {
      const rows = { sick: 500.0, personal: 526.0, maternity: 552.1 };
      Object.keys(rows).forEach(k => {
        const before = (d.stats[k] && d.stats[k].days) || 0;
        const now = d.type === k ? (Number(d.days) || 0) : 0;
        text(String(before), 150, 213, rows[k]);
        text(d.type === k ? String(now) : '-', 213, 262, rows[k]);
        text(String(before + now), 262, 311, rows[k]);
      });
    }

    // ---- ผอ. (ชื่อ/ตำแหน่งพิมพ์ไว้เสมอ) ----
    text(c.directorName, 381, 539, 548.7, { color: black });
    text(c.directorTitle1, 350, 562, 568.3, { align: 'left', color: black });
    text(c.directorTitle2, 350, 562, 587.1, { align: 'left', color: black });
    text(c.directorName, 375, 543, 717.6, { color: black });
    text(c.directorTitle1, 351, 562, 737.2, { align: 'left', color: black });
    text(c.directorTitle2, 351, 562, 757.6, { align: 'left', color: black });

    const dec = d.decision;
    if (dec && dec.result) {
      check(CIRCLES.opinion[dec.result]);
      check(CIRCLES.order[dec.result]);
      if (dec.result === 'approve') {
        sig(dec.sigImg, 378, 540, 541.5, 28);
        sig(dec.sigImg, 367, 555, 709, 28);
      }
      dateRow(dec.date, 605.9, [366, 410, 433, 494, 513, 545]);
      dateRow(dec.date, 779.4, [373, 404, 427, 498, 517, 553]);
    }
    return canvas;
  }

  /** สร้าง PDF (base64, ไม่มี prefix) จาก canvas ความละเอียดสูง */
  async function toPdfBase64(data) {
    const canvas = document.createElement('canvas');
    await render(canvas, data, 3);
    const { jsPDF } = window.jspdf;
    const pdf = new jsPDF({ unit: 'pt', format: [W, H], compress: true });
    pdf.setProperties({ title: 'ใบลา ' + (data.teacherName || ''), creator: 'ระบบใบลาโรงเรียน' });
    pdf.addImage(canvas.toDataURL('image/jpeg', 0.9), 'JPEG', 0, 0, W, H);
    return pdf.output('datauristring').split(',')[1];
  }

  window.LeaveForm = {
    W, H, render, toPdfBase64, thaiDate, thaiDateShort, thaiParts, positionText, countDays,
    fiscalPeriod, periodLabel, loadImage, LEVELS, TYPE_LABEL, MONTHS,
  };
})();
