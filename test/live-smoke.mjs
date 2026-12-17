/**
 * Manual smoke test: loads the real Host handler with a tiny subprocess
 * adapter and exercises the live, read-only lark-cli path.
 *
 * Run with: node test/live-smoke.mjs
 */
import { execFileSync, spawn } from 'node:child_process';
import assert from 'node:assert/strict';

import { apply, toLocalIso } from '../index.js';

function createSubprocess() {
  return {
    spawn(spec) {
      const child = spawn(spec.argv[0], spec.argv.slice(1), {
        cwd: spec.cwd,
        env: process.env,
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      let stdout = '';
      let stderr = '';
      child.stdout.setEncoding('utf8');
      child.stderr.setEncoding('utf8');
      child.stdout.on('data', (chunk) => { stdout += chunk; });
      child.stderr.on('data', (chunk) => { stderr += chunk; });
      const done = new Promise((resolve, reject) => {
        child.on('close', (exitCode, signal) => resolve({ exitCode, signal }));
        child.on('error', reject);
      });
      if (spec.signal) {
        if (spec.signal.aborted) child.kill('SIGTERM');
        else spec.signal.addEventListener('abort', () => child.kill('SIGTERM'), { once: true });
      }
      return {
        done,
        collected: {
          stdout: { readFrom: () => ({ text: stdout, nextOffset: stdout.length, lossy: false }) },
          stderr: { readFrom: () => ({ text: stderr, nextOffset: stderr.length, lossy: false }) },
        },
      };
    },
  };
}

const routes = new Map();
const ctx = {
  effect(fn) { return fn(); },
  connection: { fetch: { register(route) { routes.set(route.path, route); return () => {}; } } },
  subprocess: createSubprocess(),
};
apply(ctx);
const handler = routes.get('/api/feishu-msg-picker')?.fetch;
assert.equal(typeof handler, 'function');
const imageHandler = routes.get('/api/feishu-msg-picker-image')?.fetch;
assert.equal(typeof imageHandler, 'function');

async function call(body) {
  const response = await handler(new Request('http://localhost/api/feishu-msg-picker', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  }));
  return { status: response.status, json: await response.json() };
}

const recent = await call({ action: 'recent' });
assert.equal(recent.status, 200);
assert.equal(recent.json.ok, true);
assert.ok(recent.json.data.items.length > 0);
console.log('recent:', recent.json.data.items.length, 'items; hasMore=', recent.json.data.hasMore);
const recentTimes = recent.json.data.items.map((message) => message.time);
assert.deepEqual(recentTimes, [...recentTimes].sort().reverse(), 'recent results should be newest first');

const chats = await call({ action: 'chats' });
assert.equal(chats.status, 200);
console.log('chats:', chats.json.data.items.length, 'chats');
assert.ok(chats.json.data.items.length <= 30, 'the first chat page must stay bounded');
assert.equal(chats.json.data.hasMore === true, Boolean(chats.json.data.nextPageToken));
if (chats.json.data.hasMore) {
  const nextChats = await call({ action: 'chats', pageToken: chats.json.data.nextPageToken });
  assert.equal(nextChats.status, 200);
  assert.ok(nextChats.json.data.items.length > 0, 'the next chat page should return items');
  console.log('chats next page:', nextChats.json.data.items.length, 'chats; hasMore=', nextChats.json.data.hasMore);
}
const p2pChat = chats.json.data.items.find((chat) => chat.kind === 'p2p' && chat.name)
  || chats.json.data.items.find((chat) => chat.name);
assert.ok(p2pChat, 'the live account should expose at least one named chat');
const viewer = await call({ action: 'viewer' });
assert.equal(viewer.status, 200);
assert.ok(viewer.json.data.userId && viewer.json.data.userName);
console.log('viewer: ok');

const fuzzyChats = await call({ action: 'chats', query: p2pChat.name });
assert.equal(fuzzyChats.status, 200);
assert.ok(fuzzyChats.json.data.items.some((chat) => chat.chatId === p2pChat.chatId),
  'a chat-name query should include the source chat');
console.log('chat search:', fuzzyChats.json.data.items.length, 'items');

const seed = recent.json.data.items[0];
const keywordMatch = /[A-Za-z0-9][A-Za-z0-9_.-]{2,}/u.exec(seed.preview || '')
  || /[\p{Script=Han}]{2,}/u.exec(seed.preview || '');
const keyword = keywordMatch ? Array.from(keywordMatch[0]).slice(0, 4).join('') : '';
if (keyword) {
  const search = await call({ action: 'search', query: keyword });
  assert.equal(search.status, 200);
  if (search.json.data.items.length > 0) {
    assert.ok(search.json.data.items.some((message) =>
      message.preview.toLowerCase().includes(keyword.toLowerCase())),
    'at least one search preview should expose the keyword that caused the hit');
  }
  console.log('message search:', search.json.data.items.length, 'items');
}

const full = await call({ action: 'get', messageIds: [seed.messageId] });
assert.equal(full.status, 200);
assert.match(full.json.data.insertText, /^【飞书消息引用】共 1 条\n/u);
assert.ok(full.json.data.insertText.includes(`message_id: ${seed.messageId}\n`));
assert.ok(!full.json.data.insertText.includes('\n类型:'));
console.log('get: insertText bytes=', Buffer.byteLength(full.json.data.insertText));

const list = await call({ action: 'list', chatId: seed.chatId });
assert.equal(list.status, 200);
assert.ok(list.json.data.items.some((message) => message.messageId === seed.messageId));
console.log('list:', list.json.data.items.length, 'items');

let imageSeed = recent.json.data.items.find((message) => message.msgType === 'image');
if (!imageSeed) {
  try {
    const end = new Date();
    const start = new Date(end.getTime() - 7 * 24 * 60 * 60 * 1000);
    const raw = execFileSync('lark-cli', [
      'im', '+messages-search', '--as', 'user', '--format', 'json', '--no-reactions',
      '--page-size', '50', '--include-attachment-type', 'image',
      '--start', toLocalIso(start), '--end', toLocalIso(end),
    ], { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 });
    const found = JSON.parse(raw).data?.messages?.find((message) => message.msg_type === 'image');
    if (found) imageSeed = { messageId: found.message_id };
  } catch {
    // This part is optional: the account may have no images in the last 7 days.
  }
}
if (imageSeed) {
  const response = await imageHandler(new Request(
    `http://localhost/api/feishu-msg-picker-image?messageId=${encodeURIComponent(imageSeed.messageId)}`,
  ));
  assert.equal(response.status, 200);
  assert.match(response.headers.get('content-type') || '', /^image\//u);
  const bytes = Buffer.from(await response.arrayBuffer());
  assert.ok(bytes.length > 0);
  console.log('image preview:', response.headers.get('content-type'), bytes.length, 'bytes');
} else {
  console.log('image preview: no image message in the last 7 days; skipped');
}
const badImage = await imageHandler(new Request('http://localhost/api/feishu-msg-picker-image'));
assert.equal(badImage.status, 400);

const bad = await call({ action: 'search', query: '' });
assert.equal(bad.status, 400);
assert.equal(bad.json.ok, false);
console.log('validation:', bad.status, bad.json.error.code);

const missing = await call({ action: 'get', messageIds: ['om_missing_example_id'] });
assert.notEqual(missing.status, 200);
assert.notEqual(missing.json.ok, true);
console.log('missing message:', missing.status, missing.json.error.code);

console.log('live smoke OK');
