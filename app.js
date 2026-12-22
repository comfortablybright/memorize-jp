// 히라가나 독음 칸에 한자가 든 단어 목록을 팝업으로 (임포트는 그대로 함)
function warnKanjiReading(parsed) {
  if (!parsed.kanjiRead || !parsed.kanjiRead.length) return;
  alert(`히라가나 독음에 한자가 들어 있는 단어 ${parsed.kanjiRead.length}개 (그대로 임포트됨):\n` +
    parsed.kanjiRead.map(r => `${r.row}행 ${r.base} (독음: ${r.reading})`).join('\n'));
}

// 엑셀 경고 목록 문구 (건너뛴 행)
function warningText(ws) {
  if (!ws.length) return '';
  return `\n\n⚠ 경고 ${ws.length}건 (건너뜀)\n` + ws.join('\n');
}

// ===== 화면 전환 =====
let SETUP = { mode: 'A' };
const FOLD_OPEN = {}; // 폴더 상자 접힘 상태 (키: 폴더 id 또는 'none')

const RENDER = {
  home: renderHome,
  sources: () => { resetUpload(); renderSources(); showSrcTab('up'); },
};

// 관리: 오버레이로 띄우고 (페이지는 그대로), 제목줄이나 흐린 바깥을 누르면 닫음
function openManage() {
  resetUpload();
  renderSources();
  showSrcTab('up');
  $('manage').style.top = `${document.querySelector('.top').getBoundingClientRect().bottom}px`; // 흐림은 구분선 아래 전체
  $('manage').hidden = false;
}
// 관리 화면에서 목록이 바뀌면 메인으로 돌아감 (saveDB에서 호출)
function onDataChanged() {
  if (!$('manage').hidden) goMainBehind();
}
// 관리 오버레이는 그대로 두고 뒤쪽만 메인(기본 선택 화면)으로
function goMainBehind() {
  HOME_KIND = null; HOME_VIEW = null; HOME_MODE = null;
  go('home');
}
function closeManage() {
  $('manage').hidden = true;
  closePopup();
}
$('manage').onclick = e => { if (e.target === $('manage')) closeManage(); };

function go(name) {
  if (name === 'sources') { openManage(); return; }
  if (name === 'list' || name === 'wordlist') { HOME_VIEW = 'list'; HOME_KIND = name === 'list' ? 'k' : 'w'; name = 'home'; }
  document.querySelectorAll('.screen').forEach(s => { s.hidden = s.id !== name; });
  if (name !== 'list') { $('search').value = ''; $('searchX').hidden = true; } // 목록 화면을 나가면 검색어 지우기
  if (name !== 'wordlist') { $('wsearch').value = ''; $('wsearchX').hidden = true; }
  window.scrollTo(0, 0);
  if (RENDER[name]) RENDER[name]();
}

// 현황: 한자(A·B 모드), 단어(WA·WBC·WBT 모드)의 정답·오답은 각 모드 최근 결과 개수의 합
function summaryText() {
  const cnt = (modes, v) => modes.reduce((n, m) => n + Object.values(DB.results[m]).filter(x => x === v).length, 0);
  const line = (label, total, modes) =>
    `${label} ${total}개 / 정답 ${cnt(modes, true)}개 / 오답 ${cnt(modes, false)}개`;
  return line('한자', Object.keys(DB.items).length, ['A', 'B']) + '\n' +
    line('단어', Object.keys(DB.words).length, WORD_MODES);
}

// 외우기·목록 화면 상태 (처음엔 아무것도 선택 안 함)
let HOME_KIND = null; // 한자 · 단어
let HOME_MODE = null;   // 고른 모드 (A·B·WA·WB), 없으면 설정 숨김
let HOME_VIEW = null; // 외우기 · 목록 (처음엔 선택 안 함)
function renderHome() {
  $('summary').textContent = summaryText();
  for (const r of document.querySelectorAll('input[name=homeKind]')) r.checked = r.value === HOME_KIND;
  for (const r of document.querySelectorAll('input[name=homeView]')) r.checked = r.value === HOME_VIEW;
  const study = HOME_VIEW === 'study';
  const listOn = HOME_VIEW === 'list';
  $('studyPart').hidden = !(study && HOME_KIND);
  $('list').hidden = !(listOn && HOME_KIND === 'k');
  $('wordlist').hidden = !(listOn && HOME_KIND === 'w');
  if (listOn && HOME_KIND) (HOME_KIND === 'w' ? renderWordList : renderList)();
  if (!study || !HOME_KIND) return;
  $('modeK').hidden = HOME_KIND !== 'k';
  $('modeW').hidden = HOME_KIND !== 'w';
  $('sub-field').hidden = HOME_MODE !== 'WB';
  for (const r of document.querySelectorAll('input[name=homeMode]')) r.checked = r.value === HOME_MODE;
  $('setup').hidden = !HOME_MODE;
  if (HOME_MODE) renderSetup();
}

// 한국식·일본식 표시: 다르면 나란히 "한 / 일" (각각 KR·JP 폰트), 같거나 일본식만 있으면 하나만
function kanjiLine(it, block = true) {
  const parts = [];
  const sp = (cls, text, lang = '') => h('span', { className: cls, lang, textContent: text });
  if (!it.noKo) parts.push(sp('font-ko', it.kanji, 'ko'));
  if (it.noKo || isDiff(it)) {
    if (parts.length) parts.push(sp('kj-sep', ' / '));
    parts.push(sp('font-ja', it.ja, 'ja'));
  }
  return h(block ? 'div' : 'span', { className: block ? 'kj' : 'kj-inline' }, ...parts);
}

// ===== 설정 화면 =====
// cat: 'A' | 'B' | 'WA' 또는 'WB'(뜻 → 단어: 설정의 방식에 따라 캔버스 WBC / 타자 WBT)
function openSetup(cat) {
  const isCat = cat === 'WB';
  const mode = isCat ? document.querySelector('input[name=wsub]:checked').value : cat;
  SETUP = { mode };

  $('only-wrong').checked = false;
  $('only-wrong').disabled = false;
  $('only-imp').checked = false;
  $('only-imp').disabled = false;
  $('all-count').checked = false;
  $('count').value = $('count').dataset.typed || 10;
  $('with-excl').checked = false;
  $('with-dup').checked = false;
  $('epList').innerHTML = ''; // 모드 설정을 새로 열면 목록 선택은 처음 상태부터
  HOME_MODE = cat;
  HOME_KIND = ['WA', 'WB'].includes(cat) ? 'w' : 'k';
  HOME_VIEW = 'study';
  go('home');
}

// 출처(날짜 · 목록)별 그룹 (출처마다 그 출처에 나온 한자 수)
function groupList() {
  const withExcl = $('with-excl').checked;
  const withDup = $('with-dup').checked;
  const out = [];
  for (const s of DB.sources.slice().sort(cmpSource)) {
    const count = Object.values(itemsOf(SETUP.mode))
      .filter(it => (withDup ? it.seen.includes(s.id) : firstSourceOf(it)?.id === s.id)
        && (withExcl || !it.excluded)).length;
    if (count) out.push({ key: s.id, label: `${s.date} · ${s.episode || '(제목 없음)'}`, count, folder: s.folder || '' });
  }
  return out;
}

function currentFilter() {
  // value가 있는 체크박스만 목록 (폴더 체크박스는 value 없음)
  const groups = [...document.querySelectorAll('#groups input[value]:checked')].map(i => i.value);
  return {
    mode: SETUP.mode,
    groups,
    onlyWrong: $('only-wrong').checked,
    onlyImp: $('only-imp').checked,
    withExcl: $('with-excl').checked,
    withDup: $('with-dup').checked,
  };
}

// 대상 후보 (한자 · 단어 모드에 따라)
function candidates(f) {
  return isWordMode(f.mode) ? candidateWords(f) : candidateKanji(f);
}

// 문제 수 전체를 체크하면 대상 개수로 맞추고 입력칸을 잠금
function updateAvail() {
  const n = candidates(currentFilter()).length;
  const all = $('all-count').checked;
  const c = $('count');
  // 직접 정한 문제 수(typed)는 그대로 두고, 화면에는 대상 개수 이하로만 보여 줌 (전체 해제하면 복귀)
  const typed = Math.max(1, parseInt(c.dataset.typed, 10) || 10);
  c.value = all ? n : Math.min(typed, n);
  c.disabled = all;
  $('cntDec').disabled = all;
  $('cntInc').disabled = all;
  $('avail').textContent = `/ ${n}`;
  renderEpBox();
}

// − / + 로 문제 수 조절 (5씩)
function stepCount(d) {
  const c = $('count');
  c.value = Math.max(1, (parseInt(c.value, 10) || 0) + d);
  c.dataset.typed = c.value;
  updateAvail();
}

