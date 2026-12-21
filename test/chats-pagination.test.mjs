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

function rawCardContent(template = 'orange', title = 'Example card', subtitle = '') {
  return JSON.stringify({
    card_schema: 2,
    json_card: JSON.stringify({
      schema: '2.0',
      header: {
        tag: 'card_header',
        property: {
          template,
          title: { tag: 'plain_text', property: { content: title } },
          ...(subtitle ? { subtitle: { tag: 'plain_text', property: { content: subtitle } } } : {}),
        },
      },
    }),
  });
}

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

test('chats skips folded chats and refills the page with the next non-folded chats', async () => {
  const folded = { chat_id: 'oc_folded_one', name: 'Folded chat', chat_mode: 'group' };
  const normalA = { chat_id: 'oc_normal_a', name: 'Normal A', chat_mode: 'group' };
  const normalB = { chat_id: 'oc_normal_b', name: 'Normal B', chat_mode: 'p2p' };
  const rest = Array.from({ length: 28 }, (_, index) => ({
    chat_id: `oc_normal_rest_${index}`,
    name: `Normal rest ${index}`,
    chat_mode: 'group',
  }));
  const harness = createHarness((args) => {
    assert.ok(args.includes('+chat-list'));
    if (!args.includes('--page-token')) {
      assert.equal(args[args.indexOf('--page-size') + 1], '30');
      return { data: { chats: [normalA, folded, normalB], has_more: true, page_token: 'cursor-two' } };
    }
    assert.equal(args[args.indexOf('--page-token') + 1], 'cursor-two');
    assert.equal(args[args.indexOf('--page-size') + 1], '28');
    return { data: { chats: rest, has_more: true, page_token: 'cursor-three' } };
  });

  const result = await harness.call({
    action: 'chats',
    excludeChatIds: ['oc_folded_one'],
  });
  assert.equal(result.status, 200);
  assert.equal(result.json.data.items.length, 30);
  assert.equal(result.json.data.items.some((chat) => chat.chatId === 'oc_folded_one'), false);
  assert.deepEqual(result.json.data.items.slice(0, 2).map((chat) => chat.chatId), [
    'oc_normal_a', 'oc_normal_b',
  ]);
  assert.equal(result.json.data.hasMore, true);
  assert.equal(result.json.data.nextPageToken, 'cursor-three');
  assert.equal(harness.calls.length, 2);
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

test('list enriches interactive messages with raw card header presentation', async () => {
  const rawCard = JSON.parse(rawCardContent('orange', 'Example card', '近 5 分钟'));
  const rawJsonCard = JSON.parse(rawCard.json_card);
  rawJsonCard.body = {
    elements: [{
      tag: 'div',
      property: {
        fields: [
          {
            isShort: true,
            text: {
              tag: 'markdown',
              property: {
                elements: [
                  { tag: 'plain_text', property: { content: '环境', textStyle: { attributes: ['bold'] } } },
                  { tag: 'br', property: {} },
                  { tag: 'plain_text', property: { content: 'prod' } },
                ],
              },
            },
          },
          {
            isShort: true,
            text: {
              tag: 'markdown',
              property: {
                elements: [
                  { tag: 'plain_text', property: { content: '严重级别', textStyle: { attributes: ['bold'] } } },
                  { tag: 'br', property: {} },
                  { tag: 'plain_text', property: { content: 'warning' } },
                ],
              },
            },
          },
        ],
      },
    }],
  };
  rawCard.json_card = JSON.stringify(rawJsonCard);
  const cardMessage = {
    ...messageOne,
    message_id: 'om_card_one',
    msg_type: 'interactive',
    content: '<card title="Example card">\n**alert body**',
  };
  const harness = createHarness((args) => {
    if (args.includes('+chat-messages-list')) {
      return { data: { messages: [cardMessage], has_more: false, page_token: '' } };
    }
    if (args[0] === 'api' && args[1] === 'GET' && args[2] === '/open-apis/im/v1/messages') {
      return {
        data: {
          items: [{
            message_id: 'om_card_one',
            msg_type: 'interactive',
            body: { content: JSON.stringify(rawCard) },
          }],
        },
      };
    }
    throw new Error(`unexpected command: ${args.join(' ')}`);
  });

  const result = await harness.call({
    action: 'list',
    chatId: 'oc_example_one',
    pageToken: 'cursor-one',
    start: '2026-12-17T00:00:00+08:00',
    end: '2026-12-17T23:59:59+08:00',
  });
  assert.equal(result.status, 200);
  assert.deepEqual(result.json.data.items[0].cardHeader, {
    template: 'orange',
    title: 'Example card',
    subtitle: '近 5 分钟',
  });
  assert.deepEqual(result.json.data.items[0].cardFields, [[
    { text: '**环境**\nprod', short: true },
    { text: '**严重级别**\nwarning', short: true },
  ]]);
  assert.equal(harness.calls.length, 2);

  const rawCall = harness.calls.find((args) => args[0] === 'api');
  const params = JSON.parse(rawCall[rawCall.indexOf('--params') + 1]);
  assert.deepEqual(params, {
    container_id_type: 'chat',
    container_id: 'oc_example_one',
    page_size: '30',
    sort_type: 'ByCreateTimeDesc',
    only_thread_root_messages: 'true',
    with_sender_name: 'true',
    card_msg_content_type: 'raw_card_content',
    page_token: 'cursor-one',
    start_time: String(Math.floor(new Date('2026-12-17T00:00:00+08:00').getTime() / 1000)),
    end_time: String(Math.floor(new Date('2026-12-17T23:59:59+08:00').getTime() / 1000)),
  });
});

test('list keeps the page when card header enrichment fails', async () => {
  const cardMessage = {
    ...messageOne,
    message_id: 'om_card_two',
    msg_type: 'interactive',
    content: '<card title="Example card">\n**alert body**',
  };
  const harness = createHarness((args) => {
    if (args.includes('+chat-messages-list')) {
      return { data: { messages: [cardMessage], has_more: false, page_token: '' } };
    }
    if (args[0] === 'api') {
      return { ok: false, error: { message: 'too many request' } };
    }
    throw new Error(`unexpected command: ${args.join(' ')}`);
  });

  const result = await harness.call({ action: 'list', chatId: 'oc_example_one' });
  assert.equal(result.status, 200);
  assert.equal(result.json.data.items[0].messageId, 'om_card_two');
  assert.equal(result.json.data.items[0].cardHeader, undefined);
  assert.equal(harness.calls.length, 2);
});

test('text-only list does not request raw card content', async () => {
  const harness = createHarness((args) => {
    assert.ok(args.includes('+chat-messages-list'));
    return { data: { messages: [messageOne], has_more: false, page_token: '' } };
  });

  const result = await harness.call({ action: 'list', chatId: 'oc_example_one' });
  assert.equal(result.status, 200);
  assert.equal(result.json.data.items[0].cardHeader, undefined);
  assert.equal(harness.calls.length, 1);
  assert.ok(!harness.calls.some((args) => args.includes('/open-apis/im/v1/messages')));
});
