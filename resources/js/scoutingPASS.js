// Builds the scouting form from a season config file and exports what was entered.
// Based on ScoutingPASS by FRC team 2451, PWNAGE. Rewritten for FRC team 4564.
//
// The order and values returned by exportData() are read by the team's import
// tools. Changing them changes the columns in every export.
"use strict";

const TEAM = "4564";
const SECTIONS = [
  ["prematch", "Pre-match"],
  ["auton", "Auto"],
  ["teleop", "Teleop"],
  ["endgame", "Endgame"],
  ["postmatch", "Wrap-up"],
];
const KEEP_ON_CLEAR = ["s", "e", "l"];
const CHECKBOX_VALUES = { YN: ["Y", "N"], TF: ["T", "F"], 10: ["1", "0"] };

const $ = (id) => document.getElementById(id);

const state = {
  config: null,
  pit: false,
  fields: new Map(), // code -> { code, spec, el, get(), set(), reset() }, in config order
  panels: [],
  current: 0,
  saved: true,
};

// ---------- Small helpers ----------

function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (key.startsWith("on")) el.addEventListener(key.slice(2), value);
    else if (key in el && key !== "list") el[key] = value;
    else el.setAttribute(key, value);
  }
  el.append(...children);
  return el;
}

// Config text may hold old layout tags such as <br>. Show it as plain text.
function plain(text) {
  const clean = String(text ?? "").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
  return clean.charAt(0).toUpperCase() + clean.slice(1);
}

const isTrue = (value) => String(value).toLowerCase() === "true";
const valueOf = (code) => state.fields.get(code)?.get() ?? "";

function changed() {
  state.saved = false;
  updateBumper();
}

// ---------- Field types ----------
// Each builder returns { el, get, set, reset }.

function block(spec, ...content) {
  return h("div", { className: "field" }, ...content, errorSlot(spec));
}

function group(spec, ...content) {
  return h("fieldset", { className: "field", "aria-describedby": `error_${spec.code}` },
    h("legend", {}, plain(spec.name)), hint(spec), ...content, errorSlot(spec));
}

const hint = (spec) => (spec.tooltip ? h("p", { className: "hint" }, plain(spec.tooltip)) : "");
const errorSlot = (spec) => h("p", { className: "error", id: `error_${spec.code}`, hidden: true });

function inputField(spec) {
  const numeric = ["number", "match", "team"].includes(spec.type);
  const start = spec.type === "event" ? String(spec.defaultValue ?? "").toLowerCase() : String(spec.defaultValue ?? "");
  const input = h("input", {
    id: `input_${spec.code}`,
    type: numeric ? "number" : "text",
    value: start,
    disabled: isTrue(spec.disabled),
    "aria-describedby": `error_${spec.code}`,
  });
  if (numeric) input.inputMode = Number(spec.min) >= 0 ? "numeric" : "decimal";
  if (numeric) input.step = "any";
  if (spec.min !== undefined) input.min = spec.min;
  if (spec.max !== undefined) input.max = spec.max;
  if (spec.maxSize) input.maxLength = spec.maxSize;
  if (spec.type === "event") input.autocapitalize = "none";
  if (numeric) input.classList.add("short");

  const el = block(spec, h("label", { htmlFor: input.id }, plain(spec.name)), hint(spec), input);
  if (spec.type === "team") el.append(h("p", { className: "hint", id: "team-name", role: "status" }));
  return {
    el,
    get: () => input.value,
    set: (value) => { input.value = value; },
    reset: () => { input.value = start; },
  };
}

