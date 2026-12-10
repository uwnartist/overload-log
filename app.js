'use strict';

/* =========================================================
   오버로드 로그 — 점진적 과부하 운동 + 식단 기록 (오프라인 PWA)
   모든 데이터는 이 기기의 localStorage 에만 저장됩니다.
   ========================================================= */

const STORE_KEY = 'overload.v1';
const DAY_NAMES = ['일', '월', '화', '수', '목', '금', '토'];
const MEAL_TYPES = ['아침', '점심', '저녁', '간식'];

const DEFAULT_EXERCISES = [
  ['벤치프레스', '가슴', 6, 10], ['인클라인 덤벨 프레스', '가슴', 8, 12], ['케이블 플라이', '가슴', 10, 15],
  ['스쿼트', '하체', 5, 8], ['레그 프레스', '하체', 8, 12], ['루마니안 데드리프트', '하체', 6, 10],
  ['레그 컬', '하체', 10, 15], ['레그 익스텐션', '하체', 10, 15], ['힙 쓰러스트', '하체', 8, 12], ['카프 레이즈', '하체', 10, 15],
  ['데드리프트', '등', 3, 6], ['바벨 로우', '등', 6, 10], ['풀업', '등', 5, 10], ['랫풀다운', '등', 8, 12], ['시티드 케이블 로우', '등', 8, 12],
  ['오버헤드 프레스', '어깨', 5, 8], ['사이드 레터럴 레이즈', '어깨', 12, 20], ['페이스 풀', '어깨', 12, 20],
  ['바벨 컬', '팔', 8, 12], ['덤벨 해머 컬', '팔', 8, 12], ['트라이셉스 푸시다운', '팔', 10, 15], ['오버헤드 트라이셉스 익스텐션', '팔', 10, 15],
];
const CATEGORIES = ['가슴', '등', '하체', '어깨', '팔', '기타'];

/* ---------------- utils ---------------- */
const $ = (sel, root = document) => root.querySelector(sel);
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const num = (v) => { const n = parseFloat(String(v).replace(',', '.')); return Number.isFinite(n) ? n : null; };
const fmt = (n, d = 1) => (n == null ? '-' : Number(n).toLocaleString('ko-KR', { maximumFractionDigits: d }));
const round = (n, step) => Number((Math.round(n / step) * step).toFixed(4));

function dateKey(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
function parseKey(k) { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d); }
function shiftKey(k, n) { const d = parseKey(k); d.setDate(d.getDate() + n); return dateKey(d); }
const todayKey = () => dateKey(new Date());
function labelKey(k, withYear = false) {
  const d = parseKey(k);
  const base = `${d.getMonth() + 1}월 ${d.getDate()}일 (${DAY_NAMES[d.getDay()]})`;
  return withYear ? `${d.getFullYear()}년 ${base}` : base;
}
const shortKey = (k) => { const d = parseKey(k); return `${d.getMonth() + 1}/${d.getDate()}`; };

/* ---------------- storage ---------------- */
function freshDb() {
  return {
    version: 1,
    settings: { bodyweight: 70, kcal: 2500, protein: 140, carbs: 300, fat: 70, increment: 2.5, rest: 90 },
    exercises: DEFAULT_EXERCISES.map(([name, cat, min, max], i) => ({ id: 'd' + i, name, cat, min, max })),
    workouts: {}, // { 'YYYY-MM-DD': [{ id, exId, sets: [{ w, r, done }] }] }
    meals: {},    // { 'YYYY-MM-DD': [{ id, type, name, kcal, p, c, f }] }
    weights: {},  // { 'YYYY-MM-DD': kg }
    foods: [],    // [{ name, kcal, p, c, f, uses, last }]
  };
}

/* 저장/백업 데이터를 구조·타입 단위로 정제 (손상되거나 악의적인 백업 파일 방어) */
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const safeId = (v) => (typeof v === 'string' && /^[\w-]{1,40}$/.test(v) ? v : uid());
const nonNeg = (v, d = 0) => { const n = num(v); return n != null && n >= 0 ? n : d; };
const str = (v, max = 60) => String(v ?? '').slice(0, max);
const fieldStr = (v) => { const n = num(v); return n == null ? '' : String(n); };

function normalizeDb(raw) {
  const base = freshDb();
  if (!raw || typeof raw !== 'object') return base;
  const obj = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
  const byDate = (src, fn) => Object.fromEntries(Object.entries(obj(src))
    .filter(([k]) => DATE_RE.test(k)).map(([k, v]) => [k, fn(v)]).filter(([, v]) => v != null && (!Array.isArray(v) || v.length)));

  const settings = { ...base.settings };
  for (const k of Object.keys(settings)) settings[k] = nonNeg(obj(raw.settings)[k], settings[k]);

  const exercises = (Array.isArray(raw.exercises) ? raw.exercises : []).filter((e) => e && typeof e === 'object' && e.name)
    .map((e) => {
      const min = Math.max(1, Math.round(nonNeg(e.min, 8)));
      return { id: safeId(e.id), name: str(e.name, 40), cat: CATEGORIES.includes(e.cat) ? e.cat : '기타', min, max: Math.max(min, Math.round(nonNeg(e.max, 12))), ...(e.custom ? { custom: true } : {}) };
    });
  const finalExercises = exercises.length ? exercises : base.exercises;
  const exIds = new Set(finalExercises.map((e) => e.id)); // 폴백 적용 후 계산해야 기록이 사라지지 않음

  return {
    version: 1,
    settings,
    exercises: finalExercises,
    workouts: byDate(raw.workouts, (list) => (Array.isArray(list) ? list : [])
      .filter((en) => en && exIds.has(en.exId) && Array.isArray(en.sets))
      .map((en) => ({ id: safeId(en.id), exId: en.exId, sets: en.sets.filter((s) => s && typeof s === 'object').map((s) => ({ w: fieldStr(s.w), r: fieldStr(s.r), done: !!s.done })) }))),
    meals: byDate(raw.meals, (list) => (Array.isArray(list) ? list : []).filter((m) => m && m.name)
      .map((m) => ({ id: safeId(m.id), type: MEAL_TYPES.includes(m.type) ? m.type : '간식', name: str(m.name), kcal: nonNeg(m.kcal), p: nonNeg(m.p), c: nonNeg(m.c), f: nonNeg(m.f) }))),
    weights: byDate(raw.weights, (v) => { const n = num(v); return n > 0 ? n : null; }),
    foods: (Array.isArray(raw.foods) ? raw.foods : []).filter((f) => f && f.name)
      .map((f) => ({ name: str(f.name), kcal: nonNeg(f.kcal), p: nonNeg(f.p), c: nonNeg(f.c), f: nonNeg(f.f), uses: nonNeg(f.uses), last: nonNeg(f.last) })),
  };
}

