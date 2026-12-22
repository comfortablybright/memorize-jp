// ===== 공용 유틸 =====
const $ = id => document.getElementById(id);

function h(tag, props = {}, ...children) {
  const e = document.createElement(tag);
  Object.assign(e, props);
  children.forEach(c => e.append(c));
  return e;
}

function shuffle(a) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function padDate(s) {
  s = String(s ?? '').trim();
  return /^\d+$/.test(s) ? s.padStart(6, '0') : s;
}

// YYMMDD 6자리, 실제 있는 월·일만 통과
function validDate(s) {
  if (!/^\d{6}$/.test(s)) return false;
  const y = +s.slice(0, 2), m = +s.slice(2, 4), d = +s.slice(4, 6);
  if (m < 1 || m > 12 || d < 1) return false;
  return d <= new Date(2000 + y, m, 0).getDate();
}

function stamp() {
  const d = new Date();
  return [d.getFullYear() % 100, d.getMonth() + 1, d.getDate()]
    .map(n => String(n).padStart(2, '0')).join('');
}

// 비교용 정규화: 공백과 ~ 무시
function normWord(s) {
  return String(s).replace(/[\s~]/g, '');
}

// ===== 데이터 저장 (브라우저 localStorage + 엑셀 입출력) =====
// items: 한자, words: 단어 (키 = 원형|읽기, 뜻은 여러 개일 수 있음)
// results: 모드별 최근 결과 (A·B: 한자, WA·WBC·WBT: 단어)
const DB_KEY = 'kanjiApp.db.v1';
const WORD_STUDY_MODES = ['WA', 'WBC', 'WBT']; // 단어 외우기 방식 (WBC 캔버스, WBT 타자)
const WORD_MODES = ['WA', 'WB'];                // 단어 결과 저장 키 (뜻 → 단어는 캔버스·타자 구분 없이 WB)
const RESULT_MODES = ['A', 'B', 'WA', 'WB'];

// 결과 저장 키: 뜻 → 단어는 캔버스(WBC)·타자(WBT) 구분 없이 WB 하나에 기록
function resKey(mode) {
  return mode === 'WBC' || mode === 'WBT' ? 'WB' : mode;
}
let DB = loadDB();

// 단어 품사별 임포트 여부 (여기서 바꿈). 목록에 없는 품사는 경고 후 임포트하지 않음
const POS_RULES = {
  '명사': true,
  '대명사': true,
  '동사': true,
  '형용사': true,
  '형용동사': true,
  '부사': true,
  '연체사': false,
  '접속사': true,
  '감동사': false,
  '조사': false,
  '조동사': false,
  '접두사': false,
  '접미사': false,
  '고유어': false,
  '관용구': true,
  '오노마토페': true,
};

function isWordMode(mode) {
  return WORD_STUDY_MODES.includes(mode) || mode === 'WB';
}

// 모드에 해당하는 대상 목록 (한자 또는 단어)
function itemsOf(mode) {
  return isWordMode(mode) ? DB.words : DB.items;
}

// 키로 한자 또는 단어 찾기
function recOf(k) {
  return DB.items[k] || DB.words[k];
}

function emptyDB() {
  return normalizeDB({ sources: [], items: {}, words: {}, results: {} });
}

// 예전 버전 데이터에 없는 항목을 채움
function normalizeDB(db) {
  if (!db.sources) db.sources = [];
  if (!db.items) db.items = {};
  if (!db.words) db.words = {};
  if (!db.results) db.results = {};
  if (!db.folders) db.folders = [];
  for (const m of RESULT_MODES) if (!db.results[m]) db.results[m] = {};
  migrateWB(db);
  migrateWords(db);
  cleanAliases(db.words);
  return db;
}

// 예전 뜻 → 단어 기록(WBC 캔버스, WBT 타자)을 WB 하나로 합침. 둘 중 하나라도 틀렸으면 틀린 것으로
function migrateWB(db) {
  for (const old of ['WBC', 'WBT']) {
    const R = db.results[old];
    if (!R) continue;
    for (const k of Object.keys(R)) {
      const cur = db.results.WB[k];
      db.results.WB[k] = (cur === false || R[k] === false) ? false : (cur ?? R[k]);
    }
    delete db.results[old];
  }
}