function choiceField(spec) {
  const multiple = spec.type === "checkbox";
  const inputs = Object.entries(spec.choices ?? {}).map(([value, text]) =>
    h("input", {
      id: `input_${spec.code}_${value}`, name: spec.code, value, "data-label": plain(text),
      type: multiple ? "checkbox" : "radio",
      defaultChecked: value === String(spec.defaultValue ?? ""),
    }));
  const options = inputs.map((input) => {
    const label = h("label", { className: "choice" }, input, h("span", {}, input.dataset.label));
    if (spec.type === "robot") label.classList.add(input.value.startsWith("r") ? "red" : "blue");
    return label;
  });
  // One tap picks a radio. A second tap on an optional one takes it back.
  if (!multiple && !isTrue(spec.required) && !spec.defaultValue) {
    for (const input of inputs) {
      let was = false;
      input.parentElement.addEventListener("pointerdown", () => { was = input.checked; });
      input.addEventListener("click", (event) => {
        if (was && event.detail > 0) { input.checked = false; changed(); }
        was = false;
      });
    }
  }
  const longest = Math.max(0, ...inputs.map((i) => i.dataset.label.length));
  const layout = spec.type === "robot" ? "pairs" : longest <= 12 && inputs.length <= 3 ? "row" : "stack";
  const checked = () => inputs.filter((i) => i.checked);
  return {
    el: group(spec, h("div", { className: `choices ${layout}` }, ...options)),
    get: () => checked().map((i) => i.value).join(" "),
    label: () => checked().map((i) => i.dataset.label).join(", "),
    set: (value) => inputs.forEach((i) => { i.checked = i.value === value; }),
    reset: () => inputs.forEach((i) => { i.checked = i.defaultChecked; }),
  };
}

function toggleField(spec) {
  const input = h("input", { id: `input_${spec.code}`, type: "checkbox", role: "switch" });
  const [on, off] = CHECKBOX_VALUES[state.config.checkboxAs] ?? CHECKBOX_VALUES.YN;
  return {
    el: h("div", { className: "field toggle-field" },
      h("label", { className: "toggle" }, h("span", {}, plain(spec.name)), input), hint(spec)),
    get: () => (input.checked ? on : off),
    set: (value) => { input.checked = value === on; },
    reset: () => { input.checked = false; },
  };
}

function counterField(spec) {
  const start = parseInt(spec.defaultValue, 10) || 0;
  let count = start;
  const name = plain(spec.name);
  const output = h("output", { id: `input_${spec.code}`, className: "count" }, String(count));
  const show = (value) => { count = Math.max(0, value); output.value = String(count); };
  const step = (by) => {
    show(count + by);
    if (by > 0) state.fields.get(spec.cycleTimer)?.newCycle?.();
    changed();
  };
  return {
    el: group(spec, h("div", { className: "counter" },
      h("button", { type: "button", className: "button", id: `minus_${spec.code}`, "aria-label": `Take one off ${name}`, onclick: () => step(-1) }, "−"),
      output,
      h("button", { type: "button", className: "button primary", id: `plus_${spec.code}`, "aria-label": `Add one to ${name}`, onclick: () => step(1) }, "+"))),
    get: () => String(count),
    set: (value) => show(parseInt(value, 10) || 0),
    reset: () => show(start),
  };
}

function timerField(spec) {
  const cycles = spec.type === "cycle";
  let banked = 0; // milliseconds from earlier runs
  let startedAt = null;
  let ticker = null;
  let laps = [];

  const elapsed = () => banked + (startedAt === null ? 0 : performance.now() - startedAt);
  const text = () => (elapsed() === 0 ? "0" : (elapsed() / 1000).toFixed(1));
  const output = h("output", { id: `input_${spec.code}`, className: "count", "aria-live": "off" }, "0");
  const lapList = h("output", { className: "laps", id: `display_${spec.code}` });
  const startButton = h("button", { type: "button", className: "button primary", id: `start_${spec.code}`, onclick: toggle }, "Start");
  const show = () => { output.value = text(); lapList.value = laps.length ? laps.join(", ") : "No cycles yet"; };

  function stop() {
    banked = elapsed();
    startedAt = null;
    clearInterval(ticker);
    startButton.textContent = "Start";
  }
  function toggle() {
    if (startedAt !== null) stop();
    else {
      startedAt = performance.now();
      ticker = setInterval(show, 100);
      startButton.textContent = "Stop";
    }
    show();
    changed();
  }
  function zero() { stop(); banked = 0; show(); }
  function newCycle() {
    if (Number(text()) > 0) laps.push(text());
    banked = 0;
    if (startedAt !== null) startedAt = performance.now();
    show();
    changed();
  }

  show();
  const buttons = h("div", { className: "button-row" }, startButton);
  if (cycles) {
    buttons.append(
      h("button", { type: "button", className: "button", id: `cycle_${spec.code}`, onclick: newCycle }, "New cycle"),
      h("button", { type: "button", className: "button", id: `undo_${spec.code}`, onclick: () => { laps.pop(); show(); changed(); } }, "Undo cycle"));
  }
  buttons.append(h("button", { type: "button", className: "button", id: `clear_${spec.code}`, onclick: () => { zero(); changed(); } }, "Reset"));

  return {
    el: group(spec, output, buttons, cycles ? lapList : ""),
    get: () => (cycles ? `[${laps.join(",")}]` : text()),
    set: () => {},
    reset: () => { laps = []; zero(); },
    newCycle: cycles ? newCycle : undefined,
  };
}