function loadDb() {
  const s = localStorage.getItem(STORE_KEY);
  if (!s) return freshDb();
  try {
    return normalizeDb(JSON.parse(s));
  } catch (e) {
    // 파싱 실패 시 원본을 보존해 두고 알림 (빈 데이터로 덮어써 복구 불가가 되지 않도록)
    try { localStorage.setItem(`${STORE_KEY}.corrupt.${Date.now()}`, s); } catch {}
    setTimeout(() => alert('저장된 데이터를 읽지 못했어요. 원본은 따로 보관해 두었어요. 백업 파일이 있다면 설정 > 백업 불러오기로 복구하세요.'), 300);
    return freshDb();
  }
}

let saveTimer = null;
function save(now = false) {
  clearTimeout(saveTimer);
  const run = () => {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(db)); }
    catch (e) { toast('저장 실패: 저장 공간을 확인하세요'); console.error(e); }
  };
  now ? run() : (saveTimer = setTimeout(run, 300));
}
window.addEventListener('pagehide', () => save(true));
document.addEventListener('visibilitychange', () => { if (document.hidden) save(true); });

let db = loadDb();
const ui = { date: todayKey(), tab: 'workout', statEx: null };

/* ---------------- domain logic ---------------- */
const exById = (id) => db.exercises.find((e) => e.id === id);
// 기록으로 인정되는 세트: 반복수가 있고, (완료 체크했거나 무게를 직접 입력한) 세트
// → 무게 칸을 비워둔 채 반복수만 적은 진행 중 세트가 '맨몸'으로 잘못 집계되는 것을 막음
const validSets = (sets) => sets
  .filter((s) => num(s.r) > 0 && (s.done || String(s.w ?? '').trim() !== ''))
  .map((s) => ({ w: Math.max(0, num(s.w) ?? 0), r: num(s.r) }));
const e1rm = (w, r) => (r <= 1 ? w : w * (1 + r / 30)); // Epley
const volumeOf = (sets) => validSets(sets).reduce((a, s) => a + s.w * s.r, 0);
const repsOf = (sets) => validSets(sets).reduce((a, s) => a + s.r, 0);
const bestE1rm = (sets) => validSets(sets).reduce((a, s) => Math.max(a, e1rm(s.w, s.r)), 0);
/** 성장 지표: 무게가 있으면 추정 1RM, 맨몸 운동이면 최고 반복수 */
const isBodyweight = (exId) => historyOf(exId).every((h) => validSets(h.sets).every((s) => s.w === 0));
const bestMetric = (sets, bw) => (bw ? validSets(sets).reduce((a, s) => Math.max(a, s.r), 0) : bestE1rm(sets));

/** 해당 운동의 모든 기록을 날짜순으로 (beforeKey 이전만) */
function historyOf(exId, beforeKey = null) {
  return Object.keys(db.workouts).sort()
    .filter((k) => !beforeKey || k < beforeKey)
    .flatMap((k) => (db.workouts[k] || [])
      .filter((en) => en.exId === exId && validSets(en.sets).length)
      .map((en) => ({ date: k, sets: en.sets })));
}

/**
 * 이중 진행(Double Progression) 방식의 점진적 과부하 제안
 * - 지난번 최고 무게의 모든 세트가 목표 반복 상한에 도달 → 무게 증량, 반복은 하한부터
 * - 아니면 같은 무게로 각 세트 +1회 (상한까지)
 */
function suggestionFor(exId, dateK) {
  const ex = exById(exId);
  const hist = historyOf(exId, dateK);
  if (!ex || !hist.length) return null;
  const last = hist[hist.length - 1];
  const sets = validSets(last.sets);
  const top = Math.max(...sets.map((s) => s.w));
  const topSets = sets.filter((s) => s.w === top);
  const inc = num(db.settings.increment) > 0 ? num(db.settings.increment) : 2.5;
  const min = num(ex.min) || 8;
  const max = Math.max(num(ex.max) || 12, min);

  let target;
  if (top === 0 && topSets.every((s) => s.r >= max)) {
    // 맨몸 운동이 상한 도달: 자동으로 중량을 붙이지 않고 선택지를 안내
    target = { type: 'bwmax', w: 0, reps: topSets.map(() => max) };
  } else if (topSets.every((s) => s.r >= max)) {
    target = { type: 'up', w: round(top + inc, 0.01), reps: topSets.map(() => min) };
  } else {
    // 실패한 세트도 한 번에 하한까지 점프하지 않고 +1회씩
    target = { type: 'reps', w: top, reps: topSets.map((s) => Math.min(s.r + 1, max)) };
  }
  return { last, sets, top, target, min, max };
}

function setsText(sets) {
  const v = validSets(sets);
  if (!v.length) return '-';
  // 같은 무게 묶기: 60kg × 8, 8, 7
  const groups = [];
  v.forEach((s) => {
    const g = groups[groups.length - 1];
    if (g && g.w === s.w) g.r.push(s.r); else groups.push({ w: s.w, r: [s.r] });
  });
  return groups.map((g) => `${g.w ? fmt(g.w, 2) + 'kg' : '맨몸'} × ${g.r.join(', ')}`).join(' / ');
}

function dayTotals(k) {
  return (db.meals[k] || []).reduce((a, m) => ({
    kcal: a.kcal + (num(m.kcal) || 0), p: a.p + (num(m.p) || 0), c: a.c + (num(m.c) || 0), f: a.f + (num(m.f) || 0),
  }), { kcal: 0, p: 0, c: 0, f: 0 });
}

/* ---------------- toast & sheet ---------------- */
let toastTimer;
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 2200);
}

const sheet = $('#sheet');
function openSheet(html, onReady) {
  sheet.onclick = (e) => { if (e.target === sheet) closeSheet(); }; // 이전 시트의 핸들러 제거
  sheet.innerHTML = `<div class="sheet-inner"><div class="sheet-grip"></div>${html}</div>`;
  if (!sheet.open) sheet.showModal();
  onReady && onReady(sheet);
}
function closeSheet() { if (sheet.open) sheet.close(); }

/* ---------------- header / tabs ---------------- */
function renderHeader() {
  const showDate = ui.tab === 'workout' || ui.tab === 'diet';
  const isToday = ui.date === todayKey();
  $('#dateLabel').innerHTML = showDate
    ? `${esc(labelKey(ui.date))}<small>${isToday ? '오늘' : '날짜 변경'}</small>`
    : (ui.tab === 'stats' ? '통계' : '설정');
  $('#dateLabel').disabled = !showDate;
  $('#prevDay').style.visibility = $('#nextDay').style.visibility = showDate ? 'visible' : 'hidden';
}

