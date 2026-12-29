/**
 * Host half of the Feishu message picker.
 *
 * The browser never talks to Feishu and never sees a credential. It calls one
 * authenticated DSH connection route, while this Host half runs the already
 * signed-in `lark-cli` as the current user. Every command is read-only and
 * every query is limited to messages that user can already see.
 */
import { mkdtemp, readFile, rm, stat } from 'node:fs/promises';
import { homedir, tmpdir } from 'node:os';
import { basename, join } from 'node:path';

export const inject = ['connection', 'subprocess'];

const API_PATH = '/api/feishu-msg-picker';
const IMAGE_PATH = '/api/feishu-msg-picker-image';
const LARK_CLI = 'lark-cli';
const LARK_TIMEOUT_MS = 30_000;
const LARK_GRACE_MS = 5_000;
const IMAGE_CACHE_TTL_MS = 10 * 60 * 1000;
const CHAT_PAGE_SIZE = 30;
const CHAT_META_CACHE_LIMIT = 500;
const CHAT_REFILL_MAX_PAGES = 6;
const MAX_EXCLUDED_CHAT_IDS = 1000;
const CARD_HEADER_CACHE_TTL_MS = 5 * 60 * 1000;
const CARD_HEADER_CACHE_LIMIT = 500;
const CARD_TEMPLATES = new Set([
  'blue', 'wathet', 'turquoise', 'green', 'yellow', 'orange', 'red',
  'carmine', 'violet', 'purple', 'indigo', 'grey', 'default',
]);
const CHAT_SEARCH_PAGE_SIZE = 50;
const CONTACT_SEARCH_PAGE_SIZE = 20;
const MESSAGE_PAGE_SIZE = 30;
const MAX_QUERY_CHARS = 64;
const MAX_PAGE_TOKEN_CHARS = 2048;
const MAX_SELECTION = 10;
const MAX_INJECT_CHARS = 8_000;
const MAX_IMAGE_BYTES = 20 * 1024 * 1024;

export class ApiError extends Error {
  constructor(message, code = 'bad_request', status = 400) {
    super(message);
    this.name = 'ApiError';
    this.code = code;
    this.status = status;
  }
}

