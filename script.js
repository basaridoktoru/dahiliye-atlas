"use strict";

const ASSET = (window.ATLAS_ASSET || "") + "img/";
const byId = id => document.getElementById(id);
const pad = n => String(n).padStart(2, "0");
const wrap = (n, size) => ((n % size) + size) % size;
const mini = row => ASSET + "k/" + row.dosya;
const full = row => ASSET + "b/" + row.dosya;
const reduced = matchMedia("(prefers-reduced-motion: reduce)");
const narrow = matchMedia("(max-width: 768px)");
const stage = byId("stage"), gallery = byId("gallery");
const indexDialog = byId("indexDialog"), reader = byId("reader");
const rail = byId("rail"), specimen = byId("specimen");
const previewLayers = [byId("preview"), byId("previewBack")];
const ringMotion = byId("ringMotion");
const tabButtons = [];
const byFile = new Map(atlasRecords.map(row => [row.dosya.slice(0, -5), row]));
const byTopic = new Map();
for (const row of atlasRecords) if (!byTopic.has(row.kod)) byTopic.set(row.kod, row);
let cilt, records, topics, chapters, slots, total, leaves, segments;
let width = 1, height = 1, period = 24, circumference = 0, shown = new Set();
const mobileNeighbors = new Map();
const hero = specimen.parentElement;
let mobileMode = false;
let current = -1, chapter = -1, angle = 0, target = 0, intro = 0;
let ready = false, travelling = false, frame = 0, lastFrame = 0;
let drag = null, railDrag = null, previewTimer = 0, frontLayer = 1;
let switchId = 0, switching = false, ringEffect, wheelTimer = 0;
let railBounds = [], previewVersion = 0;

function element(tag, className, text) {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (text !== undefined) el.textContent = text;
  return el;
}
function revealLabel(el, text) {
  if (el.textContent === text) return;
  el.textContent = text;
  if (!reduced.matches) {
    el.getAnimations().forEach(a => a.cancel());
    el.animate([{transform:"translateY(8px)", opacity:0}, {transform:"none", opacity:1}], {duration:180});
  }
}
function buildTabs() {
  for (const volume of atlasCiltler) {
    const b = element("button", "", pad(volume.no));
    b.setAttribute("role", "tab");
    b.setAttribute("aria-label", pad(volume.no) + " · " + volume.ad);
    b.title = volume.ad;
    b.onclick = () => switchCilt(volume.no);
    b.onpointerenter = e => { if (e.pointerType === "mouse") revealLabel(byId("ciltAd"), volume.ad); };
    b.onpointerleave = () => revealLabel(byId("ciltAd"), cilt.ad);
    tabButtons.push(b);
    byId("ciltTabs").append(b);
  }
}
function buildRing() {
  const fragment = document.createDocumentFragment();
  mobileMode = narrow.matches;
  mobileNeighbors.clear();
  shown = new Set();
  if (mobileMode) {
    leaves = [];
    gallery.replaceChildren();
    return;
  }
  leaves = records.map((row, i) => {
    const item = element("div", "item"), face = element("span", "face");
    const leaf = element("span", "leaf"), image = new Image();
    image.alt = ""; image.draggable = false; image.decoding = "async";
    leaf.append(image); face.append(leaf); item.append(face);
    item.dataset.index = i;
    fragment.append(item);
    return {item, face, leaf, image, loaded:false};
  });
  gallery.replaceChildren(fragment);
}
function buildRail() {
  byId("railTip").hidden = true;
  segments = topics.map((topic, i) => {
    const b = element("button", "segment");
    b.style.flexGrow = topic.levha;
    b.dataset.index = i;
    b.setAttribute("aria-label", topic.ad);
    b.onpointerenter = e => {if (e.pointerType === "mouse" && !railDrag) showRailTip(i);};
    b.onpointerleave = () => {byId("railTip").hidden = true;};
    b.onclick = e => {if (e.detail === 0) go(chapters[i][0]);};
    return b;
  });
  rail.replaceChildren(...segments);
  railBounds = [];
}
function installVolume(no, first) {
  cilt = atlasCiltler.find(v => v.no === no);
  records = atlasRecords.filter(row => row.cilt === no);
  topics = cilt.bolumler;
  chapters = topics.map(() => []);
  const ids = new Map(topics.map((t, i) => [t.kod, i]));
  records.forEach((row, i) => chapters[ids.get(row.kod)].push(i));
  total = records.length;
  // Pencereli yörüngede de konu aralığı tek bakışta aşılabilmeli.
  circumference = 0;
  slots = chapters.flatMap(group => {
    const start = circumference;
    circumference += group.length * .84 + .32;
    return group.map((_, i) => start + i * .84);
  });
  buildRing(); buildRail();
  chapter = current = -1;
  angle = target = first;
  tabButtons.forEach((b, i) => {
    const selected = atlasCiltler[i].no === no;
    b.setAttribute("aria-selected", selected);
    b.tabIndex = selected ? 0 : -1;
  });
  revealLabel(byId("ciltAd"), cilt.ad);
  updateSelection(first);
}
function setPreview(row) {
  clearTimeout(previewTimer);
  const version = ++previewVersion;
  const nextLayer = 1 - frontLayer;
  const next = previewLayers[nextLayer], old = previewLayers[frontLayer];
  const small = new Image();
  small.src = mini(row);
  const swap = () => {
    if (previewVersion !== version || nextLayer === frontLayer) return;
    frontLayer = nextLayer;
    old.alt = "";
    old.setAttribute("aria-hidden","true");
    next.removeAttribute("aria-hidden");
    next.src = small.src;
    next.alt = row.baslik;
    old.style.opacity = "0";
    next.style.opacity = "1";
  };
  if (small.complete && small.naturalWidth) swap();
  else small.decode().then(swap).catch(() => {});
  previewTimer = setTimeout(async () => {
    if (version !== previewVersion) return;
    const big = new Image();
    big.src = full(row);
    try { await big.decode(); } catch { return; }
    if (version === previewVersion) {
      swap();
      next.src = big.src;
    }
  }, travelling || drag || railDrag ? 420 : 160);
}
function updateSelection(next) {
  if (next === current) return;
  leaves[current]?.item.classList.remove("current");
  current = next;
  const row = records[next];
  const topicIndex = topics.findIndex(t => t.kod === row.kod);
  if (chapter !== topicIndex) {
    segments[chapter]?.removeAttribute("aria-current");
    chapter = topicIndex;
    segments[chapter].setAttribute("aria-current","true");
    revealLabel(byId("topicTitle"), topics[chapter].ad);
    byId("status").textContent = cilt.ad + " · " + topics[chapter].ad;
  }
  const group = chapters[chapter], position = current - group[0];
  byId("plateNo").textContent = pad(position + 1) + " / " + pad(group.length);
  segments[chapter].style.setProperty("--pos", (100 * position / Math.max(1, group.length-1)) + "%");
  leaves[current]?.item.classList.add("current");
  specimen.setAttribute("aria-label", row.baslik + " · Levhayı aç");
  setPreview(row);
  writeHash();
  if (reader.open) renderReader();
}

