"use strict";

// Görsellerin kökü. Sayfa başka bir alan adından çalışırsa (systeme) index.html'de window.ATLAS_ASSET verilir.
const ASSET = (window.ATLAS_ASSET || "") + "img/";
const byId = id => document.getElementById(id);
const pad = n => String(n).padStart(2, "0");
const wrap = (n, size) => ((n % size) + size) % size;
const full = row => ASSET + "b/" + row.dosya;
const mini = row => ASSET + "k/" + row.dosya;
const stage = byId("stage");
const gallery = byId("gallery");
const indexDialog = byId("indexDialog");
const reader = byId("reader");
const reduced = matchMedia("(prefers-reduced-motion: reduce)");
const narrow = matchMedia("(max-width: 768px)");
const fine = matchMedia("(hover: hover) and (pointer: fine)");
const ALL = atlasRecords.length;
const BOLUM_SAYISI = atlasCiltler.reduce((s, c) => s + c.bolumler.length, 0);

// Seçili cildin durumu
let cilt = null;          // atlasCiltler öğesi
let records = [];         // bu cildin levhaları, bölüm sırasıyla
let topics = [];          // bu cildin bölümleri
let chapters = [];        // bölüm başına records indeksleri
let total = 0, step = 0, slots = [], groupOf = [];
let leaves = [];
const indexButtons = new Map();   // kod -> düğme
const ciltButtons = [];

let current = 0, chapter = -1, held = null, hovered = null;
let angle = 0, target = 0, intro = 0, travelling = false;
let frame = 0, lastFrame = 0, drag = null, pointer = null, pan = 0, tiltOffset = 0;
let ready = false, radius = 0, previewTimer = 0;

function element(tag, className, text) {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (text !== undefined) el.textContent = text;
  return el;
}

// Konunun ilk görseli: varsa boyalı atlas görseli
const ilkGorsel = i => chapters[i].find(x => records[x].boyali) ?? chapters[i][0];

function setCilt(no) {
  cilt = atlasCiltler.find(c => c.no === no);
  topics = cilt.bolumler;
  records = atlasRecords.filter(r => r.cilt === no);
  chapters = topics.map(t => records.flatMap((r, i) => r.kod === t.kod ? [i] : []));
  total = records.length;
  step = 360 / total;
  // Konu grupları arasına boşluk: her grup kendi yayında, gruplar arasında GAP kadar ara
  const GAP = Math.max(2.2, total / 60);
  const raw = [];
  let pos = 0;
  chapters.forEach((group, g) => {
    if (g) pos += GAP;
    group.forEach(() => { raw.push(pos); pos += 1; });
  });
  const span = pos + GAP;
  slots = raw.map(p => p * total / span);
  groupOf = new Array(total);
  chapters.forEach((group, g) => group.forEach(i => { groupOf[i] = g; }));
  held = null; hovered = null; chapter = -1; current = 0;
  gallery.classList.remove("grup-acik"); byId("grupEtiket")?.classList.remove("on");
  angle = target = 0;
  ciltButtons.forEach((b, i) => b.setAttribute("aria-selected", String(i + 1 === no)));
  byId("ciltNo").textContent = "CİLT " + pad(no) + " / " + pad(atlasCiltler.length);
  byId("ciltAd").textContent = cilt.ad;
  buildRing();
}

function buildRing() {
  leaves = [];
  const fragment = document.createDocumentFragment();
  records.forEach((record, i) => {
    const item = element("div", "item");
    item.dataset.index = i;
    const leaf = element("span", "leaf");
    const image = element("img");
    image.alt = "";
    image.draggable = false;
    image.decoding = "async";
    image.src = mini(record);
    leaf.append(image);
    item.append(leaf);
    fragment.append(item);
    leaves.push({item, leaf, image});
  });
  gallery.replaceChildren(fragment);
}

function buildCiltTabs() {
  const nav = byId("ciltTabs");
  atlasCiltler.forEach(c => {
    const b = element("button", "cilt-tab");
    b.setAttribute("role", "tab");
    b.append(element("b", "", pad(c.no)), element("span", "", c.ad));
    b.title = c.ad + " · " + c.bolumler.reduce((s, x) => s + x.levha, 0) + " görsel";
    b.onclick = () => switchCilt(c.no);
    nav.append(b);
    ciltButtons.push(b);
  });
}