// 예전 단어 형식(키 = 원형|읽기 또는 원형|읽기|뜻) → 새 형식(키 = 원형, 뜻 목록)
function migrateWords(db) {
  for (const k of Object.keys(db.words)) {
    const w = db.words[k];
    if (!w.meanings) {
      w.meanings = [{ text: String(w.meaning ?? ''), srcs: (w.seen || []).slice() }];
      delete w.meaning;
    }
  }
  for (const k of Object.keys(db.words)) {
    const w = db.words[k];
    const nk = w.base;
    if (nk === k) continue;
    const t = db.words[nk];
    if (!t) {
      w.key = nk;
      db.words[nk] = w;
    } else {
      t.reading = t.reading || w.reading;
      for (const m of w.meanings) {
        const e = t.meanings.find(x => normWord(x.text) === normWord(m.text));
        if (e) e.srcs = [...new Set(e.srcs.concat(m.srcs))];
        else t.meanings.push(m);
      }
      t.excluded = !!(t.excluded || w.excluded);
      t.done = !!(t.done || w.done);
      t.note = t.note || w.note || '';
    }
    delete db.words[k];
    for (const m of RESULT_MODES) {
      const R = db.results[m];
      if (R[k] !== undefined && R[nk] === undefined) R[nk] = R[k];
      delete R[k];
    }
  }
  // 출처 목록(seen)은 저장된 값을 그대로 씀 (뜻 출처에서 다시 계산하면 뜻 수정 때 최초 정보가 사라짐)
  for (const w of Object.values(db.words)) if (!Array.isArray(w.seen)) syncSeen(w);
}

function loadDB() {
  try {
    const raw = localStorage.getItem(DB_KEY);
    return normalizeDB(raw ? JSON.parse(raw) : emptyDB());
  } catch (e) {
    return emptyDB();
  }
}

function saveDB() {
  cleanAliases(DB.words);
  try {
    localStorage.setItem(DB_KEY, JSON.stringify(DB));
  } catch (e) {
    alert('브라우저 저장에 실패했습니다. DB를 엑셀로 내보내 주세요.');
  }
  if (typeof onDataChanged === 'function') onDataChanged(); // 관리 화면에서 목록이 바뀌면 메인으로
}

// 한국식·일본식이 "다른 것"인지: 두 칸 모두 입력된 경우 (모양이 같아도 다른 것으로 취급)
function isDiff(it) {
  if (it.noKo) return false;
  return it.diff !== undefined ? !!it.diff : it.ja !== it.kanji;
}

// 훈음은 가장 이른 목록의 것을 따름 (readingSrc: 현재 훈음을 준 출처)
function readingOwner(it) {
  if (it.readingSrc) return it.readingSrc;
  const f = firstSourceOf(it);
  return f ? f.id : null;
}

function adoptReading(it, reading, srcId) {
  const owner = readingOwner(it);
  const ownerSrc = owner ? sourceById(owner) : null;
  const newSrc = sourceById(srcId);
  if (!ownerSrc || owner === srcId || cmpSource(newSrc, ownerSrc) < 0) {
    it.reading = reading;
    it.readingSrc = srcId;
  }
}

// 완료 열 처리: 완료 체크가 있거나, 이전 기록과 완료 상태가 달라지면 제외
function applyDone(it, newDone) {
  if (newDone || it.done) it.excluded = true;
  it.done = !!newDone;
}

// 키를 한자·단어 목록과 모든 모드의 기록에서 지움
function forgetKey(k) {
  delete DB.items[k];
  delete DB.words[k];
  for (const m of Object.keys(DB.results)) delete DB.results[m][k];
}

// ===== 출처 (목록 업로드 단위) =====
const srcNum = s => parseInt(s.id.slice(1)) || 0;

function cmpSource(a, b) {
  if (a.date !== b.date) return a.date < b.date ? -1 : 1;
  return srcNum(a) - srcNum(b);
}

function sourceById(id) {
  return DB.sources.find(s => s.id === id);
}

// 한자·단어의 최초 등장 출처 = 등장한 출처 중 날짜가 가장 빠른 것
function firstSourceOf(item) {
  let best = null;
  for (const sid of item.seen) {
    const s = sourceById(sid);
    if (s && (!best || cmpSource(s, best) < 0)) best = s;
  }
  return best;
}

function findOrCreateSource(date, episode) {
  let s = DB.sources.find(x => x.date === date && x.episode === episode);
  if (!s) {
    const n = DB.sources.reduce((m, x) => Math.max(m, srcNum(x)), 0) + 1;
    s = { id: 'S' + n, date, episode };
    DB.sources.push(s);
  }
  return s;
}

function updateSource(id, date, episode) {
  const s = sourceById(id);
  s.date = date;
  s.episode = episode;
  saveDB();
}

// ===== 엑셀 파싱 (한자 / 단어 파일 형식 자동 인식) =====
// 한자사전: 韓, 日, 훈음, 완료 (순서 무관)
// 단어사전: 원형, 읽기, 뜻, 품사, 완료 (+ 선택: 제외, 포함)
const WORD_COLS = ['원형', '읽기', '뜻', '품사']; // 완료 열은 선택 (없으면 전부 미완료)