function imageField(spec) {
  const [columns, rows] = (spec.dimensions || "12 6").split(" ").map(Number);
  const allowed = spec.allowableResponses ? spec.allowableResponses.split(" ").map(Number) : null;
  const [, size, line, fill, filled] = (spec.shape || "circle 5 white white true").split(" ");
  let marks = []; // { box, x, y } with x and y as fractions of the image
  let flipped = false;

  const layer = h("div", { className: "marks" });
  const stage = h("div", { className: "stage", id: `canvas_${spec.code}`, onclick: pick },
    h("img", { src: spec.filename, alt: `${plain(spec.name)}. Tap a spot to mark it.`, draggable: false }), layer);

  function show() {
    layer.replaceChildren(...marks.map(({ x, y }) => {
      const dot = h("span", { className: "mark" });
      dot.style.left = `${x * 100}%`;
      dot.style.top = `${y * 100}%`;
      dot.style.width = dot.style.height = `${Math.max(12, Number(size) * 2 || 12)}px`;
      dot.style.borderColor = line || "white";
      dot.style.background = isTrue(filled) ? fill : "transparent";
      return dot;
    }));
  }
  function pick(event) {
    const rect = stage.getBoundingClientRect();
    let x = (event.clientX - rect.left) / rect.width;
    let y = (event.clientY - rect.top) / rect.height;
    if (flipped) { x = 1 - x; y = 1 - y; }
    const column = Math.min(columns, Math.max(1, Math.ceil(x * columns)));
    const row = Math.min(rows, Math.max(1, Math.ceil(y * rows)));
    const box = (row - 1) * columns + column;
    if (allowed && !allowed.includes(box)) return;

    const existing = marks.findIndex((m) => m.box === box);
    if (isTrue(spec.toggleClick) && existing >= 0) {
      marks.splice(existing, 1);
    } else {
      if (spec.clickRestriction === "one") marks = [{ box, x, y }];
      else if (spec.clickRestriction === "onePerBox") {
        if (existing < 0) marks.push({ box, x: (column - 0.5) / columns, y: (row - 0.5) / rows });
      } else marks.push({ box, x, y });
      state.fields.get(spec.cycleTimer)?.newCycle?.();
    }
    show();
    changed();
  }

  const buttons = h("div", { className: "button-row" });
  if (String(spec.showUndo).toLowerCase() !== "false") {
    buttons.append(h("button", { type: "button", className: "button", id: `undo_${spec.code}`, onclick: () => { marks.pop(); show(); changed(); } }, "Undo"));
  }
  if (String(spec.showFlip).toLowerCase() !== "false") {
    buttons.append(h("button", { type: "button", className: "button", id: `flip_${spec.code}`, onclick: () => { flipped = !flipped; stage.classList.toggle("flipped", flipped); } }, "Flip image"));
  }
  return {
    el: group(spec, stage, buttons),
    get: () => `[${marks.map((m) => m.box).join(",")}]`,
    set: () => {},
    reset: () => { marks = []; show(); },
  };
}

const BUILDERS = {
  text: inputField, scouter: inputField, event: inputField,
  number: inputField, match: inputField, team: inputField,
  radio: choiceField, level: choiceField, robot: choiceField,
  checkbox: (spec) => (spec.choices ? choiceField(spec) : toggleField(spec)),
  bool: toggleField, pass_fail: toggleField,
  counter: counterField, timer: timerField, cycle: timerField,
  clickable_image: imageField, field_image: imageField,
};