$('#prevDay').onclick = () => { ui.date = shiftKey(ui.date, -1); render(); };
$('#nextDay').onclick = () => { ui.date = shiftKey(ui.date, 1); render(); };
$('#dateLabel').onclick = () => {
  openSheet(`<h2>날짜 선택</h2><input type="date" id="pickDate" value="${ui.date}">
    <div class="grid2" style="margin-top:12px"><button class="btn plain" id="pickToday">오늘</button><button class="btn" id="pickOk">이동</button></div>`, (s) => {
    $('#pickToday', s).onclick = () => { ui.date = todayKey(); render(); closeSheet(); };
    $('#pickOk', s).onclick = () => { const v = $('#pickDate', s).value; if (DATE_RE.test(v)) { ui.date = v; render(); } closeSheet(); };
  });
};

document.querySelectorAll('.tabbar button').forEach((b) => {
  b.onclick = () => { ui.tab = b.dataset.tab; render(); window.scrollTo(0, 0); };
});

function render() {
  document.querySelectorAll('.tabbar button').forEach((b) => b.classList.toggle('active', b.dataset.tab === ui.tab));
  renderHeader();
  const view = $('#view');
  ({ workout: renderWorkout, diet: renderDiet, stats: renderStats, settings: renderSettings })[ui.tab](view);
}

/* =========================================================
   운동 탭
   ========================================================= */
function workoutSummaryHtml(list) {
  const total = list.reduce((a, en) => a + en.sets.length, 0);
  const done = list.reduce((a, en) => a + en.sets.filter((s) => s.done).length, 0);
  const vol = list.reduce((a, en) => a + volumeOf(en.sets), 0);
  return `<div class="summary" style="margin-bottom:12px">
    <div class="stat"><b>${list.length}</b><span>종목</span></div>
    <div class="stat"><b>${done}/${total}</b><span>완료 세트</span></div>
    <div class="stat"><b id="sumVol">${fmt(vol, 0)}</b><span>총 볼륨(kg)</span></div>
  </div>`;
}

function deltaHtml(en, sug) {
  const vol = volumeOf(en.sets);
  const reps = repsOf(en.sets);
  if (!sug) return vol ? `<span class="muted small">볼륨 ${fmt(vol, 0)}kg</span>` : '';
  const prevVol = volumeOf(sug.last.sets);
  const useReps = prevVol === 0; // 맨몸 운동은 반복수로 비교
  const cur = useReps ? reps : vol;
  const prev = useReps ? repsOf(sug.last.sets) : prevVol;
  const prevTxt = useReps ? prev + '회' : fmt(prev, 0) + 'kg';
  if (!cur) return `<span class="muted small">지난번 ${prevTxt}</span>`;
  // 아직 진행 중이면 진척도만 보여주고, 모든 세트를 끝낸 뒤 증감을 표시
  if (en.sets.some((s) => !s.done)) return `<span class="muted small">${useReps ? reps + '회' : fmt(vol, 0) + 'kg'} / 지난번 ${prevTxt}</span>`;
  const diff = cur - prev;
  const pct = prev ? Math.round((diff / prev) * 100) : 0;
  const cls = diff > 0 ? 'up' : diff < 0 ? 'down' : '';
  const arrow = diff > 0 ? '▲' : diff < 0 ? '▼' : '＝';
  return `<span class="delta ${cls}">${useReps ? reps + '회' : fmt(vol, 0) + 'kg'} ${arrow} ${diff ? Math.abs(pct) + '%' : '유지'}</span>`;
}

function prBadge(en) {
  const bw = isBodyweight(en.exId);
  const best = bestMetric(en.sets, bw);
  if (!best) return '';
  const prevBest = historyOf(en.exId, ui.date).reduce((a, h) => Math.max(a, bestMetric(h.sets, bw)), 0);
  return prevBest && best > prevBest + 0.01 ? '<span class="pr">🏆 PR</span>' : '';
}

function placeholderFor(sug, en, i, field) {
  // 작업 세트 수만큼만 목표값을 제안 (워밍업 등 추가 세트는 직전 세트 값을 힌트로)
  if (sug && i < sug.target.reps.length) {
    if (field === 'w') return fmt(sug.target.w, 2).replace(/,/g, '');
    return String(sug.target.reps[i]);
  }
  // 제안이 없으면 직전 세트 값을 힌트로
  const prev = en.sets[i - 1];
  return prev ? (prev[field] ?? '') : field === 'w' ? 'kg' : '회';
}

function exerciseCard(en) {
  const ex = exById(en.exId) || { name: '(삭제된 운동)', cat: '', min: 8, max: 12 };
  const sug = suggestionFor(en.exId, ui.date);
  let hint = '';
  if (sug) {
    const t = sug.target;
    const msg = t.type === 'up'
      ? `<b>⬆ 무게 올릴 차례!</b> ${fmt(t.w, 2)}kg × ${t.reps[0]}회부터`
      : t.type === 'bwmax'
        ? `<b>🎯 상한 달성!</b> 중량 추가(+${fmt(num(db.settings.increment) || 2.5, 2)}kg) 또는 ⋯에서 목표 반복을 올려보세요`
        : `<b>➕ 반복수 늘리기</b> ${t.w ? fmt(t.w, 2) + 'kg' : '맨몸'} × ${t.reps.join(', ')}`;
    hint = `<div class="hint">${msg}
      <span class="prev">지난번 ${esc(shortKey(sug.last.date))}: ${esc(setsText(sug.last.sets))}</span></div>`;
  } else {
    hint = `<div class="hint"><b>첫 기록</b> · 목표 ${ex.min}–${ex.max}회 범위로 시작해 보세요</div>`;
  }
  const rows = en.sets.map((s, i) => `
    <tr class="${s.done ? 'done' : ''}">
      <td>${i + 1}</td>
      <td><input inputmode="decimal" enterkeyhint="next" data-f="w" data-en="${en.id}" data-i="${i}" value="${esc(s.w)}" placeholder="${esc(placeholderFor(sug, en, i, 'w'))}" aria-label="${i + 1}세트 무게"></td>
      <td><input inputmode="numeric" enterkeyhint="done" data-f="r" data-en="${en.id}" data-i="${i}" value="${esc(s.r)}" placeholder="${esc(placeholderFor(sug, en, i, 'r'))}" aria-label="${i + 1}세트 반복"></td>
      <td><button class="done-btn" data-act="done" data-en="${en.id}" data-i="${i}" aria-label="세트 완료">✓</button></td>
      <td><button class="del-btn" data-act="del-set" data-en="${en.id}" data-i="${i}" aria-label="세트 삭제">✕</button></td>
    </tr>`).join('');
  return `<div class="card" data-card="${en.id}">
    <div class="ex-head">
      <div><div class="ex-name">${esc(ex.name)} ${prBadge(en)}</div><div class="ex-cat">${esc(ex.cat)} · 목표 ${ex.min}–${ex.max}회</div></div>
      <button class="link" data-act="ex-menu" data-en="${en.id}" aria-label="운동 메뉴">⋯</button>
    </div>
    ${hint}
    <table class="sets"><thead><tr><th>세트</th><th>kg</th><th>회</th><th></th><th></th></tr></thead><tbody>${rows}</tbody></table>
    <div class="ex-foot">
      <button class="btn ghost" data-act="add-set" data-en="${en.id}">+ 세트</button>
      <span data-delta="${en.id}">${deltaHtml(en, sug)}</span>
    </div>
  </div>`;
}