// 훈음에 컴마와 슬래시가 섞여 있으면 처리하지 않음
function hasMixedSep(reading) {
  return reading.includes(',') && reading.includes('/');
}

// 교체 파일 열 체크: 단어 목록은 단어 열, 한자 목록은 한자 열이 있어야 함 (없는 열 이름 반환)
function replaceMissingCols(buf, kind) {
  const wb = XLSX.read(new Uint8Array(buf), { type: 'array' });
  const rows = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, defval: '' });
  const head = (rows[0] || []).map(v => String(v).trim());
  const has = c => head.indexOf(c) >= 0;
  if (kind === 'word') return WORD_COLS.filter(c => !has(c));
  const miss = [];
  if (!has('韓')) miss.push('韓');
  if (!has('日')) miss.push('日');
  if (!has('훈음') && !has('한국어 훈음')) miss.push('훈음');
  return miss;
}

function parseEpisodeFile(buf) {
  const wb = XLSX.read(new Uint8Array(buf), { type: 'array' });
  const rows = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, defval: '' });
  const head = (rows[0] || []).map(v => String(v).trim());
  const col = name => head.indexOf(name);
  const cR = col('훈음') >= 0 ? col('훈음') : col('한국어 훈음');

  if (WORD_COLS.every(c => col(c) >= 0)) {
    const cW = col('원형'), cRd = col('읽기'), cM = col('뜻'), cP = col('품사'), cD = col('완료');
    const cEx = col('제외'), cIn = col('포함');
    const out = [];
    const warnings = [];
    const kanjiRead = [];
    let skippedPos = 0, skippedEx = 0;
    rows.forEach((r, i) => {
      if (i === 0) return;
      const base = String(r[cW] ?? '').trim();
      if (!base) return;
      const pos = String(r[cP] ?? '').trim();
      const exOn = cEx >= 0 && String(r[cEx] ?? '').trim() !== '';
      const inOn = cIn >= 0 && String(r[cIn] ?? '').trim() !== '';
      if (exOn) { skippedEx++; return; }           // 제외 열: 임포트 자체를 하지 않음
      if (!pos && !inOn) return;                    // 원문 행 등 품사가 없는 행은 무시
      const label = `${i + 1}행 ${base}`;
      if (pos && !Object.prototype.hasOwnProperty.call(POS_RULES, pos)) {
        const msg = `${label}: 알 수 없는 품사 "${pos}" (임포트하지 않음)`;
        warnings.push(msg);
        console.warn(msg);
        return;
      }
      if (pos && !POS_RULES[pos] && !inOn) { skippedPos++; return; }  // 품사 기준 제외 (포함 열이 있으면 임포트)
      const meaning = String(r[cM] ?? '').trim();
      if (!meaning) {
        warnings.push(`${label}: 뜻이 비어 있어 건너뜀`);
        return;
      }
      if (/[\u3400-\u9fff\uf900-\ufaff]/.test(String(r[cRd] ?? ''))) kanjiRead.push({ row: i + 1, base, reading: String(r[cRd]).trim() });
      out.push({
        base,
        reading: String(r[cRd] ?? '').trim(),
        meaning,
        pos,
        done: String(r[cD] ?? '').trim() !== '',
      });
    });
    return { type: 'word', rows: out, skippedPos, skippedEx, warnings, kanjiRead };
  }

  const missing = [];
  if (col('韓') < 0) missing.push('韓');
  if (col('日') < 0) missing.push('日');
  if (cR < 0) missing.push('훈음');
  if (missing.length) return { type: 'error', missing, missingWord: WORD_COLS.filter(c => col(c) < 0), rows: [], warnings: [] };

  const cK = col('韓'), cJ = col('日'), cD = col('완료');
  const out = [];
  const warnings = [];
  rows.forEach((r, i) => {
    if (i === 0) return;
    const ko = String(r[cK] ?? '').trim();
    const ja = String(r[cJ] ?? '').trim();
    if (!ko && !ja) return;
    const kanji = ko || ja;
    const reading = String(r[cR] ?? '').trim();
    if (hasMixedSep(reading)) {
      const msg = `${i + 1}행 ${kanji}: 컴마(,)와 슬래시(/)가 섞여 있어 건너뜀 (훈음: ${reading})`;
      warnings.push(msg);
      console.warn(msg);
      return;
    }
    out.push({
      kanji,                 // 한국식이 없으면 일본식을 키로 사용
      ja,
      reading,
      noKo: !ko,             // 일본식만 있는 한자
      diff: !!ko && !!ja,    // 두 칸 모두 입력됨
      done: String(r[cD] ?? '').trim() !== '', // 완료 열이 비어있지 않음
    });
  });
  return { type: 'kanji', rows: out, warnings };
}

