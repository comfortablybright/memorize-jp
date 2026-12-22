// ===== 외우기 엔진 (모드 A: 한자→훈음, 모드 B: 훈음→한자) =====
let STUDY = null;
let RESULT_LOCKED = true; // 최종 정오 화면 중요·제외 편집 잠금 (기본 잠금)

// 오답만·중요만: 둘 중 체크된 조건 가운데 하나라도 맞으면 포함 (OR). 둘 다 꺼져 있으면 제한 없음
function passCond(k, rec, mode, { onlyWrong, onlyImp }) {
  if (!onlyWrong && !onlyImp) return true;
  return (onlyWrong && DB.results[resKey(mode)][k] === false) || (onlyImp && !!rec.important);
}

// 범위에 맞는 한자 목록 (groups: 체크된 목록 id들)
// withExcl: true면 제외 체크된 한자도 포함
// withDup: false면 목록의 최초 출처인 한자만, true면 목록에 등장한 모든 한자 포함
function candidateKanji({ mode, groups, onlyWrong, onlyImp, withExcl, withDup }) {
  return Object.keys(DB.items).filter(k => {
    const it = DB.items[k];
    const first = firstSourceOf(it);
    if (!first) return false;
    if (!passCond(k, it, mode, { onlyWrong, onlyImp })) return false;
    if (it.excluded && !withExcl) return false;          // 제외 체크된 한자
    if (mode === 'B' && it.noKo) return false;           // 일본식만 있는 한자는 훈음→한자 제외
    const inGroup = withDup ? it.seen.some(s => groups.includes(s)) : groups.includes(first.id);
    if (!inGroup) return false;
    return true;
  });
}

// 훈음이 없으면(일본식만 있는 한자) 정답은 (없음)
function readingOf(it) {
  return it.reading || '(없음)';
}

// 모드 A 정답 판정: 공백·쉼표·슬래시·괄호 기호 무시 후 완전 일치 (다훈어는 나중에 처리)
// 괄호 기호만 빼도 되고 괄호 안 글자는 그대로 입력해야 함 (예: foo (bar) → foo bar, foo (bar) 정답 / foo 오답)
// 답이 괄호뿐이면 (없음) → 빈칸·없음·(없음) 모두 정답
function checkReading(input, reading) {
  const clean = s => s.replace(/[\s,\/()]/g, '');
  const outside = s => s.replace(/\([^)]*\)/g, '');
  const a = clean(input);
  return readingAnswers(reading).some(ans => clean(ans) === a || (a === '' && clean(outside(ans)) === ''));
}

// 다의어 정답 목록
// 컴마(,) = 서로 다른 훈음 덩어리 → 각각 정답 (예: 볼 견, 뵈올 현 → "볼 견", "뵈올 현")
// 슬래시(/) = 훈 또는 음이 여러 개, 공통 부분은 마지막 단어 (예: 과자/실과 과 → "과자 과", "실과 과")
function readingAnswers(reading) {
  const out = [];
  for (const chunk of reading.split(',')) {
    const c = chunk.trim();
    if (!c) continue;
    if (!c.includes('/')) { out.push(c); continue; }
    const parts = c.split('/').map(p => p.trim()).filter(Boolean);
    const lastWords = parts[parts.length - 1].split(/\s+/);
    const common = lastWords[lastWords.length - 1];
    parts.forEach((p, i) => {
      const hasCommon = p.split(/\s+/).length > 1;
      out.push(i === parts.length - 1 || hasCommon ? p : `${p} ${common}`);
    });
  }
  return out.length ? out : [reading];
}

// review: 오답만 외우기 모드 (정답을 맞춰도 오답 목록에서 지우지 않음)
function startStudy(mode, queue, review = false) {
  if (isWordMode(mode)) return startWordStudy(mode, queue, review);
  STUDY = { mode, queue, idx: 0, records: [], review };
  if (mode === 'A') showA();
  else showB();
}

function currentKanji() {
  return STUDY.queue[STUDY.idx];
}

function progressText() {
  return `${STUDY.idx + 1} / ${STUDY.queue.length}`;
}

