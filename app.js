'use strict';

const el = (id) => document.getElementById(id);
const storageKey = 'casefile.workspace.v1';
const labels = { note: 'Field note', photo: 'Photograph', pdf: 'Document', link: 'Web link', file: 'Attachment' };
const raster = /^data:image\/(png|jpeg|gif|webp|avif|bmp);base64,/i;
const sampleImage = 'assets/pier.jpg';
const sample = {
  id: 'case-014', title: 'The Hollow Pier', cards: [
    { id: 'photo', type: 'photo', title: 'Warehouse 7', body: 'North quay · security camera still', date: '2025-11-03', tags: 'North quay', x: 91, y: 91, data: sampleImage, name: 'pier.jpg' },
    { id: 'note', type: 'note', title: 'Witness statement', body: 'A vehicle was seen at the north gate shortly after midnight. The witness remembers two people by the loading doors.', date: '2025-11-04', tags: 'Witness, Unverified', x: 442, y: 52 },
    { id: 'time', type: 'note', title: 'Last recorded entry', body: '00:42 — Service gate access was logged. Compare with the camera clock and the witness timeline.', date: '2025-11-05', tags: 'Access log', x: 369, y: 337 },
    { id: 'lead', type: 'note', title: 'Follow-up leads', body: 'Check the gate maintenance logs. Confirm whether the north camera was running on local time.', date: '2025-11-06', tags: 'To verify', x: 707, y: 243 },
  ], links: [['photo', 'note'], ['photo', 'time'], ['note', 'lead'], ['time', 'lead']],
};
const clone = (value) => structuredClone(value);
const uuid = () => globalThis.crypto?.randomUUID?.() ?? Date.now().toString(36) + Math.random().toString(36).slice(2);
const viewport = el('viewport');
const scene = el('scene');
const canvas = el('ropes');
const ctx = canvas.getContext('2d');
const dialog = el('dialog');
const content = el('dialog-content');
const before = [];
const after = [];
const view = { x: 0, y: 0, scale: 1 };
let mode = 'select';
let selected = '';
let firstPin = '';
let gesture;
let currentView = 'board';
let toastTimer;
let workspace;
try { workspace = JSON.parse(localStorage.getItem(storageKey)); } catch { /* Allow private browsing. */ }
if (!workspace?.cases?.length) workspace = { cases: [clone(sample)], active: sample.id };

function activeCase() {
  return workspace.cases.find((item) => item.id === workspace.active) ?? workspace.cases[0];
}

function save() {
  try {
    localStorage.setItem(storageKey, JSON.stringify(workspace));
    el('save-status').textContent = 'Saved on this device';
  } catch {
    el('save-status').textContent = 'Storage full or unavailable. Export now.';
    notify('Local storage could not save these edits. Export the case before closing.');
  }
}

function notify(message) {
  clearTimeout(toastTimer);
  el('toast').textContent = message;
  el('toast').hidden = false;
  toastTimer = setTimeout(() => { el('toast').hidden = true; }, 4400);
}

function checkpoint(previous = clone(workspace)) {
  // Keep only a small number of snapshots because attachments can be large.
  before.push(previous);
  if (before.length > 20) before.shift();
  after.length = 0;
}

function change(update) {
  checkpoint();
  update();
  save();
  render();
}

function history(source, destination) {
  if (!source.length) return;
  destination.push(clone(workspace));
  workspace = source.pop();
  selected = '';
  firstPin = '';
  save();
  render();
}

function make(tag, value, className) {
  const node = document.createElement(tag);
  if (value) node.textContent = value;
  if (className) node.className = className;
  return node;
}

function action(label, run, className) {
  const button = make('button', label, className);
  button.type = 'button';
  button.addEventListener('click', run);
  return button;
}

function webURL(value) {
  try {
    const url = new URL(value);
    return ['https:', 'http:'].includes(url.protocol) ? url.href : '';
  } catch { return ''; }
}