function lastWorkoutDay(beforeKey) {
  return Object.keys(db.workouts).filter((k) => k < beforeKey && (db.workouts[k] || []).length).sort().pop();
}

function renderWorkout(view) {
  const list = db.workouts[ui.date] || [];
  let html = '';
  if (!list.length) {
    const lastDay = lastWorkoutDay(ui.date);
    html = `<div class="card empty"><span class="big">🏋️</span>아직 기록된 운동이 없어요.<br>운동을 추가하면 지난 기록을 바탕으로<br>오늘의 목표를 제안해 드려요.</div>`;
    if (lastDay) {
      const names = db.workouts[lastDay].map((en) => exById(en.exId)?.name).filter(Boolean).join(', ');
      html += `<button class="btn plain block" data-act="copy-day" data-day="${lastDay}" style="margin-bottom:10px">↺ ${esc(shortKey(lastDay))} 루틴 불러오기<br></button>
        <p class="muted small" style="margin:-4px 4px 12px">${esc(names)}</p>`;
    }
  } else {
    html = workoutSummaryHtml(list) + list.map(exerciseCard).join('');
  }
  html += `<button class="btn block" data-act="add-ex">+ 운동 추가</button>`;
  view.innerHTML = html;
}

function newEntry(exId) {
  const sug = suggestionFor(exId, ui.date);
  const n = sug ? sug.target.reps.length : 3; // 지난번 최고 무게 작업 세트 수
  return { id: uid(), exId, sets: Array.from({ length: n }, () => ({ w: '', r: '', done: false })) };
}

function findEntry(id) { return (db.workouts[ui.date] || []).find((en) => en.id === id); }

function openAddExercise() {
  const recentIds = [...new Set(Object.keys(db.workouts).sort().reverse().flatMap((k) => db.workouts[k].map((en) => en.exId)))].slice(0, 8);
  let cat = '전체';
  const draw = (s) => {
    const q = $('#exSearch', s).value.trim().toLowerCase();
    const items = db.exercises
      .filter((e) => (cat === '전체' || (cat === '최근' ? recentIds.includes(e.id) : e.cat === cat)) && e.name.toLowerCase().includes(q))
      .sort((a, b) => (cat === '최근' ? recentIds.indexOf(a.id) - recentIds.indexOf(b.id) : 0));
    $('#exList', s).innerHTML = items.map((e) => `<button class="list-item" data-pick="${e.id}"><span>${esc(e.name)}</span><span class="muted small">${esc(e.cat)}</span></button>`).join('')
      + (q && !db.exercises.some((e) => e.name.toLowerCase() === q)
        ? `<button class="list-item" data-new="1"><span>➕ "${esc($('#exSearch', s).value.trim())}" 새 운동 만들기</span></button>` : '')
      || '<p class="muted small">검색 결과가 없어요</p>';
    s.querySelectorAll('[data-cat]').forEach((c) => c.classList.toggle('on', c.dataset.cat === cat));
  };
  const cats = ['전체', ...(recentIds.length ? ['최근'] : []), ...CATEGORIES];
  openSheet(`<h2>운동 추가</h2>
    <input id="exSearch" type="search" placeholder="운동 이름 검색 / 새로 만들기" autocomplete="off">
    <div class="chips" style="margin-top:8px">${cats.map((c) => `<button class="chip" data-cat="${c}">${c}</button>`).join('')}</div>
    <div class="scroll-list" id="exList"></div>`, (s) => {
    if (recentIds.length) cat = '최근';
    draw(s);
    $('#exSearch', s).oninput = () => { if ($('#exSearch', s).value) cat = '전체'; draw(s); };
    s.onclick = (e) => {
      if (e.target === s) return closeSheet();
      const c = e.target.closest('[data-cat]');
      if (c) { cat = c.dataset.cat; draw(s); return; }
      const p = e.target.closest('[data-pick]');
      if (p) return addExerciseToDay(p.dataset.pick);
      if (e.target.closest('[data-new]')) openNewExercise($('#exSearch', s).value.trim());
    };
  });
}

function addExerciseToDay(exId) {
  (db.workouts[ui.date] ||= []).push(newEntry(exId));
  save(); closeSheet(); render();
  requestAnimationFrame(() => $('#view .card:last-of-type')?.scrollIntoView({ behavior: 'smooth', block: 'center' }));
}

function openNewExercise(name) {
  openSheet(`<h2>새 운동</h2>
    <label class="f">이름<input id="nxName" value="${esc(name)}" maxlength="40"></label>
    <label class="f">부위<select id="nxCat">${CATEGORIES.map((c) => `<option>${c}</option>`).join('')}</select></label>
    <div class="grid2"><label class="f">목표 반복 (최소)<input id="nxMin" inputmode="numeric" value="8"></label>
    <label class="f">목표 반복 (최대)<input id="nxMax" inputmode="numeric" value="12"></label></div>
    <button class="btn block" id="nxOk">추가</button>`, (s) => {
    s.onclick = (e) => { if (e.target === s) closeSheet(); };
    $('#nxOk', s).onclick = () => {
      const n = $('#nxName', s).value.trim();
      if (!n) return toast('이름을 입력하세요');
      if (db.exercises.some((e) => e.name === n)) return toast('이미 있는 운동이에요');
      const min = Math.max(1, Math.round(num($('#nxMin', s).value) || 8));
      const max = Math.max(min, Math.round(num($('#nxMax', s).value) || 12));
      const ex = { id: uid(), name: n, cat: $('#nxCat', s).value, min, max, custom: true };
      db.exercises.push(ex);
      addExerciseToDay(ex.id);
    };
  });
}