function isRecord(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function text(value) {
  return typeof value === 'string' ? value : value == null ? '' : String(value);
}

function singleLine(value) {
  return text(value).replace(/\s+/gu, ' ').trim();
}

/** @param {string} value */
function invalid(message, code = 'bad_request') {
  return new ApiError(message, code, 400);
}

/** Parse the JSON envelope lark-cli writes to stdout (or stderr on failure). */
export function parseJsonText(value) {
  const raw = text(value).trim();
  if (raw === '') return null;
  try {
    return JSON.parse(raw);
  } catch {
    const start = raw.indexOf('{');
    const end = raw.lastIndexOf('}');
    if (start === -1 || end <= start) return null;
    try {
      return JSON.parse(raw.slice(start, end + 1));
    } catch {
      return null;
    }
  }
}

function pad2(value) {
  return String(value).padStart(2, '0');
}

/** lark-cli documents an ISO 8601 time with an explicit local offset. */
export function toLocalIso(date) {
  if (!(date instanceof Date) || Number.isNaN(date.getTime())) return undefined;
  const offset = -date.getTimezoneOffset();
  const sign = offset >= 0 ? '+' : '-';
  const absolute = Math.abs(offset);
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}T${pad2(date.getHours())}:${pad2(date.getMinutes())}:${pad2(date.getSeconds())}${sign}${pad2(Math.floor(absolute / 60))}:${pad2(absolute % 60)}`;
}

function parseDateBound(value, label) {
  if (value === undefined || value === null || value === '') return undefined;
  if (typeof value !== 'string' && typeof value !== 'number') throw invalid(`${label}格式不正确。`);
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) throw invalid(`${label}格式不正确。`);
  return date;
}

function addTimeRange(args, body) {
  const start = parseDateBound(body.start, '开始时间');
  const end = parseDateBound(body.end, '结束时间');
  if (start && end && start.getTime() > end.getTime()) throw invalid('开始时间不能晚于结束时间。');
  if (start) args.push('--start', toLocalIso(start));
  if (end) args.push('--end', toLocalIso(end));
  return { start, end };
}

function optionalToken(value) {
  const token = text(value).trim();
  if (token.length > MAX_PAGE_TOKEN_CHARS) throw invalid('分页游标过长。');
  return token || undefined;
}

function requiredChatId(value) {
  const chatId = text(value).trim();
  if (!/^oc_[A-Za-z0-9_-]+$/u.test(chatId)) throw invalid('chat_id 格式不正确。');
  return chatId;
}

function readExcludedChatIds(value) {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value)) throw invalid('excludeChatIds 必须是数组。');
  const ids = [];
  const seen = new Set();
  for (const raw of value) {
    const chatId = text(raw).trim();
    if (!/^oc_[A-Za-z0-9_-]+$/u.test(chatId)) throw invalid('excludeChatIds 中有无效的 chat_id。');
    if (seen.has(chatId)) continue;
    seen.add(chatId);
    ids.push(chatId);
    if (ids.length > MAX_EXCLUDED_CHAT_IDS) throw invalid('excludeChatIds 数量过多。');
  }
  return ids;
}

function requiredMessageIds(value) {
  if (!Array.isArray(value)) throw invalid('messageIds 必须是数组。');
  const ids = [];
  for (const raw of value) {
    const id = text(raw).trim();
    if (!/^om_[A-Za-z0-9_-]+$/u.test(id)) throw invalid('message_id 格式不正确。');
    if (!ids.includes(id)) ids.push(id);
  }
  if (ids.length === 0) throw invalid('请先选择消息。');
  if (ids.length > MAX_SELECTION) throw invalid(`一次最多插入 ${MAX_SELECTION} 条消息。`);
  return ids;
}

function readQuery(body) {
  const query = text(body.query).trim();
  if (Array.from(query).length > MAX_QUERY_CHARS) throw invalid(`关键词最多 ${MAX_QUERY_CHARS} 个字符。`);
  return query;
}

function readSenderType(value) {
  return value === 'user' ? 'user' : undefined;
}

/** Normalize one chat row into the small shape the picker renders. */
export function normalizeChat(raw) {
  if (!isRecord(raw)) return undefined;
  const chatId = text(raw.chat_id).trim();
  if (!chatId) return undefined;
  return {
    chatId,
    name: singleLine(raw.name) || (raw.chat_mode === 'p2p' ? '私聊' : '未命名会话'),
    kind: raw.chat_mode === 'p2p' ? 'p2p' : 'group',
    external: raw.external === true,
  };
}

export function normalizeChats(rows) {
  if (!Array.isArray(rows)) return [];
  const seen = new Set();
  const chats = [];
  for (const row of rows) {
    const chat = normalizeChat(row);
    if (!chat || seen.has(chat.chatId)) continue;
    seen.add(chat.chatId);
    chats.push(chat);
  }
  return chats;
}

/** Normalize one page of `im +chat-list` while preserving its opaque cursor. */
export function pagedChats(payload) {
  const data = isRecord(payload?.data) ? payload.data : {};
  const items = normalizeChats(data.chats);
  const nextPageToken = text(data.page_token).trim() || null;
  return {
    items,
    hasMore: data.has_more === true && nextPageToken !== null,
    nextPageToken,
  };
}

/**
 * Remember only chats we have already seen. Message list/detail calls lack a
 * chat name, so they use this bounded cache instead of loading the whole chat
 * directory just to label a row.
 */
function rememberChatMeta(state, chat) {
  if (!chat || !chat.chatId) return;
  const previous = state.chatMeta.get(chat.chatId);
  const name = singleLine(chat.name) || previous?.name || '';
  if (!name && !previous) return;
  const kind = chat.kind === 'p2p' || chat.kind === 'group'
    ? chat.kind
    : (previous?.kind || 'group');
  state.chatMeta.delete(chat.chatId);
  state.chatMeta.set(chat.chatId, {
    chatId: chat.chatId,
    name,
    kind,
    external: chat.external === true || previous?.external === true,
  });
  while (state.chatMeta.size > CHAT_META_CACHE_LIMIT) {
    state.chatMeta.delete(state.chatMeta.keys().next().value);
  }
}

function rememberMessageChats(state, messages) {
  for (const message of Array.isArray(messages) ? messages : []) {
    if (!message || !message.chatId) continue;
    const previous = state.chatMeta.get(message.chatId);
    rememberChatMeta(state, {
      chatId: message.chatId,
      name: message.chatName,
      kind: message.chatType === 'p2p' ? 'p2p' : 'group',
      external: previous?.external === true,
    });
  }
}

function rememberCardHeader(state, messageId, header) {
  if (!messageId || !header) return;
  state.cardHeaders.delete(messageId);
  state.cardHeaders.set(messageId, { header, at: Date.now() });
  while (state.cardHeaders.size > CARD_HEADER_CACHE_LIMIT) {
    state.cardHeaders.delete(state.cardHeaders.keys().next().value);
  }
}

function cachedCardHeader(state, messageId) {
  const entry = state.cardHeaders.get(messageId);
  if (!entry) return undefined;
  if (Date.now() - entry.at > CARD_HEADER_CACHE_TTL_MS) {
    state.cardHeaders.delete(messageId);
    return undefined;
  }
  return entry.header;
}

function rememberCardFields(state, messageId, fields) {
  if (!messageId || !Array.isArray(fields) || fields.length === 0) return;
  state.cardFields.delete(messageId);
  state.cardFields.set(messageId, { fields, at: Date.now() });
  while (state.cardFields.size > CARD_HEADER_CACHE_LIMIT) {
    state.cardFields.delete(state.cardFields.keys().next().value);
  }
}

function cachedCardFields(state, messageId) {
  const entry = state.cardFields.get(messageId);
  if (!entry) return undefined;
  if (Date.now() - entry.at > CARD_HEADER_CACHE_TTL_MS) {
    state.cardFields.delete(messageId);
    return undefined;
  }
  return entry.fields;
}

function attachCachedCardPreview(state, messages) {
  for (const message of Array.isArray(messages) ? messages : []) {
    if (message?.msgType !== 'interactive') continue;
    const header = cachedCardHeader(state, message.messageId);
    if (header) message.cardHeader = header;
    const fields = cachedCardFields(state, message.messageId);
    if (fields) message.cardFields = fields;
  }
}

/** A `contact +search-user` hit that already has a p2p conversation. */
export function normalizeContactChat(user) {
  if (!isRecord(user)) return undefined;
  const chatId = text(user.p2p_chat_id).trim();
  if (!chatId) return undefined;
  return {
    chatId,
    name: singleLine(user.localized_name) || singleLine(user.name) || '未命名会话',
    kind: 'p2p',
    external: user.is_cross_tenant === true,
  };
}

/** Turn common card markup into readable preview text, without touching `content`. */
function visibleText(value) {
  let result = text(value);
  result = result.replace(/<card\b[^>]*\btitle=(?:"([^"]*)"|'([^']*)')[^>]*>/giu, (_match, double, single) => `${double || single || ''} `);
  result = result.replace(/!\[[^\]\n]*\]\(\s*(img_[A-Za-z0-9_-]+)\s*\)/gu, ' [图片] ');
  result = result.replace(/<\s*br\s*\/?>/giu, '\n');
  result = result.replace(/<[^>]*>/gu, ' ');
  result = result.replace(/&nbsp;/giu, ' ').replace(/&lt;/giu, '<').replace(/&gt;/giu, '>').replace(/&quot;/giu, '"').replace(/&#39;/gu, "'").replace(/&amp;/giu, '&');
  return result;
}

export function previewText(value, max = 220) {
  const line = singleLine(visibleText(value));
  return Array.from(line).slice(0, max).join('');
}

/**
 * A search preview should explain its hit. If the keyword sits deep inside a
 * card or a long body, centre the excerpt on the first occurrence instead of
 * always showing the same first 220 characters.
 */
export function previewAround(value, query, max = 220) {
  const line = singleLine(visibleText(value));
  const needle = singleLine(query);
  if (!needle) return Array.from(line).slice(0, max).join('');
  const at = line.toLowerCase().indexOf(needle.toLowerCase());
  if (at === -1) return Array.from(line).slice(0, max).join('');
  const start = Math.max(0, at - 60);
  const end = Math.min(line.length, start + max);
  return `${start > 0 ? '…' : ''}${line.slice(start, end)}${end < line.length ? '…' : ''}`;
}

/**
 * lark-cli renders media content as `[Image: img_v3_...]` (or JSON with an
 * `image_key`) instead of returning the binary. Pull the resource keys back out
 * so the host can fetch the pixels for an inline preview.
 */
export function imageResourceKeys(value) {
  const keys = [];
  for (const match of text(value).matchAll(/\b(img_[A-Za-z0-9_-]+)\b/gu)) {
    keys.push(match[1]);
  }
  return keys;
}

export function imageResourceKey(value) {
  return imageResourceKeys(value)[0];
}

/** Post messages render embedded images as `![Image](img_v3_...)`. */
export function markdownImageKeys(value) {
  const keys = [];
  for (const match of text(value).matchAll(/!\[[^\]\n]*\]\(\s*(img_[A-Za-z0-9_-]+)\s*\)/gu)) {
    keys.push(match[1]);
  }
  return keys;
}

function messageImageKeys(msgType, content) {
  if (msgType === 'image') return imageResourceKeys(content);
  return markdownImageKeys(content);
}

function cardNodeText(node) {
  if (typeof node === 'string') return node;
  if (!isRecord(node)) return '';
  if (typeof node.content === 'string') return node.content;
  if (isRecord(node.property) && typeof node.property.content === 'string') return node.property.content;
  return '';
}

function readCardJson(rawContent) {
  let wrapper = rawContent;
  if (typeof rawContent === 'string') {
    try {
      wrapper = JSON.parse(rawContent);
    } catch {
      return undefined;
    }
  }
  if (!isRecord(wrapper)) return undefined;
  let card = wrapper.json_card;
  if (typeof card === 'string') {
    try {
      card = JSON.parse(card);
    } catch {
      return undefined;
    }
  }
  return isRecord(card) ? card : undefined;
}

function cardFieldText(node) {
  if (typeof node === 'string') return node;
  if (!isRecord(node)) return '';
  if (node.tag === 'br') return '\n';
  const props = isRecord(node.property) ? node.property : node;
  if (node.tag === 'link') {
    const label = text(props.content);
    const url = text(isRecord(props.url) ? props.url.url : props.url);
    return url ? `[${label}](${url})` : label;
  }
  if (typeof props.content === 'string') {
    let value = props.content;
    const style = isRecord(props.textStyle) ? props.textStyle : {};
    const attributes = Array.isArray(style.attributes) ? style.attributes : [];
    if (attributes.includes('bold')) value = `**${value}**`;
    if (attributes.includes('italic')) value = `*${value}*`;
    if (attributes.includes('lineThrough')) value = `~~${value}~~`;
    return value;
  }
  if (Array.isArray(props.elements)) return props.elements.map(cardFieldText).join('');
  return '';
}

/**
 * Extract the small part of a raw interactive-card payload that the history
 * renderer needs. `card_msg_content_type=raw_card_content` returns a
 * `json_card` string with header.property.template (2.0) or header.template (1.0).
 */
export function parseCardHeader(rawContent) {
  const card = readCardJson(rawContent);
  if (!card || !isRecord(card.header)) return undefined;
  const header = card.header;
  const props = isRecord(header.property) ? header.property : header;
  const rawTemplate = text(props.template).trim().toLowerCase();
  const template = CARD_TEMPLATES.has(rawTemplate) ? rawTemplate : '';
  const title = singleLine(cardNodeText(props.title ?? header.title)).slice(0, 200);
  const subtitle = singleLine(cardNodeText(props.subtitle ?? header.subtitle)).slice(0, 200);
  if (!template && !title && !subtitle) return undefined;
  return { template, title, subtitle };
}

/** Read `div.fields` label/value groups in order, including their column hint. */
export function parseCardFields(rawContent) {
  const card = readCardJson(rawContent);
  if (!card || !isRecord(card.body)) return [];
  const body = card.body;
  const elements = Array.isArray(body.elements)
    ? body.elements
    : (isRecord(body.property) && Array.isArray(body.property.elements) ? body.property.elements : []);
  const groups = [];
  for (const element of elements) {
    if (!isRecord(element)) continue;
    const props = isRecord(element.property) ? element.property : element;
    const rawFields = Array.isArray(props.fields) ? props.fields : element.fields;
    if (!Array.isArray(rawFields)) continue;
    const fields = [];
    for (const field of rawFields) {
      if (!isRecord(field)) continue;
      const value = cardFieldText(field.text ?? field.content ?? '');
      if (!value) continue;
      fields.push({ text: value, short: field.isShort === true || field.is_short === true });
    }
    if (fields.length > 0) groups.push(fields);
  }
  return groups;
}

/** Recognize the common image formats returned by Feishu from their magic bytes. */
export function imageMimeType(bytes) {
  if (!(bytes instanceof Uint8Array) || bytes.length < 2) return undefined;
  if (bytes.length >= 8
    && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47
    && bytes[4] === 0x0d && bytes[5] === 0x0a && bytes[6] === 0x1a && bytes[7] === 0x0a) {
    return 'image/png';
  }
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg';
  const head = Array.from(bytes.subarray(0, 12), (byte) => String.fromCharCode(byte)).join('');
  if (head.startsWith('GIF87a') || head.startsWith('GIF89a')) return 'image/gif';
  if (head.startsWith('RIFF') && head.slice(8, 12) === 'WEBP') return 'image/webp';
  if (head.startsWith('BM')) return 'image/bmp';
  return undefined;
}

export function sortMessagesByTimeDesc(items) {
  return items.slice().sort((left, right) => text(right.time).localeCompare(text(left.time)));
}

export function parseMessageTimeMs(value) {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value > 1e12 ? value : value * 1000;
  }
  const raw = text(value).trim();
  if (!raw) return Number.NaN;
  if (/^\d{10,13}$/u.test(raw)) {
    const num = Number(raw);
    return raw.length <= 10 ? num * 1000 : num;
  }
  const parsed = Date.parse(raw);
  return Number.isFinite(parsed) ? parsed : Number.NaN;
}

/**
 * Filter and summarize messages newer than `lastSeenMs`, excluding messages sent by
 * the current user (`viewerUserId`), locally folded chats (`foldedChatIds`), and
 * already-seen message IDs (`seenMessageIds`).
 * Because `im +messages-search` returns minute-precision timestamps (`YYYY-MM-DD HH:mm`),
 * a 60s tolerance is applied alongside `seenMessageIds` so new messages arriving within
 * the same minute as `lastSeenMs` are never dropped.
 */
export function summarizeUnreadMessages(
  messages,
  {
    lastSeenMs = 0,
    viewerUserId = '',
    foldedChatIds = new Set(),
    seenMessageIds = new Set(),
  } = {},
) {
  const list = Array.isArray(messages) ? messages : [];
  const folded = foldedChatIds instanceof Set ? foldedChatIds : new Set(foldedChatIds || []);
  const alreadySeen = seenMessageIds instanceof Set ? seenMessageIds : new Set(seenMessageIds || []);
  const seen = new Set();
  const messageIds = [];
  let count = 0;
  let latestTimeMs = 0;
  let latestSenderName = '';
  let latestChatName = '';

  for (const message of list) {
    if (!message || message.deleted === true) continue;
    const messageId = text(message.messageId).trim();
    if (!messageId || seen.has(messageId) || alreadySeen.has(messageId)) continue;
    seen.add(messageId);

    const chatId = text(message.chatId).trim();
    if (chatId && folded.has(chatId)) continue;

    const senderId = text(message.senderId).trim();
    if (viewerUserId && senderId && senderId === viewerUserId) continue;

    const ts = parseMessageTimeMs(message.time);
    if (!Number.isFinite(ts) || ts < lastSeenMs - 60_000) continue;

    count += 1;
    messageIds.push(messageId);
    if (ts >= latestTimeMs) {
      latestTimeMs = ts;
      latestSenderName = singleLine(message.senderName);
      latestChatName = singleLine(message.chatName);
    }
  }

  return { count, messageIds, latestTimeMs, latestSenderName, latestChatName };
}

/**
 * One message DTO shared by every list/search response and by insertion.
 * @param {unknown} raw
 * @param {Map<string, {name: string}> | undefined} chatNames
 */
export function normalizeMessage(raw, chatNames) {
  if (!isRecord(raw)) return undefined;
  const messageId = text(raw.message_id).trim();
  if (!messageId) return undefined;
  const chatId = text(raw.chat_id).trim();
  const content = text(raw.content);
  const sender = isRecord(raw.sender) ? raw.sender : {};
  const chat = chatNames?.get(chatId);
  const chatName = singleLine(raw.chat_name) || singleLine(chat?.name ?? '');
  const msgType = text(raw.msg_type).trim();
  return {
    messageId,
    chatId,
    chatName,
    chatType: text(chat?.kind || raw.chat_type).trim(),
    senderId: text(sender.id).trim(),
    senderName: singleLine(sender.name) || singleLine(sender.id) || '未知发送者',
    senderType: text(sender.sender_type).trim(),
    time: text(raw.create_time || raw.update_time).trim(),
    msgType,
    content,
    imageKeys: messageImageKeys(msgType, content),
    preview: previewText(content),
    deleted: raw.deleted === true,
  };
}

function pagedMessages(payload, chatNames) {
  const data = isRecord(payload.data) ? payload.data : {};
  const rows = Array.isArray(data.messages) ? data.messages : [];
  const items = [];
  for (const row of rows) {
    const message = normalizeMessage(row, chatNames);
    if (message && !message.deleted) items.push(message);
  }
  const nextPageToken = text(data.page_token).trim() || null;
  return {
    items,
    hasMore: data.has_more === true && nextPageToken !== null,
    nextPageToken,
    total: typeof data.total === 'number' ? data.total : null,
  };
}

function quoteBlock(value) {
  return value.split('\n').map((line) => (line === '' ? '>' : `> ${line}`)).join('\n');
}

function quoteContent(value) {
  return text(value)
    .replace(/\r\n?/gu, '\n')
    .replace(/!\[[^\]\n]*\]\(\s*(img_[A-Za-z0-9_-]+)\s*\)/gu, '[Image: $1]');
}

/**
 * Text that lands in the composer. Chat identity is written once per group,
 * sender/time are lifted only when every message in the group agrees, and
 * every message keeps its message_id plus its original content in a Markdown
 * blockquote. That keeps the metadata compact while leaving a clear boundary
 * between metadata and quoted text.
 * @param {ReturnType<typeof normalizeMessage>[]} messages
 */
export function buildInsertText(messages, maxChars = MAX_INJECT_CHARS) {
  if (!Array.isArray(messages) || messages.length === 0) return '';

  const groups = new Map();
  for (const message of messages) {
    const key = text(message.chatId) || text(message.chatName) || '';
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(message);
  }

  const sections = [`【飞书消息引用】共 ${messages.length} 条`];
  const truncated = [];
  let sequence = 0;
  for (const group of groups.values()) {
    const first = group[0];
    const chatId = text(first.chatId).trim();
    const chatName = singleLine(first.chatName) || '未知会话';
    const groupLines = [`会话：${chatName}${chatId ? `（chat_id: ${chatId}）` : ''}`];
    const multiple = group.length > 1;
    const senders = group.map((message) => singleLine(message.senderName) || '未知发送者');
    const times = group.map((message) => singleLine(message.time));
    const commonSender = multiple
      && senders[0] !== '未知发送者'
      && senders.every((sender) => sender === senders[0])
      ? senders[0]
      : '';
    const commonTime = multiple
      && times[0] !== ''
      && times.every((time) => time === times[0])
      ? times[0]
      : '';
    if (commonSender && commonTime) {
      groupLines.push(`以下消息均由 ${commonSender} 于 ${commonTime} 发送。`);
    } else if (commonSender) {
      groupLines.push(`以下消息均由 ${commonSender} 发送。`);
    } else if (commonTime) {
      groupLines.push(`以下消息均发送于 ${commonTime}。`);
    }

    const blocks = [];
    for (const message of group) {
      sequence += 1;
      const metadata = [];
      if (!commonSender) metadata.push(`发送者：${singleLine(message.senderName) || '未知发送者'}`);
      if (!commonTime) {
        const messageTime = singleLine(message.time);
        if (messageTime) metadata.push(`时间：${messageTime}`);
      }
      metadata.push(`message_id: ${message.messageId}`);

      let content = quoteContent(message.content).trim();
      const isTruncated = content.length > maxChars;
      if (isTruncated) {
        content = content.slice(0, maxChars);
        truncated.push({ sequence, messageId: message.messageId });
      }
      if (content === '') content = '（无文本内容）';
      if (isTruncated) content += '…';

      blocks.push(`${sequence}. ${metadata.join(' · ')}\n${quoteBlock(content)}`);
    }
    groupLines.push('', blocks.join('\n\n'));
    sections.push(groupLines.join('\n'));
  }

  if (truncated.length > 0) {
    const numbers = truncated.map((entry) => entry.sequence).join('、');
    const ids = truncated.map((entry) => entry.messageId).join(',');
    sections.push(`注：第 ${numbers} 条正文超过 ${maxChars} 字符，已截断。完整原文可用 message_id 调 lark-cli 读取：lark-cli im +messages-mget --as user --message-ids ${ids} --format json`);
  }
  sections.push('【/飞书消息引用】');
  return `${sections.join('\n\n')}\n`;
}

function readCollected(reader) {
  if (!reader) return '';
  try {
    return reader.readFrom(0).text;
  } catch {
    return '';
  }
}

function larkError(payload, outcome, stderr) {
  const error = isRecord(payload?.error) ? payload.error : undefined;
  let message = isRecord(error) ? text(error.message) : text(payload?.error);
  if (isRecord(error) && Array.isArray(error.missing_scopes) && error.missing_scopes.length > 0) {
    message = `缺少授权：${error.missing_scopes.map(text).join('、')}`;
  }
  if (!message) message = singleLine(stderr).slice(0, 400) || `lark-cli 退出码 ${String(outcome?.exitCode)}`;
  if (/scope|permission|token|auth|login/iu.test(message)) {
    message = `${message}（请确认本机 lark-cli 登录有效，并且当前账号仍有读取权限）`;
  }
  return new ApiError(`读取飞书消息失败：${message}`, 'lark_failed', 502);
}

async function callLark(ctx, args, signal, options = {}) {
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort('timeout');
  }, LARK_TIMEOUT_MS);
  const abortOuter = () => controller.abort('request-aborted');
  if (signal) {
    if (signal.aborted) abortOuter();
    else signal.addEventListener('abort', abortOuter, { once: true });
  }

  let handle;
  try {
    handle = ctx.subprocess.spawn({
      argv: [LARK_CLI, ...args],
      cwd: options.cwd ?? homedir(),
      stdio: {
        stdin: 'ignore',
        stdout: { maxBytes: 8 * 1024 * 1024 },
        stderr: { maxBytes: 1024 * 1024 },
      },
      graceMs: LARK_GRACE_MS,
      signal: controller.signal,
    });
  } catch (error) {
    clearTimeout(timer);
    signal?.removeEventListener('abort', abortOuter);
    throw new ApiError(`无法启动 lark-cli：${error instanceof Error ? error.message : String(error)}`, 'lark_cli_unavailable', 502);
  }

  try {
    const outcome = await handle.done;
    if (timedOut) throw new ApiError('读取飞书消息超时（30 秒），请稍后重试。', 'lark_timeout', 504);
    if (signal?.aborted) throw new ApiError('请求已取消。', 'request_aborted', 499);

    const stdout = readCollected(handle.collected.stdout);
    const stderr = readCollected(handle.collected.stderr);
    const payload = parseJsonText(stdout) ?? parseJsonText(stderr);
    if (outcome.exitCode !== 0 || payload?.ok === false || payload == null) {
      throw larkError(payload, outcome, stderr);
    }
    return payload;
  } catch (error) {
    if (error instanceof ApiError) throw error;
    if (timedOut) throw new ApiError('读取飞书消息超时（30 秒），请稍后重试。', 'lark_timeout', 504);
    if (signal?.aborted) throw new ApiError('请求已取消。', 'request_aborted', 499);
    throw new ApiError(`读取飞书消息失败：${error instanceof Error ? error.message : String(error)}`, 'lark_failed', 502);
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', abortOuter);
  }
}

async function actionChats(ctx, state, body, signal) {
  const query = readQuery(body);
  if (!query) {
    const excluded = new Set(readExcludedChatIds(body.excludeChatIds));
    let pageToken = optionalToken(body.pageToken);
    const items = [];
    const seen = new Set();
    let hasMore = false;
    let nextPageToken = null;
    let pages = 0;
    do {
      const args = [
        'im', '+chat-list', '--as', 'user', '--types', 'p2p,group', '--sort', 'active_time',
        '--page-size', String(CHAT_PAGE_SIZE - items.length), '--format', 'json',
      ];
      if (pageToken) args.push('--page-token', pageToken);
      const payload = await callLark(ctx, args, signal);
      const page = pagedChats(payload);
      for (const chat of page.items) {
        rememberChatMeta(state, chat);
        if (excluded.has(chat.chatId) || seen.has(chat.chatId)) continue;
        seen.add(chat.chatId);
        items.push(chat);
      }
      hasMore = page.hasMore;
      nextPageToken = page.nextPageToken;
      pageToken = nextPageToken || undefined;
      pages += 1;
    } while (
      excluded.size > 0
      && items.length < CHAT_PAGE_SIZE
      && hasMore
      && pageToken
      && pages < CHAT_REFILL_MAX_PAGES
    );
    return { items, hasMore: hasMore === true && nextPageToken !== null, nextPageToken };
  }

  // Group search covers group names (and member names); contact search is what
  // turns a pinyin-initials query into the matching contact's p2p chat. Neither
  // path loads the rest of the chat directory.
  const contactQuery = Array.from(query).slice(0, 50).join('');
  const [groupsResult, contactsResult] = await Promise.allSettled([
    callLark(ctx, [
      'im', '+chat-search', '--as', 'user', '--format', 'json',
      '--page-size', String(CHAT_SEARCH_PAGE_SIZE), '--query', query,
    ], signal),
    callLark(ctx, [
      'contact', '+search-user', '--as', 'user', '--format', 'json',
      '--page-size', String(CONTACT_SEARCH_PAGE_SIZE), '--has-chatted', '--query', contactQuery,
    ], signal),
  ]);
  if (groupsResult.status === 'rejected' && contactsResult.status === 'rejected') {
    throw groupsResult.reason;
  }

  const groupRows = groupsResult.status === 'fulfilled'
    ? normalizeChats(groupsResult.value.data?.chats)
    : [];
  const contacts = contactsResult.status === 'fulfilled'
    ? (Array.isArray(contactsResult.value.data?.users) ? contactsResult.value.data.users : [])
      .map(normalizeContactChat).filter(Boolean)
    : [];
  const localRows = [...state.chatMeta.values()]
    .filter((chat) => chat.name.toLowerCase().includes(query.toLowerCase()));
  const contactChats = contacts;
  const contactIds = new Set(contactChats.map((chat) => chat.chatId));
  const mergedGroups = new Map();
  for (const chat of groupRows) mergedGroups.set(chat.chatId, chat);
  for (const chat of localRows) mergedGroups.set(chat.chatId, chat);
  const groupChats = [...mergedGroups.values()]
    .filter((chat) => !contactIds.has(chat.chatId));
  for (const chat of contactChats) rememberChatMeta(state, chat);
  for (const chat of groupChats) rememberChatMeta(state, chat);
  return { items: contactChats.concat(groupChats) };
}

async function actionRecent(ctx, state, body, signal) {
  const args = [
    'im', '+messages-search', '--as', 'user', '--format', 'json', '--no-reactions',
    '--page-size', String(MESSAGE_PAGE_SIZE),
  ];
  const rangeBody = { ...body };
  if (rangeBody.start === undefined || rangeBody.start === null || rangeBody.start === '') {
    rangeBody.start = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  }
  if (rangeBody.end === undefined || rangeBody.end === null || rangeBody.end === '') {
    rangeBody.end = new Date().toISOString();
  }
  addTimeRange(args, rangeBody);
  if (readSenderType(body.senderType) === 'user') args.push('--sender-type', 'user');
  const pageToken = optionalToken(body.pageToken);
  if (pageToken) args.push('--page-token', pageToken);
  const payload = await callLark(ctx, args, signal);
  const page = pagedMessages(payload, state.chatMeta);
  page.items = sortMessagesByTimeDesc(page.items);
  attachCachedCardPreview(state, page.items);
  rememberMessageChats(state, page.items);
  return page;
}

async function actionSearch(ctx, state, body, signal) {
  const query = readQuery(body);
  if (!query) throw invalid('请输入关键词。');
  const args = [
    'im', '+messages-search', '--as', 'user', '--format', 'json', '--no-reactions',
    '--page-size', String(MESSAGE_PAGE_SIZE), '--query', query,
  ];
  if (body.chatId !== undefined && body.chatId !== null && body.chatId !== '') {
    args.push('--chat-id', requiredChatId(body.chatId));
  }
  addTimeRange(args, body);
  if (readSenderType(body.senderType) === 'user') args.push('--sender-type', 'user');
  const pageToken = optionalToken(body.pageToken);
  if (pageToken) args.push('--page-token', pageToken);
  const payload = await callLark(ctx, args, signal);
  const page = pagedMessages(payload, state.chatMeta);
  page.items = sortMessagesByTimeDesc(page.items).map((message) => ({
    ...message,
    preview: previewAround(message.content, query),
  }));
  attachCachedCardPreview(state, page.items);
  rememberMessageChats(state, page.items);
  return page;
}

function unixSeconds(date) {
  return date instanceof Date ? String(Math.floor(date.getTime() / 1000)) : undefined;
}

/**
 * The readable chat-message shortcut drops the card header template. Fetch the
 * same page once with raw_card_content and keep only the small header fields.
 * A style failure must never hide the page itself.
 */
async function enrichCardHeaders(ctx, state, { chatId, pageToken, range, signal }) {
  const params = {
    container_id_type: 'chat',
    container_id: chatId,
    page_size: String(MESSAGE_PAGE_SIZE),
    sort_type: 'ByCreateTimeDesc',
    only_thread_root_messages: 'true',
    with_sender_name: 'true',
    card_msg_content_type: 'raw_card_content',
  };
  if (pageToken) params.page_token = pageToken;
  const startTime = unixSeconds(range.start);
  const endTime = unixSeconds(range.end);
  if (startTime) params.start_time = startTime;
  if (endTime) params.end_time = endTime;

  const payload = await callLark(ctx, [
    'api', 'GET', '/open-apis/im/v1/messages', '--as', 'user', '--format', 'json',
    '--params', JSON.stringify(params),
  ], signal);
  const items = Array.isArray(payload.data?.items) ? payload.data.items : [];
  for (const item of items) {
    if (text(item.msg_type).trim() !== 'interactive') continue;
    const messageId = text(item.message_id).trim();
    const rawContent = item.body?.content;
    const header = parseCardHeader(rawContent);
    if (header) rememberCardHeader(state, messageId, header);
    const fields = parseCardFields(rawContent);
    if (fields.length > 0) rememberCardFields(state, messageId, fields);
    else state.cardFields.delete(messageId);
  }
}

async function actionList(ctx, state, body, signal) {
  const chatId = requiredChatId(body.chatId);
  const chatNameHint = singleLine(body.chatName).slice(0, 200);
  if (chatNameHint) {
    rememberChatMeta(state, {
      chatId,
      name: chatNameHint,
      kind: body.chatType === 'p2p' ? 'p2p' : 'group',
    });
  }
  const args = [
    'im', '+chat-messages-list', '--as', 'user', '--format', 'json', '--no-reactions',
    '--order', 'desc', '--page-size', String(MESSAGE_PAGE_SIZE), '--chat-id', chatId,
  ];
  const range = addTimeRange(args, body);
  const pageToken = optionalToken(body.pageToken);
  if (pageToken) args.push('--page-token', pageToken);
  const payload = await callLark(ctx, args, signal);
  const page = pagedMessages(payload, state.chatMeta);
  if (page.items.some((message) => message.msgType === 'interactive')) {
    try {
      await enrichCardHeaders(ctx, state, { chatId, pageToken, range, signal });
    } catch (error) {
      if (signal?.aborted) throw error;
    }
  }
  attachCachedCardPreview(state, page.items);
  rememberMessageChats(state, page.items);
  return page;
}

async function actionGet(ctx, state, body, signal) {
  const ids = requiredMessageIds(body.messageIds);
  const payload = await callLark(ctx, [
    'im', '+messages-mget', '--as', 'user', '--format', 'json', '--message-ids', ids.join(','),
  ], signal);
  const rawMessages = Array.isArray(payload.data?.messages) ? payload.data.messages : [];
  const byId = new Map(rawMessages.map((raw) => [text(raw.message_id), raw]));
  const missing = ids.filter((id) => !byId.has(id));
  if (missing.length > 0) {
    throw new ApiError(`有 ${missing.length} 条消息未能读取，可能已删除或当前账号不可见。`, 'message_not_found', 404);
  }
  const messages = ids.map((id) => normalizeMessage(byId.get(id), state.chatMeta));
  attachCachedCardPreview(state, messages);
  rememberMessageChats(state, messages);
  return { messages, insertText: buildInsertText(messages) };
}

async function readImageForMessage(ctx, messageId, imageKey, signal) {
  const payload = await callLark(ctx, [
    'im', '+messages-mget', '--as', 'user', '--format', 'json', '--message-ids', messageId,
  ], signal);
  const rawMessages = Array.isArray(payload.data?.messages) ? payload.data.messages : [];
  const raw = rawMessages.find((message) => text(message.message_id) === messageId);
  if (!raw) {
    throw new ApiError('图片消息不存在，可能已删除或当前账号不可见。', 'image_not_found', 404);
  }
  const keys = messageImageKeys(text(raw.msg_type).trim(), raw.content);
  if (keys.length === 0) {
    if (text(raw.msg_type).trim() === 'image') {
      throw new ApiError('图片消息缺少可用的图片资源标识。', 'image_resource_missing', 422);
    }
    throw new ApiError('这条消息不包含图片。', 'not_an_image', 415);
  }
  const fileKey = imageKey || keys[0];
  if (!keys.includes(fileKey)) throw new ApiError('图片不属于这条消息。', 'image_key_mismatch', 400);

  const dir = await mkdtemp(join(tmpdir(), 'dsh-feishu-msg-picker-'));
  try {
    const download = await callLark(ctx, [
      'im', '+messages-resources-download', '--as', 'user', '--format', 'json',
      '--message-id', messageId, '--file-key', fileKey, '--type', 'image',
      '--output', 'preview',
    ], signal, { cwd: dir });
    const savedPath = text(download.data?.saved_path);
    if (!savedPath) {
      throw new ApiError('图片下载完成，但没有返回文件。', 'image_download_failed', 502);
    }
    const imagePath = join(dir, basename(savedPath));
    let info;
    try {
      info = await stat(imagePath);
    } catch {
      throw new ApiError('图片下载完成，但找不到下载的文件。', 'image_download_failed', 502);
    }
    if (info.size > MAX_IMAGE_BYTES) {
      throw new ApiError('图片太大，无法预览（上限 20 MB）。', 'image_too_large', 413);
    }
    const bytes = await readFile(imagePath);
    const contentType = imageMimeType(bytes);
    if (!contentType) {
      throw new ApiError('下载到的文件不是可预览的图片格式。', 'unsupported_image', 415);
    }
    return { bytes, contentType };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

function createImageFetchHandler(ctx) {
  return async (request) => {
    try {
      const params = new URL(request.url).searchParams;
      const messageId = text(params.get('messageId')).trim();
      if (!/^om_[A-Za-z0-9_-]+$/u.test(messageId)) throw invalid('message_id 格式不正确。');
      const imageKey = text(params.get('imageKey')).trim();
      if (imageKey && !/^img_[A-Za-z0-9_-]+$/u.test(imageKey)) throw invalid('image_key 格式不正确。');
      const { bytes, contentType } = await readImageForMessage(ctx, messageId, imageKey, request.signal);
      return new Response(bytes, {
        headers: {
          'Content-Type': contentType,
          'Content-Length': String(bytes.byteLength),
          'Cache-Control': `private, max-age=${Math.floor(IMAGE_CACHE_TTL_MS / 1000)}`,
          'Content-Security-Policy': "sandbox; default-src 'none'",
          'Referrer-Policy': 'no-referrer',
          'X-Content-Type-Options': 'nosniff',
        },
      });
    } catch (error) {
      const { status, payload } = errorBody(error);
      return Response.json(payload, {
        status,
        headers: { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' },
      });
    }
  };
}

async function actionViewer(ctx, state, body, signal) {
  if (state.viewer) return state.viewer;
  const payload = await callLark(ctx, ['whoami', '--as', 'user', '--json'], signal);
  const who = isRecord(payload.onBehalfOf)
    ? payload.onBehalfOf
    : (isRecord(payload.identities?.user) ? payload.identities.user : payload);
  const viewer = {
    userId: text(who.openId || who.open_id || '').trim(),
    userName: singleLine(who.userName || who.name || ''),
  };
  state.viewer = viewer;
  return viewer;
}

const UNREAD_CACHE_TTL_MS = 30_000;
const UNREAD_PAGE_SIZE = 20;
const UNREAD_DEFAULT_WINDOW_MS = 15 * 60 * 1000;
const UNREAD_MAX_WINDOW_MS = 60 * 60 * 1000;

/**
 * Lightweight unread probe for the composer badge:
 * - Queries only a narrow recent window (bounded to <= 1h) so fresh messages are
 *   never crowded out by older high-volume group chats.
 * - Coalesces concurrent requests across multiple browser tabs (single-flight) and
 *   caches the snapshot for 30s so only one `lark-cli` subprocess runs per window.
 */
export async function actionUnread(ctx, state, body, signal) {
  const now = Date.now();
  const requestedSince = Number(body?.sinceMs);
  const startMs = Number.isFinite(requestedSince) && requestedSince > 0
    ? Math.max(now - UNREAD_MAX_WINDOW_MS, Math.min(requestedSince - 120_000, now - 120_000))
    : now - UNREAD_DEFAULT_WINDOW_MS;

  if (state.unreadCache
    && now - state.unreadCache.fetchedAt < UNREAD_CACHE_TTL_MS
    && state.unreadCache.startMs <= startMs) {
    return state.unreadCache.data;
  }
  if (state.unreadInFlight) {
    return state.unreadInFlight;
  }

  const run = (async () => {
    const viewer = state.viewer || await actionViewer(ctx, state, {}, signal).catch(() => ({ userId: '', userName: '' }));
    const end = new Date(Date.now() + 60_000);
    const start = new Date(startMs);
    const args = [
      'im', '+messages-search', '--as', 'user', '--format', 'json', '--no-reactions',
      '--page-size', String(UNREAD_PAGE_SIZE),
    ];
    addTimeRange(args, { start: start.toISOString(), end: end.toISOString() });
    const payload = await callLark(ctx, args, signal);
    const page = pagedMessages(payload, state.chatMeta);
    const items = page.items.map((item) => ({
      messageId: item.messageId,
      chatId: item.chatId,
      senderId: item.senderId,
      senderName: item.senderName,
      time: item.time,
    }));
    const data = {
      viewerUserId: viewer?.userId || '',
      items,
    };
    state.unreadCache = { fetchedAt: Date.now(), startMs, data };
    return data;
  })();

  state.unreadInFlight = run;
  try {
    return await run;
  } finally {
    if (state.unreadInFlight === run) state.unreadInFlight = null;
  }
}

async function dispatch(ctx, state, body, signal) {
  if (!isRecord(body)) throw invalid('请求格式不正确。');
  switch (body.action) {
    case 'chats': return actionChats(ctx, state, body, signal);
    case 'recent': return actionRecent(ctx, state, body, signal);
    case 'unread': return actionUnread(ctx, state, body, signal);
    case 'search': return actionSearch(ctx, state, body, signal);
    case 'list': return actionList(ctx, state, body, signal);
    case 'get': return actionGet(ctx, state, body, signal);
    case 'viewer': return actionViewer(ctx, state, body, signal);
    default: throw invalid('未知操作。', 'unknown_action');
  }
}

function errorBody(error) {
  if (error instanceof ApiError) {
    return { status: error.status, payload: { ok: false, error: { code: error.code, message: error.message } } };
  }
  return {
    status: 500,
    payload: { ok: false, error: { code: 'internal_error', message: error instanceof Error ? error.message : String(error) } },
  };
}

function createFetchHandler(ctx, state) {
  return async (request) => {
    try {
      let body;
      try {
        body = await request.json();
      } catch {
        throw invalid('请求体不是有效 JSON。', 'invalid_json');
      }
      const data = await dispatch(ctx, state, body, request.signal);
      return Response.json({ ok: true, data }, { status: 200 });
    } catch (error) {
      const { status, payload } = errorBody(error);
      return Response.json(payload, { status });
    }
  };
}

export function apply(ctx) {
  const state = { chatMeta: new Map(), cardHeaders: new Map(), cardFields: new Map() };
  ctx.effect(() => ctx.connection.fetch.register({
    path: API_PATH,
    methods: ['POST'],
    requestBody: 'buffered',
    fetch: createFetchHandler(ctx, state),
  }), 'feishu-msg-picker: picker API');
  ctx.effect(() => ctx.connection.fetch.register({
    path: IMAGE_PATH,
    methods: ['GET'],
    requestBody: 'buffered',
    fetch: createImageFetchHandler(ctx),
  }), 'feishu-msg-picker: image preview API');
}