// Merkez ve iki komşusu aynı yay üzerinde parmağı izler.
function mobilePose(distance) {
  const t = Math.abs(distance);
  const bend = Math.sin(Math.min(t, 1) * Math.PI / 2);
  const x = Math.sign(distance) * width * (.35 * bend + .78 * Math.max(0, t - 1));
  const y = Math.min(width * .40, height * .26) * bend;
  return `translate3d(${x}px,${y}px,0) scale(${1 - .70 * bend})`;
}
function paintMobile() {
  const offset = wrap(current - angle + total / 2, total) - total / 2;
  hero.style.transform = mobilePose(offset);
  for (const step of [-1, 1]) {
    let card = mobileNeighbors.get(step);
    if (!card) {
      card = element("div", "mobile-neighbor");
      const image = new Image();
      image.alt = "";
      image.draggable = false;
      card.append(image);
      gallery.append(card);
      mobileNeighbors.set(step, card);
    }
    const index = wrap(current + step, total);
    if (card.dataset.index !== String(index)) {
      card.dataset.index = index;
      card.firstChild.src = mini(records[index]);
    }
    card.style.transform = mobilePose(offset + step);
  }
}

// Büyük ciltlerde aynı yörüngeye yüzlerce kart yığmak yerine, arkada
// kaybolan kartın yerini sıradaki alır. İndeks ve konu boşlukları süreklidir.
function paint() {
  if (mobileMode) { paintMobile(); return; }
  const position = wrap(angle + intro, total), index = Math.floor(position);
  const start = slots[index], end = slots[index + 1] ?? slots[0] + circumference;
  const spin = start + (position - index) * (end - start);
  const visible = new Set();
  const reach = Math.ceil(period / (2 * .84)) + 1;
  for (let offset = -reach; offset <= reach; offset++) {
    const absolute = index + offset, i = wrap(absolute, total);
    const distance = slots[i] + Math.floor(absolute / total) * circumference - spin;
    if (Math.abs(distance) > period / 2) continue;
    const degrees = 180 + distance * 360 / period;
    const radians = degrees * Math.PI / 180, c = Math.cos(radians);
    const limit = .97;
    const card = leaves[i];
    if (c <= limit + .22 && !card.loaded) {
      card.image.src = mini(records[i]);
      card.loaded = true;
    }
    if (c > limit) continue;
    visible.add(i);
    if (!shown.has(i)) card.item.style.visibility = "visible";
    // Kartın yüzü izleyiciye, kenarı yayın teğetine bakar.
    const side = Math.sin(radians);
    card.item.style.transform = "rotateZ(" + degrees.toFixed(3) + "deg)";
    const depthScale = (1 - (c + 1) * .17).toFixed(3);
    card.face.style.transform = "rotateZ(" + (-degrees).toFixed(3) + "deg) rotateX(-60deg) scaleY(1.48) rotateY(" +
      (side * 53 - 8).toFixed(2) + "deg) rotateZ(" + (side * -14).toFixed(2) + "deg) scale(" + depthScale + ")";
    card.leaf.style.opacity = (1 - (c + 1) * .245).toFixed(3);
  }
  for (const i of shown) if (!visible.has(i)) leaves[i].item.style.visibility = "hidden";
  shown = visible;
}
function layout() {
  const size = stage.getBoundingClientRect();
  width = size.width; height = size.height;
  if (mobileMode !== narrow.matches) {
    buildRing();
    leaves[current]?.item.classList.add("current");
    hero.style.removeProperty("transform");
    ringEffect?.cancel();
    intro = 0;
  }
  railBounds = [];
  if (mobileMode) {
    const top = document.querySelector(".controls").getBoundingClientRect().bottom;
    const bottom = document.querySelector(".topic-dock").getBoundingClientRect().top;
    stage.style.setProperty("--center", (top + (bottom - top) * .42) + "px");
    paint();
    return;
  }
  const low = height <= 680;
  const desktopRadius = Math.max(width * .50, height * .86);
  const r = low ? Math.min(desktopRadius,height * 1.08) : desktopRadius;
  const cw = Math.min(r * .31, height * .29);
  period = 22;
  stage.style.setProperty("--r", r + "px");
  stage.style.setProperty("--cw", cw + "px");
  stage.style.setProperty("--ch", cw * .565 + "px");
  const projection = 1600 / Math.max(480,1600 - r * Math.sin(Math.PI / 3) * .35);
  const squeeze = Math.min(.65, height * .66 / (r * projection));
  let center = "46%";
  if (low) {
    const controls = byId("ciltAd").parentElement.getBoundingClientRect();
    const dockTop = document.querySelector(".topic-dock").getBoundingClientRect().top;
    const topMargin = Math.round(height * .075);
    const maxHeight = dockTop - topMargin - 42;
    const leftEdge = (width - Math.min(width * .56, maxHeight * 16 / 9)) / 2;
    const heroTop = leftEdge > controls.right + 12 ? topMargin : controls.bottom + 8;
    stage.style.setProperty("--hero-top", heroTop + "px");
    stage.style.setProperty("--hero-width", Math.max(1,dockTop - heroTop - 42) * 16 / 9 + "px");
    const frontOffset = .5 * r * squeeze * Math.cos(8 * Math.PI / 180) * projection;
    center = (dockTop - 34 - frontOffset) + "px";
  }
  stage.style.setProperty("--center", center);
  stage.style.setProperty("--squeeze", squeeze);
  railBounds = [];
  paint();
}
function writeHash() {
  if (switching || drag || railDrag || (!travelling && angle !== target)) return;
  const hash = "#" + records[current].dosya.slice(0,-5);
  if (location.hash !== hash) {
    try { history.replaceState(history.state, "", hash); } catch { /* Kısıtlı iframe geçmişi. */ }
  }
}
function animate(time) {
  const dt = Math.min(48, time - (lastFrame || time - 16.7));
  lastFrame = time;
  angle += (target - angle) * (reduced.matches ? 1 : 1 - Math.exp(-dt / 94));
  intro *= reduced.matches ? 0 : Math.exp(-dt / 120);
  if (Math.abs(angle - target) < .008) angle = target;
  if (Math.abs(intro) < .018) intro = 0;
  if (!travelling && !intro) updateSelection(wrap(Math.round(angle), total));
  paint();
  if (angle !== target || intro) frame = requestAnimationFrame(animate);
  else {
    frame = lastFrame = 0;
    travelling = false;
    writeHash();
  }
}
function wake() { if (!frame) frame = requestAnimationFrame(animate); }
function go(index, immediate = reader.open) {
  if (switching) return;
  index = wrap(index, total);
  target = angle + wrap(index - angle + total / 2, total) - total / 2;
  travelling = true; intro = 0;
  if (immediate || reduced.matches || (mobileMode && Math.abs(target-angle) > 1)) angle = target;
  updateSelection(index);
  wake();
}
function scrub(delta) {
  if (!ready || switching) return;
  travelling = false; intro = 0; target += delta;
  wake();
}
function ringTransition(from, to, duration) {
  ringEffect?.cancel();
  ringEffect = ringMotion.animate([from, to], {duration, easing:"cubic-bezier(.16,1,.3,1)", fill:"both"});
  return ringEffect.finished.catch(() => {});
}
async function switchCilt(no, first = 0) {
  const request = ++switchId;
  if (no === cilt.no) {
    ringEffect?.cancel();
    switching = false;
    go(first);
    return;
  }
  switching = true;
  clearTimeout(wheelTimer);
  if (!reduced.matches && !mobileMode) await ringTransition({transform:"scale(1)", opacity:1},{transform:"scale(.3)", opacity:0},260);
  if (request !== switchId) return;
  switching = false;
  installVolume(no, first);
  intro = reduced.matches || mobileMode ? 0 : -24;
  layout();
  if (!reduced.matches && !mobileMode) ringTransition({transform:"scale(.3)",opacity:0},{transform:"scale(1)",opacity:1},520);
  wake();
}
function navigateRecord(row) {
  const local = row.cilt === cilt.no ? records : atlasRecords.filter(r => r.cilt === row.cilt);
  if (row.cilt !== cilt.no || switching) switchCilt(row.cilt, local.indexOf(row));
  else go(local.indexOf(row));
}
function readHash() {
  let id;
  try { id = decodeURIComponent(location.hash.slice(1)); } catch { return null; }
  return byFile.get(id) || byTopic.get(id);
}
function measureRail() {
  railBounds = segments.map(b => {
    const rect = b.getBoundingClientRect();
    return {left:rect.left, right:rect.right, width:rect.width};
  });
}
function railPick(x, first) {
  if (!railBounds.length) measureRail();
  let i = railBounds.findIndex(b => x <= b.right + 1.5);
  if (i < 0) i = chapters.length - 1;
  const b = railBounds[i], group = chapters[i];
  const fraction = Math.max(0, Math.min(.999999, (x - b.left) / b.width));
  const next = first ? group[0] : group[Math.floor(fraction * group.length)];
  if (current !== next) go(next, !first);
}
function showRailTip(i) {
  measureRail();
  const tip = byId("railTip"), row = records[chapters[i][0]];
  tip.firstElementChild.src = mini(row);
  tip.lastElementChild.textContent = topics[i].ad;
  tip.hidden = false;
  const center = railBounds[i].left - railBounds[0].left + railBounds[i].width / 2;
  tip.style.left = Math.max(0, Math.min(rail.clientWidth - tip.offsetWidth, center - tip.offsetWidth / 2)) + "px";
}
function bindRail() {
  rail.onpointerdown = e => {
    if (e.button !== 0 || railDrag || switching) return;
    measureRail();
    railDrag = {id:e.pointerId, x:e.clientX, moved:false};
    rail.setPointerCapture(e.pointerId);
    byId("railTip").hidden = true;
  };
  rail.onpointermove = e => {
    if (!railDrag || e.pointerId !== railDrag.id) return;
    if (Math.abs(e.clientX - railDrag.x) > 3) railDrag.moved = true;
    if (railDrag.moved) railPick(e.clientX, false);
  };
  const finishRail = e => {
    if (!railDrag || e.pointerId !== railDrag.id) return;
    if (e.type === "pointerup") railPick(e.clientX, !railDrag.moved);
    railDrag = null;
    wake();
  };
  rail.onpointerup = rail.onpointercancel = rail.onlostpointercapture = finishRail;
}
function bindMotion() {
  stage.onpointerdown = e => {
    if (!ready || switching || e.button !== 0 || drag) return;
    const hit = e.target.closest(".item,.mobile-neighbor");
    drag = {id:e.pointerId, x:e.clientX, y:e.clientY, startX:e.clientX, startY:e.clientY,
      startAngle:angle, hit:hit ? Number(hit.dataset.index) : null, hero:specimen.contains(e.target), moved:false};
    stage.setPointerCapture(e.pointerId);
    clearTimeout(wheelTimer);
  };
  stage.onpointermove = e => {
    if (drag && e.pointerId === drag.id) {
      if (!drag.moved && Math.hypot(e.clientX-drag.startX,e.clientY-drag.startY) < 4) return;
      drag.moved = true;
      if (mobileMode) {
        travelling = false;
        target = angle = drag.startAngle + (drag.startX - e.clientX) / (width * .68);
        wake();
      } else scrub(((drag.x-e.clientX) + (drag.y-e.clientY)*.45) / 16);
      drag.x = e.clientX; drag.y = e.clientY;
    } else if (e.pointerType === "mouse" && !reduced.matches && !narrow.matches) {
      gallery.style.setProperty("--pan", ((.5-e.clientX/width)*2.5) + "deg");
      gallery.style.setProperty("--tilt", (60+(e.clientY/height-.5)*2.5) + "deg");
    }
  };
  const finish = e => {
    if (!drag || drag.id !== e.pointerId) return;
    const {moved,hit,hero,startAngle} = drag;
    drag = null;
    if (moved) {
      const delta = target - startAngle;
      if (mobileMode && e.type === "pointerup" && Math.abs(delta) > .23 && Math.abs(delta) < .5)
        target = startAngle + Math.sign(delta);
      target = Math.round(target);
      wake();
    }
    else if (e.type === "pointerup") {
      if (hero) openReader();
      else if (hit !== null) go(hit);
    }
  };
  stage.onpointerup = stage.onpointercancel = stage.onlostpointercapture = finish;
  stage.addEventListener("wheel", e => {
    if (!ready || indexDialog.open || reader.open || e.ctrlKey) return;
    e.preventDefault();
    const factor = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? height : 1;
    const d = Math.abs(e.deltaY) >= Math.abs(e.deltaX) ? e.deltaY : e.deltaX;
    scrub(Math.max(-6, Math.min(6, d*factor/52)));
    clearTimeout(wheelTimer);
    wheelTimer = setTimeout(() => {target = Math.round(target); wake();},100);
  }, {passive:false});
}
function bindKeys() {
  specimen.onclick = e => {if (e.detail === 0) openReader();};
  byId("prevPlate").onclick = () => go(current-1);
  byId("nextPlate").onclick = () => go(current+1);
  document.addEventListener("keydown", e => {
    if (!ready || indexDialog.open || reader.open || e.isComposing || e.target.isContentEditable || e.target.closest("input,textarea,select")) return;
    if (e.key === "/" || e.code === "Slash" || e.code === "NumpadDivide" || ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k")) {
      e.preventDefault(); openIndexPanel(); return;
    }
    if (e.ctrlKey || e.altKey || e.metaKey) return;
    const tab = e.target.closest('[role="tab"]');
    if (tab && ["ArrowLeft","ArrowRight"].includes(e.key)) {
      const pos = wrap(tabButtons.indexOf(tab) + (e.key === "ArrowLeft" ? -1 : 1), tabButtons.length);
      tabButtons[pos].focus(); switchCilt(atlasCiltler[pos].no);
    } else if (e.key === "ArrowLeft" || e.key === "ArrowRight") go(current+(e.key === "ArrowLeft" ? -1 : 1));
    else if (["PageDown","ArrowDown","PageUp","ArrowUp"].includes(e.key)) {
      const delta = e.key === "PageDown" || e.key === "ArrowDown" ? 1 : -1;
      go(chapters[wrap(chapter+delta,chapters.length)][0]);
    } else if (e.key === "Enter" && !e.target.closest("button")) openReader();
    else return;
    e.preventDefault();
  });
}

