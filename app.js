'use strict';

/* =========================================================
   오버로드 로그 v2 — 점진적 과부하 운동 · 유산소 · 식단 기록 (오프라인 PWA)
   모든 데이터는 이 기기의 localStorage 에만 저장됩니다.
   ========================================================= */

const STORE_KEY = 'overload.v1';
const REST_KEY = 'overload.rest';
const DAY_NAMES = ['일', '월', '화', '수', '목', '금', '토'];
const MEAL_TYPES = ['아침', '점심', '저녁', '간식'];
const CATEGORIES = ['가슴', '등', '하체', '어깨', '팔', '복근', '기타'];
const LB = 0.45359237; // 1lb = 0.4536kg

// [이름, 부위, 목표 반복 최소, 최대] — 순서 = 고정 id(d0, d1 …), 뒤에만 추가할 것
const DEFAULT_EXERCISES = [
  ['벤치프레스', '가슴', 6, 10], ['인클라인 덤벨 프레스', '가슴', 8, 12], ['케이블 플라이', '가슴', 10, 15],
  ['스쿼트', '하체', 5, 8], ['레그 프레스', '하체', 8, 12], ['루마니안 데드리프트', '하체', 6, 10],
  ['레그 컬', '하체', 10, 15], ['레그 익스텐션', '하체', 10, 15], ['힙 쓰러스트', '하체', 8, 12], ['카프 레이즈', '하체', 10, 15],
  ['데드리프트', '등', 3, 6], ['바벨 로우', '등', 6, 10], ['풀업', '등', 5, 10], ['랫풀다운', '등', 8, 12], ['시티드 케이블 로우', '등', 8, 12],
  ['오버헤드 프레스', '어깨', 5, 8], ['사이드 레터럴 레이즈', '어깨', 12, 20], ['페이스 풀', '어깨', 12, 20],
  ['바벨 컬', '팔', 8, 12], ['덤벨 해머 컬', '팔', 8, 12], ['트라이셉스 푸시다운', '팔', 10, 15], ['오버헤드 트라이셉스 익스텐션', '팔', 10, 15],
  ['딥스', '가슴', 6, 12], ['펙덱 플라이', '가슴', 10, 15], ['체스트 프레스 머신', '가슴', 8, 12], ['원암 덤벨 로우', '등', 8, 12],
  ['덤벨 숄더 프레스', '어깨', 8, 12], ['리어 델트 플라이', '어깨', 12, 20], ['프리처 컬', '팔', 8, 12], ['라잉 트라이셉스 익스텐션', '팔', 8, 12],
  ['불가리안 스플릿 스쿼트', '하체', 8, 12], ['행잉 레그 레이즈', '복근', 10, 15], ['케이블 크런치', '복근', 10, 15], ['핵 스쿼트', '하체', 8, 12],
];
const DEF_ID = Object.fromEntries(DEFAULT_EXERCISES.map(([n], i) => [n, 'd' + i]));

/* 분할 프로그램: [종목, 세트 수] */
const PROGRAMS = {
  full: { name: '무분할 (전신)', freq: '주 2–3회', days: [
    { name: '전신 A', items: [['스쿼트', 3], ['벤치프레스', 3], ['바벨 로우', 3], ['오버헤드 프레스', 2], ['바벨 컬', 2], ['트라이셉스 푸시다운', 2]] },
    { name: '전신 B', items: [['루마니안 데드리프트', 3], ['인클라인 덤벨 프레스', 3], ['랫풀다운', 3], ['사이드 레터럴 레이즈', 3], ['레그 컬', 2], ['행잉 레그 레이즈', 2]] },
  ] },
  ul: { name: '2분할 (상체/하체)', freq: '주 4회', days: [
    { name: '상체 A', items: [['벤치프레스', 4], ['바벨 로우', 4], ['오버헤드 프레스', 3], ['랫풀다운', 3], ['사이드 레터럴 레이즈', 3], ['바벨 컬', 2], ['트라이셉스 푸시다운', 2]] },
    { name: '하체 A', items: [['스쿼트', 4], ['루마니안 데드리프트', 3], ['레그 프레스', 3], ['레그 컬', 3], ['카프 레이즈', 3], ['행잉 레그 레이즈', 2]] },
    { name: '상체 B', items: [['인클라인 덤벨 프레스', 3], ['풀업', 3], ['덤벨 숄더 프레스', 3], ['시티드 케이블 로우', 3], ['리어 델트 플라이', 3], ['덤벨 해머 컬', 2], ['오버헤드 트라이셉스 익스텐션', 2]] },
    { name: '하체 B', items: [['데드리프트', 3], ['불가리안 스플릿 스쿼트', 3], ['레그 익스텐션', 3], ['힙 쓰러스트', 3], ['카프 레이즈', 3], ['케이블 크런치', 2]] },
  ] },
  ppl: { name: '3분할 (밀기/당기기/하체)', freq: '주 3–6회', days: [
    { name: '밀기 (가슴·어깨·삼두)', items: [['벤치프레스', 4], ['오버헤드 프레스', 3], ['인클라인 덤벨 프레스', 3], ['사이드 레터럴 레이즈', 3], ['트라이셉스 푸시다운', 3], ['오버헤드 트라이셉스 익스텐션', 2]] },
    { name: '당기기 (등·이두)', items: [['풀업', 3], ['바벨 로우', 3], ['시티드 케이블 로우', 3], ['페이스 풀', 3], ['바벨 컬', 3], ['덤벨 해머 컬', 2]] },
    { name: '하체', items: [['스쿼트', 4], ['루마니안 데드리프트', 3], ['레그 프레스', 3], ['레그 컬', 3], ['레그 익스텐션', 2], ['카프 레이즈', 3]] },
  ] },
  four: { name: '4분할', freq: '주 4회', days: [
    { name: '가슴 · 삼두', items: [['벤치프레스', 4], ['인클라인 덤벨 프레스', 3], ['딥스', 3], ['케이블 플라이', 3], ['트라이셉스 푸시다운', 3], ['라잉 트라이셉스 익스텐션', 2]] },
    { name: '등 · 이두', items: [['데드리프트', 3], ['풀업', 3], ['바벨 로우', 3], ['랫풀다운', 3], ['바벨 컬', 3], ['덤벨 해머 컬', 2]] },
    { name: '하체', items: [['스쿼트', 4], ['레그 프레스', 3], ['루마니안 데드리프트', 3], ['레그 컬', 3], ['레그 익스텐션', 3], ['카프 레이즈', 3]] },
    { name: '어깨 · 복근', items: [['오버헤드 프레스', 4], ['사이드 레터럴 레이즈', 4], ['리어 델트 플라이', 3], ['페이스 풀', 3], ['행잉 레그 레이즈', 3], ['케이블 크런치', 3]] },
  ] },
  five: { name: '5분할 (부위별)', freq: '주 5회', days: [
    { name: '가슴', items: [['벤치프레스', 4], ['인클라인 덤벨 프레스', 4], ['체스트 프레스 머신', 3], ['펙덱 플라이', 3], ['딥스', 3]] },
    { name: '등', items: [['데드리프트', 3], ['풀업', 4], ['바벨 로우', 4], ['원암 덤벨 로우', 3], ['시티드 케이블 로우', 3]] },
    { name: '하체', items: [['스쿼트', 4], ['핵 스쿼트', 3], ['루마니안 데드리프트', 3], ['레그 컬', 3], ['레그 익스텐션', 3], ['카프 레이즈', 4]] },
    { name: '어깨', items: [['오버헤드 프레스', 4], ['덤벨 숄더 프레스', 3], ['사이드 레터럴 레이즈', 4], ['리어 델트 플라이', 3], ['페이스 풀', 3]] },
    { name: '팔', items: [['바벨 컬', 4], ['트라이셉스 푸시다운', 4], ['프리처 컬', 3], ['라잉 트라이셉스 익스텐션', 3], ['덤벨 해머 컬', 3], ['오버헤드 트라이셉스 익스텐션', 3]] },
  ] },
};

/* 유산소: MET (운동 강도 단위) — kcal = MET × 체중(kg) × 시간(h) */
const CARDIO = {
  '러닝': { met: 9.8, icon: '🏃' }, '걷기': { met: 3.5, icon: '🚶' }, '인클라인 워킹': { met: 6.0, icon: '⛰️' },
  '실내 자전거': { met: 6.8, icon: '🚴' }, '천국의 계단': { met: 9.0, icon: '🪜' }, '로잉 머신': { met: 7.0, icon: '🚣' },
  '일립티컬': { met: 5.0, icon: '🌀' }, '줄넘기': { met: 11.0, icon: '➰' }, '수영': { met: 7.0, icon: '🏊' },
  '등산': { met: 6.5, icon: '🥾' }, '기타': { met: 5.0, icon: '❤️' },
};
const LEVELS = [['낮음', 0.8], ['보통', 1], ['높음', 1.2]];