// 설정 초기화: 범위·방식·조건·문제 수를 기본값으로
function resetSetup() {
  document.querySelector('input[name=wsub][value=WBC]').checked = true;
  if (!$('sub-field').hidden) SETUP.mode = 'WBC';
  $('only-wrong').checked = false;
  $('only-wrong').disabled = false;
  $('only-imp').checked = false;
  $('only-imp').disabled = false;
  $('with-excl').checked = false;
  $('with-dup').checked = false;
  $('all-count').checked = false;
  $('count').dataset.typed = '10';
  $('count').value = 10;
  $('epList').innerHTML = '';
  renderSetup();
}

// 폴더 체크박스 상태를 자식 목록 상태에 맞춤
function syncFolderBoxes() {
  document.querySelectorAll('#groups input[data-folder]').forEach(f => {
    f.checked = f.kids.every(c => c.checked);
  });
}

let EP_OPEN = false; // 범위 목록 펼침 상태
// 범위 상자: 선택된 목록 이름만 따로 보여 주고, 목록 체크 박스는 접었다 펼침
function renderEpBox() {
  const names = [...$('epList').querySelectorAll('input[value]:checked')]
    .map(c => c.closest('.ep-row')?.querySelector('.ep-name')?.textContent || '');
  const sel = $('epSel');
  sel.textContent = names.length ? names.join('\n') : '선택된 목록이 없습니다';
  sel.classList.toggle('empty', !names.length);
  $('epList').hidden = !EP_OPEN;
  $('epToggle').textContent = EP_OPEN ? '▴' : '▾';
}
$('epToggle').onclick = () => { EP_OPEN = !EP_OPEN; renderEpBox(); };

function renderSetup() {
  const box = $('epList');
  // 다시 그릴 때 사용자가 고른 목록 체크 상태를 유지 (새로 나타난 목록만 체크)
  const prev = new Map([...box.querySelectorAll('input')].map(c => [c.value, c.checked]));
  box.innerHTML = '';
  {
    // 폴더 블록 (관리 화면과 같은 모양). 폴더 체크 = 그 폴더 목록 전체 선택/해제, 머리줄을 누르면 접기/펼치기
    const list = groupList();
    const latestKey = list.length ? list[list.length - 1].key : null; // 가장 최신 목록 1개만 기본 선택
    const blocks = [...DB.folders.map(f => ({ id: f.id, name: f.name })), { id: '', name: '폴더 미지정' }];
    for (const fo of blocks) {
      const kids = list.filter(g => g.folder === fo.id);
      if (!kids.length) continue;
      const fkey = fo.id || 'none';
      const open = FOLD_OPEN[fkey] !== false;
      const kidBoxes = kids.map(g => h('input', {
        type: 'checkbox',
        value: g.key,
        checked: prev.has(g.key) ? prev.get(g.key) : g.key === latestKey,
        onchange: () => { syncFolderBoxes(); updateAvail(); },
      }));
      const sum = kids.reduce((a, g) => a + g.count, 0);
      const fbox = h('input', {
        type: 'checkbox',
        checked: kidBoxes.every(c => c.checked),
        onchange: e => { kidBoxes.forEach(c => { c.checked = e.target.checked; }); updateAvail(); },
      });
      fbox.dataset.folder = fkey;
      fbox.kids = kidBoxes;
      const list2 = h('div', { className: 'fold-list' });
      kids.forEach((g, i) => list2.append(h('label', { className: 'ep-row' },
        kidBoxes[i],
        h('span', { className: 'ep-name', textContent: g.label }),
        h('span', { className: 'badge', textContent: `${g.count}개` }))));
      list2.hidden = !open;
      box.append(h('div', { className: 'fold-block' },
        h('div', { className: 'fold-head' },
          fbox,
          foldName(open, fo.name, () => { FOLD_OPEN[fkey] = !open; renderSetup(); }),
          h('span', { className: 'muted', textContent: `${sum}개` })),
        list2));
    }
  }
  updateAvail();
}

function startFromSetup() {
  const f = currentFilter();
  const cand = candidates(f);
  if (!cand.length) return alert('조건에 맞는 한자·단어가 없습니다.');
  const count = $('all-count').checked ? cand.length : Math.min(cand.length, Math.max(1, parseInt($('count').value, 10) || 1));
  startStudy(f.mode, shuffle(cand).slice(0, count), f.onlyWrong);
}

// ===== 틀린 한자 보기 (모드별) =====
// 말풍선으로 열린 노트 (한자 키), 한 번에 하나만
// ===== 목록 · 노트 (한자 / 단어 공통 항목 모양) =====
let OPEN_LIST = null;   // 노트 입력이 열린 항목 id ('k:키' 또는 'w:키')
let HINT_EDIT = null;   // 힌트 수정 중인 항목 id
let EDIT_ITEM = null;   // 표제어·뜻·독음 수정 중인 항목 id
let MODAL = null;       // 정보 창

// 정보 창 (rows: [[이름, 값], ...], 나중에 항목을 더 넣을 수 있음)
function showInfo(title, rows) {
  closeInfo();
  const bg = h('div', { className: 'modal-bg', onclick: e => { if (e.target === bg) closeInfo(); } },
    h('div', { className: 'modal-box' },
      h('button', { className: 'modal-x', textContent: '×', title: '닫기', onclick: closeInfo }),
      h('div', { className: 'modal-title', textContent: title }),
      h('dl', { className: 'info-list' }, ...rows.flatMap(([k, v]) => [
        h('dt', { textContent: k }), h('dd', { textContent: v }),
      ]))));
  document.body.append(bg);
  MODAL = bg;
}
function closeInfo() {
  if (MODAL) { MODAL.remove(); MODAL = null; }
}

// 같은 단어 지정 칸 (단어 수정 창): 검색어를 칠 때마다 최대 5개 드롭다운, 고르면 바로 지정
function aliasEditor(k, it) {
  const now = h('div', { className: 'alias-now' });
  const hits = h('div', { className: 'alias-hits' });
  const inp = h('input', { placeholder: '단어 · 읽기 · 뜻 검색' });
  const showNow = () => {
    const root = it.alias && DB.words[it.alias];
    now.replaceChildren(
      h('span', { className: 'muted', textContent: '동일 단어:' }),
      h('span', { textContent: root ? `${root.base} (${root.reading || '-'})` : '없음' }),
      ...(root ? [h('button', { type: 'button', className: 'ghost', textContent: '해제', onclick: () => { clearAlias(k); showNow(); } })] : []));
  };
  const pick = target => {
    if (!setAlias(k, target)) return alert('같은 단어로 지정할 수 없습니다. (자기 자신이나 그 별칭)');
    inp.value = '';
    hits.replaceChildren();
    showNow();
  };
  inp.oninput = () => {
    const q = inp.value.trim();
    hits.replaceChildren();
    if (!q) return;
    const found = Object.keys(DB.words).filter(o => {
      if (o === k) return false;
      const x = DB.words[o];
      return [x.base, x.reading || '', meaningOf(x)].some(v => v.includes(q));
    }).slice(0, 5);
    if (!found.length) hits.append(h('p', { className: 'muted', textContent: '검색 결과가 없습니다.' }));
    for (const o of found) {
      const x = DB.words[o];
      hits.append(h('button', { type: 'button', className: 'alias-hit', onclick: () => pick(o) },
        h('b', { textContent: x.base }), ` (${x.reading || '-'}) `, h('span', { className: 'muted', textContent: meaningOf(x) })));
    }
  };
  showNow();
  return h('div', { className: 'alias-box' },
    h('label', { className: 'fld' }, h('span', { textContent: '동일 단어 지정' }), inp),
    now, hits);
}

// 표제어·독음·뜻 (단어) / 한국식·일본식·훈음 (한자) 직접 수정
// 버튼 없이, 다른 곳을 누르면 자동 저장하고 닫힘. 필수 칸이 비어 있으면 저장하지 않고 닫힘
// 오답 해제: 두 모드(한자 A·B / 단어 WA·WB)의 오답 기록을 모두 지움. 오답이 아니면 비활성화
function wrongReleaseBtn(kind, k) {
  const modes = kind === 'w' ? ['WA', 'WB'] : ['A', 'B'];
  const btn = h('button', { type: 'button', className: 'ghost-btn wrong-rel', textContent: '오답 해제' });
  const sync = () => { btn.disabled = !isWrongFor(kind, k, 'all'); };
  btn.onclick = () => {
    if (!confirm('오답에서 해제하시겠습니까?')) return;
    for (const m of modes) if (DB.results[m][k] === false) delete DB.results[m][k];
    saveDB();
    sync();
  };
  sync();
  return btn;
}