const indexQuery = byId("indexQuery");
const indexList = byId("indexList");
const indexTopicRows = [];
const indexPlateRows = [];
let indexResults = [];
let indexActive = -1;
let indexCloseTimer = 0;

function indexSearchText(value) {
  return value.toLocaleLowerCase("tr").normalize("NFD").replace(/\p{M}/gu, "").replace(/ı/g, "i");
}

function indexSetActive(next) {
  if (indexActive >= 0) indexResults[indexActive].button.setAttribute("aria-selected", "false");
  indexActive = next;
  if (next < 0) {
    indexQuery.removeAttribute("aria-activedescendant");
    return;
  }
  const button = indexResults[next].button;
  button.setAttribute("aria-selected", "true");
  indexQuery.setAttribute("aria-activedescendant", button.id);
  button.scrollIntoView({ block: "nearest" });
}

function indexAddResult(parent, entry, isTopic) {
  const button = element("button", "index-result");
  button.type = "button";
  button.id = "index-result-" + indexResults.length;
  button.dataset.result = indexResults.length;
  button.dataset.kind = isTopic ? "topic" : "plate";
  button.dataset.file = entry.row.dosya;
  button.setAttribute("role", "option");
  button.setAttribute("aria-selected", "false");
  button.tabIndex = -1;
  const image = element("img");
  image.alt = "";
  image.draggable = false;
  image.loading = "lazy";
  image.src = mini(entry.row);
  const label = element("span", "", isTopic ? entry.topic.ad : entry.row.baslik);
  if (!isTopic) label.append(element("small", "", entry.topic.ad));
  button.append(image, label);
  if (isTopic) {
    button.append(element("small", "index-count", entry.topic.levha));
    button.title = entry.topic.tam;
    if (entry.volume.no === cilt.no && entry.topic.kod === topics[chapter]?.kod) {
      button.setAttribute("aria-current", "true");
    }
  }
  indexResults.push({ button, row: entry.row });
  parent.append(button);
}

