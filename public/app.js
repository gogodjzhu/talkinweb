const roomId = decodeURIComponent(location.pathname.split("/r/")[1] || "").replace(/\/$/, "");
const storagePrefix = "talkinweb.";
const maxImageBytes = 8 * 1024 * 1024;
const supportedLanguages = new Set(["zh", "en"]);
const supportedThemes = new Set(["auto", "light", "dark"]);
const localeByLanguage = {
  zh: "zh-CN",
  en: "en-US"
};
const translations = {
  zh: {
    roomLabel: "房间 {roomId}",
    connectionConnecting: "连接中",
    connectionConnected: "已连接",
    connectionReconnecting: "重连中",
    retentionIdle: "记录保留：{minutes} 分钟闲置",
    nameLabel: "昵称",
    roomUrlLabel: "房间 URL",
    languageLabel: "语言",
    themeLabel: "主题",
    languageOptionZh: "中文",
    languageOptionEn: "英文",
    themeOptionAuto: "跟随系统",
    themeOptionLight: "浅色",
    themeOptionDark: "深色",
    copy: "复制",
    clearRoom: "清空记录",
    clearRoomConfirm: "清空后，所有正在这个房间里的用户都会看到空聊天记录。确定清空吗？",
    emptyTitle: "还没有消息",
    emptyText: "发一条文字或图片开始聊天。",
    reply: "回复",
    cancel: "取消",
    imageButton: "图片",
    sendImage: "发送图片",
    messagePlaceholder: "输入消息",
    send: "发送",
    me: "我",
    guest: "访客",
    message: "消息",
    image: "图片",
    imageNamed: "图片：{name}",
    unsupportedMessage: "不支持的消息类型",
    unread: "未读",
    readCount: "已读 {count}",
    linkCopied: "链接已复制",
    roomCleared: "聊天记录已清空",
    selectImageFile: "请选择图片文件",
    imageTooLarge: "图片不能超过 8 MB",
    imageReadFailed: "图片读取失败",
    requestFailed: "请求失败：{status}",
    expand: "展开",
    collapse: "收起",
    chatMessages: "聊天消息"
  },
  en: {
    roomLabel: "Room {roomId}",
    connectionConnecting: "Connecting",
    connectionConnected: "Connected",
    connectionReconnecting: "Reconnecting",
    retentionIdle: "Messages clear after {minutes} minutes of inactivity",
    nameLabel: "Name",
    roomUrlLabel: "Room URL",
    languageLabel: "Language",
    themeLabel: "Theme",
    languageOptionZh: "Chinese",
    languageOptionEn: "English",
    themeOptionAuto: "System",
    themeOptionLight: "Light",
    themeOptionDark: "Dark",
    copy: "Copy",
    clearRoom: "Clear chat",
    clearRoomConfirm: "This clears the room for everyone currently inside it. Continue?",
    emptyTitle: "No messages yet",
    emptyText: "Send text or an image to start the chat.",
    reply: "Reply",
    cancel: "Cancel",
    imageButton: "Image",
    sendImage: "Send image",
    messagePlaceholder: "Type a message",
    send: "Send",
    me: "Me",
    guest: "Guest",
    message: "Message",
    image: "Image",
    imageNamed: "Image: {name}",
    unsupportedMessage: "Unsupported message type",
    unread: "Unread",
    readCount: "Seen {count}",
    linkCopied: "Link copied",
    roomCleared: "Chat history cleared",
    selectImageFile: "Please choose an image file",
    imageTooLarge: "Image must be 8 MB or smaller",
    imageReadFailed: "Could not read the image",
    requestFailed: "Request failed: {status}",
    expand: "Expand",
    collapse: "Collapse",
    chatMessages: "Chat messages"
  }
};

const safeStorage = createSafeStorage();
const preferences = loadPreferences();