function openExerciseMenu(enId) {
  const en = findEntry(enId);
  const ex = en && exById(en.exId);
  if (!en || !ex) return;
  openSheet(`<h2>${esc(ex.name)}</h2>
    <p class="muted small">목표 반복 범위: 모든 세트가 최대치에 도달하면 다음번에 무게 증량을 제안해요.</p>
    <div class="grid2"><label class="f">최소 반복<input id="emMin" inputmode="numeric" value="${ex.min}"></label>
    <label class="f">최대 반복<input id="emMax" inputmode="numeric" value="${ex.max}"></label></div>
    <button class="btn block" id="emSave">저장</button>
    <div class="row" style="margin-top:8px">
      <button class="btn plain" style="flex:1" id="emUp">▲ 위로</button>
      <button class="btn plain" style="flex:1" id="emDown">▼ 아래로</button>
    </div>
    <button class="btn danger block" id="emDel" style="margin-top:6px">오늘 기록에서 삭제</button>`, (s) => {
    s.onclick = (e) => { if (e.target === s) closeSheet(); };
    $('#emSave', s).onclick = () => {
      const min = Math.max(1, Math.round(num($('#emMin', s).value) || ex.min));
      ex.min = min; ex.max = Math.max(min, Math.round(num($('#emMax', s).value) || ex.max));
      save(); closeSheet(); render();
    };
    const move = (d) => {
      const list = db.workouts[ui.date]; const i = list.indexOf(en); const j = i + d;
      if (j < 0 || j >= list.length) return;
      [list[i], list[j]] = [list[j], list[i]]; save(); closeSheet(); render();
    };
    $('#emUp', s).onclick = () => move(-1);
    $('#emDown', s).onclick = () => move(1);
    $('#emDel', s).onclick = () => {
      if (!confirm(`${ex.name} 기록을 오늘에서 삭제할까요?`)) return;
      const list = db.workouts[ui.date];
      list.splice(list.indexOf(en), 1);
      if (!list.length) delete db.workouts[ui.date];
      save(); closeSheet(); render();
    };
  });
}

/* 운동 탭 이벤트 (위임) */
$('#view').addEventListener('click', (e) => {
  const b = e.target.closest('[data-act]');
  if (!b) return;
  const act = b.dataset.act;
  const en = b.dataset.en ? findEntry(b.dataset.en) : null;
  const i = b.dataset.i != null ? Number(b.dataset.i) : null;

  switch (act) {
    case 'add-ex': return openAddExercise();
    case 'ex-menu': return openExerciseMenu(b.dataset.en);
    case 'copy-day': {
      db.workouts[ui.date] = db.workouts[b.dataset.day].map((x) => newEntry(x.exId));
      save(); render(); toast('루틴을 불러왔어요'); return;
    }
    case 'add-set': {
      const last = en.sets[en.sets.length - 1];
      en.sets.push({ w: last ? last.w : '', r: '', done: false });
      save(); render(); return;
    }
    case 'del-set': {
      en.sets.splice(i, 1);
      save(); render(); return;
    }
    case 'done': {
      const s = en.sets[i];
      if (s.done) { s.done = false; save(); render(); return; }
      const row = b.closest('tr');
      const wIn = row.querySelector('[data-f="w"]');
      const rIn = row.querySelector('[data-f="r"]');
      // 빈 칸은 제안값(placeholder)으로 채움
      if (s.w === '' && num(wIn.placeholder) != null) s.w = String(num(wIn.placeholder));
      if (s.r === '' && num(rIn.placeholder) != null) s.r = String(num(rIn.placeholder));
      if (!(num(s.r) > 0)) { toast('반복 횟수를 입력하세요'); rIn.focus(); return; }
      s.done = true;
      save(); render();
      startRest();
      return;
    }
    // 식단/설정 탭 액션은 각자 처리
    default: return handleOtherAction(act, b, e);
  }
});

$('#view').addEventListener('input', (e) => {
  const t = e.target;
  if (!t.dataset.f || !t.dataset.en) return;
  const en = findEntry(t.dataset.en);
  if (!en) return;
  en.sets[Number(t.dataset.i)][t.dataset.f] = t.value.trim();
  save();
  // 포커스를 잃지 않도록 전체 렌더 대신 수치만 갱신
  const d = $(`[data-delta="${en.id}"]`);
  if (d) d.innerHTML = deltaHtml(en, suggestionFor(en.exId, ui.date));
  const sv = $('#sumVol');
  if (sv) sv.textContent = fmt((db.workouts[ui.date] || []).reduce((a, x) => a + volumeOf(x.sets), 0), 0);
});

// 키보드 "다음/완료" 로 다음 칸 이동
$('#view').addEventListener('keydown', (e) => {
  if (e.key !== 'Enter' || !e.target.dataset.f) return;
  e.preventDefault();
  const inputs = [...document.querySelectorAll('#view input[data-f]')];
  const next = inputs[inputs.indexOf(e.target) + 1];
  next ? next.focus() : e.target.blur();
});

/* ---------------- rest timer ---------------- */
const rest = { end: 0, total: 0, tick: null };
function startRest(sec = num(db.settings.rest) ?? 90) { // 0초 = 타이머 끄기
  if (sec <= 0) return;
  rest.total = sec;
  rest.end = Date.now() + sec * 1000;
  $('#restTimer').hidden = false;
  $('#restTimer').classList.remove('finished');
  clearInterval(rest.tick);
  rest.tick = setInterval(updateRest, 250);
  updateRest();
}
function updateRest() {
  const left = Math.max(0, Math.ceil((rest.end - Date.now()) / 1000));
  $('#restText').textContent = left ? `휴식 ${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}` : '휴식 끝! 다음 세트 💪';
  $('#restFill').style.width = `${rest.total ? (left / rest.total) * 100 : 0}%`;
  if (!left) {
    clearInterval(rest.tick);
    $('#restTimer').classList.add('finished');
    navigator.vibrate?.([200, 100, 200]);
    setTimeout(() => { if (rest.end <= Date.now()) $('#restTimer').hidden = true; }, 4000);
  }
}
$('#restTimer').addEventListener('click', (e) => {
  const v = e.target.dataset.rest;
  if (!v) return;
  if (v === 'stop') { clearInterval(rest.tick); rest.end = 0; $('#restTimer').hidden = true; return; }
  const left = Math.max(0, rest.end - Date.now()) / 1000 + Number(v);
  if (left <= 0) { clearInterval(rest.tick); rest.end = 0; $('#restTimer').hidden = true; return; }
  rest.end = Date.now() + left * 1000;
  rest.total = Math.max(rest.total, left);
  if (!$('#restTimer').classList.contains('finished')) updateRest(); else startRest(left);
});