function renderIndexPanel() {
  const query = indexSearchText(indexQuery.value.trim());
  indexQuery.removeAttribute("aria-activedescendant");
  indexActive = -1;
  indexResults = [];
  const fragment = document.createDocumentFragment();
  if (query.length < 2) {
    for (const volume of atlasCiltler) {
      const group = element("div");
      group.setAttribute("role", "group");
      group.setAttribute("aria-label", volume.ad);
      const heading = element("h2", "index-volume");
      heading.setAttribute("aria-hidden", "true");
      heading.append(element("small", "", pad(volume.no)), document.createTextNode(volume.ad));
      group.append(heading);
      for (const entry of indexTopicRows) {
        if (entry.volume.no === volume.no) indexAddResult(group, entry, true);
      }
      fragment.append(group);
    }
  } else {
    for (const entry of indexTopicRows) {
      if (entry.search.includes(query)) indexAddResult(fragment, entry, true);
    }
    let matches = 0;
    for (const entry of indexPlateRows) {
      if (!entry.search.includes(query)) continue;
      indexAddResult(fragment, entry, false);
      if (++matches === 40) break;
    }
    if (!indexResults.length) fragment.append(element("p", "index-empty", "—"));
  }
  indexList.replaceChildren(fragment);
  indexList.scrollTop = 0;
}

