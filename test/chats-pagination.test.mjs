import test from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { apply, pagedChats } from '../index.js';

const chatOne = {
  chat_id: 'oc_example_one', name: 'Example one', chat_mode: 'group', external: false,
};
const chatTwo = {
  chat_id: 'oc_example_two', name: 'Example two', chat_mode: 'p2p', external: false,
};
const messageOne = {
  message_id: 'om_example_one',
  chat_id: 'oc_example_one',
  content: 'Example message content',
  create_time: '2026-12-17 10:00',
  msg_type: 'text',
  sender: { id: 'ou_example_user', name: 'Example user', sender_type: 'user' },
};

function createHarness(responder) {
  const routes = new Map();
  const calls = [];
  const ctx = {
    effect(fn) { fn(); },
    connection: {
      fetch: {
        register(route) {
          routes.set(route.path, route);
          return () => {};
        },
      },
    },
    subprocess: {
      spawn(spec) {
        const args = spec.argv.slice(1);
        calls.push(args);
        const reply = responder(args, spec) || { data: {} };
        const stdout = JSON.stringify({ ok: true, ...reply });
        return {
          done: Promise.resolve({ exitCode: 0 }),
          collected: {
            stdout: { readFrom: () => ({ text: stdout }) },
            stderr: { readFrom: () => ({ text: '' }) },
          },
        };
      },
    },
  };
  apply(ctx);
  const handler = routes.get('/api/feishu-msg-picker').fetch;
  const imageHandler = routes.get('/api/feishu-msg-picker-image').fetch;
  return {
    calls,
    imageHandler,
    async call(body) {
      const response = await handler(new Request('http://localhost/api/feishu-msg-picker', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      }));
      return { status: response.status, json: await response.json() };
    },
  };
}

test('pagedChats exposes the cursor and only continues when a token exists', () => {
  const page = pagedChats({
    data: { chats: [chatOne, chatTwo, chatOne], has_more: true, page_token: ' next-page ' },
  });
  assert.deepEqual(page.items.map((chat) => chat.chatId), ['oc_example_one', 'oc_example_two']);
  assert.equal(page.hasMore, true);
  assert.equal(page.nextPageToken, 'next-page');
  assert.equal(pagedChats({ data: { chats: [chatOne], has_more: true } }).hasMore, false);
  assert.equal(pagedChats({ data: { chats: [chatOne], has_more: true } }).nextPageToken, null);
  assert.deepEqual(pagedChats(null).items, []);
});

test('chats reads one chat-list page and forwards the opaque token', async () => {
  const harness = createHarness((args) => {
    assert.ok(args.includes('+chat-list'));
    assert.equal(args[args.indexOf('--page-size') + 1], '30');
    return {
      data: {
        chats: [chatOne, chatTwo],
        has_more: true,
        page_token: args.includes('--page-token') ? 'next-page-2' : 'next-page',
      },
    };
  });

  const first = await harness.call({ action: 'chats' });
  assert.equal(first.status, 200);
  assert.equal(first.json.data.items.length, 2);
  assert.equal(first.json.data.hasMore, true);
  assert.equal(first.json.data.nextPageToken, 'next-page');
  assert.equal(harness.calls.length, 1);
  assert.ok(!harness.calls[0].includes('--page-all'));
  assert.equal(harness.calls[0][harness.calls[0].indexOf('--sort') + 1], 'active_time');

  const second = await harness.call({
    action: 'chats', pageToken: first.json.data.nextPageToken,
  });
  assert.equal(second.status, 200);
  assert.equal(second.json.data.nextPageToken, 'next-page-2');
  assert.equal(harness.calls.length, 2);
  assert.equal(harness.calls[1][harness.calls[1].indexOf('--page-token') + 1], 'next-page');
  assert.ok(!harness.calls.some((args) => args.includes('--page-all')));
});

test('chat-name search does not fall back to the full chat directory', async () => {
  const harness = createHarness((args) => {
    if (args.includes('+chat-search')) return { data: { chats: [chatOne] } };
    if (args.includes('+search-user')) {
      return {
        data: {
          users: [{
            localized_name: 'Alice example', p2p_chat_id: 'oc_example_two', has_chatted: true,
          }],
        },
      };
    }
    throw new Error(`unexpected command: ${args.join(' ')}`);
  });

  const result = await harness.call({ action: 'chats', query: 'alice' });
  assert.equal(result.status, 200);
  assert.deepEqual(result.json.data.items.map((chat) => chat.chatId).sort(), [
    'oc_example_one', 'oc_example_two',
  ]);
  assert.equal(harness.calls.length, 2);
  assert.ok(harness.calls.every((args) => !args.includes('+chat-list')));
});