// ----- 모드 A -----
function showA() {
  const it = DB.items[currentKanji()];
  go('studyA');
  $('progA').textContent = progressText();
  $('kA-ko').textContent = it.noKo ? '' : it.kanji;
  $('kA-koWrap').hidden = !!it.noKo;
  $('kA-ja').textContent = it.ja;
  $('kA-jaWrap').hidden = !it.noKo && !isDiff(it);
  $('ansA').value = '';
  $('exclA').checked = !!it.excluded;
  $('impA').checked = !!it.important;
  $('ansA').focus();
}

function submitA() {
  const input = $('ansA').value;
  const it = DB.items[currentKanji()];
  record(checkReading(input, readingOf(it)), input);
}

// ----- 펜 캔버스 (한 획 단위로 저장, pointer 이벤트로 마우스·터치 공용) -----
const PEN = 9;
let LAST_PAD = null; // 마지막으로 그린 캔버스 (Ctrl+Z 대상)

class Pad {
  constructor(el) {
    this.el = el;
    this.cx = el.getContext('2d');
    this.strokes = [];
    this.cur = null;

    el.addEventListener('pointerdown', e => {
      LAST_PAD = this;
      el.setPointerCapture(e.pointerId);
      const p = this.pos(e);
      this.cur = [p];
      this.strokes.push(this.cur);
      this.seg(p, p);
    });
    el.addEventListener('pointermove', e => {
      if (!this.cur) return;
      const prev = this.cur[this.cur.length - 1];
      const p = this.pos(e);
      this.cur.push(p);
      this.seg(prev, p);
    });
    const end = () => { this.cur = null; };
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);

    this.redraw();
  }

  pos(e) {
    const r = this.el.getBoundingClientRect();
    return [(e.clientX - r.left) * this.el.width / r.width,
            (e.clientY - r.top) * this.el.height / r.height];
  }

  seg(a, b) {
    const c = this.cx;
    c.beginPath();
    c.moveTo(a[0], a[1]);
    c.lineTo(b[0] + (a === b ? 0.01 : 0), b[1]); // 점 찍기용
    c.stroke();
  }

  redraw() {
    const c = this.cx;
    c.fillStyle = '#fff';
    c.fillRect(0, 0, this.el.width, this.el.height);
    c.strokeStyle = '#111';
    c.lineWidth = PEN;
    c.lineCap = 'round';
    c.lineJoin = 'round';
    for (const s of this.strokes) {
      if (s.length === 1) this.seg(s[0], s[0]);
      for (let i = 1; i < s.length; i++) this.seg(s[i - 1], s[i]);
    }
  }

  undo() {
    this.strokes.pop();
    this.redraw();
  }

  clear() {
    this.strokes = [];
    this.redraw();
  }

  hasInk() {
    return this.strokes.length > 0;
  }

  dataURL() {
    return this.el.toDataURL('image/png');
  }
}

const PADS = {
  ko: new Pad($('drawKo')),
  ja: new Pad($('drawJa')),
};

// Ctrl+Z: 마지막으로 그린 캔버스의 한 획 지우기 (모드 B 문제 화면에서만)
document.addEventListener('keydown', e => {
  if (!(e.ctrlKey || e.metaKey) || e.shiftKey || e.key.toLowerCase() !== 'z') return;
  const onDrawKanji = !$('studyB').hidden && !$('b-prompt').hidden;
  const onDrawWord = !$('wordBC').hidden && !$('wbc-prompt').hidden;
  if (!(onDrawKanji || onDrawWord) || !LAST_PAD) return;
  e.preventDefault();
  LAST_PAD.undo();
});

$('undoKo').onclick = () => PADS.ko.undo();
$('clearKo').onclick = () => PADS.ko.clear();
$('undoJa').onclick = () => PADS.ja.undo();
$('clearJa').onclick = () => PADS.ja.clear();

// ----- 모드 B -----
function showB() {
  go('studyB');
  $('progB').textContent = progressText();
  const itB = DB.items[currentKanji()];
  $('rB').textContent = readingOf(itB);
  $('radB').textContent = itB.radical ? `부수 ${itB.radical}` : '';
  PADS.ko.clear();
  PADS.ja.clear();
  LAST_PAD = null;
  $('b-prompt').hidden = false;
  $('b-reveal').hidden = true;
}

