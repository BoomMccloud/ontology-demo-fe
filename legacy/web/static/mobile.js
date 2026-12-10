// Mobile pages under /m: switch between the screens rendered in the page, filter and sort the theses, open a
// What changed row's sheet or the New sheet, hide a suggestion with Undo, and save a note from the Capture sheet.
// Its only requests are the Capture sheet's note save and its job, made through StockEditor (editor.js).
(function () {
  "use strict";
  const body = document.body;
  const screenEl = document.getElementById("screen");
  const sheet = document.getElementById("sheet");
  const tabbar = document.querySelector(".tabbar");
  const toastEl = document.getElementById("toast");
  if (!screenEl || !sheet) return;

  // Screens: the company screen and its See all screens.
  function show(name) {
    screenEl.querySelectorAll(".screen").forEach(s => { s.hidden = s.dataset.screen !== name; });
    if (name === "theses") filterTheses("all");
    window.scrollTo(0, 0);
  }

  // Theses: filter by status, sort by last edit, creation or status.
  const list = screenEl.querySelector(".thesis-list");
  const RANK = { alert: 0, draft: 1, open: 2, accept: 3, reject: 4, archived: 5 };
  function press(group, on) {
    screenEl.querySelectorAll(`[data-${group}]`).forEach(b => {
      const pressed = b === on;
      b.classList.toggle("on", pressed);
      b.setAttribute("aria-pressed", String(pressed));
    });
  }
  function filterTheses(key) {
    if (!list) return;
    const chip = screenEl.querySelector(`[data-filter="${key}"]`);
    if (chip) press("filter", chip);
    let shown = 0;
    list.querySelectorAll(".item").forEach(row => {
      // All leaves archived theses out; only the Archived chip shows them.
      row.hidden = key === "all" ? row.dataset.group === "archived" : row.dataset.group !== key;
      if (!row.hidden) shown += 1;
    });
    const label = screenEl.querySelector("[data-list-label]"), count = screenEl.querySelector("[data-list-count]");
    if (label && chip) label.textContent = chip.dataset.label;
    if (count) count.textContent = String(shown);
  }
  function sortTheses(key) {
    if (!list) return;
    const chip = screenEl.querySelector(`[data-sort="${key}"]`);
    if (chip) press("sort", chip);
    list.dataset.sortBy = key;
    const edited = r => r.dataset.edited || "", created = r => r.dataset.created || "";
    const rows = [...list.querySelectorAll(".item")].sort((a, b) =>
      key === "created" ? created(b).localeCompare(created(a)) || edited(b).localeCompare(edited(a))
      : key === "status" ? RANK[a.dataset.group] - RANK[b.dataset.group] || edited(b).localeCompare(edited(a))
      : edited(b).localeCompare(edited(a)));
    rows.forEach(r => list.appendChild(r));
  }

  // Toast, with Undo when given.
  let timer;
  function toast(text, undo) {
    toastEl.replaceChildren();
    const span = document.createElement("span");
    span.textContent = text;
    toastEl.appendChild(span);
    if (undo) {
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = body.dataset.undoLabel || "";
      button.onclick = () => { undo(); toastEl.classList.remove("on"); };
      toastEl.appendChild(button);
    }
    toastEl.classList.add("on");
    clearTimeout(timer);
    timer = setTimeout(() => toastEl.classList.remove("on"), undo ? 4000 : 2200);
  }

  // The sheet is a modal dialog: focus moves in, the rest goes inert, Escape closes, focus returns to the row.
  let opener = null;
  function openSheet(key) {
    const source = document.getElementById("sheet-" + key);
    if (!source) return;
    // A sheet opened from inside the open sheet (New's Add a note) keeps the first opener, so focus returns to it.
    if (!body.classList.contains("open")) opener = document.activeElement;
    sheet.replaceChildren(source.content.cloneNode(true));
    bindNoteForm();
    sheet.inert = false; screenEl.inert = true; if (tabbar) tabbar.inert = true;
    body.classList.add("open");
    sheet.focus({ preventScroll: true });
  }
  function closeSheet() {
    if (!body.classList.contains("open")) return;
    body.classList.remove("open");
    sheet.inert = true; screenEl.inert = false; if (tabbar) tabbar.inert = false;
    (opener && opener.isConnected ? opener : screenEl).focus({ preventScroll: true });
    opener = null;
  }
  document.addEventListener("keydown", e => { if (e.key === "Escape") closeSheet(); });
  document.getElementById("scrim").addEventListener("click", closeSheet);
  // New, in the bottom bar, opens its sheet. Add a note opens the Capture sheet in its place; Ask and Add a thesis
  // are inert. Focus returns to New on close.
  const newButton = document.getElementById("new");
  if (newButton) newButton.addEventListener("click", () => openSheet(newButton.dataset.sheet));
  sheet.addEventListener("click", e => {
    const next = e.target.closest("[data-sheet]");
    if (next && next.getAttribute("aria-disabled") !== "true") openSheet(next.dataset.sheet);
  });

  // Add a note: the Capture sheet saves the note at its form's save URL and follows the processing job the save
  // returns. It posts and polls only through StockEditor (editor.js), like every page script that submits a job.
  function bindNoteForm() {
    const form = sheet.querySelector("form[data-save-url]");
    if (!form || !window.StockEditor) return;
    const status = form.querySelector("[data-note-status]");
    const button = form.querySelector('button[type="submit"]');
    // A closed sheet is detached: its status line is no longer shown, so nothing is written to it.
    const say = text => { if (form.isConnected) status.textContent = text; };
    form.addEventListener("submit", async e => {
      e.preventDefault();
      if (button.disabled) return;
      button.disabled = true;
      say(form.dataset.savingLabel);
      let saved;
      try {
        saved = await StockEditor.postJson(form.dataset.saveUrl,
          { title: form.elements.title.value, content: form.elements.content.value,
            company_id: form.elements.company_id ? form.elements.company_id.value : null },
          form.dataset.saveFailedLabel);
      } catch (err) {
        say(err.message || form.dataset.saveFailedLabel);
        button.disabled = false;
        return;
      }
      form.elements.title.disabled = form.elements.content.disabled = true;
      say(form.dataset.processingLabel);
      try {
        await StockEditor.waitForJob(saved.job_id, form.dataset.processFailedLabel);
        say(form.dataset.processedLabel);
      } catch (err) {
        const reason = err.message && err.message !== form.dataset.processFailedLabel ? " " + err.message : "";
        say(form.dataset.processFailedLabel + reason);
      }
    });
  }

  // Hide a suggestion on this page, with Undo. Nothing is stored: it is back on the next load.
  function hide(id) {
    const rows = screenEl.querySelectorAll(`.swipe[data-id="${CSS.escape(id)}"]`);
    rows.forEach(r => { r.hidden = true; });
    if (!screenEl.contains(document.activeElement)) screenEl.focus({ preventScroll: true });
    toast(body.dataset.hiddenLabel || "", () => rows.forEach(r => {
      r.hidden = false;
      const row = r.querySelector(".item");
      row.classList.remove("snap"); row.style.transform = "";
    }));
  }

  let dragged = false;
  screenEl.addEventListener("click", e => {
    if (dragged) { dragged = false; return; }
    const n = e.target.closest("[data-nav]");
    if (n) return show(n.dataset.nav);
    const f = e.target.closest("[data-filter]");
    if (f) return filterTheses(f.dataset.filter);
    const s = e.target.closest("[data-sort]");
    if (s) return sortTheses(s.dataset.sort);
    const sh = e.target.closest("[data-sheet]");
    if (sh) openSheet(sh.dataset.sheet);
  });

  // Swipe a suggestion left past a third of the row to hide it.
  screenEl.addEventListener("pointerdown", e => {
    const wrap = e.target.closest(".swipe");
    if (!wrap) return;
    const row = wrap.querySelector(".item"), x0 = e.clientX, y0 = e.clientY;
    let dx = 0, horizontal = null;
    const move = ev => {
      const mx = ev.clientX - x0, my = ev.clientY - y0;
      if (horizontal === null && Math.abs(mx) + Math.abs(my) > 6) horizontal = Math.abs(mx) > Math.abs(my);
      if (!horizontal) return;
      dx = Math.min(0, mx); row.classList.remove("snap"); row.style.transform = `translateX(${dx}px)`;
    };
    const up = () => {
      removeEventListener("pointermove", move); removeEventListener("pointerup", up); removeEventListener("pointercancel", up);
      if (!horizontal) return;
      dragged = true; setTimeout(() => { dragged = false; }, 0);
      row.classList.add("snap");
      if (dx < -wrap.offsetWidth / 3) { row.style.transform = "translateX(-100%)"; setTimeout(() => hide(wrap.dataset.id), 180); }
      else row.style.transform = "";
    };
    addEventListener("pointermove", move); addEventListener("pointerup", up); addEventListener("pointercancel", up);
  });
})();
