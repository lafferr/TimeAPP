const test = require('node:test');
const assert = require('node:assert/strict');
const { daysBetween, daysUntilBirthday, localDateString, backgroundDimensions, cropRect, moveEvent, eventCount, adjustCrop, nextLunarBirthday } = require('./app.js');
test('same day starts at zero', () => assert.equal(daysBetween('2026-11-30', '2026-11-30'), 0));
test('counts across months and years', () => assert.equal(daysBetween('2025-12-31', '2026-01-02'), 2));
test('counts leap days', () => assert.equal(daysBetween('2024-02-28', '2024-03-01'), 2));
test('formats local calendar date', () => assert.equal(localDateString(new Date(2026, 0, 2)), '2026-01-02'));
test('resizes large background images while preserving proportions', () => assert.deepEqual(backgroundDimensions(4000, 3000), { width: 1920, height: 1440 }));
test('does not enlarge small background images', () => assert.deepEqual(backgroundDimensions(300, 600), { width: 300, height: 600 }));
test('birthday today is zero days away', () => assert.equal(daysUntilBirthday('2000-11-30', '2026-11-30'), 0));
test('birthday countdown wraps into next year', () => assert.equal(daysUntilBirthday('2000-01-02', '2026-12-31'), 2));
test('leap day birthdays fall on February 28 in common years', () => assert.equal(daysUntilBirthday('2000-02-29', '2025-02-27'), 1));
test('leap day birthdays remain February 29 in leap years', () => assert.equal(daysUntilBirthday('2000-02-29', '2028-02-28'), 1));

test('crop keeps a 2:1 rectangle inside the image at the requested position', () => {
  assert.deepEqual(cropRect(4000, 3000, 2, 100, 0), { x: 2000, y: 0, width: 2000, height: 1000 });
  assert.deepEqual(cropRect(1000, 2000, 1, 50, 100), { x: 0, y: 1500, width: 1000, height: 500 });
});
test('moving a record changes order without losing records', () => {
  const records = ['a', 'b', 'c'];
  assert.deepEqual(moveEvent(records, 2, 0), ['c', 'a', 'b']);
  assert.deepEqual(records, ['a', 'b', 'c']);
  assert.deepEqual(moveEvent(records, 0, -1), records);
});

test('cards distinguish elapsed days, upcoming birthdays, and birthdays today', () => {
  const today = '2026-05-01';
  assert.deepEqual(eventCount({ date: today }, today), { prefix: '已经', days: 0 });
  assert.deepEqual(eventCount({ type: 'birthday', date: '2000-05-02' }, today), { prefix: '还有', days: 1 });
  assert.deepEqual(eventCount({ type: 'birthday', date: '2000-05-01' }, today), { message: '今天生日' });
});

test('zoom preserves the image point under the gesture and dragging stops at the image edge', () => {
  const crop = { zoom: 1, x: 50, y: 50 };
  const anchor = { x: 0.25, y: 0.5 };
  const zoomed = adjustCrop(800, 600, crop, 2, anchor, anchor);
  assert.deepEqual(cropRect(800, 600, zoomed.zoom, zoomed.x, zoomed.y), { x: 100, y: 200, width: 400, height: 200 });
  const dragged = adjustCrop(800, 600, zoomed, 2, anchor, { x: 1, y: -4 });
  assert.deepEqual(dragged, { zoom: 2, x: 0, y: 100 });
});

test('lunar birthdays use verified calendar dates and can occur in the previous lunar year', () => {
  assert.equal(nextLunarBirthday({ month: 1, day: 1 }, '2026-12-01'), '2027-02-06');
  assert.equal(nextLunarBirthday({ month: 8, day: 15 }, '2026-09-25'), '2026-09-25');
  assert.equal(nextLunarBirthday({ month: 12, day: 30 }, '2027-01-01'), '2027-02-05');
  assert.deepEqual(eventCount({ type: 'birthday', lunar: { month: 1, day: 1 } }, '2027-02-06'), { message: '今天生日' });
});

test('lunar leap birthdays fall back to the regular month when there is no matching leap month', () => {
  assert.equal(nextLunarBirthday({ month: 6, day: 1 }, '2025-01-01'), '2025-06-25');
  assert.equal(nextLunarBirthday({ month: 6, day: 1, leap: true }, '2025-01-01'), '2025-07-25');
  assert.equal(nextLunarBirthday({ month: 6, day: 1, leap: true }, '2026-01-01'), '2026-07-14');
  assert.equal(nextLunarBirthday({ month: 11, day: 1, leap: true }, '2033-01-01'), '2033-12-22');
  assert.equal(nextLunarBirthday({ month: 1, day: 1 }, '2102-01-01'), null);
});
