"use strict";

/* ===== 1. 점수 기준 (합계 100점) ===== */
const POINTS = { sleep: 20, item: 30, routine: 50 };
const PERFECT = 100;        // 이 점수를 채우면 연속 기록으로 인정
const MAX_ROUTINES = 20;

// Teachable Machine 모델과 준비물 (모델의 클래스 이름과 같아야 합니다)
const MODEL_URL = "https://teachablemachine.withgoogle.com/models/adN94E9aC/";
const ITEMS = ["지갑", "시계", "이어폰"];
const CONFIDENCE = 0.85;    // 평균 확률이 이 이상이어야 인정
const SAMPLES = 10;         // 버튼을 누르면 이만큼 여러 번 판정해 평균을 냅니다

const STORAGE_KEY = "haru-routine";
const WEEKDAYS = ["일", "월", "화", "수", "목", "금", "토"];

const $ = (id) => document.getElementById(id);

/* ===== 2. 저장과 날짜 ===== */
const defaults = {
  goal: 450,                // 수면 목표(분)
  routines: [
    { id: "r1", name: "일어나서 이불 정리" },
    { id: "r2", name: "물 한 잔 마시기" },
    { id: "r3", name: "스트레칭 10분" },
    { id: "r4", name: "책 10쪽 읽기" },
    { id: "r5", name: "방 정리 5분" }
  ],
  days: {}                  // 날짜별 기록
};

let data = load();
let editingRoutine = null;  // 수정 중인 루틴의 id
let today = dateKey();

function load() {
  try {
    return { ...structuredClone(defaults), ...JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}") };
  } catch {
    return structuredClone(defaults);
  }
}

function save() {
  day().score = getScore().total;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch {
    // 저장이 막힌 환경에서도 화면은 계속 사용할 수 있습니다.
  }
}

// offset: 0은 오늘, -1은 어제
function dateKey(offset = 0) {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((n) => String(n).padStart(2, "0")).join("-");
}

function day() {
  data.days[today] ??= { bed: "", wake: "", done: [], score: 0 };
  data.days[today].items ??= {};   // 예전 기록에도 준비물 칸을 만듭니다.
  return data.days[today];
}

const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

/* ===== 3. 점수 계산 ===== */

// 점수를 개수만큼 나눕니다. 50점을 3개로 나누면 17, 17, 16점입니다.
function split(points, count) {
  return Array.from({ length: count }, (_, i) => Math.floor(points / count) + (i < points % count ? 1 : 0));
}

// 자정을 넘겨도 정확하게 계산합니다. 23:30 → 07:00은 450분입니다.
function sleepMinutes({ bed, wake }) {
  if (!bed || !wake || bed === wake) return null;
  const toMinutes = (time) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
  return (toMinutes(wake) - toMinutes(bed) + 1440) % 1440;
}

// 목표와 30분 이내로 차이 나면 만점, 그 뒤로 15분마다 2점씩 줄어듭니다.
function sleepScore(minutes) {
  if (minutes === null) return 0;
  const over = Math.max(0, Math.abs(minutes - data.goal) - 30);
  return Math.max(0, POINTS.sleep - Math.ceil(over / 15) * 2);
}

function getScore() {
  const d = day();
  const sum = (points, list, isDone) =>
    split(points, list.length).reduce((total, p, i) => total + (isDone(list[i]) ? p : 0), 0);
  const sleep = sleepScore(sleepMinutes(d));
  const item = sum(POINTS.item, ITEMS, (name) => d.items[name]);
  // 루틴 점수는 달성률에 비례합니다. 5개 중 3개면 60%, 50점의 60%인 30점입니다.
  const done = data.routines.filter((r) => d.done.includes(r.id)).length;
  const routine = data.routines.length ? Math.round((done / data.routines.length) * POINTS.routine) : 0;
  return { sleep, item, routine, total: sleep + item + routine };
}

// 값을 바꾸고, 저장하고, 점수가 오르면 효과를 보여 줍니다.
// source는 점수를 얻은 곳이고, 효과가 그 자리에서 터집니다.
function update(change, source = () => $("score")) {
  const before = getScore().total;
  change(day());
  save();
  render();
  const total = getScore().total;
  const diff = total - before;
  if (diff) showGain(diff);
  if (diff > 0) showEffect(diff, source() || $("score"));
  if (total === PERFECT && before < PERFECT) celebrate();
}