function matches(card) {
  const terms = el('search').value.trim().toLowerCase().split(/\s+/);
  const text = [card.title, card.body, card.date, card.tags, labels[card.type]].join(' ').toLowerCase();
  return terms.every((term) => text.includes(term));
}

function drawRopes() {
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  const points = new Map(activeCase().cards.map((card) => [card.id, card]));
  for (const [from, to] of activeCase().links) {
    const a = points.get(from);
    const b = points.get(to);
    if (!a || !b) continue;
    const x1 = a.x + 111, x2 = b.x + 111, y1 = a.y + 13, y2 = b.y + 13;
    const slack = Math.min(100, Math.abs(x2 - x1) * .19 + Math.abs(y2 - y1) * .06);
    ctx.globalAlpha = matches(a) && matches(b) ? 1 : .15;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.bezierCurveTo(x1 + (x2 - x1) / 3, y1 + slack, x2 - (x2 - x1) / 3, y2 + slack, x2, y2);
    ctx.lineWidth = 5;
    ctx.strokeStyle = '#150a08';
    ctx.stroke();
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = '#c26353';
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
}

function renderCard(card) {
  const node = make('article', '', 'card');
  node.dataset.id = card.id;
  node.style.left = card.x + 'px';
  node.style.top = card.y + 'px';
  node.classList.toggle('selected', selected === card.id);
  node.classList.toggle('pending', firstPin === card.id);
  node.classList.toggle('filtered', !matches(card));

  const heading = make('div', '', 'card-head');
  const edit = action('⋯', () => editCard(card));
  edit.title = 'Edit ' + card.title;
  edit.setAttribute('aria-label', edit.title);
  heading.append(make('span', labels[card.type], 'meta'), make('span', '', 'pin'), edit);
  node.append(heading);
  if (card.type === 'photo' && (card.data === sampleImage || raster.test(card.data))) {
    const image = make('img');
    image.src = card.data;
    image.alt = card.title;
    image.draggable = false;
    node.append(image);
  }
  const body = make('div', '', 'card-body');
  body.append(make('h2', card.title));
  if (card.body) body.append(make('p', card.body));
  const url = card.type === 'link' ? webURL(card.url) : '';
  if (url) {
    const link = make('a', 'Open link ↗', 'card-open');
    link.href = url;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    body.append(link, make('br'));
  }
  if (card.data) {
    const attachment = action(card.type === 'pdf' ? 'Preview PDF' : 'Download file', () => openAttachment(card), 'card-open');
    body.append(attachment, make('br'));
  }
  for (const tag of (card.tags || '').split(',').map((value) => value.trim()).filter(Boolean)) {
    body.append(make('span', tag, 'tag'));
  }
  if (card.date) body.append(make('div', card.date, 'date'));
  node.append(body);
  node.addEventListener('dblclick', (event) => {
    if (mode === 'select' && !event.target.closest('button,a')) editCard(card);
  });
  return node;
}

function render() {
  const item = activeCase();
  el('case-title').textContent = item.title;
  el('case-number').textContent = item.id === sample.id ? 'CASE 014' : 'CASE FILE';
  el('cases').replaceChildren(...workspace.cases.map((entry) => {
    const button = action('', () => switchCase(entry.id), 'nav' + (entry.id === item.id ? ' active' : ''));
    button.title = entry.title;
    button.append(document.createTextNode('▰'), make('span', entry.title));
    return button;
  }));
  el('cards').replaceChildren(...item.cards.map(renderCard));
  el('empty-board').hidden = item.cards.length > 0;
  el('counts').textContent = item.cards.length + ' ITEMS  ·  ' + item.links.length + ' CONNECTIONS';
  el('undo').disabled = !before.length;
  el('redo').disabled = !after.length;
  el('timeline').replaceChildren(...[...item.cards].filter(matches)
    .sort((a, b) => (a.date || '9999').localeCompare(b.date || '9999')).map((card) => {
      const row = action('', () => editCard(card), 'timeline-item');
      row.append(make('span', card.date || 'Undated', 'date'), make('strong', card.title));
      return row;
    }));
  if (!el('timeline').childElementCount) el('timeline').append(make('p', 'No matching evidence.'));
  drawRopes();
}

function switchCase(id) {
  workspace.active = id;
  selected = '';
  firstPin = '';
  el('search').value = '';
  save();
  render();
  fit();
}

function showView(next) {
  currentView = next;
  const timeline = next === 'timeline';
  el('timeline').hidden = !timeline;
  el('viewport').hidden = timeline;
  el('board-view').classList.toggle('active', !timeline);
  el('timeline-view').classList.toggle('active', timeline);
  for (const button of el('toolbar').querySelectorAll('.tools button')) {
    button.hidden = timeline && ['select', 'pan', 'connect'].includes(button.id);
  }
  if (!timeline) fit();
}

function transform() {
  scene.style.transform = 'translate(' + view.x + 'px,' + view.y + 'px) scale(' + view.scale + ')';
  el('fit').textContent = Math.round(view.scale * 100) + '%';
}

function fit() {
  if (currentView !== 'board') return;
  const cards = activeCase().cards;
  if (!cards.length) {
    Object.assign(view, { x: 15, y: 15, scale: 1 });
  } else {
    const minimumX = Math.min(...cards.map((card) => card.x));
    const minimumY = Math.min(...cards.map((card) => card.y));
    const maximumX = Math.max(...cards.map((card) => card.x + 223));
    const maximumY = Math.max(...Array.from(el('cards').children, (node) => node.offsetTop + node.offsetHeight));
    view.scale = Math.max(.16, Math.min(1, (viewport.clientWidth - 42) / (maximumX - minimumX),
      (viewport.clientHeight - 85) / Math.max(145, maximumY - minimumY)));
    view.x = (viewport.clientWidth - (maximumX - minimumX) * view.scale) / 2 - minimumX * view.scale;
    view.y = Math.max(20, (viewport.clientHeight - 35 - (maximumY - minimumY) * view.scale) / 2) - minimumY * view.scale;
  }
  transform();
}

function zoom(multiplier, x = viewport.clientWidth / 2, y = viewport.clientHeight / 2) {
  const oldScale = view.scale;
  view.scale = Math.max(.16, Math.min(2, view.scale * multiplier));
  view.x = x - (x - view.x) * view.scale / oldScale;
  view.y = y - (y - view.y) * view.scale / oldScale;
  transform();
}

function setMode(next) {
  mode = next;
  firstPin = '';
  ['select', 'pan', 'connect'].forEach((name) => el(name).classList.toggle('active', name === next));
  viewport.style.cursor = next === 'pan' ? 'grab' : next === 'connect' ? 'crosshair' : '';
  el('hint').textContent = next === 'connect' ? 'Choose the first piece of evidence' :
    next === 'pan' ? 'Drag anywhere to move the board' : 'Drag to arrange · Connect to link evidence';
  render();
}

function connectTo(id) {
  if (!firstPin || firstPin === id) {
    firstPin = firstPin === id ? '' : id;
  } else {
    const start = firstPin;
    firstPin = '';
    const pair = (link) => link.includes(start) && link.includes(id);
    const found = activeCase().links.some(pair);
    change(() => {
      const item = activeCase();
      if (found) item.links = item.links.filter((link) => !pair(link));
      else item.links.push([start, id]);
    });
    notify(found ? 'Connection removed' : 'Evidence connected');
  }
  el('hint').textContent = firstPin ? 'Choose the second piece of evidence' : 'Choose the first piece of evidence';
  render();
}

const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
viewport.addEventListener('pointerdown', (event) => {
  if (gesture || event.button !== 0 || event.target.closest('button,a')) return;
  const node = event.target.closest('.card');
  const id = node?.dataset.id;
  if (id && mode === 'connect') {
    connectTo(id);
    return;
  }
  const card = id && mode === 'select' ? activeCase().cards.find((entry) => entry.id === id) : null;
  if (card) {
    selected = id;
    for (const child of el('cards').children) child.classList.toggle('selected', child === node);
  } else {
    selected = '';
    el('cards').querySelector('.selected')?.classList.remove('selected');
  }
  gesture = { id: event.pointerId, x: event.clientX, y: event.clientY, card, node,
    originX: card?.x ?? view.x, originY: card?.y ?? view.y };
});
viewport.addEventListener('pointermove', (event) => {
  if (gesture?.id !== event.pointerId) return;
  const dx = event.clientX - gesture.x;
  const dy = event.clientY - gesture.y;
  if (!gesture.moved && Math.abs(dx) + Math.abs(dy) < 4) return;
  const { card, node, originX, originY } = gesture;
  if (!gesture.moved) {
    viewport.setPointerCapture(event.pointerId);
    if (card) gesture.previous = clone(workspace);
  }
  gesture.moved = true;
  if (card) {
    card.x = clamp(originX + dx / view.scale, 4, 2170);
    card.y = clamp(originY + dy / view.scale, 4, 1350);
    node.style.left = card.x + 'px';
    node.style.top = card.y + 'px';
    drawRopes();
  } else {
    view.x = originX + dx;
    view.y = originY + dy;
    transform();
  }
});
function endGesture(event) {
  if (gesture?.id !== event.pointerId) return;
  if (gesture.previous) {
    checkpoint(gesture.previous);
    save();
    render();
  }
  gesture = null;
}
window.addEventListener('pointerup', endGesture);
viewport.addEventListener('pointercancel', endGesture);
viewport.addEventListener('lostpointercapture', endGesture);
viewport.addEventListener('wheel', (event) => {
  if (event.target.closest('.zoom')) return;
  event.preventDefault();
  const rect = viewport.getBoundingClientRect();
  zoom(event.deltaY < 0 ? 1.12 : 1 / 1.12, event.clientX - rect.left, event.clientY - rect.top);
}, { passive: false });

function showDialog(title) {
  content.replaceChildren(make('h2', title));
  if (!dialog.open) dialog.showModal();
}

function footer(...buttons) {
  const row = make('div', '', 'dialog-actions');
  row.append(...buttons);
  return row;
}

function control(form, label, node, value = '') {
  const wrapper = make('label', label);
  if (node.type !== 'file') node.value = value;
  wrapper.append(node);
  form.append(wrapper);
  return node;
}

function input(type = 'text') {
  const node = make('input');
  node.type = type;
  return node;
}

function submitButton(label) {
  const submit = make('button', label, 'primary');
  submit.type = 'submit';
  return submit;
}

function close() { dialog.close(); }

function position(offset = 0) {
  const x = (viewport.clientWidth / 2 - view.x) / view.scale - 111 + offset * 32;
  const y = (viewport.clientHeight / 2 - view.y) / view.scale - 72 + offset * 32;
  return { x: clamp(x, 8, 2160), y: clamp(y, 8, 1320) };
}

function readFile(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

async function attachment(file) {
  if (file.size > 20 * 1024 ** 2) throw new Error('Choose a file smaller than 20 MB.');
  const data = await readFile(file);
  const pdf = /^data:application\/pdf;base64,/i.test(data);
  return { data, name: file.name, type: raster.test(data) ? 'photo' : pdf ? 'pdf' : 'file' };
}

function editCard(card) {
  showDialog(card ? 'Edit evidence' : 'Add evidence');
  const form = make('form');
  const kind = make('select');
  for (const [value, name] of Object.entries({ note: 'Text note', link: 'Web link', file: 'Photo, PDF or other file' })) {
    const option = make('option', name);
    option.value = value;
    kind.append(option);
  }
  control(form, 'Evidence type', kind, card?.data ? 'file' : card?.type || 'note');
  const title = control(form, 'Title', input(), card?.title);
  title.maxLength = 120;
  const body = control(form, 'Notes', make('textarea'), card?.body);
  body.maxLength = 12000;
  const url = control(form, 'Web address', input('url'), card?.url);
  const file = control(form, card?.data ? 'Replace attachment' : 'Choose attachment', input('file'));
  const date = control(form, 'Evidence date', input('date'), card?.date);
  const tags = control(form, 'Tags (comma-separated)', input(), card?.tags);
  tags.maxLength = 220;
  const updateFields = () => {
    url.parentElement.hidden = kind.value !== 'link';
    url.disabled = url.parentElement.hidden;
    url.required = !url.disabled;
    file.parentElement.hidden = kind.value !== 'file';
    file.required = !file.parentElement.hidden && !card?.data;
  };
  kind.addEventListener('change', updateFields);
  updateFields();
  const buttons = [action('Cancel', close), submitButton(card ? 'Save evidence' : 'Add to board')];
  if (card) {
    buttons.unshift(action('Delete evidence', () => confirmDelete('Delete this evidence and its connections?', () => {
      change(() => {
        const item = activeCase();
        item.cards = item.cards.filter(({ id }) => id !== card.id);
        item.links = item.links.filter((link) => !link.includes(card.id));
        selected = '';
        firstPin = '';
      });
    }), 'danger'));
  }
  form.append(footer(...buttons));
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const normalizedUrl = kind.value === 'link' ? webURL(url.value.trim()) : '';
    if (kind.value === 'link' && !normalizedUrl) return notify('Enter an HTTP or HTTPS address.');
    const submit = event.submitter;
    submit.disabled = true;
    try {
      let attached = {};
      if (kind.value === 'file') {
        attached = file.files[0] ? await attachment(file.files[0]) : { data: card.data, name: card.name, type: card.type };
      }
      const item = { id: card?.id || uuid(), type: kind.value, url: normalizedUrl, ...attached,
        title: title.value.trim() || attached.name || (kind.value === 'link' ? new URL(normalizedUrl).hostname : 'Untitled note'),
        body: body.value.trim(), date: date.value, tags: tags.value.trim(),
        ...(card ? { x: card.x, y: card.y } : position()) };
      close();
      change(() => {
        const cards = activeCase().cards;
        if (card) cards[cards.indexOf(card)] = item;
        else cards.push(item);
        selected = item.id;
      });
    } catch (error) { notify(error.message); }
    finally { submit.disabled = false; }
  });
  content.append(form);
  title.focus();
}