// ---------- Building the page ----------

function notice(message) {
  $("scoutingForm").prepend(h("p", { className: "notice", role: "alert" }, message));
}

function readConfig() {
  const config = typeof config_data === "string" ? JSON.parse(config_data) : config_data;
  config.checkboxAs = config.checkboxAs in CHECKBOX_VALUES ? config.checkboxAs : "YN";
  return config;
}

function build(config) {
  // Pit scouting is a single page.
  const sections = state.pit ? [["prematch", "Robot"]] : SECTIONS;
  const problems = [];
  for (const [key, title] of sections) {
    const specs = config[key] ?? [];
    if (!specs.length) continue;
    const panel = h("section", { className: "panel", id: key, "aria-labelledby": `${key}-title`, hidden: true },
      h("h2", { id: `${key}-title`, tabIndex: -1 }, title));
    for (const spec of specs) {
      const make = BUILDERS[spec.type];
      if (!spec.code || !make) {
        problems.push(`${spec.name ?? "A field"} has ${spec.code ? `an unknown type, "${spec.type}"` : "no code"}`);
        continue;
      }
      if (state.fields.has(spec.code)) {
        problems.push(`${spec.name} uses the code "${spec.code}", which another field already has`);
        continue;
      }
      const field = { code: spec.code, spec, panel: state.panels.length, ...make(spec) };
      state.fields.set(spec.code, field);
      panel.append(field.el);
    }
    $("scoutingForm").append(panel);
    state.panels.push({ el: panel, title });
  }
  state.panels.push({ el: $("export"), title: "Export" });
  if (problems.length) notice(`Check the config file. ${problems.join(". ")}.`);

  $("steps").replaceChildren(...state.panels.map(({ title }, i) =>
    h("button", { type: "button", onclick: () => go(i) }, title)));
}

// ---------- Moving between sections ----------

function validate() {
  let first = null;
  for (const field of state.fields.values()) {
    if (!isTrue(field.spec.required)) continue;
    const empty = ["", "[]"].includes(field.get().trim());
    setError(field, empty ? `Enter ${plain(field.spec.name).toLowerCase()} to continue.` : "");
    if (empty) first ??= field;
  }
  return first;
}

function setError(field, message) {
  const slot = $(`error_${field.code}`);
  if (!slot) return;
  slot.textContent = message;
  slot.hidden = !message;
  field.el.classList.toggle("invalid", Boolean(message));
  field.el.querySelector("input")?.setAttribute("aria-invalid", String(Boolean(message)));
}

function go(index) {
  if (index < 0 || index >= state.panels.length) return;
  if (index > 0) {
    const missing = validate();
    if (missing) {
      show(missing.panel);
      missing.el.querySelector("input, button")?.focus();
      return;
    }
  }
  show(index);
  state.panels[index].el.querySelector("h2").focus({ preventScroll: true });
}

function show(index) {
  state.current = index;
  state.panels.forEach(({ el }, i) => { el.hidden = i !== index; });
  [...$("steps").children].forEach((button, i) => {
    if (i === index) {
      button.setAttribute("aria-current", "step");
      button.scrollIntoView({ block: "nearest", inline: "nearest" });
    }
    else button.removeAttribute("aria-current");
  });
  const last = index === state.panels.length - 1;
  $("back").hidden = index === 0;
  $("next").textContent = last ? (state.pit ? "Scout next robot" : "Scout next match") : `Next: ${state.panels[index + 1].title}`;
  if (last) showExport();
  window.scrollTo(0, 0);
}

function updateBumper() {
  const team = valueOf("t");
  const robot = valueOf("r");
  const match = valueOf("m");
  $("bumper").dataset.alliance = robot.startsWith("r") ? "red" : robot.startsWith("b") ? "blue" : "";
  $("bumper-number").textContent = team || (state.pit ? "Enter a team number" : "Pick a robot");
  $("bumper").classList.toggle("empty", !team);
  const level = state.fields.get("l")?.label() || "Match";
  $("bumper-detail").replaceChildren(
    ...(state.pit ? ["Pit"] : [state.fields.get("r")?.label(), match && `${level} ${match}`])
      .filter(Boolean).map((text) => h("span", {}, text)));
}

