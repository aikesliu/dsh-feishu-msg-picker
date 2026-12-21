import test from 'node:test';
import assert from 'node:assert/strict';

import {
  buildInsertText,
  imageMimeType,
  imageResourceKey,
  imageResourceKeys,
  markdownImageKeys,
  normalizeChat,
  normalizeChats,
  normalizeContactChat,
  normalizeMessage,
  parseCardFields,
  parseCardHeader,
  parseJsonText,
  previewAround,
  previewText,
  sortMessagesByTimeDesc,
  toLocalIso,
} from '../index.js';

const rawMessage = {
  chat_id: 'oc_example_chat',
  content: '这是一条用于测试的示例消息。\n第二行内容。',
  create_time: '2026-12-16 16:29',
  message_id: 'om_example_message',
  msg_type: 'post',
  sender: { id: 'ou_example_sender', name: '示例联系人', sender_type: 'user' },
};

test('normalizeChat keeps p2p identity and readable name', () => {
  const chat = normalizeChat({
    chat_id: 'oc_example_chat', name: '示例联系人', chat_mode: 'p2p', external: false,
  });
  assert.deepEqual(chat, {
    chatId: 'oc_example_chat', name: '示例联系人', kind: 'p2p', external: false,
  });
  assert.equal(normalizeChat({ chat_id: 'oc_example_chat', chat_mode: 'DEFAULT' }).kind, 'group');
  assert.equal(normalizeChat({}), undefined);
});

test('normalizeChats deduplicates chat ids', () => {
  const chats = normalizeChats([
    { chat_id: 'oc_1', name: 'A', chat_mode: 'group' },
    { chat_id: 'oc_1', name: 'A again', chat_mode: 'group' },
    { chat_id: 'oc_2', name: 'B', chat_mode: 'p2p' },
  ]);
  assert.equal(chats.length, 2);
  assert.equal(chats[0].name, 'A');
});

test('normalizeContactChat maps a contact hit to its p2p chat', () => {
  const chat = normalizeContactChat({
    localized_name: '示例联系人',
    p2p_chat_id: 'oc_example_chat',
    has_chatted: true,
  });
  assert.deepEqual(chat, {
    chatId: 'oc_example_chat',
    name: '示例联系人',
    kind: 'p2p',
    external: false,
  });
  assert.equal(normalizeContactChat({ localized_name: '未命中' }), undefined);
});

test('normalizeMessage maps names, excerpt and ids', () => {
  const message = normalizeMessage(rawMessage, new Map([['oc_example_chat', { name: '示例联系人' }]]));
  assert.equal(message.messageId, rawMessage.message_id);
  assert.equal(message.chatName, '示例联系人');
  assert.equal(message.senderName, '示例联系人');
  assert.equal(message.time, '2026-12-16 16:29');
  assert.equal(message.msgType, 'post');
  assert.match(message.preview, /^这是一条用于测试的示例消息/);
  assert.equal(normalizeMessage({}, undefined), undefined);
});

test('normalizeMessage exposes embedded post and standalone image keys', () => {
  const post = normalizeMessage({
    ...rawMessage,
    msg_type: 'post',
    content: '前文\n![Image](img_v3_one)\n后文\n![Image](img_v3_two)',
  }, undefined);
  assert.deepEqual(post.imageKeys, ['img_v3_one', 'img_v3_two']);
  const image = normalizeMessage({
    ...rawMessage,
    msg_type: 'image',
    content: '[Image: img_v3_standalone]',
  }, undefined);
  assert.deepEqual(image.imageKeys, ['img_v3_standalone']);
  assert.deepEqual(normalizeMessage(rawMessage, undefined).imageKeys, []);
});

test('previewText collapses whitespace and limits by code point', () => {
  assert.equal(previewText(' a\n\t b  ', 20), 'a b');
  assert.equal(previewText('你好世界', 2), '你好');
});

test('previewText strips card markup while keeping the card title', () => {
  const preview = previewText('<card title="[生产] 运营提醒"> some body </card>');
  assert.equal(preview, '[生产] 运营提醒 some body');
  assert.ok(!preview.includes('<card'));
});

test('previewText keeps a card title that contains a greater-than sign', () => {
  const preview = previewText(
    '<card title="✅ RESOLVED · rpc-server prod · 快接口 P95 > 1s">\n**环境**\nprod\n</card>',
  );
  assert.ok(preview.startsWith('✅ RESOLVED · rpc-server prod · 快接口 P95 > 1s'));
  assert.ok(preview.includes('**环境** prod'));
  assert.ok(!preview.includes('<card'));
  assert.ok(!preview.startsWith('1s">'));
});