function editForm(kind, k, it, rerender) {
  const word = kind === 'w';
  const fields = [];
  let check;   // 저장 가능하면 it 에 반영하고 true
  let extra = [];
  if (word) {
    const bIn = h('input', { value: it.base });
    const rIn = h('input', { value: it.reading || '' });
    const mIn = h('input', { value: meaningOf(it) });
    fields.push(['표제어', bIn], ['독음', rIn], ['뜻 (쉼표로 구분)', mIn]);
    extra = [aliasEditor(k, it)];
    check = () => {
      const base = bIn.value.trim();
      const reading = rIn.value.trim();
      const texts = mIn.value.split(',').map(t => t.trim()).filter(Boolean);
      if (!base || !reading || !texts.length) return false;
      const oldSeen = it.seen.slice();
      it.meanings = texts.map(t => {
        const old = it.meanings.find(m => normWord(m.text) === normWord(t));
        return { text: t, srcs: old ? old.srcs.slice() : [] };
      });
      // 수정 때 빠진 출처는 첫 뜻에 붙여 둠 (출처가 사라지면 최초 정보와 외우기 대상이 빠짐)
      const kept = new Set(it.meanings.flatMap(m => m.srcs));
      const lost = oldSeen.filter(s => !kept.has(s));
      if (lost.length) it.meanings[0].srcs.push(...lost);
      syncSeen(it);
      it.base = base;
      it.reading = reading;
      return true;
    };
  } else {
    const koIn = h('input', { value: it.noKo ? '' : it.kanji });
    const jaIn = h('input', { value: it.ja || '' });
    const rIn = h('input', { value: it.reading || '' });
    fields.push(['한국식', koIn], ['일본식', jaIn], ['훈음', rIn]);
    check = () => {
      const ko = koIn.value.trim();
      const ja = jaIn.value.trim();
      if (!ko && !ja) return false;
      it.noKo = !ko;
      if (ko) it.kanji = ko;
      it.ja = ja || ko;
      it.diff = !!ko && !!ja && ja !== ko;
      it.reading = rIn.value.trim();
      return true;
    };
  }
  // 노트 · 힌트(한자는 부수 칸) · 중요 · 제외 도 같이 수정
  const hintField = word ? 'hint' : 'radical';
  const noteIn = h('textarea', { rows: 2, placeholder: '노트' });
  noteIn.value = it.note || '';
  const hintIn = h('input', { value: it[hintField] || '' });
  const impIn = h('input', { type: 'checkbox', checked: !!it.important });
  const exIn = h('input', { type: 'checkbox', checked: !!it.excluded });
  fields.push(['노트', noteIn], ['힌트', hintIn]);
  const checkAll = () => {
    if (!check()) return false;   // 필수값이 비면 아무것도 저장하지 않음
    it.note = noteIn.value.trim();
    it[hintField] = hintIn.value.trim();
    if (word) setWordFlags(k, { important: impIn.checked, excluded: exIn.checked });
    else { it.important = impIn.checked; it.excluded = exIn.checked; }
    return true;
  };
  const form = h('div', { className: 'item edit-form' },
    ...fields.map(([label, input]) => h('label', { className: 'fld' }, h('span', { textContent: label }), input)),
    ...extra,
    h('div', { className: 'edit-chks' },
      wrongReleaseBtn(kind, k),
      h('label', { className: 'excl' }, impIn, ' 중요'),
      h('label', { className: 'excl' }, exIn, ' 제외')),
    h('div', { className: 'actions' },
      h('button', { textContent: '취소', onclick: () => { INLINE = null; EDIT_ITEM = null; rerender(); } }),
      h('button', { textContent: '저장', className: 'primary', onclick: () => finish() })));
  // 저장 버튼 · 바깥 클릭 모두 같은 저장 처리 (필수값 비면 저장 안 하고 닫힘)
  const finish = inlineEdit(form, () => {
    if (checkAll()) saveDB();
    EDIT_ITEM = null;
    rerender();
  });
  return form;
}

// 오답 기준: 한자 = A(한자→훈음) / B(훈음→한자), 단어 = WA(단어→뜻) / WB(뜻→단어). 'all' 은 둘 중 하나라도 틀린 것
const WRONG_SRC = {
  k: { all: ['A', 'B'], A: ['A'], B: ['B'] },
  w: { all: ['WA', 'WB'], WA: ['WA'], WB: ['WB'] },
};
function isWrongFor(kind, k, sel) {
  return WRONG_SRC[kind][sel].some(m => DB.results[m][k] === false);
}

// 항목 삭제 (경고 후, 노트·힌트·정답/오답 기록 모두 삭제)
function deleteListItem(kind, k, it) {
  const word = kind === 'w';
  const label = word ? `${it.base} (${meaningOf(it)})` : `${it.kanji || it.ja} (${it.ja || ''})`;
  if (!confirm(`'${label}'을(를) 삭제할까요?\n\n노트, 힌트, 정답·오답 기록이 모두 지워지며 되돌릴 수 없습니다.`)) return;
  for (const m of (word ? ['WA', 'WB'] : ['A', 'B'])) delete DB.results[m][k];
  if (word) delete DB.words[k]; else delete DB.items[k];
  if (OPEN_LIST === kind + ':' + k) OPEN_LIST = null;
  saveDB();
  (word ? renderWordList : renderList)();
}

// 목록 필터 결과 (화면 목록과 엑셀 내보내기가 같이 씀). word: 단어 목록 여부
function listKeys(word) {
  const pre = word ? 'w' : '';
  const q = $(word ? 'wsearch' : 'search').value.trim();
  const impOnly = $(pre + 'listImp').checked;
  const exclOnly = $(pre + 'listExcl').checked;
  const wrongOnly = $(pre + 'listWrong').checked;
  const wrongSel = $(pre + 'listWrongMode').value;
  const src = word ? DB.words : DB.items;
  const kind = word ? 'w' : 'k';
  const keys0 = Object.keys(src).filter(k => {
    const it = src[k];
    if (!it.seen.some(id => !LIST_OFF[kind].has(id))) return false; // 범위에서 해제한 목록만 있는 항목은 숨김
    // 체크한 조건끼리는 or (하나라도 맞으면 표시). 아무것도 안 체크하면 전체
    const checks = [];
    if (wrongOnly) checks.push(isWrongFor(kind, k, wrongSel));
    if (impOnly) checks.push(!!it.important);
    if (exclOnly) checks.push(!!it.excluded);
    if (checks.length && !checks.some(Boolean)) return false;
    if (!q) return true;
    const texts = word ? [it.base, it.reading, meaningOf(it)] : [it.kanji, it.ja, it.reading];
    return texts.some(v => v.includes(q));
  });
  return sortKeys(keys0, word);
}

// ===== 목록 정렬 (화면·목록 다운로드 공통). 기본은 최초 등장순 =====
const SORT_STATE = { k: { by: 'first', dir: 'asc' }, w: { by: 'first', dir: 'asc' } };
// 단어 목록 '동일 단어만' 보기 (메뉴에서 켜고 끔). 켜져 있으면 필터 뒤 동일 단어 그룹만 남김
let WALIAS = false;
function sortKeys(keys, word) {
  const st = SORT_STATE[word ? 'w' : 'k'];
  if (word && WALIAS) return aliasGroupKeys(keys, st.dir === 'desc');
  const src = word ? DB.words : DB.items;
  const dir = st.dir === 'desc' ? -1 : 1;
  const valueOf = k => {
    const it = src[k];
    if (st.by === 'first') return firstSourceOf(it) || null;   // 최초 등장 출처
    if (st.by === 'kun') return readingOf(it);                   // 훈 가나다순: 한국어 훈음
    if (st.by === 'on') return it.ja || '';                      // 음 가나다순: 일본어 음
    return it.reading || '';                                     // 독음순: 히라가나
  };
  const cmp = (a, b) => {
    if (st.by === 'first') return cmpSource(a, b);
    if (st.by === 'kun') return a.localeCompare(b, 'ko');
    if (st.by === 'on') return a.localeCompare(b, 'ja');
    return a < b ? -1 : a > b ? 1 : 0;
  };
  return keys
    .map(k => ({ k, v: valueOf(k) }))
    .sort((x, y) => {
      if (x.v == null || y.v == null) return (x.v == null) - (y.v == null); // 출처 없는 항목은 끝으로
      return dir * cmp(x.v, y.v);
    })
    .map(o => o.k);
}

// 정렬 칸 화면 동기화
function syncSort(word) {
  const pre = word ? 'wlist' : 'list';
  const st = SORT_STATE[word ? 'w' : 'k'];
  $(pre + 'Sort').value = st.by;
  $(pre + 'Dir').textContent = st.dir === 'desc' ? '↓' : '↑';
}
function exportList(word) {
  const keys = listKeys(word);
  if (!keys.length) return alert('내보낼 항목이 없습니다.');
  exportItems(word, keys);
}