/* =========================================================
   식단 탭
   ========================================================= */
function macroBar(label, val, target, cls = '') {
  const pct = target ? Math.min(100, (val / target) * 100) : 0;
  const over = target && val > target * 1.05;
  return `<div class="macro"><div class="row between"><span>${label}</span>
    <span><b>${fmt(val, 0)}</b> <span class="muted">/ ${fmt(target, 0)}</span></span></div>
    <div class="bar ${cls} ${over ? 'over' : ''}"><i style="width:${pct}%"></i></div></div>`;
}

function renderDiet(view) {
  const meals = db.meals[ui.date] || [];
  const t = dayTotals(ui.date);
  const st = db.settings;
  const bw = db.weights[ui.date];
  const left = Math.round((num(st.protein) || 0) - t.p);

  let html = `<div class="card">
    <div class="row between"><h3>오늘 섭취</h3>
      <span class="small ${left > 0 ? 'muted' : ''}" style="${left <= 0 ? 'color:var(--good);font-weight:700' : ''}">${left > 0 ? `단백질 ${left}g 남음` : '단백질 목표 달성 ✅'}</span></div>
    ${macroBar('칼로리 (kcal)', t.kcal, num(st.kcal))}
    ${macroBar('단백질 (g)', t.p, num(st.protein), 'p')}
    <div class="grid2">${macroBar('탄수화물 (g)', t.c, num(st.carbs))}${macroBar('지방 (g)', t.f, num(st.fat))}</div>
  </div>
  <div class="card row between">
    <div><h3>체중</h3><span class="muted small">아침 공복 측정 권장</span></div>
    <div class="row" style="width:140px"><input inputmode="decimal" id="bwInput" value="${bw ?? ''}" placeholder="kg" aria-label="체중 kg"></div>
  </div>`;

  for (const type of MEAL_TYPES) {
    const items = meals.filter((m) => m.type === type);
    const sum = items.reduce((a, m) => a + (num(m.kcal) || 0), 0);
    html += `<div class="section-title row between"><span>${type}</span><span>${items.length ? fmt(sum, 0) + ' kcal' : ''}</span></div>
      <div class="card">${items.map((m) => `
        <div class="meal-item">
          <div><div class="name">${esc(m.name)}</div>
          <div class="meta">${fmt(num(m.kcal), 0)}kcal · 단 ${fmt(num(m.p))}g · 탄 ${fmt(num(m.c))}g · 지 ${fmt(num(m.f))}g</div></div>
          <button class="link" data-act="del-meal" data-id="${m.id}" aria-label="삭제">✕</button>
        </div>`).join('')}
        <button class="btn ghost block" data-act="add-meal" data-type="${type}" ${items.length ? 'style="margin-top:8px"' : ''}>+ ${type} 추가</button>
      </div>`;
  }
  view.innerHTML = html;

  // input 마다 반영 → 키보드를 닫지 않고 앱을 내려도 유실되지 않음
  const applyBw = (e, final) => {
    const v = num(e.target.value);
    if (v && v > 20 && v < 400) {
      db.weights[ui.date] = v;
      // 가장 최근 날짜의 체중일 때만 '현재 체중'으로 반영 (과거 기록 수정 시 덮어쓰지 않음)
      if (ui.date >= Object.keys(db.weights).sort().pop()) db.settings.bodyweight = v;
      if (final) toast('체중 저장됨');
    } else if (!e.target.value.trim()) {
      delete db.weights[ui.date];
      const lastK = Object.keys(db.weights).sort().pop(); // 최신 체중으로 복구
      if (lastK) db.settings.bodyweight = db.weights[lastK];
    }
    else { if (final) toast('올바른 체중을 입력하세요'); return; }
    save();
  };
  $('#bwInput').addEventListener('input', (e) => applyBw(e, false));
  $('#bwInput').addEventListener('change', (e) => applyBw(e, true));
}

function openAddMeal(type) {
  const foods = [...db.foods].sort((a, b) => (b.uses || 0) - (a.uses || 0) || (b.last || 0) - (a.last || 0)).slice(0, 16);
  openSheet(`<h2>${type} 추가</h2>
    ${foods.length ? `<div class="muted small" style="margin-bottom:6px">자주 먹은 음식 (탭하면 채워져요)</div>
      <div class="chips" style="margin-bottom:10px">${foods.map((f, i) => `<button class="chip" data-food="${i}">${esc(f.name)}</button>`).join('')}</div>` : ''}
    <label class="f">음식 이름<input id="mName" maxlength="40" placeholder="예: 닭가슴살 100g" autocomplete="off"></label>
    <div class="grid2">
      <label class="f">칼로리 (kcal)<input id="mKcal" inputmode="decimal"></label>
      <label class="f">단백질 (g)<input id="mP" inputmode="decimal"></label>
      <label class="f">탄수화물 (g)<input id="mC" inputmode="decimal"></label>
      <label class="f">지방 (g)<input id="mF" inputmode="decimal"></label>
    </div>
    <label class="f">수량 (배수)<input id="mQty" inputmode="decimal" value="1"></label>
    <p class="muted small" style="margin:-2px 0 10px">kcal을 비워두면 단·탄·지로 자동 계산돼요 (4/4/9)</p>
    <button class="btn block" id="mOk">추가</button>`, (s) => {
    s.onclick = (e) => {
      if (e.target === s) return closeSheet();
      const c = e.target.closest('[data-food]');
      if (!c) return;
      const f = foods[Number(c.dataset.food)];
      $('#mName', s).value = f.name; $('#mKcal', s).value = f.kcal ?? '';
      $('#mP', s).value = f.p ?? ''; $('#mC', s).value = f.c ?? ''; $('#mF', s).value = f.f ?? '';
    };
    $('#mOk', s).onclick = () => {
      const name = $('#mName', s).value.trim();
      if (!name) return toast('음식 이름을 입력하세요');
      const qty = num($('#mQty', s).value) ?? 1;
      if (!(qty > 0)) return toast('수량은 0보다 커야 해요');
      const p = num($('#mP', s).value) || 0, c = num($('#mC', s).value) || 0, f = num($('#mF', s).value) || 0;
      let kcal = num($('#mKcal', s).value);
      if (kcal == null) kcal = p * 4 + c * 4 + f * 9;
      if ([p, c, f, kcal, qty].some((v) => v < 0)) return toast('0 이상의 숫자를 입력하세요');
      const r1 = (x) => Math.round(x * qty * 10) / 10;
      const label = qty !== 1 ? `${name} ×${qty}` : name;
      (db.meals[ui.date] ||= []).push({ id: uid(), type, name: label, kcal: r1(kcal), p: r1(p), c: r1(c), f: r1(f) });
      // 1회분 기준으로 음식 저장
      const ex = db.foods.find((x) => x.name === name);
      if (ex) Object.assign(ex, { kcal, p, c, f, uses: (ex.uses || 0) + 1, last: Date.now() });
      else db.foods.push({ name, kcal, p, c, f, uses: 1, last: Date.now() });
      save(); closeSheet(); render(); toast(`${label} 추가됨`);
    };
  });
}

