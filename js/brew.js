/* ============================================================
   OSULLOC Redesign — brew.js (차 우리기)
   권장 범위는 정적 HTML인 우림 가이드 표에서 읽는다. 이 파일이 없으면 시뮬레이터는 숨고 표만 보인다.
   계산한 값은 CSS 변수로만 넘기고, 화면은 CSS가 transform·opacity로 그린다.
   ============================================================ */
(function () {
  'use strict';

  var lab = document.querySelector('.lab');
  var rows = document.querySelectorAll('.guide-table tr[data-tea]');
  if (!lab || !rows.length) return;

  /* ---------- 1. 데이터 — 범위는 표에서, 맛의 성격은 여기서 ---------- */
  // 차마다 맛의 최댓값(0–1). 화면에 그리기 위한 학습용 값이다
  var TASTE = {
    sejak:     { umami: 0.9,  sweet: 0.7,  astr: 0.85, aroma: 0.65, fragile: 0.5,  hue: '황록색' },
    samdayeon: { umami: 0.45, sweet: 0.75, astr: 0.5,  aroma: 0.75, fragile: 0,    hue: '호박색' },
    forest:    { umami: 0.3,  sweet: 0.6,  astr: 0.8,  aroma: 0.95, fragile: 0,    hue: '붉은 구릿빛' },
    camellia:  { umami: 0.5,  sweet: 0.8,  astr: 0.55, aroma: 0.9,  fragile: 0.25, hue: '황금빛' }
  };

  var parseRange = function (text) {
    var parts = text.split('-').map(Number);
    return { min: parts[0], max: parts[1], mid: (parts[0] + parts[1]) / 2 };
  };

  var teas = {};
  rows.forEach(function (row) {
    var key = row.dataset.tea;
    if (!TASTE[key]) return;
    teas[key] = {
      key: key,
      name: row.querySelector('.guide-table__name').textContent.trim(),
      temp: parseRange(row.dataset.temp),
      time: parseRange(row.dataset.time),
      taste: TASTE[key]
    };
  });

  /* ---------- 2. 우림 모델 ----------
     성분마다 우러난 정도 = 1 − e^(−kt), 속도 k는 물 온도 10°C마다 2^n배.
     권장값(표의 범위 가운데)으로 우렸을 때 target만큼 우러나도록 차마다 k를 맞춘다 */
  var COMPOUNDS = {
    amino:    { target: 0.88, n: 0.5 },  // 감칠맛·단맛 — 낮은 온도에서도 금방 우러난다
    catechin: { target: 0.5,  n: 1.6 },  // 떫은맛 — 온도에 가장 민감하다
    aroma:    { target: 0.85, n: 1 },
    color:    { target: 0.65, n: 1.2 }   // 권장값에서 '알맞은 색', 그 뒤로는 탁해진다
  };

  var clamp = function (value, min, max) { return Math.min(max, Math.max(min, value)); };

  var extracted = function (name, tea, temp, seconds) {
    var compound = COMPOUNDS[name];
    var k = -Math.log(1 - compound.target) / tea.time.mid * Math.pow(2, compound.n * (temp - tea.temp.mid) / 10);
    return 1 - Math.exp(-k * seconds);
  };

  var brew = function (tea, temp, seconds) {
    var amino = extracted('amino', tea, temp, seconds);
    var catechin = extracted('catechin', tea, temp, seconds);
    var color = extracted('color', tea, temp, seconds);
    var taste = tea.taste;
    // 녹차는 너무 뜨거운 물에서 향이 익어 버린다
    var cooked = taste.fragile * clamp((temp - tea.temp.max) / 15, 0, 1);

    return {
      umami: taste.umami * amino,
      sweet: taste.sweet * amino * (1 - 0.5 * catechin), // 떫은맛이 단맛을 가린다
      astr: taste.astr * catechin,
      aroma: taste.aroma * extracted('aroma', tea, temp, seconds) * (1 - cooked),
      steeped: Math.min(1, color / COMPOUNDS.color.target),
      over: clamp((color - COMPOUNDS.color.target) / (1 - COMPOUNDS.color.target), 0, 1),
      unfurl: Math.min(1, amino / COMPOUNDS.amino.target)
    };
  };

  /* ---------- 3. 글자 ---------- */
  var formatTime = function (seconds) {
    var m = Math.floor(seconds / 60);
    var s = Math.round(seconds % 60);
    if (m && s) return m + '분 ' + s + '초';
    return m ? m + '분' : s + '초';
  };
  var clock = function (seconds) {
    var s = Math.max(0, seconds);
    return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
  };
  var score = function (value) { return Math.round(value * 10); };
  // 받침이 있으면 첫째, 없으면 둘째 조사 (세작이 / 제주숲홍차가)
  var josa = function (word, withBatchim, without) {
    var code = word.charCodeAt(word.length - 1) - 0xAC00;
    return code >= 0 && code <= 11171 && code % 28 ? withBatchim : without;
  };

  var judge = function (tea, temp, seconds) {
    var time = formatTime(seconds);
    if (temp > tea.temp.max) {
      return { tone: 'warn', tag: '물이 뜨거움', text: '물이 ' + temp + '°C입니다. ' + tea.temp.max + '°C 아래로 식히면 떫은맛이 덜 우러납니다.' };
    }
    if (temp < tea.temp.min) {
      return { tone: 'warn', tag: '물이 식음', text: tea.temp.min + '°C 이상이어야 향과 맛이 충분히 우러납니다.' };
    }
    if (seconds > tea.time.max) {
      return { tone: 'warn', tag: '오래 우림', text: time + josa(time, '이면', '면') + ' 떫은맛이 강해집니다. ' + formatTime(tea.time.max) + ' 안에 찻잎을 건지세요.' };
    }
    if (seconds < tea.time.min) {
      return { tone: 'warn', tag: '덜 우림', text: '아직 연합니다. ' + formatTime(tea.time.min) + ' 이상 우려 보세요.' };
    }
    return { tone: 'good', tag: '알맞음', text: '권장 범위 안입니다. 이대로 우리면 됩니다.' };
  };

  /* ---------- 4. 요소 ---------- */
  var stage = lab.querySelector('.lab__stage');
  var cup = lab.querySelector('.cup');
  var chip = lab.querySelector('#brew-chip');
  var controls = lab.querySelector('.lab__controls');
  var teaPicker = lab.querySelector('.tea-picker');
  var tempInput = lab.querySelector('#brew-temp');
  var timeInput = lab.querySelector('#brew-time');
  var tempValue = lab.querySelector('#brew-temp-value');
  var timeValue = lab.querySelector('#brew-time-value');
  var tempHint = lab.querySelector('#brew-temp-hint');
  var timeHint = lab.querySelector('#brew-time-hint');
  var verdict = lab.querySelector('.verdict');
  var verdictTag = verdict.querySelector('.verdict__tag');
  var verdictText = verdict.querySelector('.verdict__text');
  var startButton = lab.querySelector('#brew-start');
  var resetButton = lab.querySelector('#brew-reset');
  var timerValue = lab.querySelector('#brew-timer');
  var soundInput = lab.querySelector('#brew-sound');
  var status = lab.querySelector('#brew-status');
  var radar = lab.querySelector('.radar');
  var idealPath = radar.querySelector('.radar__ideal');
  var tasteValues = {};
  radar.querySelectorAll('[data-taste]').forEach(function (el) { tasteValues[el.dataset.taste] = el; });
  var idealTasteValues = {};
  radar.querySelectorAll('[data-taste-ideal]').forEach(function (el) { idealTasteValues[el.dataset.tasteIdeal] = el; });
  var curve = lab.querySelector('.curve');
  var curveTrack = curve.querySelector('.curve__track');
  var curveLines = {
    umami: curve.querySelector('.curve__line--umami'),
    astr: curve.querySelector('.curve__line--astr')
  };
  var hover = curve.querySelector('.curve__hover');
  var tipTime = curve.querySelector('.curve__tip-time');
  var tipValues = curve.querySelector('.curve__tip-values');
  var baseTitle = document.title;

  /* ---------- 5. 찻잎 — 차마다 한 벌씩 만들어 두고 고른 차만 보인다 ---------- */
  var SVG_NS = 'http://www.w3.org/2000/svg';
  var LEAF_SPOTS = [[248, 246, -24], [352, 232, 38], [300, 318, 96], [222, 336, 152], [378, 340, -58],
    [296, 196, 72], [330, 402, 18], [196, 262, 120], [410, 272, -10]];
  var PETAL_SPOTS = [[262, 296, 30], [346, 284, -40], [300, 372, 170], [232, 214, 80]];
  var svgElement = function (name, attrs) {
    var element = document.createElementNS(SVG_NS, name);
    Object.keys(attrs).forEach(function (key) { element.setAttribute(key, attrs[key]); });
    return element;
  };

  var leafLayer = lab.querySelector('.cup__leaves');
  Object.keys(teas).forEach(function (key) {
    var group = svgElement('g', { class: 'leaves', 'data-tea': key });
    var size = key === 'forest' ? 0.7 : 1; // 홍차는 잘게 자른 잎이다
    LEAF_SPOTS.forEach(function (spot) {
      var leaf = svgElement('g', { transform: 'translate(' + spot[0] + ' ' + spot[1] + ') rotate(' + spot[2] + ') scale(' + size + ')' });
      var open = svgElement('g', { class: 'leaf__open' });
      open.appendChild(svgElement('path', { d: 'M-34 0C-18 -17 14 -18 34 0C14 17 -18 16 -34 0Z' }));
      open.appendChild(svgElement('path', { class: 'leaf__vein', d: 'M-30 0C-10 -2 10 -2 30 0' }));
      leaf.appendChild(svgElement('path', { class: 'leaf__rolled', d: 'M-13 0C-8 -6 8 -6 13 0C8 5 -8 5 -13 0Z' }));
      leaf.appendChild(open);
      group.appendChild(leaf);
    });
    if (key === 'camellia') {
      // 위치는 바깥 g의 transform 속성에 둔다 — 꽃잎 자체의 CSS transform(펴짐)이 속성을 덮어쓰기 때문
      PETAL_SPOTS.forEach(function (spot) {
        var petal = svgElement('g', { transform: 'translate(' + spot[0] + ' ' + spot[1] + ') rotate(' + spot[2] + ')' });
        petal.appendChild(svgElement('path', { class: 'petal', d: 'M0 -20C14 -20 18 2 0 12C-18 2 -14 -20 0 -20Z' }));
        group.appendChild(petal);
      });
    }
    leafLayer.appendChild(group);
  });

  /* ---------- 6. 그리기 ---------- */
  var CURVE_END = 360; // 그래프 가로축 끝(초) — 시간 슬라이더 최댓값과 같다

  var describeCup = function (result) {
    var depth = result.over > 0.5 ? '너무 진하게 우러난'
      : result.over > 0.1 ? '진하게 우러난'
      : result.steeped > 0.9 ? '알맞게 우러난'
      : result.steeped > 0.4 ? '연하게 우러난' : '거의 맑은';
    var leaves = result.unfurl > 0.95 ? '찻잎이 다 펴졌습니다'
      : result.unfurl > 0.3 ? '찻잎이 펴지는 중입니다' : '찻잎이 아직 말려 있습니다';
    var label = state.tea.name + ', ' + depth + ' ' + state.tea.taste.hue + ' 찻물. ' + leaves + '.';
    if (cup.getAttribute('aria-label') !== label) cup.setAttribute('aria-label', label);
  };

  var paint = function (seconds) {
    var result = brew(state.tea, Number(tempInput.value), seconds);
    stage.style.setProperty('--steeped', result.steeped.toFixed(3));
    stage.style.setProperty('--over', (result.over * 0.85).toFixed(3));
    stage.style.setProperty('--unfurl', result.unfurl.toFixed(3));
    ['umami', 'sweet', 'astr', 'aroma'].forEach(function (name) {
      // scale(0)은 선이 사라지고 역행렬도 없어서 아주 작은 값으로 남긴다
      radar.style.setProperty('--' + name, Math.max(0.02, result[name]).toFixed(3));
      tasteValues[name].textContent = score(result[name]);
    });
    curve.style.setProperty('--t', (seconds / CURVE_END).toFixed(4));
    curve.style.setProperty('--v-umami', result.umami.toFixed(3));
    curve.style.setProperty('--v-astr', result.astr.toFixed(3));
    describeCup(result);
  };

  var drawCurves = function (temp) {
    Object.keys(curveLines).forEach(function (name) {
      var d = '';
      for (var s = 0; s <= CURVE_END; s += 6) {
        d += (s ? 'L' : 'M') + s + ' ' + (100 - brew(state.tea, temp, s)[name] * 92).toFixed(2);
      }
      curveLines[name].setAttribute('d', d);
    });
  };

  var drawIdeal = function () {
    var ideal = brew(state.tea, state.tea.temp.mid, state.tea.time.mid);
    idealPath.setAttribute('d', 'M0 ' + (-ideal.astr).toFixed(3) + 'L' + ideal.umami.toFixed(3) + ' 0L0 ' +
      ideal.sweet.toFixed(3) + 'L' + (-ideal.aroma).toFixed(3) + ' 0Z');
    Object.keys(idealTasteValues).forEach(function (name) {
      idealTasteValues[name].textContent = score(ideal[name]);
    });
  };

  // 슬라이더 트랙에 권장 범위를 칠한다 (--lo·--hi는 0–1 비율)
  var setRange = function (input, range, hint, format) {
    var min = Number(input.min);
    var span = Number(input.max) - min;
    input.style.setProperty('--lo', ((range.min - min) / span).toFixed(4));
    input.style.setProperty('--hi', ((range.max - min) / span).toFixed(4));
    hint.textContent = '권장 ' + format(range.min) + '–' + format(range.max);
  };

  /* ---------- 7. 상태 ---------- */
  var state = { tea: null, mode: 'idle', duration: 0, startedAt: 0, timerId: 0 };
  var announced = '';
  var announceTimer = 0;

  var announce = function (text) { status.textContent = text; };

  var setTea = function (key, keepSettings) {
    state.tea = teas[key];
    stage.dataset.tea = key;
    lab.querySelectorAll('.liquor, .leaves').forEach(function (layer) {
      layer.classList.toggle('is-active', layer.dataset.tea === key);
    });
    if (!keepSettings) {
      tempInput.value = state.tea.temp.mid;
      timeInput.value = state.tea.time.mid;
    }
    setRange(tempInput, state.tea.temp, tempHint, function (v) { return v + '°C'; });
    setRange(timeInput, state.tea.time, timeHint, formatTime);
    curve.style.setProperty('--win-lo', (state.tea.time.min / CURVE_END).toFixed(4));
    curve.style.setProperty('--win-span', ((state.tea.time.max - state.tea.time.min) / CURVE_END).toFixed(4));
    drawIdeal();
  };

  var showVerdict = function (result) {
    verdict.dataset.tone = result.tone;
    verdictTag.textContent = result.tag;
    verdictText.textContent = result.text;
    // 슬라이더를 움직이는 동안 매번 읽지 않도록, 멈춘 뒤 판정이 바뀌었을 때만 알린다
    window.clearTimeout(announceTimer);
    announceTimer = window.setTimeout(function () {
      if (result.tag === announced) return;
      announced = result.tag;
      announce(result.tag + '. ' + result.text);
    }, 800);
  };

  var toIdle = function () {
    state.mode = 'idle';
    lab.dataset.state = 'idle';
    controls.disabled = false;
    resetButton.disabled = false;
    startButton.textContent = '우리기 시작';
    stage.style.setProperty('--progress', 0);
    document.title = baseTitle;
  };

  // 조건이 바뀌면 '그 시간만큼 우렸을 때'를 미리 보여 준다
  var update = function () {
    if (state.mode === 'done') toIdle();
    var temp = Number(tempInput.value);
    var seconds = Number(timeInput.value);

    tempValue.textContent = temp + '°C';
    tempInput.setAttribute('aria-valuetext', temp + '도');
    timeValue.textContent = formatTime(seconds);
    timeInput.setAttribute('aria-valuetext', formatTime(seconds));
    chip.textContent = '미리보기 · ' + formatTime(seconds) + ' 뒤 찻잔';
    timerValue.textContent = clock(seconds);
    stage.style.setProperty('--steam', clamp((temp - 55) / 45, 0.1, 1).toFixed(2));

    drawCurves(temp);
    paint(seconds);
    showVerdict(judge(state.tea, temp, seconds));
  };

  /* ---------- 8. 타이머 ---------- */
  // 백그라운드 탭에서도 끝을 놓치지 않도록 rAF 대신 interval + 경과 시간 계산
  var tick = function () {
    var elapsed = Math.min(state.duration, (performance.now() - state.startedAt) / 1000);
    var remaining = clock(Math.ceil(state.duration - elapsed));
    paint(elapsed);
    stage.style.setProperty('--progress', (elapsed / state.duration).toFixed(4));
    if (timerValue.textContent !== remaining) {
      timerValue.textContent = remaining;
      document.title = remaining + ' · ' + state.tea.name + ' 우리는 중 — ' + baseTitle;
    }
    if (elapsed >= state.duration) finish();
  };

  var start = function () {
    prepareSound();
    state.mode = 'running';
    state.duration = Number(timeInput.value);
    state.startedAt = performance.now();
    lab.dataset.state = 'running';
    controls.disabled = true;
    resetButton.disabled = true;
    startButton.textContent = '멈추기';
    chip.textContent = '우리는 중';
    window.clearTimeout(announceTimer);
    announce(state.tea.name + ' 우리기를 시작했습니다. ' + formatTime(state.duration) + ' 뒤에 알려 드립니다.');
    tick();
    state.timerId = window.setInterval(tick, 250);
  };

  var finish = function () {
    window.clearInterval(state.timerId);
    state.mode = 'done';
    lab.dataset.state = 'done';
    controls.disabled = false;
    resetButton.disabled = false;
    startButton.textContent = '다시 우리기';
    chip.textContent = '다 우러났습니다';
    document.title = '다 우러났습니다 · ' + baseTitle;
    announce(state.tea.name + josa(state.tea.name, '이', '가') + ' 다 우러났습니다. 찻잎을 건져 주세요.');
    ring();
  };

  var stop = function () {
    window.clearInterval(state.timerId);
    toIdle();
    update();
    announce('멈췄습니다.');
  };

  /* ---------- 9. 알림 소리 — 파일 없이 합성한 종소리 ---------- */
  var AudioContextClass = window.AudioContext || window.webkitAudioContext;
  var audio = null;
  if (!AudioContextClass) lab.querySelector('#brew-sound-label').hidden = true;

  // 브라우저는 사용자가 누른 순간에만 소리를 허락한다 — 시작 버튼을 누를 때 미리 연다
  var prepareSound = function () {
    if (!soundInput.checked || !AudioContextClass) return;
    audio = audio || new AudioContextClass();
    if (audio.state === 'suspended') audio.resume();
  };

  var ring = function () {
    if (!soundInput.checked || !audio) return;
    var now = audio.currentTime;
    [[659.25, 0.2], [987.77, 0.12], [1318.5, 0.06]].forEach(function (partial) {
      var osc = audio.createOscillator();
      var gain = audio.createGain();
      osc.frequency.value = partial[0];
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(partial[1], now + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 2.8);
      osc.connect(gain);
      gain.connect(audio.destination);
      osc.start(now);
      osc.stop(now + 3);
    });
    if (navigator.vibrate) navigator.vibrate([120, 80, 120]);
  };

  /* ---------- 10. 이벤트 ---------- */
  teaPicker.addEventListener('change', function (e) {
    if (!e.target.matches('input[name="tea"]')) return;
    setTea(e.target.value);
    update();
  });
  tempInput.addEventListener('input', update);
  timeInput.addEventListener('input', update);
  soundInput.addEventListener('change', prepareSound);

  resetButton.addEventListener('click', function () {
    tempInput.value = state.tea.temp.mid;
    timeInput.value = state.tea.time.mid;
    update();
  });

  startButton.addEventListener('click', function () {
    if (state.mode === 'running') stop();
    else start();
  });

  // 그래프 위 포인터: 그 시간의 맛을 보여 주고, 누르면 시간 슬라이더를 맞춘다 (키보드는 슬라이더로 같은 일을 한다)
  var trackBox = null;
  var timeAt = function (e) {
    trackBox = trackBox || curveTrack.getBoundingClientRect();
    var ratio = clamp((e.clientX - trackBox.left) / trackBox.width, 0, 1);
    return Math.round(ratio * CURVE_END / 10) * 10;
  };
  curveTrack.addEventListener('pointerenter', function () { trackBox = curveTrack.getBoundingClientRect(); });
  curveTrack.addEventListener('pointermove', function (e) {
    var seconds = timeAt(e);
    var result = brew(state.tea, Number(tempInput.value), seconds);
    curve.style.setProperty('--h', (seconds / CURVE_END).toFixed(4));
    hover.classList.toggle('is-flipped', seconds / CURVE_END > 0.5);
    tipTime.textContent = formatTime(seconds);
    tipValues.textContent = '감칠맛 ' + score(result.umami) + ' · 떫은맛 ' + score(result.astr);
    curve.classList.add('is-hovering');
  });
  curveTrack.addEventListener('pointerleave', function () {
    curve.classList.remove('is-hovering');
    trackBox = null;
  });
  curveTrack.addEventListener('click', function (e) {
    if (state.mode === 'running') return;
    timeInput.value = clamp(timeAt(e), Number(timeInput.min), Number(timeInput.max));
    update();
  });

  /* ---------- 11. 시작 ---------- */
  // 새로 고침 뒤 브라우저가 되살린 선택값이 있으면 그대로 쓴다
  var checked = teaPicker.querySelector('input[name="tea"]:checked') || teaPicker.querySelector('input[name="tea"]');
  setTea(checked.value, true);
  update();
  announced = verdictTag.textContent;
  window.clearTimeout(announceTimer);
})();