// 목록 체크박스 잠금 (한자·단어 목록 공통, 기본 잠금)
let LOCKED = (() => { try { return localStorage.getItem('kanjiApp.lock') !== '0'; } catch (e) { return true; } })();
function setLock(v) {
  LOCKED = v;
  try { localStorage.setItem('kanjiApp.lock', v ? '1' : '0'); } catch (e) { /* 저장 실패해도 동작은 그대로 */ }
  renderList();
  renderWordList();
}

// 단어 목록 머리: 표제어 바로 오른쪽에 히라가나 독음
function wordHead(w) {
  return h('div', { className: 'kj' },
    h('span', { className: 'font-ja', lang: 'ja', textContent: w.base }),
    h('span', { className: 'read-inline', lang: 'ja', textContent: w.reading && w.reading !== w.base ? w.reading : '' }));
}

// 동일 단어만 (단어 목록 정렬): 같은 대표로 묶인 단어만 골라, 묶음끼리 붙여서 보여 줌
// 묶음 안은 대표 먼저, 그 다음 별칭(추가순). 묶음 순서는 묶음의 가장 이른 출처 기준 (desc면 반대)
function aliasGroupKeys(keys, desc) {
  const groups = new Map();
  for (const k of keys) {
    const r = DB.words[k].alias || k;   // 별칭은 대표를 가리킴, 대표는 자기 자신
    if (!groups.has(r)) groups.set(r, []);
    groups.get(r).push(k);
  }
  const first = k => firstSourceOf(DB.words[k]);
  const list = [...groups.entries()].filter(([, g]) => g.length >= 2).map(([r, g]) => {
    const members = g.slice().sort((a, b) => {
      if (a === r) return -1;
      if (b === r) return 1;
      const fa = first(a), fb = first(b);
      if (!fa || !fb) return (!fa) - (!fb);
      return cmpSource(fa, fb);
    });
    const earliest = members.map(first).filter(Boolean).sort(cmpSource)[0] || null;
    return { members, earliest };
  });
  list.sort((x, y) => {
    if (!x.earliest || !y.earliest) return (!x.earliest) - (!y.earliest);
    return (desc ? -1 : 1) * cmpSource(x.earliest, y.earliest);
  });
  return list.flatMap(g => g.members);
}

// 동일 단어 표시 줄 (동일 단어만 보기에서만): 별칭은 대표를, 대표는 별칭 개수를 보여 줌
function aliasTag(k, it) {
  if (it.alias) {
    const root = DB.words[it.alias];
    return h('div', { className: 'muted alias-tag', textContent: `↳ 동일 단어: ${root ? root.base : it.alias}` });
  }
  const n = Object.values(DB.words).filter(o => o.alias === k).length;
  return h('div', { className: 'muted alias-tag', textContent: `동일 단어 대표 · 별칭 ${n}개` });
}

// 목록 항목: 훈음/뜻·표제어를 누르면 노트, ⋯ 메뉴에서 노트·힌트·정보·수정·삭제
function listItem(kind, k, it, again, locked = LOCKED) {
  const word = kind === 'w';
  const id = kind + ':' + k;
  const field = word ? 'hint' : 'radical';
  const rerender = again || (word ? renderWordList : renderList);
  const open = OPEN_LIST === id;
  const hinting = HINT_EDIT === id;
  const cur = it[field] || '';

  if (EDIT_ITEM === id) return editForm(kind, k, it, rerender);

  const toggleNote = () => { OPEN_LIST = open ? null : id; rerender(); };
  const f = firstSourceOf(it);
  const flags = [];
  if (isWrongFor(kind, k, 'all')) flags.push(h('span', { className: 'badge', textContent: '오답' }));

  const wrap = h('div', { className: 'item' });
  wrap.append(h('div', { className: 'item-head' },
    h('div', { className: 'tap', title: '눌러서 노트 입력', onclick: toggleNote },
      word ? wordHead(it) : kanjiLine(it)),
    h('div', { style: 'display:flex;gap:10px;align-items:center' },
      ...flags,
      // 편집 잠금 중: 체크박스 대신 켜진 상태를 pill로만 표시
      ...(locked
        ? [it.important && h('span', { className: 'badge pill-imp', textContent: '중요' }), it.excluded && h('span', { className: 'badge pill-ex', textContent: '제외' })].filter(Boolean)
        : [
          h('label', { className: 'excl' },
            h('input', { type: 'checkbox', checked: !!it.important, onchange: e => { if (word) setWordFlags(k, { important: e.target.checked }); else it.important = e.target.checked; saveDB(); } }),
            ' 중요'),
          h('label', { className: 'excl' },
            h('input', { type: 'checkbox', checked: !!it.excluded, onchange: e => { if (word) setWordFlags(k, { excluded: e.target.checked }); else it.excluded = e.target.checked; saveDB(); } }),
            ' 제외'),
        ]),
      menuBtn([
        { label: '노트 입력', run: () => { OPEN_LIST = id; } },
        { label: '힌트 입력', run: () => { HINT_EDIT = id; } },
        {
          label: '정보',
          run: () => showInfo(word ? it.base : (it.kanji || it.ja), word
            ? [['최초', f ? `${f.date} ${f.episode}` : '없음'], ['품사', it.pos || '-'], ['빈도', `${it.seen.length}회`]]
            : [['최초', f ? `${f.date} ${f.episode}` : '없음'], ['빈도', `${it.seen.length}회`]]),
        },
        { label: '수정', run: () => { EDIT_ITEM = id; OPEN_LIST = null; } },
        { label: '삭제', danger: true, run: () => deleteListItem(kind, k, it) },
      ], rerender))));

  if (word && (WALIAS || it.alias)) wrap.append(aliasTag(k, it)); // 지정한 쪽(별칭)은 항상 표시, 동일 단어만 보기에서는 대표도 표시
  const readLine = word ? meaningOf(it) : readingOf(it);
  const tap = h('div', { className: 'tap', textContent: readLine, onclick: toggleNote });
  if (hinting) {
    const inp = h('input', { value: cur, placeholder: '힌트', className: 'hint-in' });
    const finish = inlineEdit(inp, () => { it[field] = inp.value.trim(); saveDB(); HINT_EDIT = null; rerender(); });
    inp.onkeydown = e => { if (e.key === 'Enter') finish(); };
    wrap.append(h('div', { className: 'read-row' }, tap, inp));
  } else {
    wrap.append(h('div', { className: 'read-row' }, tap,
      ...(cur ? [h('span', { className: 'muted read-hint', textContent: cur })] : [])));
  }

  if (open) {
    wrap.append(h('div', { className: 'bubble' },
      h('textarea', { rows: 2, value: it.note || '', placeholder: '노트', oninput: e => saveNote(k, e.target.value) })));
  } else if (it.note) {
    wrap.append(h('div', { className: 'muted', textContent: it.note }));
  }
  return wrap;
}

// 오답 드롭다운: 항상 보이고, 오답을 체크해야 쓸 수 있음 (해제하면 전체로 초기화)
function setWrongSel(selId, chkId) {
  const on = $(chkId).checked;
  if (!on) $(selId).value = 'all';
  $(selId).disabled = !on;
}