function closeIndexPanel() {
  if (!indexDialog.open || indexDialog.classList.contains("index-leaving")) return;
  indexDialog.classList.add("index-leaving");
  indexCloseTimer = setTimeout(() => {
    indexDialog.close();
    indexDialog.classList.remove("index-leaving");
  }, reduced.matches ? 1 : 280);
}

function openIndexPanel() {
  if (byId("reader").open) return;
  if (indexDialog.open) {
    clearTimeout(indexCloseTimer);
    indexDialog.classList.remove("index-leaving");
    indexQuery.focus({ preventScroll: true });
    return;
  }
  indexQuery.value = "";
  renderIndexPanel();
  indexDialog.showModal();
  indexQuery.focus({ preventScroll: true });
  indexList.querySelector('[aria-current="true"]')?.scrollIntoView({ block: "center" });
}

function indexChoose(index) {
  if (index < 0 || index >= indexResults.length || indexDialog.classList.contains("index-leaving")) return;
  closeIndexPanel();
  navigateRecord(indexResults[index].row);
}

function bindIndex() {
  const topicsByCode = new Map();
  const firstPlates = new Map();
  for (const row of atlasRecords) {
    const key = row.cilt + "/" + row.kod;
    if (!firstPlates.has(key)) firstPlates.set(key, row);
  }
  for (const volume of atlasCiltler) {
    for (const topic of volume.bolumler) {
      const key = volume.no + "/" + topic.kod;
      topicsByCode.set(key, topic);
      indexTopicRows.push({
        row: firstPlates.get(key), topic, volume,
        search: indexSearchText(topic.ad + " " + topic.tam)
      });
    }
  }
  for (const row of atlasRecords) {
    indexPlateRows.push({
      row, topic: topicsByCode.get(row.cilt + "/" + row.kod), search: indexSearchText(row.baslik)
    });
  }
  byId("openIndex").addEventListener("click", openIndexPanel);
  byId("closeIndex").addEventListener("click", closeIndexPanel);
  indexQuery.addEventListener("input", renderIndexPanel);
  indexList.addEventListener("click", event => {
    const button = event.target.closest(".index-result");
    if (button) indexChoose(Number(button.dataset.result));
  });
  indexDialog.addEventListener("cancel", event => {
    event.preventDefault();
    closeIndexPanel();
  });
  indexDialog.addEventListener("click", event => {
    if (event.target === indexDialog && event.clientX < indexDialog.getBoundingClientRect().left) closeIndexPanel();
  });
  indexDialog.addEventListener("keydown", event => {
    if (event.target !== indexQuery || event.isComposing || event.altKey || event.ctrlKey || event.metaKey) return;
    const count = indexResults.length;
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (!count) return;
      const next = event.key === "ArrowDown" ? indexActive + 1 : (indexActive < 0 ? count - 1 : indexActive - 1);
      indexSetActive((next + count) % count);
    } else if (event.key === "Enter" && count) {
      event.preventDefault();
      const selected = indexResults.findIndex(result => result.button.getAttribute("aria-current") === "true");
      indexChoose(indexActive >= 0 ? indexActive : (indexQuery.value.trim().length < 2 && selected >= 0 ? selected : 0));
    }
  });
}

