/**
 * Client half of the Feishu message picker.
 *
 * One compact button in the composer tool row opens a document-portalled
 * dialog. The dialog never talks to Feishu itself: every query and every full
 * message goes through the Host route in index.js, which runs the already
 * signed-in local lark-cli as the current user.
 */
window.__ModuleLoader__.load({
  id: 'dsh-feishu-msg-picker',
  factory(require) {
    const React = require('react');
    const h = React.createElement;
    const { useEffect, useRef, useState } = React;

    const NS = 'feishu-msg-picker';
    const ROOT = 'dsh-feishu-msg-picker';
    const API_PATH = '/api/feishu-msg-picker';
    const IMAGE_PATH = '/api/feishu-msg-picker-image';
    const IMAGE_EXTENSIONS = {
      'image/png': 'png',
      'image/jpeg': 'jpg',
      'image/webp': 'webp',
      'image/gif': 'gif',
    };
    const MAX_SELECTION = 10;
    const SEARCH_DEBOUNCE_MS = 320;
    const FOCUS_MAX_PAGES = 10;
    const FOLDED_STORE_KEY = 'dsh-feishu-msg-picker:folded-chats:v1';
    const LAST_SEEN_STORE_KEY = 'dsh-feishu-msg-picker:last-seen-ms:v1';
    const SEEN_IDS_STORE_KEY = 'dsh-feishu-msg-picker:seen-ids:v1';
    const MAX_SEEN_IDS = 120;
    const UNREAD_POLL_INTERVAL_MS = 60_000;
    const UNREAD_MAX_BACKOFF_MS = 300_000;
    const UNREAD_MIN_GAP_MS = 15_000;
    const MAX_FOLDED_CHATS = 500;
    const FONT = '-apple-system,BlinkMacSystemFont,"PingFang SC","Segoe UI",sans-serif';
    const MONO = 'ui-monospace,SFMono-Regular,Menlo,Consolas,monospace';

    const TEXT = {
      zh: {
        button: '飞书消息',
        buttonTitle: '引用飞书消息',
        buttonTitleUnread: '引用飞书消息 · {n} 条新消息',
        buttonTitleUnreadFrom: '引用飞书消息 · {n} 条新消息（最新：{sender}）',
        dialogTitle: '引用飞书消息',
        dialogHint: '从当前飞书账号可见的消息中选择，原文和 message_id 会写入输入框。',
        close: '关闭',
        cancel: '取消',
        searchPlaceholder: '搜索消息，或输入关键词…',
        searchPlaceholderChat: '在「{chat}」中搜索消息…',
        clearSearch: '清空搜索',
        tabRecent: '最近消息',
        tabChats: '按会话',
        range1h: '近 1 小时',
        range24h: '近 24 小时',
        range7d: '近 7 天',
        searchRange: '时间范围',
        rangeAll: '不限',
        searchAll: '全部会话的搜索结果',
        searchIn: '「{chat}」中的搜索结果',
        loading: '正在读取…',
        loadMore: '加载更多',
        loadEarlier: '加载更早',
        loadMoreChats: '加载更多会话',
        loadingMore: '正在加载…',
        retry: '重试',
        emptyRecent: '这段时间没有消息，换个时间范围或按会话找找。',
        emptySearch: '没有找到匹配的消息，换个关键词或时间范围试试。',
        emptyChat: '这个会话在这个时间范围内没有消息。',
        emptyChats: '没有可浏览的会话。',
        chatFilterPlaceholder: '搜索会话（支持拼音首字母）…',
        noChatMatches: '没有匹配的会话。',
        foldedChats: '折叠的会话（{n}）',
        foldChat: '折叠',
        unfoldChat: '取消折叠',
        foldChatLabel: '折叠会话「{chat}」',
        unfoldChatLabel: '取消折叠会话「{chat}」',
        foldedTag: '已折叠',
        noUnfoldedChats: '本页会话都已折叠；可展开下方折叠会话或继续加载。',
        kindGroup: '群聊',
        kindP2p: '私聊',
        unknownChat: '未知会话',
        noText: '（无文本内容）',
        imageLabel: '图片',
        imageAlt: '图片消息',
        imageOpen: '在新标签页查看原图',
        imageLoadFailed: '图片预览加载失败。',
        imageAttachmentUnavailable: '当前 DSH 版本不支持把图片加入草稿，无法插入图片引用。',
        imageAttachmentAccessDenied: '当前会话没有图片上传权限，无法附带图片。',
        imageAttachmentUnsupported: '选中的图片格式不受当前会话支持。',
        imageAttachmentTooMany: '选中的图片超过当前会话每轮最多 {n} 张的限制，请少选几张。',
        imageAttachmentTooLarge: '选中的图片超过单张大小限制（{size}）。',
        imageAttachmentTotalTooLarge: '选中的图片合计超过大小限制（{size}）。',
        imageAttachmentReadFailed: '读取图片失败：{message}',
        imageAttachmentAddFailed: '添加图片附件失败，请重试。',
        selectedCountWithImages: '已选 {n} 条（含 {images} 张图片，将同时附上原图）',
        dateFrom: '开始日期',
        dateTo: '结束日期',
        dateClear: '清空日期',
        showWholeDay: '查看当天全部',
        back: '返回会话',
        chatListBack: '返回会话列表',
        closeChat: '关闭会话',
        preview: '原文预览',
        previewHint: '从左侧选择一条消息，打开所在会话的聊天记录。',
        chatPreviewHint: '点击左侧会话查看历史消息，再选择要引用的消息。',
        chatSelectHint: '先选择会话，再在历史记录里选消息。',
        previewLoading: '正在读取完整原文…',
        previewFailed: '完整原文读取失败；以下内容来自消息列表。',
        previewMode: '预览方式',
        previewOriginal: '原文预览',
        previewInsert: '插入预览',
        insertPreviewHint: '发送时会写入输入框的完整内容。',
        insertPreviewLoading: '正在生成插入预览…',
        insertPickHint: '选择一条或多条消息后，这里会显示将写入输入框的内容。',
        focusNotFound: '没有在当前会话中找到这条消息（可能已删除，或超出自动加载范围）。',
        selectHint: '勾选消息前的复选框选择要引用的消息，可多选。',
        selectMessage: '选择这条消息',
        deselectMessage: '取消选择这条消息',
        selectedCount: '已选 {n} 条',
        insert: '插入引用',
        insertCount: '插入引用（{n}）',
        inserting: '正在插入…',
        maxSelected: '一次最多选 {n} 条',
        insertFailed: '插入失败，请再试一次。',
        insertInputMissing: '当前输入框不支持插入文本。',
        dateLabel: '日期',
        messageId: 'message_id',
      },
      en: {
        button: 'Feishu messages',
        buttonTitle: 'Quote a Feishu message',
        buttonTitleUnread: 'Quote a Feishu message · {n} new',
        buttonTitleUnreadFrom: 'Quote a Feishu message · {n} new (latest: {sender})',
        dialogTitle: 'Quote a Feishu message',
        dialogHint: 'Pick a message visible to the current Feishu account. Its text and message_id are inserted into the composer.',
        close: 'Close',
        cancel: 'Cancel',
        searchPlaceholder: 'Search messages or enter a keyword…',
        searchPlaceholderChat: 'Search messages in “{chat}”…',
        clearSearch: 'Clear search',
        tabRecent: 'Recent',
        tabChats: 'By chat',
        range1h: 'Last hour',
        range24h: 'Last 24 hours',
        range7d: 'Last 7 days',
        searchRange: 'Time range',
        rangeAll: 'Any time',
        searchAll: 'Search results in all chats',
        searchIn: 'Search results in “{chat}”',
        loading: 'Loading…',
        loadMore: 'Load more',
        loadEarlier: 'Load earlier',
        loadMoreChats: 'Load more chats',
        loadingMore: 'Loading…',
        retry: 'Retry',
        emptyRecent: 'No messages in this period. Try another time range or browse by chat.',
        emptySearch: 'No matching messages. Try another keyword or time range.',
        emptyChat: 'No messages in this chat in this time range.',
        emptyChats: 'No chats to browse.',
        chatFilterPlaceholder: 'Search chats or pinyin initials…',
        noChatMatches: 'No matching chats.',
        foldedChats: 'Folded chats ({n})',
        foldChat: 'Fold',
        unfoldChat: 'Unfold',
        foldChatLabel: 'Fold chat “{chat}”',
        unfoldChatLabel: 'Unfold chat “{chat}”',
        foldedTag: 'Folded',
        noUnfoldedChats: 'Every chat on this page is folded. Expand Folded chats below or load more.',
        kindGroup: 'Group',
        kindP2p: 'Direct',
        unknownChat: 'Unknown chat',
        noText: '(no text content)',
        imageLabel: 'Image',
        imageAlt: 'Image message',
        imageOpen: 'Open the full image in a new tab',
        imageLoadFailed: 'Could not load the image preview.',
        imageAttachmentUnavailable: 'This DSH version cannot add images to the draft, so the image quote was not inserted.',
        imageAttachmentAccessDenied: 'This chat is not allowed to upload images.',
        imageAttachmentUnsupported: 'The selected image type is not supported by this chat.',
        imageAttachmentTooMany: 'The selection exceeds this chat’s limit of {n} images per message. Select fewer images.',
        imageAttachmentTooLarge: 'An image exceeds the per-image size limit ({size}).',
        imageAttachmentTotalTooLarge: 'The selected images exceed the total size limit ({size}).',
        imageAttachmentReadFailed: 'Could not read the image: {message}',
        imageAttachmentAddFailed: 'Could not add the image attachment. Please try again.',
        selectedCountWithImages: '{n} selected ({images} images will be attached)',
        dateFrom: 'Start date',
        dateTo: 'End date',
        dateClear: 'Clear dates',
        showWholeDay: 'View whole day',
        back: 'Back to chat',
        chatListBack: 'Back to chats',
        closeChat: 'Close chat',
        preview: 'Message preview',
        previewHint: 'Choose a message on the left to open its chat history.',
        chatPreviewHint: 'Open a chat on the left to see its message history, then choose a message to quote.',
        chatSelectHint: 'Choose a chat first, then pick a message from its history.',
        previewLoading: 'Loading the complete message…',
        previewFailed: 'Could not load the full message; showing what the list returned.',
        previewMode: 'Preview mode',
        previewOriginal: 'Original preview',
        previewInsert: 'Insert preview',
        insertPreviewHint: 'The exact text that will be written to the composer.',
        insertPreviewLoading: 'Preparing the insert preview…',
        insertPickHint: 'Select one or more messages to see the exact text that will be written to the composer.',
        focusNotFound: 'That message was not found in this chat (it may be deleted or beyond the automatic load limit).',
        selectHint: 'Tick the checkbox beside messages to quote them. You can select several.',
        selectMessage: 'Select this message',
        deselectMessage: 'Deselect this message',
        selectedCount: '{n} selected',
        insert: 'Insert quote',
        insertCount: 'Insert quote ({n})',
        inserting: 'Inserting…',
        maxSelected: 'At most {n} messages can be quoted at once',
        insertFailed: 'Insertion failed. Please try again.',
        insertInputMissing: 'The current composer does not accept text insertion.',
        dateLabel: 'Date',
        messageId: 'message_id',
      },
    };

    const CSS = `
      .${ROOT}-trigger{all:unset;position:relative;box-sizing:border-box;display:inline-flex;align-items:center;gap:5px;height:26px;
        padding:0 8px;border-radius:7px;cursor:pointer;color:var(--dsw-alias-label-secondary);
        font:12px/1 ${FONT};white-space:nowrap;user-select:none}
      .${ROOT}-trigger:hover{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}
      .${ROOT}-trigger:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:1px}
      .${ROOT}-triggerIcon{display:inline-flex;flex:0 0 auto;align-items:center}
      .${ROOT}-unreadBadge{position:absolute;top:2px;right:2px;width:7px;height:7px;
        box-sizing:border-box;border-radius:50%;background:#ef4444;pointer-events:none;
        box-shadow:0 0 0 1.5px var(--dsw-alias-bg-layer-1)}

      .${ROOT}-scrim{position:fixed;inset:0;z-index:2147483000;box-sizing:border-box;display:flex;align-items:center;
        justify-content:center;padding:16px 20px;background:var(--dsw-alias-bg-mask-1)}
      .${ROOT}-dialog{box-sizing:border-box;display:flex;flex-direction:column;width:min(1260px,100%);
        height:min(900px,calc(100vh - 32px));min-height:min(480px,calc(100vh - 32px));overflow:hidden;border-radius:20px;
        border:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-1);
        color:var(--dsw-alias-label-primary);box-shadow:0 20px 60px var(--dsw-alias-bg-mask-2);
        font:13px/1.5 ${FONT};text-align:left;--picker-accent:var(--dsw-alias-chart-messages)}

      .${ROOT}-iconBtn{all:unset;box-sizing:border-box;display:inline-flex;align-items:center;justify-content:center;
        flex:0 0 32px;width:32px;height:32px;border-radius:9px;cursor:pointer;color:var(--dsw-alias-label-secondary)}
      .${ROOT}-iconBtn:hover{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}
      .${ROOT}-iconBtn:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:1px}

      .${ROOT}-searchRow{display:flex;align-items:center;gap:10px;padding:16px 20px 6px;flex:0 0 auto}
      .${ROOT}-searchBox{flex:1;min-width:0;height:46px;box-sizing:border-box;display:flex;align-items:center;gap:10px;
        padding:0 12px 0 14px;border:1px solid var(--dsw-alias-border-l2);border-radius:13px;
        background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-tertiary)}
      .${ROOT}-searchBox:focus-within{border-color:var(--dsw-alias-brand-primary);
        box-shadow:0 0 0 2px color-mix(in srgb,var(--dsw-alias-brand-primary) 14%,transparent)}
      .${ROOT}-searchGlyph{display:inline-flex;flex:0 0 auto;align-items:center}
      .${ROOT}-searchInput{all:unset;flex:1;min-width:0;font:14px/1.4 ${FONT};color:var(--dsw-alias-label-primary)}
      .${ROOT}-searchInput::placeholder{color:var(--dsw-alias-label-tertiary)}
      .${ROOT}-clear{all:unset;box-sizing:border-box;display:inline-flex;align-items:center;justify-content:center;
        width:26px;height:26px;border-radius:8px;cursor:pointer;color:var(--dsw-alias-label-tertiary);flex:0 0 auto}
      .${ROOT}-clear:hover{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}
      .${ROOT}-clear:focus-visible, .${ROOT}-back:focus-visible, .${ROOT}-retry:focus-visible,
        .${ROOT}-more:focus-visible, .${ROOT}-dateInput:focus-visible, .${ROOT}-select:focus-visible,
        .${ROOT}-chatFilter:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:1px}

      .${ROOT}-body{display:grid;grid-template-columns:minmax(250px,300px) minmax(0,1fr);flex:1;min-height:0;
        border-top:1px solid var(--dsw-alias-border-l1)}
      .${ROOT}-left{display:flex;flex-direction:column;min-width:0;min-height:0}
      .${ROOT}-right{display:flex;flex-direction:column;min-width:0;min-height:0;
        border-left:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-base)}
      .${ROOT}-historyHead{flex:0 0 auto;padding:18px 22px 14px;border-bottom:1px solid var(--dsw-alias-border-l1)}
      .${ROOT}-historyFilters{display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin-top:12px;
        color:var(--dsw-alias-label-tertiary)}
      .${ROOT}-historyBody{flex:1;min-height:0;display:flex;flex-direction:column}
      .${ROOT}-historyBody>.${ROOT}-state{flex:1}
      .${ROOT}-historyScroll{flex:1;min-height:0;overflow:auto;box-sizing:border-box;padding:10px 16px 16px;
        overscroll-behavior:contain}
      .${ROOT}-historyRow{display:flex;align-items:flex-start;gap:10px;padding:10px 8px;border-radius:10px}
      .${ROOT}-historyRow:hover{background:color-mix(in srgb,var(--dsw-alias-bg-layer-2) 55%,transparent)}
      .${ROOT}-historyRow[data-selected="true"]{background:color-mix(in srgb,var(--picker-accent) 16%,var(--dsw-alias-bg-base));
        box-shadow:inset 2px 0 0 var(--picker-accent)}
      .${ROOT}-historyRow[data-focus="true"]{outline:1px solid var(--picker-accent);outline-offset:-1px;
        background:color-mix(in srgb,var(--picker-accent) 10%,var(--dsw-alias-bg-base))}
      .${ROOT}-historyCheck{all:unset;box-sizing:border-box;flex:0 0 18px;width:18px;height:18px;display:inline-flex;
        align-items:center;justify-content:center;margin-top:3px;border:1.5px solid var(--dsw-alias-border-l4);
        border-radius:5px;background:var(--dsw-alias-bg-base);cursor:pointer;
        color:var(--dsw-alias-label-primary-foreground);font-size:12px;font-weight:700;line-height:1}
      .${ROOT}-historyCheck:hover{border-color:var(--picker-accent);
        background:color-mix(in srgb,var(--picker-accent) 14%,var(--dsw-alias-bg-base))}
      .${ROOT}-historyCheck[aria-checked="true"]{background:var(--picker-accent);
        border-color:var(--picker-accent);color:var(--dsw-alias-label-primary-foreground)}
      .${ROOT}-historyCheck:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:2px}
      .${ROOT}-historyAvatar{flex:0 0 28px;width:28px;height:28px;box-sizing:border-box;display:inline-flex;
        align-items:center;justify-content:center;border-radius:9px;font-size:12px;font-weight:600;
        background:hsl(var(--sender-hue) 38% 29%);color:hsl(var(--sender-hue) 70% 88%);
        border:1px solid hsl(var(--sender-hue) 38% 46% / .55)}
      .${ROOT}-historyMain{flex:1;min-width:0}
      .${ROOT}-historyMeta{display:flex;align-items:baseline;gap:6px;margin-bottom:5px;color:var(--dsw-alias-label-tertiary);
        font-size:11.5px;line-height:1.4}
      .${ROOT}-historySender{color:var(--dsw-alias-label-primary);font-weight:600}
      .${ROOT}-historyTime{color:var(--dsw-alias-label-tertiary);font-variant-numeric:tabular-nums}
      .${ROOT}-historyRow[data-own="true"] .${ROOT}-bubble{background:color-mix(in srgb,var(--picker-accent) 23%,var(--dsw-alias-bg-layer-2));
        border-color:color-mix(in srgb,var(--picker-accent) 42%,transparent)}

      .${ROOT}-nav{display:flex;align-items:center;gap:8px;min-height:44px;box-sizing:border-box;
        padding:8px 20px 0;flex-wrap:wrap;flex:0 0 auto}
      .${ROOT}-tabs{display:inline-flex;gap:6px}
      .${ROOT}-tab{all:unset;box-sizing:border-box;display:inline-flex;align-items:center;min-height:30px;
        border:1px solid transparent;border-radius:9px;padding:4px 14px;cursor:pointer;
        background:var(--dsw-alias-bg-layer-2);
        color:var(--dsw-alias-label-secondary);font:13px/1.4 ${FONT};white-space:nowrap}
      .${ROOT}-tab:hover{color:var(--dsw-alias-label-primary)}
      .${ROOT}-tab[data-active="true"]{background:color-mix(in srgb,var(--picker-accent) 16%,var(--dsw-alias-bg-layer-2));
        border-color:color-mix(in srgb,var(--picker-accent) 45%,transparent);color:var(--dsw-alias-label-primary)}
      .${ROOT}-tab:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:-1px}

      .${ROOT}-back{all:unset;box-sizing:border-box;display:inline-flex;align-items:center;gap:5px;height:26px;
        padding:0 6px 0 4px;border-radius:7px;cursor:pointer;color:var(--dsw-alias-label-secondary);font:12px/1 ${FONT}}
      .${ROOT}-back:hover{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}
      .${ROOT}-chatHeading{flex:1;min-width:0;font-size:13px;font-weight:600;white-space:nowrap;overflow:hidden;
        text-overflow:ellipsis;color:var(--dsw-alias-label-primary)}
      .${ROOT}-searchScope{flex:1;min-width:0;font-size:12px;color:var(--dsw-alias-label-secondary);
        white-space:nowrap;overflow:hidden;text-overflow:ellipsis}

      .${ROOT}-filters{display:flex;align-items:center;gap:6px;flex-wrap:wrap;min-height:34px;box-sizing:border-box;
        padding:6px 20px 6px;color:var(--dsw-alias-label-tertiary);flex:0 0 auto}
      .${ROOT}-filterLabel{font-size:11.5px;white-space:nowrap}
      .${ROOT}-chip{all:unset;box-sizing:border-box;height:24px;padding:0 9px;display:inline-flex;align-items:center;
        border:1px solid var(--dsw-alias-border-l2);border-radius:999px;cursor:pointer;white-space:nowrap;
        color:var(--dsw-alias-label-secondary);font:11.5px/1 ${FONT}}
      .${ROOT}-chip:hover{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}
      .${ROOT}-chip[data-active="true"]{background:var(--dsw-alias-interactive-bg-active);border-color:var(--dsw-alias-border-selected);
        color:var(--dsw-alias-label-primary)}
      .${ROOT}-chip:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:1px}
      .${ROOT}-select{box-sizing:border-box;height:26px;max-width:100%;padding:0 4px;border-radius:7px;
        border:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-primary);
        font:11.5px/1.3 ${FONT}}
      .${ROOT}-dateInput{box-sizing:border-box;height:26px;max-width:132px;padding:0 5px;border-radius:7px;
        border:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-primary);
        font:11.5px/1.3 ${FONT}}
      .${ROOT}-chatFilter{all:unset;box-sizing:border-box;flex:1;min-width:120px;height:26px;padding:0 8px;
        border:1px solid var(--dsw-alias-border-l2);border-radius:7px;color:var(--dsw-alias-label-primary);
        font:11.5px/1.3 ${FONT};background:var(--dsw-alias-bg-base)}
      .${ROOT}-chatFilter::placeholder{color:var(--dsw-alias-label-tertiary)}

      .${ROOT}-list{flex:1;min-height:0;overflow:auto;padding:4px 8px 10px;overscroll-behavior:contain}
      .${ROOT}-row{all:unset;box-sizing:border-box;display:flex;align-items:flex-start;gap:9px;width:100%;
        padding:8px 8px;border-radius:10px;cursor:pointer;color:inherit;text-align:left}
      .${ROOT}-row:hover{background:var(--dsw-alias-interactive-bg-hover)}
      .${ROOT}-row:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:-2px}
      .${ROOT}-row[data-selected="true"]{background:var(--dsw-alias-interactive-bg-active)}
      .${ROOT}-chatRow[data-active="true"]{background:color-mix(in srgb,var(--picker-accent) 13%,transparent);
        box-shadow:inset 2px 0 0 var(--picker-accent)}
      .${ROOT}-check{flex:0 0 17px;box-sizing:border-box;display:inline-flex;align-items:center;justify-content:center;
        width:17px;height:17px;margin-top:1px;border:1px solid var(--dsw-alias-border-l4);border-radius:5px;
        color:var(--dsw-alias-label-primary-foreground);font-size:11px;line-height:1}
      .${ROOT}-row[data-selected="true"] .${ROOT}-check{background:var(--dsw-alias-button-primary-fill);
        border-color:var(--dsw-alias-button-primary-fill);color:var(--dsw-alias-label-primary-foreground)}
      .${ROOT}-rowMain{display:flex;flex:1;flex-direction:column;gap:2px;min-width:0}
      .${ROOT}-rowTop{display:flex;align-items:baseline;gap:6px;min-width:0}
      .${ROOT}-rowTitle{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;
        color:var(--dsw-alias-label-primary);font-size:13px;font-weight:600}
      .${ROOT}-rowTime{flex:0 0 auto;color:var(--dsw-alias-label-tertiary);font-size:10.5px;white-space:nowrap}
      .${ROOT}-rowSub{display:flex;align-items:baseline;gap:6px;min-width:0}
      .${ROOT}-rowSender{flex:0 1 auto;max-width:42%;min-width:0;overflow:hidden;text-overflow:ellipsis;
        white-space:nowrap;color:var(--dsw-alias-label-secondary);font-size:11.5px}
      .${ROOT}-snippet{flex:1;min-width:0;display:-webkit-box;overflow:hidden;color:var(--dsw-alias-label-secondary);font-size:12.5px;
        line-height:1.45;word-break:break-word;-webkit-box-orient:vertical;-webkit-line-clamp:2}
      .${ROOT}-hit{background:color-mix(in srgb,var(--dsw-alias-brand-primary) 18%,transparent);
        color:inherit;border-radius:3px;padding:0 1px;font-weight:600}

      .${ROOT}-chatRow{align-items:center}
      .${ROOT}-chatItem{display:flex;align-items:stretch;gap:1px;min-width:0}
      .${ROOT}-chatItem .${ROOT}-chatRow{flex:1;min-width:0}
      .${ROOT}-foldToggle{all:unset;box-sizing:border-box;flex:0 0 auto;display:inline-flex;align-items:center;
        justify-content:center;min-height:24px;padding:0 6px;border-radius:7px;cursor:pointer;white-space:nowrap;
        color:var(--dsw-alias-label-tertiary);font:10.5px/1.2 ${FONT}}
      .${ROOT}-foldToggle:hover{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}
      .${ROOT}-foldToggle:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:-1px}
      .${ROOT}-avatar{flex:0 0 28px;width:28px;height:28px;box-sizing:border-box;display:inline-flex;align-items:center;
        justify-content:center;border-radius:8px;background:var(--dsw-alias-bg-layer-2);
        color:var(--dsw-alias-label-secondary);font-size:12px;font-weight:600}
      .${ROOT}-badge{flex:0 0 auto;display:inline-flex;align-items:center;height:18px;padding:0 6px;border-radius:999px;
        background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-secondary);font-size:10px;white-space:nowrap}
      .${ROOT}-chevron{flex:0 0 auto;color:var(--dsw-alias-label-tertiary);font-size:16px;line-height:1}

      .${ROOT}-state{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:9px;
        min-height:170px;box-sizing:border-box;padding:30px 24px;text-align:center;
        color:var(--dsw-alias-label-tertiary);font-size:12.5px;line-height:1.6}
      .${ROOT}-stateError{color:var(--dsw-alias-state-error-primary)}
      .${ROOT}-retry{all:unset;box-sizing:border-box;display:inline-flex;align-items:center;height:28px;padding:0 12px;
        border:1px solid var(--dsw-alias-border-l2);border-radius:8px;cursor:pointer;
        color:var(--dsw-alias-label-primary);font:12px/1 ${FONT}}
      .${ROOT}-retry:hover{background:var(--dsw-alias-interactive-bg-hover)}
      .${ROOT}-more{all:unset;box-sizing:border-box;display:block;width:calc(100% - 16px);margin:4px 8px 0;padding:8px 0;
        border-radius:9px;text-align:center;color:var(--dsw-alias-label-secondary);cursor:pointer;
        font:12px/1.4 ${FONT}}
      .${ROOT}-more:hover{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}
      .${ROOT}-more:disabled{opacity:.55;cursor:default}
      .${ROOT}-foldedSection{margin:7px 8px 0;padding-top:6px;border-top:1px solid var(--dsw-alias-border-l1)}
      .${ROOT}-foldedHead{all:unset;box-sizing:border-box;display:flex;align-items:center;gap:5px;width:100%;
        padding:7px 4px;border-radius:8px;cursor:pointer;color:var(--dsw-alias-label-tertiary);
        font:11.5px/1.4 ${FONT}}
      .${ROOT}-foldedHead:hover{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}
      .${ROOT}-foldedHead:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:-1px}
      .${ROOT}-foldedChevron{width:11px;text-align:center;font-size:14px;line-height:1}
      .${ROOT}-foldedList{display:flex;flex-direction:column;gap:1px}
      .${ROOT}-foldedNote{padding:4px 4px 8px;color:var(--dsw-alias-label-tertiary);font-size:11.5px;line-height:1.45}
      .${ROOT}-inlineError{padding:5px 10px 8px;color:var(--dsw-alias-state-error-primary);font-size:11.5px}
      .${ROOT}-spinner{display:inline-block;width:14px;height:14px;border:2px solid var(--dsw-alias-border-l2);
        border-top-color:var(--dsw-alias-brand-primary);border-radius:50%;animation:${ROOT}-spin .8s linear infinite}
      @keyframes ${ROOT}-spin{to{transform:rotate(360deg)}}

      .${ROOT}-previewHead{flex:0 0 auto;padding:18px 22px 14px;border-bottom:1px solid var(--dsw-alias-border-l1)}
      .${ROOT}-previewTop{display:flex;align-items:flex-start;justify-content:space-between;gap:12px;flex-wrap:wrap}
      .${ROOT}-previewIdentity{display:flex;align-items:center;gap:10px;min-width:0;flex:1 1 190px}
      .${ROOT}-previewAvatar{flex:0 0 36px;width:36px;height:36px;box-sizing:border-box;display:inline-flex;align-items:center;
        justify-content:center;border-radius:50%;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-secondary);
        font-size:14px;font-weight:600}
      .${ROOT}-previewIdentityText{min-width:0}
      .${ROOT}-previewName{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;
        color:var(--dsw-alias-label-primary);font-size:16px;font-weight:600;line-height:1.35}
      .${ROOT}-previewMeta{margin-top:4px;color:var(--dsw-alias-label-tertiary);font-size:12px;
        line-height:1.5;word-break:break-word}
      .${ROOT}-modeSwitch{display:inline-flex;flex:0 0 auto;gap:2px;padding:2px;border-radius:9px;
        background:var(--dsw-alias-bg-layer-2)}
      .${ROOT}-modeTab{all:unset;box-sizing:border-box;display:inline-flex;align-items:center;min-height:25px;
        padding:3px 9px;border-radius:7px;cursor:pointer;color:var(--dsw-alias-label-secondary);
        font:11.5px/1.3 ${FONT};white-space:nowrap}
      .${ROOT}-modeTab:hover{color:var(--dsw-alias-label-primary)}
      .${ROOT}-modeTab[data-active="true"]{background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-primary);
        box-shadow:0 1px 2px var(--dsw-alias-bg-mask-2)}
      .${ROOT}-modeTab:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:1px}
      .${ROOT}-previewNote{margin-top:7px;color:var(--dsw-alias-state-error-primary);font-size:11.5px;line-height:1.4}
      .${ROOT}-previewBody{flex:1;min-height:0;overflow:auto;box-sizing:border-box;padding:16px 22px 20px;
        word-break:break-word;color:var(--dsw-alias-label-primary);
        font:14px/1.7 ${FONT};overscroll-behavior:contain}
      .${ROOT}-bubble{box-sizing:border-box;max-width:100%;padding:12px 14px;
        border:1px solid var(--dsw-alias-border-l2);border-radius:4px 14px 14px 14px;
        background:var(--dsw-alias-bg-layer-2);
        color:inherit;box-shadow:inset 0 1px 0 rgb(255 255 255 / .035)}
      .${ROOT}-originalText{white-space:pre-wrap;word-break:break-word;font-size:14px;line-height:1.7}
      .${ROOT}-originalText + .${ROOT}-originalText{margin-top:8px}
      .${ROOT}-mdHeading{margin:12px 0 4px;color:var(--dsw-alias-label-primary);font-weight:700;line-height:1.45;
        word-break:break-word}
      .${ROOT}-mdHeading:first-child{margin-top:0}
      .${ROOT}-mdHeading[data-level="1"]{font-size:18px}
      .${ROOT}-mdHeading[data-level="2"]{font-size:16px}
      .${ROOT}-mdHeading[data-level="3"]{font-size:15px}
      .${ROOT}-mdHeading[data-level="4"],.${ROOT}-mdHeading[data-level="5"],.${ROOT}-mdHeading[data-level="6"]{font-size:14px}
      .${ROOT}-mdList{margin:6px 0;padding-left:22px;color:inherit;font-size:14px;line-height:1.7}
      .${ROOT}-mdList .${ROOT}-mdList{margin:2px 0}
      .${ROOT}-mdListItem{padding-left:2px;word-break:break-word}
      .${ROOT}-mdListItem::marker{color:var(--dsw-alias-label-tertiary)}
      .${ROOT}-mdTask{display:inline-block;width:17px;margin-left:-18px;color:var(--picker-accent)}
      .${ROOT}-mdTaskItem{list-style:none}
      .${ROOT}-mdQuote{margin:8px 0;padding:2px 0 2px 12px;border-left:3px solid var(--picker-accent);
        color:var(--dsw-alias-label-secondary)}
      .${ROOT}-mdQuote>.${ROOT}-originalText{font-size:13.5px}
      .${ROOT}-mdRule{border:0;border-top:1px solid var(--dsw-alias-border-l2);margin:12px 0}
      .${ROOT}-mdTableWrap{margin:8px 0;overflow-x:auto;border:1px solid var(--dsw-alias-border-l2);border-radius:8px}
      .${ROOT}-mdTable{border-collapse:collapse;width:100%;font-size:12.5px;line-height:1.55}
      .${ROOT}-mdTable th,.${ROOT}-mdTable td{padding:6px 9px;border-bottom:1px solid var(--dsw-alias-border-l1);
        border-right:1px solid var(--dsw-alias-border-l1);text-align:left;vertical-align:top;word-break:break-word}
      .${ROOT}-mdTable th:last-child,.${ROOT}-mdTable td:last-child{border-right:0}
      .${ROOT}-mdTable tr:last-child td{border-bottom:0}
      .${ROOT}-mdTable th{background:var(--dsw-alias-bg-layer-3);color:var(--dsw-alias-label-primary);font-weight:600}
      .${ROOT}-inlineCode{padding:1px 4px;border-radius:4px;background:var(--dsw-alias-bg-base);
        font:12px/1.4 ${MONO}}
      .${ROOT}-link{color:var(--dsw-alias-link);text-decoration:underline;text-underline-offset:2px;word-break:break-all}
      .${ROOT}-codeBlock{box-sizing:border-box;margin:8px 0;padding:10px 12px;overflow:auto;border-radius:8px;
        border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-base);
        font:12.5px/1.55 ${MONO};white-space:pre;color:var(--dsw-alias-label-primary)}
      .${ROOT}-codeBlock code{font:inherit}
      .${ROOT}-cardPreview{box-sizing:border-box;overflow:hidden;border:1px solid var(--dsw-alias-border-l2);
        border-radius:12px;background:var(--dsw-alias-bg-base)}
      .${ROOT}-cardPreview[data-template="blue"]{--card-accent:#3370ff}
      .${ROOT}-cardPreview[data-template="wathet"]{--card-accent:#4e83fd}
      .${ROOT}-cardPreview[data-template="turquoise"]{--card-accent:#14c9c9}
      .${ROOT}-cardPreview[data-template="green"]{--card-accent:#34c724}
      .${ROOT}-cardPreview[data-template="yellow"]{--card-accent:#ffc60a}
      .${ROOT}-cardPreview[data-template="orange"]{--card-accent:#ff8800}
      .${ROOT}-cardPreview[data-template="red"]{--card-accent:#f54a45}
      .${ROOT}-cardPreview[data-template="carmine"]{--card-accent:#f54a64}
      .${ROOT}-cardPreview[data-template="violet"]{--card-accent:#7f3bf5}
      .${ROOT}-cardPreview[data-template="purple"]{--card-accent:#8c4fd9}
      .${ROOT}-cardPreview[data-template="indigo"]{--card-accent:#4a53d8}
      .${ROOT}-cardPreview[data-template="grey"]{--card-accent:#8f959e}
      .${ROOT}-cardPreview[data-template="default"]{--card-accent:var(--dsw-alias-border-l2)}
      .${ROOT}-cardHeader{padding:11px 14px;border-bottom:1px solid var(--dsw-alias-border-l1);
        color:var(--dsw-alias-label-primary);font-size:14px;font-weight:600;line-height:1.4;word-break:break-word}
      .${ROOT}-cardPreview[data-template] .${ROOT}-cardHeader{background:color-mix(in srgb,var(--card-accent) 16%,var(--dsw-alias-bg-layer-1));
        border-bottom-color:color-mix(in srgb,var(--card-accent) 36%,var(--dsw-alias-border-l1));
        box-shadow:inset 3px 0 0 var(--card-accent)}
      .${ROOT}-cardSubtitle{margin-top:3px;color:var(--dsw-alias-label-secondary);font-size:12px;font-weight:400;line-height:1.5}
      .${ROOT}-cardBody{padding:11px 14px}
      .${ROOT}-cardFields{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));column-gap:20px;
        row-gap:10px;margin-bottom:8px}
      .${ROOT}-cardField{min-width:0;overflow-wrap:anywhere}
      .${ROOT}-cardField[data-short="false"]{grid-column:1 / -1}
      .${ROOT}-mediaPreview{box-sizing:border-box;padding:14px;border:1px dashed var(--dsw-alias-border-l2);
        border-radius:12px;background:var(--dsw-alias-bg-layer-2)}
      .${ROOT}-mediaLabel{margin-bottom:7px;color:var(--dsw-alias-label-tertiary);font-size:11px;
        text-transform:uppercase;letter-spacing:.04em}
      .${ROOT}-imagePreview{display:inline-block;max-width:100%;margin-top:2px;overflow:hidden;border-radius:12px;
        border:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-2);
        color:inherit;text-decoration:none;line-height:0;cursor:zoom-in}
      .${ROOT}-imagePreview:hover{border-color:var(--dsw-alias-border-selected)}
      .${ROOT}-imagePreview:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:2px}
      .${ROOT}-messageImage{display:block;margin:8px 0}
      .${ROOT}-messageImage .${ROOT}-imagePreview{margin-top:0}
      .${ROOT}-image{display:block;width:auto;height:auto;max-width:100%;max-height:360px;object-fit:contain;
        background:var(--dsw-alias-bg-layer-2)}
      .${ROOT}-imageFallback{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-top:2px;padding:10px 12px;
        border:1px dashed var(--dsw-alias-border-l2);border-radius:10px;background:var(--dsw-alias-bg-layer-2);
        color:var(--dsw-alias-label-tertiary);font-size:12px;line-height:1.4}
      .${ROOT}-insertHint{margin-bottom:10px;color:var(--dsw-alias-label-tertiary);font-size:11.5px;line-height:1.45}
      .${ROOT}-insertText{margin:0;padding:12px 14px;overflow:auto;border:1px solid var(--dsw-alias-border-l1);
        border-radius:10px;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary);
        font:12.5px/1.6 ${MONO};white-space:pre-wrap;word-break:break-word}
      .${ROOT}-insertLoading{color:var(--dsw-alias-label-tertiary);font-size:13px}
      .${ROOT}-previewPlaceholder{flex:1;display:flex;align-items:center;justify-content:center;padding:24px;
        text-align:center;color:var(--dsw-alias-label-tertiary);font-size:13px;line-height:1.6}
      .${ROOT}-previewLoading{padding:0 22px 8px;color:var(--dsw-alias-label-tertiary);font-size:12px;
        display:flex;align-items:center;gap:7px}
      .${ROOT}-messageId{margin-top:7px;font:11px/1.45 ${MONO};color:var(--dsw-alias-label-tertiary);
        overflow-wrap:anywhere}

      .${ROOT}-foot{display:flex;align-items:center;gap:9px;flex:0 0 auto;padding:14px 20px;
        border-top:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-base)}
      .${ROOT}-footText{flex:1;min-width:150px;color:var(--dsw-alias-label-tertiary);font-size:12px;line-height:1.45}
      .${ROOT}-footError{color:var(--dsw-alias-state-error-primary)}
      .${ROOT}-btn{all:unset;box-sizing:border-box;display:inline-flex;align-items:center;justify-content:center;
        height:34px;padding:0 14px;border:1px solid var(--dsw-alias-border-l2);border-radius:9px;cursor:pointer;
        color:var(--dsw-alias-label-primary);font:13px/1 ${FONT};white-space:nowrap}
      .${ROOT}-btn:hover{background:var(--dsw-alias-interactive-bg-hover)}
      .${ROOT}-btn:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:1px}
      .${ROOT}-btn[data-kind="primary"]{background:var(--dsw-alias-button-primary-fill);
        border-color:transparent;color:var(--dsw-alias-label-primary-foreground)}
      .${ROOT}-btn[data-kind="primary"]:hover{background:var(--dsw-alias-button-primary-hover)}
      .${ROOT}-btn:disabled{opacity:.45;cursor:default}
      .${ROOT}-btn:disabled:hover{background:var(--dsw-alias-button-primary-fill)}
      .${ROOT}-btn[data-kind="ghost"]:disabled:hover{background:transparent}

      @media (max-width:640px){
        .${ROOT}-scrim{padding:10px}
        .${ROOT}-dialog{height:calc(100vh - 20px);max-width:none;min-height:0}
        .${ROOT}-body{grid-template-columns:minmax(0,1fr);grid-template-rows:minmax(0,1fr) minmax(160px,42%)}
        .${ROOT}-right{border-left:0;border-top:1px solid var(--dsw-alias-border-l1)}
        .${ROOT}-searchRow{padding:12px 14px 4px}
        .${ROOT}-nav,.${ROOT}-filters{padding-left:12px;padding-right:12px}
        .${ROOT}-foot{padding:10px 14px}
      }
      @media (prefers-reduced-motion:reduce){
        .${ROOT}-spinner{animation:none}
      }
    `;

    function makeEmptyList() {
      return {
        key: '',
        items: [],
        loading: false,
        loadingMore: false,
        error: '',
        hasMore: false,
        nextPageToken: null,
        range: null,
      };
    }

    function makeEmptyChats() {
      return {
        key: '', items: [], loading: false, loadingMore: false, error: '',
        hasMore: false, nextPageToken: null,
      };
    }

    function appendUnique(previous, next) {
      const seen = new Set(previous.map((item) => item.messageId));
      const result = previous.slice();
      for (const item of next) {
        if (!seen.has(item.messageId)) {
          seen.add(item.messageId);
          result.push(item);
        }
      }
      return result;
    }

    function appendUniqueChats(previous, next) {
      const seen = new Set(previous.map((chat) => chat.chatId));
      const result = previous.slice();
      for (const chat of next) {
        if (!chat || !chat.chatId || seen.has(chat.chatId)) continue;
        seen.add(chat.chatId);
        result.push(chat);
      }
      return result;
    }

    function normalizeFoldedChat(value) {
      if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
      const chatId = typeof value.chatId === 'string' ? value.chatId.trim() : '';
      if (!/^oc_[A-Za-z0-9_-]+$/u.test(chatId)) return undefined;
      const rawName = typeof value.name === 'string'
        ? value.name.replace(/\s+/gu, ' ').trim()
        : '';
      const foldedAt = Number.isFinite(value.foldedAt) && value.foldedAt > 0 ? value.foldedAt : 0;
      return {
        chatId,
        name: Array.from(rawName).slice(0, 200).join(''),
        kind: value.kind === 'p2p' ? 'p2p' : 'group',
        external: value.external === true,
        foldedAt,
      };
    }

    function loadFoldedChats() {
      try {
        const raw = window.localStorage.getItem(FOLDED_STORE_KEY);
        if (!raw) return [];
        const parsed = JSON.parse(raw);
        if (!Array.isArray(parsed)) return [];
        const seen = new Set();
        const result = [];
        for (const value of parsed) {
          const chat = normalizeFoldedChat(value);
          if (!chat || seen.has(chat.chatId)) continue;
          seen.add(chat.chatId);
          result.push(chat);
          if (result.length >= MAX_FOLDED_CHATS) break;
        }
        return result.sort((left, right) => right.foldedAt - left.foldedAt);
      } catch {
        return [];
      }
    }

    function saveFoldedChats(chats) {
      try {
        window.localStorage.setItem(FOLDED_STORE_KEY, JSON.stringify(chats));
      } catch {
        // Local persistence is best-effort; folding still works for this session.
      }
    }

    const EMPTY_UNREAD = { count: 0, messageIds: [], latestTimeMs: 0, latestSenderName: '' };
    let sharedUnread = EMPTY_UNREAD;
    let sharedLastPollAt = 0;
    let sharedViewerId = '';

    function loadLastSeenMs() {
      try {
        const raw = window.localStorage.getItem(LAST_SEEN_STORE_KEY);
        const parsed = Number(raw);
        if (Number.isFinite(parsed) && parsed > 0) return parsed;
      } catch {}
      const now = Date.now();
      saveLastSeenMs(now);
      return now;
    }

    function saveLastSeenMs(ms) {
      try {
        if (Number.isFinite(ms) && ms > 0) {
          window.localStorage.setItem(LAST_SEEN_STORE_KEY, String(Math.floor(ms)));
        }
      } catch {}
    }

    function parseTimeMs(value) {
      if (typeof value === 'number' && Number.isFinite(value)) {
        return value > 1e12 ? value : value * 1000;
      }
      const raw = typeof value === 'string' ? value.trim() : '';
      if (!raw) return Number.NaN;
      if (/^\d{10,13}$/u.test(raw)) {
        const num = Number(raw);
        return raw.length <= 10 ? num * 1000 : num;
      }
      const parsed = Date.parse(raw);
      return Number.isFinite(parsed) ? parsed : Number.NaN;
    }

    function loadSeenIds() {
      try {
        const raw = window.localStorage.getItem(SEEN_IDS_STORE_KEY);
        if (!raw) return [];
        const parsed = JSON.parse(raw);
        if (!Array.isArray(parsed)) return [];
        return parsed.filter((id) => typeof id === 'string' && id).slice(-MAX_SEEN_IDS);
      } catch {
        return [];
      }
    }

    function saveSeenIds(ids) {
      try {
        const unique = [...new Set(ids)].slice(-MAX_SEEN_IDS);
        window.localStorage.setItem(SEEN_IDS_STORE_KEY, JSON.stringify(unique));
      } catch {}
    }

    function summarizeUnread(items, { lastSeenMs, viewerUserId, foldedIdSet, seenIdSet }) {
      const seen = new Set();
      const messageIds = [];
      let count = 0;
      let latestTimeMs = 0;
      let latestSenderName = '';
      for (const item of Array.isArray(items) ? items : []) {
        if (!item || item.deleted === true) continue;
        const messageId = typeof item.messageId === 'string' ? item.messageId.trim() : '';
        if (!messageId || seen.has(messageId) || seenIdSet.has(messageId)) continue;
        seen.add(messageId);
        if (item.chatId && foldedIdSet.has(item.chatId)) continue;
        if (viewerUserId && item.senderId && item.senderId === viewerUserId) continue;
        const ts = parseTimeMs(item.time);
        if (!Number.isFinite(ts) || ts < lastSeenMs - 60_000) continue;
        count += 1;
        messageIds.push(messageId);
        if (ts >= latestTimeMs) {
          latestTimeMs = ts;
          latestSenderName = typeof item.senderName === 'string' ? item.senderName.trim() : '';
        }
      }
      return { count, messageIds, latestTimeMs, latestSenderName };
    }

    function hoursAgo(hours) {
      const end = new Date();
      const start = new Date(end.getTime() - hours * 60 * 60 * 1000);
      return { start: start.toISOString(), end: end.toISOString() };
    }

    function rangeHours(value) {
      if (value === '7d') return 7 * 24;
      if (value === '24h') return 24;
      return 1;
    }

    function dateBoundIso(value, endOfDay) {
      if (!value) return undefined;
      const match = /^(\d{4})-(\d{2})-(\d{2})$/u.exec(value);
      if (!match) return undefined;
      const date = new Date(
        Number(match[1]), Number(match[2]) - 1, Number(match[3]),
        endOfDay ? 23 : 0, endOfDay ? 59 : 0, endOfDay ? 59 : 0, endOfDay ? 999 : 0,
      );
      return Number.isNaN(date.getTime()) ? undefined : date.toISOString();
    }

    /** The minute in which a message was created, as an upper inclusive bound. */
    function minuteEndIso(value) {
      const match = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})/u.exec(String(value || ''));
      if (!match) return null;
      const date = new Date(
        Number(match[1]), Number(match[2]) - 1, Number(match[3]),
        Number(match[4]), Number(match[5]), 0, 0,
      );
      if (Number.isNaN(date.getTime())) return null;
      return new Date(date.getTime() + 60_000 - 1).toISOString();
    }

    function shortTime(value) {
      const match = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}:\d{2})/u.exec(String(value || ''));
      return match ? `${match[2]}-${match[3]} ${match[4]}` : String(value || '');
    }

    function initialOf(name) {
      const trimmed = String(name || '').trim();
      return trimmed ? Array.from(trimmed)[0] : '?';
    }

    function senderHue(name) {
      let hash = 0;
      for (const character of String(name || '')) {
        hash = (Math.imul(hash, 31) + character.codePointAt(0)) >>> 0;
      }
      return hash % 360;
    }

    function errorMessage(error) {
      if (error && typeof error.message === 'string' && error.message) return error.message;
      return String(error);
    }

    function formatByteSize(bytes) {
      if (!Number.isFinite(bytes) || bytes < 1024) return `${bytes || 0} B`;
      if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
      return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
    }

    async function callApi(payload, signal) {
      let response;
      try {
        response = await fetch(API_PATH, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(payload),
          signal,
        });
      } catch (error) {
        if (signal && signal.aborted) throw error;
        throw new Error(`无法连接本机 DSH：${errorMessage(error)}`);
      }
      let envelope = null;
      try {
        envelope = await response.json();
      } catch {
        // handled below with the HTTP status
      }
      if (!response.ok || !envelope || envelope.ok !== true) {
        const detail = envelope && envelope.error && envelope.error.message;
        throw new Error(detail || `读取飞书消息失败（HTTP ${response.status}）`);
      }
      return envelope.data;
    }

    function ChatGlyph({ size = 14 }) {
      return h('svg', {
        width: size, height: size, viewBox: '0 0 16 16', fill: 'none',
        stroke: 'currentColor', strokeWidth: 1.3, strokeLinecap: 'round', strokeLinejoin: 'round',
        'aria-hidden': 'true',
      },
      h('path', { d: 'M2.5 3.6h11v7.1H8L4.2 13v-2.3H2.5z' }),
      h('path', { d: 'M5.2 6.2h5.6M5.2 8.2h3.7' }));
    }

    function SearchGlyph({ size = 14 }) {
      return h('svg', {
        width: size, height: size, viewBox: '0 0 16 16', fill: 'none',
        stroke: 'currentColor', strokeWidth: 1.3, strokeLinecap: 'round', 'aria-hidden': 'true',
      },
      h('circle', { cx: 7, cy: 7, r: 4.1 }),
      h('path', { d: 'm10.2 10.2 3.3 3.3' }));
    }

    function CloseGlyph({ size = 14 }) {
      return h('svg', {
        width: size, height: size, viewBox: '0 0 16 16', fill: 'none',
        stroke: 'currentColor', strokeWidth: 1.5, strokeLinecap: 'round', 'aria-hidden': 'true',
      }, h('path', { d: 'm3.5 3.5 9 9m0-9-9 9' }));
    }

    function BackGlyph({ size = 13 }) {
      return h('svg', {
        width: size, height: size, viewBox: '0 0 16 16', fill: 'none',
        stroke: 'currentColor', strokeWidth: 1.5, strokeLinecap: 'round', strokeLinejoin: 'round',
        'aria-hidden': 'true',
      }, h('path', { d: 'M9.5 3.5 5 8l4.5 4.5' }));
    }

    function decodeHtmlEntities(value) {
      return String(value || '')
        .replace(/&nbsp;/giu, ' ')
        .replace(/&lt;/giu, '<')
        .replace(/&gt;/giu, '>')
        .replace(/&quot;/giu, '"')
        .replace(/&#39;/gu, "'")
        .replace(/&amp;/giu, '&');
    }

    /** Turn common lark-cli HTML-ish text into readable text (preview only). */
    function displayMarkup(value) {
      let result = String(value || '');
      result = result.replace(/<br\s*\/?>/giu, '\n');
      result = result.replace(/<\/p>\s*<p\b[^>]*>/giu, '\n\n');
      result = result.replace(/<\/p>/giu, '\n');
      result = result.replace(/<at\b[^>]*>([\s\S]*?)<\/at>/giu, '$1');
      result = result.replace(/<[^>]*>/gu, '');
      return decodeHtmlEntities(result);
    }

    function findCardOpeningTag(content) {
      const start = content.search(/<card\b/iu);
      if (start === -1) return undefined;
      let quote = '';
      for (let index = start + 5; index < content.length; index += 1) {
        const char = content[index];
        if (quote) {
          if (char === quote) quote = '';
        } else if (char === '"' || char === "'") {
          quote = char;
        } else if (char === '>') {
          return {
            start,
            end: index + 1,
            attributes: content.slice(start + 5, index),
          };
        }
      }
      return undefined;
    }

    function parseCardContent(value) {
      const content = String(value || '');
      const opening = findCardOpeningTag(content);
      if (!opening) return undefined;
      const title = /(?:^|\s)title=(?:"([^"]*)"|'([^']*)')/iu.exec(opening.attributes);
      if (!title) return undefined;
      const subtitle = /(?:^|\s)subtitle=(?:"([^"]*)"|'([^']*)')/iu.exec(opening.attributes);
      const body = content.slice(opening.end).replace(/<\/card\s*>\s*$/iu, '').trim();
      return {
        title: decodeHtmlEntities(title[1] || title[2] || ''),
        subtitle: decodeHtmlEntities(subtitle ? (subtitle[1] || subtitle[2] || '') : ''),
        body,
      };
    }

    function inlineMarkdownNodes(value, base) {
      const source = String(value || '');
      const out = [];
      let last = 0;
      let seq = 0;
      const pattern = /(`+)([^`\n]+?)\1|\*\*([^*\n]+?)\*\*|__([^_\n]+?)__|~~([^~\n]+?)~~|\*([^*\n]+?)\*|\[([^\]\n]+)\]\((https?:\/\/[^)\s]+)\)|https?:\/\/[^\s<>"']+/gu;
      for (const match of source.matchAll(pattern)) {
        if (match.index > last) out.push(source.slice(last, match.index));
        if (match[1] !== undefined) {
          out.push(h('code', { key: `${base}-ic${seq++}`, className: `${ROOT}-inlineCode` }, match[2]));
        } else if (match[3] !== undefined || match[4] !== undefined) {
          const content = match[3] !== undefined ? match[3] : match[4];
          const id = seq++;
          out.push(h('strong', { key: `${base}-sb${id}` }, inlineMarkdownNodes(content, `${base}-sb${id}`)));
        } else if (match[5] !== undefined) {
          const id = seq++;
          out.push(h('del', { key: `${base}-del${id}` }, inlineMarkdownNodes(match[5], `${base}-del${id}`)));
        } else if (match[6] !== undefined) {
          const id = seq++;
          out.push(h('em', { key: `${base}-em${id}` }, inlineMarkdownNodes(match[6], `${base}-em${id}`)));
        } else if (match[7] !== undefined) {
          const id = seq++;
          out.push(h('a', {
            key: `${base}-lk${id}`,
            className: `${ROOT}-link`,
            href: match[8],
            target: '_blank',
            rel: 'noreferrer noopener',
          }, inlineMarkdownNodes(match[7], `${base}-lk${id}`)));
        } else {
          let url = match[0];
          let trailing = '';
          const tail = /[.,;:!?，。；：、）)\]]+$/u.exec(url);
          if (tail) {
            trailing = tail[0];
            url = url.slice(0, -trailing.length);
          }
          out.push(h('a', {
            key: `${base}-lk${seq++}`,
            className: `${ROOT}-link`,
            href: url,
            target: '_blank',
            rel: 'noreferrer noopener',
          }, url));
          if (trailing) out.push(trailing);
        }
        last = match.index + match[0].length;
      }
      if (last < source.length) out.push(source.slice(last));
      return out;
    }

    function tableRowCells(row) {
      let text = row.trim();
      if (text.startsWith('|')) text = text.slice(1);
      if (text.endsWith('|')) text = text.slice(0, -1);
      return text.split('|').map((cell) => cell.trim());
    }

    function isTableDivider(row) {
      if (!row.includes('-') || !row.includes('|')) return false;
      return tableRowCells(row).every((cell) => /^:?-{3,}:?$/u.test(cell.replace(/\s+/gu, '')));
    }

    /** Render the markdown that Feishu post/card content carries. */
    function markdownBlocks(value, base) {
      const lines = String(value || '').replace(/\r\n?/gu, '\n').split('\n');
      const blocks = [];
      let seq = 0;
      let i = 0;
      const listPattern = /^[ \t]*([-*+]|\d+[.)])[ \t]+(.*)$/u;
      const rulePattern = /^ {0,3}([-*_])(?:[ \t]*\1){2,}[ \t]*$/u;
      const headingPattern = /^ {0,3}(#{1,6})[ \t]+(.*?)[ \t]*#*[ \t]*$/u;
      const quotePattern = /^ {0,3}>/u;
      const isBlockStart = (index) => {
        if (index >= lines.length) return false;
        const candidate = lines[index];
        if (headingPattern.test(candidate) || rulePattern.test(candidate)) return true;
        if (quotePattern.test(candidate) || listPattern.test(candidate)) return true;
        return candidate.includes('|') && index + 1 < lines.length && isTableDivider(lines[index + 1]);
      };
      while (i < lines.length) {
        const line = lines[i];
        if (!line.trim()) { i += 1; continue; }
        const heading = headingPattern.exec(line);
        if (heading) {
          const id = seq++;
          blocks.push(h('div', {
            key: `${base}-h${id}`,
            className: `${ROOT}-mdHeading`,
            'data-level': String(heading[1].length),
          }, inlineMarkdownNodes(heading[2], `${base}-h${id}`)));
          i += 1;
          continue;
        }
        if (rulePattern.test(line)) {
          blocks.push(h('hr', { key: `${base}-rule${seq++}`, className: `${ROOT}-mdRule` }));
          i += 1;
          continue;
        }
        if (quotePattern.test(line)) {
          const quoted = [];
          while (i < lines.length && quotePattern.test(lines[i])) {
            quoted.push(lines[i].replace(/^ {0,3}> ?/u, ''));
            i += 1;
          }
          const id = seq++;
          blocks.push(h('blockquote', { key: `${base}-q${id}`, className: `${ROOT}-mdQuote` },
            markdownBlocks(quoted.join('\n'), `${base}-q${id}`)));
          continue;
        }
        if (line.includes('|') && i + 1 < lines.length && isTableDivider(lines[i + 1])) {
          const header = tableRowCells(line);
          const rows = [];
          let j = i + 2;
          while (j < lines.length && lines[j].trim() && lines[j].includes('|')) {
            rows.push(tableRowCells(lines[j]));
            j += 1;
          }
          i = j;
          const id = seq++;
          blocks.push(h('div', { key: `${base}-table${id}`, className: `${ROOT}-mdTableWrap` },
            h('table', { className: `${ROOT}-mdTable` },
              h('thead', null, h('tr', null, header.map((cell, column) => h('th', { key: column },
                inlineMarkdownNodes(cell, `${base}-th${id}-${column}`))))),
              h('tbody', null, rows.map((cells, rowIndex) => h('tr', { key: rowIndex },
                header.map((_, column) => h('td', { key: column },
                  inlineMarkdownNodes(cells[column] || '', `${base}-td${id}-${rowIndex}-${column}`)))))))));
          continue;
        }
        const item = listPattern.exec(line);
        if (item) {
          const ordered = /^\d/u.test(item[1]);
          const entries = [];
          let j = i;
          while (j < lines.length) {
            const nextItem = listPattern.exec(lines[j]);
            if (nextItem) {
              entries.push(nextItem[2]);
              j += 1;
              continue;
            }
            if (!lines[j].trim()) {
              let lookahead = j + 1;
              while (lookahead < lines.length && !lines[lookahead].trim()) lookahead += 1;
              if (lookahead < lines.length && listPattern.test(lines[lookahead])) {
                j = lookahead;
                continue;
              }
              break;
            }
            if (entries.length > 0 && /^[ \t]+/u.test(lines[j])) {
              entries[entries.length - 1] += `\n${lines[j].trim()}`;
              j += 1;
              continue;
            }
            break;
          }
          i = j;
          const id = seq++;
          const children = entries.map((entry, index) => {
            const task = /^\[([ xX])\][ \t]+(.*)$/u.exec(entry);
            const text = task ? task[2] : entry;
            return h('li', {
              key: `${base}-li${id}-${index}`,
              className: `${ROOT}-mdListItem${task ? ` ${ROOT}-mdTaskItem` : ''}`,
            },
              task
                ? h('span', { className: `${ROOT}-mdTask`, 'aria-hidden': 'true' },
                  task[1].toLowerCase() === 'x' ? '☑' : '☐')
                : null,
              inlineMarkdownNodes(text, `${base}-li${id}-${index}`));
          });
          blocks.push(h(ordered ? 'ol' : 'ul', { key: `${base}-list${id}`, className: `${ROOT}-mdList` }, children));
          continue;
        }
        let end = i + 1;
        while (end < lines.length && lines[end].trim() && !isBlockStart(end)) end += 1;
        const id = seq++;
        blocks.push(h('div', { key: `${base}-p${id}`, className: `${ROOT}-originalText` },
          inlineMarkdownNodes(lines.slice(i, end).join('\n'), `${base}-p${id}`)));
        i = end;
      }
      return blocks;
    }

    /** Original-style rendering: markdown blocks, code fences, links and inline formatting. */
    function richTextNodes(value, base) {
      const source = String(value || '').replace(/\r\n?/gu, '\n');
      const lines = source.split('\n');
      const out = [];
      let textLines = [];
      let part = 0;
      let i = 0;
      const flushText = () => {
        if (textLines.length === 0) return;
        const rendered = displayMarkup(textLines.join('\n'));
        const blocks = markdownBlocks(rendered, `${base}-part${part++}`);
        for (const block of blocks) out.push(block);
        textLines = [];
      };
      while (i < lines.length) {
        const opening = /^ {0,3}(`{3,}|~{3,})(.*)$/u.exec(lines[i]);
        if (!opening) {
          textLines.push(lines[i]);
          i += 1;
          continue;
        }
        const marker = opening[1];
        const fenceChar = marker.charAt(0) === '`' ? '`' : '~';
        const closing = new RegExp(`^ {0,3}${fenceChar}{${marker.length},}[ \\t]*$`, 'u');
        let j = i + 1;
        while (j < lines.length && !closing.test(lines[j])) j += 1;
        flushText();
        const codeKey = `${base}-code${part++}`;
        out.push(h('pre', { key: codeKey, className: `${ROOT}-codeBlock` },
          h('code', null, lines.slice(i + 1, j).join('\n'))));
        i = j < lines.length ? j + 1 : j;
      }
      flushText();
      return out;
    }

    function MessageImagePreview({ message, imageKey, t, eager = false }) {
      const [attempt, setAttempt] = useState(0);
      const [failed, setFailed] = useState(false);
      const query = new URLSearchParams({ messageId: message.messageId });
      if (imageKey) query.set('imageKey', imageKey);
      if (attempt) query.set('attempt', String(attempt));
      const src = `${IMAGE_PATH}?${query.toString()}`;

      if (failed) {
        return h('div', { className: `${ROOT}-imageFallback`, role: 'status' },
          h('span', null, t('imageLoadFailed')),
          h('button', {
            type: 'button',
            className: `${ROOT}-chip`,
            onClick: () => {
              setFailed(false);
              setAttempt((value) => value + 1);
            },
          }, t('retry')));
      }
      return h('a', {
        className: `${ROOT}-imagePreview`,
        href: src,
        target: '_blank',
        rel: 'noreferrer noopener',
        title: t('imageOpen'),
        'aria-label': t('imageOpen'),
      }, h('img', {
        className: `${ROOT}-image`,
        src,
        alt: t('imageAlt'),
        loading: eager ? 'eager' : 'lazy',
        decoding: 'async',
        onError: () => setFailed(true),
      }));
    }

    function messageImageSpecs(message) {
      let keys = Array.isArray(message.imageKeys) ? message.imageKeys.slice() : [];
      if (keys.length === 0 && message.msgType === 'image') keys = [undefined];
      if (keys.length === 0) {
        for (const match of String(message.content || '').matchAll(/!\[[^\]\n]*\]\(\s*(img_[A-Za-z0-9_-]+)\s*\)/gu)) {
          keys.push(match[1]);
        }
      }
      return keys.map((imageKey, index) => ({
        message,
        imageKey,
        imageNumber: index + 1,
        imageCount: keys.length,
      }));
    }

    function splitMessageImages(value) {
      const source = String(value || '');
      const parts = [];
      let last = 0;
      for (const match of source.matchAll(/!\[[^\]\n]*\]\(\s*(img_[A-Za-z0-9_-]+)\s*\)/gu)) {
        if (match.index > last) parts.push({ type: 'text', value: source.slice(last, match.index) });
        parts.push({ type: 'image', key: match[1] });
        last = match.index + match[0].length;
      }
      if (last < source.length) parts.push({ type: 'text', value: source.slice(last) });
      return parts;
    }

    function mixedMessageNodes(message, t) {
      const nodes = [];
      let textIndex = 0;
      let imageIndex = 0;
      for (const part of splitMessageImages(message.content)) {
        if (part.type === 'text') {
          nodes.push(...richTextNodes(part.value, `${message.messageId}-mixed-${textIndex++}`));
        } else {
          nodes.push(h('div', {
            key: `${message.messageId}-image-${imageIndex++}`,
            className: `${ROOT}-messageImage`,
          }, h(MessageImagePreview, { message, imageKey: part.key, t, eager: true })));
        }
      }
      return nodes;
    }

    function FeishuMessagePicker(props) {
      const t = props.t;
      const inputActions = props.inputActions;
      const conversation = props.conversation;
      const sessionId = props.sessionId;
      const subagent = typeof props.useSession === 'function'
        ? props.useSession((state) => state.subagent)
        : undefined;
      const imageLimits = typeof props.useProjection === 'function'
        ? props.useProjection('imageLimits')
        : undefined;
      const uploadDenied = typeof props.useAccess === 'function'
        && props.useAccess('fileUploads/upload') === false;
      const Portal = typeof props.useDocumentPortal === 'function' ? props.useDocumentPortal() : null;
      const draftText = props.useInput((state) => state.draft);
      const attachmentIds = props.useInput((state) => state.attachmentIds);
      const buttonRef = useRef(null);
      const dialogRef = useRef(null);
      const searchRef = useRef(null);
      const detailCache = useRef(new Map());
      const sessionRef = useRef(0);
      const focusedScrollRef = useRef(null);
      const focusLoadsRef = useRef(0);
      const historyScrollRef = useRef(null);
      const lastAutoScrollRef = useRef('');
      const messageImageCountsRef = useRef(new Map());

      const [open, setOpen] = useState(false);
      const [epoch, setEpoch] = useState(0);
      const [tab, setTab] = useState('chats');
      const [query, setQuery] = useState('');
      const [recentRange, setRecentRange] = useState('1h');
      const [searchRange, setSearchRange] = useState('all');
      const [recentState, setRecentState] = useState(makeEmptyList);
      const [chatState, setChatState] = useState(makeEmptyChats);
      const [chatFilter, setChatFilter] = useState('');
      const [foldedChats, setFoldedChats] = useState(loadFoldedChats);
      const [foldedExpanded, setFoldedExpanded] = useState(false);
      const [activeChat, setActiveChat] = useState(null);
      const [focusMessageId, setFocusMessageId] = useState(null);
      const [focusEnd, setFocusEnd] = useState(null);
      const [focusMissing, setFocusMissing] = useState(false);
      const [chatDateFrom, setChatDateFrom] = useState('');
      const [chatDateTo, setChatDateTo] = useState('');
      const [viewer, setViewer] = useState(null);
      const [messageState, setMessageState] = useState(makeEmptyList);
      const [searchState, setSearchState] = useState(makeEmptyList);
      const [selectedIds, setSelectedIds] = useState([]);
      const [detailId, setDetailId] = useState(null);
      const [detailState, setDetailState] = useState(null);
      const [previewMode, setPreviewMode] = useState('original');
      const [insertPreview, setInsertPreview] = useState({ key: '', text: '', loading: false, error: '' });
      const [inserting, setInserting] = useState(false);
      const [insertError, setInsertError] = useState('');
      const [limitNotice, setLimitNotice] = useState('');
      const [unread, setUnread] = useState(() => sharedUnread);
      const lastSeenMsRef = useRef(loadLastSeenMs());
      const seenIdsRef = useRef(new Set(loadSeenIds()));
      const viewerIdRef = useRef(sharedViewerId);
      const foldedChatsRef = useRef(foldedChats);
      foldedChatsRef.current = foldedChats;
      if (viewer && viewer.userId) {
        viewerIdRef.current = viewer.userId;
        sharedViewerId = viewer.userId;
      }
      const [reloadTick, setReloadTick] = useState(0);

      const trimmedQuery = query.trim();
      const searchActive = trimmedQuery !== '';
      const chatQuery = chatFilter.trim();
      const selectedKey = selectedIds.join(',');
      const showingChatList = !searchActive && !activeChat && tab === 'chats';
      const foldedIdSet = new Set(foldedChats.map((chat) => chat.chatId));
      const recentKey = `recent|${epoch}|${recentRange}`;
      const chatKey = chatQuery ? `chat-search|${epoch}|${chatQuery}` : `chats|${epoch}`;
      const messageKey = activeChat
        ? `list|${epoch}|${activeChat.chatId}|${chatDateFrom}|${chatDateTo}|${focusEnd || ''}`
        : '';
      const searchKey = searchActive
        ? `search|${epoch}|${trimmedQuery}|${searchRange}`
        : '';

      useEffect(() => {
        saveFoldedChats(foldedChats);
      }, [foldedChats]);

      useEffect(() => {
        if (chatState.items.length === 0) return;
        const freshById = new Map(chatState.items.map((chat) => [chat.chatId, chat]));
        setFoldedChats((previous) => {
          let changed = false;
          const next = previous.map((entry) => {
            const fresh = freshById.get(entry.chatId);
            if (!fresh) return entry;
            const name = fresh.name || entry.name;
            const kind = fresh.kind === 'p2p' ? 'p2p' : 'group';
            const external = fresh.external === true;
            if (name === entry.name && kind === entry.kind && external === entry.external) return entry;
            changed = true;
            return { ...entry, name, kind, external };
          });
          return changed ? next : previous;
        });
      }, [chatState.items]);

      function resetForOpen() {
        sessionRef.current += 1;
        setEpoch(sessionRef.current);
        setTab('chats');
        setQuery('');
        setRecentRange('1h');
        setSearchRange('all');
        setRecentState(makeEmptyList());
        setChatState(makeEmptyChats());
        setChatFilter('');
        setFoldedExpanded(false);
        setActiveChat(null);
        setFocusMessageId(null);
        setFocusEnd(null);
        setFocusMissing(false);
        lastAutoScrollRef.current = '';
        setChatDateFrom('');
        setChatDateTo('');
        setMessageState(makeEmptyList());
        setSearchState(makeEmptyList());
        setSelectedIds([]);
        setDetailId(null);
        setDetailState(null);
        setPreviewMode('original');
        setInsertPreview({ key: '', text: '', loading: false, error: '' });
        setInsertError('');
        setLimitNotice('');
      }

      function markUnreadSeen() {
        const nextSeen = Math.max(Date.now(), unread.latestTimeMs || 0);
        lastSeenMsRef.current = nextSeen;
        saveLastSeenMs(nextSeen);
        if (Array.isArray(unread.messageIds) && unread.messageIds.length > 0) {
          for (const id of unread.messageIds) seenIdsRef.current.add(id);
          saveSeenIds([...seenIdsRef.current]);
        }
        sharedUnread = EMPTY_UNREAD;
        setUnread(EMPTY_UNREAD);
      }

      function openPicker() {
        markUnreadSeen();
        resetForOpen();
        setOpen(true);
      }

      useEffect(() => {
        if (open) return undefined;
        let disposed = false;
        let activeController = null;
        let nextTimer = null;
        let consecutiveErrors = 0;

        function clearTimer() {
          if (nextTimer !== null) {
            window.clearTimeout(nextTimer);
            nextTimer = null;
          }
        }

        function scheduleNext(delayMs) {
          clearTimer();
          if (disposed || document.visibilityState !== 'visible') return;
          nextTimer = window.setTimeout(() => {
            nextTimer = null;
            void pollUnread(false);
          }, delayMs);
        }

        async function pollUnread(force) {
          if (disposed || document.visibilityState !== 'visible') return;
          const now = Date.now();
          if (!force && now - sharedLastPollAt < UNREAD_MIN_GAP_MS) {
            const remaining = Math.max(UNREAD_POLL_INTERVAL_MS - (now - sharedLastPollAt), UNREAD_MIN_GAP_MS);
            scheduleNext(remaining);
            return;
          }
          sharedLastPollAt = now;
          if (activeController) activeController.abort();
          const controller = new AbortController();
          activeController = controller;
          try {
            const data = await callApi({ action: 'unread', sinceMs: lastSeenMsRef.current }, controller.signal);
            if (controller.signal.aborted || disposed) return;
            consecutiveErrors = 0;
            if (data && data.viewerUserId) {
              viewerIdRef.current = data.viewerUserId;
              sharedViewerId = data.viewerUserId;
            }
            const foldedIds = new Set(foldedChatsRef.current.map((chat) => chat.chatId));
            const next = summarizeUnread(data && data.items, {
              lastSeenMs: lastSeenMsRef.current,
              viewerUserId: viewerIdRef.current,
              foldedIdSet: foldedIds,
              seenIdSet: seenIdsRef.current,
            });
            sharedUnread = next;
            // Avoid redundant React re-renders when unread summary is unchanged.
            setUnread((prev) => (
              prev.count === next.count
              && prev.latestTimeMs === next.latestTimeMs
              && prev.latestSenderName === next.latestSenderName
                ? prev
                : next
            ));
            scheduleNext(UNREAD_POLL_INTERVAL_MS);
          } catch {
            if (controller.signal.aborted || disposed) return;
            consecutiveErrors = Math.min(consecutiveErrors + 1, 4);
            const backoff = Math.min(
              UNREAD_POLL_INTERVAL_MS * (2 ** consecutiveErrors),
              UNREAD_MAX_BACKOFF_MS,
            );
            scheduleNext(backoff);
          }
        }

        const elapsed = Date.now() - sharedLastPollAt;
        if (sharedLastPollAt === 0) {
          scheduleNext(3000);
        } else if (elapsed >= UNREAD_POLL_INTERVAL_MS) {
          scheduleNext(0);
        } else {
          scheduleNext(UNREAD_POLL_INTERVAL_MS - elapsed);
        }

        const onVisibility = () => {
          if (document.visibilityState === 'visible') {
            void pollUnread(false);
          } else {
            clearTimer();
            if (activeController) {
              activeController.abort();
              activeController = null;
            }
          }
        };

        // Sync read state across multiple DSH tabs without extra polling.
        const onStorage = (event) => {
          if (event.key === SEEN_IDS_STORE_KEY) {
            seenIdsRef.current = new Set(loadSeenIds());
          }
          if (event.key !== LAST_SEEN_STORE_KEY || !event.newValue) return;
          const nextSeen = Number(event.newValue);
          if (Number.isFinite(nextSeen) && nextSeen > lastSeenMsRef.current) {
            lastSeenMsRef.current = nextSeen;
            sharedUnread = EMPTY_UNREAD;
            setUnread((prev) => (prev.count === 0 ? prev : EMPTY_UNREAD));
          }
        };

        document.addEventListener('visibilitychange', onVisibility);
        window.addEventListener('storage', onStorage);
        return () => {
          disposed = true;
          clearTimer();
          document.removeEventListener('visibilitychange', onVisibility);
          window.removeEventListener('storage', onStorage);
          if (activeController) activeController.abort();
        };
      }, [open]);

      function dismiss() {
        if (inserting) return;
        setOpen(false);
        window.setTimeout(() => {
          if (buttonRef.current) buttonRef.current.focus();
        }, 0);
      }

      function focusComposer() {
        window.setTimeout(() => {
          const editor = document.querySelector('[data-input-scroll] [contenteditable="true"]');
          if (editor && typeof editor.focus === 'function') editor.focus();
        }, 0);
      }

      useEffect(() => {
        if (!open) return undefined;
        const onKeyDown = (event) => {
          if (event.key !== 'Escape' || event.defaultPrevented || inserting) return;
          event.preventDefault();
          event.stopPropagation();
          dismiss();
        };
        window.addEventListener('keydown', onKeyDown);
        const previousOverflow = document.body.style.overflow;
        document.body.style.overflow = 'hidden';
        const appRoot = document.getElementById('root');
        const wasInert = appRoot ? appRoot.inert : false;
        if (appRoot) appRoot.inert = true;
        return () => {
          window.removeEventListener('keydown', onKeyDown);
          document.body.style.overflow = previousOverflow;
          if (appRoot) appRoot.inert = wasInert;
        };
      }, [open, inserting]);

      useEffect(() => {
        if (!open) return undefined;
        const onKeyDown = (event) => {
          if (event.key !== 'Tab') return;
          const dialog = dialogRef.current;
          if (!dialog) return;
          if (dialog.contains(document.activeElement)) return;
          const nodes = Array.from(dialog.querySelectorAll(
            'button:not([disabled]),input:not([disabled]),select:not([disabled]),[tabindex]:not([tabindex="-1"])',
          )).filter((node) => node.offsetParent !== null);
          if (nodes.length === 0) return;
          event.preventDefault();
          nodes[0].focus();
        };
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
      }, [open]);

      useEffect(() => {
        if (!open) return undefined;
        const timer = window.setTimeout(() => {
          if (searchRef.current) searchRef.current.focus();
        }, 40);
        return () => window.clearTimeout(timer);
      }, [open, activeChat ? activeChat.chatId : '', tab, searchActive]);

      useEffect(() => {
        if (!open || viewer) return undefined;
        const controller = new AbortController();
        callApi({ action: 'viewer' }, controller.signal).then(
          (data) => {
            if (!controller.signal.aborted) setViewer(data);
          },
          () => {}, // Styling only: failures should not block browsing messages.
        );
        return () => controller.abort();
      }, [open, viewer]);

      useEffect(() => {
        if (!open || tab !== 'recent' || searchActive) return undefined;
        const controller = new AbortController();
        const range = hoursAgo(rangeHours(recentRange));
        setRecentState({ ...makeEmptyList(), key: recentKey, loading: true, range });
        callApi({ action: 'recent', start: range.start, end: range.end }, controller.signal).then(
          (data) => {
            if (controller.signal.aborted) return;
            setRecentState({
              key: recentKey,
              items: Array.isArray(data.items) ? data.items : [],
              loading: false,
              loadingMore: false,
              error: '',
              hasMore: data.hasMore === true,
              nextPageToken: data.nextPageToken || null,
              range,
            });
          },
          (error) => {
            if (controller.signal.aborted) return;
            setRecentState({ ...makeEmptyList(), key: recentKey, error: errorMessage(error), range });
          },
        );
        return () => controller.abort();
      }, [open, tab, searchActive, recentRange, reloadTick, epoch]);

      useEffect(() => {
        if (!open || tab !== 'chats' || searchActive) return undefined;
        const controller = new AbortController();
        const timer = window.setTimeout(() => {
          setChatState({ ...makeEmptyChats(), key: chatKey, loading: true });
          callApi({
            action: 'chats',
            query: chatQuery || undefined,
            excludeChatIds: chatQuery ? undefined : foldedChats.map((chat) => chat.chatId),
          }, controller.signal).then(
            (data) => {
              if (controller.signal.aborted) return;
              setChatState({
                key: chatKey,
                items: Array.isArray(data.items) ? data.items : [],
                loading: false,
                loadingMore: false,
                error: '',
                hasMore: data.hasMore === true,
                nextPageToken: data.nextPageToken || null,
              });
            },
            (error) => {
              if (controller.signal.aborted) return;
              setChatState({ ...makeEmptyChats(), key: chatKey, error: errorMessage(error) });
            },
          );
        }, chatQuery ? 260 : 0);
        return () => {
          window.clearTimeout(timer);
          controller.abort();
        };
      }, [open, tab, searchActive, reloadTick, epoch, chatQuery]);

      useEffect(() => {
        if (!open || !activeChat) return undefined;
        const controller = new AbortController();
        const range = {
          start: dateBoundIso(chatDateFrom, false),
          end: focusEnd || dateBoundIso(chatDateTo, true),
        };
        setMessageState({ ...makeEmptyList(), key: messageKey, loading: true, range });
        callApi({
          action: 'list',
          chatId: activeChat.chatId,
          chatName: activeChat.name,
          chatType: activeChat.kind,
          start: range.start,
          end: range.end,
        }, controller.signal).then(
          (data) => {
            if (controller.signal.aborted) return;
            setMessageState({
              key: messageKey,
              items: Array.isArray(data.items) ? data.items : [],
              loading: false,
              loadingMore: false,
              error: '',
              hasMore: data.hasMore === true,
              nextPageToken: data.nextPageToken || null,
              range,
            });
          },
          (error) => {
            if (controller.signal.aborted) return;
            setMessageState({ ...makeEmptyList(), key: messageKey, error: errorMessage(error), range });
          },
        );
        return () => controller.abort();
      }, [open, activeChat, chatDateFrom, chatDateTo, focusEnd, reloadTick, epoch]);

      useEffect(() => {
        if (!focusMessageId) {
          focusedScrollRef.current = null;
          focusLoadsRef.current = 0;
          return undefined;
        }
        if (focusedScrollRef.current === focusMessageId) return undefined;
        if (messageState.key !== messageKey) return undefined;
        const items = messageState.items || [];
        if (!items.some((message) => message.messageId === focusMessageId)) {
          if (messageState.loading || messageState.loadingMore || messageState.error) return undefined;
          if (messageState.hasMore && messageState.nextPageToken && focusLoadsRef.current < FOCUS_MAX_PAGES) {
            focusLoadsRef.current += 1;
            void loadMoreMessages();
            return undefined;
          }
          setFocusMissing(true);
          return undefined;
        }
        setFocusMissing(false);
        const timer = window.setTimeout(() => {
          const dialog = dialogRef.current;
          if (!dialog) return;
          const row = Array.from(dialog.querySelectorAll('[data-message-id]'))
            .find((node) => node.getAttribute('data-message-id') === focusMessageId);
          if (row && typeof row.scrollIntoView === 'function') {
            const scroller = historyScrollRef.current;
            const isTall = scroller && row.getBoundingClientRect().height > scroller.clientHeight;
            row.scrollIntoView({ block: isTall ? 'start' : 'center' });
            focusedScrollRef.current = focusMessageId;
          }
        }, 80);
        return () => window.clearTimeout(timer);
      }, [open, focusMessageId, messageKey, messageState]);

      useEffect(() => {
        if (!open || !activeChat || focusMessageId) return undefined;
        if (messageState.key !== messageKey || messageState.loading || messageState.loadingMore) return undefined;
        if (lastAutoScrollRef.current === messageKey) return undefined;
        const scroller = historyScrollRef.current;
        if (!scroller) return undefined;
        lastAutoScrollRef.current = messageKey;
        scroller.scrollTop = scroller.scrollHeight;
        return undefined;
      }, [open, activeChat, focusMessageId, messageKey, messageState]);

      useEffect(() => {
        if (!open || !searchActive) return undefined;
        const controller = new AbortController();
        const range = searchRange === 'all'
          ? {}
          : hoursAgo(rangeHours(searchRange));
        setSearchState({ ...makeEmptyList(), key: searchKey, loading: true, range });
        const timer = window.setTimeout(() => {
          callApi({
            action: 'search',
            query: trimmedQuery,
            start: range.start,
            end: range.end,
          }, controller.signal).then(
            (data) => {
              if (controller.signal.aborted) return;
              setSearchState({
                key: searchKey,
                items: Array.isArray(data.items) ? data.items : [],
                loading: false,
                loadingMore: false,
                error: '',
                hasMore: data.hasMore === true,
                nextPageToken: data.nextPageToken || null,
                range,
              });
            },
            (error) => {
              if (controller.signal.aborted) return;
              setSearchState({ ...makeEmptyList(), key: searchKey, error: errorMessage(error), range });
            },
          );
        }, SEARCH_DEBOUNCE_MS);
        return () => {
          window.clearTimeout(timer);
          controller.abort();
        };
      }, [open, searchActive, trimmedQuery, searchRange, reloadTick, epoch, searchKey]);

      useEffect(() => {
        if (!open || !detailId) return undefined;
        const cached = detailCache.current.get(detailId);
        if (cached) {
          setDetailState((previous) => previous && previous.id === detailId
            ? { ...previous, message: cached.message, insertText: cached.insertText, loading: false, error: '' }
            : { id: detailId, message: cached.message, insertText: cached.insertText, loading: false, error: '' });
          return undefined;
        }
        const controller = new AbortController();
        setDetailState((previous) => previous && previous.id === detailId
          ? { ...previous, loading: true, error: '' }
          : { id: detailId, message: null, loading: true, error: '' });
        callApi({ action: 'get', messageIds: [detailId] }, controller.signal).then(
          (data) => {
            if (controller.signal.aborted) return;
            const message = data.messages && data.messages[0];
            if (message) detailCache.current.set(detailId, { message, insertText: data.insertText });
            setDetailState((previous) => previous && previous.id === detailId
              ? {
                ...previous,
                message: message || previous.message,
                insertText: data.insertText || previous.insertText,
                loading: false,
                error: '',
              }
              : previous);
          },
          (error) => {
            if (controller.signal.aborted) return;
            setDetailState((previous) => previous && previous.id === detailId
              ? { ...previous, loading: false, error: errorMessage(error) }
              : previous);
          },
        );
        return () => controller.abort();
      }, [open, detailId]);

      useEffect(() => {
        if (!open || previewMode !== 'insert' || selectedIds.length === 0) return undefined;
        const controller = new AbortController();
        const key = selectedKey;
        setInsertPreview({ key, text: '', loading: true, error: '' });
        callApi({ action: 'get', messageIds: selectedIds }, controller.signal).then(
          (data) => {
            if (controller.signal.aborted) return;
            setInsertPreview({ key, text: data.insertText, loading: false, error: '' });
          },
          (error) => {
            if (controller.signal.aborted) return;
            setInsertPreview({ key, text: '', loading: false, error: errorMessage(error) });
          },
        );
        return () => controller.abort();
      }, [open, previewMode, selectedIds, selectedKey]);

      function toggleSelected(messageId, imageCount) {
        messageImageCountsRef.current.set(messageId, imageCount || 0);
        setInsertError('');
        if (!selectedIds.includes(messageId) && selectedIds.length >= MAX_SELECTION) {
          setLimitNotice(t('maxSelected', { n: MAX_SELECTION }));
          return;
        }
        setLimitNotice('');
        setSelectedIds((previous) => {
          if (previous.includes(messageId)) return previous.filter((id) => id !== messageId);
          if (previous.length >= MAX_SELECTION) return previous;
          return [...previous, messageId];
        });
      }

      function openMessage(message) {
        const cached = detailCache.current.get(message.messageId);
        setDetailId(message.messageId);
        setDetailState({
          id: message.messageId,
          message: cached ? cached.message : message,
          insertText: cached ? cached.insertText : undefined,
          loading: cached === undefined,
          error: '',
        });
        toggleSelected(message.messageId, messageImageSpecs(message).length);
      }

      function foldChat(chat) {
        if (!chat || !chat.chatId) return;
        setFoldedChats((previous) => {
          const rest = previous.filter((item) => item.chatId !== chat.chatId);
          return [{
            chatId: chat.chatId,
            name: chat.name || '',
            kind: chat.kind === 'p2p' ? 'p2p' : 'group',
            external: chat.external === true,
            foldedAt: Date.now(),
          }, ...rest].slice(0, MAX_FOLDED_CHATS);
        });
        setFoldedExpanded(false);
      }

      function unfoldChat(chat) {
        if (!chat || !chat.chatId) return;
        setFoldedChats((previous) => previous.filter((item) => item.chatId !== chat.chatId));
        const loaded = chatState.items.some((item) => item.chatId === chat.chatId);
        if (!loaded) setReloadTick((value) => value + 1);
      }

      function openResultMessage(message) {
        const sameChat = activeChat && activeChat.chatId === message.chatId;
        const chat = sameChat
          ? activeChat
          : {
            chatId: message.chatId,
            name: message.chatName || t('unknownChat'),
            kind: message.chatType === 'p2p' ? 'p2p' : 'group',
            external: false,
          };
        setActiveChat(chat);
        if (!sameChat) setSelectedIds([]);
        setLimitNotice('');
        setInsertError('');
        const date = /^(\d{4}-\d{2}-\d{2})/u.exec(message.time || '');
        setChatDateFrom(date ? date[1] : '');
        setChatDateTo(date ? date[1] : '');
        setFocusEnd(minuteEndIso(message.time));
        setFocusMissing(false);
        focusLoadsRef.current = 0;
        focusedScrollRef.current = null;
        lastAutoScrollRef.current = '';
        setFocusMessageId(message.messageId);
      }

      function chooseChat(chat) {
        const sameChat = activeChat && activeChat.chatId === chat.chatId;
        setActiveChat(chat);
        setChatDateFrom('');
        setChatDateTo('');
        setFocusMessageId(null);
        setFocusEnd(null);
        setFocusMissing(false);
        focusLoadsRef.current = 0;
        focusedScrollRef.current = null;
        lastAutoScrollRef.current = '';
        if (!sameChat) setSelectedIds([]);
        setLimitNotice('');
        setInsertError('');
      }

      function closeChat() {
        setActiveChat(null);
        setFocusMessageId(null);
        setFocusEnd(null);
        setFocusMissing(false);
        focusLoadsRef.current = 0;
        focusedScrollRef.current = null;
        lastAutoScrollRef.current = '';
        setChatDateFrom('');
        setChatDateTo('');
        setSelectedIds([]);
        setLimitNotice('');
        setInsertError('');
      }

      function changeChatDate(field, value) {
        if (field === 'from') setChatDateFrom(value);
        else setChatDateTo(value);
        setFocusEnd(null);
        setFocusMessageId(null);
        setFocusMissing(false);
        focusLoadsRef.current = 0;
        focusedScrollRef.current = null;
        lastAutoScrollRef.current = '';
      }

      function showWholeDay() {
        setFocusEnd(null);
        setFocusMessageId(null);
        setFocusMissing(false);
        focusLoadsRef.current = 0;
        focusedScrollRef.current = null;
        lastAutoScrollRef.current = '';
      }

      function switchTab(next) {
        setTab(next);
        if (activeChat) {
          setActiveChat(null);
          setFocusMessageId(null);
          setFocusEnd(null);
          setFocusMissing(false);
          focusLoadsRef.current = 0;
          focusedScrollRef.current = null;
          lastAutoScrollRef.current = '';
          setChatDateFrom('');
          setChatDateTo('');
          setSelectedIds([]);
          setLimitNotice('');
          setInsertError('');
        }
      }

      function goBackToChats() {
        setActiveChat(null);
        setChatDateFrom('');
        setChatDateTo('');
        setMessageState(makeEmptyList());
        setSelectedIds([]);
        setLimitNotice('');
        setDetailId(null);
        setDetailState(null);
        setPreviewMode('original');
        setInsertError('');
      }

      async function loadMoreChats() {
        if (!chatState.hasMore || !chatState.nextPageToken || chatState.loadingMore) return;
        const key = chatState.key;
        const pageToken = chatState.nextPageToken;
        setChatState((previous) => previous.key === key
          ? { ...previous, loadingMore: true, error: '' }
          : previous);
        try {
          const data = await callApi({
            action: 'chats',
            query: chatQuery || undefined,
            pageToken,
            excludeChatIds: chatQuery ? undefined : foldedChats.map((chat) => chat.chatId),
          });
          setChatState((previous) => previous.key === key
            ? {
              ...previous,
              items: appendUniqueChats(previous.items, data.items || []),
              loadingMore: false,
              error: '',
              hasMore: data.hasMore === true,
              nextPageToken: data.nextPageToken || null,
            }
            : previous);
        } catch (error) {
          setChatState((previous) => previous.key === key
            ? { ...previous, loadingMore: false, error: errorMessage(error) }
            : previous);
        }
      }

      async function loadMoreRecent() {
        if (!recentState.hasMore || !recentState.nextPageToken || recentState.loadingMore) return;
        const key = recentState.key;
        const range = recentState.range || {};
        setRecentState((previous) => previous.key === key ? { ...previous, loadingMore: true, error: '' } : previous);
        try {
          const data = await callApi({
            action: 'recent', start: range.start, end: range.end, pageToken: recentState.nextPageToken,
          });
          setRecentState((previous) => previous.key === key
            ? {
              ...previous,
              items: appendUnique(previous.items, data.items || []),
              loadingMore: false,
              hasMore: data.hasMore === true,
              nextPageToken: data.nextPageToken || null,
            }
            : previous);
        } catch (error) {
          setRecentState((previous) => previous.key === key
            ? { ...previous, loadingMore: false, error: errorMessage(error) }
            : previous);
        }
      }

      async function loadMoreMessages() {
        if (!activeChat || !messageState.hasMore || !messageState.nextPageToken || messageState.loadingMore) return;
        const key = messageState.key;
        const range = messageState.range || {};
        setMessageState((previous) => previous.key === key ? { ...previous, loadingMore: true, error: '' } : previous);
        try {
          const data = await callApi({
            action: 'list', chatId: activeChat.chatId, chatName: activeChat.name, chatType: activeChat.kind,
            start: range.start, end: range.end,
            pageToken: messageState.nextPageToken,
          });
          setMessageState((previous) => previous.key === key
            ? {
              ...previous,
              items: appendUnique(previous.items, data.items || []),
              loadingMore: false,
              hasMore: data.hasMore === true,
              nextPageToken: data.nextPageToken || null,
            }
            : previous);
        } catch (error) {
          setMessageState((previous) => previous.key === key
            ? { ...previous, loadingMore: false, error: errorMessage(error) }
            : previous);
        }
      }

      async function loadMoreSearch() {
        if (!searchState.hasMore || !searchState.nextPageToken || searchState.loadingMore) return;
        const key = searchState.key;
        const range = searchState.range || {};
        setSearchState((previous) => previous.key === key ? { ...previous, loadingMore: true, error: '' } : previous);
        try {
          const data = await callApi({
            action: 'search', query: trimmedQuery, chatId: activeChat ? activeChat.chatId : undefined,
            start: range.start, end: range.end, pageToken: searchState.nextPageToken,
          });
          setSearchState((previous) => previous.key === key
            ? {
              ...previous,
              items: appendUnique(previous.items, data.items || []),
              loadingMore: false,
              hasMore: data.hasMore === true,
              nextPageToken: data.nextPageToken || null,
            }
            : previous);
        } catch (error) {
          setSearchState((previous) => previous.key === key
            ? { ...previous, loadingMore: false, error: errorMessage(error) }
            : previous);
        }
      }

      async function fetchImageFiles(images) {
        return Promise.all(images.map(async ({ message, imageKey, imageNumber, imageCount }) => {
          const query = new URLSearchParams({ messageId: message.messageId });
          if (imageKey) query.set('imageKey', imageKey);
          let response;
          try {
            response = await fetch(`${IMAGE_PATH}?${query.toString()}`);
          } catch (error) {
            throw new Error(t('imageAttachmentReadFailed', { message: errorMessage(error) }));
          }
          if (!response.ok) {
            let envelope = null;
            try {
              envelope = await response.json();
            } catch {
              // Fall back to the HTTP status below.
            }
            const detail = envelope && envelope.error && envelope.error.message;
            throw new Error(t('imageAttachmentReadFailed', {
              message: detail || `HTTP ${response.status}`,
            }));
          }
          const blob = await response.blob();
          const rawType = response.headers.get('content-type') || blob.type || '';
          const mediaType = rawType.split(';')[0].trim().toLowerCase();
          const extension = IMAGE_EXTENSIONS[mediaType];
          if (!extension || blob.size === 0) throw new Error(t('imageAttachmentUnsupported'));
          const suffix = imageCount > 1 ? `-${imageNumber}` : '';
          return new File([blob], `feishu-${message.messageId}${suffix}.${extension}`, { type: mediaType });
        }));
      }

      function imageAttachmentLimitError(files) {
        if (!imageLimits) return '';
        const allowed = Array.isArray(imageLimits.mediaTypes) ? imageLimits.mediaTypes : [];
        if (allowed.length > 0 && files.some((file) => !allowed.includes(file.type))) {
          return t('imageAttachmentUnsupported');
        }
        let existing = [];
        if (conversation && typeof conversation.resolveDraftAttachments === 'function') {
          existing = conversation.resolveDraftAttachments(attachmentIds)
            .filter((attachment) => attachment.kind === 'image');
        }
        if (existing.length + files.length > imageLimits.maxImagesPerMessage) {
          return t('imageAttachmentTooMany', { n: imageLimits.maxImagesPerMessage });
        }
        if (files.some((file) => file.size > imageLimits.maxImageBytes)) {
          return t('imageAttachmentTooLarge', { size: formatByteSize(imageLimits.maxImageBytes) });
        }
        const existingBytes = existing.reduce((sum, attachment) =>
          sum + (attachment.file ? attachment.file.size : 0), 0);
        const totalBytes = existingBytes + files.reduce((sum, file) => sum + file.size, 0);
        if (totalBytes > imageLimits.maxMessageImageBytes) {
          return t('imageAttachmentTotalTooLarge', {
            size: formatByteSize(imageLimits.maxMessageImageBytes),
          });
        }
        return '';
      }

      async function insertSelected() {
        if (inserting || selectedIds.length === 0) return;
        setInsertError('');
        setLimitNotice('');
        if (!inputActions || typeof inputActions.captureInsertion !== 'function' || typeof inputActions.insertText !== 'function') {
          setInsertError(t('insertInputMissing'));
          return;
        }
        let span;
        try {
          span = inputActions.captureInsertion();
        } catch {
          setInsertError(t('insertFailed'));
          return;
        }
        let createdDrafts = [];
        let addedAttachmentIds = [];
        const rollbackAttachments = () => {
          if (addedAttachmentIds.length > 0 && typeof inputActions.removeAttachment === 'function') {
            for (const id of addedAttachmentIds) inputActions.removeAttachment(id);
          }
          if (createdDrafts.length > 0 && conversation
            && typeof conversation.releaseDraftAttachments === 'function') {
            conversation.releaseDraftAttachments(createdDrafts);
          }
          createdDrafts = [];
          addedAttachmentIds = [];
        };
        setInserting(true);
        try {
          const data = await callApi({ action: 'get', messageIds: selectedIds });
          const images = (data.messages || []).flatMap((message) => messageImageSpecs(message));
          if (images.length > 0) {
            if (!conversation || typeof conversation.createDrafts !== 'function'
              || typeof inputActions.addAttachments !== 'function' || !sessionId) {
              throw new Error(t('imageAttachmentUnavailable'));
            }
            if (uploadDenied) throw new Error(t('imageAttachmentAccessDenied'));
            const files = await fetchImageFiles(images);
            const limitError = imageAttachmentLimitError(files);
            if (limitError) throw new Error(limitError);
            const drafts = conversation.createDrafts(sessionId, files, subagent === null);
            createdDrafts = Array.isArray(drafts) ? drafts : [];
            if (createdDrafts.length !== files.length) throw new Error(t('imageAttachmentAddFailed'));
            if (!inputActions.addAttachments(createdDrafts.map((draft) => draft.id))) {
              throw new Error(t('imageAttachmentAddFailed'));
            }
            addedAttachmentIds = createdDrafts.map((draft) => draft.id);
          }
          const before = typeof span.start === 'number' ? draftText.slice(0, span.start) : '';
          const needsSeparator = before.trim() !== '' && !/\n\s*$/u.test(before);
          const applied = inputActions.insertText(
            `${needsSeparator ? '\n\n' : ''}${data.insertText}`,
            span,
          );
          if (!applied) {
            rollbackAttachments();
            setInsertError(t('insertFailed'));
            return;
          }
          createdDrafts = [];
          addedAttachmentIds = [];
          setSelectedIds([]);
          setOpen(false);
          focusComposer();
        } catch (error) {
          rollbackAttachments();
          setInsertError(errorMessage(error) || t('insertFailed'));
        } finally {
          setInserting(false);
        }
      }

      function onDialogKeyDown(event) {
        if (event.key !== 'Tab' || !dialogRef.current) return;
        const nodes = Array.from(dialogRef.current.querySelectorAll(
          'button:not([disabled]),input:not([disabled]),select:not([disabled]),[tabindex]:not([tabindex="-1"])',
        )).filter((node) => node.offsetParent !== null);
        if (nodes.length === 0) return;
        const first = nodes[0];
        const last = nodes[nodes.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }

      function renderState(textValue, error, tValue) {
        return h('div', { className: `${ROOT}-state ${error ? `${ROOT}-stateError` : ''}` },
          h('span', null, textValue),
          error ? h('button', {
            type: 'button', className: `${ROOT}-retry`,
            onClick: () => setReloadTick((value) => value + 1),
          }, tValue) : null);
      }

      function messageRow(message) {
        const showFullYear = searchActive && searchRange === 'all';
        const chatTitle = message.chatName || t('unknownChat');
        const showSender = message.senderName && message.senderName !== message.chatName;
        return h('button', {
          key: message.messageId,
          type: 'button',
          className: `${ROOT}-row`,
          onClick: () => openResultMessage(message),
        },
        h('span', { className: `${ROOT}-rowMain` },
          h('span', { className: `${ROOT}-rowTop` },
            h('span', { className: `${ROOT}-rowTitle` }, chatTitle),
            h('span', { className: `${ROOT}-rowTime` }, showFullYear ? message.time : shortTime(message.time))),
          h('span', { className: `${ROOT}-rowSub` },
            showSender ? h('span', { className: `${ROOT}-rowSender` }, `${message.senderName}：`) : null,
            h('span', { className: `${ROOT}-snippet` },
              message.msgType === 'image'
                ? t('imageLabel')
                : highlightSnippet(message.preview || t('noText'))))));
      }

      function highlightSnippet(value) {
        const snippet = String(value || '');
        if (!searchActive || !trimmedQuery) return snippet;
        const at = snippet.toLowerCase().indexOf(trimmedQuery.toLowerCase());
        if (at === -1) return snippet;
        return h(React.Fragment, null,
          snippet.slice(0, at),
          h('mark', { key: 'hit', className: `${ROOT}-hit` }, snippet.slice(at, at + trimmedQuery.length)),
          snippet.slice(at + trimmedQuery.length));
      }

      function messageList(stateValue, emptyText, onMore) {
        if (stateValue === null || stateValue === undefined) {
          return h('div', { className: `${ROOT}-state` },
            h('span', { className: `${ROOT}-spinner`, 'aria-hidden': 'true' }),
            h('span', null, t('loading')));
        }
        const state = stateValue;
        const items = (state.items || []).slice().sort((left, right) =>
          String(right.time || '').localeCompare(String(left.time || '')));
        if (state.loading && items.length === 0) {
          return h('div', { className: `${ROOT}-state` },
            h('span', { className: `${ROOT}-spinner`, 'aria-hidden': 'true' }),
            h('span', null, t('loading')));
        }
        if (state.error && items.length === 0) {
          return renderState(state.error, true, t('retry'));
        }
        if (items.length === 0) {
          return h('div', { className: `${ROOT}-state` }, h('span', null, emptyText));
        }
        return h(React.Fragment, null,
          h('div', { className: `${ROOT}-list` }, items.map(messageRow)),
          state.error ? h('div', { className: `${ROOT}-inlineError`, role: 'alert' }, state.error) : null,
          state.hasMore && state.nextPageToken
            ? h('button', {
              type: 'button',
              className: `${ROOT}-more`,
              disabled: state.loadingMore === true,
              onClick: onMore,
            }, state.loadingMore ? t('loadingMore') : t('loadMore'))
            : null);
      }

      function historyRow(message) {
        const selected = selectedIds.includes(message.messageId);
        const showSender = message.senderName
          && message.senderName !== (activeChat ? activeChat.name : message.chatName);
        const isOwn = Boolean(viewer && (
          (viewer.userId && message.senderId === viewer.userId)
          || (!viewer.userId && viewer.userName && message.senderName === viewer.userName)
        ));
        return h('div', {
          key: message.messageId,
          className: `${ROOT}-historyRow`,
          'data-message-id': message.messageId,
          'data-selected': selected ? 'true' : 'false',
          'data-focus': focusMessageId === message.messageId ? 'true' : 'false',
          'data-own': isOwn ? 'true' : 'false',
        },
        h('button', {
          type: 'button',
          role: 'checkbox',
          className: `${ROOT}-historyCheck`,
          'aria-checked': selected,
          'aria-label': selected ? t('deselectMessage') : t('selectMessage'),
          title: selected ? t('deselectMessage') : t('selectMessage'),
          onClick: () => toggleSelected(message.messageId, messageImageSpecs(message).length),
        }, selected ? '✓' : ''),
        h('span', {
          className: `${ROOT}-historyAvatar`,
          style: { '--sender-hue': String(senderHue(message.senderName)) },
          'aria-hidden': 'true',
        }, initialOf(message.senderName)),
        h('div', { className: `${ROOT}-historyMain` },
          h('div', { className: `${ROOT}-historyMeta` },
            showSender ? h('span', { className: `${ROOT}-historySender` }, message.senderName) : null,
            h('span', { className: `${ROOT}-historyTime` }, message.time)),
          originalMessagePreview(message)));
      }

      function historyList(stateValue) {
        if (stateValue === null || stateValue === undefined) {
          return h('div', { className: `${ROOT}-state` },
            h('span', { className: `${ROOT}-spinner`, 'aria-hidden': 'true' }),
            h('span', null, t('loading')));
        }
        const state = stateValue;
        // lark-cli returns newest first for pagination. Feishu renders the
        // oldest message at the top and the newest at the bottom.
        const items = (state.items || []).slice().reverse();
        if (state.loading && items.length === 0) {
          return h('div', { className: `${ROOT}-state` },
            h('span', { className: `${ROOT}-spinner`, 'aria-hidden': 'true' }),
            h('span', null, t('loading')));
        }
        if (state.error && items.length === 0) return renderState(state.error, true, t('retry'));
        if (items.length === 0) {
          return h('div', { className: `${ROOT}-state` }, h('span', null, t('emptyChat')));
        }
        return h('div', { ref: historyScrollRef, className: `${ROOT}-historyScroll` },
          state.hasMore && state.nextPageToken
            ? h('button', {
              type: 'button',
              className: `${ROOT}-more ${ROOT}-moreTop`,
              disabled: state.loadingMore === true,
              onClick: loadMoreMessages,
            }, state.loadingMore ? t('loadingMore') : t('loadEarlier'))
            : null,
          state.error ? h('div', { className: `${ROOT}-inlineError`, role: 'alert' }, state.error) : null,
          items.map(historyRow));
      }

      function historyView() {
        if (!activeChat) {
          return h('div', { className: `${ROOT}-previewPlaceholder` },
            showingChatList ? t('chatPreviewHint') : t('previewHint'));
        }
        const state = messageState.key === messageKey ? messageState : null;
        return h(React.Fragment, null,
          h('div', { className: `${ROOT}-historyHead` },
            h('div', { className: `${ROOT}-previewIdentity` },
              h('span', { className: `${ROOT}-previewAvatar`, 'aria-hidden': 'true' }, initialOf(activeChat.name)),
              h('div', { className: `${ROOT}-previewIdentityText` },
                h('div', { className: `${ROOT}-previewName`, title: activeChat.name }, activeChat.name),
                h('div', { className: `${ROOT}-previewMeta` },
                  activeChat.kind === 'p2p' ? t('kindP2p') : t('kindGroup')))),
            h('div', { className: `${ROOT}-historyFilters` },
              h('span', { className: `${ROOT}-filterLabel` }, t('dateLabel')),
              h('input', {
                type: 'date', className: `${ROOT}-dateInput`, value: chatDateFrom,
                'aria-label': t('dateFrom'), title: t('dateFrom'),
                onChange: (event) => changeChatDate('from', event.target.value),
              }),
              h('span', { className: `${ROOT}-filterLabel` }, '—'),
              h('input', {
                type: 'date', className: `${ROOT}-dateInput`, value: chatDateTo,
                'aria-label': t('dateTo'), title: t('dateTo'),
                onChange: (event) => changeChatDate('to', event.target.value),
              }),
              (chatDateFrom || chatDateTo) ? h('button', {
                type: 'button', className: `${ROOT}-chip`,
                onClick: () => { changeChatDate('from', ''); changeChatDate('to', ''); },
              }, t('dateClear')) : null,
              focusEnd ? h('button', {
                type: 'button', className: `${ROOT}-chip`, onClick: showWholeDay,
              }, t('showWholeDay')) : null,
              h('button', {
                type: 'button', className: `${ROOT}-chip`, onClick: closeChat,
              }, t('closeChat')))),
          h('div', { className: `${ROOT}-historyBody` },
            focusMissing
              ? h('div', { className: `${ROOT}-inlineError`, role: 'status' }, t('focusNotFound'))
              : null,
            historyList(state)));
      }

      function chatRow(chat) {
        const displayName = chat.name || t('unknownChat');
        const folded = foldedIdSet.has(chat.chatId);
        const foldLabel = folded
          ? t('unfoldChatLabel', { chat: displayName })
          : t('foldChatLabel', { chat: displayName });
        return h('div', {
          key: chat.chatId,
          className: `${ROOT}-chatItem`,
          'data-chat-id': chat.chatId,
        },
          h('button', {
            type: 'button',
            className: `${ROOT}-row ${ROOT}-chatRow`,
            'data-active': activeChat && activeChat.chatId === chat.chatId ? 'true' : 'false',
            onClick: () => chooseChat(chat),
          },
          h('span', { className: `${ROOT}-avatar`, 'aria-hidden': 'true' }, initialOf(displayName)),
          h('span', { className: `${ROOT}-rowMain` },
            h('span', { className: `${ROOT}-rowTop` },
              h('span', { className: `${ROOT}-rowTitle`, title: displayName }, displayName),
              folded && chatQuery ? h('span', { className: `${ROOT}-badge` }, t('foldedTag')) : null,
              h('span', { className: `${ROOT}-badge` }, chat.kind === 'p2p' ? t('kindP2p') : t('kindGroup')))),
          h('span', { className: `${ROOT}-chevron`, 'aria-hidden': 'true' }, '›')),
          h('button', {
            type: 'button',
            className: `${ROOT}-foldToggle`,
            'aria-label': foldLabel,
            title: foldLabel,
            onClick: () => (folded ? unfoldChat(chat) : foldChat(chat)),
          }, folded ? t('unfoldChat') : t('foldChat')));
      }

      function foldedSection(entries) {
        return h('div', { key: 'folded-chats', className: `${ROOT}-foldedSection` },
          h('button', {
            type: 'button',
            className: `${ROOT}-foldedHead`,
            'aria-expanded': foldedExpanded,
            onClick: () => setFoldedExpanded((value) => !value),
          },
          h('span', { className: `${ROOT}-foldedChevron`, 'aria-hidden': 'true' }, foldedExpanded ? '▾' : '▸'),
          h('span', null, t('foldedChats', { n: entries.length }))),
          foldedExpanded
            ? h('div', { className: `${ROOT}-foldedList` }, entries.map(chatRow))
            : null);
      }

      function chatList() {
        if (chatState.key !== chatKey) {
          return h('div', { className: `${ROOT}-state` },
            h('span', { className: `${ROOT}-spinner`, 'aria-hidden': 'true' }),
            h('span', null, t('loading')));
        }
        const state = chatState;
        if (state.loading && state.items.length === 0) {
          return h('div', { className: `${ROOT}-state` },
            h('span', { className: `${ROOT}-spinner`, 'aria-hidden': 'true' }),
            h('span', null, t('loading')));
        }
        if (state.error && state.items.length === 0) return renderState(state.error, true, t('retry'));
        if (state.items.length === 0 && !state.hasMore) {
          return h('div', { className: `${ROOT}-state` },
            h('span', null, chatQuery ? t('noChatMatches') : t('emptyChats')));
        }

        const searchingChats = chatQuery !== '';
        const chats = searchingChats
          ? state.items
          : state.items.filter((chat) => !foldedIdSet.has(chat.chatId));
        const freshById = new Map(state.items.map((chat) => [chat.chatId, chat]));
        const foldedEntries = searchingChats ? [] : foldedChats.map((entry) => {
          const fresh = freshById.get(entry.chatId);
          if (!fresh) return entry;
          return {
            ...entry,
            name: fresh.name || entry.name,
            kind: fresh.kind === 'p2p' ? 'p2p' : 'group',
            external: fresh.external === true,
          };
        });
        const children = [];
        for (const chat of chats) children.push(chatRow(chat));
        if (chats.length === 0) {
          children.push(h('div', { key: 'chat-empty', className: `${ROOT}-foldedNote` },
            t(searchingChats ? 'noChatMatches' : 'noUnfoldedChats')));
        }
        if (state.error) {
          children.push(h('div', { key: 'chat-error', className: `${ROOT}-inlineError`, role: 'alert' }, state.error));
        }
        if (state.hasMore && state.nextPageToken) {
          children.push(h('button', {
            key: 'chat-more',
            type: 'button',
            className: `${ROOT}-more`,
            disabled: state.loadingMore === true,
            onClick: loadMoreChats,
          }, state.loadingMore ? t('loadingMore') : t('loadMoreChats')));
        }
        if (foldedEntries.length > 0) children.push(foldedSection(foldedEntries));
        return h('div', { className: `${ROOT}-list` }, children);
      }

      function headerAndFilters() {
        if (searchActive) {
          return [
            h('div', { key: 'nav', className: `${ROOT}-nav` },
              h('span', { className: `${ROOT}-searchScope` }, t('searchAll')),
              h('button', { type: 'button', className: `${ROOT}-chip`, onClick: () => setQuery('') },
                t('clearSearch'))),
            h('div', { key: 'filters', className: `${ROOT}-filters` },
              h('span', { className: `${ROOT}-filterLabel` }, t('searchRange')),
              h('select', {
                className: `${ROOT}-select`, value: searchRange,
                'aria-label': t('searchRange'),
                onChange: (event) => setSearchRange(event.target.value),
              },
              h('option', { value: 'all' }, t('rangeAll')),
              h('option', { value: '1h' }, t('range1h')),
              h('option', { value: '24h' }, t('range24h')),
              h('option', { value: '7d' }, t('range7d')))),
          ];
        }
        return [
          h('div', { key: 'nav', className: `${ROOT}-nav` },
            h('div', { className: `${ROOT}-tabs`, role: 'tablist' },
              h('button', {
                type: 'button', role: 'tab', className: `${ROOT}-tab`,
                'data-active': tab === 'chats' ? 'true' : 'false',
                'aria-selected': tab === 'chats',
                onClick: () => switchTab('chats'),
              }, t('tabChats')),
              h('button', {
                type: 'button', role: 'tab', className: `${ROOT}-tab`,
                'data-active': tab === 'recent' ? 'true' : 'false',
                'aria-selected': tab === 'recent',
                onClick: () => switchTab('recent'),
              }, t('tabRecent')))),
          tab === 'recent'
            ? h('div', { key: 'filters', className: `${ROOT}-filters` },
              h('button', {
                type: 'button', className: `${ROOT}-chip`,
                'data-active': recentRange === '1h' ? 'true' : 'false',
                'aria-pressed': recentRange === '1h',
                onClick: () => setRecentRange('1h'),
              }, t('range1h')),
              h('button', {
                type: 'button', className: `${ROOT}-chip`,
                'data-active': recentRange === '24h' ? 'true' : 'false',
                'aria-pressed': recentRange === '24h',
                onClick: () => setRecentRange('24h'),
              }, t('range24h')),
              h('button', {
                type: 'button', className: `${ROOT}-chip`,
                'data-active': recentRange === '7d' ? 'true' : 'false',
                'aria-pressed': recentRange === '7d',
                onClick: () => setRecentRange('7d'),
              }, t('range7d')))
            : h('div', { key: 'filters', className: `${ROOT}-filters` },
              h('input', {
                type: 'search', className: `${ROOT}-chatFilter`, value: chatFilter,
                placeholder: t('chatFilterPlaceholder'),
                'aria-label': t('chatFilterPlaceholder'),
                onChange: (event) => setChatFilter(event.target.value),
              })),
        ];
      }

      function previewModeSwitch() {
        return h('div', {
          className: `${ROOT}-modeSwitch`, role: 'tablist', 'aria-label': t('previewMode'),
        },
        h('button', {
          type: 'button', role: 'tab', className: `${ROOT}-modeTab`,
          'data-active': previewMode === 'original' ? 'true' : 'false',
          'aria-selected': previewMode === 'original',
          onClick: () => setPreviewMode('original'),
        }, t('previewOriginal')),
        h('button', {
          type: 'button', role: 'tab', className: `${ROOT}-modeTab`,
          'data-active': previewMode === 'insert' ? 'true' : 'false',
          'aria-selected': previewMode === 'insert',
          onClick: () => setPreviewMode('insert'),
        }, t('previewInsert')));
      }

      function cardBodyNodes(message, card) {
        const base = `${message.messageId}-card`;
        const groups = Array.isArray(message.cardFields) ? message.cardFields : [];
        if (groups.length === 0) return richTextNodes(card.body, base);
        const out = [];
        let cursor = 0;
        let matched = 0;
        for (const [groupIndex, fields] of groups.entries()) {
          if (!Array.isArray(fields) || fields.length === 0) continue;
          const fieldText = fields.map((field) => String(field?.text || '')).join('\n');
          if (!fieldText) continue;
          const at = card.body.indexOf(fieldText, cursor);
          if (at === -1) return richTextNodes(card.body, base);
          if (at > cursor) {
            out.push(...richTextNodes(card.body.slice(cursor, at), `${base}-before${groupIndex}`));
          }
          out.push(h('div', {
            key: `${base}-fields${groupIndex}`,
            className: `${ROOT}-cardFields`,
          }, fields.map((field, fieldIndex) => h('div', {
            key: `${base}-field${groupIndex}-${fieldIndex}`,
            className: `${ROOT}-cardField`,
            'data-short': field?.short === true ? 'true' : 'false',
          }, richTextNodes(String(field?.text || ''), `${base}-field${groupIndex}-${fieldIndex}`)))));
          cursor = at + fieldText.length;
          matched += 1;
        }
        if (matched === 0) return richTextNodes(card.body, base);
        if (cursor < card.body.length) {
          out.push(...richTextNodes(card.body.slice(cursor).replace(/^\n+/u, ''), `${base}-after`));
        }
        return out;
      }

      function originalMessagePreview(message) {
        const content = message.content || '';
        if (message.msgType === 'image') {
          const imageKey = Array.isArray(message.imageKeys) ? message.imageKeys[0] : undefined;
          return h(MessageImagePreview, { key: message.messageId, message, imageKey, t });
        }
        if (message.msgType === 'interactive') {
          const card = parseCardContent(content);
          if (card) {
            const header = message.cardHeader || {};
            const title = header.title || card.title;
            const subtitle = header.subtitle || card.subtitle;
            const template = header.template || '';
            return h('div', {
              className: `${ROOT}-cardPreview`,
              'data-template': template || undefined,
            },
              h('div', { className: `${ROOT}-cardHeader` },
                h('div', null, title),
                subtitle ? h('div', { className: `${ROOT}-cardSubtitle` }, subtitle) : null),
              h('div', { className: `${ROOT}-cardBody` },
                cardBodyNodes(message, card)));
          }
        }
        if (messageImageSpecs(message).length > 0) {
          const nodes = mixedMessageNodes(message, t);
          return h('div', { className: `${ROOT}-bubble` }, nodes.length ? nodes : t('noText'));
        }
        if (['file', 'audio', 'media', 'sticker'].includes(message.msgType)) {
          return h('div', { className: `${ROOT}-mediaPreview` },
            h('div', { className: `${ROOT}-mediaLabel` }, message.msgType),
            h('div', { className: `${ROOT}-originalText` }, content || t('noText')));
        }
        const nodes = richTextNodes(content, message.messageId);
        return h('div', { className: `${ROOT}-bubble` }, nodes.length ? nodes : t('noText'));
      }

      function preview() {
        const message = detailState && detailState.message;
        if (!message) {
          return h('div', { className: `${ROOT}-previewPlaceholder` },
            showingChatList ? t('chatPreviewHint') : t('previewHint'));
        }
        const chatTitle = message.chatName || t('unknownChat');
        const meta = [
          message.senderName && message.senderName !== chatTitle ? message.senderName : '',
          message.time,
        ].filter(Boolean).join(' · ');

        const bodyKey = `${message.messageId}:${previewMode}${previewMode === 'insert' ? `:${selectedKey}` : ''}`;
        let body;
        if (previewMode === 'insert') {
          if (selectedIds.length === 0) {
            body = h('div', { key: bodyKey, className: `${ROOT}-previewBody ${ROOT}-insertLoading` },
              t('insertPickHint'));
          } else if (insertPreview.key === selectedKey && insertPreview.text) {
            body = h('div', { key: bodyKey, className: `${ROOT}-previewBody` },
              h('div', { className: `${ROOT}-insertHint` }, t('insertPreviewHint')),
              h('pre', { className: `${ROOT}-insertText` }, insertPreview.text));
          } else if (insertPreview.key === selectedKey && insertPreview.error) {
            body = h('div', { key: bodyKey, className: `${ROOT}-previewBody ${ROOT}-insertLoading ${ROOT}-footError` },
              insertPreview.error);
          } else {
            body = h('div', { key: bodyKey, className: `${ROOT}-previewBody ${ROOT}-insertLoading` },
              t('insertPreviewLoading'));
          }
        } else {
          body = h('div', { key: bodyKey, className: `${ROOT}-previewBody` }, originalMessagePreview(message));
        }

        return h(React.Fragment, null,
          h('div', { className: `${ROOT}-previewHead` },
            h('div', { className: `${ROOT}-previewTop` },
              h('div', { className: `${ROOT}-previewIdentity` },
                h('span', { className: `${ROOT}-previewAvatar`, 'aria-hidden': 'true' }, initialOf(chatTitle)),
                h('div', { className: `${ROOT}-previewIdentityText` },
                  h('div', { className: `${ROOT}-previewName`, title: chatTitle }, chatTitle),
                  h('div', { className: `${ROOT}-previewMeta` }, meta))),
              previewModeSwitch()),
            h('div', { className: `${ROOT}-messageId` }, `${t('messageId')}: ${message.messageId}`),
            detailState.error
              ? h('div', { className: `${ROOT}-previewNote` }, `${t('previewFailed')} ${detailState.error}`) : null),
          detailState.loading
            ? h('div', { className: `${ROOT}-previewLoading` },
              h('span', { className: `${ROOT}-spinner`, 'aria-hidden': 'true' }),
              h('span', null, t('previewLoading')))
            : null,
          body);
      }

      const triggerTitle = unread.count > 0
        ? (unread.latestSenderName
          ? t('buttonTitleUnreadFrom', { n: unread.count, sender: unread.latestSenderName })
          : t('buttonTitleUnread', { n: unread.count }))
        : t('buttonTitle');
      const unreadBadgeNode = !open && unread.count > 0
        ? h('span', { className: `${ROOT}-unreadBadge`, 'aria-hidden': 'true' })
        : null;

      if (!open) {
        return h(React.Fragment, null,
          h('style', { key: 'style' }, CSS),
          h('button', {
            ref: buttonRef,
            type: 'button',
            className: `${ROOT}-trigger`,
            title: triggerTitle,
            'aria-label': triggerTitle,
            'aria-haspopup': 'dialog',
            'aria-expanded': false,
            onClick: openPicker,
          },
          h('span', { className: `${ROOT}-triggerIcon` }, h(ChatGlyph, { size: 14 })),
          t('button'),
          unreadBadgeNode));
      }

      const recentView = recentState.key === recentKey ? recentState : null;
      const messageView = messageState.key === messageKey ? messageState : null;
      const searchView = searchState.key === searchKey ? searchState : null;

      let content;
      if (searchActive) {
        content = messageList(searchView, t('emptySearch'), loadMoreSearch);
      } else if (tab === 'chats') {
        content = chatList();
      } else {
        content = messageList(recentView, t('emptyRecent'), loadMoreRecent);
      }

      const cantInsert = !inputActions
        || typeof inputActions.captureInsertion !== 'function'
        || typeof inputActions.insertText !== 'function';
      const selectedImageCount = selectedIds.reduce((count, id) =>
        count + (messageImageCountsRef.current.get(id) || 0), 0);
      const footerMessage = insertError || limitNotice
        || (selectedIds.length > 0
          ? (selectedImageCount > 0
            ? t('selectedCountWithImages', { n: selectedIds.length, images: selectedImageCount })
            : t('selectedCount', { n: selectedIds.length }))
          : (activeChat ? t('selectHint') : (showingChatList ? t('chatSelectHint') : t('previewHint'))));

      return h(React.Fragment, null,
        h('style', { key: 'style' }, CSS),
        h('button', {
          ref: buttonRef,
          type: 'button',
          className: `${ROOT}-trigger`,
          title: t('buttonTitle'),
          'aria-label': t('buttonTitle'),
          'aria-haspopup': 'dialog',
          'aria-expanded': true,
          onClick: openPicker,
        },
        h('span', { className: `${ROOT}-triggerIcon` }, h(ChatGlyph, { size: 14 })),
        t('button')),
        open && Portal
          ? h(Portal, null,
            h('div', {
              className: `${ROOT}-scrim`,
              onMouseDown: (event) => { if (event.target === event.currentTarget) dismiss(); },
            },
            h('div', {
              ref: dialogRef,
              className: `${ROOT}-dialog`,
              role: 'dialog',
              'aria-modal': 'true',
              'aria-label': t('dialogTitle'),
              onKeyDown: onDialogKeyDown,
            },
            h('div', { className: `${ROOT}-searchRow` },
              h('div', { className: `${ROOT}-searchBox` },
                h('span', { className: `${ROOT}-searchGlyph` }, h(SearchGlyph)),
                h('input', {
                  ref: searchRef,
                  type: 'text',
                  className: `${ROOT}-searchInput`,
                  value: query,
                  autoFocus: true,
                  'aria-label': t('searchPlaceholder'),
                  placeholder: t('searchPlaceholder'),
                  onChange: (event) => setQuery(event.target.value),
                }),
                query
                  ? h('button', {
                    type: 'button', className: `${ROOT}-clear`,
                    'aria-label': t('clearSearch'), title: t('clearSearch'),
                    onClick: () => setQuery(''),
                  }, h(CloseGlyph, { size: 12 }))
                  : null),
              h('button', {
                type: 'button', className: `${ROOT}-iconBtn`,
                'aria-label': t('close'), title: t('close'), onClick: dismiss,
              }, h(CloseGlyph))),
            h('div', { className: `${ROOT}-body` },
              h('div', { className: `${ROOT}-left` },
                headerAndFilters(),
                h('div', { style: { flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' } }, content)),
              h('div', { className: `${ROOT}-right` }, historyView())),
            h('div', { className: `${ROOT}-foot` },
              h('div', { className: `${ROOT}-footText ${insertError || limitNotice ? `${ROOT}-footError` : ''}`, role: insertError ? 'alert' : undefined },
                footerMessage),
              h('button', {
                type: 'button', className: `${ROOT}-btn`, 'data-kind': 'ghost',
                onClick: dismiss, disabled: inserting,
              }, t('cancel')),
              h('button', {
                type: 'button', className: `${ROOT}-btn`, 'data-kind': 'primary',
                onClick: insertSelected,
                disabled: inserting || selectedIds.length === 0 || cantInsert,
                'aria-busy': inserting,
              }, inserting ? t('inserting') : (selectedIds.length > 0
                ? t('insertCount', { n: selectedIds.length })
                : t('insert')))))))
          : null);
    }

    function makePicker(t, conversation) {
      return function BoundPicker(props) {
        return h(FeishuMessagePicker, { ...props, t, conversation });
      };
    }

    return {
      inject: ['slots', 'locale', 'conversation'],
      apply(ctx) {
        ctx.effect(() => ctx.locale.register(NS, TEXT), 'feishu-msg-picker: dictionaries');
        const t = ctx.locale.bind(NS);
        const conversation = ctx.get('conversation');
        ctx.slots.inject('conversation.input.left', () => ctx.slots.register({
          name: 'conversation.input.left',
          id: 'feishu-msg-picker',
          order: 10,
        }, makePicker(t, conversation)));
      },
    };
  },
});