function buildIndex() {
  byId("totals").textContent = atlasCiltler.length + " cilt  /  " + BOLUM_SAYISI + " konu  /  " + ALL + " görsel";
  byId("imzaSayi").textContent = "DAHİLİYE · " + atlasCiltler.length + " CİLT · " + BOLUM_SAYISI + " KONU · " + ALL + " GÖRSEL";
  const list = byId("indexList");
  atlasCiltler.forEach(c => {
    const head = element("h3", "index-cilt");
    head.append(element("b", "", "CİLT " + pad(c.no)), element("span", "", c.ad));
    list.append(head);
    const grid = element("div", "index-grid");
    c.bolumler.forEach((t, i) => {
      const button = element("button");
      const first = atlasRecords.find(r => r.kod === t.kod);
      const thumbnail = element("img");
      thumbnail.alt = "";
      thumbnail.loading = "lazy";
      thumbnail.src = mini(first);
      const label = element("span", "", t.ad);
      label.append(element("small", "", t.levha + " görsel"));
      button.append(element("b", "", pad(i + 1)), thumbnail, label);
      button.title = t.tam;
      button.addEventListener("click", () => {
        indexDialog.close();
        if (cilt.no !== c.no) switchCilt(c.no, i);
        else go(ilkGorsel(i));
      });
      grid.append(button);
      indexButtons.set(t.kod, button);
    });
    list.append(grid);
  });
}

function populateStrip(strip, compact = false) {
  const fragment = document.createDocumentFragment();
  chapters[chapter].forEach((index, i) => {
    const record = records[index];
    const button = element("button", "thumb");
    button.dataset.index = index;
    const box = element("span", "thumb-img");
    const image = element("img");
    image.loading = "lazy";
    image.src = mini(record);
    image.alt = "";
    box.append(image, element("span", "plate-count", pad(i + 1)));
    button.append(box);
    if (compact) {
      button.setAttribute("aria-label", record.baslik);
      button.title = record.baslik;
    } else {
      button.append(element("span", "thumb-name", record.baslik));
    }
    button.addEventListener("click", () => { go(index); if (!compact && !reader.open) openReader(); });
    fragment.append(button);
  });
  strip.replaceChildren(fragment);
  strip.scrollLeft = 0;
}

function setPreview(record) {
  const img = byId("preview");
  clearTimeout(previewTimer);
  img.src = mini(record);
  previewTimer = setTimeout(() => {
    const big = new Image();
    big.src = full(record);
    big.decode().then(() => { if (records[current] === record) img.src = big.src; }).catch(() => {});
  }, travelling || drag ? 420 : 160);
}

function updateSelection(next) {
  leaves[current]?.item.classList.remove("current");
  current = next;
  const record = records[current];
  const topicIndex = topics.findIndex(t => t.kod === record.kod);
  if (chapter !== topicIndex) {
    chapter = topicIndex;
    const t = topics[chapter];
    byId("topicNo").textContent = "KONU " + pad(chapter + 1) + " / " + pad(topics.length);
    byId("topicTitle").textContent = t.ad;
    byId("folioNo").textContent = pad(cilt.no) + "." + pad(chapter + 1);
    byId("folioTitle").textContent = t.ad;
    byId("topicCount").textContent = pad(chapter + 1) + " / " + pad(topics.length);
    indexButtons.forEach((button, kod) => button.setAttribute("aria-current", String(kod === t.kod)));
    populateStrip(byId("strip"));
  }
  const paired = held !== null && held !== current;
  byId("plateNo").textContent = "GÖRSEL " + pad(current + 1) + " / " + total;
  setPreview(record);
  byId("preview").alt = record.baslik;
  byId("previewId").textContent = paired ? "L." + pad(current + 1) : record.baslik;
  byId("specimen").setAttribute("aria-label", record.baslik + " · " + (paired ? "Birlikte oku" : "Görseli aç"));
  byId("lightbox").classList.toggle("paired", paired);
  byId("pinnedCard").hidden = !paired;
  byId("read").firstChild.textContent = paired ? "Birlikte oku " : "Görseli aç ";
  byId("pinLabel").textContent = held !== null ? "Pimi çıkar" : "Sabitle";
  byId("pin").setAttribute("aria-pressed", String(held !== null));
  byId("pin").title = held !== null ? "Sabit levhayı bırak" : "Karşılaştırmak için bu levhayı sabitle";
  byId("legend").textContent = held !== null ? "L." + pad(held + 1) + " sabit · İkinci levhayı seç" : "Çevirmek için kaydır veya sürükle";
  leaves[current].item.classList.add("current");
  const strip = byId("strip");
  for (const thumb of strip.children) {
    const on = Number(thumb.dataset.index) === current;
    thumb.setAttribute("aria-current", String(on));
    if (on && !drag) thumb.scrollIntoView({block: "nearest", inline: "nearest", behavior: reduced.matches ? "auto" : "smooth"});
  }
  if (reader.open) renderReader();
}

