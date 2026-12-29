import test from 'node:test';
import assert from 'node:assert/strict';
import { parseMessageTimeMs, summarizeUnreadMessages } from '../index.js';

test('parseMessageTimeMs handles ISO strings, epoch seconds, epoch ms, and invalid inputs', () => {
  assert.equal(parseMessageTimeMs('2026-12-29T08:00:00.000Z'), Date.parse('2026-12-29T08:00:00.000Z'));
  assert.equal(parseMessageTimeMs('1766995200'), 1766995200000);
  assert.equal(parseMessageTimeMs('1766995200123'), 1766995200123);
  assert.equal(parseMessageTimeMs(1766995200), 1766995200000);
  assert.equal(Number.isNaN(parseMessageTimeMs('')), true);
  assert.equal(Number.isNaN(parseMessageTimeMs('not-a-date')), true);
});

test('summarizeUnreadMessages excludes seen, self-sent, folded, deleted, and duplicate messages', () => {
  const t0 = Date.parse('2026-12-29T08:00:00.000Z');
  const tOld = t0 - 120_000;
  const t1 = t0 + 10_000;
  const t2 = t0 + 30_000;

  const messages = [
    { messageId: 'om_old', chatId: 'oc_1', chatName: '私聊', senderId: 'ou_other', senderName: '张三', time: new Date(tOld).toISOString() },
    { messageId: 'om_seen_same_min', chatId: 'oc_1', chatName: '私聊', senderId: 'ou_other', senderName: '张三', time: '2026-12-29 16:00' },
    { messageId: 'om_new_same_min', chatId: 'oc_1', chatName: '私聊', senderId: 'ou_other', senderName: '王五', time: '2026-12-29 16:00' },
    { messageId: 'om_self', chatId: 'oc_1', chatName: '私聊', senderId: 'ou_me', senderName: '我自己', time: new Date(t1).toISOString() },
    { messageId: 'om_folded', chatId: 'oc_muted', chatName: '告警群', senderId: 'ou_bot', senderName: '机器人', time: new Date(t2).toISOString() },
    { messageId: 'om_del', chatId: 'oc_1', chatName: '私聊', senderId: 'ou_other', senderName: '张三', time: new Date(t2).toISOString(), deleted: true },
    { messageId: 'om_new1', chatId: 'oc_1', chatName: '私聊', senderId: 'ou_other', senderName: '张三', time: new Date(t1).toISOString() },
    { messageId: 'om_new1', chatId: 'oc_1', chatName: '私聊', senderId: 'ou_other', senderName: '张三', time: new Date(t1).toISOString() },
    { messageId: 'om_new2', chatId: 'oc_2', chatName: '项目群', senderId: 'ou_peer', senderName: '李四', time: new Date(t2).toISOString() },
  ];

  const summary = summarizeUnreadMessages(messages, {
    lastSeenMs: t0,
    viewerUserId: 'ou_me',
    foldedChatIds: new Set(['oc_muted']),
    seenMessageIds: new Set(['om_seen_same_min']),
  });

  assert.equal(summary.count, 3);
  assert.equal(summary.latestTimeMs, t2);
  assert.equal(summary.latestSenderName, '李四');
  assert.equal(summary.latestChatName, '项目群');
  assert.deepEqual(summary.messageIds, ['om_new_same_min', 'om_new1', 'om_new2']);
});