function showDraw(imgId, noId, url) {
  $(imgId).hidden = !url;
  if (url) $(imgId).src = url;
  $(noId).hidden = !!url;
}

function revealB() {
  const it = DB.items[currentKanji()];
  const dKo = PADS.ko.hasInk() ? PADS.ko.dataURL() : null;
  const dJa = PADS.ja.hasInk() ? PADS.ja.dataURL() : null;
  const same = !isDiff(it);
  // 한일이 같아도 두 캔버스에 모두 입력이 있으면 둘 다 보여줌
  const showBoth = !same || (!!dKo && !!dJa);

  $('ansB-reading').textContent = readingOf(it) + (it.radical ? `  ·  부수 ${it.radical}` : '');
  $('ansB-ko').textContent = it.kanji;
  $('ansB-ja').textContent = it.ja;
  $('rev-ja').hidden = !showBoth;
  $('rev-ko-label').textContent = showBoth ? '한국식' : '한국식 · 일본식';
  if (showBoth) {
    showDraw('myKo', 'noKo', dKo);
    showDraw('myJa', 'noJa', dJa);
  } else {
    showDraw('myKo', 'noKo', dKo || dJa);
  }
  $('exclB').checked = !!it.excluded;
  $('impB').checked = !!it.important;
  $('b-prompt').hidden = true;
  $('b-reveal').hidden = false;
}

// 문제 화면에서 바로 제외 체크/해제
function setExcludedNow(v) {
  DB.items[currentKanji()].excluded = v;
  saveDB();
}

// 문제 화면에서 바로 중요 체크/해제
function setImportantNow(v) {
  DB.items[currentKanji()].important = v;
  saveDB();
}

function saveNote(kanji, text) {
  recOf(kanji).note = text;
  saveDB();
}

// ----- 공통 기록 / 종료 -----
function record(ok, input) {
  if (isWordMode(STUDY.mode)) return wordRecord(ok, input);
  const k = currentKanji();
  STUDY.records.push({ kanji: k, ok, input });
  if (!STUDY.review) setResult(STUDY.mode, k, ok);
  STUDY.idx++;
  if (STUDY.idx >= STUDY.queue.length) return finishStudy();
  if (STUDY.mode === 'A') showA();
  else showB();
}

function finishStudy() {
  if (isWordMode(STUDY.mode)) return finishWordStudy();
  renderResult();
  go('result');
}

// 최종 정오 화면 (한자·단어 공통): 오답은 목록 항목과 같은 모양 + 내 답, 정답 목록은 접어서 표시
// 항목에서 바로 힌트·노트·수정·중요/제외 가능 (바뀌면 이 화면을 다시 그림)
function renderResult() {
  INLINE = null;
  const word = isWordMode(STUDY.mode);
  const src = word ? DB.words : DB.items;
  const kind = word ? 'w' : 'k';
  const correct = STUDY.records.filter(r => r.ok).length;
  $('score').textContent = `정답 ${correct} / ${STUDY.records.length}`;
  const build = (ok, boxId) => {
    const box = $(boxId);
    box.innerHTML = '';
    const recs = STUDY.records.filter(r => r.ok === ok);
    if (!recs.length) box.append(h('p', { className: 'muted', textContent: ok ? '정답 없음' : '오답 없음' }));
    for (const r of recs) {
      const item = listItem(kind, r.kanji, src[r.kanji], renderResult, RESULT_LOCKED);
      if (!ok && r.input && EDIT_ITEM !== kind + ':' + r.kanji) item.append(h('div', { className: 'muted', textContent: `내 답: ${r.input}` }));
      box.append(item);
    }
  };
  build(false, 'wrongList');
  build(true, 'rightList');
  // 편집 잠금 토글 (오답 목록 오른쪽, 접힌 정답 목록도 같이 바뀜)
  const lockBtn = $('resLock');
  lockBtn.textContent = RESULT_LOCKED ? '중요·제외 편집' : '편집 잠금';
  lockBtn.onclick = () => { RESULT_LOCKED = !RESULT_LOCKED; renderResult(); };
}