let gainTimer;
function showGain(diff) {
  $("gain").textContent = `${diff > 0 ? "+" : "−"}${Math.abs(diff)}점`;
  clearTimeout(gainTimer);
  gainTimer = setTimeout(() => { $("gain").textContent = ""; }, 1800);
}

/* ----- 점수 효과 ----- */
const COLORS = ["#ffcf4a", "#ff8f5e", "#3b3f9c", "#8fd0ff", "#f4977a"];
const calm = matchMedia("(prefers-reduced-motion: reduce)");   // 움직임 줄이기 설정

// 점수를 얻은 자리에서 색종이가 터지고 "+10점"이 떠오릅니다.
function showEffect(diff, source) {
  const box = source.getBoundingClientRect();
  const x = box.left + Math.min(box.width / 2, 120);
  const y = box.top + box.height / 2;
  const label = el("span", "float-score", `+${diff}점`);
  label.setAttribute("aria-hidden", "true");
  label.style.left = `${x}px`;
  label.style.top = `${y}px`;
  document.body.append(label);
  label.animate(
    [{ opacity: 0, translate: "0 0" }, { opacity: 1, translate: calm.matches ? "0 0" : "0 -40px", offset: .3 }, { opacity: 0, translate: calm.matches ? "0 0" : "0 -80px" }],
    { duration: 1300, easing: "ease-out" }
  ).onfinish = () => label.remove();
  if (calm.matches) return;
  $("score").animate([{ scale: 1 }, { scale: 1.18 }, { scale: 1 }], { duration: 450, easing: "ease-out" });
  confetti(22, x, y, 130);
}

function confetti(count, x, y, spread) {
  const parent = $("celebrate").open ? $("celebrate") : document.body;
  for (let i = 0; i < count; i++) {
    const piece = el("i", "confetti");
    const angle = Math.random() * Math.PI * 2;
    const distance = spread * (.4 + Math.random() * .6);
    const dx = Math.cos(angle) * distance;
    const dy = Math.sin(angle) * distance - spread * .4;
    piece.style.cssText = `left:${x}px;top:${y}px;background:${COLORS[i % COLORS.length]}`;
    parent.append(piece);
    piece.animate(
      [{ transform: "none", opacity: 1 },
       { transform: `translate(${dx}px, ${dy}px) rotate(${Math.random() * 360}deg)`, opacity: 1, offset: .5 },
       { transform: `translate(${dx * 1.2}px, ${dy + spread}px) rotate(${Math.random() * 720}deg)`, opacity: 0 }],
      { duration: 1100 + Math.random() * 600, easing: "cubic-bezier(.2, .7, .4, 1)" }
    ).onfinish = () => piece.remove();
  }
}

// 100점을 채운 날이 며칠째 이어지는지 셉니다.
const perfectStreak = () => countStreak((record) => (record?.score ?? 0) >= PERFECT);

function celebrate() {
  $("celebrateDays").textContent = `${perfectStreak()}일 연속으로`;
  $("celebrate").showModal();
  if (calm.matches) return;
  [.2, .5, .8].forEach((x, i) =>
    setTimeout(() => confetti(45, innerWidth * x, innerHeight * .35, 260), i * 250));
}

/* ===== 4. 화면 그리기 ===== */

// 입력한 글자가 HTML로 실행되지 않도록 textContent로만 넣습니다.
function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  if (tag === "button") node.type = "button";
  return node;
}

function button(className, text, label, onClick) {
  const node = el("button", className, text);
  if (label) node.setAttribute("aria-label", label);
  node.addEventListener("click", onClick);
  return node;
}

const CHECK_ICON = '<svg viewBox="0 0 18 14" aria-hidden="true"><path d="M2 7l5 5 9-10" fill="none" stroke="#1d2440" stroke-width="3"/></svg>';

const duration = (m) => [Math.floor(m / 60) && `${Math.floor(m / 60)}시간`, m % 60 && `${m % 60}분`].filter(Boolean).join(" ") || "0분";

function checkButton(done, key, parts, onClick) {
  const node = button("check", undefined, null, onClick);
  node.dataset.key = key;
  node.setAttribute("aria-pressed", done);
  const box = el("span", "box");
  box.innerHTML = CHECK_ICON;
  node.append(box, ...parts);
  return node;
}