// ===== 한자 업로드 =====
// 업로드 미리보기: 신규 / 이미 있음 / 더 이른 날짜로 갱신 / 완료로 새로 제외될 것
function previewUpload(rows, date) {
  const p = { total: 0, add: 0, dup: 0, earlier: 0, autoEx: 0 };
  const seen = new Set();
  for (const r of rows) {
    if (seen.has(r.kanji)) continue;
    seen.add(r.kanji);
    p.total++;
    const it = DB.items[r.kanji];
    if (!it) {
      p.add++;
      if (r.done) p.autoEx++;
      continue;
    }
    p.dup++;
    const f = firstSourceOf(it);
    if (f && date < f.date) p.earlier++;
    if ((r.done || it.done) && !it.excluded) p.autoEx++;
  }
  return p;
}

// 업로드 적용: 이미 있는 한자는 출처만 추가 (최초 등장은 firstSourceOf가 날짜 기준으로 자동 계산)
function applyUpload(rows, date, episode) {
  const src = findOrCreateSource(date, episode);
  for (const r of rows) {
    const it = DB.items[r.kanji];
    if (!it) {
      DB.items[r.kanji] = {
        kanji: r.kanji,
        ja: r.ja || r.kanji,
        reading: r.reading,
        readingSrc: src.id,
        seen: [src.id],
        note: '',
        radical: '',
        noKo: !!r.noKo,
        diff: !!r.diff,
        done: !!r.done,
        excluded: !!r.done,
      };
    } else {
      if (!it.seen.includes(src.id)) it.seen.push(src.id);
      adoptReading(it, r.reading, src.id);
      it.noKo = !!(it.noKo && r.noKo);
      if (r.diff) it.diff = true;
      applyDone(it, r.done);
    }
  }
  saveDB();
}

// ===== 출처 엑셀 교체 (한자) =====
// 미리보기: 새 파일 기준으로 추가될 한자 수, 이 출처에서만 나와 삭제될 한자 수
function replacePreview(srcId, rows) {
  const keys = new Set(rows.map(r => r.kanji));
  let removed = 0;
  for (const it of Object.values(DB.items)) {
    if (it.seen.includes(srcId) && !keys.has(it.kanji) && it.seen.length === 1) removed++;
  }
  let added = 0;
  let autoEx = 0;
  const done = new Map();
  for (const r of rows) done.set(r.kanji, r.done);
  for (const [k, d] of done) {
    const it = DB.items[k];
    if (!it) { added++; if (d) autoEx++; continue; }
    if ((d || it.done) && !it.excluded) autoEx++;
  }
  return { total: keys.size, added, removed, autoEx };
}

// 교체: 이 출처의 기존 한자 목록을 새 파일 목록으로 바꿈 (날짜·목록 이름은 유지)
function replaceSourceRows(srcId, rows) {
  const keys = new Set(rows.map(r => r.kanji));
  for (const k of Object.keys(DB.items)) {
    const it = DB.items[k];
    if (!it.seen.includes(srcId) || keys.has(k)) continue;
    it.seen = it.seen.filter(s => s !== srcId);
    if (!it.seen.length) forgetKey(k);
  }
  for (const r of rows) {
    const it = DB.items[r.kanji];
    if (!it) {
      DB.items[r.kanji] = {
        kanji: r.kanji, ja: r.ja || r.kanji, reading: r.reading, readingSrc: srcId, seen: [srcId],
        note: '', radical: '', noKo: !!r.noKo, diff: !!r.diff, done: !!r.done, excluded: !!r.done,
      };
    } else {
      if (!it.seen.includes(srcId)) it.seen.push(srcId);
      it.ja = r.ja || r.kanji;
      adoptReading(it, r.reading, srcId);
      it.noKo = !!(it.noKo && r.noKo);
      it.diff = !!r.diff;
      applyDone(it, r.done);
    }
  }
  saveDB();
}

// ===== 단어 =====
// 같은 단어 = 원형이 같은 것 (읽기가 달라도 같은 단어). 뜻이 다르면 뜻 목록에 추가함
function wordKey(r) {
  return r.base;
}

// 뜻 목록을 "뜻1, 뜻2" 문자열로 (같은 뜻은 한 번만)
function meaningOf(w) {
  const seen = new Set();
  const out = [];
  for (const m of w.meanings) {
    const n = normWord(m.text);
    if (seen.has(n)) continue;
    seen.add(n);
    out.push(m.text);
  }
  return out.join(', ');
}