// Okuyucu. Kaydırma piksel, ölçek ise levhanın sığdırılmış boyutuna göredir.
const readerView = byId("readerViewport");
const readerImage = byId("readerImage");
const readerStrip = byId("readerStrip");
const readerPointers = new Map();
let readerZoom = 1, readerPanX = 0, readerPanY = 0;
let fitWidth = 1, fitHeight = 1, viewWidth = 1, viewHeight = 1;
let readerRow = null, stripGroup = null, largeTimer = 0;
let readerGesture = null, previousTap = null, touchTime = 0;
let flightImage = null, flightAnimation = null, readerClosing = false;

function clearReaderFlight() {
  flightAnimation?.cancel();
  flightAnimation = null;
  flightImage?.remove();
  flightImage = null;
  reader.classList.remove("reader-flying", "reader-leaving");
  reader.inert = false;
}

function flyReader(from, to, entering) {
  clearReaderFlight();
  const clone = new Image();
  clone.className = "reader-flight";
  clone.alt = "";
  clone.src = readerImage.currentSrc || readerImage.src;
  Object.assign(clone.style, {
    left: to.left + "px", top: to.top + "px",
    width: to.width + "px", height: to.height + "px"
  });
  reader.append(clone);
  reader.classList.add("reader-flying");
  reader.classList.toggle("reader-leaving", !entering);
  reader.inert = !entering;
  flightImage = clone;
  const start = "translate3d(" + (from.left - to.left) + "px," + (from.top - to.top) +
    "px,0) scale(" + from.width / to.width + "," + from.height / to.height + ")";
  const frames = reduced.matches ? [{opacity: entering ? 0 : 1}, {opacity: entering ? 1 : 0}] :
    [{transform: start}, {transform: "none"}];
  flightAnimation = clone.animate(frames, {
    duration: reduced.matches ? 1 : entering ? 420 : 320,
    easing: "cubic-bezier(.2,.8,.2,1)", fill: "both"
  });
  flightAnimation.onfinish = clearReaderFlight;
}

function updateReaderTransform() {
  const limitX = Math.max(0, (fitWidth * readerZoom - viewWidth) / 2);
  const limitY = Math.max(0, (fitHeight * readerZoom - viewHeight) / 2);
  readerPanX = Math.max(-limitX, Math.min(limitX, readerPanX));
  readerPanY = Math.max(-limitY, Math.min(limitY, readerPanY));
  readerImage.style.transform = "translate3d(" + (readerPanX - fitWidth / 2) + "px," +
    (readerPanY - fitHeight / 2) + "px,0) scale(" + readerZoom + ")";
  readerView.toggleAttribute("data-zoomed", readerZoom > 1);
  readerView.dataset.scale = String(readerZoom);
  byId("readerFit").hidden = readerZoom <= 1;
  byId("readerZoomOut").disabled = readerZoom <= 1;
  byId("readerZoomIn").disabled = readerZoom >= 6;
}

