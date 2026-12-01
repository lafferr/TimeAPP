'use strict';
const STORAGE_KEY = 'day-by-day-events-v1';
const lunarRows = typeof module !== 'undefined' ? require('./lunar-months.js') : lunarMonthTable;
const lunarYears = new Map(lunarRows.trim().split('\n').map(row => {
  const [newYear, leap, lengths] = row.trim().split(',');
  return [Number(newYear.slice(0, 4)), { newYear, leap: Number(leap), lengths }];
}));
const lunarMonthNames = ['正月', '二月', '三月', '四月', '五月', '六月', '七月', '八月', '九月', '十月', '冬月', '腊月'];
const lunarDayNames = ['初一', '初二', '初三', '初四', '初五', '初六', '初七', '初八', '初九', '初十', '十一', '十二', '十三', '十四', '十五', '十六', '十七', '十八', '十九', '二十', '廿一', '廿二', '廿三', '廿四', '廿五', '廿六', '廿七', '廿八', '廿九', '三十'];
function localDateString(date = new Date()) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}
function daysBetween(start, end) {
  const parse = value => { const [year, month, day] = value.split('-').map(Number); return Date.UTC(year, month - 1, day); };
  return Math.round((parse(end) - parse(start)) / 86400000);
}
function backgroundDimensions(width, height) {
  const scale = Math.min(1, 1920 / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}
function daysUntilBirthday(birthday, today) {
  const [, month, day] = birthday.split('-').map(Number);
  const year = Number(today.slice(0, 4));
  const birthdayIn = y => {
    const lastDay = new Date(Date.UTC(y, month, 0)).getUTCDate();
    return `${y}-${String(month).padStart(2, '0')}-${String(Math.min(day, lastDay)).padStart(2, '0')}`;
  };
  const thisYear = birthdayIn(year);
  return daysBetween(today, thisYear >= today ? thisYear : birthdayIn(year + 1));
}
function nextLunarBirthday({ month, day, leap }, today) {
  if (!Number.isInteger(month) || month < 1 || month > 12 || !Number.isInteger(day) || day < 1 || day > 30) return null;
  const year = Number(today.slice(0, 4));
  for (let candidate = year - 1; candidate <= year + 1; candidate++) {
    const lunarYear = lunarYears.get(candidate);
    if (!lunarYear) continue;
    const leapMonth = lunarYear.leap;
    const index = leapMonth && (month > leapMonth || (leap && month === leapMonth)) ? month : month - 1;
    let days = 0;
    for (let i = 0; i < index; i++) days += 29 + Number(lunarYear.lengths[i]);
    days += Math.min(day, 29 + Number(lunarYear.lengths[index])) - 1;
    const date = new Date(lunarYear.newYear + 'T00:00:00Z');
    date.setUTCDate(date.getUTCDate() + days);
    const occurrence = date.toISOString().slice(0, 10);
    if (occurrence >= today) return occurrence;
  }
  return null;
}

function reminderRules(type) {
  return type === 'birthday' ? ['day', 'one', 'week'] : ['annual'];
}
function cropRect(width, height, zoom, x, y) {
  const baseWidth = Math.min(width, height * 2);
  const cropWidth = baseWidth / zoom;
  const cropHeight = cropWidth / 2;
  return { x: (width - cropWidth) * x / 100, y: (height - cropHeight) * y / 100, width: cropWidth, height: cropHeight };
}
function moveEvent(items, from, to) {
  if (from < 0 || to < 0 || from >= items.length || to >= items.length) return items;
  const result = items.slice();
  result.splice(to, 0, result.splice(from, 1)[0]);
  return result;
}
function eventCount(event, today) {
  if (event.type === 'birthday') {
    const due = event.lunar ? nextLunarBirthday(event.lunar, today) : null;
    if (event.lunar && !due) return { message: '日期超出农历范围' };
    const days = event.lunar ? daysBetween(today, due) : daysUntilBirthday(event.date, today);
    return days === 0 ? { message: '今天生日' } : { prefix: '还有', days };
  }
  return { prefix: '已经', days: daysBetween(event.date, today) };
}

function adjustCrop(width, height, crop, zoom, anchor, target) {
  const before = cropRect(width, height, crop.zoom, crop.x, crop.y);
  const after = cropRect(width, height, zoom, 0, 0);
  function position(start, oldSize, newSize, imageSize, from, to) {
    const range = imageSize - newSize;
    const origin = start + oldSize * from - newSize * to;
    return range > 0 ? Math.max(0, Math.min(100, origin / range * 100)) : 50;
  }
  return {
    zoom,
    x: position(before.x, before.width, after.width, width, anchor.x, target.x),
    y: position(before.y, before.height, after.height, height, anchor.y, target.y),
  };
}

if (typeof module !== 'undefined') {
  module.exports = { daysBetween, daysUntilBirthday, localDateString, backgroundDimensions, cropRect, moveEvent, eventCount, adjustCrop, nextLunarBirthday };
}
if (typeof document !== 'undefined') {
  const $ = id => document.getElementById(id);
  const nativeReminders = typeof NativeReminders === 'undefined' ? null : NativeReminders;
  const reminderIds = {
    day: 'reminder-day', one: 'reminder-one', week: 'reminder-week',
    annual: 'reminder-annual',
  };
  for (const [field, names] of [['lunar-month', lunarMonthNames], ['lunar-day', lunarDayNames]]) {
    names.forEach((name, index) => {
      const option = document.createElement('option');
      option.value = index + 1;
      option.textContent = name;
      $(field).append(option);
    });
  }
  const centerCrop = { zoom: 1, x: 50, y: 50 };
  let events = [];
  let editing = null;
  let pendingBackground = null;
  let pendingPhotoId = null;
  let pendingPhoto = null;
  let imageRequest = 0;
  let cropping = null;
  let saving = false;
  let sortId = null;
  const cardImages = new Map();
  const cropCanvas = $('crop-preview');
  const pointers = new Map();
  let gesture = null;

  function cardImage(id) {
    if (!cardImages.has(id)) {
      cardImages.set(id, photoStore.get(id).then(photo => photo ? URL.createObjectURL(photo.preview) : null)
        .catch(() => { cardImages.delete(id); return null; }));
    }
    return cardImages.get(id);
  }

  function discardPhoto(id) {
    if (!id) return;
    cardImages.get(id)?.then(url => { if (url) URL.revokeObjectURL(url); });
    cardImages.delete(id);
    photoStore.remove(id).catch(() => {});
  }

  function drawCrop() {
    if (!cropping) return;
    const { image, crop } = cropping;
    const rect = cropRect(image.naturalWidth, image.naturalHeight, crop.zoom, crop.x, crop.y);
    const context = cropCanvas.getContext('2d');
    context.clearRect(0, 0, cropCanvas.width, cropCanvas.height);
    context.drawImage(image, rect.x, rect.y, rect.width, rect.height, 0, 0, cropCanvas.width, cropCanvas.height);
  }

  function setCrop(crop) {
    cropping.crop = crop;
    $('crop-zoom').value = crop.zoom;
    $('crop-x').value = crop.x;
    $('crop-y').value = crop.y;
    drawCrop();
  }

  function gesturePoint() {
    const [first, second] = pointers.values();
    if (!first) return null;
    const bounds = cropCanvas.getBoundingClientRect();
    const x = second ? (first.x + second.x) / 2 : first.x;
    const y = second ? (first.y + second.y) / 2 : first.y;
    const distance = second ? Math.hypot(first.x - second.x, first.y - second.y) : 0;
    return { x: (x - bounds.left) / bounds.width, y: (y - bounds.top) / bounds.height, distance };
  }

  function startGesture() {
    const point = gesturePoint();
    gesture = point && cropping ? { point, crop: cropping.crop } : null;
  }

  cropCanvas.addEventListener('pointerdown', event => {
    if (!cropping || event.button !== 0 || pointers.size === 2) return;
    cropCanvas.setPointerCapture(event.pointerId);
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    startGesture();
  });
  cropCanvas.addEventListener('pointermove', event => {
    if (!gesture || !pointers.has(event.pointerId)) return;
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    const point = gesturePoint();
    const scale = gesture.point.distance ? point.distance / gesture.point.distance : 1;
    const zoom = Math.max(1, Math.min(3, gesture.crop.zoom * scale));
    const { image } = cropping;
    setCrop(adjustCrop(image.naturalWidth, image.naturalHeight, gesture.crop, zoom, gesture.point, point));
  });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    cropCanvas.addEventListener(type, event => {
      if (pointers.delete(event.pointerId)) startGesture();
    });
  }

  $('crop-zoom').addEventListener('input', () => {
    if (!cropping) return;
    const { image, crop } = cropping;
    const center = { x: 0.5, y: 0.5 };
    setCrop(adjustCrop(image.naturalWidth, image.naturalHeight, crop, Number($('crop-zoom').value), center, center));
  });
  for (const axis of ['x', 'y']) {
    $('crop-' + axis).addEventListener('input', event => {
      if (cropping) setCrop({ ...cropping.crop, [axis]: Number(event.target.value) });
    });
  }

  function closeCrop() {
    if (cropping?.url) URL.revokeObjectURL(cropping.url);
    cropping = null;
    pointers.clear();
    gesture = null;
    $('crop-dialog').close();
    $('save').disabled = false;
    updateBackgroundStatus();
  }

  async function openCrop(loadPhoto) {
    const request = ++imageRequest;
    $('background-error').textContent = '';
    $('save').disabled = true;
    let url;
    try {
      const { source, crop } = await loadPhoto();
      if (request !== imageRequest) return;
      if (typeof source !== 'string') url = URL.createObjectURL(source);
      const image = new Image();
      await new Promise((resolve, reject) => {
        image.onload = resolve;
        image.onerror = reject;
        image.src = url || source;
      });
      if (request !== imageRequest) return;
      cropping = { image, source, crop, url };
      $('crop-error').textContent = '';
      $('crop-overlay').replaceChildren(...cardContent({
        type: $('type').value, date: $('date').value || localDateString(),
        name: $('name').value.trim() || '我的日子', lunar: selectedLunarDate(),
      }, localDateString(), false));
      setCrop(crop);
      $('crop-dialog').showModal();
      url = null;
    } catch {
      if (request === imageRequest) {
        cropping = null;
        $('save').disabled = false;
        $('background-error').textContent = '无法打开图片，请重新选择。';
      }
    } finally {
      if (url) URL.revokeObjectURL(url);
    }
  }

  $('crop-cancel').addEventListener('click', closeCrop);
  $('crop-dialog').addEventListener('cancel', event => { event.preventDefault(); closeCrop(); });
  $('crop-apply').addEventListener('click', async () => {
    const current = cropping;
    if (!current) return;
    $('crop-apply').disabled = true;
    try {
      const { image, source, crop } = current;
      const rect = cropRect(image.naturalWidth, image.naturalHeight, crop.zoom, crop.x, crop.y);
      const canvas = document.createElement('canvas');
      canvas.height = Math.max(1, Math.floor(Math.min(960, rect.height)));
      canvas.width = canvas.height * 2;
      const context = canvas.getContext('2d');
      context.fillStyle = '#fff';
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(image, rect.x, rect.y, rect.width, rect.height, 0, 0, canvas.width, canvas.height);
      const preview = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.92));
      if (!preview) throw new Error('Image conversion failed');
      if (cropping !== current) return;
      pendingPhoto = { source, crop, preview };
      pendingBackground = null;
      pendingPhotoId = null;
      closeCrop();
    } catch {
      if (cropping === current) $('crop-error').textContent = '裁剪失败，请重试。';
    } finally {
      $('crop-apply').disabled = false;
    }
  });
  $('background-edit').addEventListener('click', () => {
    if (pendingPhoto) return openCrop(() => pendingPhoto);
    if (pendingPhotoId) return openCrop(() => photoStore.get(pendingPhotoId));
    if (pendingBackground) return openCrop(() => ({ source: pendingBackground, crop: centerCrop }));
  });
  function updateBackgroundStatus() {
    const hasImage = Boolean(pendingPhoto || pendingPhotoId || pendingBackground);
    $('background-remove').hidden = !hasImage;
    $('background-edit').hidden = !hasImage;
    $('background-status').textContent = hasImage ? '已选择图片' : '未选择图片';
  }
  $('background-file').addEventListener('change', event => {
    const file = event.target.files[0];
    event.target.value = '';
    if (!file) return;
    if (file.size > 25 * 1024 * 1024) {
      $('background-error').textContent = '请选择 25 MB 以内的图片。';
      return;
    }
    return openCrop(() => ({ source: file, crop: centerCrop }));
  });
  $('background-remove').addEventListener('click', () => {
    imageRequest++;
    pendingBackground = pendingPhotoId = pendingPhoto = null;
    $('save').disabled = false;
    $('background-error').textContent = '';
    updateBackgroundStatus();
  });
  try { const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]'); if (Array.isArray(saved)) events = saved; } catch { /* Keep the app usable if stored data is invalid. */ }
  function save() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(events)); return true; }
    catch { $('error').textContent = '保存失败，存储空间可能不足。请尝试较小的图片或移除部分背景。'; return false; }
  }
  function cardContent(event, today, editable = true) {
    const birthday = event.type === 'birthday';
    const top = document.createElement('div');
    top.className = 'card-top';
    const label = document.createElement('span');
    label.className = 'card-type';
    label.textContent = birthday ? '生日' : '纪念日';
    top.append(label);
    if (editable) {
      const edit = document.createElement('span');
      edit.className = 'card-edit';
      edit.textContent = '编辑';
      top.append(edit);
    }
    const name = document.createElement('div');
    name.className = 'card-name';
    name.textContent = event.name;
    const bottom = document.createElement('div');
    bottom.className = 'card-bottom';
    const total = document.createElement('div');
    total.className = 'card-total';
    const count = eventCount(event, today);
    if (count.message) {
      total.classList.add('celebration');
      total.textContent = count.message;
    } else {
      const number = document.createElement('span');
      number.className = 'number';
      number.textContent = count.days;
      total.append(count.prefix + ' ', number, ' 天');
    }
    const date = document.createElement('span');
    date.className = 'card-date';
    if (birthday && event.lunar) {
      const { month, day, leap } = event.lunar;
      date.textContent = `农历${leap ? '闰' : ''}${lunarMonthNames[month - 1]}${lunarDayNames[day - 1]}`;
    } else {
      const [, month, day] = event.date.split('-');
      date.textContent = birthday ? `${Number(month)} 月 ${Number(day)} 日` : event.date.replaceAll('-', '.');
    }
    bottom.append(total, date);
    return [top, name, bottom];
  }

  function render() {
    const today = localDateString();
    $('today').dateTime = today;
    $('today').textContent = new Date().toLocaleDateString('zh-CN', { month: 'long', day: 'numeric', weekday: 'short' });
    $('count').textContent = events.length;
    $('empty').hidden = events.length > 0;
    $('sort-toggle').hidden = events.length < 2;
    $('sort-hint').hidden = events.length < 2;
    $('sort-toggle').textContent = sortId ? '完成排序' : '排序';
    $('cards').replaceChildren();
    events.forEach((event, index) => {
      const wrapper = document.createElement('div'); wrapper.className = 'card-item';
      const card = document.createElement('button'); card.type = 'button'; card.className = 'card';
      card.classList.toggle('birthday-card', event.type === 'birthday');
      const setBackground = url => {
        if (!url) return;
        card.classList.add('card-with-background');
        card.style.setProperty('--card-background', `url("${url}")`);
      };
      if (event.photoId) cardImage(event.photoId).then(setBackground);
      else setBackground(event.background);
      card.append(...cardContent(event, today));
      let timer = null, longPressed = false, startX = 0, startY = 0;
      card.addEventListener('pointerdown', e => {
        if (events.length < 2 || (e.pointerType === 'mouse' && e.button !== 0)) return;
        longPressed = false; startX = e.clientX; startY = e.clientY;
        timer = setTimeout(() => { longPressed = true; sortId = event.id; render(); }, 500);
      });
      card.addEventListener('pointermove', e => { if (Math.hypot(e.clientX - startX, e.clientY - startY) > 10 && !longPressed) clearTimeout(timer); });
      card.addEventListener('pointercancel', () => { clearTimeout(timer); card.classList.remove('pressed'); });
      card.addEventListener('pointerup', () => {
        clearTimeout(timer); card.classList.remove('pressed');
      });
      card.addEventListener('contextmenu', e => e.preventDefault());
      card.addEventListener('click', () => { if (!longPressed) openEditor(event.id); });
      wrapper.append(card);
      if (sortId === event.id || sortId === '*') {
        const controls = document.createElement('div'); controls.className = 'sort-controls';
        for (const [label, offset] of [['上移', -1], ['下移', 1]]) {
          const button = document.createElement('button'); button.type = 'button'; button.textContent = label;
          button.disabled = index + offset < 0 || index + offset >= events.length;
          button.addEventListener('click', () => {
            const previous = events; events = moveEvent(events, index, index + offset);
            if (!save()) { events = previous; $('sort-error').textContent = '排序保存失败，请检查存储空间。'; return; }
            $('sort-error').textContent = ''; render();
          });
          controls.append(button);
        }
        const done = document.createElement('button'); done.type = 'button'; done.textContent = '完成'; done.addEventListener('click', () => { sortId = null; render(); }); controls.append(done); wrapper.append(controls);
      }
      $('cards').append(wrapper);
    });
  }
  function openEditor(id = null) {
    editing = id; const event = events.find(item => item.id === id);
    imageRequest++;
    pendingBackground = event?.background || null;
    pendingPhotoId = event?.photoId || null;
    pendingPhoto = null;
    $('save').disabled = false;
    $('background-error').textContent = '';
    updateBackgroundStatus();
    $('form-title').textContent = event ? '编辑日子' : '添加日子';
    $('name').value = event?.name || ''; $('date').value = event?.date || localDateString(); $('date').max = localDateString();
    $('calendar-type').value = event?.lunar ? 'lunar' : 'solar';
    $('lunar-month').value = event?.lunar?.month || 1;
    $('lunar-day').value = event?.lunar?.day || 1;
    $('lunar-leap').checked = Boolean(event?.lunar?.leap);
    for (const [rule, field] of Object.entries(reminderIds)) $(field).checked = event?.reminders?.includes(rule) || false;
    $('type').value = event?.type || 'elapsed'; updateType();
    $('delete').hidden = !event; $('error').textContent = ''; $('editor').showModal();
  }
  function selectedLunarDate() {
    if ($('type').value !== 'birthday' || $('calendar-type').value !== 'lunar') return null;
    return { month: Number($('lunar-month').value), day: Number($('lunar-day').value), leap: $('lunar-leap').checked };
  }
  function updateType() {
    const birthday = $('type').value === 'birthday';
    const lunar = selectedLunarDate();
    $('birthday-calendar').hidden = !birthday;
    $('solar-fields').hidden = Boolean(lunar);
    $('date').disabled = Boolean(lunar);
    $('lunar-fields').hidden = !lunar;
    $('date-label').textContent = birthday ? '出生日期' : '开始日期';
    if (lunar) {
      const next = nextLunarBirthday(lunar, localDateString());
      const preview = next ? `下次生日 ${next}。` : '日期超出农历范围。';
      $('date-hint').textContent = preview + '无对应闰月时按同名普通月，三十遇小月按当月最后一天。';
    } else {
      $('date-hint').textContent = birthday ? '2 月 29 日生日在平年按 2 月 28 日计算。' : '开始当天为第 0 天，次日为第 1 天。';
    }
    $('name').placeholder = birthday ? '例如：小明的生日' : '例如：和小明认识';
    $('birthday-reminders').hidden = !birthday;
    $('anniversary-reminders').hidden = birthday;
    showReminderStatus();
  }

  function showReminderStatus() {
    const enabled = nativeReminders?.enabled();
    $('reminder-permission').hidden = !nativeReminders || enabled;
    $('reminder-status').textContent = !nativeReminders ? '可保存提醒设置，通知由安卓应用发送。'
      : enabled ? '预计在提醒日早上 9 点发送，系统可能延后。' : '需要开启系统通知才能收到提醒。';
  }

  function syncReminders() {
    if (!nativeReminders) return;
    const rules = events.map(({ id, name, date, type, lunar, reminders }) => ({
      id, name, date, type, lunar, reminders: reminderRules(type).filter(rule => reminders?.includes(rule)),
    })).filter(event => event.reminders.length);
    nativeReminders.sync(JSON.stringify(rules));
  }

  $('reminder-permission').addEventListener('click', () => nativeReminders?.request());
  document.addEventListener('reminderpermission', showReminderStatus);
  for (const id of ['type', 'calendar-type', 'lunar-month', 'lunar-day', 'lunar-leap']) $(id).addEventListener('change', updateType);
  const updates = typeof NativeUpdates === 'undefined' ? null : NativeUpdates;
  const currentVersion = updates?.versionName() || document.body.dataset.previewVersion;
  const defaultUpdateAddress = updates?.defaultAddress() || 'https://lafferr.github.io/TimeAPP/update.json';
  const updateDialog = $('update-dialog');
  const updateSettingsDialog = $('update-settings-dialog');
  const updateAddress = $('update-address');
  const updateAddressError = $('update-address-error');
  const updateActions = $('update-next');
  const updateStates = {
    checking: { title: '正在检查更新', tone: 'busy' },
    current: { title: '已是最新版本', icon: '✓', label: '完成', action: () => updateDialog.close() },
    available: { title: '有新版本', icon: '↑', label: '下载更新', action: () => updates.downloadUpdate() },
    downloading: { title: '正在下载更新', tone: 'busy' },
    ready: { title: '下载完成', icon: '✓', label: '安装更新', action: () => updates.installUpdate() },
    permission: { title: '需要安装权限', icon: '!', label: '前往系统设置', action: () => updates.installUpdate() },
    error: { title: '更新遇到问题', tone: 'error', icon: '!', label: '重新检查', action: () => updates.open() },
    preview: { title: '电脑预览', icon: '↑', label: '完成', action: () => updateDialog.close() },
  };
  let updateAction = null;
  $('current-version').textContent = currentVersion ? `版本 ${currentVersion}` : '电脑预览';

  const pageParents = { about: 'settings', settings: 'home' };
  function currentPage() {
    if (location.hash === '#about') return 'about';
    if (location.hash === '#settings') return 'settings';
    return 'home';
  }

  function showPage(focusTitle = false) {
    const current = currentPage();
    for (const page of ['home', 'settings', 'about']) {
      $(page + '-page').hidden = page !== current;
    }
    if (!focusTitle) return;
    window.scrollTo(0, 0);
    $(current + '-title').focus();
  }

  function openPage(page) {
    window.history.pushState({ timeAppParent: currentPage() }, '', '#' + page);
    showPage(true);
  }

  function goBack() {
    const parent = pageParents[currentPage()];
    if (!parent) return false;
    if (window.history.state?.timeAppParent === parent) {
      window.history.back();
    } else {
      window.history.replaceState(null, '', parent === 'home' ? '#' : '#' + parent);
      showPage(true);
    }
    return true;
  }

  $('open-settings').addEventListener('click', () => openPage('settings'));
  $('open-about').addEventListener('click', () => openPage('about'));
  $('settings-back').addEventListener('click', goBack);
  $('about-back').addEventListener('click', goBack);
  window.addEventListener('popstate', () => showPage(true));
  showPage();

  window.goBackInTimeApp = () => {
    const dialog = [updateSettingsDialog, updateDialog].find(sheet => sheet.open);
    if (!dialog) return goBack();
    dialog.close();
    return true;
  };

  function renderUpdateState({ phase, detail = '', version = '', notes = '' }) {
    const state = updateStates[phase];
    if (!state) return;
    $('update-status').setAttribute('data-tone', state.tone || 'neutral');
    $('update-status-icon').textContent = state.icon || '';
    $('update-status-title').textContent = phase === 'available' && version ? `发现新版本 ${version}` : state.title;
    $('update-status-detail').textContent = detail;
    $('update-status-detail').hidden = !detail;
    $('update-notes-text').textContent = notes;
    $('update-notes').hidden = phase !== 'available' || !notes;
    updateActions.textContent = state.label || '';
    updateActions.hidden = !state.action;
    updateAction = state.action;
  }

  window.receiveTimeAppUpdate = message => renderUpdateState(JSON.parse(message));
  $('check-updates').addEventListener('click', () => {
    renderUpdateState(updates ? { phase: 'checking' } : { phase: 'preview', detail: '请在安卓应用中下载和安装更新。' });
    updateDialog.showModal();
    updates?.open();
  });
  $('update-close').addEventListener('click', () => updateDialog.close());
  updateActions.addEventListener('click', () => updateAction?.());
  $('update-settings').addEventListener('click', () => {
    updateAddress.value = updates?.address() || defaultUpdateAddress;
    updateAddressError.textContent = '';
    updateAddress.removeAttribute('aria-invalid');
    updateSettingsDialog.showModal();
  });
  $('update-settings-close').addEventListener('click', () => updateSettingsDialog.close());
  $('update-reset').addEventListener('click', () => {
    updateAddress.value = defaultUpdateAddress;
    updateAddressError.textContent = '';
    updateAddress.removeAttribute('aria-invalid');
  });
  $('update-settings-form').addEventListener('submit', event => {
    event.preventDefault();
    const address = updateAddress.value.trim();
    let valid = false;
    try {
      const url = new URL(address);
      valid = url.protocol === 'https:' && Boolean(url.hostname) && !url.username && !url.password;
    } catch { /* The field shows the validation message below. */ }
    if (!valid || (updates && !updates.saveAddress(address))) {
      updateAddressError.textContent = '请输入完整的 HTTPS 更新地址。';
      updateAddress.setAttribute('aria-invalid', 'true');
      updateAddress.focus();
      return;
    }
    updateSettingsDialog.close();
  });
  $('sort-toggle').addEventListener('click', () => { sortId = sortId ? null : '*'; $('sort-error').textContent = ''; render(); });
  $('add').addEventListener('click', () => openEditor()); $('empty-add').addEventListener('click', () => openEditor());
  $('close').addEventListener('click', () => { if (!saving) $('editor').close(); });
  $('editor').addEventListener('cancel', event => { if (saving) event.preventDefault(); });
  $('editor').addEventListener('close', () => { imageRequest++; });
  $('form').addEventListener('submit', async e => {
    e.preventDefault();
    const name = $('name').value.trim(), type = $('type').value;
    const lunar = selectedLunarDate();
    const date = lunar ? null : $('date').value;
    if (saving || $('save').disabled) return;
    if (!name) { $('error').textContent = '请填写这个日子的名称。'; return; }
    if (!lunar && (!date || date > localDateString())) { $('error').textContent = '请选择今天或之前的日期。'; return; }
    const reminders = reminderRules(type).filter(rule => $(reminderIds[rule]).checked);
    const existing = events.find(item => item.id === editing);
    const id = editing || `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    let photoId = pendingPhotoId;
    const newPhoto = pendingPhoto;
    const background = pendingBackground;
    saving = $('save').disabled = true;
    try {
      if (newPhoto) {
        photoId = `${id}-${Math.random().toString(36).slice(2)}`;
        await photoStore.put(photoId, newPhoto);
      }
      const previous = events;
      const event = { ...existing, id, name, date, type, lunar: lunar || undefined, background, photoId, reminders };
      events = editing ? events.map(item => item.id === editing ? event : item) : [event, ...events];
      if (!save()) {
        events = previous;
        if (newPhoto) discardPhoto(photoId);
        return;
      }
      if (existing?.photoId !== photoId) discardPhoto(existing?.photoId);
      $('editor').close();
      syncReminders();
      render();
    } catch {
      $('error').textContent = '无法保存背景图片，请检查设备存储空间。';
    } finally {
      saving = $('save').disabled = false;
    }
  });
  $('delete').addEventListener('click', () => {
    if (saving) return;
    if (!confirm('确定删除这个纪念日吗？')) return;
    const previous = events; events = events.filter(item => item.id !== editing);
    if (!save()) { events = previous; return; }
    discardPhoto(previous.find(item => item.id === editing)?.photoId);
    $('editor').close(); syncReminders(); render();
  });
  syncReminders();
  render();
  document.addEventListener('visibilitychange', () => { if (!document.hidden) render(); });
  setInterval(() => { if (!sortId) render(); }, 60000);
  if ('serviceWorker' in navigator && location.hostname !== 'appassets.androidplatform.net' && (location.protocol === 'https:' || location.hostname === 'localhost')) navigator.serviceWorker.register('sw.js').catch(() => {});
}