// 목록 화면 그리기 (한자·단어 공통, 중요 · 제외 · 오답 필터). word: 단어 목록 여부
function renderListFor(word) {
  const pre = word ? 'w' : '';
  INLINE = null;
  const q = $(pre + 'search').value.trim();
  const body = $(pre + 'listBody');
  body.innerHTML = '';
  setWrongSel(pre + 'listWrongMode', pre + 'listWrong');
  syncSort(word);
  const keys = listKeys(word);
  $(pre + 'listHint').replaceChildren(q ? '검색 결과 ' : '전체 ', h('b', { textContent: String(keys.length) }), '개');
  if (!keys.length) body.append(h('p', { className: 'muted', textContent: '검색 결과가 없습니다.' }));
  const page = word ? WLIST_PAGE : LIST_PAGE;
  const goPage = p => { if (word) WLIST_PAGE = p; else LIST_PAGE = p; renderListFor(word); };
  $(pre + 'listPagerTop').replaceChildren(pagerBar(keys.length, page, goPage));
  const src = word ? DB.words : DB.items;
  for (const k of pageSlice(keys, page)) body.append(listItem(word ? 'w' : 'k', k, src[k]));
  body.append(pagerBar(keys.length, page, goPage));
}
// 목록 범위 선택 (외우기 범위 상자와 같은 모양). 중복 포함은 항상 켜짐, 선택 목록 박스는 없음
// 처음엔 모든 목록 선택. 선택 해제한 목록의 id만 LIST_OFF에 담음 (그 목록의 한자·단어는 목록에서 빠짐)
const LIST_OFF = { k: new Set(), w: new Set() };
const SRC_VIEW = { k: { open: false }, w: { open: false } };
const SRC_FOLD = {};
function setSrcOn(kind, ids, on) {
  for (const id of ids) { if (on) LIST_OFF[kind].delete(id); else LIST_OFF[kind].add(id); }
}
function renderSrcView(word) {
  const kind = word ? 'w' : 'k';
  const pre = word ? 'w' : '';
  const st = SRC_VIEW[kind];
  const box = $(pre + 'srcList');
  $(pre + 'srcBox').querySelector('.ep-tag').textContent = LIST_OFF[kind].size ? '범위 (일부 제외)' : '범위';
  $(pre + 'srcToggle').textContent = st.open ? '▴' : '▾';
  box.hidden = !st.open;
  box.innerHTML = '';
  if (!st.open) return;
  const dataOf = word ? DB.words : DB.items;
  const groups = DB.sources.slice().sort(cmpSource)
    .filter(s => kindOf(s) === (word ? 'word' : 'kanji'))
    .map(s => ({ s, count: Object.values(dataOf).filter(it => it.seen.includes(s.id)).length }))
    .filter(g => g.count);
  const blocks = [...DB.folders.map(f => ({ id: f.id, name: f.name })), { id: '', name: '폴더 미지정' }];
  const rerender = () => (word ? renderWordList : renderList)();
  for (const fo of blocks) {
    const kids = groups.filter(g => (g.s.folder || '') === fo.id);
    if (!kids.length) continue;
    const fkey = kind + (fo.id || 'none');
    const open = SRC_FOLD[fkey] !== false;
    const boxes = kids.map(g => h('input', {
      type: 'checkbox', checked: !LIST_OFF[kind].has(g.s.id),
      onchange: e => { setSrcOn(kind, [g.s.id], e.target.checked); rerender(); },
    }));
    const fbox = h('input', {
      type: 'checkbox', checked: boxes.every(c => c.checked),
      onchange: e => { setSrcOn(kind, kids.map(g => g.s.id), e.target.checked); rerender(); },
    });
    const sum = kids.reduce((a, g) => a + g.count, 0);
    const list2 = h('div', { className: 'fold-list' }, ...kids.map((g, i) => h('label', { className: 'ep-row' },
      boxes[i],
      h('span', { className: 'ep-name', textContent: `${g.s.date} · ${g.s.episode || '(제목 없음)'}` }),
      h('span', { className: 'badge', textContent: `${g.count}개` }))));
    list2.hidden = !open;
    box.append(h('div', { className: 'fold-block' },
      h('div', { className: 'fold-head' },
        fbox,
        foldName(open, fo.name, () => { SRC_FOLD[fkey] = !open; renderSrcView(word); }),
        h('span', { className: 'muted', textContent: `${sum}개` })),
      list2));
  }
}
// 범위 상자: 펼치기 화살표, 전체선택·전체해제 (외우기 범위 상자와 같은 동작)
for (const word of [false, true]) {
  const pre = word ? 'w' : '', kind = word ? 'w' : 'k';
  const rerender = () => (word ? renderWordList : renderList)();
  const allIds = () => DB.sources.filter(s => kindOf(s) === (word ? 'word' : 'kanji')).map(s => s.id);
  $(pre + 'srcToggle').onclick = () => { SRC_VIEW[kind].open = !SRC_VIEW[kind].open; renderSrcView(word); };
  $(pre + 'srcAll').onclick = () => { setSrcOn(kind, allIds(), true); rerender(); };
  $(pre + 'srcNone').onclick = () => { setSrcOn(kind, allIds(), false); rerender(); };
}

function renderList() { renderListFor(false); renderSrcView(false); }
function renderWordList() { renderListFor(true); renderSrcView(true); }

// ===== 목록 페이지 나누기 (페이지당 개수 선택) =====
let PAGE_SIZE = 100; // 페이지당 개수 (10·30·50·100)
let LIST_PAGE = 1;
let WLIST_PAGE = 1;

function pageSlice(keys, page) {
  return keys.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
}

// "< [페이지 입력] / nn >" 바 + 페이지당 개수 선택
function pagerBar(total, page, onGo) {
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const cur = Math.min(page, pages);
  const jump = h('input', {
    type: 'number', min: 1, max: pages, value: cur, inputMode: 'numeric', title: '페이지 번호 입력',
    onchange: e => { onGo(Math.min(pages, Math.max(1, parseInt(e.target.value, 10) || cur))); window.scrollTo(0, 0); },
  });
  jump.style.width = `${String(pages).length * 0.6 + 0.9}em`; // 전체 페이지 자릿수에 맞춰 폭
  const size = h('select', {
    className: 'size-sel', title: '페이지당 개수',
    onchange: e => { PAGE_SIZE = parseInt(e.target.value, 10); LIST_PAGE = 1; WLIST_PAGE = 1; onGo(1); },
  }, ...[10, 30, 50, 100].map(n => h('option', { value: String(n), textContent: String(n) })));
  size.value = String(PAGE_SIZE);
  return h('div', { className: 'pager-wrap' },
    h('div', { className: 'stepper pager' },
      h('button', { type: 'button', textContent: '<', disabled: cur <= 1, onclick: () => { onGo(cur - 1); window.scrollTo(0, 0); } }),
      jump,
      h('span', { className: 'pg-of', textContent: `/ ${pages}` }),
      h('button', { type: 'button', textContent: '>', disabled: cur >= pages, onclick: () => { onGo(cur + 1); window.scrollTo(0, 0); } })),
    size);
}

// ===== 등록된 목록: 폴더별 접기·펼치기 + 한자/단어 구분 =====
// 종류(한자/단어): 업로드 때 기록한 값, 없으면 단어가 나온 목록인지로 추정
function kindOf(s) {
  if (s.kind) return s.kind;
  return Object.values(DB.words).some(w => w.seen.includes(s.id)) ? 'word' : 'kanji';
}

// 목록 파일 안의 한자/단어 개수
function countOf(s) {
  const kind = kindOf(s);
  return Object.values(kind === 'word' ? DB.words : DB.items).filter(it => it.seen.includes(s.id)).length;
}

// 목록 관리 탭: 업로드 / 등록된 목록
function showSrcTab(name) {
  document.querySelector(`input[name=srcTab][value=${name}]`).checked = true;
  $('tabUp').hidden = name !== 'up';
  $('tabList').hidden = name !== 'list';
  $('tabData').hidden = name !== 'data';
  if (name === 'data') renderDB();
  closePopup();
}
document.querySelectorAll('input[name=srcTab]').forEach(r => { r.onchange = () => showSrcTab(r.value); });

let SRC_KIND = 'kanji';          // 한자/단어 구분
let NEW_OPEN = false;            // 새 폴더 입력줄 열림
const EDITING = new Set();       // 날짜·이름을 고치는 중인 목록 id
const OPEN_FOLDERS = new Set(['']); // 펼쳐 둔 폴더 id ('' = 폴더 미지정)

document.querySelectorAll('input[name=srcKind]').forEach(r => {
  r.onchange = () => { SRC_KIND = r.value; closePopup(); renderSources(); };
});

// 펼침 버튼: 화살표 고정 칸 + 이름 (이름이 화살표 뒤에 정렬됨)
function foldName(open, name, onclick) {
  return h('button', { type: 'button', className: 'fold-name', onclick },
    h('span', { className: 'chev', textContent: open ? '▾' : '▸' }),
    h('span', { textContent: name }));
}

// ----- 팝업 메뉴 (⋯ 버튼 옆에 뜨는 우클릭 메뉴 같은 것) -----
let POPUP = null;
let POPUP_BTN = null;
function closePopup() {
  if (POPUP) { POPUP.remove(); POPUP = null; }
  POPUP_BTN = null;
}
window.addEventListener('scroll', closePopup, { passive: true });

// 인라인 편집 (이름·날짜·힌트): 편집칸 바깥을 누르면 자동 저장 후 원래대로
let INLINE = null;
function inlineEdit(el, commit) {
  let finished = false;
  const finish = () => { if (finished) return; finished = true; INLINE = null; commit(); };
  INLINE = { el, commit: finish };
  return finish;
}
document.addEventListener('mousedown', e => {
  if (!INLINE || INLINE.el.contains(e.target)) return;
  INLINE.commit();
});
document.addEventListener('click', e => {
  const inMenu = e.target.closest && e.target.closest('.ctx-menu');
  if (POPUP && !inMenu) closePopup(); // 메뉴 안 클릭(폴더 선택 등)은 닫지 않음
  // 노트칸: 바깥 아무 곳이나 누르면 닫힘 (항목 열기, 메뉴, 노트 안 클릭은 제외)
  if (!OPEN_LIST) return;
  if (e.target.closest && e.target.closest('.bubble, .tap, .more, .ctx-menu')) return;
  const word = OPEN_LIST.startsWith('w:');
  OPEN_LIST = null;
  if (word ? !$('wordlist').hidden : !$('list').hidden) (word ? renderWordList : renderList)();
});