const elements = {
  topbar: document.querySelector("#topbar"),
  topbarToggle: document.querySelector("#topbarToggle"),
  topbarToggleText: document.querySelector("#topbarToggleText"),
  roomId: document.querySelector("#roomId"),
  roomUrl: document.querySelector("#roomUrl"),
  nameLabel: document.querySelector("#nameLabel"),
  nameInput: document.querySelector("#nameInput"),
  roomUrlLabel: document.querySelector("#roomUrlLabel"),
  languageLabel: document.querySelector("#languageLabel"),
  languageSelect: document.querySelector("#languageSelect"),
  themeLabel: document.querySelector("#themeLabel"),
  themeSelect: document.querySelector("#themeSelect"),
  copyLinkButton: document.querySelector("#copyLinkButton"),
  copyLinkButtonText: document.querySelector("#copyLinkButtonText"),
  clearRoomButton: document.querySelector("#clearRoomButton"),
  clearRoomButtonText: document.querySelector("#clearRoomButtonText"),
  connectionDot: document.querySelector("#connectionDot"),
  connectionText: document.querySelector("#connectionText"),
  retentionText: document.querySelector("#retentionText"),
  chatPanel: document.querySelector(".chat-panel"),
  messages: document.querySelector("#messages"),
  emptyState: document.querySelector("#emptyState"),
  emptyTitle: document.querySelector("#emptyTitle"),
  emptyText: document.querySelector("#emptyText"),
  composer: document.querySelector("#composer"),
  replyPreview: document.querySelector("#replyPreview"),
  replyLabel: document.querySelector("#replyLabel"),
  replyName: document.querySelector("#replyName"),
  replyText: document.querySelector("#replyText"),
  cancelReplyButton: document.querySelector("#cancelReplyButton"),
  cancelReplyButtonText: document.querySelector("#cancelReplyButtonText"),
  messageInput: document.querySelector("#messageInput"),
  sendButton: document.querySelector("#sendButton"),
  sendButtonText: document.querySelector("#sendButtonText"),
  imageButton: document.querySelector("#imageButton"),
  imageButtonText: document.querySelector("#imageButtonText"),
  imageInput: document.querySelector("#imageInput"),
  messageTemplate: document.querySelector("#messageTemplate")
};

if (!roomId) {
  location.replace("/");
}

const state = {
  room: null,
  messages: [],
  eventSource: null,
  readTimer: null,
  replyTarget: null,
  messageElements: new Map(),
  sending: false,
  language: preferences.language,
  themePreference: preferences.themePreference,
  systemThemeQuery:
    typeof window.matchMedia === "function" ? window.matchMedia("(prefers-color-scheme: dark)") : null,
  connectionStatus: {
    connected: false,
    key: "connectionConnecting",
    params: null
  },
  statusOverride: null
};

const identity = loadIdentity();
let statusTimer = null;

boot();

function boot() {
  applyLanguage(state.language, { persist: false, rerenderMessages: false });
  applyThemePreference(state.themePreference, { persist: false });
  elements.roomUrl.value = location.href;
  elements.nameInput.value = identity.name;
  setConnected(false, "connectionConnecting");
  setTopbarExpanded(false);
  autosizeMessageInput();

  elements.topbarToggle.addEventListener("click", () => {
    setTopbarExpanded(elements.topbar.classList.contains("is-collapsed"));
  });
  elements.nameInput.addEventListener("change", () => {
    identity.name = normalizeName(elements.nameInput.value);
    elements.nameInput.value = identity.name;
    saveIdentity();
    scheduleRead();
  });
  elements.languageSelect.addEventListener("change", () => {
    applyLanguage(elements.languageSelect.value);
  });
  elements.themeSelect.addEventListener("change", () => {
    applyThemePreference(elements.themeSelect.value);
  });
  elements.copyLinkButton.addEventListener("click", copyRoomUrl);
  elements.clearRoomButton.addEventListener("click", clearRoom);
  elements.cancelReplyButton.addEventListener("click", () => setReplyTarget(null));
  elements.composer.addEventListener("submit", sendTextMessage);
  elements.imageButton.addEventListener("click", () => elements.imageInput.click());
  elements.imageInput.addEventListener("change", sendSelectedImage);
  elements.messageInput.addEventListener("input", autosizeMessageInput);
  elements.messageInput.addEventListener("keydown", event => {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      elements.composer.requestSubmit();
    }
  });
  window.addEventListener("focus", scheduleRead);
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) {
      scheduleRead();
    }
  });

  if (state.systemThemeQuery) {
    const handleThemeChange = () => {
      if (state.themePreference === "auto") {
        applyResolvedTheme();
      }
    };
    if (typeof state.systemThemeQuery.addEventListener === "function") {
      state.systemThemeQuery.addEventListener("change", handleThemeChange);
    } else if (typeof state.systemThemeQuery.addListener === "function") {
      state.systemThemeQuery.addListener(handleThemeChange);
    }
  }

  fetchSnapshot();
  connectEvents();
}