function paint() {
  const position = wrap(angle + intro, total);
  const index = Math.floor(position);
  const start = slots[index];
  const end = slots[index + 1] ?? slots[0] + total;
  const spin = (start + (position - index) * (end - start)) * step;
  for (let i = 0; i < leaves.length; i++) {
    const degrees = 180 + slots[i] * step - spin;
    const c = Math.cos(degrees * Math.PI / 180);
    const {item, leaf} = leaves[i];
    item.style.transform = "rotateZ(" + degrees.toFixed(2) + "deg)";
    leaf.style.opacity = (1 - (c + 1) * .245).toFixed(3);
  }
}

function layout() {
  const {width, height} = stage.getBoundingClientRect();
  radius = Math.min(width * .424, height * .65);
  stage.style.setProperty("--r", radius.toFixed(1) + "px");
  stage.style.setProperty("--cw", (radius * .29).toFixed(1) + "px");
  stage.style.setProperty("--ch", (radius * .196).toFixed(1) + "px");
  paint();
}

function hitAt(x, y) {
  const el = document.elementFromPoint(x, y)?.closest(".item");
  return el ? Number(el.dataset.index) : null;
}

function setHover(index) {
  if (hovered === index) return;
  if (hovered !== null) leaves[hovered]?.item.classList.remove("hovered");
  const oldGroup = hovered === null ? null : groupOf[hovered];
  hovered = index;
  const newGroup = hovered === null ? null : groupOf[hovered];
  if (hovered !== null) leaves[hovered].item.classList.add("hovered");
  if (oldGroup !== newGroup) {
    if (oldGroup !== null) chapters[oldGroup]?.forEach(i => leaves[i]?.item.classList.remove("grup"));
    if (newGroup !== null) chapters[newGroup].forEach(i => leaves[i].item.classList.add("grup"));
    gallery.classList.toggle("grup-acik", newGroup !== null);
  }
  const tag = byId("grupEtiket");
  if (newGroup === null) tag.classList.remove("on");
  else {
    tag.firstChild.textContent = topics[newGroup].ad;
    tag.lastChild.textContent = topics[newGroup].levha + " görsel";
    tag.classList.add("on");
  }
}

function animate(time) {
  const dt = Math.min(48, time - (lastFrame || time - 16.7));
  lastFrame = time;
  const ease = reduced.matches ? 1 : 1 - Math.exp(-dt / 94);
  angle += (target - angle) * ease;
  intro *= reduced.matches ? 0 : Math.exp(-dt / 175);
  if (Math.abs(angle - target) < .008) angle = target;
  if (Math.abs(intro) < .006) intro = 0;
  paint();
  const moving = angle !== target || intro !== 0;
  if (!travelling && ready && !intro) {
    const index = wrap(Math.round(angle), total);
    if (index !== current) updateSelection(index);
  }
  if (pointer && !drag && !intro) setHover(hitAt(pointer.x, pointer.y));
  if (moving) frame = requestAnimationFrame(animate);
  else {
    frame = lastFrame = 0;
    travelling = false;
  }
}

function wake() {
  if (!frame) frame = requestAnimationFrame(animate);
}

function go(index, immediate = reader.open) {
  index = wrap(index, total);
  const nearest = angle + wrap(index - angle + total / 2, total) - total / 2;
  target = nearest;
  travelling = true;
  intro = 0;
  if (immediate) {
    angle = target;
    paint();
  }
  updateSelection(index);
  wake();
}

async function switchCilt(no, topicIndex = 0) {
  if (reader.open) reader.close();
  document.body.classList.add("switching");
  setCilt(no);
  layout();
  const ilk = ilkGorsel(topicIndex);
  angle = target = ilk;
  updateSelection(ilk);
  await Promise.race([
    Promise.allSettled(leaves.map(l => l.image.decode())),
    new Promise(r => setTimeout(r, 1800))
  ]);
  paint();
  document.body.classList.remove("switching");
  intro = reduced.matches ? 0 : -Math.min(24, total / 4);
  wake();
  byId("status").textContent = "Cilt " + no + ": " + cilt.ad + " açıldı.";
}

