const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');

test('legacy records remain, photos can be recropped, and reminder changes reach Android', async () => {
  const entries = new Map([['day-by-day-events-v1', JSON.stringify([{ id: 'old', name: '老朋友', date: '2020-01-01' }])]]);
  const nodes = new Map();
  const photos = new Map();
  const photoUrls = new Map();
  let reminderRules;
  let updateOpens = 0;
  let longPress;
  class Element {
    constructor() { this.listeners = {}; this.style = { setProperty() {} }; this.classList = { add() {}, remove() {}, toggle() {} }; this.value = ''; this.files = []; this.children = []; }
    addEventListener(type, fn) { this.listeners[type] = fn; }
    replaceChildren() { this.children = []; }
    append(...items) { this.children.push(...items); }
    showModal() {} close() {}
    getContext() { return { drawImage() {}, clearRect() {}, fillRect() {} }; }
    toBlob(complete) { complete(new Blob(['cropped'])); }
  }
  const document = { hidden: false, getElementById(id) { if (!nodes.has(id)) nodes.set(id, new Element()); return nodes.get(id); }, createElement() { return new Element(); }, addEventListener() {} };
  class Image { constructor() { this.naturalWidth = 500; this.naturalHeight = 400; } set src(value) { assert.ok(photoUrls.has(value)); this.onload(); } }
  const localStorage = { getItem: key => entries.get(key) || null, setItem: (key, value) => entries.set(key, value) };
  vm.runInNewContext(fs.readFileSync('app.js', 'utf8'), {
    document, localStorage, Image, navigator: {}, location: {},
    photoStore: { async get(id) { return photos.get(id); }, async put(id, photo) { photos.set(id, photo); }, async remove(id) { photos.delete(id); } },
    URL: { createObjectURL(file) { const url = 'blob:' + Math.random(); photoUrls.set(url, file); return url; }, revokeObjectURL(url) { photoUrls.delete(url); } },
    NativeReminders: { enabled: () => true, sync(entries) { reminderRules = JSON.parse(entries); } },
    NativeUpdates: { open() { updateOpens++; } }, setInterval() {},
    setTimeout(fn) { longPress = fn; return 1; }, clearTimeout() { longPress = null; }, confirm: () => true, Date, Math,
  });
  const get = id => document.getElementById(id);
  get('check-updates').listeners.click();
  assert.equal(updateOpens, 1, 'update button calls the Android update screen');
  get('add').listeners.click();
  get('name').value = '新朋友'; get('date').value = '2020-02-01'; get('type').value = 'elapsed';
  const original = new Blob(['original'], { type: 'image/jpeg' });
  get('background-file').files = [original];
  await get('background-file').listeners.change({ target: get('background-file') });
  await get('crop-apply').listeners.click();
  get('reminder-hundred').checked = true;
  await get('form').listeners.submit({ preventDefault() {} });
  let saved = JSON.parse(entries.get('day-by-day-events-v1'));
  assert.equal(saved[0].background, null);
  const photoId = saved[0].photoId;
  assert.equal(photos.get(photoId).source, original);
  assert.deepEqual(reminderRules, [{ id: saved[0].id, name: '新朋友', date: '2020-02-01', type: 'elapsed', reminders: ['hundred'] }]);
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
  get('reminder-hundred').checked = false;
  await get('form').listeners.submit({ preventDefault() {} });
  saved = JSON.parse(entries.get('day-by-day-events-v1'));
  assert.equal(saved[1].background, null);
  assert.equal(saved[1].photoId, null);
  assert.equal(photos.has(photoId), false);
  assert.deepEqual(reminderRules, []);
  assert.equal(saved[0].name, '老朋友');
});