function loadPreferences() {
  const language = supportedLanguages.has(safeStorage.get(`${storagePrefix}language`))
    ? safeStorage.get(`${storagePrefix}language`)
    : "zh";
  const themePreference = supportedThemes.has(safeStorage.get(`${storagePrefix}theme`))
    ? safeStorage.get(`${storagePrefix}theme`)
    : "auto";

  return { language, themePreference };
}

function applyLanguage(nextLanguage, { persist = true, rerenderMessages = true } = {}) {
  const language = supportedLanguages.has(nextLanguage) ? nextLanguage : "zh";
  state.language = language;

  if (persist) {
    safeStorage.set(`${storagePrefix}language`, language);
  }

  document.documentElement.lang = localeByLanguage[language];
  elements.languageSelect.value = language;
  elements.nameLabel.textContent = t("nameLabel");
  elements.roomUrlLabel.textContent = t("roomUrlLabel");
  elements.languageLabel.textContent = t("languageLabel");
  elements.themeLabel.textContent = t("themeLabel");
  elements.copyLinkButton.title = t("copy");
  elements.copyLinkButton.setAttribute("aria-label", t("copy"));
  elements.copyLinkButtonText.textContent = t("copy");
  elements.clearRoomButton.title = t("clearRoom");
  elements.clearRoomButton.setAttribute("aria-label", t("clearRoom"));
  elements.clearRoomButtonText.textContent = t("clearRoom");
  elements.emptyTitle.textContent = t("emptyTitle");
  elements.emptyText.textContent = t("emptyText");
  elements.replyLabel.textContent = t("reply");
  elements.cancelReplyButton.title = t("cancel");
  elements.cancelReplyButton.setAttribute("aria-label", t("cancel"));
  elements.cancelReplyButtonText.textContent = t("cancel");
  elements.imageButton.title = t("sendImage");
  elements.imageButton.setAttribute("aria-label", t("sendImage"));
  elements.imageButtonText.textContent = t("sendImage");
  elements.messageInput.placeholder = t("messagePlaceholder");
  elements.sendButton.title = t("send");
  elements.sendButton.setAttribute("aria-label", t("send"));
  elements.sendButtonText.textContent = t("send");
  elements.roomId.textContent = t("roomLabel", { roomId });
  elements.chatPanel.setAttribute("aria-label", t("chatMessages"));

  setLanguageOptionLabels();
  setThemeOptionLabels();
  updateTopbarToggleLabel();
  renderConnectionStatus();

  if (state.room) {
    elements.retentionText.textContent = t("retentionIdle", {
      minutes: state.room.retentionMinutes
    });
  }

  if (rerenderMessages) {
    renderMessages({ forceRebuild: true });
    refreshReplyTarget();
  }
}

function setLanguageOptionLabels() {
  updateOptionText(elements.languageSelect, "zh", t("languageOptionZh"));
  updateOptionText(elements.languageSelect, "en", t("languageOptionEn"));
}

function setThemeOptionLabels() {
  updateOptionText(elements.themeSelect, "auto", t("themeOptionAuto"));
  updateOptionText(elements.themeSelect, "light", t("themeOptionLight"));
  updateOptionText(elements.themeSelect, "dark", t("themeOptionDark"));
}

function updateOptionText(select, value, text) {
  const option = Array.from(select.options).find(item => item.value === value);
  if (option) {
    option.textContent = text;
  }
}