test('message list and detail use the active chat hint without loading all chats', async () => {
  const harness = createHarness((args) => {
    if (args.includes('+chat-messages-list')) {
      return { data: { messages: [messageOne], has_more: false, page_token: '' } };
    }
    if (args.includes('+messages-mget')) {
      return { data: { messages: [messageOne] } };
    }
    throw new Error(`unexpected command: ${args.join(' ')}`);
  });

  const list = await harness.call({
    action: 'list',
    chatId: messageOne.chat_id,
    chatName: 'Example chat',
    chatType: 'group',
  });
  assert.equal(list.status, 200);
  assert.equal(list.json.data.items[0].chatName, 'Example chat');

  const detail = await harness.call({ action: 'get', messageIds: [messageOne.message_id] });
  assert.equal(detail.status, 200);
  assert.ok(detail.json.data.insertText.includes('会话：Example chat（chat_id: oc_example_one）'));
  assert.equal(harness.calls.length, 2);
  assert.ok(harness.calls.every((args) => !args.includes('+chat-list')));
});

test('recent messages use the chat_name returned by message search', async () => {
  const harness = createHarness((args) => {
    assert.ok(args.includes('+messages-search'));
    return {
      data: {
        messages: [{ ...messageOne, chat_name: 'Example chat', chat_type: 'group' }],
        has_more: false,
        page_token: '',
      },
    };
  });

  const result = await harness.call({ action: 'recent' });
  assert.equal(result.status, 200);
  assert.equal(result.json.data.items[0].chatName, 'Example chat');
  assert.equal(harness.calls.length, 1);
  assert.ok(!harness.calls[0].includes('+chat-list'));
});

test('keyword message search also avoids the full chat directory', async () => {
  const harness = createHarness((args) => {
    assert.ok(args.includes('+messages-search'));
    return {
      data: {
        messages: [{ ...messageOne, chat_name: 'Example chat', chat_type: 'group' }],
        has_more: false,
        page_token: '',
      },
    };
  });

  const result = await harness.call({ action: 'search', query: 'Example' });
  assert.equal(result.status, 200);
  assert.equal(result.json.data.items[0].chatName, 'Example chat');
  assert.equal(harness.calls.length, 1);
  assert.ok(!harness.calls[0].includes('+chat-list'));
});

test('image preview resolves an embedded post image by imageKey', async () => {
  const postMessage = {
    ...messageOne,
    message_id: 'om_post_image',
    msg_type: 'post',
    content: '文字\n![Image](img_v3_first)\n文字\n![Image](img_v3_second)',
  };
  const pngBytes = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const harness = createHarness((args, spec) => {
    if (args.includes('+messages-mget')) return { data: { messages: [postMessage] } };
    if (args.includes('+messages-resources-download')) {
      writeFileSync(join(spec.cwd, 'preview.png'), pngBytes);
      return { data: { saved_path: 'preview.png' } };
    }
    throw new Error(`unexpected command: ${args.join(' ')}`);
  });

  const response = await harness.imageHandler(new Request(
    'http://localhost/api/feishu-msg-picker-image?messageId=om_post_image&imageKey=img_v3_second',
  ));
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('content-type'), 'image/png');
  assert.deepEqual(Buffer.from(await response.arrayBuffer()), pngBytes);
  const download = harness.calls.find((args) => args.includes('+messages-resources-download'));
  assert.equal(download[download.indexOf('--file-key') + 1], 'img_v3_second');

  const beforeMismatch = harness.calls.length;
  const mismatch = await harness.imageHandler(new Request(
    'http://localhost/api/feishu-msg-picker-image?messageId=om_post_image&imageKey=img_v3_not_in_message',
  ));
  assert.equal(mismatch.status, 400);
  assert.equal((await mismatch.json()).error.code, 'image_key_mismatch');
  assert.equal(harness.calls.length, beforeMismatch + 1);
  assert.ok(!harness.calls.at(-1).includes('+messages-resources-download'));
});
