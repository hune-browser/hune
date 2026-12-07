// SPDX-License-Identifier: MPL-2.0
//
// The one select of Hune's pages (v0.9 P1, CA-10). A native <select> opens
// the operating system's popup, which no stylesheet reaches; this one is a
// button and a listbox drawn in the page, with the keyboard and screen
// reader behaviour of a select-only combobox. Styles: ui.css, "Select".
//
//   const s = HuneSelect.create({
//     options: [{ value: "90", label: "Last 90 days" }, ...],
//     value: "90", label: "History to bring", className: "history-days",
//   });
//   s.addEventListener("change", () => s.value);
//
// The returned element has `value`, `options` (read), `setOptions(options,
// value)` and `disabled`, and fires a bubbling "change" event.

"use strict";

(() => {
  let uid = 0;
  let openSelect = null;

  const CHEVRON =
    '<svg class="i s14 chev" viewBox="0 0 16 16" aria-hidden="true"><path d="M4.5 6.5 8 10l3.5-3.5"/></svg>';

  function closeOpen() {
    openSelect?.close(false);
  }

  addEventListener("pointerdown", (e) => {
    if (openSelect && !openSelect.owns(e.target)) closeOpen();
  }, true);
  addEventListener("resize", closeOpen);
  addEventListener("blur", closeOpen);
  addEventListener("scroll", (e) => {
    if (openSelect && !openSelect.owns(e.target)) closeOpen();
  }, true);

  function create({ options = [], value, label = "", className = "" }) {
    const id = `hui-select-${++uid}`;
    const root = document.createElement("span");
    root.className = `hui-select ${className}`.trim();

    const button = document.createElement("button");
    button.type = "button";
    button.className = "select";
    button.setAttribute("role", "combobox");
    button.setAttribute("aria-haspopup", "listbox");
    button.setAttribute("aria-expanded", "false");
    button.setAttribute("aria-controls", `${id}-list`);
    if (label) button.setAttribute("aria-label", label);
    const text = document.createElement("span");
    text.className = "hui-text";
    button.append(text);
    button.insertAdjacentHTML("beforeend", CHEVRON);
    root.append(button);

    const list = document.createElement("div");
    list.className = "hui-list";
    list.id = `${id}-list`;
    list.setAttribute("role", "listbox");
    if (label) list.setAttribute("aria-label", label);
    list.hidden = true;

    let items = [];
    let current = "";
    let active = -1;
    let typed = "";
    let typedAt = 0;

    function draw() {
      list.replaceChildren();
      items.forEach((o, i) => {
        const row = document.createElement("div");
        row.className = "hui-option";
        row.id = `${id}-o${i}`;
        row.setAttribute("role", "option");
        row.dataset.value = o.value;
        row.append(o.label);
        row.addEventListener("pointermove", () => setActive(i));
        row.addEventListener("click", () => choose(i));
        list.append(row);
      });
      sync();
    }

    function sync() {
      const index = items.findIndex((o) => o.value === current);
      text.textContent = items[index]?.label ?? "";
      [...list.children].forEach((row, i) => {
        row.setAttribute("aria-selected", String(i === index));
      });
    }

    function setActive(i) {
      active = Math.max(0, Math.min(items.length - 1, i));
      [...list.children].forEach((row, n) => {
        row.classList.toggle("active", n === active);
      });
      const row = list.children[active];
      if (row) {
        button.setAttribute("aria-activedescendant", row.id);
        row.scrollIntoView({ block: "nearest" });
      }
    }

    function place() {
      const r = button.getBoundingClientRect();
      list.style.minWidth = `${Math.round(r.width)}px`;
      const below = innerHeight - r.bottom - 8;
      const above = r.top - 8;
      const height = Math.min(list.scrollHeight, 260);
      const up = below < height && above > below;
      list.style.maxHeight = `${Math.max(96, Math.min(260, up ? above : below))}px`;
      const rtl = document.documentElement.dir === "rtl";
      if (rtl) {
        list.style.right = `${Math.round(innerWidth - r.right)}px`;
        list.style.left = "auto";
      } else {
        list.style.left = `${Math.round(r.left)}px`;
        list.style.right = "auto";
      }
      if (up) {
        list.style.top = "auto";
        list.style.bottom = `${Math.round(innerHeight - r.top + 4)}px`;
      } else {
        list.style.bottom = "auto";
        list.style.top = `${Math.round(r.bottom + 4)}px`;
      }
    }

    function open() {
      if (button.disabled || !items.length) return;
      if (openSelect && openSelect !== api) closeOpen();
      document.body.append(list);
      list.hidden = false;
      button.setAttribute("aria-expanded", "true");
      root.classList.add("open");
      place();
      setActive(Math.max(0, items.findIndex((o) => o.value === current)));
      openSelect = api;
    }

    function close(refocus) {
      if (list.hidden) return;
      list.hidden = true;
      list.remove();
      button.setAttribute("aria-expanded", "false");
      button.removeAttribute("aria-activedescendant");
      root.classList.remove("open");
      if (openSelect === api) openSelect = null;
      if (refocus) button.focus();
    }

    function choose(i) {
      const o = items[i];
      close(true);
      if (!o || o.value === current) return;
      current = o.value;
      sync();
      root.dispatchEvent(new Event("change", { bubbles: true }));
    }

    button.addEventListener("click", () => (list.hidden ? open() : close(true)));
    button.addEventListener("keydown", (e) => {
      if (e.altKey || e.ctrlKey || e.metaKey) return;
      const isOpen = !list.hidden;
      const step = (n) => {
        e.preventDefault();
        if (!isOpen) open();
        else setActive(active + n);
      };
      switch (e.key) {
        case "ArrowDown":
          step(1);
          break;
        case "ArrowUp":
          step(-1);
          break;
        case "Home":
          if (isOpen) {
            e.preventDefault();
            setActive(0);
          }
          break;
        case "End":
          if (isOpen) {
            e.preventDefault();
            setActive(items.length - 1);
          }
          break;
        case "Enter":
        case " ":
          e.preventDefault();
          if (isOpen) choose(active);
          else open();
          break;
        case "Escape":
          if (isOpen) {
            e.preventDefault();
            e.stopPropagation();
            close(true);
          }
          break;
        case "Tab":
          close(false);
          break;
        default:
          if (e.key.length === 1) {
            const now = Date.now();
            typed = now - typedAt > 700 ? e.key : typed + e.key;
            typedAt = now;
            const hit = items.findIndex((o) =>
              o.label.toLowerCase().startsWith(typed.toLowerCase())
            );
            if (hit >= 0) {
              if (isOpen) setActive(hit);
              else {
                current = items[hit].value;
                sync();
                root.dispatchEvent(new Event("change", { bubbles: true }));
              }
            }
          }
      }
    });

    const api = {
      close,
      owns: (node) => root.contains(node) || list.contains(node),
    };

    Object.defineProperties(root, {
      value: {
        get: () => current,
        set(v) {
          current = String(v);
          sync();
        },
      },
      options: { get: () => items.map((o) => ({ ...o })) },
      disabled: {
        get: () => button.disabled,
        set(v) {
          button.disabled = !!v;
        },
      },
    });
    root.setOptions = (next, selected) => {
      items = next.map((o) => ({ value: String(o.value), label: String(o.label) }));
      current = String(selected ?? items[0]?.value ?? "");
      draw();
    };
    root.setOptions(options, value);
    return root;
  }

  globalThis.HuneSelect = { create };
})();