function scrub(delta) {
  if (!ready) return;
  travelling = false;
  intro = 0;
  target += delta;
  wake();
}

function togglePin() {
  if (held !== null) {
    leaves[held].item.classList.remove("held");
    held = null;
    updateSelection(current);
    byId("status").textContent = "Pim çıkarıldı.";
    return;
  }
  held = current;
  const origin = byId("preview").getBoundingClientRect();
  leaves[held].item.classList.add("held");
  byId("pinnedImg").src = full(records[held]);
  byId("pinnedImg").alt = records[held].baslik;
  byId("pinnedId").textContent = "SABİT · L." + pad(held + 1);
  byId("status").textContent = records[held].baslik + " sabitlendi.";
  const group = chapters[chapter];
  go(group[(group.indexOf(current) + 1) % group.length]);
  if (!reduced.matches) {
    const fixed = byId("pinnedCard");
    const end = fixed.getBoundingClientRect();
    const dx = origin.left + origin.width / 2 - end.left - end.width / 2;
    const dy = origin.top + origin.height / 2 - end.top - end.height / 2;
    fixed.animate([
      {transform: "translate(" + dx + "px," + dy + "px) scale(" + origin.width / end.width + ")"},
      {transform: "none"}
    ], {duration: 420, easing: "cubic-bezier(.2,.8,.2,1)"});
    byId("specimen").animate([{opacity: 0, transform: "translateX(18px)"}, {opacity: 1, transform: "none"}], {duration: 430});
  }
}

function readingFigure(index, pinned) {
  const record = records[index];
  const fig = element("figure");
  const paper = element("div", "paper");
  const zoom = element("button");
  const image = element("img");
  image.alt = record.baslik;
  image.src = mini(record);
  const big = new Image();
  big.src = full(record);
  big.decode().then(() => { image.src = big.src; }).catch(() => { image.src = full(record); });
  zoom.title = "Büyüt / Sığdır";
  zoom.setAttribute("aria-label", record.baslik + " · Büyüt");
  zoom.setAttribute("aria-pressed", "false");
  const sizeControl = element("button", "size-control", "Büyüt ↗");
  const resizePaper = () => {
    const enlarged = paper.classList.toggle("zoom");
    zoom.setAttribute("aria-pressed", String(enlarged));
    zoom.setAttribute("aria-label", record.baslik + (enlarged ? " · Sığdır" : " · Büyüt"));
    sizeControl.textContent = enlarged ? "Sığdır ↙" : "Büyüt ↗";
    sizeControl.setAttribute("aria-pressed", String(enlarged));
    paper.scrollTo(0, 0);
  };
  zoom.onclick = sizeControl.onclick = resizePaper;
  zoom.append(image);
  paper.append(zoom);
  const caption = element("figcaption");
  const meta = element("div", "caption-meta");
  meta.append(element("small", "", (pinned ? "SABİT · " : "") + "CİLT " + pad(cilt.no) + "  /  " + record.konu + "  /  L." + pad(chapters[chapter].indexOf(index) + 1)), sizeControl);
  caption.append(meta, element("h3", "", record.baslik));
  if (record.lejant) caption.append(element("p", "", record.lejant));
  fig.append(paper, caption);
  return fig;
}

function renderReader() {
  const pair = held !== null && held !== current;
  const reading = byId("reading");
  reading.classList.toggle("pair", pair);
  const figures = pair ? [readingFigure(held, true), readingFigure(current, false)] : [readingFigure(current, false)];
  reading.replaceChildren(...figures);
  byId("readerTitle").textContent = pair ? "Yan yana okuma" : topics[chapter].ad;
  const group = chapters[chapter];
  byId("readerNo").textContent = pad(group.indexOf(current) + 1) + " / " + pad(group.length);
  for (const thumb of byId("readerStrip").children) {
    const index = Number(thumb.dataset.index);
    const on = index === current;
    thumb.setAttribute("aria-current", String(on));
    thumb.disabled = pair && index === held;
    if (on) thumb.scrollIntoView({block: "nearest", inline: "nearest"});
  }
}

