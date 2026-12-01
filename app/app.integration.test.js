const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');

test('legacy records remain, photos can be recropped, and reminder changes reach Android', async () => {
  const entries = new Map([['day-by-day-events-v1', JSON.stringify([{ id: 'old', name: '老朋友', date: '2020-01-01', reminders: ['hundred', 'annual'] }])]]);
  const nodes = new Map();
  const photos = new Map();
  const photoUrls = new Map();
  const location = { hash: '' };
  const navigationListeners = new Map();
  const pages = [{ hash: '', state: null }];
  const window = {
    addEventListener: (type, handler) => navigationListeners.set(type, handler),
    scrollTo() {},
    history: {
      get state() { return pages.at(-1).state; },
      pushState(state, _, hash) { pages.push({ hash, state }); location.hash = hash; },
      replaceState(state, _, hash) { pages[pages.length - 1] = { hash, state }; location.hash = hash; },
      back() { pages.pop(); location.hash = pages.at(-1).hash; navigationListeners.get('popstate')(); },
    },
  };
  const defaultAddress = 'https://lafferr.github.io/TimeAPP/update.json';
  let savedAddress = 'https://example.com/update.json';
  let reminderRules;
  let updateOpens = 0;
  let updateDownloads = 0;
  let updateInstalls = 0;
  let longPress;
  class Element {
    constructor() { this.listeners = {}; this.style = { setProperty() {} }; this.classList = { add() {}, remove() {}, toggle() {} }; this.value = ''; this.files = []; this.children = []; }
    addEventListener(type, fn) { this.listeners[type] = fn; }
    replaceChildren() { this.children = []; }
    append(...items) { this.children.push(...items); }
    showModal() { this.open = true; }
    close() { this.open = false; }
    setAttribute(name, value) { this[name] = value; }
    removeAttribute(name) { delete this[name]; }
    focus() {}
    getContext() { return { drawImage() {}, clearRect() {}, fillRect() {} }; }
    toBlob(complete) { complete(new Blob(['cropped'])); }
  }
  const document = { body: { dataset: {} }, hidden: false, getElementById(id) { if (!nodes.has(id)) nodes.set(id, new Element()); return nodes.get(id); }, createElement() { return new Element(); }, addEventListener() {} };
  class Image { constructor() { this.naturalWidth = 500; this.naturalHeight = 400; } set src(value) { assert.ok(photoUrls.has(value)); this.onload(); } }
  const localStorage = { getItem: key => entries.get(key) || null, setItem: (key, value) => entries.set(key, value) };
  vm.runInNewContext(fs.readFileSync('app.js', 'utf8'), {
    document, window, localStorage, Image, navigator: {}, location, lunarMonthTable: require('./lunar-months.js'),
    photoStore: { async get(id) { return photos.get(id); }, async put(id, photo) { photos.set(id, photo); }, async remove(id) { photos.delete(id); } },
    URL: class extends URL {
      static createObjectURL(file) { const url = 'blob:' + Math.random(); photoUrls.set(url, file); return url; }
      static revokeObjectURL(url) { photoUrls.delete(url); }
    },
    NativeReminders: { enabled: () => true, sync(entries) { reminderRules = JSON.parse(entries); } },
    NativeUpdates: {
      open() { updateOpens++; }, downloadUpdate() { updateDownloads++; }, installUpdate() { updateInstalls++; },
      versionName() { return '1.8'; }, defaultAddress() { return defaultAddress; }, address() { return savedAddress; },
      saveAddress(value) { savedAddress = value; return true; },
    },
    setInterval() {},
    setTimeout(fn) { longPress = fn; return 1; }, clearTimeout() { longPress = null; }, confirm: () => true, Date, Math,
  });
  const get = id => document.getElementById(id);
  assert.equal(get('home-page').hidden, false);
  assert.equal(get('about-page').hidden, true);
  get('open-settings').listeners.click();
  assert.equal(get('settings-page').hidden, false);
  assert.equal(get('home-page').hidden, true);
  get('open-about').listeners.click();
  assert.equal(get('about-page').hidden, false);
  assert.equal(get('settings-page').hidden, true);
  get('check-updates').listeners.click();
  assert.equal(updateOpens, 1);
  assert.equal(get('current-version').textContent, '版本 1.8');
  assert.equal(get('update-dialog').open, true);
  assert.equal(get('update-next').hidden, true);
  window.receiveTimeAppUpdate(JSON.stringify({ phase: 'available', version: '1.9', notes: '改进更新界面' }));
  assert.equal(get('update-status-title').textContent, '发现新版本 1.9');
  assert.equal(get('update-notes-text').textContent, '改进更新界面');
  get('update-next').listeners.click();
  assert.equal(updateDownloads, 1);
  window.receiveTimeAppUpdate(JSON.stringify({ phase: 'ready', detail: '安装包已就绪。' }));
  assert.equal(get('update-notes').hidden, true);
  get('update-next').listeners.click();
  assert.equal(updateInstalls, 1);
  assert.equal(window.goBackInTimeApp(), true);
  assert.equal(get('update-dialog').open, false);
  assert.equal(get('about-page').hidden, false);

  get('update-settings').listeners.click();
  assert.equal(get('update-address').value, savedAddress);
  get('update-address').value = 'http://example.com/update.json';
  get('update-settings-form').listeners.submit({ preventDefault() {} });
  assert.equal(get('update-address')['aria-invalid'], 'true');
  assert.equal(get('update-settings-dialog').open, true);
  get('update-reset').listeners.click();
  assert.equal(get('update-address').value, defaultAddress);
  get('update-settings-form').listeners.submit({ preventDefault() {} });
  assert.equal(savedAddress, defaultAddress);
  assert.equal(get('update-settings-dialog').open, false);
  get('about-back').listeners.click();
  assert.equal(get('settings-page').hidden, false);
  assert.equal(window.goBackInTimeApp(), true);
  assert.equal(get('home-page').hidden, false);
  assert.equal(window.goBackInTimeApp(), false);
  const legacyRule = { id: 'old', name: '老朋友', date: '2020-01-01', reminders: ['annual'] };
  assert.deepEqual(reminderRules, [legacyRule], 'the legacy 100-day reminder is no longer scheduled');
  get('add').listeners.click();
  get('name').value = '新朋友'; get('date').value = '2020-02-01'; get('type').value = 'elapsed';
  const original = new Blob(['original'], { type: 'image/jpeg' });
  get('background-file').files = [original];
  await get('background-file').listeners.change({ target: get('background-file') });
  await get('crop-apply').listeners.click();
  get('reminder-annual').checked = true;
  await get('form').listeners.submit({ preventDefault() {} });
  let saved = JSON.parse(entries.get('day-by-day-events-v1'));
  assert.equal(saved[0].background, null);
  const photoId = saved[0].photoId;
  assert.equal(photos.get(photoId).source, original);
  assert.deepEqual(reminderRules, [{ id: saved[0].id, name: '新朋友', date: '2020-02-01', type: 'elapsed', reminders: ['annual'] }, legacyRule]);
  assert.equal(saved[1].name, '老朋友');
  assert.equal(saved[1].background, undefined);
  let firstCard = get('cards').children[0].children[0];
  firstCard.listeners.pointerdown({ pointerType: 'touch', clientX: 0, clientY: 0 });
  firstCard.listeners.pointermove({ clientX: 0, clientY: 20 });
  assert.equal(longPress, null, 'scrolling cancels the long press');
  assert.equal(get('cards').children[0].children.length, 1);
  firstCard.listeners.pointerdown({ pointerType: 'touch', clientX: 0, clientY: 0 });
  longPress();
  assert.equal(get('cards').children[0].children.length, 2, 'sorting controls appear while still held');
  firstCard.listeners.pointercancel();
  get('cards').children[0].children[1].children[1].listeners.click();
  saved = JSON.parse(entries.get('day-by-day-events-v1'));
  assert.equal(saved[0].name, '老朋友');
  assert.equal(saved[1].name, '新朋友');
  get('cards').children[1].children[1].children[2].listeners.click();
  get('sort-toggle').listeners.click();
  assert.equal(get('cards').children[0].children.length, 2, 'sort button provides an alternative');
  get('sort-toggle').listeners.click();
  get('cards').children[1].children[0].listeners.click();
  await get('background-edit').listeners.click();
  assert.ok([...photoUrls.values()].includes(original));
  get('crop-cancel').listeners.click();
  get('background-remove').listeners.click();
  get('reminder-annual').checked = false;
  await get('form').listeners.submit({ preventDefault() {} });
  saved = JSON.parse(entries.get('day-by-day-events-v1'));
  assert.equal(saved[1].background, null);
  assert.equal(saved[1].photoId, null);
  assert.equal(photos.has(photoId), false);
  assert.deepEqual(reminderRules, [legacyRule]);
  assert.equal(saved[0].name, '老朋友');

  get('add').listeners.click();
  get('name').value = '农历生日';
  get('type').value = 'birthday';
  get('calendar-type').value = 'lunar';
  get('lunar-month').value = '8';
  get('lunar-day').value = '15';
  get('calendar-type').listeners.change();
  assert.equal(get('date').disabled, true);
  get('reminder-week').checked = true;
  await get('form').listeners.submit({ preventDefault() {} });
  saved = JSON.parse(entries.get('day-by-day-events-v1'));
  assert.deepEqual(saved[0].lunar, { month: 8, day: 15, leap: false });
  assert.equal(saved[0].date, null);
  assert.deepEqual(reminderRules[0].lunar, saved[0].lunar);
  assert.deepEqual(reminderRules[0].reminders, ['week']);
  get('cards').children[0].children[0].listeners.click();
  assert.equal(get('calendar-type').value, 'lunar');
  assert.equal(Number(get('lunar-day').value), 15);
});