// items: [{label, run, danger?}]
// 팝업 메뉴 열기. opts.x/y: 기준 위치, right: x 가 오른쪽 끝, flipRight: 오른쪽에 안 들어갈 때 쓸 오른쪽 끝, after: 실행 뒤 다시 그릴 함수
function openPopup(items, { x, y, right = false, flipRight, btn = null, after = renderSources }) {
  closePopup();
  POPUP_BTN = btn;
  const m = h('div', { className: 'ctx-menu' }, ...items.map(it => h('button', {
    className: it.danger ? 'wrong' : '',
    textContent: it.label,
    onclick: e => {
      const info = { menu: m.getBoundingClientRect(), item: e.currentTarget.getBoundingClientRect() };
      closePopup();
      it.run(info);
      after();
    },
  })));
  document.body.append(m);
  const w = m.offsetWidth, hh = m.offsetHeight;
  let left = right ? x - w : x;
  if (flipRight !== undefined && left + w > innerWidth - 8) left = flipRight - w;
  left = Math.max(8, Math.min(left, innerWidth - w - 8));
  const top = Math.max(8, Math.min(y + 4, innerHeight - hh - 8));
  m.style.left = `${left}px`;
  m.style.top = `${top}px`;
  POPUP = m;
}

// ⋯ 버튼: 누르면 그 옆에 팝업 (같은 ⋯ 를 다시 누르면 닫힘)
function menuBtn(items, after) {
  return h('button', {
    className: 'more', textContent: '⋯', title: '메뉴',
    onclick: e => {
      e.stopPropagation();
      const btn = e.currentTarget;
      if (POPUP && POPUP_BTN === btn) return closePopup();
      const r = btn.getBoundingClientRect();
      openPopup(items, { x: r.right, y: r.bottom, right: true, btn, after: after || renderSources });
    },
  });
}

// 목록 메뉴 (▾): 중요·제외 편집 잠금, 동일 단어만 보기(단어 목록), 목록 다운로드
function toolsMenu(e, word) {
  e.stopPropagation();
  const btn = e.currentTarget;
  if (POPUP && POPUP_BTN === btn) return closePopup();
  const r = btn.getBoundingClientRect();
  const items = [{ label: LOCKED ? '중요·제외 편집' : '편집 잠금', run: () => setLock(!LOCKED) }];
  if (word) items.push({ label: WALIAS ? '전체 단어 보기' : '동일 단어만 보기', run: () => { WALIAS = !WALIAS; WLIST_PAGE = 1; } });
  items.push({ label: '목록 다운로드', run: () => exportList(word) });
  openPopup(items, { x: r.right, y: r.bottom, right: true, btn, after: word ? renderWordList : renderList });
}

// 폴더 선택 항목: 폴더 미지정 + 각 폴더 (현재 폴더는 표시)
function folderItems(cur, pick) {
  return [{ id: '', name: '폴더 미지정' }, ...DB.folders].map(o => ({
    label: o.name + (o.id === cur ? '  (현재)' : ''),
    run: () => pick(o.id),
  }));
}
function folderChoices(s) {
  return folderItems(s.folder || '', id => setSourceFolder(s.id, id));
}

// 업로드 폴더 선택 (버튼에 현재 폴더 이름 표시)
let UPLOAD_FOLDER = '';
function setUploadFolder(id) {
  UPLOAD_FOLDER = id;
  const f = DB.folders.find(x => x.id === id);
  $('upFolderBtn').textContent = `${f ? f.name : '폴더 미지정'}  ▾`;
}

// 폴더 순서 바꾸기: 끌어온 폴더를 목표 폴더 자리로
function moveFolder(fromId, toId) {
  if (fromId === toId) return;
  const arr = DB.folders;
  const i = arr.findIndex(f => f.id === fromId);
  if (i < 0) return;
  const [f] = arr.splice(i, 1);
  const j = arr.findIndex(x => x.id === toId);
  arr.splice(j < 0 ? arr.length : j, 0, f);
  saveDB();
}

// 목록(ep:)·폴더(fd:) 블록을 끌어 놓음. fid '' = 폴더 미지정
function dropProps(fid) {
  return {
    ondragover: e => e.preventDefault(),
    ondrop: e => {
      e.preventDefault();
      const data = e.dataTransfer.getData('text/plain');
      if (data.startsWith('fd:')) { if (!fid) return; moveFolder(data.slice(3), fid); }
      else if (data.startsWith('ep:')) setSourceFolder(data.slice(3), fid);
      else return;
      renderSources();
    },
  };
}

// 등록된 목록 탭 전체 (폴더 미지정 → 폴더들 순서)
function renderSources() {
  INLINE = null;
  $('fNewRow').hidden = !NEW_OPEN;
  const body = $('fBody');
  body.innerHTML = '';
  const shown = s => kindOf(s) === SRC_KIND;
  const inFolder = fid => DB.sources.filter(s => (s.folder || '') === fid && shown(s)).sort(cmpSource);

  body.append(looseBlock(inFolder('')));
  for (const f of DB.folders) body.append(folderBlock(f, inFolder(f.id)));
  if (!DB.sources.some(shown) && !DB.folders.length) {
    body.append(h('p', { className: 'muted', textContent: '등록된 목록이 없습니다.' }));
  }
}

// 폴더 블록: 머리줄 누르면 접기·펼치기, 끌어서 순서 바꾸기, 이름은 인라인 수정
function folderBlock(f, list) {
  const open = OPEN_FOLDERS.has(f.id);
  const key = 'f:' + f.id;
  const wrap = h('div', { className: 'fold-block', ...dropProps(f.id) });
  const toggle = () => { if (open) OPEN_FOLDERS.delete(f.id); else OPEN_FOLDERS.add(f.id); renderSources(); };

  if (EDITING.has(key)) {
    const nameIn = h('input', { value: f.name });
    const finish = inlineEdit(wrap, () => {
      const v = nameIn.value.trim();
      if (v) renameFolder(f.id, v);
      EDITING.delete(key);
      renderSources();
    });
    nameIn.onkeydown = e => { if (e.key === 'Enter') finish(); };
    wrap.append(h('div', { className: 'fold-head' },
      nameIn,
      h('button', { className: 'primary save-btn', textContent: '저장', onclick: finish })));
  } else {
    wrap.append(h('div', {
      className: 'fold-head', draggable: true,
      ondragstart: e => e.dataTransfer.setData('text/plain', 'fd:' + f.id),
    },
      foldName(open, f.name, toggle),
      h('span', { className: 'muted', textContent: `${list.length}개` }),
      menuBtn([
        { label: '이름 수정', run: () => EDITING.add(key) },
        { label: '폴더 삭제', danger: true, run: () => { if (confirm(`'${f.name}' 폴더를 삭제할까요?\n한자/단어 목록은 폴더 미지정으로 옮겨집니다.`)) deleteFolder(f.id); } },
      ])));
  }
  if (open) wrap.append(epListEl(list));
  return wrap;
}

// 폴더 미지정 블록: 접기·펼치기 가능, 끌어 놓으면 폴더에서 빠짐
function looseBlock(list) {
  const open = OPEN_FOLDERS.has('');
  const wrap = h('div', { className: 'fold-block', ...dropProps('') });
  wrap.append(h('div', { className: 'fold-head' },
    foldName(open, '폴더 미지정', () => { if (open) OPEN_FOLDERS.delete(''); else OPEN_FOLDERS.add(''); renderSources(); }),
    h('span', { className: 'muted', textContent: `${list.length}개` })));
  if (open) wrap.append(epListEl(list));
  return wrap;
}

function epListEl(list) {
  const el = h('div', { className: 'fold-list' });
  for (const s of list) el.append(episodeRow(s));
  return el;
}