// 뜻 목록에서 출처 목록(seen)을 다시 계산
function syncSeen(w) {
  const s = new Set();
  for (const m of w.meanings) for (const x of m.srcs) s.add(x);
  w.seen = [...s];
}

// 뜻 추가 (같은 뜻이 이미 있으면 출처만 더함)
function addMeaning(w, text, srcId) {
  const t = String(text ?? '').trim();
  if (!t) return;
  const n = normWord(t);
  const m = w.meanings.find(x => normWord(x.text) === n);
  if (!m) w.meanings.push({ text: t, srcs: [srcId] });
  else if (!m.srcs.includes(srcId)) m.srcs.push(srcId);
  syncSeen(w);
}

// 한 출처를 단어에서 뺌 (그 출처에서만 나온 뜻은 함께 빠짐)
function unseeWord(w, srcId) {
  w.meanings = w.meanings
    .map(m => ({ text: m.text, srcs: m.srcs.filter(s => s !== srcId) }))
    .filter(m => m.srcs.length);
  syncSeen(w);
}

// ===== 같은 단어 (aliasing) =====
// w.alias = 대표 단어의 키. 별칭 단어는 외우기(문제 수·에피소드 단어 수)에서 빠지고 단어 목록에만 남음
// 대표 찾기: 별칭의 별칭을 따라감. 없는 대상·자기 자신·순환이면 null
function resolveAlias(words, target, self) {
  let cur = target;
  for (let i = 0; i < 20; i++) {
    if (!words[cur] || cur === self) return null;
    if (!words[cur].alias) return cur;
    cur = words[cur].alias;
  }
  return null;
}

// 별칭 정리: 대상이 없거나 순환이면 지우고, 대표가 바뀌었으면 새 대표로 맞춤
function cleanAliases(words) {
  for (const k of Object.keys(words)) {
    if (!words[k].alias) continue;
    const root = resolveAlias(words, words[k].alias, k);
    if (root) words[k].alias = root; else delete words[k].alias;
  }
  // 중요·제외는 같은 단어(대표·별칭) 묶음이 공유: 묶음 안에 하나라도 켜져 있으면 전체 켜짐
  const agg = {};
  for (const k of Object.keys(words)) {
    const w = words[k];
    if (!w.alias || !words[w.alias]) continue;
    const r = w.alias;
    agg[r] = agg[r] || { important: !!words[r].important, excluded: !!words[r].excluded };
    agg[r].important = agg[r].important || !!w.important;
    agg[r].excluded = agg[r].excluded || !!w.excluded;
  }
  for (const r of Object.keys(agg)) {
    Object.assign(words[r], agg[r]);
    for (const o of Object.values(words)) if (o.alias === r) Object.assign(o, agg[r]);
  }
}

// 단어 중요·제외 설정: 같은 단어 묶음(대표·별칭) 전체에 공유
function setWordFlags(k, flags) {
  const root = DB.words[k].alias || k;
  Object.assign(DB.words[root], flags);
  for (const o of Object.values(DB.words)) if (o.alias === root) Object.assign(o, flags);
}

// 수동 지정: k를 target의 대표에 연결 (target이 별칭이면 그 대표로). 실패하면 false
function setAlias(k, target) {
  const root = resolveAlias(DB.words, target, k);
  if (!root) return false;
  for (const o of Object.values(DB.words)) if (o.alias === k) o.alias = root; // k를 가리키던 별칭은 새 대표로
  DB.words[k].alias = root;
  saveDB();
  return true;
}

function clearAlias(k) {
  delete DB.words[k].alias;
  saveDB();
}

// 같은 단어 후보: 독음이 같고, 뜻 토막(쉼표·슬래시로 나눈 것) 중 하나라도 같음
// 같은 단어 판정용 정규화: 유니코드 조합 통일, 공백·물결·괄호·구두점 무시
function aliasNorm(s) {
  return String(s).normalize('NFC').replace(/[\s~～.。·・‧()（）\[\]]/g, '');
}
// 독음은 가타카나를 히라가나로 맞춰서 비교 (すぎる = スギル 같은 표기 차이 흡수)
function aliasReading(s) {
  return aliasNorm(s).replace(/[\u30a1-\u30f6]/g, c => String.fromCharCode(c.charCodeAt(0) - 0x60));
}
function meaningTokens(w) {
  const out = new Set();
  for (const m of w.meanings) for (const t of String(m.text).split(/[,\/;]/)) { const n = aliasNorm(t); if (n) out.add(n); }
  return out;
}
function isSameWordCandidate(a, b) {
  if (!a.reading || !b.reading || aliasReading(a.reading) !== aliasReading(b.reading)) return false;
  const ta = meaningTokens(a);
  for (const t of meaningTokens(b)) if (ta.has(t)) return true;
  return false;
}