function fitReader(aspect) {
  if (!reader.open || !readerRow) return;
  const box = readerView.getBoundingClientRect();
  viewWidth = Math.max(1, box.width);
  viewHeight = Math.max(1, box.height);
  const ratio = aspect || (readerImage.naturalWidth && readerImage.naturalWidth / readerImage.naturalHeight) || fitWidth / fitHeight;
  fitWidth = Math.min(viewWidth, viewHeight * ratio);
  fitHeight = fitWidth / ratio;
  reader.style.setProperty("--reader-letterbox", Math.max(0, (viewHeight - fitHeight) / 2 - 4) + "px");
  readerImage.style.width = fitWidth + "px";
  readerImage.style.height = fitHeight + "px";
  updateReaderTransform();
}

function zoomReaderTo(value, anchorX, anchorY, newX = anchorX, newY = anchorY) {
  if (readerClosing) return;
  const box = readerView.getBoundingClientRect();
  const cx = box.left + box.width / 2, cy = box.top + box.height / 2;
  const next = Math.max(1, Math.min(6, value));
  const factor = next / readerZoom;
  readerPanX = ((newX ?? cx) - cx) - (((anchorX ?? cx) - cx) - readerPanX) * factor;
  readerPanY = ((newY ?? cy) - cy) - (((anchorY ?? cy) - cy) - readerPanY) * factor;
  readerZoom = next;
  updateReaderTransform();
}

function turnReader(delta) {
  if (readerClosing) return;
  const group = chapters[chapter];
  go(group[(group.indexOf(current) + delta + group.length) % group.length], true);
}

function updateReaderStrip() {
  const group = chapters[chapter];
  if (stripGroup !== group) {
    const fragment = document.createDocumentFragment();
    for (const index of group) {
      const row = records[index];
      const button = element("button");
      button.type = "button";
      button.setAttribute("aria-label", row.baslik);
      button.title = row.baslik;
      const thumb = new Image();
      thumb.alt = "";
      thumb.loading = "lazy";
      thumb.src = mini(row);
      button.append(thumb);
      button.onclick = () => { if (!readerClosing) go(index, true); };
      fragment.append(button);
    }
    readerStrip.replaceChildren(fragment);
    stripGroup = group;
  }
  const position = group.indexOf(current);
  for (let i = 0; i < group.length; i++) {
    readerStrip.children[i].setAttribute("aria-current", String(i === position));
  }
  readerStrip.children[position].scrollIntoView({block: "nearest", inline: "nearest"});
}

function renderReader() {
  if (!reader.open || readerClosing) return;
  const row = records[current];
  if (readerRow === row) return;
  readerRow = row;
  clearReaderFlight();
  clearTimeout(largeTimer);
  readerPointers.clear();
  previousTap = readerGesture = null;
  readerZoom = 1;
  readerPanX = readerPanY = 0;
  const group = chapters[chapter];
  byId("readerMeta").textContent = topics[chapter].ad + " · " + pad(group.indexOf(current) + 1) + " / " + pad(group.length);
  byId("readerTitle").textContent = row.baslik;
  const legend = byId("readerLegend");
  legend.hidden = !row.lejant;
  legend.textContent = row.lejant || "";
  readerImage.alt = row.baslik;
  readerImage.src = mini(row);
  updateReaderStrip();
  const hero = byId("specimen").getBoundingClientRect();
  fitReader((readerImage.complete && readerImage.naturalWidth / readerImage.naturalHeight) || hero.width / hero.height || 1.85);
  largeTimer = setTimeout(async () => {
    const big = new Image();
    big.src = full(row);
    try { await big.decode(); } catch { return; }
    if (reader.open && !readerClosing && row === readerRow) readerImage.src = big.src;
  }, 160);
}

function openReader() {
  if (reader.open) return;
  clearReaderFlight();
  const from = byId("specimen").getBoundingClientRect();
  go(current, true);
  readerClosing = false;
  readerRow = null;
  reader.showModal();
  byId("readerClose").focus({preventScroll:true});
  renderReader();
  const to = readerImage.getBoundingClientRect();
  document.body.classList.add("reading");
  reader.classList.add("reader-visible");
  flyReader(from, to, true);
}

function closeReader() {
  if (!reader.open || readerClosing) return;
  readerClosing = true;
  clearTimeout(largeTimer);
  const from = flightImage?.getBoundingClientRect() || readerImage.getBoundingClientRect();
  document.body.classList.remove("reading");
  flyReader(from, byId("specimen").getBoundingClientRect(), false);
  reader.close();
  reader.classList.remove("reader-visible");
  readerPointers.clear();
  readerGesture = previousTap = readerRow = null;
  specimen.focus({preventScroll: true});
  readerClosing = false;
}

function readerPair() {
  const [a, b] = readerPointers.values();
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, distance: Math.hypot(a.x - b.x, a.y - b.y) };
}

