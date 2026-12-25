// SPDX-License-Identifier: MPL-2.0
//
// What hune/qa-urlbar-icons.ts runs in the browser: seed() makes the profile's
// history and icons, read(typed) opens the address list and reads its icons.

/** In the browser: history and icons. */
async function seed(sites) {
  const { PlacesUtils } = ChromeUtils.importESModule(
    "resource://gre/modules/PlacesUtils.sys.mjs",
  );
  const draw = async (kind) => {
    const c = new OffscreenCanvas(32, 32);
    const x = c.getContext("2d");
    x.fillStyle = { white: "#fff", colour: "#d8432f" }[kind] ?? "#000";
    x.beginPath();
    x.arc(16, 16, 15, 0, 7);
    x.fill();
    if (kind === "disc") {
      x.fillStyle = "#fff";
      x.fillRect(10, 10, 12, 12);
    }
    const blob = await c.convertToBlob();
    return await new Promise((r) => {
      const f = new FileReader();
      f.onload = () => r(f.result);
      f.readAsDataURL(blob);
    });
  };
  const visit = (url, n) =>
    PlacesUtils.history.insert({
      url,
      title: new URL(url).hostname,
      visits: Array.from({ length: n }, () => ({
        date: new Date(),
        transition: PlacesUtils.history.TRANSITIONS.TYPED,
      })),
    });
  for (const [url, stored, kind] of sites) {
    await visit(url, 8);
    if (!stored) continue;
    if (stored !== url) await visit(stored, 1);
    await PlacesUtils.favicons.setFaviconForPage(
      Services.io.newURI(stored),
      Services.io.newURI(new URL("/declared/icon.png", stored).href),
      Services.io.newURI(await draw(kind)),
    );
  }
  await Cc["@mozilla.org/places/frecency-recalculator;1"]
    .getService(Ci.nsIObserver)
    .wrappedJSObject.recalculateAnyOutdatedFrecencies();
}

/** In the browser: opens the list on `typed` and reads each row's icon. */
async function read(typed) {
  const bar = window.gURLBar;
  bar.focus();
  bar.value = typed;
  bar.startQuery({ searchString: typed, allowAutofill: false });
  await new Promise((r) => setTimeout(r, 1500));
  // A closed list keeps its old rows: they prove nothing.
  if (!bar.view.isOpen) return [];
  const c = new OffscreenCanvas(16, 16);
  const x = c.getContext("2d", { willReadFrequently: true });
  const luminance = (d, i) => {
    const f = (v) =>
      v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4;
    return 0.2126 * f(d[i]) + 0.7152 * f(d[i + 1]) + 0.0722 * f(d[i + 2]);
  };
  const out = [];
  for (const row of bar.view.panel.querySelectorAll(".urlbarView-row")) {
    const icon = row.querySelector(".urlbarView-favicon");
    const url = row.result?.payload?.url ?? "";
    if (!icon || !url) continue;
    const src = icon.getAttribute("src") ?? "";
    let globe = /defaultFavicon/.test(src);
    if (src.startsWith("page-icon:")) {
      const { PlacesUtils } = ChromeUtils.importESModule(
        "resource://gre/modules/PlacesUtils.sys.mjs",
      );
      globe = !(await PlacesUtils.favicons.getFaviconForPage(
        Services.io.newURI(src.slice(10)),
      ));
    }
    // What is under the icon: every background from the window down to it.
    const chain = [];
    for (let e = icon; e; e = e.parentElement) chain.unshift(e);
    x.clearRect(0, 0, 16, 16);
    x.fillStyle = "#808080";
    x.fillRect(0, 0, 16, 16);
    for (const e of chain) {
      x.fillStyle = "transparent";
      x.fillStyle = getComputedStyle(e).backgroundColor;
      x.fillRect(0, 0, 16, 16);
    }
    const under = x.getImageData(0, 0, 16, 16).data;
    const back = luminance(under, 0);
    const ratio = (l) =>
      (Math.max(l, back) + 0.05) / (Math.min(l, back) + 0.05);
    let seen = 0;
    if (globe) {
      // Firefox's globe is drawn in the fill colour.
      const style = getComputedStyle(icon);
      x.fillStyle = style.fill;
      x.fillRect(0, 0, 16, 16);
      const fill = x.getImageData(0, 0, 16, 16).data;
      seen = style.getPropertyValue("-moz-context-properties").includes("fill")
        ? Number(ratio(luminance(fill, 0)) >= 2)
        : 0;
    } else {
      const img = new Image(16, 16);
      img.src = src;
      await img.decode();
      x.clearRect(0, 0, 16, 16);
      x.drawImage(img, 0, 0, 16, 16);
      const alpha = x.getImageData(0, 0, 16, 16).data;
      x.fillStyle = `rgb(${under[0]} ${under[1]} ${under[2]})`;
      x.fillRect(0, 0, 16, 16);
      x.drawImage(img, 0, 0, 16, 16);
      const drawn = x.getImageData(0, 0, 16, 16).data;
      let visible = 0;
      let good = 0;
      for (let i = 0; i < drawn.length; i += 4) {
        if (alpha[i + 3] < 128) continue;
        visible++;
        if (ratio(luminance(drawn, i)) >= 2) good++;
      }
      seen = visible ? good / visible : 0;
    }
    out.push({
      url,
      globe,
      plate: getComputedStyle(icon).boxShadow !== "none",
      seen,
    });
  }
  return out;
}