function applyThemePreference(nextPreference, { persist = true } = {}) {
  const themePreference = supportedThemes.has(nextPreference) ? nextPreference : "auto";
  state.themePreference = themePreference;
  elements.themeSelect.value = themePreference;

  if (persist) {
    safeStorage.set(`${storagePrefix}theme`, themePreference);
  }

  applyResolvedTheme();
}

function applyResolvedTheme() {
  const resolvedTheme =
    state.themePreference === "dark" ||
    (state.themePreference === "auto" && state.systemThemeQuery && state.systemThemeQuery.matches)
      ? "dark"
      : "light";

  document.documentElement.dataset.theme = resolvedTheme;
  document.documentElement.style.colorScheme = resolvedTheme;
}

function setTopbarExpanded(expanded) {
  elements.topbar.classList.toggle("is-collapsed", !expanded);
  elements.topbarToggle.setAttribute("aria-expanded", String(expanded));
  updateTopbarToggleLabel();
}

function updateTopbarToggleLabel() {
  const expanded = !elements.topbar.classList.contains("is-collapsed");
  const label = expanded ? t("collapse") : t("expand");
  elements.topbarToggle.title = label;
  elements.topbarToggle.setAttribute("aria-label", label);
  elements.topbarToggleText.textContent = label;
}

function loadIdentity() {
  let clientId = safeStorage.get(`${storagePrefix}clientId`);
  if (!clientId) {
    clientId = randomClientId();
    safeStorage.set(`${storagePrefix}clientId`, clientId);
  }

  let name = normalizeName(safeStorage.get(`${storagePrefix}name`));
  if (isGenericGuestName(name)) {
    name = `${guestBaseName()} ${clientId.slice(0, 4)}`;
  }

  return { id: clientId, name };
}

function saveIdentity() {
  safeStorage.set(`${storagePrefix}name`, identity.name);
}

function createSafeStorage() {
  const memory = new Map();

  try {
    const testKey = `${storagePrefix}storage-test`;
    window.localStorage.setItem(testKey, "1");
    window.localStorage.removeItem(testKey);
    return {
      get: key => window.localStorage.getItem(key),
      set: (key, value) => window.localStorage.setItem(key, value)
    };
  } catch {
    return {
      get: key => memory.get(key) || null,
      set: (key, value) => memory.set(key, value)
    };
  }
}

function randomClientId() {
  if (window.crypto && typeof window.crypto.randomUUID === "function") {
    return window.crypto.randomUUID();
  }

  const randomPart = Math.random().toString(36).slice(2);
  const timePart = Date.now().toString(36);
  return `${timePart}-${randomPart}`;
}

function normalizeName(value, fallback = guestBaseName()) {
  return String(value || "").trim().replace(/\s+/g, " ").slice(0, 32) || fallback;
}

function guestBaseName() {
  return t("guest");
}

function isGenericGuestName(name) {
  return name === translations.zh.guest || name === translations.en.guest;
}

function t(key, params = {}) {
  const dictionary = translations[state.language] || translations.zh;
  const template = dictionary[key] || translations.zh[key] || key;
  return template.replace(/\{(\w+)\}/g, (_, token) => String(params[token] ?? ""));
}

async function fetchSnapshot() {
  try {
    const payload = await getJson(`/api/rooms/${encodeURIComponent(roomId)}`);
    applyRoom(payload.room);
  } catch (error) {
    showStatusText(error.message, true);
  }
}

function connectEvents() {
  if (state.eventSource) {
    state.eventSource.close();
  }

  const url = `/api/rooms/${encodeURIComponent(roomId)}/events?clientId=${encodeURIComponent(identity.id)}`;
  const source = new EventSource(url);
  state.eventSource = source;

  source.addEventListener("open", () => {
    setConnected(true, "connectionConnected");
  });

  source.addEventListener("chat", event => {
    const payload = JSON.parse(event.data);
    if (payload.type === "snapshot") {
      applyRoom(payload.room);
      if (payload.reason === "expired" || payload.reason === "cleared") {
        showStatusKey("roomCleared");
      }
    }
  });

  source.addEventListener("error", () => {
    setConnected(false, "connectionReconnecting");
  });
}