function confirmDelete(message, remove) {
  showDialog('Confirm deletion');
  content.append(make('p', message), footer(action('Cancel', close), action('Delete', () => {
    close();
    remove();
  }, 'danger')));
}

function caseSettings(create) {
  const item = activeCase();
  showDialog(create ? 'New case' : 'Case settings');
  const form = make('form');
  const title = control(form, 'Case name', input(), create ? '' : item.title);
  title.maxLength = 100;
  title.required = true;
  const buttons = [action('Cancel', close), submitButton(create ? 'Create case' : 'Save case')];
  if (!create) buttons.unshift(action('Delete case', () => confirmDelete('Delete this case from this browser?', () => {
    change(() => {
      workspace.cases = workspace.cases.filter(({ id }) => id !== item.id);
      if (!workspace.cases.length) workspace.cases.push({ id: uuid(), title: 'Untitled case', cards: [], links: [] });
      workspace.active = workspace.cases[0].id;
      firstPin = '';
      selected = '';
    });
    fit();
  }), 'danger'));
  form.append(footer(...buttons));
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    if (!title.value.trim()) return;
    close();
    change(() => {
      if (create) {
        const entry = { id: uuid(), title: title.value.trim(), cards: [], links: [] };
        workspace.cases.push(entry);
        workspace.active = entry.id;
        el('search').value = '';
        selected = '';
        firstPin = '';
      } else item.title = title.value.trim();
    });
    if (create) { showView('board'); fit(); }
  });
  content.append(form);
  title.focus();
}

