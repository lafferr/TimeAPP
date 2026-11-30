const test = require('node:test');
const assert = require('node:assert/strict');
const { daysBetween, daysUntilBirthday, localDateString, backgroundDimensions, cropRect, moveEvent } = require('./app.js');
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