function applyRoom(room) {
  const previousMessages = state.messages;
  const previousLastId = previousMessages[previousMessages.length - 1]?.id || null;
  const nextMessages = room.messages || [];
  const nextLastId = nextMessages[nextMessages.length - 1]?.id || null;
  const hasNewMessage =
    nextMessages.length > previousMessages.length ||
    (nextLastId && nextLastId !== previousLastId && !previousMessages.some(message => message.id === nextLastId));

  state.room = room;
  state.messages = nextMessages;
  elements.retentionText.textContent = t("retentionIdle", {
    minutes: room.retentionMinutes
  });

  if (state.replyTarget && !state.messages.some(message => message.id === state.replyTarget.id)) {
    setReplyTarget(null);
  }

  renderMessages({
    scrollToBottom: hasNewMessage || (!previousLastId && nextMessages.length > 0)
  });
  scheduleRead();
}

function renderMessages({ scrollToBottom: shouldScrollToBottom = false, forceRebuild = false } = {}) {
  elements.emptyState.hidden = state.messages.length > 0;

  if (!state.messages.length) {
    elements.messages.replaceChildren();
    state.messageElements.clear();
    return;
  }

  const nextIds = state.messages.map(message => message.id);
  const currentRows = Array.from(elements.messages.querySelectorAll(".message-row"));
  const currentIds = currentRows.map(row => row.dataset.messageId);
  const sameOrder =
    !forceRebuild &&
    currentIds.length === nextIds.length &&
    currentIds.every((id, index) => id === nextIds[index]);
  const canAppend =
    !forceRebuild &&
    currentIds.length > 0 &&
    nextIds.slice(0, currentIds.length).every((id, index) => id === currentIds[index]);

  if (sameOrder) {
    for (const message of state.messages) {
      updateMessageMeta(state.messageElements.get(message.id), message);
    }
  } else if (canAppend) {
    for (const message of state.messages.slice(currentIds.length)) {
      const row = renderMessage(message, shouldScrollToBottom);
      state.messageElements.set(message.id, row);
      elements.messages.appendChild(row);
    }
    for (const message of state.messages.slice(0, currentIds.length)) {
      updateMessageMeta(state.messageElements.get(message.id), message);
    }
  } else {
    const fragment = document.createDocumentFragment();
    const nextElements = new Map();

    for (const message of state.messages) {
      const row = forceRebuild ? renderMessage(message, shouldScrollToBottom) : state.messageElements.get(message.id) || renderMessage(message, shouldScrollToBottom);
      updateMessageMeta(row, message);
      nextElements.set(message.id, row);
      fragment.appendChild(row);
    }

    elements.messages.replaceChildren(fragment);
    state.messageElements = nextElements;
  }

  if (shouldScrollToBottom) {
    scrollMessagesToBottom();
  }
}

function scrollMessagesToBottom() {
  requestAnimationFrame(() => {
    elements.messages.scrollTop = elements.messages.scrollHeight;
  });
}

function renderMessage(message, shouldScrollToBottom = false) {
  const row = elements.messageTemplate.content.firstElementChild.cloneNode(true);
  const isMine = message.sender.id === identity.id;
  const avatar = row.querySelector(".avatar");
  const sender = row.querySelector(".sender");
  const bubble = row.querySelector(".bubble");
  const replyButton = row.querySelector(".reply-button");

  row.dataset.messageId = message.id;
  row.classList.toggle("mine", isMine);
  avatar.textContent = initials(message.sender.name);
  sender.textContent = isMine ? t("me") : message.sender.name;
  replyButton.title = t("reply");
  replyButton.setAttribute("aria-label", t("reply"));
  const replyButtonText = row.querySelector(".reply-button-text");
  if (replyButtonText) {
    replyButtonText.textContent = t("reply");
  }
  replyButton.addEventListener("click", () => setReplyTarget(messageToReplyTarget(message)));

  if (message.replyTo) {
    bubble.appendChild(renderQuotedReply(message.replyTo));
  }

  if (message.type === "image" && message.image) {
    const image = document.createElement("img");
    image.src = message.image.dataUrl;
    image.alt = message.image.name || t("image");
    image.loading = "lazy";
    if (shouldScrollToBottom) {
      image.addEventListener("load", scrollMessagesToBottom, { once: true });
    }
    bubble.appendChild(image);
    if (message.text) {
      const caption = document.createElement("p");
      caption.textContent = message.text;
      bubble.appendChild(caption);
    }
  } else {
    const text = document.createElement("p");
    text.textContent = message.text || t("unsupportedMessage");
    bubble.appendChild(text);
  }

  updateMessageMeta(row, message);

  return row;
}