/* ---------------- utils ---------------- */
const $ = (sel, root = document) => root.querySelector(sel);
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const num = (v) => { const n = parseFloat(String(v).replace(',', '.')); return Number.isFinite(n) ? n : null; };
const fmt = (n, d = 1) => (n == null ? '-' : Number(n).toLocaleString('ko-KR', { maximumFractionDigits: d }));
const round = (n, step) => Number((Math.round(n / step) * step).toFixed(4));
const mmss = (sec) => `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
const clock = (ms) => new Date(ms).toLocaleTimeString('ko-KR', { hour: 'numeric', minute: '2-digit', second: '2-digit' });

function dateKey(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
function parseKey(k) { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d); }
function shiftKey(k, n) { const d = parseKey(k); d.setDate(d.getDate() + n); return dateKey(d); }
const todayKey = () => dateKey(new Date());
const labelKey = (k) => { const d = parseKey(k); return `${d.getMonth() + 1}월 ${d.getDate()}일 (${DAY_NAMES[d.getDay()]})`; };
const shortKey = (k) => { const d = parseKey(k); return `${d.getMonth() + 1}/${d.getDate()}`; };
const last7 = () => Array.from({ length: 7 }, (_, i) => shiftKey(todayKey(), -i));

/* ---------------- storage ---------------- */
const NUM_SETTINGS = { bodyweight: 70, kcal: 2500, protein: 140, carbs: 300, fat: 70, increment: 2.5, incrementLb: 5, rest: 90, restStep: 15, cardioGoal: 150 };

function freshDb() {
  return {
    version: 2,
    settings: { ...NUM_SETTINGS, unit: 'kg', program: 'ppl', notify: false },
    exercises: DEFAULT_EXERCISES.map(([name, cat, min, max], i) => ({ id: 'd' + i, name, cat, min, max, unit: 'kg' })),
    workouts: {}, // { 'YYYY-MM-DD': [{ id, exId, sets: [{ w, r, done }] }] }  w = 해당 종목 단위
    cardio: {},   // { 'YYYY-MM-DD': [{ id, type, min, km, kcal, level, hr }] }
    meals: {},    // { 'YYYY-MM-DD': [{ id, type, name, kcal, p, c, f }] }
    weights: {},  // { 'YYYY-MM-DD': kg }
    foods: [],    // [{ name, kcal, p, c, f, uses, last }]
    plan: { last: -1, lastDate: '' }, // 분할 순환 위치
    routines: [], // 내 루틴 [{ id, name, items: [{ exId, sets }] }]
  };
}

/* 저장/백업 데이터를 구조·타입 단위로 정제 (손상되거나 악의적인 백업 파일 방어) */
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const safeId = (v) => (typeof v === 'string' && /^[\w-]{1,40}$/.test(v) ? v : uid());
const nonNeg = (v, d = 0) => { const n = num(v); return n != null && n >= 0 ? n : d; };
const str = (v, max = 60) => String(v ?? '').slice(0, max);
const fieldStr = (v) => { const n = num(v); return n == null ? '' : String(n); };
const unitOf = (v) => (v === 'lb' ? 'lb' : 'kg');
const clampSets = (v) => Math.min(10, Math.max(1, Math.round(num(v) ?? 3)));
const MAX_ROUTINES = 50;
/** 루틴 항목 정리: 같은 종목 중복 제거 + 세트 수 범위(1–10) */
const uniqItems = (items) => { const seen = new Set(); return items.filter((it) => !seen.has(it.exId) && seen.add(it.exId)).map((it) => ({ exId: it.exId, sets: clampSets(it.sets) })); };

function normalizeDb(raw) {
  const base = freshDb();
  if (!raw || typeof raw !== 'object') return base;
  const obj = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
  const byDate = (src, fn) => Object.fromEntries(Object.entries(obj(src))
    .filter(([k]) => DATE_RE.test(k)).map(([k, v]) => [k, fn(v)]).filter(([, v]) => v != null && (!Array.isArray(v) || v.length)));
  const listOf = (v) => (Array.isArray(v) ? v : []);

  const rs = obj(raw.settings);
  const settings = { ...base.settings };
  for (const k of Object.keys(NUM_SETTINGS)) settings[k] = nonNeg(rs[k], settings[k]);
  settings.unit = unitOf(rs.unit);
  settings.program = PROGRAMS[rs.program] ? rs.program : base.settings.program;
  settings.notify = rs.notify === true;

  const exercises = listOf(raw.exercises).filter((e) => e && typeof e === 'object' && e.name)
    .map((e) => {
      const min = Math.max(1, Math.round(nonNeg(e.min, 8)));
      return { id: safeId(e.id), name: str(e.name, 40), cat: CATEGORIES.includes(e.cat) ? e.cat : '기타', min, max: Math.max(min, Math.round(nonNeg(e.max, 12))), unit: unitOf(e.unit), ...(e.custom ? { custom: true } : {}) };
    });
  // v1 → v2: 새로 추가된 기본 종목 합치기 (같은 이름의 사용자 종목이 있으면 건너뜀)
  const finalExercises = exercises.length ? exercises : [];
  for (const e of base.exercises) {
    if (!finalExercises.some((x) => x.id === e.id || x.name === e.name)) finalExercises.push(e);
  }
  const exIds = new Set(finalExercises.map((e) => e.id)); // 폴백 적용 후 계산해야 기록이 사라지지 않음
  const exUnit = Object.fromEntries(finalExercises.map((e) => [e.id, e.unit]));

  return {
    version: 2,
    settings,
    exercises: finalExercises,
    workouts: byDate(raw.workouts, (list) => listOf(list)
      .filter((en) => en && exIds.has(en.exId) && Array.isArray(en.sets))
      .map((en) => ({ id: safeId(en.id), exId: en.exId, u: unitOf(en.u ?? exUnit[en.exId]), sets: en.sets.filter((s) => s && typeof s === 'object').map((s) => ({ w: fieldStr(s.w), r: fieldStr(s.r), done: !!s.done })) }))),
    cardio: byDate(raw.cardio, (list) => listOf(list).filter((c) => c && nonNeg(c.min) > 0)
      .map((c) => ({ id: safeId(c.id), type: CARDIO[c.type] ? c.type : '기타', min: nonNeg(c.min), km: nonNeg(c.km), kcal: nonNeg(c.kcal), level: [0, 1, 2].includes(c.level) ? c.level : 1, hr: nonNeg(c.hr) }))),
    meals: byDate(raw.meals, (list) => listOf(list).filter((m) => m && m.name)
      .map((m) => ({ id: safeId(m.id), type: MEAL_TYPES.includes(m.type) ? m.type : '간식', name: str(m.name), kcal: nonNeg(m.kcal), p: nonNeg(m.p), c: nonNeg(m.c), f: nonNeg(m.f) }))),
    weights: byDate(raw.weights, (v) => { const n = num(v); return n > 0 ? n : null; }),
    foods: listOf(raw.foods).filter((f) => f && f.name)
      .map((f) => ({ name: str(f.name), kcal: nonNeg(f.kcal), p: nonNeg(f.p), c: nonNeg(f.c), f: nonNeg(f.f), uses: nonNeg(f.uses), last: nonNeg(f.last) })),
    plan: { last: Math.round(num(obj(raw.plan).last) ?? -1), lastDate: DATE_RE.test(obj(raw.plan).lastDate) ? raw.plan.lastDate : '' },
    routines: (() => {
      const seen = new Set();
      return listOf(raw.routines).filter((r) => r && typeof r === 'object' && typeof r.name === 'string' && r.name.trim())
        .slice(0, MAX_ROUTINES).map((r) => {
          let id = safeId(r.id); if (seen.has(id)) id = uid(); seen.add(id);
          return { id, name: str(r.name.trim(), 40), items: uniqItems(listOf(r.items).filter((it) => it && exIds.has(it.exId))) };
        });
    })(),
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
const ui = { date: todayKey(), tab: 'workout', statEx: null, editing: false, sel: new Set() };

/* ---------------- domain: strength ---------------- */
const exById = (id) => db.exercises.find((e) => e.id === id);
const exByName = (name) => exById(DEF_ID[name]) || db.exercises.find((e) => e.name === name);
const unitLabel = (ex) => unitOf(ex?.unit);
const toKg = (w, unit) => (unit === 'lb' ? w * LB : w);
const fromKg = (kg, unit) => (unit === 'lb' ? kg / LB : kg);
const dispUnit = () => db.settings.unit;

// 기록으로 인정되는 세트: 반복수가 있고, (완료 체크했거나 무게를 직접 입력한) 세트
const validSets = (sets) => sets
  .filter((s) => num(s.r) > 0 && (s.done || String(s.w ?? '').trim() !== ''))
  .map((s) => ({ w: Math.max(0, num(s.w) ?? 0), r: num(s.r) }));
const e1rm = (w, r) => (r <= 1 ? w : w * (1 + r / 30)); // Epley
const volumeOf = (sets) => validSets(sets).reduce((a, s) => a + s.w * s.r, 0); // 종목 단위
const repsOf = (sets) => validSets(sets).reduce((a, s) => a + s.r, 0);
const bestE1rm = (sets) => validSets(sets).reduce((a, s) => Math.max(a, e1rm(s.w, s.r)), 0);
/** 각 기록은 입력 당시 단위(u)를 가짐 → 종목 단위를 바꿔도 과거 기록은 그대로 정확 */
const entryUnit = (en) => unitOf(en.u ?? exById(en.exId)?.unit);
const conv = (w, from, to) => (from === to ? w : fromKg(toKg(w, from), to));
/** 종목 볼륨을 표시 단위(설정)로 환산 */
const entryVolume = (en) => conv(volumeOf(en.sets), entryUnit(en), dispUnit());
const dayVolume = (k) => (db.workouts[k] || []).reduce((a, en) => a + entryVolume(en), 0);

/** 성장 지표: 무게가 있으면 추정 1RM(kg 기준으로 비교), 맨몸 운동이면 최고 반복수 */
const isBodyweight = (exId, uptoKey = null) => historyOf(exId)
  .filter((h) => !uptoKey || h.date <= uptoKey)
  .every((h) => validSets(h.sets).every((s) => s.w === 0));
const bestMetric = (sets, bw, u = 'kg') => (bw ? validSets(sets).reduce((a, s) => Math.max(a, s.r), 0) : toKg(bestE1rm(sets), u));

/** 해당 운동의 모든 기록을 날짜순으로 (beforeKey 이전만) */
function historyOf(exId, beforeKey = null) {
  return Object.keys(db.workouts).sort()
    .filter((k) => !beforeKey || k < beforeKey)
    .flatMap((k) => (db.workouts[k] || [])
      .filter((en) => en.exId === exId && validSets(en.sets).length)
      .map((en) => ({ date: k, sets: en.sets, u: entryUnit(en) })));
}

const incrementFor = (unit) => {
  const v = num(unit === 'lb' ? db.settings.incrementLb : db.settings.increment);
  return v > 0 ? v : unit === 'lb' ? 5 : 2.5;
};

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
  const min = num(ex.min) || 8;
  const max = Math.max(num(ex.max) || 12, min);
  const cur = unitLabel(ex);
  // 지난 기록이 다른 단위였다면 현재 단위로 환산 (0.5 단위 반올림)
  const topCur = last.u === cur ? top : round(conv(top, last.u, cur), 0.5);

  let target;
  if (top === 0 && topSets.every((s) => s.r >= max)) {
    target = { type: 'bwmax', w: 0, reps: topSets.map(() => max) };
  } else if (topSets.every((s) => s.r >= max)) {
    target = { type: 'up', w: round(topCur + incrementFor(cur), 0.01), reps: topSets.map(() => min) };
  } else {
    target = { type: 'reps', w: topCur, reps: topSets.map((s) => Math.min(s.r + 1, max)) };
  }
  return { last, sets, top, target, min, max };
}

function setsText(sets, unit = 'kg') {
  const v = validSets(sets);
  if (!v.length) return '-';
  const groups = [];
  v.forEach((s) => {
    const g = groups[groups.length - 1];
    if (g && g.w === s.w) g.r.push(s.r); else groups.push({ w: s.w, r: [s.r] });
  });
  return groups.map((g) => `${g.w ? fmt(g.w, 2) + unit : '맨몸'} × ${g.r.join(', ')}`).join(' / ');
}

/* ---------------- domain: split program ---------------- */
const program = () => PROGRAMS[db.settings.program] || PROGRAMS.ppl;
function recommendedDayIdx() {
  const n = program().days.length;
  const { last, lastDate } = db.plan;
  if (last < 0 || last >= n) return 0;
  return lastDate === ui.date ? last : (last + 1) % n;
}
function resolveItems(day) {
  return day.items.map(([name, sets]) => ({ ex: exByName(name), sets })).filter((x) => x.ex);
}

/* ---------------- domain: diet & cardio ---------------- */
function dayTotals(k) {
  return (db.meals[k] || []).reduce((a, m) => ({
    kcal: a.kcal + (num(m.kcal) || 0), p: a.p + (num(m.p) || 0), c: a.c + (num(m.c) || 0), f: a.f + (num(m.f) || 0),
  }), { kcal: 0, p: 0, c: 0, f: 0 });
}
const cardioKcalEstimate = (type, min, level = 1) =>
  Math.round((CARDIO[type]?.met || 5) * (LEVELS[level]?.[1] || 1) * (num(db.settings.bodyweight) || 70) * (min / 60));
const cardioTotals = (keys) => keys.reduce((a, k) => (db.cardio[k] || []).reduce((b, c) => ({ min: b.min + c.min, kcal: b.kcal + c.kcal, km: b.km + c.km }), a), { min: 0, kcal: 0, km: 0 });

/* ---------------- toast & sheet ---------------- */
let toastTimer;
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  // 시트(<dialog>)가 열려 있어도 보이도록 popover(Top Layer)로 다시 올림
  if (t.showPopover) { try { if (t.matches(':popover-open')) t.hidePopover(); t.showPopover(); } catch {} }
  requestAnimationFrame(() => t.classList.add('show'));
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    t.classList.remove('show');
    setTimeout(() => { if (!t.classList.contains('show') && t.hidePopover) try { t.hidePopover(); } catch {} }, 300);
  }, 2200);
}

const sheet = $('#sheet');
function openSheet(html, onReady) {
  sheet.onclick = (e) => { if (e.target === sheet) closeSheet(); }; // 이전 시트의 핸들러 제거
  sheet.oncancel = null; // Esc / 안드로이드 뒤로가기
  sheet.innerHTML = `<div class="sheet-inner"><div class="sheet-grip"></div>${html}</div>`;
  if (!sheet.open) sheet.showModal();
  onReady && onReady(sheet);
}
function closeSheet() { if (sheet.open) sheet.close(); }

/** 세그먼트 컨트롤 */
const seg = (name, options, value) => `<div class="seg" role="radiogroup" data-seg="${name}">${options.map(([v, label]) =>
  `<button type="button" role="radio" aria-checked="${String(v) === String(value)}" class="${String(v) === String(value) ? 'on' : ''}" data-v="${esc(v)}">${esc(label)}</button>`).join('')}</div>`;
function bindSeg(root, name, onChange) {
  const el = root.querySelector(`[data-seg="${name}"]`);
  el?.addEventListener('click', (e) => {
    const b = e.target.closest('[data-v]'); if (!b) return;
    el.querySelectorAll('button').forEach((x) => { const on = x === b; x.classList.toggle('on', on); x.setAttribute('aria-checked', on); });
    onChange(b.dataset.v);
  });
}
const segValue = (root, name) => root.querySelector(`[data-seg="${name}"] .on`)?.dataset.v;

/* ---------------- header / tabs ---------------- */
const DATED_TABS = ['workout', 'cardio', 'diet'];
const TAB_TITLES = { stats: '통계', settings: '설정' };
function renderHeader() {
  const showDate = DATED_TABS.includes(ui.tab);
  const isToday = ui.date === todayKey();
  $('#dateLabel').innerHTML = showDate
    ? `${esc(labelKey(ui.date))}<small>${isToday ? '오늘' : '날짜 변경'}</small>`
    : TAB_TITLES[ui.tab];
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
  b.onclick = () => { ui.tab = b.dataset.tab; ui.editing = false; render(); window.scrollTo(0, 0); };
});

function render() {
  document.querySelectorAll('.tabbar button').forEach((b) => {
    const on = b.dataset.tab === ui.tab;
    b.classList.toggle('active', on);
    b.setAttribute('aria-current', on ? 'page' : 'false');
  });
  renderHeader();
  const view = $('#view');
  ({ workout: renderWorkout, cardio: renderCardio, diet: renderDiet, stats: renderStats, settings: renderSettings })[ui.tab](view);
  // 포커스된 입력칸이 다시 그려지며 사라지면 focusout이 오지 않으므로 여기서 정리
  if (!document.activeElement?.matches('main input')) document.body.classList.remove('typing');
}

/* =========================================================
   운동 탭
   ========================================================= */
function heroHtml(list) {
  const total = list.reduce((a, en) => a + en.sets.length, 0);
  const done = list.reduce((a, en) => a + en.sets.filter((s) => s.done).length, 0);
  const pct = total ? Math.round((done / total) * 100) : 0;
  return `<section class="hero">
    <div class="hero-top"><span class="eyebrow">오늘의 운동</span><span class="hero-pct">${pct}%</span></div>
    <div class="hero-stats">
      <div><b>${list.length}</b><span>종목</span></div>
      <div><b>${done}<small>/${total}</small></b><span>완료 세트</span></div>
      <div><b id="sumVol">${fmt(dayVolume(ui.date), 0)}</b><span>볼륨 (${dispUnit()})</span></div>
    </div>
    <div class="hero-bar"><i style="width:${pct}%"></i></div>
  </section>`;
}

function deltaHtml(en, sug) {
  const unit = entryUnit(en);
  const vol = volumeOf(en.sets);
  const reps = repsOf(en.sets);
  if (!sug) return vol ? `<span class="muted small">볼륨 ${fmt(vol, 0)}${unit}</span>` : '';
  const prevVol = conv(volumeOf(sug.last.sets), sug.last.u, unit);
  const useReps = prevVol === 0; // 맨몸 운동은 반복수로 비교
  const cur = useReps ? reps : vol;
  const prev = useReps ? repsOf(sug.last.sets) : prevVol;
  const prevTxt = useReps ? prev + '회' : fmt(prev, 0) + unit;
  if (!cur) return `<span class="muted small">지난번 ${prevTxt}</span>`;
  if (en.sets.some((s) => !s.done)) return `<span class="muted small">${useReps ? reps + '회' : fmt(vol, 0) + unit} / 지난번 ${prevTxt}</span>`;
  const diff = cur - prev;
  const pct = prev ? Math.round((diff / prev) * 100) : 0;
  const cls = diff > 0 ? 'up' : diff < 0 ? 'down' : '';
  const arrow = diff > 0 ? '▲' : diff < 0 ? '▼' : '＝';
  return `<span class="delta ${cls}">${useReps ? reps + '회' : fmt(vol, 0) + unit} ${arrow} ${diff ? Math.abs(pct) + '%' : '유지'}</span>`;
}

function prBadge(en) {
  const bw = isBodyweight(en.exId, ui.date); // 이 날짜까지만 보고 판정 (미래 기록 영향 X)
  const best = bestMetric(en.sets, bw, entryUnit(en));
  if (!best) return '';
  const prevBest = historyOf(en.exId, ui.date).reduce((a, h) => Math.max(a, bestMetric(h.sets, bw, h.u)), 0);
  return prevBest && best > prevBest + 0.01 ? '<span class="pr">🏆 PR</span>' : '';
}

function placeholderFor(sug, en, i, field) {
  if (sug) {
    const reps = sug.target.reps;
    if (field === 'w') return fmt(sug.target.w, 2).replace(/,/g, '');
    return String(reps[Math.min(i, reps.length - 1)]);
  }
  const prev = en.sets[i - 1];
  return prev ? (prev[field] ?? '') : field === 'w' ? unitLabel(exById(en.exId)) : '회';
}

function exerciseCard(en) {
  const ex = exById(en.exId) || { name: '(삭제된 운동)', cat: '', min: 8, max: 12, unit: 'kg' };
  const unit = entryUnit(en);
  const sug = suggestionFor(en.exId, ui.date);
  let hint;
  if (sug) {
    const t = sug.target;
    const msg = t.type === 'up'
      ? `<b>⬆ 무게 올릴 차례!</b> ${fmt(t.w, 2)}${unit} × ${t.reps[0]}회부터`
      : t.type === 'bwmax'
        ? `<b>🎯 상한 달성!</b> 중량 추가(+${fmt(incrementFor(unit), 2)}${unit}) 또는 ⋯에서 목표 반복을 올려보세요`
        : `<b>➕ 반복수 늘리기</b> ${t.w ? fmt(t.w, 2) + unit : '맨몸'} × ${t.reps.join(', ')}`;
    hint = `<div class="hint ${t.type}">${msg}<span class="prev">지난번 ${esc(shortKey(sug.last.date))} · ${esc(setsText(sug.last.sets, sug.last.u))}</span></div>`;
  } else {
    hint = `<div class="hint"><b>첫 기록</b> · 목표 ${ex.min}–${ex.max}회 범위로 시작해 보세요</div>`;
  }
  const doneCount = en.sets.filter((s) => s.done).length;
  const rows = en.sets.map((s, i) => `
    <tr class="${s.done ? 'done' : ''}">
      <td><span class="set-no">${i + 1}</span></td>
      <td><input inputmode="decimal" enterkeyhint="next" data-f="w" data-en="${en.id}" data-i="${i}" value="${esc(s.w)}" placeholder="${esc(placeholderFor(sug, en, i, 'w'))}" aria-label="${i + 1}세트 무게 ${unit}"></td>
      <td><input inputmode="numeric" enterkeyhint="done" data-f="r" data-en="${en.id}" data-i="${i}" value="${esc(s.r)}" placeholder="${esc(placeholderFor(sug, en, i, 'r'))}" aria-label="${i + 1}세트 반복"></td>
      <td><button class="done-btn" data-act="done" data-en="${en.id}" data-i="${i}" aria-label="${i + 1}세트 완료" aria-pressed="${s.done}">✓</button></td>
      <td><button class="del-btn" data-act="del-set" data-en="${en.id}" data-i="${i}" aria-label="${i + 1}세트 삭제">✕</button></td>
    </tr>`).join('');
  return `<article class="card ex-card ${doneCount && doneCount === en.sets.length ? 'complete' : ''}" data-card="${en.id}">
    <div class="ex-head">
      <div class="ex-title">
        <div class="ex-name">${esc(ex.name)} ${prBadge(en)}</div>
        <div class="ex-cat"><span class="tag">${esc(ex.cat)}</span> 목표 ${ex.min}–${ex.max}회</div>
      </div>
      <button class="unit-chip" data-act="unit" data-en="${en.id}" aria-label="무게 단위 변경 (현재 ${unit})">${unit}</button>
      <button class="icon-btn sm" data-act="ex-menu" data-en="${en.id}" aria-label="운동 메뉴">⋯</button>
    </div>
    ${hint}
    <table class="sets"><thead><tr><th>세트</th><th>${unit}</th><th>회</th><th></th><th></th></tr></thead><tbody>${rows}</tbody></table>
    <div class="ex-foot">
      <button class="btn ghost sm" data-act="add-set" data-en="${en.id}">+ 세트</button>
      <span data-delta="${en.id}">${deltaHtml(en, sug)}</span>
    </div>
  </article>`;
}

function lastWorkoutDay(beforeKey) {
  return Object.keys(db.workouts).filter((k) => k < beforeKey && (db.workouts[k] || []).length).sort().pop();
}

function splitRecommendCard() {
  const p = program();
  const idx = recommendedDayIdx();
  const day = p.days[idx];
  const items = resolveItems(day);
  const totalSets = items.reduce((a, x) => a + x.sets, 0);
  return `<section class="card rec">
    <div class="row between"><span class="eyebrow accent">오늘의 추천 · ${esc(p.name)}</span><button class="link" data-act="split-pick">변경</button></div>
    <h3 class="rec-title">${esc(day.name)} <span class="muted small">${idx + 1}/${p.days.length}일차 · ${items.length}종목 ${totalSets}세트</span></h3>
    <ul class="rec-list">${items.map(({ ex, sets }) => {
      const sug = suggestionFor(ex.id, ui.date);
      const u = unitLabel(ex);
      const tgt = sug ? (sug.target.w ? `${fmt(sug.target.w, 2)}${u} × ${sug.target.reps[0]}회~` : `맨몸 × ${sug.target.reps[0]}회~`) : `${ex.min}–${ex.max}회`;
      return `<li><span>${esc(ex.name)}</span><span class="muted small">${sets}세트 · ${esc(tgt)}</span></li>`;
    }).join('')}</ul>
    <button class="btn block" data-act="split-start" data-day="${idx}">이 루틴으로 시작</button>
  </section>`;
}

function myRoutinesCard() {
  if (!db.routines.length) {
    return `<button class="card list-card" data-act="routine-new">
      <span><b>＋ 나만의 루틴 만들기</b><span class="muted small">자주 하는 종목·세트 구성을 저장해 두고 한 번에 불러와요</span></span><span class="chev">›</span></button>`;
  }
  return `<section class="card">
    <div class="row between"><span class="eyebrow accent">내 루틴</span><button class="link" data-act="routines">관리</button></div>
    ${db.routines.map((r) => { const m = routineMeta(r); return `<button class="routine-row" data-act="routine-load" data-id="${r.id}">
      <span class="grow"><b>${esc(r.name)}</b><span class="muted small">${m.n}종목 · ${m.sets}세트 · ${esc(m.names)}</span></span><span class="go">시작</span></button>`; }).join('')}
  </section>`;
}

function renderWorkoutEdit(view, list) {
  for (const id of [...ui.sel]) if (!list.some((en) => en.id === id)) ui.sel.delete(id);
  const n = ui.sel.size;
  view.innerHTML = `<div class="card edit-bar">
      <label class="check"><input type="checkbox" id="selAll" ${n === list.length ? 'checked' : ''}><span>전체 선택</span></label>
      <span class="muted small grow" id="selCount">${n}개 선택됨</span>
      <button class="btn sm" data-act="edit-done">완료</button>
    </div>
    ${list.map((en, i) => {
      const ex = exById(en.exId);
      const done = en.sets.filter((x) => x.done).length;
      const on = ui.sel.has(en.id);
      return `<div class="card sel-item ${on ? 'on' : ''}">
        <label class="check grow"><input type="checkbox" data-sel="${en.id}" ${on ? 'checked' : ''}>
          <span class="grow"><b>${esc(ex?.name || '(삭제된 운동)')}</b><span class="muted small">${esc(ex?.cat || '')} · ${done}/${en.sets.length}세트 완료</span></span></label>
        <button class="icon-btn sm" data-act="move" data-en="${en.id}" data-d="-1" aria-label="${esc(ex?.name || '')} 위로" ${i === 0 ? 'disabled' : ''}>▲</button>
        <button class="icon-btn sm" data-act="move" data-en="${en.id}" data-d="1" aria-label="${esc(ex?.name || '')} 아래로" ${i === list.length - 1 ? 'disabled' : ''}>▼</button>
      </div>`;
    }).join('')}
    <div class="edit-actions">
      <button class="btn plain" data-act="sel-routine" ${n ? '' : 'disabled'}>📋 루틴으로 저장</button>
      <button class="btn danger-fill" data-act="sel-del" ${n ? '' : 'disabled'}>🗑 삭제${n ? ` (${n})` : ''}</button>
    </div>`;
}

function renderWorkout(view) {
  const list = db.workouts[ui.date] || [];
  if (ui.editing && ui.editKey === ui.date && list.length) return renderWorkoutEdit(view, list);
  ui.editing = false; ui.sel.clear();
  let html = '';
  if (!list.length) {
    html += myRoutinesCard();
    html += splitRecommendCard();
    const lastDay = lastWorkoutDay(ui.date);
    if (lastDay) {
      const names = db.workouts[lastDay].map((en) => exById(en.exId)?.name).filter(Boolean).join(', ');
      html += `<button class="card list-card" data-act="copy-day" data-day="${lastDay}">
        <span><b>↺ 지난 루틴 불러오기</b><span class="muted small">${esc(shortKey(lastDay))} · ${esc(names)}</span></span><span class="chev">›</span></button>`;
    }
  } else {
    html = heroHtml(list)
      + `<div class="list-head"><span>종목 ${list.length}개</span><button class="link" data-act="edit-mode">☑ 선택 · 편집</button></div>`
      + list.map(exerciseCard).join('');
  }
  html += `<div class="grid2 actions"><button class="btn" data-act="add-ex">+ 운동 추가</button><button class="btn plain" data-act="routines">📋 루틴</button></div>`;
  view.innerHTML = html;
}

function newEntry(exId, setsN) {
  const sug = suggestionFor(exId, ui.date);
  const n = setsN || (sug ? sug.target.reps.length : 3);
  return { id: uid(), exId, u: unitLabel(exById(exId)), sets: Array.from({ length: n }, () => ({ w: '', r: '', done: false })) };
}

function findEntry(id) { return (db.workouts[ui.date] || []).find((en) => en.id === id); }

function startSplitDay(idx) {
  const day = program().days[idx];
  if (!day) return;
  const list = (db.workouts[ui.date] ||= []);
  let added = 0;
  for (const { ex, sets } of resolveItems(day)) {
    if (list.some((en) => en.exId === ex.id)) continue; // 이미 있는 종목은 건너뜀
    list.push(newEntry(ex.id, sets)); added++;
  }
  db.plan = { last: idx, lastDate: ui.date };
  save(); closeSheet(); render();
  toast(added ? `${day.name} 루틴을 불러왔어요` : '이미 모든 종목이 추가돼 있어요');
}

function openSplitPicker() {
  let key = db.settings.program; // 칩은 미리보기만, 실제 변경은 '날'을 골라 시작할 때
  const draw = (s) => {
    const p = PROGRAMS[key];
    const rec = key === db.settings.program ? recommendedDayIdx() : 0;
    $('#spDays', s).innerHTML = `<p class="muted small" style="margin:4px 2px 10px">${esc(p.freq)} 권장 · 각 부위 주 10–20세트가 근성장에 효과적이에요</p>` +
      p.days.map((d, i) => {
        const items = resolveItems(d);
        return `<button class="day-item ${i === rec ? 'rec' : ''}" data-day="${i}">
          <span class="row between"><b>${i + 1}. ${esc(d.name)}</b>${i === rec ? '<span class="badge">추천</span>' : ''}</span>
          <span class="muted small">${items.map((x) => `${esc(x.ex.name)} ${x.sets}`).join(' · ')}</span></button>`;
      }).join('');
  };
  openSheet(`<h2>루틴</h2>${routineTabs('split')}
    <div class="chips wrap" id="spProg" style="margin-top:12px">${Object.entries(PROGRAMS).map(([k, p]) => `<button class="chip ${k === key ? 'on' : ''}" data-prog="${k}">${esc(p.name)}</button>`).join('')}</div>
    <div id="spDays"></div>`, (s) => {
    draw(s);
    bindRoutineTabs(s);
    s.onclick = (e) => {
      if (e.target === s) return closeSheet();
      const pb = e.target.closest('[data-prog]');
      if (pb) {
        key = pb.dataset.prog;
        s.querySelectorAll('[data-prog]').forEach((c) => c.classList.toggle('on', c === pb));
        draw(s); return;
      }
      const d = e.target.closest('[data-day]');
      if (!d) return;
      if (key !== db.settings.program) { db.settings.program = key; db.plan = { last: -1, lastDate: '' }; }
      startSplitDay(Number(d.dataset.day));
    };
  });
}

/* ---------------- 내 루틴: 만들기 · 편집 · 불러오기 ---------------- */
function routineMeta(r) {
  const items = r.items.filter((it) => exById(it.exId));
  return { n: items.length, sets: items.reduce((a, it) => a + it.sets, 0), names: items.map((it) => exById(it.exId).name).join(', ') };
}
const routineTabs = (cur) => seg('rtab', [['mine', '내 루틴'], ['split', '추천 분할']], cur);
function bindRoutineTabs(s) { bindSeg(s, 'rtab', (v) => (v === 'mine' ? openRoutines() : openSplitPicker())); }

const dayWord = () => (ui.date === todayKey() ? '오늘' : shortKey(ui.date));

function loadRoutine(id) {
  const r = db.routines.find((x) => x.id === id);
  if (!r) return;
  if (!r.items.some((it) => exById(it.exId))) return toast('루틴에 종목이 없어요 · 편집에서 추가하세요');
  const list = (db.workouts[ui.date] ||= []);
  let added = 0;
  for (const it of r.items) {
    if (!exById(it.exId) || list.some((en) => en.exId === it.exId)) continue; // 이미 있는 종목은 건너뜀
    list.push(newEntry(it.exId, it.sets)); added++;
  }
  if (!list.length) delete db.workouts[ui.date];
  save(); closeSheet(); render();
  toast(added ? `'${r.name}' 루틴을 불러왔어요` : '이미 모든 종목이 추가돼 있어요');
}

function openRoutines() {
  const today = db.workouts[ui.date] || [];
  openSheet(`<h2>루틴</h2>${routineTabs('mine')}
    <div class="rt-list">${db.routines.length ? db.routines.map((r) => { const m = routineMeta(r); return `
      <div class="routine-row boxed">
        <button class="grow rt-load" data-load="${r.id}"><b>${esc(r.name)}</b><span class="muted small">${m.n}종목 · ${m.sets}세트</span><span class="muted small ell">${esc(m.names) || '종목 없음'}</span></button>
        <button class="btn plain sm" data-edit="${r.id}">편집</button>
      </div>`; }).join('')
      : '<p class="empty small">아직 저장한 루틴이 없어요.<br>새로 만들거나 오늘 한 운동을 그대로 저장해 보세요.</p>'}</div>
    ${db.routines.length ? `<p class="muted small" style="margin:0 2px 10px">루틴을 누르면 ${dayWord()} 운동에 종목과 세트가 추가돼요.</p>` : ''}
    <div class="grid2"><button class="btn plain" id="rtNew">＋ 새 루틴</button>
    <button class="btn plain" id="rtToday" ${today.length ? '' : 'disabled'}>${dayWord()} 운동 저장</button></div>`, (s) => {
    bindRoutineTabs(s);
    s.onclick = (e) => {
      if (e.target === s) return closeSheet();
      const l = e.target.closest('[data-load]');
      if (l) return loadRoutine(l.dataset.load);
      const ed = e.target.closest('[data-edit]');
      if (ed) return openRoutineEditor(ed.dataset.edit);
      if (e.target.closest('#rtNew')) return openRoutineEditor(null);
      if (e.target.closest('#rtToday') && today.length) return openRoutineEditor(null, entriesToItems(today));
    };
  });
}

const entriesToItems = (entries) => uniqItems(entries.filter((en) => exById(en.exId)).map((en) => ({ exId: en.exId, sets: en.sets.length })));

/**
 * 루틴 편집기. 이름 입력 중에도 포커스를 잃지 않도록 종목 목록만 다시 그림.
 * 종목 추가는 같은 시트 안에서 선택 화면으로 전환했다가 돌아옴(편집 중인 내용 유지).
 */
function openRoutineEditor(id, presetItems = null, onDone = openRoutines) {
  const orig = id ? db.routines.find((r) => r.id === id) : null;
  const draft = { name: orig?.name ?? '', items: (orig?.items ?? presetItems ?? []).map((it) => ({ ...it })) };
  const snapshot = JSON.stringify(draft);
  const dirty = () => JSON.stringify(draft) !== snapshot;
  const discardOk = () => !dirty() || confirm('저장하지 않은 변경이 있어요. 닫을까요?');

  const itemsHtml = () => draft.items.length ? draft.items.map((it, k) => {
    const ex = exById(it.exId);
    const nm = esc(ex?.name || '삭제된 운동');
    return `<div class="rt-item">
      <div class="mv"><button data-mv="-1" data-k="${k}" aria-label="${nm} 위로" ${k === 0 ? 'disabled' : ''}>▲</button><button data-mv="1" data-k="${k}" aria-label="${nm} 아래로" ${k === draft.items.length - 1 ? 'disabled' : ''}>▼</button></div>
      <span class="grow"><b>${ex ? nm : '(삭제된 운동)'}</b><span class="muted small">${esc(ex?.cat || '')} · ${ex ? `${ex.min}–${ex.max}회` : ''}</span></span>
      <div class="stepper"><button data-step="-1" data-k="${k}" aria-label="${nm} 세트 줄이기" ${it.sets <= 1 ? 'disabled' : ''}>−</button><b aria-live="polite">${it.sets}<small>세트</small></b><button data-step="1" data-k="${k}" aria-label="${nm} 세트 늘리기" ${it.sets >= 10 ? 'disabled' : ''}>+</button></div>
      <button class="icon-btn sm" data-rm="${k}" aria-label="${nm} 빼기">✕</button>
    </div>`;
  }).join('') : '<p class="empty small">아래 버튼으로 종목을 추가하세요</p>';

  const showEditor = () => openSheet(`<h2>${orig ? '루틴 편집' : '새 루틴'}</h2>
    <label class="f">루틴 이름<input id="rtName" maxlength="40" autocomplete="off" placeholder="예) 가슴 · 삼두 데이" value="${esc(draft.name)}"></label>
    <div class="row between"><span class="f" style="margin:0">종목 · 세트</span><span class="muted small" id="rtSum"></span></div>
    <div id="rtItems" class="rt-items"></div>
    <button class="btn ghost block" id="rtAdd">＋ 종목 추가</button>
    <div class="grid2" style="margin-top:10px">${orig ? '<button class="btn danger" id="rtDel">루틴 삭제</button>' : '<button class="btn plain" id="rtCancel">취소</button>'}<button class="btn" id="rtSave">저장</button></div>`, (s) => {
    const drawItems = () => {
      $('#rtItems', s).innerHTML = itemsHtml();
      $('#rtSum', s).textContent = draft.items.length ? `${draft.items.length}종목 · ${draft.items.reduce((a, it) => a + it.sets, 0)}세트` : '';
    };
    drawItems();
    $('#rtName', s).oninput = (e) => { draft.name = e.target.value; };
    s.oncancel = (e) => { if (!discardOk()) e.preventDefault(); };
    s.onclick = (e) => {
      if (e.target === s) { if (discardOk()) closeSheet(); return; }
      const b = e.target.closest('button');
      if (!b || b.disabled) return;
      const k = Number(b.dataset.k ?? b.dataset.rm);
      if (b.dataset.step) { draft.items[k].sets = clampSets(draft.items[k].sets + Number(b.dataset.step)); return drawItems(); }
      if (b.dataset.mv) { const j = k + Number(b.dataset.mv); [draft.items[k], draft.items[j]] = [draft.items[j], draft.items[k]]; return drawItems(); }
      if (b.dataset.rm != null) { draft.items.splice(k, 1); return drawItems(); }
      if (b.id === 'rtAdd') return showPicker();
      if (b.id === 'rtCancel') { if (discardOk()) onDone(false); return; }
      if (b.id === 'rtDel') {
        if (!confirm(`'${orig.name}' 루틴을 삭제할까요?`)) return;
        db.routines = db.routines.filter((r) => r !== orig); save(); toast('루틴을 삭제했어요'); return onDone(true);
      }
      if (b.id === 'rtSave') {
        const name = draft.name.trim();
        if (!name) { toast('루틴 이름을 입력하세요'); return $('#rtName', s).focus(); }
        const items = uniqItems(draft.items.filter((it) => exById(it.exId)));
        if (!items.length) return toast('종목을 하나 이상 추가하세요');
        if (!orig && db.routines.length >= MAX_ROUTINES) return toast(`루틴은 최대 ${MAX_ROUTINES}개까지 저장할 수 있어요`);
        if (orig) Object.assign(orig, { name: name.slice(0, 40), items });
        else db.routines.push({ id: uid(), name: name.slice(0, 40), items });
        save(); toast(`'${name}' 루틴을 저장했어요`);
        return onDone(true);
      }
    };
  });

  let cat = '전체';
  const showPicker = () => openSheet(`<h2>종목 추가</h2>
    <input id="rpSearch" type="search" placeholder="운동 이름 검색" autocomplete="off">
    <div class="chips" style="margin-top:8px">${['전체', ...CATEGORIES].map((c) => `<button class="chip" data-cat="${c}">${c}</button>`).join('')}</div>
    <div class="scroll-list" id="rpList"></div>
    <button class="btn block" id="rpDone" style="margin-top:10px"></button>`, (s) => {
    const draw = () => {
      const q = $('#rpSearch', s).value.trim().toLowerCase();
      const has = new Set(draft.items.map((it) => it.exId));
      $('#rpList', s).innerHTML = db.exercises.filter((e) => (cat === '전체' || e.cat === cat) && e.name.toLowerCase().includes(q))
        .map((e) => `<button class="list-item ${has.has(e.id) ? 'picked' : ''}" data-pick="${e.id}" aria-pressed="${has.has(e.id)}"><span>${esc(e.name)}</span><span class="pick-mark">${has.has(e.id) ? '✓' : '＋'}</span></button>`).join('')
        || '<p class="muted small">검색 결과가 없어요 · 새 운동은 운동 추가 화면에서 만들 수 있어요</p>';
      s.querySelectorAll('[data-cat]').forEach((c) => c.classList.toggle('on', c.dataset.cat === cat));
      $('#rpDone', s).textContent = `완료 · ${draft.items.length}종목`;
    };
    draw();
    $('#rpSearch', s).oninput = draw;
    s.oncancel = (e) => { e.preventDefault(); showEditor(); }; // 뒤로가기 = 편집기로 복귀 (초안 유지)
    s.onclick = (e) => {
      if (e.target === s) return showEditor();
      const c = e.target.closest('[data-cat]');
      if (c) { cat = c.dataset.cat; return draw(); }
      const p = e.target.closest('[data-pick]');
      if (p) {
        const k = draft.items.findIndex((it) => it.exId === p.dataset.pick);
        k >= 0 ? draft.items.splice(k, 1) : draft.items.push({ exId: p.dataset.pick, sets: 3 });
        return draw();
      }
      if (e.target.closest('#rpDone')) showEditor();
    };
  });

  showEditor();
}

function openAddExercise() {
  const recentIds = [...new Set(Object.keys(db.workouts).sort().reverse().flatMap((k) => db.workouts[k].map((en) => en.exId)))].slice(0, 8);
  let cat = recentIds.length ? '최근' : '전체';
  const draw = (s) => {
    const q = $('#exSearch', s).value.trim().toLowerCase();
    const items = db.exercises
      .filter((e) => (cat === '전체' || (cat === '최근' ? recentIds.includes(e.id) : e.cat === cat)) && e.name.toLowerCase().includes(q))
      .sort((a, b) => (cat === '최근' ? recentIds.indexOf(a.id) - recentIds.indexOf(b.id) : 0));
    $('#exList', s).innerHTML = items.map((e) => `<button class="list-item" data-pick="${e.id}"><span>${esc(e.name)}</span><span class="muted small">${esc(e.cat)} · ${unitLabel(e)}</span></button>`).join('')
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
    draw(s);
    $('#exSearch', s).oninput = () => { if ($('#exSearch', s).value) cat = '전체'; draw(s); };
    s.onclick = (e) => {
      if (e.target === s) return closeSheet();
      const c = e.target.closest('[data-cat]');
      if (c) { cat = c.dataset.cat; draw(s); return; }
      const p = e.target.closest('[data-pick]');
      if (p) return addExerciseToDay(p.dataset.pick);
      if (e.target.closest('[data-new]')) openExerciseEditor(null, $('#exSearch', s).value.trim());
    };
  });
}

function addExerciseToDay(exId) {
  (db.workouts[ui.date] ||= []).push(newEntry(exId));
  save(); closeSheet(); render();
  requestAnimationFrame(() => [...document.querySelectorAll('#view .ex-card')].pop()?.scrollIntoView({ behavior: 'smooth', block: 'center' }));
}

const recordCount = (exId) => Object.values(db.workouts).reduce((a, l) => a + l.filter((en) => en.exId === exId).length, 0);

/**
 * 단위 변경: 지난 기록은 각자 기록 당시 단위를 유지(비교 시 자동 환산)하고,
 * 이 종목의 기본 단위와 '오늘' 기록의 단위만 바꿈
 */
function changeUnit(ex, to) {
  const from = unitLabel(ex);
  if (from === to) return false;
  ex.unit = to;
  for (const en of db.workouts[ui.date] || []) {
    if (en.exId !== ex.id || entryUnit(en) === to) continue;
    // 오늘 이미 무게를 입력했다면: 환산할지(잘못된 단위로 적음) 숫자를 유지할지(원래 lb 기구) 선택
    const typed = en.sets.filter((s) => num(s.w) > 0);
    if (typed.length && confirm(`오늘 입력한 무게를 ${to}로 환산할까요?\n\n확인: 환산 (예: ${typed[0].w}${from} → ${fmt(round(conv(num(typed[0].w), from, to), 0.5), 1)}${to})\n취소: 숫자 그대로 두고 단위만 변경`)) {
      for (const s of typed) s.w = String(round(conv(num(s.w), from, to), 0.5));
    }
    en.u = to;
  }
  save();
  return true;
}

/** 운동 만들기/편집 (이름·부위·반복 범위·단위) */
function openExerciseEditor(exId, presetName = '') {
  const ex = exId ? exById(exId) : null;
  const v = ex || { name: presetName, cat: '가슴', min: 8, max: 12, unit: dispUnit() };
  openSheet(`<h2>${ex ? '운동 편집' : '새 운동'}</h2>
    <label class="f">이름<input id="eeName" value="${esc(v.name)}" maxlength="40" autocomplete="off"></label>
    <label class="f">부위<select id="eeCat">${CATEGORIES.map((c) => `<option ${c === v.cat ? 'selected' : ''}>${c}</option>`).join('')}</select></label>
    <div class="grid2"><label class="f">목표 반복 (최소)<input id="eeMin" inputmode="numeric" value="${v.min}"></label>
    <label class="f">목표 반복 (최대)<input id="eeMax" inputmode="numeric" value="${v.max}"></label></div>
    <div class="f">무게 단위${seg('eeUnit', [['kg', 'kg'], ['lb', 'lb (파운드)']], unitLabel(v))}</div>
    <p class="muted small" style="margin:0 2px 12px">모든 세트가 최대 반복에 도달하면 다음번에 증량을 제안해요.</p>
    <button class="btn block" id="eeOk">${ex ? '저장' : '추가'}</button>`, (s) => {
    bindSeg(s, 'eeUnit', () => {});
    $('#eeOk', s).onclick = () => {
      const name = $('#eeName', s).value.trim();
      if (!name) return toast('이름을 입력하세요');
      if (db.exercises.some((e) => e.name === name && e.id !== ex?.id)) return toast('이미 있는 운동 이름이에요');
      const min = Math.max(1, Math.round(num($('#eeMin', s).value) || 8));
      const max = Math.max(min, Math.round(num($('#eeMax', s).value) || 12));
      const unit = segValue(s, 'eeUnit') || 'kg';
      const cat = CATEGORIES.includes($('#eeCat', s).value) ? $('#eeCat', s).value : '기타';
      if (!ex) {
        const nx = { id: uid(), name, cat, min, max, unit, custom: true };
        db.exercises.push(nx);
        return addExerciseToDay(nx.id);
      }
      Object.assign(ex, { name, cat, min, max });
      const unitChanged = changeUnit(ex, unit);
      save(); closeSheet(); render();
      toast(unitChanged ? `저장했어요 · 앞으로 ${unit}로 기록해요` : '저장했어요');
    };
  });
}

function openExerciseMenu(enId) {
  const en = findEntry(enId);
  const ex = en && exById(en.exId);
  if (!en || !ex) return;
  openSheet(`<h2>${esc(ex.name)}</h2>
    <button class="list-item" id="emEdit"><span>✏️ 이름 · 부위 · 목표 반복 · 단위 편집</span><span class="chev">›</span></button>
    <button class="list-item" id="emUp"><span>▲ 위로 이동</span></button>
    <button class="list-item" id="emDown"><span>▼ 아래로 이동</span></button>
    <button class="list-item danger" id="emDel"><span>🗑 오늘 기록에서 삭제</span></button>`, (s) => {
    $('#emEdit', s).onclick = () => openExerciseEditor(ex.id);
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

function completeSet(en, i, row) {
  const s = en.sets[i];
  if (s.done) { s.done = false; save(); render(); return; }
  const wIn = row.querySelector('[data-f="w"]');
  const rIn = row.querySelector('[data-f="r"]');
  // 빈 칸은 제안값(placeholder)으로 채움
  if (s.w === '' && num(wIn.placeholder) != null) s.w = String(num(wIn.placeholder));
  if (s.r === '' && num(rIn.placeholder) != null) s.r = String(num(rIn.placeholder));
  if (!(num(s.r) > 0)) { toast('반복 횟수를 입력하세요'); rIn.focus(); return; }
  s.done = true;
  save(); render();
  // 세트가 끝날 때마다 휴식 시간 증가: 기본 + (완료 세트 수 - 1) × 증가폭
  const doneN = en.sets.filter((x) => x.done).length;
  const base = num(db.settings.rest) ?? 90;
  const step = num(db.settings.restStep) ?? 15;
  const ex = exById(en.exId);
  if (base > 0) startRest(base + step * (doneN - 1), `${ex?.name || '운동'} ${doneN}세트 완료`);
}

/* =========================================================
   공통 클릭 처리 (이벤트 위임)
   ========================================================= */
$('#view').addEventListener('click', (e) => {
  const b = e.target.closest('[data-act]');
  if (!b) return;
  const act = b.dataset.act;
  const en = b.dataset.en ? findEntry(b.dataset.en) : null;
  const i = b.dataset.i != null ? Number(b.dataset.i) : null;

  switch (act) {
    /* 운동 */
    case 'add-ex': return openAddExercise();
    case 'ex-menu': return openExerciseMenu(b.dataset.en);
    case 'split-pick': return openSplitPicker();
    case 'split-start': return startSplitDay(Number(b.dataset.day));
    case 'routines': return openRoutines();
    case 'routine-new': return openRoutineEditor(null, null, () => { closeSheet(); render(); });
    case 'routine-load': return loadRoutine(b.dataset.id);
    /* 선택 · 편집 모드 */
    case 'edit-mode': ui.editing = true; ui.editKey = ui.date; ui.sel.clear(); render(); window.scrollTo(0, 0); return;
    case 'edit-done': ui.editing = false; render(); return;
    case 'move': {
      const list = db.workouts[ui.date]; const k = list.indexOf(en); const j = k + Number(b.dataset.d);
      if (k < 0 || j < 0 || j >= list.length) return;
      [list[k], list[j]] = [list[j], list[k]]; save(); render(); return;
    }
    case 'sel-del': {
      const list = db.workouts[ui.date] || [];
      const picked = list.filter((x) => ui.sel.has(x.id));
      if (!picked.length) return;
      const doneSets = picked.reduce((a, x) => a + x.sets.filter((st) => st.done).length, 0);
      if (!confirm(`선택한 ${picked.length}개 종목을 ${dayWord()} 기록에서 삭제할까요?${doneSets ? `\n완료한 ${doneSets}세트 기록도 함께 지워져요.` : ''}`)) return;
      db.workouts[ui.date] = list.filter((x) => !ui.sel.has(x.id));
      if (!db.workouts[ui.date].length) delete db.workouts[ui.date];
      ui.sel.clear(); save(); render(); toast(`${picked.length}개 종목을 삭제했어요`); return;
    }
    case 'sel-routine': {
      const picked = (db.workouts[ui.date] || []).filter((x) => ui.sel.has(x.id));
      if (!picked.length) return;
      return openRoutineEditor(null, entriesToItems(picked), (saved) => { if (saved) ui.editing = false; closeSheet(); render(); });
    }
    case 'unit': {
      const ex = exById(en.exId);
      const to = entryUnit(en) === 'kg' ? 'lb' : 'kg';
      changeUnit(ex, to);
      render();
      return toast(`${ex.name}: ${to}로 기록해요 (지난 기록은 자동 환산)`);
    }
    case 'copy-day':
      db.workouts[ui.date] = db.workouts[b.dataset.day].map((x) => newEntry(x.exId));
      save(); render(); toast('루틴을 불러왔어요'); return;
    case 'add-set': {
      const last = en.sets[en.sets.length - 1];
      en.sets.push({ w: last ? last.w : '', r: '', done: false });
      save(); render(); return;
    }
    case 'del-set': en.sets.splice(i, 1); save(); render(); return;
    case 'done': return completeSet(en, i, b.closest('tr'));
    /* 유산소 */
    case 'add-cardio': return openCardioEditor(null, b.dataset.type);
    case 'edit-cardio': return openCardioEditor(b.dataset.id);
    /* 식단 */
    case 'add-meal': return openAddMeal(b.dataset.type);
    case 'del-meal': {
      const list = db.meals[ui.date] || [];
      const k = list.findIndex((m) => m.id === b.dataset.id);
      if (k < 0 || !confirm(`${list[k].name} 을(를) 삭제할까요?`)) return;
      list.splice(k, 1); if (!list.length) delete db.meals[ui.date];
      save(); render(); return;
    }
    /* 통계 */
    case 'stat-ex': ui.statEx = b.dataset.id; render(); return;
    /* 설정 */
    case 'auto-protein':
      db.settings.protein = Math.round((num(db.settings.bodyweight) || 70) * 2);
      save(); render(); toast(`단백질 목표 ${db.settings.protein}g`); return;
    case 'edit-ex': return openExerciseEditor(b.dataset.id);
    case 'del-ex': {
      const ex = exById(b.dataset.id);
      if (recordCount(ex.id)) return toast('기록이 있는 운동은 삭제할 수 없어요 (이름은 편집 가능)');
      if (!confirm(`${ex.name} 을(를) 삭제할까요?`)) return;
      db.exercises = db.exercises.filter((x) => x.id !== ex.id);
      for (const r of db.routines) r.items = r.items.filter((it) => it.exId !== ex.id);
      save(); render(); return;
    }
    case 'notify': return enableNotifications();
    case 'export': return exportBackup();
    case 'import': return $('#importFile').click();
    case 'reset':
      if (!confirm('정말 모든 기록을 삭제할까요? 되돌릴 수 없어요.')) return;
      if (!confirm('마지막 확인: 백업은 해두셨나요?')) return;
      db = freshDb(); save(true); render(); toast('초기화했어요'); return;
  }
});

// 선택 · 편집 모드 체크박스
$('#view').addEventListener('change', (e) => {
  const t = e.target;
  if (t.id === 'selAll') ui.sel = new Set(t.checked ? (db.workouts[ui.date] || []).map((x) => x.id) : []);
  else if (t.dataset.sel) t.checked ? ui.sel.add(t.dataset.sel) : ui.sel.delete(t.dataset.sel);
  else return;
  syncSelection();
});
/** 다시 그리지 않고 선택 상태만 갱신 (포커스 · 스크롤 유지) */
function syncSelection() {
  const n = ui.sel.size;
  const total = (db.workouts[ui.date] || []).length;
  document.querySelectorAll('#view [data-sel]').forEach((c) => { const on = ui.sel.has(c.dataset.sel); c.checked = on; c.closest('.sel-item').classList.toggle('on', on); });
  const all = $('#selAll'); if (all) all.checked = n === total;
  const cnt = $('#selCount'); if (cnt) cnt.textContent = `${n}개 선택됨`;
  const del = $('[data-act="sel-del"]'); if (del) { del.disabled = !n; del.textContent = `🗑 삭제${n ? ` (${n})` : ''}`; }
  const rt = $('[data-act="sel-routine"]'); if (rt) rt.disabled = !n;
}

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
  if (sv) sv.textContent = fmt(dayVolume(ui.date), 0);
});

// 키보드 "다음/완료" 로 다음 칸 이동
$('#view').addEventListener('keydown', (e) => {
  if (e.key !== 'Enter' || !e.target.dataset.f) return;
  e.preventDefault();
  const inputs = [...document.querySelectorAll('#view input[data-f]')];
  const next = inputs[inputs.indexOf(e.target) + 1];
  next ? next.focus() : e.target.blur();
});

/* =========================================================
   휴식 타이머 — 앱을 나갔다 와도 유지 + 알림 표시
   ========================================================= */
const rest = { end: 0, total: 0, label: '', tick: null, notified: false };
const BASE_TITLE = document.title;
const RING = 2 * Math.PI * 20;

function persistRest() {
  try { rest.end ? localStorage.setItem(REST_KEY, JSON.stringify({ end: rest.end, total: rest.total, label: rest.label })) : localStorage.removeItem(REST_KEY); } catch {}
}

async function restNotify(title, body, opts = {}) {
  if (!db.settings.notify || !('Notification' in window) || Notification.permission !== 'granted') return;
  try {
    const reg = await navigator.serviceWorker?.ready;
    await reg?.showNotification(title, { body, tag: 'rest', icon: 'icon-192.png', badge: 'icon-192.png', ...opts });
  } catch {}
}
async function clearRestNotification() {
  try { (await (await navigator.serviceWorker?.ready)?.getNotifications({ tag: 'rest' }))?.forEach((n) => n.close()); } catch {}
}

function startRest(sec, label = '') {
  if (!(sec > 0)) return;
  rest.total = sec; rest.end = Date.now() + sec * 1000; rest.label = label; rest.notified = false;
  persistRest();
  showRestUi();
  restNotify('⏱ 휴식 중', `${clock(rest.end)}에 끝나요 · ${label}`, { silent: true, timestamp: rest.end });
}
function showRestUi() {
  $('#restTimer').hidden = false;
  $('#restTimer').classList.remove('finished');
  clearInterval(rest.tick);
  rest.tick = setInterval(updateRest, 250);
  updateRest();
}
function stopRest() {
  clearInterval(rest.tick); rest.end = 0; persistRest();
  $('#restTimer').hidden = true; document.title = BASE_TITLE;
  clearRestNotification();
}
function updateRest() {
  const left = Math.max(0, Math.ceil((rest.end - Date.now()) / 1000));
  $('#restText').textContent = left ? mmss(left) : '끝!';
  $('#restLabel').textContent = left ? (rest.label || '휴식 중') : '다음 세트를 시작하세요 💪';
  $('#restRing').style.strokeDashoffset = String(RING * (1 - (rest.total ? left / rest.total : 0)));
  document.title = left ? `⏱ ${mmss(left)} · 휴식` : BASE_TITLE;
  if (!left) {
    clearInterval(rest.tick);
    $('#restTimer').classList.add('finished');
    if (!rest.notified) {
      rest.notified = true;
      navigator.vibrate?.([200, 100, 200]);
      if (document.hidden) restNotify('휴식 끝! 💪', '다음 세트를 시작하세요', { renotify: true, vibrate: [200, 100, 200] });
      else clearRestNotification();
    }
    rest.end = 0; persistRest();
    setTimeout(() => { if (!rest.end) { $('#restTimer').hidden = true; document.title = BASE_TITLE; } }, 4000);
  }
}
$('#restTimer').addEventListener('click', (e) => {
  const v = e.target.closest('[data-rest]')?.dataset.rest;
  if (!v) return;
  if (v === 'stop') return stopRest();
  const left = Math.max(0, rest.end - Date.now()) / 1000 + Number(v);
  if (left <= 0) return stopRest();
  rest.end = Date.now() + left * 1000;
  rest.total = Math.max(rest.total, left);
  rest.notified = false;
  persistRest();
  if ($('#restTimer').classList.contains('finished')) showRestUi(); else updateRest();
  restNotify('⏱ 휴식 중', `${clock(rest.end)}에 끝나요 · ${rest.label}`, { silent: true, timestamp: rest.end });
});
// 앱으로 돌아오면 즉시 남은 시간 반영 (백그라운드에선 타이머가 멈출 수 있음)
document.addEventListener('visibilitychange', () => { if (!document.hidden && rest.end) updateRest(); });

async function enableNotifications() {
  if (!('Notification' in window)) {
    return toast(/iPhone|iPad/.test(navigator.userAgent) ? '홈 화면에 추가한 앱에서만 알림을 쓸 수 있어요' : '이 브라우저는 알림을 지원하지 않아요');
  }
  if (db.settings.notify) { db.settings.notify = false; save(); render(); return toast('휴식 알림을 껐어요'); }
  const p = await Notification.requestPermission();
  if (p !== 'granted') return toast('알림 권한이 거부됐어요. 브라우저 설정에서 허용해 주세요');
  db.settings.notify = true; save(); render(); toast('휴식 알림을 켰어요');
}

/* =========================================================
   유산소 탭
   ========================================================= */
function ringSvg(pct, label, sub) {
  const r = 34, c = 2 * Math.PI * r;
  return `<svg class="ring" viewBox="0 0 84 84" aria-hidden="true">
    <circle cx="42" cy="42" r="${r}" class="ring-bg"/><circle cx="42" cy="42" r="${r}" class="ring-fg" style="stroke-dasharray:${c};stroke-dashoffset:${c * (1 - Math.min(1, pct))}"/>
    <text x="42" y="41" text-anchor="middle" class="ring-v">${esc(label)}</text><text x="42" y="56" text-anchor="middle" class="ring-s">${esc(sub)}</text></svg>`;
}

function renderCardio(view) {
  const list = db.cardio[ui.date] || [];
  const today = cardioTotals([ui.date]);
  const week = cardioTotals(last7());
  const goal = num(db.settings.cardioGoal) || 150;
  const recentTypes = [...new Set(Object.keys(db.cardio).sort().reverse().flatMap((k) => db.cardio[k].map((c) => c.type)))].slice(0, 4);
  const quick = [...new Set([...recentTypes, '러닝', '인클라인 워킹', '실내 자전거', '천국의 계단'])].slice(0, 4);

  view.innerHTML = `
    <section class="hero cardio">
      <div class="hero-row">
        ${ringSvg(week.min / goal, `${Math.round(week.min)}분`, `/ ${goal}분`)}
        <div class="hero-side">
          <span class="eyebrow">최근 7일 유산소</span>
          <div class="hero-stats two">
            <div><b>${fmt(today.min, 0)}<small>분</small></b><span>오늘</span></div>
            <div><b>${fmt(today.kcal, 0)}<small>kcal</small></b><span>오늘 소모</span></div>
          </div>
          <span class="hero-note">${week.min >= goal ? '이번 주 목표 달성! 🎉' : `목표까지 ${Math.round(goal - week.min)}분 남았어요`}</span>
        </div>
      </div>
    </section>
    <div class="section-title">빠른 추가</div>
    <div class="quick-grid">${quick.map((t) => `<button class="quick" data-act="add-cardio" data-type="${esc(t)}"><span class="qi">${CARDIO[t].icon}</span>${esc(t)}</button>`).join('')}</div>
    <div class="section-title">기록</div>
    ${list.length ? `<div class="card">${list.map((c) => {
      const pace = c.km > 0 ? `${mmss(Math.round((c.min * 60) / c.km))}/km` : '';
      return `<button class="cardio-item" data-act="edit-cardio" data-id="${c.id}">
        <span class="ci">${CARDIO[c.type]?.icon || '❤️'}</span>
        <span class="grow"><b>${esc(c.type)}</b><span class="muted small">${fmt(c.min, 0)}분${c.km ? ` · ${fmt(c.km, 2)}km` : ''}${pace ? ` · ${pace}` : ''} · 강도 ${LEVELS[c.level][0]}${c.hr ? ` · ${fmt(c.hr, 0)}bpm` : ''}</span></span>
        <span class="kcal">${fmt(c.kcal, 0)}<small>kcal</small></span></button>`;
    }).join('')}</div>` : '<div class="card empty"><span class="big">🏃</span>오늘 유산소 기록이 없어요</div>'}
    <button class="btn block" data-act="add-cardio">+ 유산소 추가</button>`;
}

function openCardioEditor(id, presetType) {
  const list = (db.cardio[ui.date] ||= []);
  const cur = id ? list.find((c) => c.id === id) : null;
  if (!list.length && !cur) delete db.cardio[ui.date];
  let type = cur?.type || presetType || '러닝';
  // 같은 종목의 지난 기록으로 기본값 채우기
  const prev = !cur && Object.keys(db.cardio).sort().reverse().flatMap((k) => db.cardio[k]).find((c) => c.type === type);
  const v = cur || { min: prev?.min || 30, km: prev?.km || '', level: prev?.level ?? 1, hr: '', kcal: '' };
  openSheet(`<h2>${cur ? '유산소 편집' : '유산소 추가'}</h2>
    <div class="chips wrap" id="ctTypes">${Object.keys(CARDIO).map((t) => `<button class="chip ${t === type ? 'on' : ''}" data-type="${esc(t)}">${CARDIO[t].icon} ${esc(t)}</button>`).join('')}</div>
    <div class="grid2" style="margin-top:10px">
      <label class="f">시간 (분)<input id="ctMin" inputmode="decimal" value="${esc(v.min)}"></label>
      <label class="f">거리 (km, 선택)<input id="ctKm" inputmode="decimal" value="${esc(v.km || '')}"></label>
    </div>
    <div class="f">강도${seg('ctLevel', LEVELS.map(([l], i) => [i, l]), v.level)}</div>
    <div class="grid2">
      <label class="f">평균 심박 (선택)<input id="ctHr" inputmode="numeric" value="${esc(v.hr || '')}"></label>
      <label class="f">칼로리 (비우면 자동)<input id="ctKcal" inputmode="decimal" value="${cur ? esc(v.kcal) : ''}"></label>
    </div>
    <p class="muted small" id="ctEst" style="margin:-2px 2px 12px"></p>
    <button class="btn block" id="ctOk">${cur ? '저장' : '추가'}</button>
    ${cur ? '<button class="btn danger block" id="ctDel" style="margin-top:6px">삭제</button>' : ''}`, (s) => {
    let level = Number(v.level ?? 1);
    const est = () => {
      const m = num($('#ctMin', s).value) || 0, km = num($('#ctKm', s).value);
      const e = cardioKcalEstimate(type, m, level);
      $('#ctKcal', s).placeholder = String(e);
      $('#ctEst', s).textContent = `예상 소모 ${e}kcal (체중 ${fmt(num(db.settings.bodyweight))}kg 기준)${km > 0 && m > 0 ? ` · 페이스 ${mmss(Math.round((m * 60) / km))}/km · 평균 ${fmt(km / (m / 60), 1)}km/h` : ''}`;
    };
    est();
    bindSeg(s, 'ctLevel', (x) => { level = Number(x); est(); });
    // 시트마다 새로 만들어지는 내부 요소에 바인딩 → 다른 시트로 리스너가 새지 않음
    $('.sheet-inner', s).addEventListener('input', est);
    s.onclick = (e) => {
      if (e.target === s) return closeSheet();
      const t = e.target.closest('[data-type]');
      if (!t) return;
      type = t.dataset.type;
      s.querySelectorAll('[data-type]').forEach((c) => c.classList.toggle('on', c === t));
      est();
    };
    $('#ctOk', s).onclick = () => {
      const min = num($('#ctMin', s).value);
      if (!(min > 0)) return toast('운동 시간을 입력하세요');
      const km = nonNeg($('#ctKm', s).value), hr = nonNeg($('#ctHr', s).value);
      const kIn = num($('#ctKcal', s).value);
      const kcal = kIn != null && kIn >= 0 ? kIn : cardioKcalEstimate(type, min, level);
      const rec = { id: cur?.id || uid(), type, min, km, kcal, level, hr };
      if (cur) Object.assign(cur, rec); else (db.cardio[ui.date] ||= []).push(rec);
      save(); closeSheet(); render(); toast(`${type} ${fmt(min, 0)}분 ${cur ? '저장' : '추가'}됨`);
    };
    $('#ctDel', s)?.addEventListener('click', () => {
      if (!confirm('이 기록을 삭제할까요?')) return;
      list.splice(list.indexOf(cur), 1);
      if (!list.length) delete db.cardio[ui.date];
      save(); closeSheet(); render();
    });
  });
}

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
  const burned = cardioTotals([ui.date]).kcal;

  let html = `<section class="card">
    <div class="row between"><h3>오늘 섭취</h3>
      <span class="small ${left > 0 ? 'muted' : 'good'}">${left > 0 ? `단백질 ${left}g 남음` : '단백질 목표 달성 ✅'}</span></div>
    ${macroBar('칼로리 (kcal)', t.kcal, num(st.kcal))}
    ${macroBar('단백질 (g)', t.p, num(st.protein), 'p')}
    <div class="grid2">${macroBar('탄수화물 (g)', t.c, num(st.carbs), 'c')}${macroBar('지방 (g)', t.f, num(st.fat), 'fat')}</div>
    ${burned ? `<p class="muted small" style="margin:6px 0 0">🔥 유산소 소모 ${fmt(burned, 0)}kcal · 순 섭취 ${fmt(t.kcal - burned, 0)}kcal</p>` : ''}
  </section>
  <section class="card row between">
    <div><h3>체중</h3><span class="muted small">아침 공복 측정 권장</span></div>
    <div class="row" style="width:140px"><input inputmode="decimal" id="bwInput" value="${bw ?? ''}" placeholder="kg" aria-label="체중 kg"></div>
  </section>`;

  for (const type of MEAL_TYPES) {
    const items = meals.filter((m) => m.type === type);
    const sum = items.reduce((a, m) => a + (num(m.kcal) || 0), 0);
    html += `<div class="section-title row between"><span>${type}</span><span>${items.length ? fmt(sum, 0) + ' kcal' : ''}</span></div>
      <div class="card">${items.map((m) => `
        <div class="meal-item">
          <div><div class="name">${esc(m.name)}</div>
          <div class="meta">${fmt(num(m.kcal), 0)}kcal · 단 ${fmt(num(m.p))}g · 탄 ${fmt(num(m.c))}g · 지 ${fmt(num(m.f))}g</div></div>
          <button class="icon-btn sm" data-act="del-meal" data-id="${m.id}" aria-label="${esc(m.name)} 삭제">✕</button>
        </div>`).join('')}
        <button class="btn ghost block sm" data-act="add-meal" data-type="${type}" ${items.length ? 'style="margin-top:8px"' : ''}>+ ${type} 추가</button>
      </div>`;
  }
  view.innerHTML = html;

  // input 마다 반영 → 키보드를 닫지 않고 앱을 내려도 유실되지 않음
  const applyBw = (e, final) => {
    const v = num(e.target.value);
    if (v && v > 20 && v < 400) {
      db.weights[ui.date] = v;
      if (ui.date >= Object.keys(db.weights).sort().pop()) db.settings.bodyweight = v;
      if (final) toast('체중 저장됨');
    } else if (!e.target.value.trim()) {
      delete db.weights[ui.date];
      const lastK = Object.keys(db.weights).sort().pop();
      if (lastK) db.settings.bodyweight = db.weights[lastK];
    } else { if (final) toast('올바른 체중을 입력하세요'); return; }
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
      if ([p, c, f, kcal].some((x) => x < 0)) return toast('0 이상의 숫자를 입력하세요');
      const r1 = (x) => Math.round(x * qty * 10) / 10;
      const label = qty !== 1 ? `${name} ×${qty}` : name;
      (db.meals[ui.date] ||= []).push({ id: uid(), type, name: label, kcal: r1(kcal), p: r1(p), c: r1(c), f: r1(f) });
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
  const area = points.length > 1 ? `<path class="area" d="${path}L${x(points.length - 1).toFixed(1)},${H - B}L${x(0).toFixed(1)},${H - B}Z"/>` : '';
  const step = Math.max(1, Math.ceil(points.length / 6));
  const labels = points.map((p, i) => (i % step === 0 || i === points.length - 1)
    ? `<text x="${x(i)}" y="${H - 6}" text-anchor="${points.length > 1 && i === points.length - 1 ? 'end' : i === 0 && points.length > 1 ? 'start' : 'middle'}">${esc(p.label)}</text>` : '').join('');
  const dots = points.map((p, i) => `<circle class="dot" cx="${x(i)}" cy="${y(p.y)}" r="3.5"><title>${esc(p.label)} ${fmt(p.y)}${unit}</title></circle>`).join('');
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="추이 그래프">${grid}${area}<path class="ln" d="${path}"/>${dots}${labels}</svg>`;
}