function render() {
  // 목록을 다시 그려도 누르던 버튼에 포커스를 돌려줍니다.
  const focused = document.activeElement?.dataset?.key;
  const score = getScore();
  renderScore(score);
  renderSleep(score.sleep);
  renderItems(score.item);
  renderRoutines(score.routine);
  renderWeek();
  if (focused) document.querySelector(`[data-key="${focused}"]`)?.focus({ preventScroll: true });
}

function renderScore({ total }) {
  const level = Math.min(4, Math.floor(total / 20));
  const messages = [
    "하나만 해도 해가 뜨기 시작해요.",
    "하루가 움직이기 시작했어요.",
    "절반쯤 왔어요.",
    "거의 다 했어요.",
    total === PERFECT ? `${perfectStreak()}일 연속으로 루틴을 달성했어요!` : "오늘 정말 잘하고 있어요."
  ];
  const d = new Date();
  $("todayDate").textContent = `${d.getMonth() + 1}월 ${d.getDate()}일 ${WEEKDAYS[d.getDay()]}요일`;
  $("score").textContent = total;
  $("scoreMessage").textContent = messages[level];
  $("sky").dataset.level = level;
  $("sky").style.setProperty("--rise", total / 100);
}

function renderSleep(points) {
  const d = day();
  const minutes = sleepMinutes(d);
  if (document.activeElement !== $("bedTime")) $("bedTime").value = d.bed;
  if (document.activeElement !== $("wakeTime")) $("wakeTime").value = d.wake;
  $("sleepPoints").textContent = points;
  $("goalText").textContent = duration(data.goal);
  $("goalDown").disabled = data.goal <= 240;
  $("goalUp").disabled = data.goal >= 720;

  if (minutes === null) {
    $("sleepLength").textContent = "아직 기록 전";
    $("sleepNote").textContent = d.bed && d.bed === d.wake ? "두 시각이 같아요. 다시 확인하세요." : "두 시각을 넣으면 자동으로 계산해요.";
  } else {
    const diff = minutes - data.goal;
    $("sleepLength").textContent = duration(minutes);
    $("sleepNote").textContent = Math.abs(diff) <= 30 ? "목표만큼 잘 잤어요." : `목표보다 ${duration(Math.abs(diff))} ${diff < 0 ? "적게" : "많이"} 잤어요.`;
  }

  drawChart("sleepChart", (record) => {
    const m = record ? sleepMinutes(record) : null;
    return { value: m ?? 0, max: 720, label: m === null ? "" : (m / 60).toFixed(1).replace(".0", ""), text: m === null ? "기록 없음" : duration(m) };
  });
}

function renderRoutines(points) {
  const d = day();
  const done = data.routines.filter((r) => d.done.includes(r.id)).length;
  const percent = data.routines.length ? Math.round((done / data.routines.length) * 100) : 0;
  $("routinePoints").textContent = points;
  $("routineBar").style.width = `${percent}%`;
  $("routinePercent").textContent = `${data.routines.length}개 중 ${done}개 완료, ${percent}% 달성`;

  $("routineList").replaceChildren(...data.routines.map((routine) => {
    const row = el("li");
    if (editingRoutine === routine.id) {
      row.append(routineEditor(routine));
      return row;
    }
    const isDone = d.done.includes(routine.id);
    const name = el("span", "name", routine.name);
    const days = routineStreak(routine.id);
    if (days >= 2) name.append(el("small", "", `${days}일째 이어 가는 중`));
    row.append(
      checkButton(isDone, "check-" + routine.id, [name], () => update((t) => {
        t.done = isDone ? t.done.filter((id) => id !== routine.id) : [...t.done, routine.id];
      }, () => document.querySelector(`[data-key="check-${routine.id}"]`))),
      button("small", "수정", `${routine.name} 수정`, () => { editingRoutine = routine.id; render(); $("routineList").querySelector("input").focus(); }),
      button("small", "삭제", `${routine.name} 삭제`, () => removeRoutine(routine))
    );
    return row;
  }));
  if (!data.routines.length) $("routineList").append(el("li", "empty", "매일 하고 싶은 일을 추가하세요."));
}

function routineEditor(routine) {
  const form = el("form", "edit-form");
  const input = el("input");
  const submit = el("button", "main", "저장");
  input.type = "text"; input.value = routine.name; input.maxLength = 20; input.required = true;
  input.setAttribute("aria-label", "루틴 이름");
  submit.type = "submit";
  form.append(input, submit);
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    if (!input.value.trim()) return;
    editingRoutine = null;
    update(() => { routine.name = input.value.trim(); });
  });
  form.addEventListener("keydown", (e) => { if (e.key === "Escape") { editingRoutine = null; render(); } });
  return form;
}