test('previewAround centres a hit and keeps the keyword visible', () => {
  const source = `${'x'.repeat(150)}keyword${'y'.repeat(150)}`;
  const preview = previewAround(source, 'keyword', 90);
  assert.ok(preview.includes('keyword'));
  assert.ok(preview.length <= 92);
  assert.ok(preview.startsWith('…'));
  assert.equal(previewAround('no match here', 'keyword'), 'no match here');
});

test('imageResourceKey reads the resource key from lark-cli image content', () => {
  assert.equal(
    imageResourceKey('[Image: img_v3_02aa_abCD-12_34]'),
    'img_v3_02aa_abCD-12_34',
  );
  assert.equal(imageResourceKey('{"image_key":"img_v3_02aa_abCD"}'), 'img_v3_02aa_abCD');
  assert.equal(imageResourceKey('no resource marker'), undefined);
  assert.equal(imageResourceKey(''), undefined);
});

test('imageResourceKeys and markdownImageKeys keep every embedded image key in order', () => {
  assert.deepEqual(
    imageResourceKeys('[Image: img_v3_one] and img_v3_two'),
    ['img_v3_one', 'img_v3_two'],
  );
  assert.deepEqual(
    markdownImageKeys('before\n![Image](img_v3_one)\ntext\n![图片](img_v3_two)'),
    ['img_v3_one', 'img_v3_two'],
  );
  assert.deepEqual(markdownImageKeys('![Image](https://example.com/a.png)'), []);
});

test('previewText turns embedded image markdown into a readable placeholder', () => {
  assert.equal(previewText('前面\n![Image](img_v3_one)\n等 app 更新'), '前面 [图片] 等 app 更新');
  assert.equal(
    previewAround('前面 ![Image](img_v3_one) 关键词', '关键词'),
    '前面 [图片] 关键词',
  );
});

test('parseCardHeader reads 2.0 and legacy card header presentation', () => {
  const modern = JSON.stringify({
    json_card: JSON.stringify({
      schema: '2.0',
      header: {
        tag: 'card_header',
        property: {
          template: 'orange',
          title: { tag: 'plain_text', property: { content: '报警聚合' } },
          subtitle: { tag: 'plain_text', property: { content: '近 5 分钟' } },
        },
      },
    }),
  });
  assert.deepEqual(parseCardHeader(modern), {
    template: 'orange', title: '报警聚合', subtitle: '近 5 分钟',
  });

  const legacy = JSON.stringify({
    json_card: JSON.stringify({
      header: {
        template: 'red',
        title: { tag: 'plain_text', content: '旧式卡片' },
      },
    }),
  });
  assert.deepEqual(parseCardHeader(legacy), {
    template: 'red', title: '旧式卡片', subtitle: '',
  });

  const validTemplates = [
    'blue', 'wathet', 'turquoise', 'green', 'yellow', 'orange', 'red',
    'carmine', 'violet', 'purple', 'indigo', 'grey', 'default',
  ];
  for (const template of validTemplates) {
    const content = JSON.stringify({ json_card: JSON.stringify({ header: { template } }) });
    assert.equal(parseCardHeader(content).template, template);
  }
  const unknownTemplate = JSON.stringify({
    json_card: JSON.stringify({ header: { template: 'rainbow', title: { content: '标题' } } }),
  });
  assert.deepEqual(parseCardHeader(unknownTemplate), { template: '', title: '标题', subtitle: '' });
  assert.equal(parseCardHeader('not json'), undefined);
  assert.equal(parseCardHeader(JSON.stringify({ json_card: '{}' })), undefined);
});

test('parseCardFields reads ordered div.fields with their column hints', () => {
  const card = {
    body: {
      elements: [
        {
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
                      { tag: 'plain_text', property: { content: '接口' } },
                      { tag: 'br', property: {} },
                      {
                        tag: 'link',
                        property: {
                          content: '服务看板',
                          url: { url: 'https://example.test/dashboard' },
                        },
                      },
                    ],
                  },
                },
              },
              {
                is_short: false,
                text: { tag: 'lark_md', content: '**说明**\n正文' },
              },
            ],
          },
        },
        { tag: 'hr' },
      ],
    },
  };
  assert.deepEqual(parseCardFields(JSON.stringify({ json_card: JSON.stringify(card) })), [[
    { text: '**环境**\nprod', short: true },
    { text: '接口\n[服务看板](https://example.test/dashboard)', short: true },
    { text: '**说明**\n正文', short: false },
  ]]);
  const wrapped = JSON.stringify({
    json_card: JSON.stringify({
      body: {
        property: {
          elements: [{
            tag: 'div',
            property: { fields: [{ is_short: true, text: { tag: 'lark_md', content: '**A**\n1' } }] },
          }],
        },
      },
    }),
  });
  assert.deepEqual(parseCardFields(wrapped), [[{ text: '**A**\n1', short: true }]]);
  assert.deepEqual(parseCardFields('not json'), []);
  assert.deepEqual(parseCardFields(JSON.stringify({ json_card: '{}' })), []);
});

