'use strict';
const STORAGE_KEY = 'day-by-day-events-v1';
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
if (typeof module !== 'undefined') module.exports = { daysBetween, daysUntilBirthday, localDateString, backgroundDimensions, cropRect, moveEvent };
if (typeof document !== 'undefined') {
  const $ = id => document.getElementById(id);
  let events = [];
  let editing = null;
  let pendingBackground = null;
  let imageRequest = 0;
  let cropImage = null;
  let sortId = null;
  function drawCrop() {
    if (!cropImage) return;
    const rect = cropRect(cropImage.width, cropImage.height, Number($('crop-zoom').value), Number($('crop-x').value), Number($('crop-y').value));
    const canvas = $('crop-preview');
    canvas.getContext('2d').drawImage(cropImage, rect.x, rect.y, rect.width, rect.height, 0, 0, canvas.width, canvas.height);
  }
  function openCrop(image) {
    cropImage = image;
    $('crop-zoom').value = '1'; $('crop-x').value = '50'; $('crop-y').value = '50';
    drawCrop(); $('crop-dialog').showModal();
  }
  for (const id of ['crop-zoom', 'crop-x', 'crop-y']) $(id).addEventListener('input', drawCrop);
  $('crop-cancel').addEventListener('click', () => { $('crop-dialog').close(); $('save').disabled = false; updateBackgroundStatus(); });
  $('crop-dialog').addEventListener('cancel', () => { $('save').disabled = false; updateBackgroundStatus(); });
  $('crop-apply').addEventListener('click', () => {
    try {
      const rect = cropRect(cropImage.width, cropImage.height, Number($('crop-zoom').value), Number($('crop-x').value), Number($('crop-y').value));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(Math.min(1920, rect.width)));
      canvas.height = Math.max(1, Math.round(canvas.width / 2));
      canvas.getContext('2d').drawImage(cropImage, rect.x, rect.y, rect.width, rect.height, 0, 0, canvas.width, canvas.height);
      pendingBackground = canvas.toDataURL('image/jpeg', 0.92);
      $('crop-dialog').close(); $('save').disabled = false; updateBackgroundStatus();
    } catch { $('background-error').textContent = '裁剪失败，请尝试其他图片。'; $('crop-dialog').close(); $('save').disabled = false; updateBackgroundStatus(); }
  });
  $('background-edit').addEventListener('click', () => {
    if (!pendingBackground) return;
    const request = ++imageRequest;
    const image = new Image();
    image.onload = () => { if (request === imageRequest) { $('save').disabled = true; openCrop(image); } };
    image.onerror = () => { $('background-error').textContent = '无法打开图片，请重新选择。'; };
    image.src = pendingBackground;
  });
  function updateBackgroundStatus() {
    $('background-remove').hidden = !pendingBackground;
    $('background-edit').hidden = !pendingBackground;
    $('background-status').textContent = pendingBackground ? '已选择图片' : '未选择图片';
  }
  $('background-file').addEventListener('change', event => {
    const file = event.target.files[0];
    if (!file) return;
    const request = ++imageRequest;
    $('background-error').textContent = '';
    if (!file.type.startsWith('image/')) { $('background-error').textContent = '请选择图片文件。'; $('save').disabled = false; updateBackgroundStatus(); event.target.value = ''; return; }
    $('save').disabled = true;
    $('background-status').textContent = '正在处理图片…';
    const failed = message => {
      if (request !== imageRequest) return;
      $('background-error').textContent = message;
      $('save').disabled = false;
      updateBackgroundStatus();
    };
    const reader = new FileReader();
    reader.onerror = () => failed('图片读取失败，请重新选择。');
    reader.onload = () => {
      if (request !== imageRequest) return;
      const image = new Image();
      image.onerror = () => failed('无法打开这张图片，请换一张试试。');
      image.onload = () => {
        if (request !== imageRequest) return;
        try { openCrop(image); }
        catch { failed('图片处理失败，请尝试其他图片。'); }
      };
      image.src = reader.result;
    };
    reader.readAsDataURL(file); event.target.value = '';
  });
  $('background-remove').addEventListener('click', () => {
    imageRequest++; pendingBackground = null; $('save').disabled = false;
    $('background-error').textContent = ''; updateBackgroundStatus();
  });
  try { const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]'); if (Array.isArray(saved)) events = saved; } catch { /* Keep the app usable if stored data is invalid. */ }
  function save() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(events)); return true; }
    catch { $('error').textContent = '保存失败，存储空间可能不足。请尝试较小的图片或移除部分背景。'; return false; }
  }
  function render() {
    const today = localDateString();
    $('today').textContent = today.replaceAll('-', ' / ');
    $('count').textContent = events.length;
    $('empty').hidden = events.length > 0;
    $('sort-toggle').hidden = events.length < 2;
    $('sort-toggle').textContent = sortId ? '完成排序' : '排序';
    $('cards').replaceChildren();
    events.forEach((event, index) => {
      const wrapper = document.createElement('div'); wrapper.className = 'card-item';
      const card = document.createElement('button'); card.type = 'button'; card.className = 'card';
      if (event.background) { card.classList.add('card-with-background'); card.style.setProperty('--card-background', `url("${event.background}")`); }
      const top = document.createElement('div'); top.className = 'card-top';
      const label = document.createElement('span'); label.textContent = event.type === 'birthday' ? '生日倒计时' : '纪念日';
      const edit = document.createElement('span'); edit.textContent = '编辑 ↗'; top.append(label, edit);
      const name = document.createElement('div'); name.className = 'card-name'; name.textContent = event.name;
      const bottom = document.createElement('div'); bottom.className = 'card-bottom';
      const total = document.createElement('div'); const number = document.createElement('span'); number.className = 'number'; number.textContent = event.type === 'birthday' ? daysUntilBirthday(event.date, today) : daysBetween(event.date, today);
      const unit = document.createElement('span'); unit.className = 'unit'; unit.textContent = '天'; total.append(number, unit);
      const date = document.createElement('span'); date.className = 'card-date'; date.textContent = event.type === 'birthday' ? `生日 ${event.date.slice(5).replace('-', ' 月 ')} 日` : `始于 ${event.date.replaceAll('-', '.')}`; bottom.append(total, date);
      card.append(top, name, bottom);
      let timer = null, longPressed = false, startX = 0, startY = 0;
      card.addEventListener('pointerdown', e => {
        if (e.pointerType === 'mouse' && e.button !== 0) return;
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
    imageRequest++; pendingBackground = event?.background || null; $('save').disabled = false; $('background-error').textContent = ''; updateBackgroundStatus();
    $('form-title').textContent = event ? '编辑这个日子' : '记录一个日子';
    $('name').value = event?.name || ''; $('date').value = event?.date || localDateString(); $('date').max = localDateString();
    $('type').value = event?.type || 'elapsed'; updateType();
    $('delete').hidden = !event; $('error').textContent = ''; $('editor').showModal();
  }
  function updateType() {
    const birthday = $('type').value === 'birthday';
    $('date-label').textContent = birthday ? '出生日期' : '从哪一天开始';
    $('date-hint').textContent = birthday ? '每年自动计算距离下一次生日的天数。2 月 29 日生日在平年按 2 月 28 日计算。' : '从开始日期的次日算第 1 天，今天之前的日子会自动累加。';
    $('name').placeholder = birthday ? '例如：小明的生日' : '例如：和小明认识';
  }
  $('type').addEventListener('change', updateType);
  $('check-updates').addEventListener('click', () => {
    if (typeof NativeUpdates !== 'undefined') NativeUpdates.open();
    else alert('请在安卓应用中使用检查更新功能。');
  });
  $('sort-toggle').addEventListener('click', () => { sortId = sortId ? null : '*'; $('sort-error').textContent = ''; render(); });
  $('add').addEventListener('click', () => openEditor()); $('empty-add').addEventListener('click', () => openEditor());
  $('close').addEventListener('click', () => $('editor').close());
  $('form').addEventListener('submit', e => {
    e.preventDefault(); const name = $('name').value.trim(), date = $('date').value, type = $('type').value;
    if (!name) { $('error').textContent = '请填写这个日子的名称。'; return; }
    if (!date || date > localDateString()) { $('error').textContent = '请选择今天或之前的日期。'; return; }
    const previous = events;
    if (editing) events = events.map(item => item.id === editing ? { ...item, name, date, type, background: pendingBackground } : item);
    else events = [{ id: `${Date.now()}-${Math.random().toString(36).slice(2)}`, name, date, type, background: pendingBackground }, ...events];
    if (!save()) { events = previous; return; } $('editor').close(); render();
  });
  $('delete').addEventListener('click', () => {
    if (!confirm('确定删除这个纪念日吗？')) return;
    const previous = events; events = events.filter(item => item.id !== editing);
    if (!save()) { events = previous; return; } $('editor').close(); render();
  });
  render();
  document.addEventListener('visibilitychange', () => { if (!document.hidden) render(); });
  setInterval(() => { if (!sortId) render(); }, 60000);
  if ('serviceWorker' in navigator && location.hostname !== 'appassets.androidplatform.net' && (location.protocol === 'https:' || location.hostname === 'localhost')) navigator.serviceWorker.register('sw.js').catch(() => {});
}