// 새 단어마다 같은 단어(대표)를 찾음. pool: 이미 있는 대표 후보, news: 새 단어 (앞에서부터 순서대로)
// 새 단어끼리도 비교하며, 연결되지 않은 새 단어는 뒤 후보가 됨
function planAliases(pool, news) {
  const plan = new Map();
  const cands = pool.slice();
  for (const w of news) {
    const hit = cands.find(o => o.key !== w.key && isSameWordCandidate(w, o));
    if (hit) plan.set(w.key, hit.key); else cands.push(w);
  }
  return plan;
}

// 업로드 후: 새로 생긴 단어 중 같은 단어가 있는 것을 자동 연결
function autoAlias(newKeys) {
  const newSet = new Set(newKeys);
  const pool = Object.values(DB.words).filter(o => !newSet.has(o.key) && !o.alias);
  const news = newKeys.map(k => DB.words[k]).filter(Boolean);
  for (const [k, t] of planAliases(pool, news)) DB.words[k].alias = t;
}

// 단어 업로드 미리보기
function previewWordUpload(rows, date) {
  const p = { total: 0, add: 0, dup: 0, newMean: 0, autoEx: 0, alias: 0 };
  const groups = new Map();
  for (const r of rows) {
    const k = wordKey(r);
    const g = groups.get(k) || { done: false, means: [], reading: '' };
    g.done = g.done || r.done;
    g.means.push(r.meaning);
    if (!g.reading) g.reading = r.reading;
    groups.set(k, g);
  }
  const news = [];
  for (const [k, g] of groups) {
    p.total++;
    const w = DB.words[k];
    if (!w) {
      p.add++;
      if (g.done) p.autoEx++;
      news.push({ key: k, reading: g.reading, meanings: g.means.map(text => ({ text })) });
      continue;
    }
    p.dup++;
    if (g.means.some(m => !w.meanings.some(x => normWord(x.text) === normWord(m)))) p.newMean++;
    if ((g.done || w.done) && !w.excluded) p.autoEx++;
  }
  p.alias = planAliases(Object.values(DB.words).filter(o => !o.alias), news).size;
  return p;
}

// 단어 행을 출처에 추가 (같은 단어면 뜻만 더하고 완료 규칙 적용)
function addWordRows(rows, srcId) {
  for (const r of rows) {
    const k = wordKey(r);
    let w = DB.words[k];
    const existed = !!w;
    if (!w) {
      w = {
        key: k, base: r.base, reading: r.reading, meanings: [], pos: r.pos,
        seen: [], note: '', excluded: false, done: false,
      };
      DB.words[k] = w;
    }
    // 품사는 가장 이른 목록의 것을 따름 (나중 목록의 다른 품사는 무시)
    const first = firstSourceOf(w);
    if (!w.pos || !first || cmpSource(sourceById(srcId), first) < 0) w.pos = r.pos;
    if (!w.reading) w.reading = r.reading;
    // 뜻은 쉼표로 나눠 하나씩 넣음 (같은 뜻은 합치지 않음)
    for (const piece of String(r.meaning).split(',')) addMeaning(w, piece, srcId);
    // 이미 있던 단어: 완료 열이 체크된 경우에만 제외 처리 (완료 상태를 되돌리지 않음)
    if (existed) { if (r.done) applyDone(w, true); } else applyDone(w, r.done);
  }
}

function applyWordUpload(rows, date, episode) {
  const src = findOrCreateSource(date, episode);
  const before = new Set(Object.keys(DB.words));
  addWordRows(rows, src.id);
  autoAlias(Object.keys(DB.words).filter(k => !before.has(k)));
  saveDB();
}

// 단어 교체 미리보기: 이 출처에서만 나와 삭제될 단어 수
function replaceWordPreview(srcId, rows) {
  const keys = new Set(rows.map(wordKey));
  let removed = 0;
  for (const w of Object.values(DB.words)) {
    if (w.seen.length === 1 && w.seen[0] === srcId && !keys.has(w.key)) removed++;
  }
  let added = 0;
  for (const k of keys) if (!DB.words[k]) added++;
  return { total: keys.size, added, removed };
}

// 교체: 이 출처의 뜻 기록을 새 파일 기준으로 다시 씀 (새 파일에도 있는 단어는 노트·기록 유지)
function replaceWordSourceRows(srcId, rows) {
  const keys = new Set(rows.map(wordKey));
  for (const k of Object.keys(DB.words)) {
    const w = DB.words[k];
    if (!w.seen.includes(srcId)) continue;
    unseeWord(w, srcId);
    if (!w.seen.length && !keys.has(k)) forgetKey(k);
  }
  addWordRows(rows, srcId);
  saveDB();
}