test('imageMimeType recognizes the formats supported by the preview endpoint', () => {
  assert.equal(imageMimeType(Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])), 'image/png');
  assert.equal(imageMimeType(Uint8Array.from([0xff, 0xd8, 0xff, 0xe0])), 'image/jpeg');
  assert.equal(imageMimeType(Buffer.from('GIF89a', 'ascii')), 'image/gif');
  assert.equal(imageMimeType(Buffer.from('RIFF0000WEBP', 'ascii')), 'image/webp');
  assert.equal(imageMimeType(Buffer.from([0, 1, 2, 3])), undefined);
});

test('sortMessagesByTimeDesc orders recent messages newest first', () => {
  const sorted = sortMessagesByTimeDesc([
    { time: '2026-12-16 18:14' },
    { time: '2026-12-16 18:19' },
    { time: '2026-12-16 18:15' },
  ]);
  assert.deepEqual(sorted.map((item) => item.time), [
    '2026-12-16 18:19', '2026-12-16 18:15', '2026-12-16 18:14',
  ]);
});

test('buildInsertText makes a compact single-message quote', () => {
  const message = normalizeMessage(rawMessage, new Map([['oc_example_chat', { name: '示例会话' }]]));
  const output = buildInsertText([message]);
  assert.equal(output, [
    '【飞书消息引用】共 1 条',
    '',
    '会话：示例会话（chat_id: oc_example_chat）',
    '',
    '1. 发送者：示例联系人 · 时间：2026-12-16 16:29 · message_id: om_example_message',
    '> 这是一条用于测试的示例消息。',
    '> 第二行内容。',
    '',
    '【/飞书消息引用】',
  ].join('\n') + '\n');
});

test('buildInsertText turns embedded image markdown into image-message placeholders', () => {
  const message = normalizeMessage({
    ...rawMessage,
    msg_type: 'post',
    content: '前文\n![Image](img_v3_one)\n后文\n![Image](img_v3_two)',
  }, undefined);
  const output = buildInsertText([message]);
  assert.ok(output.includes('> 前文\n> [Image: img_v3_one]\n> 后文\n> [Image: img_v3_two]'));
  assert.equal(output.includes('![Image]('), false);
});

test('buildInsertText writes shared chat, sender and time only once', () => {
  const message = normalizeMessage(rawMessage, new Map([['oc_example_chat', { name: '示例会话' }]]));
  const second = { ...message, messageId: 'om_second', content: '第二条消息' };
  const output = buildInsertText([message, second]);

  assert.equal((output.match(/^【飞书消息引用】/gmu) || []).length, 1);
  assert.equal((output.match(/^【\/飞书消息引用】/gmu) || []).length, 1);
  assert.equal((output.match(/^会话：/gmu) || []).length, 1);
  assert.equal((output.match(/oc_example_chat/gu) || []).length, 1);
  assert.equal((output.match(/示例联系人/gu) || []).length, 1);
  assert.equal((output.match(/2026-12-16 16:29/gu) || []).length, 1);
  assert.ok(output.includes('以下消息均由 示例联系人 于 2026-12-16 16:29 发送。'));
  assert.ok(output.includes('1. message_id: om_example_message'));
  assert.ok(output.includes('2. message_id: om_second'));
  assert.ok(output.includes('\n> 第二条消息\n'));
  assert.equal(output.includes('发送者：'), false);
  assert.equal(output.includes('时间：'), false);
  assert.equal(output.includes('类型'), false);
  assert.equal(output.includes('内容:'), false);
});