// 삭제한 루틴은 되돌리기를 누르면 원래 자리로 돌아옵니다.
function removeRoutine(routine) {
  const index = data.routines.indexOf(routine);
  update(() => data.routines.splice(index, 1));
  $("routineNote").textContent = `‘${routine.name}’ 루틴을 삭제했어요.`;
  $("undoBtn").hidden = false;
  $("undoBtn").onclick = () => {
    update(() => data.routines.splice(index, 0, routine));
    clearRoutineNote();
  };
}

function clearRoutineNote() {
  $("routineNote").textContent = "";
  $("undoBtn").hidden = true;
}

function renderItems(points) {
  const items = day().items;
  const worth = split(POINTS.item, ITEMS.length);
  $("itemPoints").textContent = points;
  $("itemList").replaceChildren(...ITEMS.map((name, i) => {
    const row = el("li");
    const info = el("div", items[name] ? "item done" : "item");
    const box = el("span", "box");
    const text = el("span", "", name);
    box.innerHTML = CHECK_ICON;
    text.append(el("small", "", items[name] ? `${items[name]} 확인` : "확인 전"));
    info.append(box, text);
    row.append(info, el("span", "worth", `${items[name] ? "+" : ""}${worth[i]}점`));
    if (items[name]) row.append(button("small", "취소", `${name} 확인 취소`, () => { itemNote(`${name} 확인을 취소했어요.`); update((d) => { delete d.items[name]; }); }));
    return row;
  }));
}

// 오늘 아직 안 했다면 어제까지의 연속 일수를 셉니다.
function countStreak(isGood) {
  let offset = isGood(data.days[today]) ? 0 : -1;
  let count = 0;
  while (isGood(data.days[dateKey(offset)])) { count++; offset--; }
  return count;
}
const routineStreak = (id) => countStreak((record) => Boolean(record?.done.includes(id)));

function renderWeek() {
  const streak = perfectStreak();
  $("streak").textContent = streak ? `100점 ${streak}일 연속` : "100점을 채우면 연속 기록이 시작돼요";
  drawChart("scoreChart", (record) => {
    const score = record?.score ?? 0;
    return { value: score, max: 100, label: record ? String(score) : "", text: `${score}점` };
  });
}

// 최근 7일 막대 그래프
function drawChart(id, read) {
  $(id).replaceChildren(...[-6, -5, -4, -3, -2, -1, 0].map((offset) => {
    const key = dateKey(offset);
    const { value, max, label, text } = read(data.days[key]);
    const name = WEEKDAYS[new Date(key + "T00:00").getDay()];
    const bar = el("div", offset === 0 ? "bar today" : "bar");
    const track = el("div", "track");
    const fill = el("i");
    fill.style.height = `${Math.min(100, (value / max) * 100)}%`;
    track.append(fill);
    bar.setAttribute("role", "img");
    bar.setAttribute("aria-label", `${name}요일 ${text}`);
    bar.append(el("span", "", label || "-"), track, el("span", "", offset === 0 ? "오늘" : name));
    return bar;
  }));
}

/* ===== 5. 준비물 확인: Teachable Machine ===== */
const ai = { model: null, webcam: null, session: 0 };
const itemNote = (text) => { $("itemNote").textContent = text; };

async function startCamera() {
  if (typeof tmImage === "undefined") return itemNote("AI를 불러오지 못했어요. 인터넷 연결을 확인하고 새로고침하세요.");
  $("cameraBtn").disabled = true;
  try {
    itemNote("AI 모델을 불러오는 중이에요…");
    ai.model ??= await tmImage.load(MODEL_URL + "model.json", MODEL_URL + "metadata.json");
  } catch (error) {
    console.error(error);
    $("cameraBtn").disabled = false;
    return itemNote("AI 모델을 찾지 못했어요. MODEL_URL 주소를 확인하세요.");
  }
  try {
    itemNote("카메라를 켜는 중이에요…");
    ai.webcam = new tmImage.Webcam(224, 224, true);   // 너비, 높이, 좌우 반전
    await ai.webcam.setup();
    await ai.webcam.play();
  } catch (error) {
    console.warn(error);
    stopCamera();
    return itemNote(error?.name === "NotFoundError"
      ? "연결된 카메라를 찾지 못했어요."
      : "카메라를 켜지 못했어요. 주소창에서 카메라 권한을 허용했는지 확인하세요.");
  }
  $("camera").replaceChildren(ai.webcam.canvas);
  $("cameraBtn").hidden = true;
  $("stopBtn").hidden = false;
  $("checkBtn").disabled = false;
  itemNote("물건을 화면 가득 보여 주고 ‘준비물 확인’을 누르세요.");
  loop(++ai.session);
}

