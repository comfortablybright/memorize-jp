// ===== 단어 외우기 엔진 (WA: 일본단어 → 뜻 입력, WBC: 뜻 → 단어 캔버스, WBT: 뜻 → 단어 타자) =====

// 범위에 맞는 단어 목록 (한자 candidateKanji와 같은 범위 규칙, groups: 체크된 목록 id들)
function candidateWords({ mode, groups, onlyWrong, onlyImp, withExcl, withDup }) {
  return Object.keys(DB.words).filter(k => {
    const w = DB.words[k];
    if (w.alias) return false; // 같은 단어(별칭)는 외우기에 나오지 않음
    const first = firstSourceOf(w);
    if (!first) return false;
    if (!passCond(k, w, mode, { onlyWrong, onlyImp })) return false;
    if (w.excluded && !withExcl) return false;
    const inGroup = withDup ? w.seen.some(s => groups.includes(s)) : groups.includes(first.id);
    if (!inGroup) return false;
    return true;
  });
}

// ----- 정답 판정 -----
// 뜻: 괄호 부분은 무시, 컴마(,)·슬래시(/)로 나뉜 것 각각이 정답. 공백·~ 무시 (normWord는 db.js)
function meaningAnswers(m) {
  return m.replace(/\([^)]*\)|（[^）]*）/g, '').split(/[,\/]/).map(normWord).filter(Boolean);
}

function checkMeaning(input, meaning) {
  const a = normWord(input);
  return a !== '' && meaningAnswers(meaning).includes(a);
}

// 원형 비교: 공백만 무시
function checkBase(input, base) {
  const a = String(input).replace(/\s/g, '');
  return a !== '' && a === String(base).replace(/\s/g, '');
}

// ----- 공통 -----
// 단어 한 줄 표시 (원형, 일본어 폰트)
function wordLine(w, block = true) {
  return h(block ? 'div' : 'span', { className: block ? 'kj' : 'kj-inline' },
    h('span', { className: 'font-ja', lang: 'ja', textContent: w.base }));
}

function curWord() {
  return STUDY.queue[STUDY.idx];
}

function startWordStudy(mode, queue, review = false) {
  STUDY = { mode, queue, idx: 0, records: [], review };
  showWord();
}

function showWord() {
  const w = DB.words[curWord()];
  const prog = `${STUDY.idx + 1} / ${STUDY.queue.length}`;
  if (STUDY.mode === 'WA') {
    go('wordA');
    $('progWA').textContent = prog;
    $('wA-word').textContent = w.base;
    $('wA-hint').textContent = w.hint || '';
    $('exclWA').checked = !!w.excluded;
    $('impWA').checked = !!w.important;
    $('ansWA').value = '';
    $('ansWA').focus();
  } else if (STUDY.mode === 'WBC') {
    go('wordBC');
    $('progWBC').textContent = prog;
    $('wbc-mean').textContent = meaningOf(w);
    $('wbc-hint').textContent = w.hint || '';
    WPADS.word.clear();
    WPADS.read.clear();
    LAST_PAD = null;
    $('wbc-prompt').hidden = false;
    $('wbc-reveal').hidden = true;
  } else {
    go('wordBT');
    $('progWBT').textContent = prog;
    $('wbt-mean').textContent = meaningOf(w);
    $('wbt-hint').textContent = w.hint || '';
    $('exclWBT').checked = !!w.excluded;
    $('impWBT').checked = !!w.important;
    $('ansWBTWord').value = '';
    $('ansWBTWord').focus();
  }
}

// ----- 기록 / 종료 -----
function wordRecord(ok, input) {
  const k = curWord();
  STUDY.records.push({ kanji: k, ok, input });
  if (!STUDY.review) setResult(STUDY.mode, k, ok);
  STUDY.idx++;
  if (STUDY.idx >= STUDY.queue.length) return finishWordStudy();
  showWord();
}

function finishWordStudy() {
  const total = STUDY.records.length;
  const correct = STUDY.records.filter(r => r.ok).length;
  $('score').textContent = `정답 ${correct} / ${total}`;

  const ul = $('wrongList');
  ul.innerHTML = '';
  for (const r of STUDY.records.filter(r => !r.ok)) {
    const w = DB.words[r.kanji];
    const extra = [];
    if (r.input) extra.push(`내 답: ${r.input}`);
    if (w.note) extra.push(`노트: ${w.note}`);
    const tail = ` ${w.reading} · ${meaningOf(w)}` + (extra.length ? `  ·  ${extra.join('  ·  ')}` : '');
    ul.append(h('li', {}, wordLine(w, false), h('span', { textContent: tail })));
  }
  if (!ul.children.length) ul.append(h('li', { className: 'muted', textContent: '오답 없음' }));
  go('result');
}

function setWordExcluded(v) {
  DB.words[curWord()].excluded = v;
  saveDB();
}

function setWordImportant(v) {
  DB.words[curWord()].important = v;
  saveDB();
}

// ----- 모드 WA: 일본단어 → 뜻 (타자) -----
function submitWA() {
  const input = $('ansWA').value;
  const w = DB.words[curWord()];
  wordRecord(checkMeaning(input, meaningOf(w)), input);
}

// ----- 모드 WBT: 뜻 → 단어 (타자, 원형 + 독음 자동 판정) -----
function submitWBT() {
  const w = DB.words[curWord()];
  const input = $('ansWBTWord').value;
  wordRecord(checkBase(input, w.base), input);
}

// ----- 모드 WBC: 뜻 → 단어 (캔버스, 정오는 직접 판단) -----
const WPADS = {
  word: new Pad($('drawWBase')),
  read: new Pad($('drawWRead')),
};

function revealWBC() {
  const w = DB.words[curWord()];
  const dW = WPADS.word.hasInk() ? WPADS.word.dataURL() : null;
  const dR = WPADS.read.hasInk() ? WPADS.read.dataURL() : null;
  $('wbc-ansWord').textContent = w.base;
  $('wbc-ansRead').textContent = w.reading;
  $('wbc-ansMean').textContent = meaningOf(w);
  showDraw('wbc-myWord', 'wbc-noWord', dW);
  showDraw('wbc-myRead', 'wbc-noRead', dR);
  $('exclWBC').checked = !!w.excluded;
  $('impWBC').checked = !!w.important;
  $('wbc-prompt').hidden = true;
  $('wbc-reveal').hidden = false;
}

// ----- 이벤트 연결 -----
$('nextWA').onclick = submitWA;
$('ansWA').onkeydown = e => { if (e.key === 'Enter') submitWA(); };

$('nextWBT').onclick = submitWBT;
$('ansWBTWord').onkeydown = e => { if (e.key === 'Enter') submitWBT(); };

$('nextWBC').onclick = revealWBC;
$('markWBO').onclick = () => wordRecord(true, '');
$('markWBX').onclick = () => wordRecord(false, '');
$('undoWB').onclick = () => WPADS.word.undo();
$('clearWB').onclick = () => WPADS.word.clear();
$('undoWR').onclick = () => WPADS.read.undo();
$('clearWR').onclick = () => WPADS.read.clear();

$('exclWA').onchange = e => setWordExcluded(e.target.checked);
$('exclWBC').onchange = e => setWordExcluded(e.target.checked);
$('exclWBT').onchange = e => setWordExcluded(e.target.checked);
$('impWA').onchange = e => setWordImportant(e.target.checked);
$('impWBC').onchange = e => setWordImportant(e.target.checked);
$('impWBT').onchange = e => setWordImportant(e.target.checked);