// ---------- The Blue Alliance lookups ----------

function updateTeamName() {
  const label = $("team-name");
  if (!label) return;
  const team = valueOf("t");
  const name = team ? tba.teamName(team) : undefined;
  label.textContent = name ? name : name === null ? `Team ${team} isn't on this event's team list. Check the number.` : "";
}

function fillTeamFromSchedule() {
  const team = tba.teamAt(valueOf("l"), valueOf("m"), valueOf("r"));
  if (team) {
    state.fields.get("t")?.set(team);
    setError(state.fields.get("t"), "");
  }
  updateTeamName();
  updateBumper();
}

async function loadEvent() {
  const code = valueOf("e").trim().toLowerCase();
  if (!code || state.pit) return;
  await tba.load(code);
  if (!valueOf("t")) fillTeamFromSchedule();
  else updateTeamName();
}

// ---------- Export ----------

// Quotes, semicolons, pipes and line breaks would break the export format.
const clean = (value) => value.replace(/"/g, "").replace(/[;|]/g, "-").replace(/[\t\r\n]+/g, " ");
// A spreadsheet runs text that starts with one of these as a formula.
const noFormula = (value) => value.replace(/^[\s=+\-@]+/, "");
const TEXT_TYPES = ["text", "scouter", "event"];

function exportData(format) {
  const values = [...state.fields.values()].map((f) => [f.code, TEXT_TYPES.includes(f.spec.type) ? noFormula(clean(f.get())) : clean(f.get())]);
  if (format === "kvs") return values.map(([code, value]) => `${code}=${value}`).join(";");
  return values.map(([, value]) => value).join(format === "psv" ? "|" : "\t");
}

const qrData = () => exportData(state.config.dataFormat);

function drawQr(text) {
  const holder = $("qrcode");
  try {
    qrcode.stringToBytes = (s) => [...new TextEncoder().encode(s)];
    const qr = qrcode(0, "L");
    qr.addData(text, "Byte");
    qr.make();
    const count = qr.getModuleCount();
    const quiet = 4;
    let path = "";
    for (let row = 0; row < count; row++) {
      for (let col = 0; col < count; col++) {
        if (qr.isDark(row, col)) path += `M${col + quiet} ${row + quiet}h1v1h-1z`;
      }
    }
    const ns = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(ns, "svg");
    const full = count + quiet * 2;
    svg.setAttribute("viewBox", `0 0 ${full} ${full}`);
    svg.setAttribute("role", "img");
    svg.setAttribute("aria-label", "QR code holding this entry's data");
    svg.setAttribute("shape-rendering", "crispEdges");
    const shape = document.createElementNS(ns, "path");
    shape.setAttribute("d", path);
    svg.append(shape);
    holder.replaceChildren(svg);
  } catch {
    holder.replaceChildren(h("p", { className: "notice" }, "This entry is too long for a QR code. Save the export file instead."));
  }
}

function showExport() {
  const parts = state.pit
    ? [`Team ${valueOf("t")}`]
    : [`Team ${valueOf("t")}`, state.fields.get("r")?.label(), valueOf("m") && `match ${valueOf("m")}`, valueOf("e")];
  $("export-summary").textContent = parts.filter(Boolean).join(", ");
  $("export-status").textContent = "";
  $("copy-data").textContent = "Copy data";
  $("raw-data").textContent = qrData();
  drawQr(qrData());
}

function exportFilename(now = new Date()) {
  const two = (n) => String(n).padStart(2, "0");
  const date = `${now.getFullYear()}${two(now.getMonth() + 1)}${two(now.getDate())}`;
  const time = `${two(now.getHours())}${two(now.getMinutes())}${two(now.getSeconds())}`;
  return `${TEAM}_ScoutExport_${state.pit ? "Pit" : "Match"}_${date}_${time}.psv`;
}

async function saveFile() {
  const status = $("export-status");
  const name = exportFilename();
  const content = `${exportData("psv")}\n`;
  try {
    if (window.showSaveFilePicker) {
      const handle = await window.showSaveFilePicker({
        suggestedName: name,
        types: [{ description: "Pipe Separated Values", accept: { "text/plain": [".psv"] } }],
      });
      const file = await handle.createWritable();
      await file.write(content);
      await file.close();
      status.textContent = `Saved ${handle.name}`;
    } else {
      const url = URL.createObjectURL(new Blob([content], { type: "text/plain" }));
      const link = h("a", { href: url, download: name });
      document.body.append(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
      status.textContent = `Downloaded ${name}`;
    }
    state.saved = true;
  } catch (err) {
    status.textContent = err.name === "AbortError"
      ? "Not saved. Choose a location to save the file."
      : `Not saved: ${err.message}. Use the QR code or copy the data instead.`;
  }
}

async function copyData() {
  try {
    await navigator.clipboard.writeText(qrData());
    $("copy-data").textContent = "Copied";
    state.saved = true;
  } catch {
    document.querySelector("#export details").open = true;
    getSelection().selectAllChildren($("raw-data"));
    $("export-status").textContent = "Copying is blocked here. The data is selected below, so copy it from there.";
  }
}

function clearForm() {
  const match = parseInt(valueOf("m"), 10);
  for (const field of state.fields.values()) {
    if (!state.pit && KEEP_ON_CLEAR.includes(field.code)) continue;
    if (state.pit && field.code === "s") continue;
    field.reset();
    setError(field, "");
  }
  if (!state.pit) state.fields.get("m")?.set(Number.isNaN(match) ? "" : match + 1);
  state.saved = true;
  updateTeamName();
  updateBumper();
  go(0);
}

// ---------- Start ----------

function connectEvents() {
  const form = $("scoutingForm");
  form.addEventListener("submit", (event) => event.preventDefault());
  form.addEventListener("input", (event) => {
    changed();
    const code = event.target.name || event.target.id.replace("input_", "");
    const field = state.fields.get(code);
    if (field) setError(field, "");
    if (["l", "m", "r"].includes(code)) fillTeamFromSchedule();
    if (code === "t") updateTeamName();
  });
  form.addEventListener("change", (event) => { if (event.target.id === "input_e") loadEvent(); });

  $("back").addEventListener("click", () => go(state.current - 1));
  $("next").addEventListener("click", () => {
    if (state.current < state.panels.length - 1) go(state.current + 1);
    else if (state.saved) clearForm();
    else $("confirm-clear").showModal();
  });
  $("clear-cancel").addEventListener("click", () => $("confirm-clear").close());
  $("clear-confirm").addEventListener("click", () => { $("confirm-clear").close(); clearForm(); });
  $("save-file").addEventListener("click", saveFile);
  $("copy-data").addEventListener("click", copyData);

  // Swipe sideways to change section.
  let from = null;
  document.addEventListener("touchstart", (event) => {
    const touch = event.touches[0];
    const busy = event.touches.length > 1 || event.target.closest("input, .stage, dialog, pre");
    from = busy ? null : { x: touch.clientX, y: touch.clientY };
  }, { passive: true });
  document.addEventListener("touchend", (event) => {
    if (!from) return;
    const x = event.changedTouches[0].clientX - from.x;
    const y = event.changedTouches[0].clientY - from.y;
    from = null;
    if (Math.abs(x) > innerWidth * 0.3 && Math.abs(x) > Math.abs(y) * 2) go(state.current + (x < 0 ? 1 : -1));
  }, { passive: true });
}

function start() {
  try {
    state.config = readConfig();
  } catch (err) {
    notice(`The config file couldn't be read: ${err.message}`);
    document.querySelector(".actions").hidden = true;
    return;
  }
  state.pit = isTrue(state.config.pitConfig);
  if (state.config.title) document.title = state.config.title;
  $("season").textContent = plain(state.config.page_title).toLowerCase().replace(/^./, (c) => c.toUpperCase());
  build(state.config);
  connectEvents();
  updateBumper();
  show(0);
  loadEvent();
}

start();