function openReader() {
  go(current, true);
  populateStrip(byId("readerStrip"), true);
  renderReader();
  reader.showModal();
  reader.scrollTop = 0;
}

function turnPage(direction) {
  if (!reader.open) {
    go(current + direction);
    return;
  }
  const group = chapters[chapter];
  const position = group.indexOf(current);
  let index = wrap(position + direction, group.length);
  if (group[index] === held) index = wrap(index + direction, group.length);
  go(group[index]);
}

function bindControls() {
  byId("read").onclick = byId("specimen").onclick = openReader;
  byId("pin").onclick = byId("pinnedCard").onclick = togglePin;
  byId("openIndex").onclick = () => {
    indexDialog.showModal();
    indexButtons.get(topics[chapter].kod)?.scrollIntoView({block: "center"});
  };
  byId("prevTopic").onclick = () => go(ilkGorsel(wrap(chapter - 1, topics.length)));
  byId("nextTopic").onclick = () => go(ilkGorsel(wrap(chapter + 1, topics.length)));
  byId("prevPlate").onclick = () => turnPage(-1);
  byId("nextPlate").onclick = () => turnPage(1);
  document.querySelectorAll("[data-close]").forEach(btn => { btn.onclick = () => btn.closest("dialog").close(); });
  document.querySelectorAll("dialog").forEach(dialog => {
    dialog.addEventListener("click", e => {
      const r = dialog.getBoundingClientRect();
      if (e.target === dialog && (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)) dialog.close();
    });
  });
  document.addEventListener("keydown", e => {
    if (!ready || indexDialog.open || e.altKey || e.metaKey || e.ctrlKey) return;
    if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
      e.preventDefault();
      turnPage(e.key === "ArrowLeft" ? -1 : 1);
    }
  });
}

function bindMotion() {
  stage.addEventListener("pointerdown", e => {
    if (!ready || e.button !== 0 || e.target.closest("button") || drag) return;
    drag = {id:e.pointerId, x:e.clientX, y:e.clientY, startX:e.clientX, startY:e.clientY, hit:hitAt(e.clientX, e.clientY), moved:false};
    stage.setPointerCapture(e.pointerId);
  });
  stage.addEventListener("pointermove", e => {
    if (drag && e.pointerId === drag.id) {
      if (!drag.moved && Math.hypot(e.clientX - drag.startX, e.clientY - drag.startY) < 4) return;
      drag.moved = true;
      scrub(((drag.x - e.clientX) + (drag.y - e.clientY) * .45) / (narrow.matches ? 11 : 16));
      drag.x = e.clientX;
      drag.y = e.clientY;
      setHover(null);
    } else if (e.pointerType === "mouse") {
      pointer = {x:e.clientX, y:e.clientY};
      byId("grupEtiket").style.transform = "translate3d(" + (e.clientX + 16) + "px," + (e.clientY + 18) + "px,0)";
      const rect = stage.getBoundingClientRect();
      pan = (0.5 - (e.clientX - rect.left) / rect.width) * 3;
      tiltOffset = ((e.clientY - rect.top) / rect.height - .5) * 3;
      if (!reduced.matches) {
        gallery.style.setProperty("--pan", pan + "deg");
        gallery.style.setProperty("--tilt", (60 + tiltOffset) + "deg");
      }
      setHover(hitAt(e.clientX, e.clientY));
    }
  });
  const finish = e => {
    if (!drag || drag.id !== e.pointerId) return;
    const {hit, moved} = drag;
    drag = null;
    if (stage.hasPointerCapture(e.pointerId)) stage.releasePointerCapture(e.pointerId);
    if (e.type === "pointerup" && !moved && hit !== null) go(hit);
    else if (moved) { target = Math.round(target); wake(); }
  };
  stage.addEventListener("pointerup", finish);
  stage.addEventListener("pointercancel", finish);
  stage.addEventListener("pointerleave", () => {pointer = null;setHover(null);});
  window.addEventListener("wheel", e => {
    if (e.ctrlKey || !ready || reader.open || indexDialog.open) return;
    if (!stage.contains(e.target)) return;
    e.preventDefault();
    const factor = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? innerHeight : 1;
    const delta = Math.abs(e.deltaY) >= Math.abs(e.deltaX) ? e.deltaY : e.deltaX;
    scrub(Math.max(-6, Math.min(6, delta * factor / 52)));
  }, {passive:false});
  const cursor = byId("cursor");
  window.addEventListener("pointermove", e => {
    if (!fine.matches || e.pointerType !== "mouse") return;
    cursor.style.transform = "translate3d(" + (e.clientX - 4.5) + "px," + (e.clientY - 4.5) + "px,0)";
    document.body.classList.add("pointer");
  }, {passive:true});
  document.documentElement.addEventListener("pointerleave", () => document.body.classList.remove("pointer"));
}