/** 최근 7일 부위별 완료 세트 수 (주 10–20세트 권장) */
function muscleSetsHtml() {
  const counts = Object.fromEntries(CATEGORIES.filter((c) => c !== '기타').map((c) => [c, 0]));
  for (const k of last7()) for (const en of db.workouts[k] || []) {
    const cat = exById(en.exId)?.cat;
    if (cat in counts) counts[cat] += validSets(en.sets).length;
  }
  const MAX = 24;
  return `<div class="muscle">${Object.entries(counts).map(([c, n]) => {
    const st = n >= 10 && n <= 20 ? 'ok' : n > 20 ? 'hi' : 'lo';
    return `<div class="mrow"><span class="mname">${c}</span>
      <div class="mbar"><span class="zone" style="left:${(10 / MAX) * 100}%;width:${(10 / MAX) * 100}%"></span><i class="${st}" style="width:${Math.min(100, (n / MAX) * 100)}%"></i></div>
      <span class="mval ${st}">${n}</span></div>`;
  }).join('')}</div><p class="muted small" style="margin:8px 2px 0">음영 구간이 근성장 권장 범위(주 10–20세트)예요.</p>`;
}

function renderStats(view) {
  const days = last7();
  const wDays = days.filter((k) => (db.workouts[k] || []).some((en) => validSets(en.sets).length));
  const vol7 = days.reduce((a, k) => a + dayVolume(k), 0);
  const mealDays = days.filter((k) => (db.meals[k] || []).length);
  const avg = (f) => (mealDays.length ? mealDays.reduce((a, k) => a + dayTotals(k)[f], 0) / mealDays.length : null);
  const card7 = cardioTotals(days);
  const u = dispUnit();

  const usedIds = [...new Set(Object.keys(db.workouts).sort().reverse()
    .flatMap((k) => db.workouts[k].filter((en) => validSets(en.sets).length).map((en) => en.exId)))].filter(exById);
  if (!usedIds.includes(ui.statEx)) ui.statEx = usedIds[0] || null;

  let exHtml = '<div class="empty">운동을 기록하면 종목별 성장 그래프가 보여요</div>';
  if (ui.statEx) {
    const ex = exById(ui.statEx);
    const eu = unitLabel(ex);
    const hist = historyOf(ui.statEx);
    const bw = isBodyweight(ui.statEx);
    let best = 0;
    const rows = hist.map((h) => {
      const kgE = bestMetric(h.sets, bw, h.u);
      const isPr = kgE > best + 0.01; if (isPr) best = kgE;
      return { ...h, e: bw ? kgE : fromKg(kgE, eu), isPr }; // 표시는 현재 종목 단위
    });
    exHtml = `<div class="chips" style="margin-bottom:10px">${usedIds.map((id) => `<button class="chip ${id === ui.statEx ? 'on' : ''}" data-act="stat-ex" data-id="${id}">${esc(exById(id).name)}</button>`).join('')}</div>
      <div class="muted small">${bw ? '최고 반복수 추이 · 회' : `추정 1RM (Epley) 추이 · ${eu}`}</div>
      ${lineChart(rows.filter((r) => r.e > 0).slice(-20).map((r) => ({ label: shortKey(r.date), y: r.e })), bw ? '회' : eu)}
      <table class="hist">${rows.slice(-12).reverse().map((r) => `<tr><td>${esc(shortKey(r.date))} ${r.isPr ? '<span class="pr">PR</span>' : ''}</td>
        <td class="small">${esc(setsText(r.sets, r.u))}</td><td><b>${r.e > 0 ? fmt(r.e) : '-'}</b></td></tr>`).join('')}</table>`;
  }

  const wKeys = Object.keys(db.weights).sort().slice(-30);
  const weightHtml = wKeys.length
    ? lineChart(wKeys.map((k) => ({ label: shortKey(k), y: num(db.weights[k]) })), 'kg')
    : '<div class="empty">식단 탭에서 체중을 기록해 보세요</div>';

  view.innerHTML = `
    <div class="section-title">최근 7일</div>
    <div class="summary">
      <div class="stat"><b>${wDays.length}<small>일</small></b><span>웨이트</span></div>
      <div class="stat"><b>${vol7 >= 10000 ? fmt(vol7 / 1000, 1) + '<small>k</small>' : fmt(vol7, 0)}</b><span>볼륨 (${u})</span></div>
      <div class="stat"><b>${fmt(card7.min, 0)}<small>분</small></b><span>유산소</span></div>
      <div class="stat"><b>${avg('p') == null ? '-' : fmt(avg('p'), 0) + '<small>g</small>'}</b><span>평균 단백질</span></div>
      <div class="stat"><b>${avg('kcal') == null ? '-' : fmt(avg('kcal'), 0)}</b><span>평균 kcal</span></div>
      <div class="stat"><b>${wKeys.length ? fmt(num(db.weights[wKeys[wKeys.length - 1]])) + '<small>kg</small>' : '-'}</b><span>최근 체중</span></div>
    </div>
    <div class="section-title">부위별 주간 세트</div>
    <div class="card">${muscleSetsHtml()}</div>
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
  const notifOk = s.notify && 'Notification' in window && Notification.permission === 'granted';
  view.innerHTML = `
    <div class="section-title">단위</div>
    <div class="card">
      <div class="f">기본 무게 단위 (새 운동 · 볼륨 합계)${seg('unit', [['kg', 'kg'], ['lb', 'lb (파운드)']], s.unit)}</div>
      <p class="muted small" style="margin:0 2px">종목마다 단위를 따로 쓸 수 있어요. 운동 카드의 <b>kg/lb</b> 버튼을 누르면 바뀌어요.</p>
    </div>
    <div class="section-title">휴식 타이머</div>
    <div class="card">
      <div class="grid2">${field('rest', '기본 휴식 (초)', 'numeric')}${field('restStep', '세트마다 추가 (초)', 'numeric')}</div>
      <p class="muted small" style="margin:0 2px 10px">예) 90초 + 15초 → 1세트 후 1:30, 2세트 후 1:45, 3세트 후 2:00</p>
      <button class="btn ${notifOk ? 'plain' : 'ghost'} block" data-act="notify">${notifOk ? '🔔 휴식 알림 켜짐 (끄기)' : '🔕 휴식 알림 켜기'}</button>
      <p class="muted small" style="margin:8px 2px 0">알림을 켜면 앱을 나가도 알림 센터에 휴식 종료 시각이 표시돼요. 아이폰은 '홈 화면에 추가'한 앱에서만 알림을 쓸 수 있어요.</p>
    </div>
    <div class="section-title">점진적 과부하</div>
    <div class="card">
      <div class="grid2">${field('increment', '증량 단위 (kg)')}${field('incrementLb', '증량 단위 (lb)')}</div>
      <p class="muted small" style="margin:0 2px">모든 세트가 목표 반복 상한에 도달하면 다음 운동 때 이만큼 무게를 올리도록 제안해요.</p>
    </div>
    <div class="section-title">하루 목표</div>
    <div class="card">
      <div class="grid2">${field('kcal', '칼로리 (kcal)')}${field('protein', '단백질 (g)')}${field('carbs', '탄수화물 (g)')}${field('fat', '지방 (g)')}</div>
      ${field('cardioGoal', '주간 유산소 목표 (분)', 'numeric')}
      <button class="btn ghost block" data-act="auto-protein">체중 × 2g 으로 단백질 목표 설정 (현재 ${fmt(num(s.bodyweight))}kg)</button>
      <p class="muted small" style="margin:8px 2px 0">근성장에는 체중 1kg당 1.6–2.2g 의 단백질, 건강을 위해 주 150분 이상의 유산소가 권장돼요.</p>
    </div>
    <div class="section-title">내가 만든 운동</div>
    <div class="card">${custom.length ? custom.map((e) => `
      <div class="meal-item"><div><div class="name">${esc(e.name)}</div><div class="meta">${esc(e.cat)} · ${e.min}–${e.max}회 · ${unitLabel(e)}</div></div>
      <div class="row"><button class="btn plain sm" data-act="edit-ex" data-id="${e.id}">편집</button>
      <button class="icon-btn sm" data-act="del-ex" data-id="${e.id}" aria-label="${esc(e.name)} 삭제">✕</button></div></div>`).join('')
      : '<p class="muted small" style="margin:0">운동 추가 화면에서 검색해 없는 이름을 입력하면 나만의 운동을 만들 수 있어요.</p>'}
      <p class="muted small" style="margin:10px 2px 0">기본 운동도 운동 카드의 ⋯ 메뉴에서 이름을 바꿀 수 있어요.</p>
    </div>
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
    <p class="muted small" style="text-align:center">오버로드 로그 v3 · 홈 화면에 추가하면 앱처럼 쓸 수 있어요</p>`;

  bindSeg(view, 'unit', (v) => { s.unit = unitOf(v); save(); toast(`기본 단위: ${s.unit}`); });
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

/* ---------------- boot ---------------- */
render();
// 진행 중이던 휴식 타이머 복원 (앱을 껐다 켜도 이어짐)
try {
  const r = JSON.parse(localStorage.getItem(REST_KEY) || 'null');
  if (r && r.end > Date.now()) { Object.assign(rest, { end: r.end, total: r.total, label: r.label || '' }); showRestUi(); }
  else { localStorage.removeItem(REST_KEY); if (r) clearRestNotification(); }
} catch {}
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