// ===== 목록 삭제 =====
function deleteSource(srcId) {
  for (const k of Object.keys(DB.items)) {
    const it = DB.items[k];
    if (!it.seen.includes(srcId)) continue;
    it.seen = it.seen.filter(s => s !== srcId);
    if (!it.seen.length) forgetKey(k);
  }
  for (const k of Object.keys(DB.words)) {
    const w = DB.words[k];
    if (!w.seen.includes(srcId)) continue;
    unseeWord(w, srcId);
    if (!w.seen.length) forgetKey(k);
  }
  DB.sources = DB.sources.filter(s => s.id !== srcId);
  saveDB();
}

// ===== 폴더 (목록 묶음). 출처 s.folder = 폴더 id (없으면 폴더 없음) =====
function folderById(id) {
  return DB.folders.find(f => f.id === id);
}

function addFolder(name) {
  const n = DB.folders.reduce((m, f) => Math.max(m, parseInt(f.id.slice(1)) || 0), 0) + 1;
  DB.folders.push({ id: 'F' + n, name });
  saveDB();
}

function renameFolder(id, name) {
  folderById(id).name = name;
  saveDB();
}

// 폴더 삭제: 목록와 한자·단어는 지우지 않고 폴더 없음으로 옮김
function deleteFolder(id) {
  DB.folders = DB.folders.filter(f => f.id !== id);
  for (const s of DB.sources) if (s.folder === id) delete s.folder;
  saveDB();
}

function setSourceFolder(srcId, folderId) {
  const s = sourceById(srcId);
  if (folderId) s.folder = folderId;
  else delete s.folder;
  saveDB();
}

// 목록 내보내기 레이아웃: 열 추가·순서 변경·너비는 여기만 고치면 됨
const LIST_EXPORT_COLS = {
  k: [
    { head: '韓', width: 8, get: r => (r.noKo ? '' : r.kanji) },
    { head: '日', width: 8, get: r => (r.noKo || isDiff(r) ? r.ja : '') },
    { head: '한국어 훈음', width: 22, get: r => r.reading },
    { head: '노트', width: 30, get: r => r.note || '' },
  ],
  w: [
    { head: '원형', width: 14, get: r => r.base },
    { head: '읽기', width: 14, get: r => r.reading },
    { head: '뜻', width: 26, get: r => meaningOf(r) },
    { head: '품사', width: 8, get: r => r.pos || '' },
    { head: '노트', width: 30, get: r => r.note || '' },
  ],
};

// 목록 내보내기: 목록 화면에서 필터로 걸러진 항목 그대로 (한 시트, 첫 줄은 머리글 + 자동 필터)
function exportItems(word, keys) {
  const src = word ? DB.words : DB.items;
  const cols = LIST_EXPORT_COLS[word ? 'w' : 'k'];
  const rows = [cols.map(c => c.head), ...keys.map(k => cols.map(c => c.get(src[k])))];
  const ws = XLSX.utils.aoa_to_sheet(rows);
  ws['!cols'] = cols.map(c => ({ wch: c.width }));
  ws['!autofilter'] = { ref: XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: rows.length - 1, c: cols.length - 1 } }) };
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, '목록');
  XLSX.writeFile(wb, `${word ? '단어' : '한자'}_목록_${stamp()}.xlsx`);
}

// ===== 정답/오답 기록 (모드별 최근 결과: true=정답, false=오답) =====
function setResult(mode, kanji, ok) {
  DB.results[resKey(mode)][kanji] = ok;
  saveDB();
}

// ===== 전체 백업 · 불러오기 (엑셀 한 파일) =====
// 시트: 목록 · 폴더 · 한자 · 단어 (단어의 뜻은 줄바꿈으로 나눠 한 칸에, 뜻별 출처도 같은 순서로)
const YN = v => (v ? 'O' : '');
const RES_TXT = v => (v === true ? '정답' : v === false ? '오답' : '');