function stopCamera() {
  ai.session++;
  try { ai.webcam?.stop(); } catch { /* 카메라가 켜지기 전이면 무시 */ }
  ai.webcam = null;
  $("camera").replaceChildren();
  $("cameraBtn").hidden = false;
  $("cameraBtn").disabled = false;
  $("stopBtn").hidden = true;
  $("checkBtn").disabled = true;
  $("lens").style.setProperty("--hold", 0);
}

// 카메라 화면을 계속 새로 그립니다.
function loop(session) {
  if (session !== ai.session) return;
  ai.webcam.update();
  requestAnimationFrame(() => loop(session));
}

// '준비물 확인' 버튼: 여러 번 판정한 평균으로 어떤 물건인지 정합니다.
async function checkItem() {
  const session = ai.session;
  const total = {};
  $("checkBtn").disabled = true;
  itemNote("확인하는 중이에요. 그대로 들고 계세요…");
  try {
    for (let i = 1; i <= SAMPLES; i++) {
      for (const { className, probability } of await ai.model.predict(ai.webcam.canvas)) {
        total[className] = (total[className] ?? 0) + probability / SAMPLES;
      }
      await new Promise((resolve) => setTimeout(resolve, 80));
      if (session !== ai.session) return;      // 확인하는 사이에 카메라를 끈 경우
      $("lens").style.setProperty("--hold", i / SAMPLES);
    }
  } catch (error) {
    console.error(error);
    total.error = 0;
  }
  $("checkBtn").disabled = false;
  $("lens").style.setProperty("--hold", 0);

  const [name, probability] = Object.entries(total).sort((a, b) => b[1] - a[1])[0];
  if (!ITEMS.includes(name) || probability < CONFIDENCE) {
    return itemNote("준비물을 알아보지 못했어요. 더 가까이 보여 주고 다시 눌러 주세요.");
  }
  if (day().items[name]) return itemNote(`이미 확인한 준비물이에요: ${name}`);

  const now = new Date();
  update((d) => {
    d.items[name] = [now.getHours(), now.getMinutes()].map((n) => String(n).padStart(2, "0")).join(":");
  }, () => $("lens"));
  const left = ITEMS.filter((item) => !day().items[item]);
  if (left.length) return itemNote(`${name} 확인! 남은 준비물: ${left.join(", ")}`);
  stopCamera();
  itemNote("준비물을 모두 챙겼어요!");
}

/* ===== 6. 이벤트 연결 ===== */
$("bedTime").addEventListener("change", (e) => update((d) => { d.bed = e.target.value; }, () => $("sleepLength")));
$("wakeTime").addEventListener("change", (e) => update((d) => { d.wake = e.target.value; }, () => $("sleepLength")));
$("goalDown").addEventListener("click", () => update(() => { data.goal = Math.max(240, data.goal - 30); }));
$("goalUp").addEventListener("click", () => update(() => { data.goal = Math.min(720, data.goal + 30); }));

$("routineForm").addEventListener("submit", (e) => {
  e.preventDefault();
  const name = $("routineText").value.trim();
  if (!name) return;
  clearRoutineNote();
  if (data.routines.length >= MAX_ROUTINES) {
    $("routineNote").textContent = `루틴은 ${MAX_ROUTINES}개까지 넣을 수 있어요.`;
    return;
  }
  update(() => data.routines.push({ id: newId(), name }));
  $("routineText").value = "";
  $("routineText").focus();
});

$("cameraBtn").addEventListener("click", startCamera);
$("stopBtn").addEventListener("click", () => { stopCamera(); itemNote("카메라를 껐어요."); });
$("checkBtn").addEventListener("click", checkItem);
$("celebrateBtn").addEventListener("click", () => $("celebrate").close());

// 자정이 지나면 새 하루를 시작합니다.
setInterval(() => {
  if (today === dateKey()) return;
  today = dateKey();
  editingRoutine = null;
  render();
}, 10000);

render();
