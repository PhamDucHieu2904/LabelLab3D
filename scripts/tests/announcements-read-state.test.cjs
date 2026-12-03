const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const loadSource = require('../lib/load-ts-source.cjs').createSourceLoader();

const rootDir = path.resolve(__dirname, '../..');
const announcements = loadSource(path.join(rootDir, 'lib/client/announcements.ts'));
const siteConfig = loadSource(path.join(rootDir, 'lib/server/site-config.ts'));
const updates = loadSource(path.join(rootDir, 'lib/labellab/updates.ts'));
const launchConst = loadSource(path.join(rootDir, 'lib/promotions/launch-event.ts'));

test('announcementReadKey stays stable across date formatting changes and resurfaces only when content changes', () => {
  const base = {
    id: 'promo-launch-event-100',
    title: 'Launch Event +100 Coins',
    body: 'Claim +100 free coins',
    url: '/#launch-promo',
    time: '27/11/2026',
  };
  const nextDay = { ...base, time: '03/12/2026' };
  const edited = { ...base, body: 'Claim +150 free coins' };

  assert.equal(
    announcements.announcementReadKey(base),
    announcements.announcementReadKey(nextDay),
    'same announcement with a different date string must keep the same read key',
  );
  assert.notEqual(
    announcements.announcementReadKey(base),
    announcements.announcementReadKey(edited),
    'editing announcement content should produce a fresh read key',
  );

  // Content key marks item read even across date changes; legacy id:time key also remains recognized.
  const readSet = new Set([announcements.announcementReadKey(base)]);
  assert.equal(announcements.isAnnouncementInReadSet(readSet, nextDay), true);
  assert.equal(announcements.isAnnouncementInReadSet(readSet, edited), false);

  const legacyReadSet = new Set([`${base.id}:${base.time}`]);
  assert.equal(announcements.isAnnouncementInReadSet(legacyReadSet, base), true);
});

test('createInitialProductionManagement preserves fixed seed dates instead of mutating updated to today every day', () => {
  const initial = siteConfig.createInitialProductionManagement();
  const launchSeed = updates.LABELLAB_UPDATES.find((u) => u.id === launchConst.LAUNCH_PROMO_ANNOUNCEMENT_ID);
  const launchRow = initial.announcements.find((row) => row.id === launchConst.LAUNCH_PROMO_ANNOUNCEMENT_ID);
  assert.ok(launchSeed && launchRow);
  assert.equal(launchRow.updated, launchSeed.time);
});