function updateMessageMeta(row, message) {
  if (!row) {
    return;
  }

  const meta = row.querySelector(".meta");
  const pieces = [formatTime(message.createdAt)];

  if (message.sender.id === identity.id) {
    pieces.push(readReceiptText(message));
  }

  meta.textContent = pieces.join(" · ");
  meta.title = readReceiptTitle(message);
}

function renderQuotedReply(replyTo) {
  const wrapper = document.createElement("span");
  const name = document.createElement("strong");
  const text = document.createElement("span");

  wrapper.className = "quoted-reply";
  name.textContent = replyTo.senderName || guestBaseName();
  text.textContent = replyTo.text || t("message");
  wrapper.append(name, text);

  return wrapper;
}

function messageToReplyTarget(message) {
  return {
    id: message.id,
    senderName: message.sender.name,
    text: messagePreview(message)
  };
}

function messagePreview(message) {
  if (message.text) {
    return message.text.slice(0, 120);
  }
  if (message.type === "image") {
    return message.image && message.image.name
      ? t("imageNamed", { name: message.image.name })
      : t("image");
  }
  return t("message");
}

function setReplyTarget(target) {
  state.replyTarget = target;
  elements.replyPreview.hidden = !target;

  if (!target) {
    elements.replyName.textContent = "";
    elements.replyText.textContent = "";
    return;
  }

  elements.replyName.textContent = target.senderName;
  elements.replyText.textContent = target.text;
  elements.messageInput.focus();
}

function refreshReplyTarget() {
  if (!state.replyTarget) {
    return;
  }

  const currentMessage = state.messages.find(message => message.id === state.replyTarget.id);
  if (currentMessage) {
    setReplyTarget(messageToReplyTarget(currentMessage));
  } else {
    setReplyTarget({
      ...state.replyTarget,
      senderName: state.replyTarget.senderName || guestBaseName(),
      text: state.replyTarget.text || t("message")
    });
  }
}

function initials(name) {
  const trimmed = normalizeName(name);
  return trimmed.slice(0, 2).toUpperCase();
}

function formatTime(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return "";
  }
  return date.toLocaleTimeString(localeByLanguage[state.language] || localeByLanguage.zh, {
    hour: "2-digit",
    minute: "2-digit"
  });
}

function readReceiptText(message) {
  const readers = readersExceptSender(message);
  if (!readers.length) {
    return t("unread");
  }
  return t("readCount", { count: readers.length });
}

function readReceiptTitle(message) {
  const readers = readersExceptSender(message);
  return readers.map(reader => `${reader.name} ${formatTime(reader.at)}`).join("\n");
}

function readersExceptSender(message) {
  return Object.entries(message.readBy || {})
    .filter(([id]) => id !== message.sender.id)
    .map(([id, reader]) => ({
      id,
      name: reader.name || guestBaseName(),
      at: reader.at
    }));
}

async function sendTextMessage(event) {
  event.preventDefault();
  const text = elements.messageInput.value.trim();
  if (!text || state.sending) {
    return;
  }

  state.sending = true;
  elements.sendButton.disabled = true;

  try {
    await postJson(`/api/rooms/${encodeURIComponent(roomId)}/messages`, {
      ...messageBasePayload(),
      type: "text",
      text
    });
    elements.messageInput.value = "";
    autosizeMessageInput();
    setReplyTarget(null);
  } catch (error) {
    showStatusText(error.message, true);
  } finally {
    state.sending = false;
    elements.sendButton.disabled = false;
    elements.messageInput.focus();
  }
}