function download(url, name) {
  const link = make('a');
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
}

async function openAttachment(card) {
  if (card.type !== 'pdf') {
    download(card.data, card.name || card.title);
    return;
  }
  try {
    const blob = await (await fetch(card.data)).blob();
    const url = URL.createObjectURL(blob);
    showDialog(card.title);
    const preview = make('iframe');
    preview.title = 'PDF preview';
    preview.className = 'pdf-preview';
    preview.src = url;
    dialog.addEventListener('close', () => URL.revokeObjectURL(url), { once: true });
    content.append(preview, footer(action('Download PDF', () => download(url, card.name || 'document.pdf')), action('Close', close)));
  } catch { notify('This PDF could not be opened.'); }
}

async function exportCase() {
  const item = clone(activeCase());
  for (const card of item.cards) {
    if (card.data === sampleImage && !raster.test(sampleImage)) {
      const response = await fetch(sampleImage);
      if (!response.ok) throw new Error('The sample photo could not be read.');
      card.data = await readFile(await response.blob());
    }
  }
  const blob = new Blob([JSON.stringify({ format: 'casefile', version: 1, case: item })], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  download(url, (item.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'case') + '.casefile.json');
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

function exportDialog() {
  showDialog('Export case');
  const description = make('p', 'The case file includes evidence, attachments, and connections. Download it to keep a copy or upload it to your Google Drive.');
  const drive = make('a', 'Open Google Drive ↗', 'drive-link');
  drive.href = 'https://drive.google.com/drive/my-drive';
  drive.target = '_blank';
  drive.rel = 'noopener noreferrer';
  const exportButton = action('Download case file', async () => {
    exportButton.disabled = true;
    try { await exportCase(); notify('Case file downloaded'); }
    catch (error) { notify(error.message || 'The case could not be exported.'); }
    finally { exportButton.disabled = false; }
  }, 'primary');
  content.append(description, drive, footer(action('Close', close), exportButton));
}

const safeData = /^data:[a-z0-9.+-]+\/[a-z0-9.+-]+;base64,[a-z0-9+/]*={0,2}$/i;
function importedCase(payload) {
  const item = payload?.case;
  if (payload?.format !== 'casefile' || payload.version !== 1 ||
      typeof item?.title !== 'string' || !Array.isArray(item.cards) || !Array.isArray(item.links) ||
      item.cards.length > 500 || item.links.length > 5000) throw new Error('Choose a valid Casefile export.');
  const ids = new Map();
  const cards = item.cards.map((card) => {
    if (!card || typeof card.id !== 'string' || ids.has(card.id) || !Object.hasOwn(labels, card.type) ||
        typeof card.title !== 'string' || !Number.isFinite(card.x) || !Number.isFinite(card.y)) {
      throw new Error('The case contains invalid evidence.');
    }
    const id = uuid();
    ids.set(card.id, id);
    const text = (key, length) => typeof card[key] === 'string' ? card[key].slice(0, length) : '';
    const data = typeof card.data === 'string' && safeData.test(card.data) ? card.data : '';
    let type = card.type;
    if ((type === 'pdf' && !/^data:application\/pdf;base64,/i.test(data)) ||
        (type === 'photo' && !raster.test(data))) type = 'file';
    return { id, type, data, title: text('title', 120), body: text('body', 12000), tags: text('tags', 220),
      date: /^\d{4}-\d{2}-\d{2}$/.test(card.date) ? card.date : '',
      name: text('name', 255), url: webURL(text('url', 4096)),
      x: clamp(card.x, 4, 2170), y: clamp(card.y, 4, 1350) };
  });
  const ropeIds = new Set();
  const links = [];
  for (const link of item.links) {
    if (!Array.isArray(link) || link.length !== 2 || link[0] === link[1] || !link.every((id) => ids.has(id))) continue;
    const endpoints = link.map((id) => ids.get(id)).sort();
    const key = endpoints.join(':');
    if (!ropeIds.has(key)) links.push(endpoints);
    ropeIds.add(key);
  }
  return { id: uuid(), title: item.title.trim().slice(0, 100) || 'Imported case', cards, links };
}

viewport.addEventListener('dragover', (event) => {
  if (Array.from(event.dataTransfer.types).includes('Files')) event.preventDefault();
});
viewport.addEventListener('drop', async (event) => {
  event.preventDefault();
  const files = Array.from(event.dataTransfer.files);
  const caseId = activeCase().id;
  const rect = viewport.getBoundingClientRect();
  const x = (event.clientX - rect.left - view.x) / view.scale;
  const y = (event.clientY - rect.top - view.y) / view.scale;
  const cards = [];
  let skipped = 0;
  for (const [index, file] of files.entries()) {
    try {
      cards.push({ id: uuid(), title: file.name.slice(0, 120), body: '', tags: '', date: '',
        x: clamp(x + index * 28, 4, 2160), y: clamp(y + index * 28, 4, 1320), ...await attachment(file) });
    } catch { skipped++; }
  }
  if (cards.length && workspace.cases.some((item) => item.id === caseId)) {
    change(() => workspace.cases.find((item) => item.id === caseId).cards.push(...cards));
  }
  if (skipped) notify(skipped + ' attachment(s) could not be added. Files must be readable and under 20 MB.');
});

el('import-file').addEventListener('change', async (event) => {
  const file = event.target.files[0];
  if (!file) return;
  event.target.value = '';
  try {
    if (file.size > 120 * 1024 ** 2) throw new Error('This case exceeds the 120 MB import limit.');
    const item = importedCase(JSON.parse(await file.text()));
    change(() => { workspace.cases.push(item); workspace.active = item.id; selected = ''; firstPin = ''; });
    el('search').value = '';
    render();
    showView('board');
    fit();
  } catch (error) { notify(error instanceof SyntaxError ? 'The file is not valid JSON.' : error.message); }
});

el('help').onclick = () => {
  showDialog('Board controls');
  const list = make('ul');
  for (const instruction of ['Drag a card to move it. Use its menu to edit or delete it.',
    'In Connect mode, choose two cards. Choose the same pair again to remove the rope.',
    'Drag empty space to pan. Scroll or use + and − to zoom. Click the percentage to fit all cards.',
    'Drop files directly on the canvas or use Add evidence.',
    'V selects, H pans, C connects, and Ctrl/⌘ + Z undoes the last edit. Add Shift to redo.']) list.append(make('li', instruction));
  content.append(list, footer(action('Close', close)));
};
el('add').onclick = () => editCard();
el('new-case').onclick = () => caseSettings(true);
el('case-settings').onclick = () => caseSettings(false);
el('export').onclick = exportDialog;
el('import').onclick = () => el('import-file').click();
el('board-view').onclick = () => showView('board');
el('timeline-view').onclick = () => showView('timeline');
el('undo').onclick = () => history(before, after);
el('redo').onclick = () => history(after, before);
el('plus').onclick = () => zoom(1.2);
el('minus').onclick = () => zoom(1 / 1.2);
el('fit').onclick = fit;
el('search').addEventListener('input', render);
for (const name of ['select', 'pan', 'connect']) el(name).onclick = () => setMode(name);
document.addEventListener('keydown', (event) => {
  if (dialog.open || event.target.closest?.('input,textarea,select,[contenteditable]')) return;
  const key = event.key.toLowerCase();
  if ((event.ctrlKey || event.metaKey) && key === 'z') {
    event.preventDefault();
    if (event.shiftKey) history(after, before);
    else history(before, after);
  } else if (!event.ctrlKey && !event.metaKey && !event.altKey && currentView === 'board') {
    const tool = { v: 'select', h: 'pan', c: 'connect' }[key];
    if (tool) setMode(tool);
    if (key === 'escape') setMode('select');
  }
});
render();
fit();
window.addEventListener('resize', fit);