/* =========================================================
   통계 탭
   ========================================================= */
function lineChart(points, unit = '') {
  points = points.filter((p) => Number.isFinite(p.y));
  if (!points.length) return '<p class="muted small">기록이 아직 없어요</p>';
  // 실제 화면 폭 기준으로 viewBox를 잡아 글자·점이 찌그러지지 않게
  const W = Math.round(Math.min(608, Math.max(260, ($('#view').clientWidth || 358) - 30))), H = 180, L = 36, R = 14, T = 12, B = 22;
  const ys = points.map((p) => p.y);
  let min = Math.min(...ys), max = Math.max(...ys);
  if (min === max) { min -= 1; max += 1; }
  const pad = (max - min) * 0.12; min -= pad; max += pad;
  const x = (i) => (points.length === 1 ? (L + W - R) / 2 : L + (i * (W - L - R)) / (points.length - 1));
  const y = (v) => T + (1 - (v - min) / (max - min)) * (H - T - B);
  const grid = [0, 0.5, 1].map((f) => {
    const v = min + (max - min) * f;
    return `<line class="grid" x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}"/><text x="${L - 4}" y="${y(v) + 3}" text-anchor="end">${fmt(v, 0)}</text>`;
  }).join('');
  const path = points.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.y).toFixed(1)}`).join('');
  const step = Math.max(1, Math.ceil(points.length / 6));
  const labels = points.map((p, i) => (i % step === 0 || i === points.length - 1)
    ? `<text x="${x(i)}" y="${H - 6}" text-anchor="${points.length > 1 && i === points.length - 1 ? 'end' : i === 0 && points.length > 1 ? 'start' : 'middle'}">${esc(p.label)}</text>` : '').join('');
  const dots = points.map((p, i) => `<circle class="dot" cx="${x(i)}" cy="${y(p.y)}" r="3"><title>${esc(p.label)} ${fmt(p.y)}${unit}</title></circle>`).join('');
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="추이 그래프">${grid}<path class="ln" d="${path}"/>${dots}${labels}</svg>`;
}

function renderStats(view) {
  const today = todayKey();
  const days7 = Array.from({ length: 7 }, (_, i) => shiftKey(today, -i));
  const wDays = days7.filter((k) => (db.workouts[k] || []).some((en) => validSets(en.sets).length));
  const vol7 = days7.reduce((a, k) => a + (db.workouts[k] || []).reduce((b, en) => b + volumeOf(en.sets), 0), 0);
  const mealDays = days7.filter((k) => (db.meals[k] || []).length);
  const avg = (f) => (mealDays.length ? mealDays.reduce((a, k) => a + dayTotals(k)[f], 0) / mealDays.length : null);

  // 운동별 기록
  const usedIds = [...new Set(Object.keys(db.workouts).sort().reverse()
    .flatMap((k) => db.workouts[k].filter((en) => validSets(en.sets).length).map((en) => en.exId)))].filter(exById);
  if (!usedIds.includes(ui.statEx)) ui.statEx = usedIds[0] || null;

  let exHtml = '<div class="empty">운동을 기록하면 종목별 성장 그래프가 보여요</div>';
  if (ui.statEx) {
    const hist = historyOf(ui.statEx);
    const bw = isBodyweight(ui.statEx);
    let best = 0;
    const rows = hist.map((h) => {
      const e = bestMetric(h.sets, bw);
      const isPr = e > best + 0.01; if (isPr) best = e;
      return { ...h, e, isPr };
    });
    exHtml = `<div class="chips" style="margin-bottom:10px">${usedIds.map((id) => `<button class="chip ${id === ui.statEx ? 'on' : ''}" data-act="stat-ex" data-id="${id}">${esc(exById(id).name)}</button>`).join('')}</div>
      <div class="muted small">${bw ? '최고 반복수 추이 · 회' : '추정 1RM (Epley) 추이 · kg'}</div>
      ${lineChart(rows.filter((r) => r.e > 0).slice(-20).map((r) => ({ label: shortKey(r.date), y: r.e })), bw ? '회' : 'kg')}
      <table class="hist">${rows.slice(-12).reverse().map((r) => `<tr><td>${esc(shortKey(r.date))} ${r.isPr ? '<span class="pr">PR</span>' : ''}</td>
        <td class="small">${esc(setsText(r.sets))}</td><td><b>${r.e > 0 ? fmt(r.e) : '-'}</b></td></tr>`).join('')}</table>`;
  }

  const wKeys = Object.keys(db.weights).sort().slice(-30);
  const weightHtml = wKeys.length
    ? lineChart(wKeys.map((k) => ({ label: shortKey(k), y: num(db.weights[k]) })), 'kg')
    : '<div class="empty">식단 탭에서 체중을 기록해 보세요</div>';

  view.innerHTML = `
    <div class="section-title">최근 7일</div>
    <div class="summary">
      <div class="stat"><b>${wDays.length}일</b><span>운동</span></div>
      <div class="stat"><b>${fmt(vol7 / 1000, 1)}t</b><span>총 볼륨</span></div>
      <div class="stat"><b>${avg('p') == null ? '-' : fmt(avg('p'), 0) + 'g'}</b><span>평균 단백질</span></div>
    </div>
    <div class="summary" style="margin-top:8px">
      <div class="stat"><b>${avg('kcal') == null ? '-' : fmt(avg('kcal'), 0)}</b><span>평균 kcal</span></div>
      <div class="stat"><b>${fmt(num(db.settings.protein), 0)}g</b><span>단백질 목표</span></div>
      <div class="stat"><b>${wKeys.length ? fmt(num(db.weights[wKeys[wKeys.length - 1]])) + 'kg' : '-'}</b><span>최근 체중</span></div>
    </div>
    <div class="section-title">종목별 성장</div>
    <div class="card">${exHtml}</div>
    <div class="section-title">체중 변화</div>
    <div class="card">${weightHtml}</div>`;
}

/* =========================================================
   설정 탭
   ========================================================= */