function bindReader() {
  readerImage.addEventListener("load", () => fitReader());
  new ResizeObserver(() => fitReader()).observe(readerView);
  byId("readerPrev").onclick = () => turnReader(-1);
  byId("readerNext").onclick = () => turnReader(1);
  byId("readerZoomIn").onclick = () => zoomReaderTo(readerZoom * 1.5);
  byId("readerZoomOut").onclick = () => zoomReaderTo(readerZoom / 1.5);
  byId("readerFit").onclick = () => zoomReaderTo(1);
  byId("readerClose").onclick = closeReader;
  reader.addEventListener("cancel", event => { event.preventDefault(); closeReader(); });
  reader.addEventListener("keydown", event => {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    switch (event.key) {
      case "ArrowLeft": turnReader(-1); break;
      case "ArrowRight": turnReader(1); break;
      case "+": case "=": zoomReaderTo(readerZoom * 1.5); break;
      case "-": zoomReaderTo(readerZoom / 1.5); break;
      case "0": zoomReaderTo(1); break;
      case "Escape": closeReader(); break;
      default: return;
    }
    event.preventDefault();
    event.stopPropagation();
  });
  readerView.addEventListener("wheel", event => {
    event.preventDefault();
    const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? viewHeight : 1;
    zoomReaderTo(readerZoom * Math.exp(-event.deltaY * unit * .0015), event.clientX, event.clientY);
  }, {passive: false});
  readerView.addEventListener("dblclick", event => {
    if (performance.now() - touchTime < 500) return;
    zoomReaderTo(readerZoom === 1 ? 2.5 : 1, event.clientX, event.clientY);
  });
  readerView.addEventListener("pointerdown", event => {
    if (event.button !== 0 || readerClosing || readerPointers.size >= 2) return;
    readerView.setPointerCapture(event.pointerId);
    readerPointers.set(event.pointerId, {x: event.clientX, y: event.clientY});
    if (readerPointers.size === 1) {
      readerGesture = {x: event.clientX, y: event.clientY, start: performance.now(), multi: false, moved: false};
    } else {
      readerGesture.multi = true;
      previousTap = null;
    }
  });
  readerView.addEventListener("pointermove", event => {
    const last = readerPointers.get(event.pointerId);
    if (!last) return;
    const pair = readerPointers.size === 2 ? readerPair() : null;
    readerPointers.set(event.pointerId, {x: event.clientX, y: event.clientY});
    if (Math.hypot(event.clientX - readerGesture.x, event.clientY - readerGesture.y) > 10) readerGesture.moved = true;
    if (pair) {
      const next = readerPair();
      if (pair.distance > 1) zoomReaderTo(readerZoom * next.distance / pair.distance, pair.x, pair.y, next.x, next.y);
    } else if (readerZoom > 1) {
      readerPanX += event.clientX - last.x;
      readerPanY += event.clientY - last.y;
      updateReaderTransform();
    }
  });
  const release = event => {
    if (!readerPointers.delete(event.pointerId)) return;
    if (readerPointers.size) return;
    const gesture = readerGesture;
    readerGesture = null;
    if (event.type !== "pointerup" || event.pointerType !== "touch" || gesture.multi) return;
    const now = performance.now();
    touchTime = now;
    const dx = event.clientX - gesture.x, dy = event.clientY - gesture.y;
    if (readerZoom === 1 && Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy)) {
      previousTap = null;
      turnReader(dx < 0 ? 1 : -1);
    } else if (!gesture.moved && now - gesture.start < 350) {
      if (previousTap && now - previousTap.time < 350 && Math.hypot(event.clientX - previousTap.x, event.clientY - previousTap.y) < 30) {
        zoomReaderTo(readerZoom === 1 ? 2.5 : 1, event.clientX, event.clientY);
        previousTap = null;
      } else previousTap = {x: event.clientX, y: event.clientY, time: now};
    } else previousTap = null;
  };
  readerView.addEventListener("pointerup", release);
  readerView.addEventListener("pointercancel", release);
  readerView.addEventListener("lostpointercapture", release);
}

async function initialize() {
  buildTabs();
  bindIndex(); bindReader(); bindRail(); bindMotion(); bindKeys();
  const initial = readHash() || atlasRecords[0];
  installVolume(initial.cilt, atlasRecords.filter(row => row.cilt === initial.cilt).indexOf(initial));
  intro = reduced.matches || mobileMode ? 0 : -45;
  layout();
  const sceneObserver = new ResizeObserver(layout);
  sceneObserver.observe(stage);
  sceneObserver.observe(document.querySelector(".controls"));
  sceneObserver.observe(document.querySelector(".topic-dock"));
  window.addEventListener("hashchange", () => {
    const row = readHash();
    if (row) navigateRecord(row);
  });
  reduced.addEventListener("change", () => {
    gallery.style.removeProperty("--pan");
    gallery.style.removeProperty("--tilt");
    if (reduced.matches) { ringEffect?.finish(); intro = 0; wake(); }
  });
  await Promise.race([
    Promise.allSettled([...shown].slice(0,40).map(i => leaves[i].image.decode())),
    new Promise(done => setTimeout(done,1500))
  ]);
  ready = true;
  document.body.classList.add("ready");
  if (!reduced.matches) {
    if (!mobileMode) ringTransition({transform:"scale(.35)",opacity:0},{transform:"scale(1)",opacity:1},1100);
    specimen.animate([{transform:"scale(.96)",opacity:0},{transform:"scale(1)",opacity:1}],
      {delay:200,duration:520,easing:"cubic-bezier(.16,1,.3,1)",fill:"backwards"});
  }
  wake();
  setTimeout(() => document.querySelector(".loader")?.remove(),260);
}

initialize();
