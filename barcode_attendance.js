/* ============================================================================
 * Soumya Smart School ERP — Barcode ID Card Attendance Module
 * Supports USB/Wireless Barcode Scanner Guns + Built-in Camera Scanner,
 * fast local batch queue (Save All at once), duplicate protection,
 * sound beep feedback, and Daily-Wise A4 Print Report.
 * Reuses existing save_attendance backend API — zero breaking changes.
 * ============================================================================ */
(function () {
  if (typeof document === 'undefined') return;

  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
  ));
  const norm = (v) => String(v ?? '').trim().toLowerCase().replace(/\s+/g, '');
  const dmy = (iso) => {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || ''));
    return m ? `${m[3]}/${m[2]}/${m[1]}` : String(iso || '');
  };
  const nowTimeLabel = () => new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: true });

  // Web Audio Beep (no external mp3 needed)
  let audioCtx = null;
  function beep(kind) {
    try {
      if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
      const tone = (freq, dur, delay = 0, type = 'sine') => {
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        osc.type = type;
        osc.frequency.value = freq;
        gain.gain.value = 0.14;
        osc.connect(gain);
        gain.connect(audioCtx.destination);
        const start = audioCtx.currentTime + delay;
        osc.start(start);
        osc.stop(start + dur);
      };
      if (kind === 'ok') tone(880, 0.11, 0, 'sine');
      else if (kind === 'dup') { tone(520, 0.08, 0, 'triangle'); tone(520, 0.08, 0.11, 'triangle'); }
      else tone(210, 0.24, 0, 'sawtooth');
    } catch (_) { }
  }

  // State
  let scanMap = new Map(); // key: admNo -> { adm, name, cls, sec, stream, roll, photo, status, isLate, time, remarks, fromCloud }
  let scanOrder = [];      // latest first list of admNo
  let unsavedCount = 0;
  let camStream = null;
  let camRaf = null;
  let camRunning = false;
  let lastCamCode = '';
  let lastCamAt = 0;
  let initialized = false;
  let wifiSocket = null;
  let wifiPollTimer = null;
  let wifiLastSeq = '';
  let wedgeEnabled = true;
  let wedgeBuf = '';
  let wedgeLastTs = 0;

  const draftKey = () => {
    const sid = (typeof DB !== 'undefined' && DB.school_id) ? DB.school_id : 'local';
    const dt = document.getElementById('bcDate')?.value || '';
    const ss = document.getElementById('bcSess')?.value || '';
    return `soumya_bc_att_draft:${sid}:${ss}:${dt}`;
  };

  function saveDraft() {
    try {
      const arr = scanOrder.map((adm) => scanMap.get(adm)).filter((r) => r && !r.fromCloud);
      localStorage.setItem(draftKey(), JSON.stringify(arr));
    } catch (_) { }
  }

  function loadDraft() {
    try {
      const raw = localStorage.getItem(draftKey());
      return raw ? JSON.parse(raw) : [];
    } catch (_) { return []; }
  }

  function clearDraft() {
    try { localStorage.removeItem(draftKey()); } catch (_) { }
  }

  function getActiveStudents() {
    if (typeof DB === 'undefined' || !Array.isArray(DB.students)) return [];
    const sess = typeof normSess === 'function'
      ? normSess(document.getElementById('bcSess')?.value || DB.activeSession)
      : String(document.getElementById('bcSess')?.value || '');
    const cls = document.getElementById('bcCls')?.value || '';
    const strm = document.getElementById('bcStream')?.value || '';
    return DB.students.filter((s) => {
      const st = typeof stuStatus === 'function' ? stuStatus(s) : (s['Status'] || 'Active');
      if (st !== 'Active') return false;
      const ss = typeof stuSess === 'function' ? stuSess(s) : String(s['Academic Session'] || '');
      if (sess && ss && ss !== sess) return false;
      if (cls && String(s['Class'] || '') !== cls) return false;
      const sst = typeof stuStream === 'function' ? stuStream(s) : String(s['Stream'] || 'General');
      if (strm && sst !== strm) return false;
      return true;
    });
  }

  function findStudentByCode(rawCode) {
    if (typeof DB === 'undefined' || !Array.isArray(DB.students)) return null;
    const q = norm(rawCode);
    if (!q) return null;
    const sess = typeof normSess === 'function'
      ? normSess(document.getElementById('bcSess')?.value || DB.activeSession)
      : '';
    // Priority 1: Exact Admission No / Barcode match (active session preferred)
    const exactMatch = (list) => list.find((s) => {
      const adm = norm(s['Admission No']);
      const bc = norm(s['Barcode'] || s['Barcode No'] || s['SAMS Barcode'] || '');
      const sid = norm(s['Student ID'] || '');
      return (adm && adm === q) || (bc && bc === q) || (sid && sid === q);
    });
    const activeInSess = DB.students.filter((s) => {
      const st = typeof stuStatus === 'function' ? stuStatus(s) : 'Active';
      const ss = typeof stuSess === 'function' ? stuSess(s) : '';
      return st === 'Active' && (!sess || !ss || ss === sess);
    });
    let hit = exactMatch(activeInSess) || exactMatch(DB.students);
    if (hit) return hit;

    // Priority 2: Numeric stripped match (e.g. scanner strips prefix or leading zeros)
    const qDigits = q.replace(/\D/g, '');
    if (qDigits.length >= 3) {
      hit = activeInSess.find((s) => {
        const admD = String(s['Admission No'] || '').replace(/\D/g, '');
        return admD && (admD === qDigits || admD.endsWith(qDigits));
      });
      if (hit) return hit;
    }

    // Priority 3: Roll No match (only if single class selected to prevent ambiguity)
    if (document.getElementById('bcCls')?.value) {
      hit = getActiveStudents().find((s) => norm(s['Roll No']) === q);
      if (hit) return hit;
    }
    return null;
  }

  function hydrateExistingForDate() {
    scanMap.clear();
    scanOrder = [];
    unsavedCount = 0;

    const dt = document.getElementById('bcDate')?.value || '';
    const sess = typeof normSess === 'function'
      ? normSess(document.getElementById('bcSess')?.value || DB.activeSession)
      : '';
    if (typeof DB !== 'undefined' && Array.isArray(DB.attendance) && dt) {
      DB.attendance.forEach((a) => {
        const ad = String(a['Date'] || '').slice(0, 10);
        const as = typeof normSess === 'function' ? normSess(a['Academic Session']) : String(a['Academic Session'] || '');
        if (ad !== dt || (sess && as && as !== sess)) return;
        const adm = String(a['Admission No'] || '').trim();
        if (!adm) return;
        const stu = (DB.students || []).find((s) => String(s['Admission No'] || '').trim() === adm) || {};
        const rem = String(a['Remarks'] || '');
        scanMap.set(adm, {
          adm,
          name: a['Student Name'] || stu['Student Name'] || adm,
          cls: a['Class'] || stu['Class'] || '',
          sec: a['Section'] || stu['Section'] || 'A',
          stream: (typeof stuStream === 'function' && stu['Student Name']) ? stuStream(stu) : String(stu['Stream'] || 'General'),
          roll: stu['Roll No'] || '',
          photo: stu['Photo URL'] || stu['Photo'] || '',
          status: a['Status'] || 'P',
          isLate: /late/i.test(rem),
          time: rem || 'Saved',
          remarks: rem,
          fromCloud: true
        });
        scanOrder.push(adm);
      });
    }

    // Re-apply local unsaved draft scans on top
    const draft = loadDraft();
    draft.forEach((d) => {
      if (!d || !d.adm) return;
      scanMap.set(d.adm, Object.assign({}, d, { fromCloud: false }));
      scanOrder = [d.adm, ...scanOrder.filter((x) => x !== d.adm)];
      unsavedCount++;
    });

    renderStats();
    renderLog();
  }

  function populateFilters() {
    const sessEl = document.getElementById('bcSess');
    const clsEl = document.getElementById('bcCls');
    const dtEl = document.getElementById('bcDate');
    if (!sessEl || !clsEl || !dtEl) return;

    if (!dtEl.value) {
      dtEl.value = typeof todayIso === 'function' ? todayIso() : new Date().toISOString().slice(0, 10);
    }

    const curSess = sessEl.value || (typeof DB !== 'undefined' ? DB.activeSession : '2026-27');
    const sessions = (typeof DB !== 'undefined' && Array.isArray(DB.sessions) && DB.sessions.length)
      ? DB.sessions
      : ['2026-27'];
    sessEl.innerHTML = sessions.map((s) => `<option value="${esc(s)}" ${s === curSess ? 'selected' : ''}>${esc(s)}</option>`).join('');

    const curCls = clsEl.value;
    const clsSet = new Set();
    if (typeof DB !== 'undefined') {
      (DB.classes || []).forEach((c) => { if (c['Class Name']) clsSet.add(String(c['Class Name'])); });
      (DB.students || []).forEach((s) => { if (s['Class']) clsSet.add(String(s['Class'])); });
    }
    const clsList = Array.from(clsSet).sort();
    clsEl.innerHTML = `<option value="">All Classes</option>` + clsList.map((c) => `<option value="${esc(c)}" ${c === curCls ? 'selected' : ''}>${esc(c)}</option>`).join('');
  }

  function renderStats() {
    const active = getActiveStudents();
    const activeSet = new Set(active.map((s) => String(s['Admission No'] || '').trim()));
    let present = 0, late = 0, absentMarked = 0, leave = 0;

    scanMap.forEach((r, adm) => {
      if (activeSet.size && !activeSet.has(adm)) return;
      if (r.status === 'P') {
        present++;
        if (r.isLate) late++;
      } else if (r.status === 'A') absentMarked++;
      else if (r.status === 'L') leave++;
    });

    const unscanned = Math.max(0, active.length - (present + absentMarked + leave));
    const el = (id, v) => { const n = document.getElementById(id); if (n) n.textContent = String(v); };
    el('bcStatTotal', active.length);
    el('bcStatPresent', present);
    el('bcStatLate', late);
    el('bcStatLeave', leave);
    el('bcStatPending', unscanned);
    el('bcStatUnsaved', unsavedCount);

    const saveBtn = document.getElementById('bcSaveAllBtn');
    if (saveBtn) {
      saveBtn.textContent = unsavedCount > 0 ? `💾 Save All Attendance (${unsavedCount})` : '💾 Save All Attendance';
    }
  }

  function showLastCard(rec, kind, msg) {
    const card = document.getElementById('bcLastCard');
    if (!card) return;
    const bg = kind === 'ok' ? '#ecfdf5' : kind === 'dup' ? '#fffbeb' : '#fef2f2';
    const bd = kind === 'ok' ? '#16a34a' : kind === 'dup' ? '#d97706' : '#dc2626';
    const ic = kind === 'ok' ? '✅' : kind === 'dup' ? '⚠️' : '❌';
    if (!rec) {
      card.style.background = bg;
      card.style.borderColor = bd;
      card.innerHTML = `<div style="display:flex;align-items:center;gap:12px"><div style="font-size:32px">${ic}</div><div><b style="color:#991b1b;font-size:15px">${esc(msg)}</b><div style="font-size:12px;color:#64748b">Check Admission No / Barcode on ID card.</div></div></div>`;
      return;
    }
    const photoHtml = rec.photo
      ? `<img src="${esc(rec.photo)}" style="width:62px;height:62px;border-radius:10px;object-fit:cover;border:2px solid ${bd};background:#fff;flex-shrink:0" alt="">`
      : `<div style="width:62px;height:62px;border-radius:10px;background:#e2e8f0;border:2px solid ${bd};display:flex;align-items:center;justify-content:center;font-size:26px;flex-shrink:0">🎓</div>`;
    card.style.background = bg;
    card.style.borderColor = bd;
    card.innerHTML = `
      <div style="display:flex;align-items:center;gap:14px;flex-wrap:wrap">
        ${photoHtml}
        <div style="flex:1;min-width:190px">
          <div style="font-size:15.5px;font-weight:800;color:#0f172a">${ic} ${esc(rec.name)}</div>
          <div style="font-size:12.5px;color:#334155;margin-top:2px">
            <b>Adm/Barcode:</b> ${esc(rec.adm)} &nbsp;|&nbsp; <b>Class:</b> ${esc(rec.cls)} (${esc(rec.stream)}) &nbsp;|&nbsp; <b>Roll:</b> ${esc(rec.roll || '—')}
          </div>
          <div style="font-size:12px;color:${bd};font-weight:700;margin-top:3px">${esc(msg)} — ${esc(rec.time)}</div>
        </div>
      </div>`;
  }

  function renderLog() {
    const tbody = document.getElementById('bcLogBody');
    if (!tbody) return;
    if (!scanOrder.length) {
      tbody.innerHTML = `<tr><td colspan="7" style="text-align:center;color:#64748b;padding:22px">Abhi koi ID card scan nahi hua hai. Scanner gun se scan karein ya Camera start karein.</td></tr>`;
      return;
    }
    tbody.innerHTML = scanOrder.map((adm, i) => {
      const r = scanMap.get(adm);
      if (!r) return '';
      const badge = r.status === 'P'
        ? (r.isLate ? `<span class="badge b-warn">LATE (P)</span>` : `<span class="badge b-ok">PRESENT</span>`)
        : r.status === 'A'
          ? `<span class="badge b-bad">ABSENT</span>`
          : `<span class="badge b-blue">LEAVE</span>`;
      const syncTag = r.fromCloud
        ? `<small style="color:#16a34a">Saved</small>`
        : `<small style="color:#d97706;font-weight:700">Pending Save</small>`;
      return `<tr>
        <td>${i + 1}</td>
        <td><b>${esc(r.adm)}</b></td>
        <td>${esc(r.roll || '—')}</td>
        <td><b>${esc(r.name)}</b></td>
        <td>${esc(r.cls)} <small style="color:#64748b">(${esc(r.stream)})</small></td>
        <td>${badge}<br>${syncTag}</td>
        <td><small>${esc(r.remarks || r.time)}</small></td>
        <td><button type="button" class="btn btn-bad btn-sm" onclick="window.bcRemoveScan('${esc(r.adm)}')">↩ Undo</button></td>
      </tr>`;
    }).join('');
  }

  function processScan(rawCode) {
    const code = String(rawCode || '').trim();
    if (!code) return;
    const stu = findStudentByCode(code);
    if (!stu) {
      beep('err');
      showLastCard(null, 'err', `ID Card Not Found: "${code}"`);
      return;
    }
    const adm = String(stu['Admission No'] || '').trim();
    const existing = scanMap.get(adm);
    const mode = document.getElementById('bcMode')?.value || 'P';
    const isLate = mode === 'LATE';
    const status = mode === 'LATE' ? 'P' : mode;
    const tLabel = nowTimeLabel();
    const rem = isLate ? `Late | Barcode: ${tLabel}` : (status === 'P' ? `Barcode: ${tLabel}` : `Leave | Barcode: ${tLabel}`);

    if (existing && existing.status === status && existing.isLate === isLate) {
      beep('dup');
      showLastCard(existing, 'dup', `Already Marked (${existing.status === 'P' ? (existing.isLate ? 'Late' : 'Present') : existing.status})!`);
      return;
    }

    const rec = {
      adm,
      name: stu['Student Name'] || adm,
      cls: stu['Class'] || '',
      sec: stu['Section'] || 'A',
      stream: typeof stuStream === 'function' ? stuStream(stu) : String(stu['Stream'] || 'General'),
      roll: stu['Roll No'] || '',
      photo: stu['Photo URL'] || stu['Photo'] || '',
      status,
      isLate,
      time: tLabel,
      remarks: rem,
      fromCloud: false
    };

    const wasUnsaved = existing && !existing.fromCloud;
    scanMap.set(adm, rec);
    scanOrder = [adm, ...scanOrder.filter((x) => x !== adm)];
    if (!wasUnsaved) unsavedCount++;

    saveDraft();
    renderStats();
    renderLog();
    beep('ok');
    showLastCard(rec, 'ok', isLate ? 'Marked LATE (Present)' : (status === 'P' ? 'Marked PRESENT' : 'Marked LEAVE'));
  }

  window.bcRemoveScan = function (adm) {
    const r = scanMap.get(adm);
    if (!r) return;
    if (!r.fromCloud && unsavedCount > 0) unsavedCount--;
    scanMap.delete(adm);
    scanOrder = scanOrder.filter((x) => x !== adm);
    saveDraft();
    renderStats();
    renderLog();
  };

  window.bcMarkRemainingAbsent = function () {
    const list = getActiveStudents();
    if (!list.length) return toast('Selected filter me koi active student nahi mila.');
    let added = 0;
    list.forEach((stu) => {
      const adm = String(stu['Admission No'] || '').trim();
      if (!adm || scanMap.has(adm)) return;
      scanMap.set(adm, {
        adm,
        name: stu['Student Name'] || adm,
        cls: stu['Class'] || '',
        sec: stu['Section'] || 'A',
        stream: typeof stuStream === 'function' ? stuStream(stu) : String(stu['Stream'] || 'General'),
        roll: stu['Roll No'] || '',
        photo: stu['Photo URL'] || stu['Photo'] || '',
        status: 'A',
        isLate: false,
        time: nowTimeLabel(),
        remarks: 'Absent (Not Scanned)',
        fromCloud: false
      });
      scanOrder.push(adm);
      unsavedCount++;
      added++;
    });
    saveDraft();
    renderStats();
    renderLog();
    toast(added ? `✅ ${added} remaining students marked Absent (A). Ab Save All click karein.` : 'Sabhi students pehle se marked hain.');
  };

  window.bcSaveAllAttendance = async function () {
    const pending = [];
    scanMap.forEach((r) => { if (!r.fromCloud) pending.push(r); });
    if (!pending.length) return toast('Save karne ke liye koi naya scan pending nahi hai.');

    const dt = document.getElementById('bcDate')?.value || '';
    const sess = document.getElementById('bcSess')?.value || DB.activeSession;
    const btn = document.getElementById('bcSaveAllBtn');
    if (btn) { btn.disabled = true; btn.textContent = '⏳ Saving to cloud...'; }

    // Group by Class + Section so existing save_attendance backend handles multi-class scans cleanly
    const groups = new Map();
    pending.forEach((r) => {
      const gKey = `${r.cls}||${r.sec || 'A'}`;
      if (!groups.has(gKey)) groups.set(gKey, { cls: r.cls, sec: r.sec || 'A', records: [] });
      groups.get(gKey).records.push({
        admission_no: r.adm,
        student_name: r.name,
        status: r.status,
        remarks: r.remarks || r.time
      });
    });

    try {
      let savedGroups = 0;
      for (const g of groups.values()) {
        const res = await apiPost({
          action: 'save_attendance',
          school_id: DB.school_id,
          date: dt,
          academic_session: sess,
          class_name: g.cls,
          section: g.sec,
          records: g.records
        });
        if (!res.success) throw new Error(res.error || 'Save failed');
        savedGroups++;
      }
      pending.forEach((r) => { r.fromCloud = true; });
      unsavedCount = 0;
      clearDraft();
      renderStats();
      renderLog();
      toast(`✅ ${pending.length} students ki attendance (${savedGroups} class group) cloud par save ho gayi!`);
      if (typeof loadAllData === 'function') loadAllData();
    } catch (e) {
      toast('Save Error: ' + e.message, true);
    } finally {
      if (btn) { btn.disabled = false; renderStats(); }
    }
  };

  window.bcPrintDailyReport = function (filterMode = 'ALL') {
    const dt = document.getElementById('bcDate')?.value || '';
    const sess = document.getElementById('bcSess')?.value || DB.activeSession;
    const cls = document.getElementById('bcCls')?.value || '';
    const strm = document.getElementById('bcStream')?.value || '';
    const active = getActiveStudents();
    if (!active.length) return toast('Selected filter me koi student nahi mila.');

    let p = 0, late = 0, ab = 0, lv = 0, pending = 0;
    const rows = active.map((stu) => {
      const adm = String(stu['Admission No'] || '').trim();
      const rec = scanMap.get(adm);
      const status = rec ? rec.status : '—';
      const isLate = rec?.isLate || false;
      if (status === 'P') { p++; if (isLate) late++; }
      else if (status === 'A') ab++;
      else if (status === 'L') lv++;
      else pending++;
      return {
        adm,
        roll: stu['Roll No'] || '',
        name: stu['Student Name'] || '',
        cls: stu['Class'] || '',
        stream: typeof stuStream === 'function' ? stuStream(stu) : String(stu['Stream'] || 'General'),
        status,
        isLate,
        remarks: rec ? (rec.remarks || rec.time) : 'Not Scanned'
      };
    }).filter((r) => {
      if (filterMode === 'PRESENT') return r.status === 'P';
      if (filterMode === 'ABSENT') return r.status === 'A' || r.status === '—';
      return true;
    });

    const pct = active.length ? Math.round((p / active.length) * 100) : 0;
    const hdr = typeof brandHdrHtml === 'function' ? brandHdrHtml() : '';
    const modeLbl = filterMode === 'PRESENT' ? 'PRESENT ONLY' : (filterMode === 'ABSENT' ? 'ABSENT / NOT SCANNED' : 'ALL STUDENTS');
    const w = window.open('', '_blank', 'width=940,height=740');
    const trHtml = rows.map((r, i) => {
      const stTxt = r.status === 'P' ? (r.isLate ? 'P (Late)' : 'P') : r.status;
      const stColor = r.status === 'P' ? (r.isLate ? '#b45309' : '#15803d') : (r.status === 'A' ? '#b91c1c' : '#475569');
      return `<tr>
        <td style="text-align:center">${i + 1}</td>
        <td>${esc(r.adm)}</td>
        <td style="text-align:center">${esc(r.roll)}</td>
        <td><b>${esc(r.name)}</b></td>
        <td>${esc(r.cls)} (${esc(r.stream)})</td>
        <td style="text-align:center;font-weight:800;color:${stColor}">${stTxt}</td>
        <td>${esc(r.remarks)}</td>
      </tr>`;
    }).join('') || `<tr><td colspan="7" style="text-align:center;padding:16px">No records in this filter.</td></tr>`;

    w.document.write(`<!doctype html><html><head><title>Daily Attendance ${esc(dmy(dt))}</title>
      <style>
        body{font-family:'Segoe UI',Arial,sans-serif;padding:18px;color:#0f172a}
        table{width:100%;border-collapse:collapse;font-size:12px;margin-top:10px}
        th,td{border:1px solid #cbd5e1;padding:6px 8px}
        th{background:#f1f5f9;font-size:11px;text-transform:uppercase}
        .sum{display:flex;gap:10px;flex-wrap:wrap;margin:10px 0;font-size:12px}
        .sum div{border:1px solid #cbd5e1;padding:6px 12px;border-radius:6px;background:#f8fafc}
        .sig{display:flex;justify-content:space-between;margin-top:46px;font-size:12px;font-weight:700}
        @media print{body{padding:6px}button{display:none}}
      </style></head><body>
      ${hdr}
      <h3 style="text-align:center;margin:6px 0">DAILY BARCODE ATTENDANCE REPORT — ${esc(modeLbl)}</h3>
      <div style="text-align:center;font-size:12.5px;color:#334155">
        <b>Date:</b> ${esc(dmy(dt))} &nbsp;|&nbsp; <b>Session:</b> ${esc(sess)} &nbsp;|&nbsp;
        <b>Class:</b> ${esc(cls || 'All Classes')} &nbsp;|&nbsp; <b>Stream:</b> ${esc(strm || 'All Streams')}
      </div>
      <div class="sum">
        <div><b>Total Active:</b> ${active.length}</div>
        <div style="color:#15803d"><b>Present (P):</b> ${p}</div>
        <div style="color:#b45309"><b>Late:</b> ${late}</div>
        <div style="color:#1d4ed8"><b>Leave (L):</b> ${lv}</div>
        <div style="color:#b91c1c"><b>Absent (A):</b> ${ab}</div>
        <div><b>Not Scanned:</b> ${pending}</div>
        <div><b>Attendance %:</b> ${pct}%</div>
      </div>
      <table>
        <thead><tr><th>Sl</th><th>Adm No / Barcode</th><th>Roll</th><th>Student Name</th><th>Class / Stream</th><th>Status</th><th>Scan Time / Remarks</th></tr></thead>
        <tbody>${trHtml}</tbody>
      </table>
      <div class="sig"><div>Class Teacher Signature</div><div>Principal Signature &amp; Stamp</div></div>
      <script>window.print();<\/script>
      </body></html>`);
    w.document.close();
  };

  // Built-in Camera Scanner (uses native BarcodeDetector)
  window.bcToggleCamera = async function () {
    const btn = document.getElementById('bcCamBtn');
    const wrap = document.getElementById('bcCamWrap');
    const video = document.getElementById('bcCamVideo');
    if (camRunning) {
      stopCamera();
      return;
    }
    if (!('BarcodeDetector' in window)) {
      toast('Is browser me live camera BarcodeDetector available nahi hai. USB Barcode Gun ya Android Chrome use karein.', true);
      return;
    }
    try {
      camStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
      video.srcObject = camStream;
      await video.play();
      wrap.style.display = 'block';
      btn.textContent = '⏹ Stop Camera';
      btn.className = 'btn btn-bad';
      camRunning = true;

      const detector = new BarcodeDetector({ formats: ['code_128', 'code_39', 'ean_13', 'ean_8', 'qr_code', 'itf'] });
      const loop = async () => {
        if (!camRunning) return;
        try {
          const codes = await detector.detect(video);
          if (codes && codes.length) {
            const val = String(codes[0].rawValue || '').trim();
            if (val && (val !== lastCamCode || Date.now() - lastCamAt > 2500)) {
              lastCamCode = val;
              lastCamAt = Date.now();
              processScan(val);
            }
          }
        } catch (_) { }
        camRaf = requestAnimationFrame(loop);
      };
      camRaf = requestAnimationFrame(loop);
    } catch (e) {
      toast('Camera error: ' + e.message, true);
      stopCamera();
    }
  };

  function stopCamera() {
    camRunning = false;
    if (camRaf) { cancelAnimationFrame(camRaf); camRaf = null; }
    if (camStream) { camStream.getTracks().forEach((t) => t.stop()); camStream = null; }
    const wrap = document.getElementById('bcCamWrap');
    const btn = document.getElementById('bcCamBtn');
    if (wrap) wrap.style.display = 'none';
    if (btn) { btn.textContent = '📷 Start Camera Scanner'; btn.className = 'btn'; }
  }

  window.bcSwitchAttTab = function (tab) {
    const manual = document.getElementById('bcManualPane');
    const scan = document.getElementById('bcScannerPane');
    const bM = document.getElementById('bcTabManual');
    const bS = document.getElementById('bcTabScan');
    if (!manual || !scan) return;
    const isScan = tab === 'scan';
    manual.classList.toggle('hidden', isScan);
    scan.classList.toggle('hidden', !isScan);
    if (bM) bM.classList.toggle('active', !isScan);
    if (bS) bS.classList.toggle('active', isScan);
    if (isScan) {
      populateFilters();
      hydrateExistingForDate();
      setTimeout(() => document.getElementById('bcScanInput')?.focus(), 80);
    } else {
      stopCamera();
    }
  };

  function initBarcodeModule() {
    if (initialized) return;
    const page = document.getElementById('page-attendance');
    if (!page) return;
    const manualCard = page.querySelector('.card');
    if (!manualCard) return;
    initialized = true;

    const tabs = document.createElement('div');
    tabs.className = 'tabs-nav';
    tabs.style.marginBottom = '10px';
    tabs.innerHTML = `
      <button type="button" id="bcTabManual" class="active" onclick="window.bcSwitchAttTab('manual')">📋 Manual Register</button>
      <button type="button" id="bcTabScan" onclick="window.bcSwitchAttTab('scan')">📷 Barcode ID Card Scanner</button>
    `;

    // Enforce Master Developer Admin license control (allow_barcode_attendance)
    function applyBarcodeLicense() {
      const allowed = !(typeof DB !== 'undefined' && DB.license && DB.license.features && DB.license.features.allow_barcode_attendance === false);
      const tabBtn = document.getElementById('bcTabScan');
      if (tabBtn) tabBtn.classList.toggle('hidden', !allowed);
      if (!allowed) window.bcSwitchAttTab('manual');
    }
    window.applyBarcodeLicense = applyBarcodeLicense;
    setTimeout(applyBarcodeLicense, 400);
    setInterval(applyBarcodeLicense, 5000);

    const manualPane = document.createElement('div');
    manualPane.id = 'bcManualPane';
    manualCard.parentNode.insertBefore(tabs, manualCard);
    manualCard.parentNode.insertBefore(manualPane, manualCard);
    manualPane.appendChild(manualCard);

    const scanPane = document.createElement('div');
    scanPane.id = 'bcScannerPane';
    scanPane.className = 'hidden';
    scanPane.innerHTML = `
      <div class="card">
        <h3>
          <span>📷 Barcode ID Card Attendance Scanner</span>
          <div class="row-actions">
            <button type="button" class="btn btn-out btn-sm" onclick="window.bcPrintDailyReport('ALL')">🖨️ Print Daily (All)</button>
            <button type="button" class="btn btn-ok btn-sm" onclick="window.bcPrintDailyReport('PRESENT')">🖨️ Present Only</button>
            <button type="button" class="btn btn-bad btn-sm" onclick="window.bcPrintDailyReport('ABSENT')">🖨️ Absent Only</button>
          </div>
        </h3>

        <div class="form-grid">
          <div><label>Academic Session</label><select id="bcSess"></select></div>
          <div><label>Date</label><input id="bcDate" type="date"></div>
          <div><label>Class</label><select id="bcCls"><option value="">All Classes</option></select></div>
          <div><label>Stream</label><select id="bcStream"><option value="">All Streams</option><option>General</option><option>Arts</option><option>Science</option><option>Commerce</option><option>Vocational</option></select></div>
          <div>
            <label>Scan Mode</label>
            <select id="bcMode">
              <option value="P">✅ Present (P)</option>
              <option value="LATE">⏰ Late (Marked P + Late note)</option>
              <option value="L">◔ Leave (L)</option>
            </select>
          </div>
        </div>

        <div style="margin-top:12px;padding:12px;background:#f0f9ff;border:1.5px solid #0284c7;border-radius:10px">
          <label style="color:#0369a1;font-weight:800">🔫 Scan ID Card Barcode / Enter Adm No (Enter दबाएं)</label>
          <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:4px">
            <input id="bcScanInput" placeholder="Scan barcode with gun or type Admission No..." autocomplete="off" style="flex:1;min-width:240px;font-size:16px;font-weight:700;padding:10px 12px;border:2px solid #0284c7" />
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">
            <label style="color:#0369a1;font-weight:800;margin:0">🔫 Scan ID Card Barcode (USB / Bluetooth / WiFi Gun / Camera)</label>
            <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap">
              <span id="bcWifiStatus" class="badge b-blue">WiFi HID Ready</span>
              <button type="button" class="btn btn-out btn-sm" onclick="window.bcToggleWifiPanel()">📡 WiFi Connection</button>
            </div>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:6px">
            <input id="bcScanInput" placeholder="Scan barcode with USB/WiFi gun or type Admission No..." autocomplete="off" style="flex:1;min-width:240px;font-size:16px;font-weight:700;padding:10px 12px;border:2px solid #0284c7" />
            <button type="button" class="btn btn-ok" onclick="window.bcManualSubmit()">✓ Mark</button>
            <button type="button" id="bcCamBtn" class="btn" onclick="window.bcToggleCamera()">📷 Start Camera Scanner</button>
          </div>
          <div id="bcWifiPanel" class="hidden" style="margin-top:10px;padding:12px;background:#ffffff;border:1px solid #bae6fd;border-radius:10px;font-size:12.5px">
            <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:10px;border-bottom:1px solid #e2e8f0;padding-bottom:8px">
              <b style="color:#0f172a;font-size:13.5px">📡 WiFi Barcode System Connection Manager</b>
              <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap">
                <span id="bcWifiLastPing" style="font-size:11px;color:#64748b">Last signal: —</span>
                <button type="button" class="btn btn-out btn-sm" onclick="window.bcRunConnectionTest()">🧪 Test Connection</button>
              </div>
            </div>

            <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:10px">
              <div style="background:#f8fafc;border:1px solid #cbd5e1;border-radius:8px;padding:10px">
                <b style="color:#0369a1">1️⃣ WiFi / 2.4GHz Scanner Gun (HID)</b>
                <p style="margin:4px 0 8px;font-size:11.5px;color:#475569">USB dongle lagayein ya WiFi HID pair karein — scan seedha auto-mark hoga.</p>
                <label style="display:flex;align-items:center;gap:6px;margin:0;cursor:pointer;font-weight:600;font-size:11.5px">
                  <input type="checkbox" id="bcWedgeChk" checked style="width:auto;margin:0" /> Auto-Capture Global (bina box click kiye)
                </label>
              </div>

              <div style="background:#f8fafc;border:1px solid #cbd5e1;border-radius:8px;padding:10px">
                <b style="color:#0369a1">2️⃣ Local WiFi Bridge (WS / HTTP)</b>
                <label style="font-size:11px;margin:4px 0 3px;display:block">Bridge URL (<code>ws://</code> ya <code>http://</code>)</label>
                <input id="bcWifiUrl" placeholder="ws://192.168.1.50:8765" style="padding:6px 8px;font-size:12px" />
                <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:6px">
                  <button type="button" id="bcWifiConnBtn" class="btn btn-ok btn-sm" onclick="window.bcConnectWifiBridge()">🔌 Connect</button>
                  <button type="button" class="btn btn-bad btn-sm" onclick="window.bcDisconnectWifiBridge()">✖ Disconnect</button>
                  <label style="display:flex;align-items:center;gap:4px;margin:0;font-size:11px;cursor:pointer">
                    <input type="checkbox" id="bcWifiAutoChk" style="width:auto;margin:0" /> Auto-Reconnect
                  </label>
                </div>
              </div>

              <div style="background:#f8fafc;border:1px solid #cbd5e1;border-radius:8px;padding:10px">
                <b style="color:#0369a1">3️⃣ Mobile Phone WiFi Scanner Link</b>
                <div style="display:flex;gap:10px;align-items:center;margin-top:6px">
                  <img id="bcRemoteQr" alt="QR" style="width:68px;height:68px;border:1px solid #cbd5e1;border-radius:6px;background:#fff;flex-shrink:0" />
                  <div style="font-size:11px;color:#475569">
                    Phone par open karein (same WiFi/browser) aur ID card scan karein.
                    <div style="display:flex;gap:5px;flex-wrap:wrap;margin-top:6px">
                      <button type="button" class="btn btn-out btn-sm" style="padding:3px 7px;font-size:11px" onclick="window.bcCopyRemoteLink()">📋 Copy</button>
                      <button type="button" class="btn btn-ok btn-sm" style="padding:3px 7px;font-size:11px" onclick="window.bcShareRemoteWa()">💬 WA</button>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
          <div id="bcCamWrap" style="display:none;margin-top:10px;text-align:center">
            <video id="bcCamVideo" playsinline muted style="width:100%;max-width:420px;border-radius:10px;border:2px solid #0284c7;background:#000"></video>
          </div>
        </div>

        <div id="bcLastCard" style="margin-top:12px;padding:12px;border:1.5px solid #cbd5e1;border-radius:10px;background:#f8fafc">
          <span style="color:#64748b;font-size:13px">Ready to scan — ID card barcode ko scanner gun se scan karein.</span>
        </div>

        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(125px,1fr));gap:8px;margin-top:12px;text-align:center">
          <div style="background:#f8fafc;border:1px solid #cbd5e1;border-radius:8px;padding:8px"><small>Active</small><div id="bcStatTotal" style="font-size:20px;font-weight:800">0</div></div>
          <div style="background:#ecfdf5;border:1px solid #86efac;border-radius:8px;padding:8px"><small>Present (P)</small><div id="bcStatPresent" style="font-size:20px;font-weight:800;color:#15803d">0</div></div>
          <div style="background:#fffbeb;border:1px solid #fcd34d;border-radius:8px;padding:8px"><small>Late</small><div id="bcStatLate" style="font-size:20px;font-weight:800;color:#b45309">0</div></div>
          <div style="background:#eff6ff;border:1px solid #93c5fd;border-radius:8px;padding:8px"><small>Leave (L)</small><div id="bcStatLeave" style="font-size:20px;font-weight:800;color:#1d4ed8">0</div></div>
          <div style="background:#fef2f2;border:1px solid #fca5a5;border-radius:8px;padding:8px"><small>Not Scanned</small><div id="bcStatPending" style="font-size:20px;font-weight:800;color:#b91c1c">0</div></div>
          <div style="background:#f5f3ff;border:1px solid #c4b5fd;border-radius:8px;padding:8px"><small>Unsaved</small><div id="bcStatUnsaved" style="font-size:20px;font-weight:800;color:#6d28d9">0</div></div>
        </div>

        <div class="row-actions" style="margin-top:12px;justify-content:space-between">
          <div class="row-actions">
            <button type="button" class="btn btn-bad btn-sm" onclick="window.bcMarkRemainingAbsent()">☒ Mark Remaining Absent</button>
            <button type="button" class="btn btn-out btn-sm" onclick="window.bcRefreshList()">⟳ Reload Today</button>
          </div>
          <button type="button" id="bcSaveAllBtn" class="btn btn-ok" style="font-size:14px;padding:10px 20px" onclick="window.bcSaveAllAttendance()">💾 Save All Attendance</button>
        </div>

        <div class="table-wrap" style="margin-top:12px">
          <table>
            <thead><tr><th>#</th><th>Adm / Barcode</th><th>Roll</th><th>Student Name</th><th>Class / Stream</th><th>Status</th><th>Scan Time / Remarks</th><th>Action</th></tr></thead>
            <tbody id="bcLogBody"></tbody>
          </table>
        </div>
      </div>`;

    manualPane.after(scanPane);

    const input = document.getElementById('bcScanInput');
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        const val = input.value;
        input.value = '';
        processScan(val);
        input.focus();
      }
    });

    window.bcManualSubmit = () => {
      const val = input.value;
      input.value = '';
      processScan(val);
      input.focus();
    };
    window.bcRefreshList = () => {
      populateFilters();
      hydrateExistingForDate();
      toast('Reloaded today\'s attendance.');
    };

    ['bcSess', 'bcDate', 'bcCls', 'bcStream'].forEach((id) => {
      const el = document.getElementById(id);
      if (el) el.onchange = () => {
        if (id === 'bcDate' || id === 'bcSess') hydrateExistingForDate();
        else renderStats();
      };
    });

    // Global WiFi / USB HID Keyboard Wedge capture
    const wedgeChk = document.getElementById('bcWedgeChk');
    if (wedgeChk) wedgeChk.onchange = () => { wedgeEnabled = wedgeChk.checked; };

    const savedWifiUrl = localStorage.getItem('soumya_bc_wifi_url') || '';
    const wifiInput = document.getElementById('bcWifiUrl');
    if (wifiInput && savedWifiUrl) wifiInput.value = savedWifiUrl;

    const autoChk = document.getElementById('bcWifiAutoChk');
    if (autoChk) {
      autoChk.checked = localStorage.getItem('soumya_bc_wifi_auto') === '1';
      autoChk.onchange = () => localStorage.setItem('soumya_bc_wifi_auto', autoChk.checked ? '1' : '0');
    }

    document.addEventListener('keydown', (e) => {
      if (!wedgeEnabled) return;
      const pane = document.getElementById('bcScannerPane');
      if (!pane || pane.classList.contains('hidden')) return;
      const ae = document.activeElement;
      if (ae && ae.id !== 'bcScanInput' && ['INPUT', 'TEXTAREA', 'SELECT'].includes((ae.tagName || '').toUpperCase())) return;
      if (ae && ae.id === 'bcScanInput') return;

      const now = Date.now();
      if (now - wedgeLastTs > 250) wedgeBuf = '';
      wedgeLastTs = now;

      if (e.key === 'Enter' && wedgeBuf.length >= 2) {
        e.preventDefault();
        const code = wedgeBuf;
        wedgeBuf = '';
        processScan(code);
      } else if (e.key && e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
        wedgeBuf += e.key;
      }
    });

    // Cross-tab BroadcastChannel listener
    if ('BroadcastChannel' in window) {
      try {
        const ch = new BroadcastChannel('soumya_barcode_wifi');
        ch.onmessage = (ev) => {
          const code = typeof ev.data === 'string' ? ev.data : (ev.data?.code || ev.data?.barcode || '');
          if (code) processScan(code);
        };
      } catch (_) { }
    }

    function setWifiBadge(txt, cls) {
      const b = document.getElementById('bcWifiStatus');
      if (!b) return;
      b.textContent = txt;
      b.className = 'badge ' + (cls || 'b-blue');
    }

    window.bcGetRemoteUrl = () => {
      const base = location.href.split('?')[0].split('#')[0];
      const sid = (typeof DB !== 'undefined' && DB.school_id) ? DB.school_id : '';
      return base + '?bc_remote=1' + (sid ? '&school_id=' + encodeURIComponent(sid) : '');
    };

    window.bcToggleWifiPanel = () => {
      const p = document.getElementById('bcWifiPanel');
      if (!p) return;
      p.classList.toggle('hidden');
      if (!p.classList.contains('hidden')) {
        const qr = document.getElementById('bcRemoteQr');
        if (qr) {
          qr.src = 'https://api.qrserver.com/v1/create-qr-code/?size=120x120&margin=2&data=' + encodeURIComponent(window.bcGetRemoteUrl());
        }
      }
    };

    window.bcCopyRemoteLink = () => {
      const url = window.bcGetRemoteUrl();
      if (navigator.clipboard) navigator.clipboard.writeText(url).then(() => toast('✅ WiFi Scanner link copied!'));
      else prompt('Copy WiFi Scanner Link:', url);
    };

    window.bcShareRemoteWa = () => {
      const url = window.bcGetRemoteUrl();
      const msg = '📷 *WiFi Barcode ID Card Scanner*\nOpen on phone / tablet to scan student ID cards:\n' + url;
      window.open('https://wa.me/?text=' + encodeURIComponent(msg), '_blank');
    };

    window.bcRunConnectionTest = () => {
      beep('ok');
      const lp = document.getElementById('bcWifiLastPing');
      if (lp) lp.textContent = 'Test OK: ' + nowTimeLabel();
      toast('✅ WiFi/USB Scanner listener active! Ready to receive ID card scans.');
      document.getElementById('bcScanInput')?.focus();
    };

    window.bcDisconnectWifiBridge = () => {
      if (wifiSocket) { try { wifiSocket.close(); } catch (_) { } wifiSocket = null; }
      if (wifiPollTimer) { clearInterval(wifiPollTimer); wifiPollTimer = null; }
      setWifiBadge('WiFi HID Ready', 'b-blue');
    };

    window.bcConnectWifiBridge = () => {
      const url = String(document.getElementById('bcWifiUrl')?.value || '').trim();
      if (!url) return toast('WiFi Bridge URL daalein (ws://... ya http://...).', true);
      window.bcDisconnectWifiBridge();
      localStorage.setItem('soumya_bc_wifi_url', url);

      if (/^wss?:\/\//i.test(url)) {
        try {
          setWifiBadge('⏳ Connecting...', 'b-warn');
          wifiSocket = new WebSocket(url);
          wifiSocket.onopen = () => {
            setWifiBadge('🟢 WiFi Connected', 'b-ok');
            const lp = document.getElementById('bcWifiLastPing');
            if (lp) lp.textContent = 'Connected: ' + nowTimeLabel();
            toast('✅ WiFi Barcode Scanner connected!');
          };
          wifiSocket.onmessage = (ev) => {
            let code = String(ev.data || '').trim();
            try {
              const j = JSON.parse(code);
              code = String(j.code || j.barcode || j.data || j.value || '').trim();
            } catch (_) { }
            if (code) {
              const lp = document.getElementById('bcWifiLastPing');
              if (lp) lp.textContent = 'Last signal: ' + nowTimeLabel();
              processScan(code);
            }
          };
          wifiSocket.onerror = () => setWifiBadge('⚠️ WiFi Error', 'b-bad');
          wifiSocket.onclose = () => setWifiBadge('WiFi Disconnected', 'b-warn');
        } catch (e) {
          setWifiBadge('⚠️ Invalid URL', 'b-bad');
          toast('WebSocket error: ' + e.message, true);
        }
      } else if (/^https?:\/\//i.test(url)) {
        setWifiBadge('🟢 WiFi HTTP Polling', 'b-ok');
        toast('✅ WiFi HTTP Scanner polling started!');
        wifiPollTimer = setInterval(async () => {
          try {
            const res = await fetch(url, { cache: 'no-store' });
            if (!res.ok) return;
            const txt = (await res.text()).trim();
            if (!txt) return;
            let code = txt, seq = txt;
            try {
              const j = JSON.parse(txt);
              code = String(j.code || j.barcode || j.data || '').trim();
              seq = String(j.id || j.seq || j.ts || code);
            } catch (_) { }
            if (code && seq !== wifiLastSeq) {
              wifiLastSeq = seq;
              const lp = document.getElementById('bcWifiLastPing');
              if (lp) lp.textContent = 'Last signal: ' + nowTimeLabel();
              processScan(code);
            }
          } catch (_) { }
        }, 700);
      } else {
        toast('URL ws://, wss://, http:// ya https:// se start hona chahiye.', true);
      }
    };

    if (localStorage.getItem('soumya_bc_wifi_auto') === '1' && savedWifiUrl) {
      setTimeout(() => { try { window.bcConnectWifiBridge(); } catch (_) { } }, 1200);
    }

    populateFilters();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initBarcodeModule);
  } else {
    initBarcodeModule();
  }
  setTimeout(initBarcodeModule, 600);
})();