function renderSettings(view) {
  const s = db.settings;
  const field = (key, label, mode = 'decimal') => `<label class="f">${label}<input data-set="${key}" inputmode="${mode}" value="${esc(s[key])}"></label>`;
  const custom = db.exercises.filter((e) => e.custom);
  view.innerHTML = `
    <div class="section-title">하루 목표</div>
    <div class="card">
      <div class="grid2">${field('kcal', '칼로리 (kcal)')}${field('protein', '단백질 (g)')}${field('carbs', '탄수화물 (g)')}${field('fat', '지방 (g)')}</div>
      <button class="btn ghost block" data-act="auto-protein">체중 × 2g 으로 단백질 목표 설정 (현재 ${fmt(num(s.bodyweight))}kg)</button>
      <p class="muted small" style="margin:8px 2px 0">근성장에는 보통 체중 1kg당 1.6–2.2g 의 단백질이 권장돼요.</p>
    </div>
    <div class="section-title">운동</div>
    <div class="card">
      <div class="grid2">${field('increment', '증량 단위 (kg)')}${field('rest', '휴식 타이머 (초)', 'numeric')}</div>
      <p class="muted small" style="margin:0 2px">모든 세트가 목표 반복 상한에 도달하면 다음 운동 때 증량 단위만큼 무게를 올리도록 제안해요.</p>
    </div>
    ${custom.length ? `<div class="section-title">내가 만든 운동</div><div class="card">${custom.map((e) => `
      <div class="meal-item"><div><div class="name">${esc(e.name)}</div><div class="meta">${esc(e.cat)} · ${e.min}–${e.max}회</div></div>
      <button class="link" data-act="del-ex" data-id="${e.id}" aria-label="삭제">✕</button></div>`).join('')}</div>` : ''}
    <div class="section-title">데이터</div>
    <div class="card">
      <p class="muted small" style="margin:0 2px 10px">데이터는 이 기기 브라우저에만 저장돼요. 브라우저 데이터를 지우면 사라지니 가끔 백업해 두세요.</p>
      <div class="grid2">
        <button class="btn plain" data-act="export">⬇ 백업 내보내기</button>
        <button class="btn plain" data-act="import">⬆ 백업 불러오기</button>
      </div>
      <input type="file" id="importFile" accept=".json,application/json,text/plain" hidden>
      <button class="btn danger block" data-act="reset" style="margin-top:6px">모든 데이터 초기화</button>
    </div>
    <p class="muted small" style="text-align:center">오버로드 로그 · 홈 화면에 추가하면 앱처럼 쓸 수 있어요</p>`;

  view.querySelectorAll('[data-set]').forEach((inp) => {
    inp.addEventListener('input', () => { const v = num(inp.value); if (v != null && v >= 0) { s[inp.dataset.set] = v; save(); } });
    inp.addEventListener('change', () => {
      const v = num(inp.value);
      if (v == null || v < 0) { toast('0 이상의 숫자를 입력하세요'); inp.value = s[inp.dataset.set]; return; }
      s[inp.dataset.set] = v; save(); toast('저장됨');
    });
  });
  $('#importFile').addEventListener('change', importBackup);
}

async function exportBackup() {
  save(true);
  const name = `overload-backup-${todayKey()}.json`;
  const json = JSON.stringify(db, null, 2);
  // 모바일(특히 iOS 홈 화면 앱)에서는 공유 시트로 '파일에 저장'/메신저 전송이 가장 확실함
  try {
    const file = new File([json], name, { type: 'application/json' });
    if (navigator.canShare?.({ files: [file] })) { await navigator.share({ files: [file], title: '오버로드 백업' }); return; }
  } catch (e) { if (e.name === 'AbortError') return; }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
  a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}

function importBackup(e) {
  const file = e.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const data = JSON.parse(reader.result);
      if (!data || typeof data !== 'object' || !('workouts' in data || 'meals' in data)) throw new Error('형식 오류');
      if (!confirm('현재 데이터를 백업 파일로 덮어쓸까요?')) return;
      db = normalizeDb(data); save(true); render(); toast('백업을 불러왔어요');
    } catch (err) { toast('올바른 백업 파일이 아니에요'); }
    finally { e.target.value = ''; }
  };
  reader.readAsText(file);
}

function handleOtherAction(act, b) {
  switch (act) {
    case 'add-meal': return openAddMeal(b.dataset.type);
    case 'del-meal': {
      const list = db.meals[ui.date] || [];
      const i = list.findIndex((m) => m.id === b.dataset.id);
      if (i < 0 || !confirm(`${list[i].name} 을(를) 삭제할까요?`)) return;
      list.splice(i, 1); if (!list.length) delete db.meals[ui.date];
      save(); render(); return;
    }
    case 'stat-ex': ui.statEx = b.dataset.id; render(); return;
    case 'auto-protein':
      db.settings.protein = Math.round((num(db.settings.bodyweight) || 70) * 2);
      save(); render(); toast(`단백질 목표 ${db.settings.protein}g`); return;
    case 'del-ex': {
      const ex = exById(b.dataset.id);
      const used = Object.values(db.workouts).some((l) => l.some((en) => en.exId === ex.id));
      if (used) return toast('기록이 있는 운동은 삭제할 수 없어요');
      if (!confirm(`${ex.name} 을(를) 삭제할까요?`)) return;
      db.exercises = db.exercises.filter((x) => x.id !== ex.id); save(); render(); return;
    }
    case 'export': return exportBackup();
    case 'import': return $('#importFile').click();
    case 'reset':
      if (!confirm('정말 모든 기록을 삭제할까요? 되돌릴 수 없어요.')) return;
      if (!confirm('마지막 확인: 백업은 해두셨나요?')) return;
      db = freshDb(); save(true); render(); toast('초기화했어요'); return;
  }
}

/* ---------------- boot ---------------- */
render();
navigator.storage?.persist?.().catch(() => {});
if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  navigator.serviceWorker.register('sw.js').catch((e) => console.warn('SW 등록 실패', e));
}
// 자정이 지나 앱을 다시 열었을 때 '오늘'로 맞춰줌
let lastToday = todayKey();
document.addEventListener('visibilitychange', () => {
  if (document.hidden) return;
  const t = todayKey();
  if (t !== lastToday && !sheet.open && !document.activeElement?.matches('input')) {
    if (ui.date === lastToday) ui.date = t;
    lastToday = t; render();
  }
});

// 가상 키보드가 열려 있는 동안 하단 탭바/타이머가 입력칸을 가리지 않도록 숨김
document.addEventListener('focusin', (e) => { if (e.target.matches('main input')) document.body.classList.add('typing'); });
document.addEventListener('focusout', () => setTimeout(() => {
  if (!document.activeElement?.matches('main input')) document.body.classList.remove('typing');
}, 50));