function exportAll() {
  const wb = XLSX.utils.book_new();
  const add = (name, rows) => XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows), name);
  add('목록', [['번호', '날짜', '제목', '폴더번호']]
    .concat(DB.sources.map(s => [s.id, s.date || '', s.episode || '', s.folder || ''])));
  add('폴더', [['번호', '이름']].concat(DB.folders.map(f => [f.id, f.name])));
  add('한자', [['한국식', '일본식', '훈음', '완료', '제외', '중요', '노트', '힌트', '등장목록', '한자→훈음', '훈음→한자']]
    .concat(Object.keys(DB.items).map(k => {
      const it = DB.items[k];
      // 두 칸 모두 채워진 것 = 다른 자형(diff). 같은 자형은 한국식 칸만 채움
      return [it.noKo ? '' : it.kanji, (it.noKo || isDiff(it)) ? (it.ja || it.kanji) : '', it.reading || '',
        YN(it.done), YN(it.excluded), YN(it.important), it.note || '', it.radical || '', (it.seen || []).join(','),
        RES_TXT(DB.results.A[k]), RES_TXT(DB.results.B[k])];
    })));
  add('단어', [['원형', '읽기', '뜻', '품사', '완료', '제외', '중요', '노트', '힌트', '동일단어', '뜻별등장목록', '단어→뜻', '뜻→단어']]
    .concat(Object.keys(DB.words).map(k => {
      const w = DB.words[k];
      return [w.base || '', w.reading || '',
        w.meanings.map(m => m.text).join('\n'),
        w.pos || '',
        YN(w.done), YN(w.excluded), YN(w.important), w.note || '', w.hint || '', w.alias || '',
        w.meanings.map(m => (m.srcs || []).join(',')).join('\n'),
        RES_TXT(DB.results.WA[k]), RES_TXT(DB.results.WB[k])];
    })));
  XLSX.writeFile(wb, `kanji_backup_${stamp()}.xlsx`);
}

// 백업으로 전체 교체. 교체 전 현재 데이터를 한 벌 보관
function importAll(buf) {
  const wb = XLSX.read(new Uint8Array(buf), { type: 'array' });
  if (!wb.Sheets['한자'] || !wb.Sheets['단어'] || !wb.Sheets['목록']) {
    throw new Error('이 앱의 백업 파일이 아닙니다.');
  }
  const sheet = name => (wb.Sheets[name] ? XLSX.utils.sheet_to_json(wb.Sheets[name], { defval: '' }) : []);
  const cell = (r, k) => String(r[k] ?? '').trim();
  const ids = v => String(v ?? '').split(',').map(x => x.trim()).filter(Boolean);

  const db = emptyDB();
  for (const r of sheet('목록')) {
    const s = { id: cell(r, '번호'), date: padDate(r['날짜']), episode: String(r['제목'] ?? '') };
    if (cell(r, '폴더번호')) s.folder = cell(r, '폴더번호');
    db.sources.push(s);
  }
  for (const r of sheet('폴더')) db.folders.push({ id: cell(r, '번호'), name: cell(r, '이름') });

  for (const r of sheet('한자')) {
    const ko = cell(r, '한국식');
    const ja = cell(r, '일본식');
    const k = ko || ja;
    if (!k) continue;
    db.items[k] = {
      kanji: ko || k, ja: ja || k, reading: cell(r, '훈음'), radical: cell(r, '힌트'),
      noKo: !ko, diff: !!ko && !!ja, // 두 칸 모두 입력 = 다른 자형 (업로드와 동일 규칙)
      important: cell(r, '중요') === 'O', excluded: cell(r, '제외') === 'O', done: cell(r, '완료') === 'O',
      note: String(r['노트'] ?? ''), seen: ids(r['등장목록']),
    };
    const a = cell(r, '한자→훈음'), b = cell(r, '훈음→한자');
    if (a) db.results.A[k] = a === '정답';
    if (b) db.results.B[k] = b === '정답';
  }

  for (const r of sheet('단어')) {
    const k = cell(r, '원형');
    if (!k) continue;
    const texts = String(r['뜻'] ?? '').split('\n');
    const srcs = String(r['뜻별등장목록'] ?? '').split('\n');
    const w = {
      key: k, base: k, reading: cell(r, '읽기'), pos: cell(r, '품사'), hint: cell(r, '힌트'),
      important: cell(r, '중요') === 'O', excluded: cell(r, '제외') === 'O', done: cell(r, '완료') === 'O',
      note: String(r['노트'] ?? ''), seen: [],
      meanings: texts.map((t, i) => ({ text: t.trim(), srcs: ids(srcs[i]) })).filter(m => m.text),
    };
    if (cell(r, '동일단어')) w.alias = cell(r, '동일단어');
    syncSeen(w);
    db.words[k] = w;
    const a = cell(r, '단어→뜻'), b = cell(r, '뜻→단어');
    if (a) db.results.WA[k] = a === '정답';
    if (b) db.results.WB[k] = b === '정답';
  }

  try { localStorage.setItem(DB_KEY + '.backup', localStorage.getItem(DB_KEY) || ''); } catch (e) { /* 보관 실패해도 진행 */ }
  DB = normalizeDB(db);
  saveDB();
}