// 목록 행: 끌어서 폴더에 놓기, ⋯ 메뉴에서 수정·교체·삭제
function episodeRow(s) {
  const wrap = h('div', { className: 'ep-wrap' });

  if (EDITING.has(s.id)) {
    const dInput = h('input', { value: s.date, maxLength: 6, inputMode: 'numeric', placeholder: '날짜 (YYMMDD)', className: 'date-in' });
    const eInput = h('input', { value: s.episode, placeholder: '제목', className: 'name-in' });
    const finish = inlineEdit(wrap, () => {
      const date = padDate(dInput.value);
      // 비어 있거나 잘못된 값은 고치지 않고 그대로 둠 (경고 없음)
      updateSource(s.id, validDate(date) ? date : s.date, eInput.value.trim() || s.episode);
      EDITING.delete(s.id);
      renderSources();
    });
    dInput.onkeydown = e => { if (e.key === 'Enter') finish(); };
    eInput.onkeydown = e => { if (e.key === 'Enter') finish(); };
    wrap.append(h('div', { className: 'ep-edit-row' },
      dInput,
      eInput,
      h('button', { className: 'primary save-btn', textContent: '저장', onclick: finish })));
    return wrap;
  }

  const kind = kindOf(s) === 'word' ? '단어' : '한자';
  wrap.append(h('div', {
    className: 'ep-row', draggable: true,
    ondragstart: e => e.dataTransfer.setData('text/plain', 'ep:' + s.id),
  },
    h('span', { className: 'ep-name', textContent: `${s.date} · ${s.episode || '(제목 없음)'}` }),
    h('span', { className: 'badge', textContent: `${kind} ${countOf(s)}개` }),
    menuBtn([
      { label: '정보 수정', run: () => { EDITING.add(s.id); } },
      { label: '폴더 변경', run: info => openPopup(folderChoices(s), { x: info.menu.right, y: info.menu.top - 4, right: true }) },
      { label: '엑셀 교체', run: () => pickReplaceFile(s) },
      { label: '삭제', danger: true, run: () => deleteSourceConfirm(s) },
    ])));
  return wrap;
}

// 목록 삭제 (확인창에 함께 지워질 한자 수 표시)
function deleteSourceConfirm(s) {
  const word = kindOf(s) === 'word';
  const n = Object.values(word ? DB.words : DB.items).filter(r => r.seen.length === 1 && r.seen[0] === s.id).length;
  const ok = confirm(
    `'${s.date} ${s.episode || '(제목 없음)'}' 을(를) 삭제할까요?\n` +
    `이 목록에서만 나온 ${word ? '단어' : '한자'} ${n}개가 노트·정답/오답 기록과 함께 삭제됩니다.`);
  if (!ok) return;
  deleteSource(s.id);
  renderSources();
}

// 단어 파일로 출처 교체 (이 출처의 단어 목록만 바꿈)
function replaceWordFile(s, parsed) {
  const rows = parsed.rows;
  if (!rows.length) return alert('외울 단어가 없습니다. 품사 열을 확인하세요.');
  const p = replaceWordPreview(s.id, rows);
  const ok = confirm(
    `'${s.date} ${s.episode || '(제목 없음)'}' 출처의 단어를 이 파일로 교체합니다.\n` +
    `새 파일 단어 ${p.total}개 · 새로 추가 ${p.added}개\n` +
    `품사 제외 ${parsed.skippedPos}행 · 제외 열 ${parsed.skippedEx}행 (임포트 안 함)\n` +
    `이 출처에서만 나와서 삭제될 단어 ${p.removed}개 (노트·기록 포함)` +
    warningText(parsed.warnings) +
    `\n\n계속할까요?`);
  if (!ok) return;
  replaceWordSourceRows(s.id, rows);
  alert('교체 완료');
  renderSources();
}

function pickReplaceFile(s) {
  const fi = h('input', {
    type: 'file',
    accept: '.xlsx,.xls',
    onchange: async e => {
      const f = e.target.files[0];
      if (!f) return;
      const buf = await f.arrayBuffer();
      // 단어 목록 탭이면 단어 열, 한자 목록 탭이면 한자 열 체크
      const want = kindOf(s);
      const miss = replaceMissingCols(buf, want);
      if (miss.length) return alert(`${want === 'word' ? '단어' : '한자'} 목록 교체 파일이 아닙니다. 없는 열: ${miss.join(', ')}`);
      const parsed = parseEpisodeFile(buf);
      if (want === 'word') { warnKanjiReading(parsed); return replaceWordFile(s, parsed); }
      if (parsed.type !== 'kanji') return alert('한자 목록 교체 파일이 아닙니다 (단어 열이 들어 있음).');
      const rows = parsed.rows;
      if (!rows.length) return alert('읽을 한자가 없습니다. 韓 열을 확인하세요.');
      if (parsed.warnings.length) alert(`⚠ 경고 ${parsed.warnings.length}건 (건너뜀)\n` + parsed.warnings.join('\n'));
      const p = replacePreview(s.id, rows);
      const ok = confirm(
        `'${s.date} ${s.episode || '(제목 없음)'}' 출처를 이 파일로 교체합니다.\n` +
        `새 파일 한자 ${p.total}개 · 새로 추가 ${p.added}개\n` +
        `완료 열로 새로 제외될 한자 ${p.autoEx}개\n` +
        `이 출처에서만 나와서 삭제될 한자 ${p.removed}개 (노트·정답/오답 기록 포함)\n\n계속할까요?`);
      if (!ok) return;
      replaceSourceRows(s.id, rows);
      alert('교체 완료');
      renderSources();
    },
  });
  fi.click();
}

// ===== 새 목록 업로드 (파일을 고르면 미리보기, 날짜·이름 확인 후 저장) =====
let PENDING = null;

function resetUpload() {
  $('upFile').value = '';
  $('upResult').hidden = true;
  $('upName').textContent = '';
  $('upInfo').innerHTML = '';
  $('upDate').value = '';
  $('upEp').value = '';
  PENDING = null;
}

// 날짜를 안 적었을 때: 파일 날짜(수정일) YYMMDD
function fileDefaultDate(f) {
  const d = new Date(f.lastModified);
  return [d.getFullYear() % 100, d.getMonth() + 1, d.getDate()]
    .map(n => String(n).padStart(2, '0')).join('');
}

// 제목을 안 적었을 때: 파일 이름에서 확장자를 뺀 앞부분
function fileDefaultName(f) {
  return f.name.replace(/\.[^.]+$/, '');
}

// 파일을 고르면 바로 읽고, 기본 날짜·이름을 채운 뒤 미리보기
async function onUploadFile() {
  const f = $('upFile').files[0];
  if (!f) return resetUpload();
  const parsed = parseEpisodeFile(await f.arrayBuffer());
  if (parsed.type === 'error') {
    alert(`엑셀 형식이 맞지 않습니다.\n한자에 없는 열: ${parsed.missing.join(', ')}\n단어에 없는 열: ${parsed.missingWord.join(', ')}\n(열 순서는 상관없습니다)`);
    return resetUpload();
  }
  PENDING = { parsed, defDate: fileDefaultDate(f), defName: fileDefaultName(f) };
  warnKanjiReading(parsed);
  $('upName').textContent = f.name;
  setUploadFolder('');
  $('upDate').value = PENDING.defDate;
  $('upEp').value = PENDING.defName;
  $('upResult').hidden = false;
  renderUploadPreview();
}

// 미리보기 (날짜·이름을 고칠 때마다 다시 계산)
function renderUploadPreview() {
  if (!PENDING) return;
  const { parsed } = PENDING;
  const date = padDate($('upDate').value) || PENDING.defDate;
  const info = $('upInfo');
  info.innerHTML = '';
  const line = (k, v) => info.append(h('span', { className: 'muted', textContent: k }), h('span', { textContent: v }));

  const ok = validDate(date) && parsed.rows.length > 0;
  if (!validDate(date)) line('오류', '날짜는 YYMMDD 6자리로 입력하세요.');
  else if (!parsed.rows.length) line('오류', parsed.type === 'word' ? '외울 단어가 없습니다. 품사 열을 확인하세요.' : '읽을 한자가 없습니다. 韓 열을 확인하세요.');
  else if (parsed.type === 'word') {
    const wp = previewWordUpload(parsed.rows, date);
    line('종류', '단어');
    line('전체', `${wp.total}개`);
    line('신규', `${wp.add}개`);
    line('이미 있음', `${wp.dup}개 (뜻 추가 ${wp.newMean}개) · 동일 단어 ${wp.alias}개 (저장 시 자동 연결)`);
    line('완료 제외 예정', `${wp.autoEx}개`);
    line('건너뜀', `품사 ${parsed.skippedPos}행 · 제외 열 ${parsed.skippedEx}행`);
  } else {
    const p = previewUpload(parsed.rows, date);
    line('종류', '한자');
    line('전체', `${p.total}개`);
    line('신규', `${p.add}개`);
    line('이미 있음', `${p.dup}개 (더 이른 날짜로 갱신 ${p.earlier}개)`);
    line('완료 제외 예정', `${p.autoEx}개`);
  }
  const warn = warningText(parsed.warnings).trim();
  if (warn) info.append(h('p', { className: 'muted pre wide-cell', textContent: warn }));
  $('upSave').disabled = !ok;
}