test('buildInsertText keeps per-message fields when sender or time differs', () => {
  const message = normalizeMessage(rawMessage, new Map([['oc_example_chat', { name: '示例会话' }]]));
  const otherSender = {
    ...message, messageId: 'om_second', senderName: '另一个人', time: '2026-12-16 16:30',
  };
  const output = buildInsertText([message, otherSender]);
  assert.ok(output.includes('1. 发送者：示例联系人 · 时间：2026-12-16 16:29 · message_id: om_example_message'));
  assert.ok(output.includes('2. 发送者：另一个人 · 时间：2026-12-16 16:30 · message_id: om_second'));
  assert.equal(output.includes('以下消息'), false);

  const sameTime = { ...message, messageId: 'om_third', senderName: '另一个人' };
  const sharedTime = buildInsertText([message, sameTime]);
  assert.ok(sharedTime.includes('以下消息均发送于 2026-12-16 16:29。'));
  assert.ok(sharedTime.includes('1. 发送者：示例联系人 · message_id: om_example_message'));
  assert.ok(sharedTime.includes('2. 发送者：另一个人 · message_id: om_third'));

  const sameSender = { ...message, messageId: 'om_fourth', time: '2026-12-16 16:31' };
  const sharedSender = buildInsertText([message, sameSender]);
  assert.ok(sharedSender.includes('以下消息均由 示例联系人 发送。'));
  assert.ok(sharedSender.includes('1. 时间：2026-12-16 16:29 · message_id: om_example_message'));
  assert.ok(sharedSender.includes('2. 时间：2026-12-16 16:31 · message_id: om_fourth'));
});

test('buildInsertText groups different chats and quotes multiline content', () => {
  const names = new Map([
    ['oc_example_chat', { name: '示例会话' }],
    ['oc_other_chat', { name: '另一个会话' }],
  ]);
  const first = normalizeMessage(rawMessage, names);
  const other = normalizeMessage({
    ...rawMessage,
    chat_id: 'oc_other_chat',
    content: '第一行\n\n> 引用\n# 标题',
    message_id: 'om_other_chat_message',
    sender: { name: '另一个人', sender_type: 'user' },
  }, names);
  const last = { ...first, messageId: 'om_second', content: '同一会话的第二条' };
  const output = buildInsertText([first, other, last]);

  const firstAt = output.indexOf('om_example_message');
  const lastAt = output.indexOf('om_second');
  const otherAt = output.indexOf('om_other_chat_message');
  assert.ok(firstAt > -1 && lastAt > firstAt && otherAt > lastAt, 'each chat group stays together');
  assert.equal((output.match(/oc_example_chat/gu) || []).length, 1);
  assert.equal((output.match(/oc_other_chat/gu) || []).length, 1);
  assert.ok(output.includes('会话：示例会话（chat_id: oc_example_chat）'));
  assert.ok(output.includes('会话：另一个会话（chat_id: oc_other_chat）'));
  assert.ok(output.includes('> 第一行\n>\n> > 引用\n> # 标题'));
});

test('buildInsertText truncates each message and emits one shared note', () => {
  const message = normalizeMessage({
    ...rawMessage,
    content: 'x'.repeat(30),
    message_id: 'om_second',
    sender: { name: 'B', sender_type: 'user' },
  }, undefined);
  const second = { ...message, messageId: 'om_third', content: 'y'.repeat(20) };
  const output = buildInsertText([message, second], 12);
  assert.equal((output.match(/【飞书消息引用】/gu) || []).length, 1);
  assert.ok(output.includes('> xxxxxxxxxxxx…'));
  assert.ok(output.includes('> yyyyyyyyyyyy…'));
  assert.equal((output.match(/lark-cli im \+messages-mget/gu) || []).length, 1);
  assert.ok(output.includes('注：第 1、2 条正文超过 12 字符，已截断。'));
  assert.ok(output.includes('--message-ids om_second,om_third'));
});

test('buildInsertText handles empty content and no message selection', () => {
  const message = normalizeMessage({ ...rawMessage, content: '' }, undefined);
  assert.ok(buildInsertText([message]).includes('> （无文本内容）'));
  assert.equal(buildInsertText([]), '');
});

test('toLocalIso preserves the instant and includes a numeric offset', () => {
  const instant = new Date(2026, 11, 16, 16, 29, 0);
  const iso = toLocalIso(instant);
  assert.match(iso, /^2026-12-16T16:29:00[+-]\d{2}:\d{2}$/u);
  assert.equal(new Date(iso).getTime(), instant.getTime());
  assert.equal(toLocalIso(new Date(Number.NaN)), undefined);
});

test('parseJsonText tolerates a leading warning line', () => {
  assert.deepEqual(parseJsonText('warning\n{"ok":true,"data":1}\n'), { ok: true, data: 1 });
  assert.equal(parseJsonText('not json'), null);
});