async function sendSelectedImage() {
  const file = elements.imageInput.files && elements.imageInput.files[0];
  elements.imageInput.value = "";
  if (!file) {
    return;
  }
  if (!file.type.startsWith("image/")) {
    showStatusKey("selectImageFile", true);
    return;
  }
  if (file.size > maxImageBytes) {
    showStatusKey("imageTooLarge", true);
    return;
  }

  elements.imageButton.disabled = true;
  try {
    const dataUrl = await readFileAsDataUrl(file);
    await postJson(`/api/rooms/${encodeURIComponent(roomId)}/messages`, {
      ...messageBasePayload(),
      type: "image",
      image: {
        dataUrl,
        name: file.name,
        size: file.size
      }
    });
    setReplyTarget(null);
  } catch (error) {
    showStatusText(error.message, true);
  } finally {
    elements.imageButton.disabled = false;
  }
}

function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.addEventListener("load", () => resolve(reader.result));
    reader.addEventListener("error", () => reject(new Error(t("imageReadFailed"))));
    reader.readAsDataURL(file);
  });
}

function messageBasePayload() {
  return {
    clientId: identity.id,
    name: identity.name,
    replyTo: state.replyTarget ? state.replyTarget.id : null
  };
}

async function clearRoom() {
  const ok = window.confirm(t("clearRoomConfirm"));
  if (!ok) {
    return;
  }

  elements.clearRoomButton.disabled = true;
  try {
    await postJson(`/api/rooms/${encodeURIComponent(roomId)}/clear`, messageBasePayload());
    setReplyTarget(null);
    showStatusKey("roomCleared");
  } catch (error) {
    showStatusText(error.message, true);
  } finally {
    elements.clearRoomButton.disabled = false;
  }
}

function scheduleRead() {
  if (document.hidden) {
    return;
  }
  clearTimeout(state.readTimer);
  state.readTimer = setTimeout(markVisibleMessagesRead, 300);
}

async function markVisibleMessagesRead() {
  const unreadIds = state.messages
    .filter(message => !(message.readBy || {})[identity.id])
    .map(message => message.id);

  if (!unreadIds.length) {
    return;
  }

  try {
    await postJson(`/api/rooms/${encodeURIComponent(roomId)}/read`, {
      clientId: identity.id,
      name: identity.name,
      messageIds: unreadIds
    });
  } catch (error) {
    showStatusText(error.message, true);
  }
}

function autosizeMessageInput() {
  elements.messageInput.style.height = "auto";
  elements.messageInput.style.height = `${Math.min(elements.messageInput.scrollHeight, 150)}px`;
}

async function copyRoomUrl() {
  try {
    await navigator.clipboard.writeText(location.href);
    showStatusKey("linkCopied");
  } catch {
    elements.roomUrl.select();
    document.execCommand("copy");
    showStatusKey("linkCopied");
  }
}

function setConnected(connected, key, params = null) {
  state.connectionStatus = {
    connected,
    key,
    params
  };
  renderConnectionStatus();
}

function renderConnectionStatus() {
  const current = state.statusOverride || state.connectionStatus;
  const connected = state.statusOverride ? !current.isError : current.connected;

  elements.connectionDot.classList.toggle("connected", connected);
  elements.connectionText.textContent = current.raw ? current.text : t(current.key, current.params || {});
}

function showStatusKey(key, isError = false, params = null) {
  showStatusOverride({
    key,
    params,
    isError,
    raw: false
  });
}

function showStatusText(text, isError = false) {
  showStatusOverride({
    text,
    isError,
    raw: true
  });
}

function showStatusOverride(status) {
  clearTimeout(statusTimer);
  state.statusOverride = status;
  renderConnectionStatus();
  statusTimer = setTimeout(() => {
    state.statusOverride = null;
    renderConnectionStatus();
  }, 2200);
}

async function getJson(url) {
  const response = await fetch(url, {
    headers: {
      accept: "application/json"
    }
  });
  return parseJsonResponse(response);
}

async function postJson(url, body) {
  const response = await fetch(url, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      accept: "application/json"
    },
    body: JSON.stringify(body)
  });
  return parseJsonResponse(response);
}

async function parseJsonResponse(response) {
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(payload.error || t("requestFailed", { status: response.status }));
  }
  return payload;
}