function saveUpload() {
  if (!PENDING) return;
  const date = padDate($('upDate').value) || PENDING.defDate;
  if (!validDate(date)) return alert('날짜는 YYMMDD 6자리로 입력하세요.');
  const ep = $('upEp').value.trim() || PENDING.defName;
  if (PENDING.parsed.type === 'word') applyWordUpload(PENDING.parsed.rows, date, ep);
  else applyUpload(PENDING.parsed.rows, date, ep);
  const src = DB.sources.find(s => s.date === date && s.episode === ep);
  if (src) {
    src.kind = PENDING.parsed.type === 'word' ? 'word' : 'kanji'; // 한자/단어 종류 기록
    src.folder = UPLOAD_FOLDER;
    saveDB();
  }
  alert(`저장 완료. 현재 한자 ${Object.keys(DB.items).length}개 · 단어 ${Object.keys(DB.words).length}개`);
  const kind = PENDING.parsed.type === 'word' ? 'word' : 'kanji';
  resetUpload();
  SRC_KIND = kind; // 목록 관리 탭을 방금 올린 종류로 다시 그림
  document.querySelector(`input[name=srcKind][value=${kind}]`).checked = true;
  renderSources();
  goMainBehind();
}

// ===== DB 관리 =====
async function renderDB() {
  $('dbSummary').textContent = summaryText();
  // 폰트 로드 확인 (fonts 폴더 파일이 제대로 있는지)
  const loaded = async (spec, sample) => {
    try { return (await document.fonts.load(spec, sample)).length > 0; }
    catch (e) { return false; }
  };
  const kr = await loaded('16px NotoKR', '한');
  const jp = await loaded('16px NotoJP', '覚');
  $('fontStatus').textContent =
    `한국식: ${kr ? '로드됨' : '없음'} · 일본식: ${jp ? '로드됨' : '없음'}` +
    (kr && jp ? '' : ' (fonts 폴더의 파일 이름을 확인하세요)');
}

async function onRestoreFile(e) {
  const f = e.target.files[0];
  e.target.value = '';
  if (!f) return;
  if (!confirm('이 브라우저의 모든 기록(노트, 오답, 제외, 중요, 완료 등)을 지우고 이 백업으로 덮어씁니다. 계속할까요?')) return;
  try {
    importAll(await f.arrayBuffer());
    goMainBehind();
    alert('불러오기 완료');
  } catch (err) {
    alert('불러오기 실패: ' + err.message);
  }
}

// 전체 초기화: 경고 → 문구 입력 → 백업 다운로드 → 전부 지움
function resetAll() {
  if (!confirm('정말 전체 초기화할까요?\n모든 한자, 단어, 노트, 오답, 중요, 제외 기록이 지워집니다.')) return;
  const typed = prompt('확인을 위해 아래 문구를 정확히 입력하세요.\n데이터 모두 초기화');
  if (typed !== '데이터 모두 초기화') return alert('입력이 일치하지 않아 취소했습니다.');
  exportAll();
  DB = emptyDB();
  saveDB();
  alert('전체 초기화 완료. 백업 파일은 다운로드 폴더에 있습니다.');
  go('home');
}

// ===== 이벤트 연결 =====
document.addEventListener('click', e => {
  const b = e.target.closest('[data-go]');
  if (b) go(b.dataset.go);
});

$('brand').onclick = () => { closeManage(); HOME_KIND = null; HOME_VIEW = null; HOME_MODE = null; go('home'); };
$('epAll').onclick = () => { document.querySelectorAll('#groups input[value]').forEach(c => { c.checked = true; }); syncFolderBoxes(); updateAvail(); };
$('epNone').onclick = () => { document.querySelectorAll('#groups input[value]').forEach(c => { c.checked = false; }); syncFolderBoxes(); updateAvail(); };
$('only-wrong').onchange = updateAvail;
$('only-imp').onchange = updateAvail;
$('with-excl').onchange = renderSetup;
$('with-dup').onchange = renderSetup;
$('exclA').onchange = e => setExcludedNow(e.target.checked);
$('exclB').onchange = e => setExcludedNow(e.target.checked);
$('impA').onchange = e => setImportantNow(e.target.checked);
$('impB').onchange = e => setImportantNow(e.target.checked);
$('all-count').onchange = updateAvail;
$('count').oninput = () => { $('count').dataset.typed = $('count').value; updateAvail(); };
$('cntDec').onclick = () => stepCount(-5);
$('cntInc').onclick = () => stepCount(5);
$('resetSetup').onclick = resetSetup;
$('start').onclick = startFromSetup;

$('nextA').onclick = submitA;
$('ansA').onkeydown = e => { if (e.key === 'Enter') submitA(); };

$('nextB').onclick = revealB;
$('markO').onclick = () => record(true, '');
$('markX').onclick = () => record(false, '');

document.querySelectorAll('input[name=wsub]').forEach(r => {
  r.onchange = () => { SETUP.mode = r.value; renderSetup(); };
});
const listChanged = () => { LIST_PAGE = 1; renderList(); };
const wlistChanged = () => { WLIST_PAGE = 1; renderWordList(); };
$('wsearch').oninput = wlistChanged;


$('search').oninput = listChanged;
// 검색창 × : 검색어를 지우고 전체 목록으로
function bindSearchX(inputId, btnId, onChange) {
  const inp = $(inputId), btn = $(btnId);
  inp.addEventListener('input', () => { btn.hidden = !inp.value; });
  btn.onclick = () => { inp.value = ''; btn.hidden = true; onChange(); inp.focus(); };
}
bindSearchX('search', 'searchX', listChanged);
bindSearchX('wsearch', 'wsearchX', wlistChanged);
$('listImp').onchange = listChanged;
$('wlistImp').onchange = wlistChanged;
$('upFolderBtn').onclick = e => {
  e.stopPropagation();
  const btn = e.currentTarget;
  if (POPUP && POPUP_BTN === btn) return closePopup(); // 다시 누르면 폴더 선택창 닫기
  const r = btn.getBoundingClientRect();
  openPopup(folderItems(UPLOAD_FOLDER, setUploadFolder), { x: r.left, y: r.bottom, btn, after: () => {} });
};
$('listExcl').onchange = listChanged;
$('listSort').onchange = e => { SORT_STATE.k.by = e.target.value; LIST_PAGE = 1; renderList(); };
$('listDir').onclick = () => { SORT_STATE.k.dir = SORT_STATE.k.dir === 'asc' ? 'desc' : 'asc'; LIST_PAGE = 1; renderList(); };
$('wlistSort').onchange = e => { SORT_STATE.w.by = e.target.value; WLIST_PAGE = 1; renderWordList(); };
$('wlistDir').onclick = () => { SORT_STATE.w.dir = SORT_STATE.w.dir === 'asc' ? 'desc' : 'asc'; WLIST_PAGE = 1; renderWordList(); };
$('listWrong').onchange = listChanged;
$('listWrongMode').onchange = listChanged;
$('wlistWrong').onchange = wlistChanged;
$('wlistWrongMode').onchange = wlistChanged;
document.querySelectorAll('input[name=homeView]').forEach(r => { r.onchange = () => { HOME_VIEW = r.value; renderHome(); }; });
document.querySelectorAll('input[name=homeMode]').forEach(r => { r.onchange = () => openSetup(r.value); });
document.querySelectorAll('input[name=homeKind]').forEach(r => { r.onchange = () => {
  HOME_KIND = r.value;
  HOME_MODE = null;
  renderHome();
}; });
$('listMenu').onclick = e => toolsMenu(e, false);
$('wlistMenu').onclick = e => toolsMenu(e, true);
$('wlistExcl').onchange = wlistChanged;

function submitNewFolder() {
  const v = $('fNew').value.trim();
  if (!v) return alert('폴더 이름을 입력하세요.');
  addFolder(v);
  $('fNew').value = '';
  NEW_OPEN = false;
  renderSources();
}
$('fAdd').onclick = submitNewFolder;
$('fNew').onkeydown = e => { if (e.key === 'Enter') submitNewFolder(); };
$('fPlus').onclick = () => {
  NEW_OPEN = !NEW_OPEN;
  renderSources();
  if (NEW_OPEN) $('fNew').focus();
};

$('upFile').onchange = onUploadFile;
$('upDate').oninput = renderUploadPreview;
$('upEp').oninput = renderUploadPreview;
$('upSave').onclick = saveUpload;

$('backupBtn').onclick = exportAll;
$('restoreInput').onchange = onRestoreFile;
$('resetAll').onclick = resetAll;

go('home');