// ---- Arama: başlık ve konu adında, Türkçe harf duyarlı ----
const katla = t => (t || "").toLocaleLowerCase("tr").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/ı/g, "i");
const aramaDizini = atlasRecords.map(r => katla(r.baslik + " " + r.konu + " " + r.bolum));
async function kaydaGit(rec) {
  if (cilt.no !== rec.cilt) {
    const c = atlasCiltler.find(x => x.no === rec.cilt);
    await switchCilt(rec.cilt, c.bolumler.findIndex(b => b.kod === rec.kod));
  }
  go(records.indexOf(rec));
}
function bindSearch() {
  const box = byId("ara"), list = byId("araSonuc");
  let secili = -1, sonuc = [];
  const ciz = () => {
    const q = katla(box.value.trim());
    if (q.length < 2) { list.hidden = true; list.replaceChildren(); sonuc = []; return; }
    const parca = q.split(/\s+/);
    sonuc = [];
    const puan = r => { const b = katla(r.baslik), k = katla(r.konu); return parca.reduce((s, p) => s + (b.startsWith(p) ? 4 : b.includes(p) ? 3 : k.includes(p) ? 1 : 0), 0); };
    for (let i = 0; i < atlasRecords.length; i++)
      if (parca.every(p => aramaDizini[i].includes(p))) sonuc.push(atlasRecords[i]);
    sonuc = sonuc.map((r, i) => [puan(r), i, r]).sort((a, b) => b[0] - a[0] || a[1] - b[1]).slice(0, 14).map(x => x[2]);
    secili = sonuc.length ? 0 : -1;
    const frag = document.createDocumentFragment();
    sonuc.forEach((r, i) => {
      const b = element("button", "ara-oge");
      b.setAttribute("role", "option");
      b.setAttribute("aria-selected", String(i === secili));
      const img = element("img"); img.alt = ""; img.loading = "lazy"; img.src = mini(r);
      const t = element("span", "", r.baslik);
      t.append(element("small", "", "Cilt " + pad(r.cilt) + " · " + r.konu));
      b.append(img, t);
      b.onmousedown = e => e.preventDefault();
      b.onclick = () => { list.hidden = true; box.blur(); kaydaGit(r); };
      frag.append(b);
    });
    if (!sonuc.length) frag.append(element("div", "ara-bos", "Sonuç yok"));
    list.replaceChildren(frag);
    list.hidden = false;
  };
  box.addEventListener("input", ciz);
  box.addEventListener("focus", ciz);
  box.addEventListener("blur", () => setTimeout(() => { list.hidden = true; }, 120));
  box.addEventListener("keydown", e => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (!sonuc.length) return;
      secili = wrap(secili + (e.key === "ArrowDown" ? 1 : -1), sonuc.length);
      [...list.children].forEach((c, i) => c.setAttribute("aria-selected", String(i === secili)));
      list.children[secili]?.scrollIntoView({block: "nearest"});
    } else if (e.key === "Enter" && secili >= 0) {
      list.hidden = true; box.blur(); kaydaGit(sonuc[secili]);
    } else if (e.key === "Escape") { box.value = ""; ciz(); box.blur(); }
    e.stopPropagation();
  });
}
async function initialize() {
  buildCiltTabs();
  buildIndex();
  setCilt(1);
  angle = target = ilkGorsel(0);
  updateSelection(ilkGorsel(0));
  bindControls();
  bindMotion();
  bindSearch();
  layout();
  new ResizeObserver(layout).observe(stage);
  await Promise.race([
    Promise.allSettled(leaves.map(leaf => leaf.image.decode())),
    new Promise(r => setTimeout(r, 3500))
  ]);
  paint();
  await new Promise(requestAnimationFrame);
  await new Promise(requestAnimationFrame);
  document.body.classList.add("ready");
  ready = true;
  intro = reduced.matches ? 0 : -Math.min(60, total / 3);
  wake();
  setTimeout(() => document.querySelector(".loader")?.remove(), 360);
}

initialize();
