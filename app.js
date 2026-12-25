/*
  RelayLink — app.js  v20260518
  ─────────────────────────────────────────────
  Dual-language support: Mongolian (default) / English
  All user-visible strings routed through t() / I18N
  ─────────────────────────────────────────────
*/

"use strict";

/* ══════════════════════════════════════════════
   IS THIS SCRIPT RUNNING IN THE PAGE THAT WAS BUILT WITH IT?
   ─────────────────────────────────────────────
   A browser keeps the page and each script on separate clocks, so after an
   update it can hold one from before and one from after. Old page plus this
   script was reproduced: the script looked for a button the old page does not
   have, threw while loading, and nothing on the page worked — not even the
   parts that had not changed.

   index.html loads this file as app.js?v=<build>. That stamp is the page saying
   which build it belongs to; APP_BUILD is this script saying which build it is.
   If they differ the page is the stale half, so fetch a fresh one and run
   nothing — before the invite is read, before a socket opens.

   This has to stand entirely on its own. It cannot use guards.js or i18n.js:
   in a mixed page those are exactly the files that cannot be trusted to match.

   APP_BUILD is written by tools/sync-build.js and by nothing else.
══════════════════════════════════════════════ */
const APP_BUILD = "202612250728-d5614251";

function refuseToRunInAStalePage() {
  let builtFor = null;
  try { builtFor = new URL(document.currentScript.src).searchParams.get("v"); }
  catch (_) { /* no script address to read — nothing to compare */ }
  if (!builtFor || builtFor === APP_BUILD) return;

  /* `?r=` marks a page we already went to fetch. The address is new to every
     cache between here and the server, so it comes back current — unless the
     update has not finished arriving, in which case asking again would only
     loop. Say so instead. The invite, if there is one, rides along in the
     fragment and is still never sent anywhere. */
  const alreadyFetched = String(new URLSearchParams(location.search).get("r") || "").startsWith(APP_BUILD);
  if (alreadyFetched) showStalePageNotice();
  else location.replace(`${location.pathname}?r=${encodeURIComponent(APP_BUILD)}${location.hash}`);

  throw new Error(`Stale page: built for ${builtFor}, but this script is ${APP_BUILD}. Not starting.`);
}

/** Shown only when fetching a fresh page did not produce one. Plain DOM and
    both languages spelled out: nothing else can be assumed to have loaded. */
function showStalePageNotice() {
  const wrap = document.createElement("div");
  wrap.style.cssText =
    "font-family:system-ui,-apple-system,Segoe UI,Arial,sans-serif;background:#15151a;color:#e8e5de;" +
    "min-height:100vh;display:flex;flex-direction:column;align-items:center;justify-content:center;" +
    "gap:14px;text-align:center;padding:24px;box-sizing:border-box";
  const mn = document.createElement("p");
  mn.textContent = "Шинэчлэл татагдаж байна. Түр хүлээгээд дахин ачаална уу.";
  mn.style.cssText = "margin:0;font-size:16px;font-weight:600";
  const en = document.createElement("p");
  en.textContent = "An update is still arriving. Wait a moment, then reload.";
  en.style.cssText = "margin:0;font-size:14px;color:#9b98a4";
  const again = document.createElement("a");
  /* A new address each time, so a retry is never answered from a cache that
     stored the stale page under the last one. */
  again.href = `${location.pathname}?r=${encodeURIComponent(APP_BUILD)}.${Date.now()}${location.hash}`;
  again.textContent = "Дахин ачаалах / Reload";
  again.style.cssText = "margin-top:6px;padding:10px 18px;border-radius:8px;background:#7fa8d4;color:#12121a;text-decoration:none;font-size:14px";
  wrap.append(mn, en, again);
  document.body.replaceChildren(wrap);
}

refuseToRunInAStalePage();

/* Wire-protocol primitives — invite links, key derivation, chunk framing.
   See protocol.js; it is loaded before this file and covered by test/. */
const DC = window.DCProtocol;

/* Derived connection facts and the safety decisions. Both are pure and tested
   directly — see connstats.js and guards.js, and test/ for what they promise. */
const DCS = window.DCStats;
const G   = window.DCGuards;

/* ── Read hash immediately ───────────────────── */
const _invite        = DC.parseInviteHash(location.hash);
const _autoSessionId = _invite.sessionId;
const _autoToken     = _invite.token;
const _autoSecret    = _invite.secret;
const _isAutoJoin    = _invite.isInvite;

/* Opened inside another app's own browser — Facebook's, Instagram's — where a
   link sent through that app lands by default. Until the person says where to
   go on, the invite stays in the address, so the app's "Open in browser"
   carries it across, and nothing joins: the seat is theirs, and it belongs to
   the browser they are about to open. See "Opened inside another app's
   browser" below. */
const _inApp = G.inAppBrowser({
  userAgent: navigator.userAgent, maxTouchPoints: navigator.maxTouchPoints, standalone: runningInstalled()
});
let inAppHold = Boolean(_inApp) && !inAppChosenHere();

function inAppChosenHere() {
  try { return sessionStorage.getItem("dc-inapp-continue") === "1"; } catch (_) { return false; }
}

if (_isAutoJoin && !inAppHold) history.replaceState({}, "", location.pathname);


/** Get a plain string from the current language */
function t(key) {
  return I18N[LANG][key] ?? I18N.en[key] ?? key;
}

/** Update all static DOM elements tagged with data-i18n / data-i18n-ph */
function applyI18n() {
  document.querySelectorAll("[data-i18n]").forEach(el => {
    const key = el.dataset.i18n;
    const val = I18N[LANG][key];
    if (typeof val === "string") el.textContent = val;
    if (key === "leaveHint" && typeof val === "function") el.textContent = val(noteFileMaxMb());
    else if (typeof val === "function" && "i18nArg" in el.dataset) el.textContent = val(el.dataset.i18nArg);
  });
  document.querySelectorAll("[data-i18n-ph]").forEach(el => {
    const key = el.dataset.i18nPh;
    const val = I18N[LANG][key];
    if (typeof val === "string") el.placeholder = val;
  });
  document.querySelectorAll("[data-i18n-aria]").forEach(el => {
    const val = I18N[LANG][el.dataset.i18nAria];
    if (typeof val === "string") el.setAttribute("aria-label", val);
  });
  document.querySelectorAll("[data-i18n-title]").forEach(el => {
    const val = I18N[LANG][el.dataset.i18nTitle];
    if (typeof val === "string") el.title = val;
  });
  // lang toggle active state
  document.querySelectorAll(".lang-btn").forEach(btn => {
    btn.classList.toggle("active", btn.dataset.lang === LANG);
  });
  // update document lang attribute
  document.documentElement.lang = LANG === "mn" ? "mn" : "en";
  // the tab's title names the app in this language: Өртөө or RelayLink
  drawTitle();
  // re-render session list so timeAgo labels update
  renderSessionList(_lastSessionList);
  drawPeople();
  // update voice record button title
  if (voiceRecordBtn) voiceRecordBtn.title = t("recordVoice");
  // update typing indicator if visible
  if (typingIndicator && !typingIndicator.classList.contains("hidden")) {
    typingIndicator.textContent = t("peerTyping");
  }
  // the path badge carries a translated label and tooltip — redraw both
  renderConnectionPath(_lastPath);
}

/* ── Language switcher ───────────────────────── */
document.querySelectorAll(".lang-btn").forEach(btn => {
  btn.onclick = () => {
    LANG = btn.dataset.lang;
    /* Storage blocked: the choice still holds, until the page is closed. */
    try { localStorage.setItem("lang", LANG); } catch (_) {}
    applyI18n();
  };
});

/* ── DOM refs ────────────────────────────────── */
const lobbyScreen      = document.getElementById("lobbyScreen");
const chatScreen       = document.getElementById("chatScreen");
const sessionIdInput   = document.getElementById("sessionId");
const createBtn        = document.getElementById("createBtn");
const createOpenBtn    = document.getElementById("createOpenBtn");
const createCodeBtn    = document.getElementById("createCodeBtn");
const codeOverlay      = document.getElementById("codeOverlay");
const codeTitle        = document.getElementById("codeTitle");
const codeHint         = document.getElementById("codeHint");
const codeInput        = document.getElementById("codeInput");
const codeConfirmBtn   = document.getElementById("codeConfirmBtn");
const codeCancelBtn    = document.getElementById("codeCancelBtn");
const createInfo       = document.getElementById("createInfo");    // the Create tab's own news: creating, the PIN, the room expiring
const lobbyStatus      = document.getElementById("lobbyStatus");   // news for every tab: the server waking, joining, a join failing
const roomsCount       = document.getElementById("roomsCount");
const sessionsList     = document.getElementById("sessionsList");
const refreshBtn       = document.getElementById("refreshBtn");
const pinOverlay       = document.getElementById("pinOverlay");
const pinSessionLabel  = document.getElementById("pinSessionLabel");
const pinInput         = document.getElementById("pinInput");
const pinJoinBtn       = document.getElementById("pinJoinBtn");
const pinCancelBtn     = document.getElementById("pinCancelBtn");
const pinError         = document.getElementById("pinError");
const chatSessionLabel = document.getElementById("chatSessionLabel");
const connectionQuality= document.getElementById("connectionQuality");
const connectionState  = document.getElementById("connectionState");
const connectionPath   = document.getElementById("connectionPath");
const statsBar         = document.getElementById("statsBar");
const leaveBtn         = document.getElementById("leaveBtn");
const chatMessages     = document.getElementById("chatMessages");
const newMessagesBtn   = document.getElementById("newMessagesBtn");   // see scrollBottom
const typingIndicator  = document.getElementById("typingIndicator");
const messageInput     = document.getElementById("messageInput");
const messageCounter   = document.getElementById("messageCounter");
const srAnnouncer      = document.getElementById("srAnnouncer");
const sendBtn          = document.getElementById("sendBtn");
const attachBtn        = document.getElementById("attachBtn");
const attachMenu       = document.getElementById("attachMenu");
const sendLocationBtn  = document.getElementById("sendLocationBtn");   // see "My location, sent by choice"
const sendImageBtn     = document.getElementById("sendImageBtn");
const sendFileBtn      = document.getElementById("sendFileBtn");
const imageInput       = document.getElementById("imageInput");
const fileInput        = document.getElementById("fileInput");
const voiceRecordBtn   = document.getElementById("voiceRecordBtn");
const voiceCallBtn     = document.getElementById("voiceCallBtn");
const videoCallBtn     = document.getElementById("videoCallBtn");
const whereBtn         = document.getElementById("whereBtn");
const callOverlay      = document.getElementById("callOverlay");
const callStatusLabel  = document.getElementById("callStatusLabel");
const remoteVideo      = document.getElementById("remoteVideo");
const screenVideo      = document.getElementById("screenVideo");
const screenVolume     = document.getElementById("screenVolume");
const screenVolumeRange = document.getElementById("screenVolumeRange");
const musicCard        = document.getElementById("musicCard");
const musicBtn         = document.getElementById("musicBtn");
const musicVolumeRange = document.getElementById("musicVolumeRange");
const localVideo       = document.getElementById("localVideo");
const toggleMuteBtn    = document.getElementById("toggleMuteBtn");
const toggleCamBtn     = document.getElementById("toggleCamBtn");
const flipCamBtn       = document.getElementById("flipCamBtn");
const speakerBtn       = document.getElementById("speakerBtn");
const shareBtn         = document.getElementById("shareBtn");
const callStats        = document.getElementById("callStats");
const callMicNote      = document.getElementById("callMicNote");      // see "A microphone the phone has paused"
const callTapToHear    = document.getElementById("callTapToHear");    // see playRemoteCallMedia
const endCallBtn       = document.getElementById("endCallBtn");
const senderName       = document.getElementById("senderName");
const leaveMessage     = document.getElementById("leaveMessage");
const leaveFileBtn     = document.getElementById("leaveFileBtn");
const leaveFile        = document.getElementById("leaveFile");
const leaveFileName    = document.getElementById("leaveFileName");
const leaveSendBtn     = document.getElementById("leaveSendBtn");
const leaveStatus      = document.getElementById("leaveStatus");
const leaveLocation    = document.getElementById("leaveLocation");
const callRequestModal = document.getElementById("callRequestModal");
const callRequestTitle = document.getElementById("callRequestTitle");
const callRequestIcon  = document.getElementById("callRequestIcon");
const callAcceptBtn    = document.getElementById("callAcceptBtn");
const callDeclineBtn   = document.getElementById("callDeclineBtn");
const keyVerifyDropdown = document.getElementById("keyVerifyDropdown");
const keyVerifyBtn   = document.getElementById("keyVerifyBtn");
const keyVerifyIcon  = document.getElementById("keyVerifyIcon");
const factWhoCanRead      = document.getElementById("factWhoCanRead");
const factCipherValue     = document.getElementById("factCipherValue");
const factCallsValue      = document.getElementById("factCallsValue");
const factPathValue       = document.getElementById("factPathValue");
const relayRow            = document.getElementById("relayRow");
const relayToggle         = document.getElementById("relayToggle");
const factYourIpValue     = document.getElementById("factYourIpValue");
const factPeerIpValue     = document.getElementById("factPeerIpValue");
const factYourDeviceValue = document.getElementById("factYourDeviceValue");
const factPeerDeviceValue = document.getElementById("factPeerDeviceValue");
const keyVerifyCode  = document.getElementById("keyVerifyCode");
const keyVerifyHint  = document.getElementById("keyVerifyHint");
const keyVerifyInput = document.getElementById("keyVerifyInput");
const keyVerifyStatus= document.getElementById("keyVerifyStatus");
const peopleSection  = document.getElementById("peopleSection");   // see "SAVED PEOPLE"
const peopleList     = document.getElementById("peopleList");
const saveOverlay    = document.getElementById("saveOverlay");
const saveTitle      = document.getElementById("saveTitle");
const saveHint       = document.getElementById("saveHint");
const saveNameInput  = document.getElementById("saveNameInput");
const saveCancelBtn  = document.getElementById("saveCancelBtn");
const saveConfirmBtn = document.getElementById("saveConfirmBtn");
const knockBtn       = document.getElementById("knockBtn");          // see "KNOCKS"
const knockIcon      = document.getElementById("knockIcon");
const knockLabel     = document.getElementById("knockLabel");
const mailOverlay    = document.getElementById("mailOverlay");       // see "WAITING MESSAGES"
const mailTitle      = document.getElementById("mailTitle");
const mailHint       = document.getElementById("mailHint");
const mailList       = document.getElementById("mailList");
const mailInput      = document.getElementById("mailInput");
const mailSendBtn    = document.getElementById("mailSendBtn");
const mailCloseBtn   = document.getElementById("mailCloseBtn");
const mailClearBtn   = document.getElementById("mailClearBtn");
const mailAttachBtn  = document.getElementById("mailAttachBtn");
const mailFileInput  = document.getElementById("mailFileInput");
const inboxPane      = document.getElementById("inboxPane");         // see "OWNER INBOX"
const inboxList      = document.getElementById("inboxList");
const inboxClearBtn  = document.getElementById("inboxClearBtn");
const inboxCount     = document.getElementById("inboxCount");
const panelMail      = document.getElementById("panelMail");
const noteOff        = document.getElementById("noteOff");
const leaveForm      = document.getElementById("leaveForm");
const ownerLink      = document.getElementById("ownerLink");
const ownerOverlay   = document.getElementById("ownerOverlay");
const ownerText      = document.getElementById("ownerText");
const ownerCodeBox   = document.getElementById("ownerCodeBox");
const ownerLockBox   = document.getElementById("ownerLockBox");
const ownerCodeInput = document.getElementById("ownerCodeInput");
const ownerForgetBtn = document.getElementById("ownerForgetBtn");
const ownerCopyBtn   = document.getElementById("ownerCopyBtn");
const ownerSetupBtn  = document.getElementById("ownerSetupBtn");
const ownerUseBtn    = document.getElementById("ownerUseBtn");
const ownerCloseBtn  = document.getElementById("ownerCloseBtn");

/* ── State ───────────────────────────────────── */
let ws              = null;
let pc              = null;
let callPc          = null;
let dataChannel     = null;
let inCall          = false;
let pendingCallVideo = false;
let currentSession  = null;
let isConnecting    = false;
let isHost          = false;
let iceQueue        = [];
let callIceQueue    = [];

let localStream     = null;
let remoteCallStream = null;
let isMuted         = false;
let isCamOff        = false;
let mediaRecorder   = null;
let voiceChunks     = [];
let voiceStream     = null;   // the live mic stream, so any path can release it
let voiceSession    = null;   // the room a recording belongs to
let voiceDiscard    = false;  // set when the result must be dropped, not sent
let voiceOpening    = false;  // the mic is being opened — a second press must wait

let statsInterval   = null;
let msgIdCounter    = 0;
/* Messages that wait for the link — see "MESSAGES THAT WAIT". */
let outbox          = [];      // [{ text, row }] written while the link was down, in order
let chatHadKey      = false;   // this chat has been connected: a message may wait for it
let chatWasGreen    = false;   // and was checked then: what waits goes only over a checked link
const sentText      = new WeakMap();   // a sent message's row → its text, until confirmed (pendingAcks)
const pendingAcks   = {};
let typingTimeout   = null;
let peerTyping      = false;

let _lastSessionList = [];  // cache for re-render on language change

/* Saved people — see "SAVED PEOPLE" below. Declared up here because
   applyI18n() draws the list while this file is still being read.

   people      everyone saved on this device, as G.savedPeople read them
   meeting     the one being met: from the tap on their name until leaving
   pendingMeet that tap's message, until the server answers it — sent again
               each time the link comes up, as a create is
   saveOffer   our offer to save each other, until they answer: { secret, name }
   saveAsked   their offer, while we are asked about it: { secret }
   saveDialog  the name dialog, while open: { mode, onConfirm, onCancel }
   forgetting  the room of the person whose row asks "Forget?"
   waitingForUs the rooms of those who tapped our name and wait for us now
   personMenuFor the room whose row shows Rename and Forget (personMenu)
   heldOpen    a long press opened that menu: the click its release may send
               is not a tap on the name
   quickCall   a call asked for from the row — { room, video } — placed once
               the chat with them is up (placeQuickCall) */
let people      = [];
let waitingForUs = new Set();
let personMenuFor = null;
let heldOpen    = false;
let quickCall   = null;
let meeting     = null;
let pendingMeet = null;
let saveOffer   = null;
let saveAsked   = null;
let saveDialog  = null;
let forgetting  = null;

/* Knocks — see "KNOCKS" below, declared up here for the same reason.

   knockSupported  this browser can be woken by a push at all
   knockKey        the server's public key to subscribe with; none, no knocks
   knockSub        this browser's push subscription, while alerts are on
   knockSent       the person being waited for was knocked on
   knockShared     this channel has told the other side where to knock
   savedInChat     the person saved in this chat, if one was           */
const knockSupported = "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
let knockKey    = null;
let knockSub    = null;
let knockSent   = false;
let knockShared = false;
let savedInChat = null;
let knockEarly  = null;   // their address, come before our side finished saving them
/* Inside the Өртөө app (Android) there is no browser push service: the app
   gives the page window.OrtooApp, and Portal — running beside it — carries
   the knocks. See "Knocks in the Өртөө app" below. */
let ortooApp = (() => {
  try { return window.OrtooApp && typeof window.OrtooApp.pushAddress === "function" ? window.OrtooApp : null; }
  catch (_) { return null; }
})();
/* The Windows app (an Edge window, ?app=windows) and the Mac app (a
   Chrome/Edge window, ?app=mac) have the same need: there
   Portal, installed with it, opens a door on this PC for this page alone
   (DESKTOP_BRIDGE, see csp.js) and shows the knocks as Windows notifications.
   It answers in the background, so the same calls as the phone's are made
   from what it last said. Not there (Portal not installed, or the browser
   was refused the local network): the browser's own push, as before. */
const DESKTOP_BRIDGE = "http://127.0.0.1:47801";
function desktopBridge() {
  let addr = "", asked = 0;
  const call = (method, path, body) => fetch(DESKTOP_BRIDGE + path, {
    method, cache: "no-store", ...(body ? { headers: { "Content-Type": "application/json" }, body } : {})
  });
  const refresh = () => {
    asked = Date.now();
    return call("GET", "/v1/address").then(r => {
      if (r.status === 200) return r.text().then(t => { addr = t; return true; });
      addr = "";
      return r.status === 204;
    });
  };
  return {
    refresh,
    pushAddress() { if (Date.now() - asked > 2000) refresh().catch(() => { addr = ""; }); return addr; },
    renewPush() {
      call("POST", "/v1/renew").catch(() => {});
      for (let i = 1; i <= 12; i++) setTimeout(() => refresh().catch(() => {}), i * 1000);
      return true;
    },
    portalOn: () => true, turnPortalOn() {}, notifyAllowed: () => true, askNotify() {},
    setPeople(json) { call("POST", "/v1/people", json).catch(() => {}); }
  };
}
/** Opened from the Windows or Mac app's icon (?app=windows / ?app=mac, kept
    for this window). Portal installed with either app opens the door. */
function openedAsDesktopApp() {
  try {
    if (["windows", "mac"].includes(new URLSearchParams(location.search).get("app"))) return true;
    return ["1", "windows", "mac"].includes(sessionStorage.getItem("ortooDesktopApp"));
  } catch (_) { return false; }
}
if (!ortooApp && openedAsDesktopApp()) {
  const bridge = desktopBridge();
  bridge.refresh().then(reached => {
    if (!reached) return;
    ortooApp = bridge;
    appKnocksResume();
    drawKnockSwitch();
  }).catch(() => { /* no Portal here: the browser's push */ });
}

/* Waiting messages — see "WAITING MESSAGES" below; declared up here because
   each person's row shows how many are new.

   mailStore    each person's conversation kept on this device, and the ids
                already taken (G.mailStore)
   mailOpenFor  the room whose conversation is open, if one is            */
let mailStore   = { v: 1, threads: {}, seen: {} };
let mailOpenFor = null;

/* Last known connection path, so the header badge can be redrawn in the new
   language. Declared here rather than beside renderConnectionPath(): applyI18n()
   runs while this file is still parsing and reads it, which a `let` further down
   would refuse — the badge is translated, so it has to be reachable that early. */
let _lastPath = null;

/* What the shield's panel says about the two devices.

   _lastAddresses  from this browser's own connection statistics — nothing the
                   peer said goes into it
   peerDevice      what the other side said it is: two short codes. It can say
                   anything, so it is only ever shown through DCS.deviceLabel,
                   which turns known codes into words and everything else into
                   nothing
   peerInfoSent    this side has described itself on the current channel */
let _lastAddresses = null;
let peerDevice     = null;
let peerInfoSent   = false;

/* This device, described once. System and browser only — see describeDevice. */
const MY_DEVICE = DCS.describeDevice({ userAgent: navigator.userAgent, maxTouchPoints: navigator.maxTouchPoints });

const recvBuffers = {};

/* The server has dropped this chat's room — the other side's link to it went,
   or ours did. The chat carries on directly between the phones, but nothing
   can be repaired through the server any more. See G.serverLeaveEndsChat. */
let serverRoomGone = false;

/* ── Turned-away transfers ──────────────────
   A refused or abandoned transfer's chunks keep coming until the sender hears.
   They are dropped on arrival, not parked as orphans, and its transfer-done or
   transfer-abort says nothing more — the bubble already shows it failed.
   Ids only, and only the most recent few hundred.                          */
const refusedTransfers = new Set();
const REFUSED_REMEMBERED = 256;

function rememberRefused(id) {
  refusedTransfers.add(id);
  if (refusedTransfers.size > REFUSED_REMEMBERED) {
    refusedTransfers.delete(refusedTransfers.values().next().value);
  }
}

/* Our own transfers still sending, by id. A transfer-abort naming one of them
   means the other side turned it away: the send loop stops at the next chunk. */
const outgoingTransfers = new Map();

/* ── Early-chunk parking ────────────────────
   transfer-meta travels inside the encrypted e2e-dc envelope, so it is decrypted
   asynchronously, while binary chunks are handled synchronously. A chunk can
   therefore land before its metadata is registered. Park those here instead of
   dropping them; transfer-meta adopts them the moment it lands.               */
const orphanChunks     = {};
let   orphanChunkCount = 0;
const ORPHAN_CHUNK_MAX = 64;   // ~4 MB ceiling — the race window is a few chunks at most

/** Removes and returns chunks parked for `id` (empty array if none). */
function takeOrphanChunks(id) {
  const early = orphanChunks[id];
  if (!early) return [];
  delete orphanChunks[id];
  orphanChunkCount -= early.length;
  return early;
}

/* ── Blob URL memory management ─────────────
   Every createObjectURL() is tracked here.
   revokeTrackedBlobUrls() is called on leave
   so memory is freed when the chat closes.     */
const _trackedBlobUrls = [];
function trackBlobUrl(url) { _trackedBlobUrls.push(url); return url; }
function revokeTrackedBlobUrls() {
  while (_trackedBlobUrls.length) URL.revokeObjectURL(_trackedBlobUrls.pop());
}

/* ── In-app toast (replaces alert()) ────────
   type: "info" | "warn" | "error" | "ok"      */
function showToast(msg, type = "info") {
  const container = document.getElementById("dcToastContainer");
  if (!container) return;
  const toast = document.createElement("div");
  toast.className = `dc-toast dc-toast-${type}`;
  toast.textContent = msg;
  container.appendChild(toast);
  setTimeout(() => { toast.remove(); }, 4000);
}

/* ── Screen-reader announcements ────────────
   Bubbles are drawn silently: a screen reader found a new message only by
   going to look for one. What arrives from the other side, and every system
   note, is also written into a visually hidden live region, which reads it
   out. Only the last few lines are kept — it is a voice, not a history.    */
function announce(text) {
  if (!srAnnouncer || !text) return;
  const line = document.createElement("p");
  line.textContent = text;
  srAnnouncer.appendChild(line);
  while (srAnnouncer.childElementCount > 3) srAnnouncer.firstElementChild.remove();
}

/* ── Telling you something arrived ──────────
   A message, a file or a call that came while nobody was looking at this
   page — another tab or another app in front — arrived in silence: no sound,
   nothing in the tab's title, and an incoming call rang nobody.

     a message or file   while the page is not looked at: a short chime, a
                         buzz where the phone can, and "(2) Өртөө" in
                         the title — and on the installed app's icon — until
                         it is looked at again (noticeArrival)
     an incoming call    rings and buzzes for as long as it is asked, looked
                         at or not: a phone left on the table with its screen
                         kept on is the usual case (startIncomingRing)

   A browser lets a page make no sound until it has been touched, so the sound
   is readied at the first tap. A phone that has put the page to sleep — an
   iPhone with its screen off, or with Safari in the background — runs none of
   this until it wakes: only a notification sent through a server could reach
   it there, and this app has none.                                         */
const CHIME_GAP_MS = 1500;          // a burst of messages chimes once
const RING_EVERY_S = 3;             // a ring, quiet, the next ring
/* The caller gives up after CALL_RING_MS. A little longer here, so a hang-up
   that never arrived still ends the ringing (incomingRingTimedOut). */
const INCOMING_RING_MS = G.CALL_RING_MS + 5000;
const RING_BUZZ = Array.from({ length: 2 * Math.ceil(INCOMING_RING_MS / (RING_EVERY_S * 1000)) },
                             (_, i) => (i % 2 ? RING_EVERY_S * 1000 - 600 : 600));

let soundCtx    = null;     // made at the first tap: no page may make a sound before one
let unread      = 0;        // arrived while nobody was looking
let lastChimeAt = 0;
let ringing     = false;    // an incoming call is being asked
let ringOut     = null;     // the ring's own output — cut to silence it
let ringTimer   = null;

function readySound() {
  if (soundCtx && soundCtx.state === "closed") soundCtx = null;   // broke: start a fresh one
  if (soundCtx) {
    if (soundCtx.state === "suspended") soundCtx.resume().catch(() => {});
    return;
  }
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return;
  try { soundCtx = new Ctx(); } catch (_) { soundCtx = null; return; }
  /* The phone's speaker or headset went away under it (a call, Bluetooth):
     drop it, so the next tap makes a working one. */
  const mine = soundCtx;
  if (mine.addEventListener) mine.addEventListener("error", () => {
    if (soundCtx === mine) soundCtx = null;
    mine.close().catch(() => {});
  });
}
document.addEventListener("pointerdown", readySound, true);
document.addEventListener("keydown", readySound, true);

/** Plays once sound can be heard — never before the first tap. */
function withSound(play) {
  if (!soundCtx) return;
  if (soundCtx.state === "running") { play(); return; }
  soundCtx.resume().then(() => { if (soundCtx.state === "running") play(); }).catch(() => {});
}

/** One soft tone, `at` seconds from now on the sound's own clock, which keeps
    time in a background tab where timers are slowed. */
function tone(out, freq, at, len, peak) {
  const start = soundCtx.currentTime + at;
  const osc = soundCtx.createOscillator();
  const env = soundCtx.createGain();
  osc.type = "sine";
  osc.frequency.value = freq;
  env.gain.setValueAtTime(0.0001, start);
  env.gain.exponentialRampToValueAtTime(peak, start + 0.02);
  env.gain.exponentialRampToValueAtTime(0.0001, start + len);
  osc.connect(env);
  env.connect(out);
  osc.start(start);
  osc.stop(start + len + 0.05);
}

/** A buzz, on the phones that have one (Android). A hidden page gets none. */
function buzz(pattern) {
  try { if (navigator.vibrate) navigator.vibrate(pattern); } catch (_) {}
}

function lookedAt() {
  return !G.unattended({ visibility: document.visibilityState, focused: document.hasFocus() });
}

function drawTitle() {
  document.title = G.tabTitle({ base: t("appName"), unread, ringing });
  try {
    if (navigator.setAppBadge) (unread ? navigator.setAppBadge(unread) : navigator.clearAppBadge()).catch(() => {});
  } catch (_) {}
}

/** A message, a file or a missed call has arrived from the other side. */
function noticeArrival() {
  noteCallChat();                     // the call may be covering the chat
  if (lookedAt()) return;
  unread++;
  drawTitle();
  const now = Date.now();
  if (now - lastChimeAt < CHIME_GAP_MS) return;
  lastChimeAt = now;
  withSound(() => {
    tone(soundCtx.destination, 880, 0, 0.18, 0.12);
    tone(soundCtx.destination, 1320, 0.12, 0.3, 0.1);
  });
  buzz(120);
}

/** Looked at again: what came is seen. */
function markSeen() {
  if (!unread || !lookedAt()) return;
  unread = 0;
  drawTitle();
}
document.addEventListener("visibilitychange", markSeen);
window.addEventListener("focus", markSeen);

/** An incoming call is being asked. */
function startIncomingRing() {
  stopIncomingRing();
  ringing = true;
  drawTitle();
  withSound(() => {
    if (!ringing || ringOut) return;           // answered while the sound was waking
    ringOut = soundCtx.createGain();
    ringOut.connect(soundCtx.destination);
    for (let s = 0; s * 1000 < INCOMING_RING_MS; s += RING_EVERY_S) {
      tone(ringOut, 660, s, 0.4, 0.15);
      tone(ringOut, 880, s + 0.45, 0.4, 0.15);
    }
  });
  buzz(RING_BUZZ);
  ringTimer = setTimeout(incomingRingTimedOut, INCOMING_RING_MS);
}

/** Answered, turned down, or over: the ringing stops, all of it. */
function stopIncomingRing() {
  clearTimeout(ringTimer);
  ringTimer = null;
  if (ringOut) { try { ringOut.disconnect(); } catch (_) {} ringOut = null; }
  if (!ringing) return;
  ringing = false;
  buzz(0);
  drawTitle();
}

/** Still asked after the caller has surely given up: their hang-up was lost
    on the way. It is the missed call it would have been. */
function incomingRingTimedOut() {
  ringTimer = null;
  if (callRequestModal.classList.contains("hidden")) { stopIncomingRing(); return; }
  endCall(false);
  appendSys(t("sysMissedCall"));
  noticeArrival();
}

/* ── Reconnect / back-to-lobby button ───────
   Shown in chat when the peer disconnects.    */
function showReconnectButton() {
  /* Shown whenever a chat has ended, however it ended: nothing left to keep
     the screen on for — and what waited for the link has nothing to wait for. */
  keepScreenOn(false);
  settleOutbox();
  /* The channel closing and the server's notice can both arrive for one
     ending; one button is enough. */
  if (chatMessages.querySelector(".reconnect-sys-wrap")) return;
  const wrap = document.createElement("div");
  wrap.className = "reconnect-sys-wrap";
  const btn = document.createElement("button");
  btn.className = "reconnect-sys-btn";
  btn.textContent = t("reconnectBtn");
  btn.onclick = () => leaveBtn.click();
  wrap.appendChild(btn);
  chatMessages.appendChild(wrap);
  scrollBottom();
}

/* ══════════════════════════════════════════════
   E2E ENCRYPTION  (ECDH P-256 → HKDF → AES-GCM 256)
   ─────────────────────────────────────────────
   App-layer key for text, photos, files, voice notes and call signaling on the
   data channel. Voice/video media rides WebRTC's own DTLS-SRTP.

   Plain ECDH alone cannot detect a man-in-the-middle: the signaling server sees
   both public keys and could swap in its own. Two defences:

     Link joins  — the host's browser mints a random room secret, carries it in
                   the invite-link fragment (never sent to the server) and mixes
                   it into HKDF. An attacker without the secret derives a
                   different key, so the confirmation below fails and the chat
                   never opens. No user action required.
     PIN joins   — no shared secret exists, so we fall back to plain ECDH and the
                   manual verification code. The UI says plainly which one you
                   got, so a forced downgrade is visible rather than silent.

   The host cannot know in advance how the guest will join, so it derives BOTH
   candidate keys and lets the guest's confirmation packet select one.

   Flow:
     1. dataChannel.onopen → e2eInit() → e2e-pubkey exchange
     2. both sides derive; guest sends e2e-confirm sealed with its key
     3. host tries each candidate, adopts the one that opens it, confirms back
     4. neither opens → e2e-fail, channel stays shut
══════════════════════════════════════════════ */

let e2eKey      = null;   // CryptoKey AES-GCM 256 (derived, after confirmation)
let e2eKeyPair  = null;   // ECDH ephemeral key pair
let e2eReady    = false;
let e2eVerifyCode = "";
let e2eVerified = false;
let e2eLocalPubRaw = null;

let roomSecret       = null;   // host: minted locally; guest: read from invite link
let pendingRoomSecret = null;  // secret for the join currently in flight
let e2eCandidates    = null;   // host only: { secure, plain } awaiting selection
let e2eKeyPending    = null;   // guest only: key awaiting the host's confirmation
let e2eSecureMode    = false;  // true = room secret authenticated this exchange
let e2ePendingConfirm = null;  // confirm that landed before derivation finished
let e2ePeerKeySeen   = false;  // a peer public key has arrived on this channel
let e2eConfirmTimer  = null;
let e2eSendSeq       = 0;                 // the number our last sealed message carried
let e2eRecvSeen      = DC.sealWindow();   // the other side's numbers already taken (DC.takeSeal)

/** Who seals what: this side and the other, bound into every seal so a
    message cannot be handed back to the side that sent it (DC.messageAad). */
function myRole() {
  return isHost ? "h" : "g";
}

function peerRole() {
  return isHost ? "g" : "h";
}

/* ── Code rooms (SPAKE2) ──────────────────────
   A code room agrees its key from a secret word with SPAKE2 (see pake.js)
   instead of plain ECDH. Both sides must run the same path, so the kind is
   remembered for the life of the room. */
const PAKE = window.DCPake;
let roomKind       = "pin";   // "pin" | "open" | "code" — set on create and on join
let pakeCode       = null;    // the secret word for this room (never sent to the server)
let pakeStarted    = null;    // our SPAKE2 start(): { state, message }
let pakeSession    = null;    // our SPAKE2 finish(): awaiting the peer's confirmation
let keyAgreement   = "ECDH";  // how the live key was agreed — for the shield panel
/* Host-side guard on wrong-code guesses; the server cannot see the word, so it
   cannot rate-limit it. See guards.js codeAttemptState. */
let wordMatched    = false;   // this channel's SPAKE2 succeeded: a real chat, not an attempt
let roomReadyInfo  = null;    // what session-created said, to draw the ready panel again
let hostKey        = null;    // the server's proof that this page is the room's host — never in a link
let reclaimPending = false;   // our link dropped while hosting a waiting room: take it back on reconnecting
let reclaimRedraw  = false;   // and the panel is not on screen — this page was opened fresh
let guestKey       = null;    // the server's proof that this page is the room's guest — never in a link
let seatPending    = false;   // our link dropped mid-chat: the server keeps our seat; take it back on reconnecting
let peerServerAway = false;   // the other side's link to the server dropped: repairs through it wait for its return
let codeFailures   = 0;
let codeLockedUntil = 0;

const E2E_CONFIRM_TIMEOUT_MS = 15_000;

const makeRoomSecret = DC.makeRoomSecret;

async function e2eInit() {
  e2eVerifyCode = "";
  e2eVerified = false;
  e2eSecureMode = false;
  e2eLocalPubRaw = null;
  e2eCandidates = null;
  e2eKeyPending = null;
  e2ePendingConfirm = null;
  e2ePeerKeySeen = false;
  /* A new channel is a new introduction. */
  peerDevice   = null;
  peerInfoSent = false;
  updateKeyVerifyUi();
  e2eKeyPair = await crypto.subtle.generateKey(
    { name: "ECDH", namedCurve: "P-256" },
    false,
    ["deriveKey", "deriveBits"]
  );
  const pubJwk = await crypto.subtle.exportKey("jwk", e2eKeyPair.publicKey);
  e2eLocalPubRaw = await crypto.subtle.exportKey("raw", e2eKeyPair.publicKey);
  // Send over already-open data channel (raw, not through dcSend so we bypass e2eReady guard)
  if (dataChannel && dataChannel.readyState === "open") {
    dataChannel.send(JSON.stringify({ type: "e2e-pubkey", key: pubJwk }));
  }
}

/** ECDH → HKDF → AES-GCM. `secret` (or its absence) changes the resulting key. */
function deriveKeyWith(peerPub, secret) {
  return DC.deriveSharedKey(e2eKeyPair.privateKey, peerPub, secret);
}

/* The confirmation carries the verification code, binding it to both public
   keys — a relayed copy from a different exchange will not match. */
async function sealConfirm(key) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const pt = new TextEncoder().encode(JSON.stringify({ v: "confirm-1", code: e2eVerifyCode }));
  const ct = await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: DC.confirmAad(myRole()) }, key, pt);
  return {
    type: "e2e-confirm",
    ct: btoa(String.fromCharCode(...new Uint8Array(ct))),
    iv: btoa(String.fromCharCode(...iv))
  };
}

async function opensConfirm(key, ctB64, ivB64) {
  try {
    const from64 = (s) => Uint8Array.from(atob(s), c => c.charCodeAt(0));
    const pt = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: from64(ivB64), additionalData: DC.confirmAad(peerRole()) }, key, from64(ctB64));
    const obj = JSON.parse(new TextDecoder().decode(pt));
    return Boolean(obj) && obj.v === "confirm-1" && obj.code === e2eVerifyCode;
  } catch (_) { return false; }
}

function armConfirmTimeout() {
  clearTimeout(e2eConfirmTimer);
  e2eConfirmTimer = setTimeout(() => { if (!e2eReady) e2eFailClosed(); }, E2E_CONFIRM_TIMEOUT_MS);
}

/** Adopt the agreed key and open the chat. `secure` = room secret authenticated it. */
function e2eActivate(key, secure) {
  clearTimeout(e2eConfirmTimer);
  clearConnectWatch();
  keepScreenOn(true);    // a late connection after the give-up note let the screen go
  e2eKey        = key;
  e2eSendSeq    = 0;                 // a new key counts its messages afresh
  e2eRecvSeen   = DC.sealWindow();
  e2eReady      = true;
  e2eSecureMode = secure;
  e2eVerified   = secure;   // the link secret already proves there is no middleman
  chatHadKey    = true;
  takeBackUnsent();         // a new link: what the last one never confirmed goes again
  sendBtn.disabled      = false;
  voiceCallBtn.disabled = false;
  videoCallBtn.disabled = false;
  updateKeyVerifyUi();
  /* The one thing the chat says about connecting, and it says it here — once
     the key is agreed — rather than when the channel opens. "Connected" then
     always means the chat can be used, and a channel that fails the key check
     never gets to claim it.

     Three lines used to be written on every join: the transport, "setting up
     encryption…", and the verification code. That was more than anyone read.
     How the chat was verified is the shield's job now; the code is in its
     panel. */
  appendSys(t("sysConnected"));
  maybeOfferSave();
  placeQuickCall();                // a call asked for from a saved person's row

  /* The guest introduces itself; the host answers when that arrives (see the
     peer-info case). Not both at once: the host reaches this line before it
     has sent the confirmation that makes the guest ready, and an envelope that
     overtook the confirmation would be dropped on arrival — the guest would
     never learn what it is talking to. The guest only gets here because the
     host is already listening. Where to knock for us goes the same way, and
     so does whatever waited for the link. */
  if (!isHost) { sendPeerInfo(); shareKnockAddress(); rotateMailKey(); flushOutbox(); }
}

/** Tells the other side which system and browser this is — once per channel,
    and only inside the encrypted envelope. */
function sendPeerInfo() {
  if (peerInfoSent) return;
  peerInfoSent = true;
  dcSendE2e({ type: "peer-info", os: MY_DEVICE.os, browser: MY_DEVICE.browser }).catch(() => {});
}

/* ══════════════════════════════════════════════
   CODE ROOMS — SPAKE2 over the data channel
   ─────────────────────────────────────────────
   Symmetric: each side sends its message, answers the peer's message with a
   confirmation tag, and verifies the peer's tag. Matching words → the same key,
   authenticated, so the shield goes green with nothing to compare by hand. A
   wrong word → the tags do not verify and the channel never opens. The word
   itself never travels; only public values do (see pake.js, guards.js).
══════════════════════════════════════════════ */

/** Clears everything a code handshake holds. Called whenever a channel resets. */
function pakeReset() {
  pakeStarted = null;
  pakeSession = null;
}

/** Start the exchange when the channel opens. Both sides call this. */
async function pakeBegin() {
  pakeReset();
  wordMatched = false;
  updateKeyVerifyUi();
  appendSys(t("e2eWaiting"));

  /* Host holds the gate: a stranger cannot be let on for an endless stream of
     guesses. If locked from earlier wrong attempts, do not even start. */
  if (isHost) {
    const lock = G.codeAttemptState({ failures: codeFailures, lockedUntil: codeLockedUntil, now: Date.now() });
    /* A lock that has run out starts the count afresh — see codeAttemptState. */
    codeFailures = lock.failures;
    codeLockedUntil = lock.until;
    if (lock.locked) { pakeFailClosed(true); return; }
  }
  if (!PAKE || !pakeCode || !currentSession) { pakeFailClosed(false); return; }

  try {
    pakeStarted = PAKE.start(isHost ? "host" : "guest", pakeCode, currentSession.sessionId);
    /* Raw send: the handshake runs before any key exists. */
    dataChannel.send(JSON.stringify({ type: "pake-msg", msg: pakeStarted.message }));
  } catch (err) {
    console.error("SPAKE2 start failed:", err);
    pakeFailClosed(false);
  }
}

/** The peer's SPAKE2 message arrived. Derive, and answer with our tag. */
async function handlePakeMessage(data) {
  if (!pakeStarted || pakeSession) return;   // not started, or already answered
  try {
    pakeSession = PAKE.finish(pakeStarted.state, data.msg);
    dataChannel.send(JSON.stringify({ type: "pake-confirm", tag: pakeSession.confirmToSend }));
  } catch (err) {
    /* An invalid point, or a degenerate shared value — never an honest peer. */
    console.warn("SPAKE2 message rejected:", err && err.message);
    pakeFailClosed(false);
  }
}

/** The peer's confirmation tag arrived. If it verifies, the word matched. */
async function handlePakeConfirm(data) {
  if (!pakeSession) return;
  if (!pakeSession.verifyPeerConfirm(String(data.tag || ""))) {
    pakeFailClosed(false);
    return;
  }
  try {
    const key = await crypto.subtle.importKey(
      "raw", pakeSession.sessionKey, { name: "AES-GCM" }, false, ["encrypt", "decrypt"]);
    codeFailures = 0;             // a success clears the host's wrong-guess count
    wordMatched = true;
    keyAgreement = "SPAKE2";
    pakeReset();
    /* Authenticated by the shared word, exactly like the invite-link secret. */
    e2eActivate(key, true);
  } catch (err) {
    console.error("SPAKE2 key import failed:", err);
    pakeFailClosed(false);
  }
}

/**
 * The code handshake failed — a wrong word, a tampered message, or the lockout.
 * The channel never opens. The guest returns to the lobby so they can try again;
 * the host counts the miss and, past the limit, locks the room for a cooldown.
 */
function pakeFailClosed(locked) {
  pakeReset();
  keyAgreement = "ECDH";
  e2eReady = false; e2eVerified = false; e2eSecureMode = false;
  sendBtn.disabled = true; voiceCallBtn.disabled = true; videoCallBtn.disabled = true;
  updateKeyVerifyUi();

  if (isHost && !locked) {
    codeFailures++;
    const lock = G.codeAttemptState({ failures: codeFailures, lockedUntil: codeLockedUntil, now: Date.now() });
    if (lock.locked) codeLockedUntil = lock.until;
  }

  if (isHost) {
    /* Turn this guest away — the server frees the seat and keeps the room —
       and go back to waiting, for the next attempt or the right one. This
       used to stay on a dead chat screen while the guest's leaving deleted
       the room, so "try again" could only ever find "not found". */
    /* Locked: the guest is told so, and for how long — it used to hear only
       that we had gone, and the right word arriving now could not know to wait. */
    const lockedFor = G.codeLockSecondsLeft(codeLockedUntil, Date.now());
    if (currentSession) wsSend({ type: "release-guest", sessionId: currentSession.sessionId,
                                 ...(lockedFor ? { reason: "locked", retryIn: lockedFor } : {}) });
    returnToWaitingRoom(lockedFor ? "codeLocked" : "codeWrongHost");
  } else {
    /* Guest: back to the lobby, where the room is listed again — unless the
       host's "locked" already took us there (turnedAwayLocked). */
    showToast(t("codeWrong"), "error");
    appendSys(t("codeWrong"));
    setTimeout(() => { if (!e2eReady && currentSession) leaveBtn.click(); }, 1200);
  }
}

/**
 * A code room's host turned us away because the room is locked, after too
 * many wrong words. Said — with how long to wait — instead of "the other side
 * left", then back to the lobby, where it is said again: the right word,
 * arriving during the lock, used to have no way to know it should wait.
 */
function turnedAwayLocked(retryIn) {
  const text = I18N[LANG].codeLockedGuest(G.lockMinutes(retryIn));
  if (dataChannel) dataChannel.onclose = null;     // its closing is not news now
  showToast(text, "error");
  appendSys(text);
  setTimeout(() => {
    if (e2eReady) return;
    if (currentSession) leaveBtn.click();
    const note = document.createElement("span");
    note.style.color = "var(--orange)";
    note.textContent = `🔒 ${text}`;
    lobbyStatus.replaceChildren(note);
  }, 1200);
}

/**
 * A code room's host, back to waiting after an attempt that did not become a
 * chat — a wrong word, or a guest who left first. The room is still on the
 * server (see release-guest, guest-left); the ready panel is drawn again with
 * a note to say what happened. Called twice for one attempt — the host's own
 * failure, then the server's guest-left — the second changes nothing.
 */
function returnToWaitingRoom(noteKey) {
  const alreadyWaiting = chatScreen.classList.contains("hidden");
  wordMatched = false;
  clearConnectWatch();
  /* Our own closing must not run the channel's close handler: it would write
     "connection closed" into a chat nobody is in, and let the screen sleep. */
  if (dataChannel) dataChannel.onclose = null;
  endCall(false);
  closePeerConnection();
  if (alreadyWaiting && !noteKey) { disarmBackGuard(); return; }
  chatScreen.classList.add("hidden");
  lobbyScreen.classList.remove("hidden");
  disarmBackGuard();               // with the chat off screen — see leaveBtn
  document.getElementById("langSwitcher").style.display = "";
  showLobbyTab("create");
  if (roomReadyInfo) showRoomReady(roomReadyInfo);
  if (noteKey) {
    const note = document.createElement("div");
    note.style.cssText = "text-align:center;color:var(--orange);margin-bottom:12px";
    note.textContent = `⚠️ ${t(noteKey)}`;
    createInfo.prepend(note);
  }
  keepScreenOn(true);              // still hosting: a lock now would take the room
  saveHostRoom();
}

/** Refuse to open the channel. Better a dead chat than a silently readable one. */
function e2eFailClosed() {
  clearTimeout(e2eConfirmTimer);
  e2eKey = null; e2eKeyPending = null; e2eCandidates = null; e2ePendingConfirm = null;
  e2eReady = false; e2eVerified = false; e2eSecureMode = false;
  e2ePeerKeySeen = false;
  sendBtn.disabled      = true;
  voiceCallBtn.disabled = true;
  videoCallBtn.disabled = true;
  updateKeyVerifyUi();
  appendSys(t("e2eMismatch"));
  showToast(t("e2eMismatch"), "error");
}

async function e2eDeriveKey(peerPubJwk) {
  try {
    const peerPub = await crypto.subtle.importKey(
      "jwk", peerPubJwk,
      { name: "ECDH", namedCurve: "P-256" },
      true,   // extractable only to compute fingerprint
      []
    );
    const peerRaw = await crypto.subtle.exportKey("raw", peerPub);
    e2eVerifyCode = await makeSharedVerificationCode(e2eLocalPubRaw, peerRaw);
    updateKeyVerifyUi();

    if (isHost) {
      /* Guest may hold the room secret (invite link) or not (PIN). Prepare both
         — except in a saved person's room, where the secret is the only way in
         and a key without it is someone else (G.mayUsePlainKey). */
      e2eCandidates = {
        secure: roomSecret ? await deriveKeyWith(peerPub, roomSecret) : null,
        plain:  G.mayUsePlainKey(roomKind) ? await deriveKeyWith(peerPub, null) : null
      };
    } else {
      e2eKeyPending = await deriveKeyWith(peerPub, roomSecret);
      e2eSecureMode = Boolean(roomSecret);
      dataChannel.send(JSON.stringify(await sealConfirm(e2eKeyPending)));
    }
    armConfirmTimeout();

    /* A confirm can arrive while the derivation above is still running. */
    if (e2ePendingConfirm) {
      const queued = e2ePendingConfirm;
      e2ePendingConfirm = null;
      await handleE2eConfirm(queued);
    }
  } catch (err) {
    console.error("E2E key derivation failed:", err);
    e2eReady = false;
    sendBtn.disabled = true;
    appendSys(t("e2eFailed"));
  }
}

async function handleE2eConfirm(data) {
  if (e2eReady) return;

  if (isHost) {
    if (!e2eCandidates) { e2ePendingConfirm = data; return; }
    const { secure, plain } = e2eCandidates;
    if (secure && await opensConfirm(secure, data.ct, data.iv)) {
      e2eCandidates = null;
      e2eActivate(secure, true);
    } else if (plain && await opensConfirm(plain, data.ct, data.iv)) {
      e2eCandidates = null;
      e2eActivate(plain, false);
    } else {
      /* Neither key opens it: a middleman swapped keys, or the peer is running
         an incompatible build. Either way, do not open the channel. */
      e2eCandidates = null;
      dcSend({ type: "e2e-fail" });
      e2eFailClosed();
      return;
    }
    dataChannel.send(JSON.stringify(await sealConfirm(e2eKey)));
  } else {
    if (!e2eKeyPending) { e2ePendingConfirm = data; return; }
    const key = e2eKeyPending;
    e2eKeyPending = null;
    if (await opensConfirm(key, data.ct, data.iv)) e2eActivate(key, e2eSecureMode);
    else e2eFailClosed();
  }
}

/* `aad`: who sealed it and its place (DC.messageAad, DC.chunkAad) — checked
   on opening, never sent. */
async function e2eEncrypt(plaintext, aad) {
  const iv      = crypto.getRandomValues(new Uint8Array(12));
  const encoded = new TextEncoder().encode(plaintext);
  const ct      = await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: aad }, e2eKey, encoded);
  const b64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf)));
  return { ct: b64(ct), iv: b64(iv) };
}

async function e2eDecrypt(ctB64, ivB64, aad) {
  const from64 = (s) => Uint8Array.from(atob(s), c => c.charCodeAt(0));
  const plain  = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: from64(ivB64), additionalData: aad },
    e2eKey,
    from64(ctB64)
  );
  return new TextDecoder().decode(plain);
}

async function e2eEncryptBytes(data, aad) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const input = data instanceof ArrayBuffer ? data : data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength);
  const ct = await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: aad }, e2eKey, input);
  return { iv, ct: new Uint8Array(ct) };
}

async function e2eDecryptBytes(ct, iv, aad) {
  const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv, additionalData: aad }, e2eKey, ct);
  return new Uint8Array(plain);
}

const E2E_BIN_IV_LEN = DC.E2E_BIN_IV_LEN;

/** Send JSON over the data channel inside the same E2E envelope as text —
    numbered, and sealed as ours (DC.messageAad). */
async function dcSendE2e(obj) {
  if (!dcReady() || !e2eReady) return false;
  const n = ++e2eSendSeq;
  const { ct, iv } = await e2eEncrypt(JSON.stringify(obj), DC.messageAad(myRole(), n, "e2e-dc"));
  dataChannel.send(JSON.stringify({ type: "e2e-dc", ct, iv, n }));
  return true;
}

/** Call signaling rides inside the E2E data-channel envelope. */
function dcSendCallSignal(obj) {
  return dcSendE2e(obj);
}

/* The Raspberry Pi at home, through Tailscale Funnel (see deploy/pi) — the
   app's one server. It never sleeps, so nobody waits for it to wake. */
const DEFAULT_SERVER_URL = "https://raspberrypi.vulture-manta.ts.net/dc";
const SERVER_URL = window.DIRECT_CONNECTION_SERVER_URL ||
  (["localhost", "127.0.0.1"].includes(location.hostname)
    ? `${location.protocol}//${location.hostname}:3000`
    : DEFAULT_SERVER_URL);
const WS_URL = SERVER_URL.replace(/^http/, "ws");
/* The owner's lock (protocol.js) — or, for a test page, one it names itself.
   See "OWNER INBOX". */
const OWNER_LOCK = DC.parseLock(window.DIRECT_CONNECTION_OWNER_LOCK) ? window.DIRECT_CONNECTION_OWNER_LOCK : DC.OWNER_LOCK;
const CHUNK_SIZE    = 65536;
const MAX_P2P_FILE_BYTES = 150 * 1024 * 1024; // 150 MB hard cap for P2P transfers
/* What may be arriving at once: two maximum-size files side by side. */
const INCOMING_BUDGET_BYTES = 2 * MAX_P2P_FILE_BYTES;
/* The largest chunk body an honest sender makes: IV, then CHUNK_SIZE of
   plaintext sealed with AES-GCM's 16-byte tag. */
const MAX_CHUNK_BODY = DC.E2E_BIN_IV_LEN + CHUNK_SIZE + 16;

/** The largest file a note may carry: what the server keeps (/api/ping says),
    less what sealing adds — the sender's one-time key, the IV, the tag. */
let noteFileMaxBytes = G.MAIL_FILE_MAX + 28 - DC.NOTE_SEAL_EXTRA;

function noteFileMaxMb() {
  return Math.max(1, Math.round(noteFileMaxBytes / 1024 / 1024));
}

/* ══════════════════════════════════════════════
   SERVER WAKE-UP
   ─────────────────────────────────────────────
   On page load we ask /api/ping at once: the
   server's limits and its knock key. (It once
   woke Render's free tier as well; the Pi never
   sleeps.) If it takes >2s a notice says we are
   connecting, so the user waits rather than
   retry-spams.
══════════════════════════════════════════════ */

let _serverWoke = false;

function wakeServer() {
  if (_serverWoke) return;
  const wakeNoticeTimer = setTimeout(() => {
    const msg = document.createElement("span");
    msg.className = "server-wake-status";
    msg.style.color = "var(--orange)";
    msg.textContent = `⏳ ${t("serverConnecting")}`;
    lobbyStatus.replaceChildren(msg);
  }, 2000);

  // Given up on after a minute
  const controller = new AbortController();
  const timeout    = setTimeout(() => controller.abort(), 60_000);

  fetch(`${SERVER_URL}/api/ping`, { signal: controller.signal })
    .then(r => (r.ok ? r.json() : null))
    .then(j => {
      /* The server sends knocks: the alerts switch can show. */
      if (j && typeof j.knockKey === "string" && /^B[A-Za-z0-9_-]{86}$/.test(j.knockKey)) knockKeyArrived(j.knockKey);
      /* How big a photo or file may wait there — none, on a server with nowhere to keep them. */
      if (j && Number.isSafeInteger(j.mailFileMaxBytes)) {
        mailFileMaxBytes = Math.max(0, Math.min(j.mailFileMaxBytes - 28, G.MAIL_FILE_MAX));
        noteFileMaxBytes = Math.max(0, j.mailFileMaxBytes - DC.NOTE_SEAL_EXTRA);
        applyI18n();
      }
    })
    .catch(() => {})
    .finally(() => {
      clearTimeout(wakeNoticeTimer);
      clearTimeout(timeout);
    });
}

const STUN_SERVERS = [
  { urls: "stun:stun.l.google.com:19302"  },
  { urls: "stun:stun1.l.google.com:19302" },
  { urls: "stun:stun2.l.google.com:19302" },
  { urls: "stun:stun.cloudflare.com:3478" }
];
const ICE_CONFIG = {
  iceServers: STUN_SERVERS.slice(),
  iceTransportPolicy: "all"
};

/* ── The relay, for when direct is not possible ──
   Direct is always tried first ("all"); the relay on the Pi only carries
   the traffic when no direct route works, or a better one is not found.
   Its password lasts a day (turn.js on the server), so it is fetched again
   well before then, and links already open are given the new one. No relay
   (an old server, or none set up): direct-only, as before. */
const TURN_REFRESH_MS = 6 * 60 * 60 * 1000;
const TURN_RETRY_MS   = 5 * 60 * 1000;

let relayAvailable = false;

/** The open links take the current settings; the next route they find uses them. */
function applyIceConfig() {
  for (const c of [pc, callPc]) {
    if (c && c.signalingState !== "closed") { try { c.setConfiguration(ICE_CONFIG); } catch (_) {} }
  }
}

/* ── "Slow? Use relay" — the switch in the shield's panel ──
   Asked for: a direct route can stay up yet carry only a few KB/s, and the
   browser never leaves a route that works.

   A restart of the same connection is not enough: tried on real phones and
   in Chromium, after an ICE restart with "relay" the browser keeps the old
   direct pair, because it only moves to a new pair that ranks higher, and a
   relayed one never does. A fresh connection made with "relay" does go
   through the relay. So the switch rebuilds the chat's link:

     1. this side sets the rule and tells the other (relay-mode, sealed);
     2. both sides set the same rule — the switch reads the same on both;
     3. the host makes a fresh connection and offers it (rebuildChatLink);
        a guest that switched waits for the host to do it;
     4. the guest, offered a fresh connection while it has one, lets the old
        one go first (see "offer").

   The messages stay. The key is agreed again on the fresh channel, as after
   any reconnection. A call in progress ends — its route is the old one —
   and the next call goes the new way. It stays as set for later chats on
   this page. An older page on the other side ignores relay-mode.          */
function setRelayRule(on) {
  ICE_CONFIG.iceTransportPolicy = on && relayAvailable ? "relay" : "all";
  applyIceConfig();
  renderShieldFacts();
}

async function setRelayOnly(on) {
  setRelayRule(on);
  if (!currentSession || !pc || !dcReady()) return;     // the next chat starts this way
  try { await dcSendE2e({ type: "relay-mode", on: ICE_CONFIG.iceTransportPolicy === "relay" }); } catch (_) {}
  if (isHost) setTimeout(rebuildChatLink, 500);         // let the message leave on the old channel first
  else appendSys(t(on ? "relayReconnecting" : "directReconnecting"));
}
relayToggle.addEventListener("change", () => setRelayOnly(relayToggle.checked));

/** The other side flipped the switch: the same rule here, and the host rebuilds. */
function receiveRelayMode(data) {
  if (typeof data.on !== "boolean") return;
  setRelayRule(data.on);
  if (isHost) rebuildChatLink();
  else appendSys(t(data.on ? "relayReconnecting" : "directReconnecting"));
}

/** The host: a fresh connection under the current rule, the chat kept. */
async function rebuildChatLink() {
  if (!isHost || !currentSession || !pc || !serverPathOpen()) return;
  appendSys(t(ICE_CONFIG.iceTransportPolicy === "relay" ? "relayReconnecting" : "directReconnecting"));
  dropOldLink();
  createPeerConnection();
  dataChannel = pc.createDataChannel("chat");
  dataChannel.binaryType = "arraybuffer";
  setupDataChannel();
  watchConnecting();
  try {
    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    wsSend({ type: "offer", offer: pc.localDescription, sessionId: currentSession.sessionId });
  } catch (e) { console.error("Could not rebuild the chat's link:", e); }
}

/** The link being replaced goes quietly: its channel closing is not "the
    other side left", and a call on it is over. */
function dropOldLink() {
  if (dataChannel) dataChannel.onclose = null;
  if (inCall) { endCall(false); appendSys(t("relayCallEnded")); }
}

function loadTurn() {
  fetch(`${SERVER_URL}/api/turn`, { headers: { "X-DC-Client": "1" }, cache: "no-store" })
    .then(r => (r.ok ? r.json() : null))
    .then(j => {
      const relay = G.turnServerFrom(j);
      if (!relay) return;
      ICE_CONFIG.iceServers = [...STUN_SERVERS, relay];
      relayAvailable = true;
      applyIceConfig();
      renderShieldFacts();
      setTimeout(loadTurn, TURN_REFRESH_MS);
    })
    .catch(() => setTimeout(loadTurn, TURN_RETRY_MS));
}
loadTurn();

/* ── Apply i18n on load ─────────────────────── */
applyI18n();

/* ══════════════════════════════════════════════
   VISIBLE AREA
   ─────────────────────────────────────────────
   A phone keyboard covers the bottom of the screen, and on iOS and in most
   in-app browsers nothing in CSS finds out: the page stays full height. The
   message box is the bottom-most thing on the page, so it sat underneath the
   keyboard while the user typed into it.

   The visual viewport is the one measurement that does get shorter, so the
   page's height follows it. Every screen is sized from --app-height — see
   :root in style.css.
══════════════════════════════════════════════ */

/* Was the newest message in view before the visible area changed? Noted on
   scroll rather than read at resize time: by then the list has already been
   cut short from the bottom and can no longer say where it was. */
let _stickToBottom = true;
chatMessages.addEventListener("scroll", () => {
  _stickToBottom = chatMessages.scrollHeight - chatMessages.scrollTop - chatMessages.clientHeight < 48;
  /* Down at the newest by hand: nothing is waiting below any more. */
  if (_stickToBottom) newMessagesBtn.classList.add("hidden");
});

function fitToVisibleArea() {
  const vv = window.visualViewport;

  /* Pinch-zoom shrinks the visual viewport as well, and is not a keyboard.
     Resizing the page to a zoomed-in view would fight the zoom. */
  if (vv && Math.abs(vv.scale - 1) > 0.01) return;

  const height = vv ? vv.height : window.innerHeight;
  if (!(height > 0)) return;   // a hidden or not-yet-laid-out page reports 0

  document.documentElement.style.setProperty("--app-height", `${height}px`);

  /* iOS scrolls the whole page to lift a focused field above the keyboard. The
     page now fits in what is visible, so there is nothing to scroll to — and
     leaving it scrolled pushes the header off the top. */
  if (window.scrollX || window.scrollY) window.scrollTo(0, 0);

  /* The message list just got shorter from the bottom up. Keep the newest
     message in view, unless the user had scrolled back to read older ones. */
  if (_stickToBottom) scrollBottom();
}

if (window.visualViewport) {
  window.visualViewport.addEventListener("resize", fitToVisibleArea);
  window.visualViewport.addEventListener("scroll", fitToVisibleArea);
}
window.addEventListener("resize", fitToVisibleArea);
fitToVisibleArea();

/* ══════════════════════════════════════════════
   ABOUT THIS PAGE
   ─────────────────────────────────────────────
   Opened by its own button. A tap anywhere else closes it, as a dropdown is
   expected to; a tap inside — selecting the text — leaves it open.
══════════════════════════════════════════════ */

/* The author's panel, at the top left: a tap elsewhere closes it, and so does
   Escape. */
const authorDropdown = document.getElementById("authorDropdown");
const DROPDOWNS = [authorDropdown];

document.addEventListener("click", (e) => {
  for (const d of DROPDOWNS) if (d.open && !d.contains(e.target)) d.open = false;
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") for (const d of DROPDOWNS) d.open = false;
});

/** Both create buttons, always together — a second create while one is in
    flight is the same mistake whichever button it comes from. */
function setCreateButtons(disabled) {
  createBtn.disabled     = disabled;
  createOpenBtn.disabled = disabled;
  createCodeBtn.disabled = disabled;
}

/* ── The shared-word dialog ───────────────────
   Used both ways: the host choosing a word, the guest entering it. One
   callback, set per use. */
let _codeOnConfirm = null;
function askForCode({ title, hint, confirmLabel, onConfirm }) {
  _codeOnConfirm = onConfirm;
  codeTitle.textContent = title;
  codeHint.textContent = hint;
  codeConfirmBtn.textContent = confirmLabel;
  codeInput.value = "";
  codeOverlay.classList.remove("hidden");
  setTimeout(() => codeInput.focus(), 100);
}
function closeCodeDialog() { codeOverlay.classList.add("hidden"); _codeOnConfirm = null; }
function submitCode() {
  const word = codeInput.value.trim();
  if (!word) { codeInput.focus(); return; }
  const cb = _codeOnConfirm;
  closeCodeDialog();
  if (cb) cb(word);
}
codeConfirmBtn.onclick = submitCode;
codeCancelBtn.onclick = closeCodeDialog;
codeInput.addEventListener("keydown", e => { if (e.key === "Enter") submitCode(); });

function setLobbyButtons(disabled) {
  setCreateButtons(disabled);
  sessionIdInput.disabled = disabled;
  refreshBtn.disabled     = disabled;
}

let _autoJoinSent  = false;
/* The invite was opened again in another browser and the seat went there
   (seat-taken). This copy never joins with it again — not on a reconnect, not
   ever: the two would take the seat back and forth for as long as both were
   open. */
let inviteMovedAway = false;
let _autoJoinTimer = null;
const AUTO_JOIN_TIMEOUT_MS = 20_000;

function checkAutoJoin() {
  if (!_isAutoJoin || _autoJoinSent || inAppHold || inviteMovedAway) return;
  _autoJoinSent = true;
  isConnecting = true;
  roomKind = "pin"; pakeCode = null;   // an invite link is the ECDH path, not a code room
  pendingRoomSecret = _autoSecret;   // link join — carries the room secret
  setLobbyButtons(true);
  const msg = document.createElement("span");
  msg.style.color = "var(--accent-text)";
  msg.textContent = I18N[LANG].joiningSession(_autoSessionId);
  lobbyStatus.replaceChildren(msg);
  /* `visible`: whether anyone is looking at this page. Only then may it take a
     seat another copy of the link holds — a copy in the background is told the
     link is open elsewhere instead (held-elsewhere). */
  wsSend({ type: "join-session", sessionId: _autoSessionId, token: _autoToken, visible: document.visibilityState === "visible" });

  /* The server always answers a join — unless the socket dies first. Without a
     deadline the lobby stays disabled behind "Joining…" with nothing to click
     and nothing coming. */
  clearTimeout(_autoJoinTimer);
  _autoJoinTimer = setTimeout(autoJoinTimedOut, AUTO_JOIN_TIMEOUT_MS);
}

/** "Continue here", on a copy of the link whose seat went to another copy, or
    that was turned away because another copy holds it. The person, looking at
    this one, makes it the one in use — by a tap, never by itself: the copies
    would otherwise take the seat back and forth. From the chat screen it goes
    back to the lobby first, where the join's answer is shown. */
function continueWithInviteHere() {
  if (!chatScreen.classList.contains("hidden")) leaveBtn.click();
  inviteMovedAway = false;
  _autoJoinSent = false;
  if (ws && ws.readyState === WebSocket.OPEN) checkAutoJoin();   // otherwise the socket opening sends it
}

/** The "Continue here" button, under whatever said the link is open elsewhere. */
function continueHereButton() {
  const wrap = document.createElement("div");
  wrap.className = "reconnect-sys-wrap continue-here";
  const btn = document.createElement("button");
  btn.className = "reconnect-sys-btn";
  btn.textContent = t("inAppContinue");
  btn.onclick = continueWithInviteHere;
  wrap.appendChild(btn);
  return wrap;
}

/** A definitive answer arrived (joined, refused, or errored) — stop the clock. */
function autoJoinSettled() {
  clearTimeout(_autoJoinTimer);
  _autoJoinTimer = null;
}

function autoJoinTimedOut() {
  autoJoinSettled();
  if (currentSession) return;          // it landed after all
  isConnecting = false;
  setLobbyButtons(false);
  const msg = document.createElement("span");
  msg.style.color = "var(--danger-text)";
  msg.textContent = t("joinTimedOut");
  lobbyStatus.replaceChildren(msg);
}

/* ══════════════════════════════════════════════
   WEBSOCKET
══════════════════════════════════════════════ */

function connectWebSocket() {
  ws = new WebSocket(WS_URL);
  ws.onopen    = () => {
    _serverWoke = true;
    // Clear the "waking up" notice — WS open is the true ready signal
    if (lobbyStatus.querySelector(".server-wake-status")) {
      const msg = document.createElement("span");
      msg.className = "server-ready-status";
      msg.style.color = "var(--green)";
      msg.textContent = `✓ ${t("serverReady")}`;
      lobbyStatus.replaceChildren(msg);
      setTimeout(() => {
        if (lobbyStatus.querySelector(".server-ready-status")) lobbyStatus.replaceChildren();
      }, 2000);
    }
    /* First thing said on every connection, ahead of the list request: it is
       how the server tells a current page from one that predates this
       handshake and so cannot update itself. */
    wsSend({ type: "hello", build: APP_BUILD });
    requestSessionList();
    checkAutoJoin();
    sendPendingCreate();
    sendPendingMeet();
    mailAtConnect();
    restoreHostRoom();
    sendReclaim();
    resumeSeat();
    if (!_keepAliveInterval) {
      _keepAliveInterval = setInterval(() => {
        if (ws && ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ type: "ping" }));
        }
      }, 10 * 60 * 1000);
    }
  };
  ws.onclose   = () => {
    // Clear keep-alive so it doesn't stack when we reconnect
    if (_keepAliveInterval) { clearInterval(_keepAliveInterval); _keepAliveInterval = null; }
    /* Mid-chat, the server now keeps our seat for a while (the other side is
       told peer-away) and we take it back on reconnecting (resumeSeat), so the
       chat can still be repaired through it. Only without a key to do that —
       an older server — is the room taken as gone, as it used to be. */
    if (pc && currentSession) {
      if (isHost ? hostKey : guestKey) seatPending = true;
      else serverRoomGone = true;
    }
    /* A room still waiting for its guest is simply gone: say so. */
    if (G.waitingRoomLost({ isHost, hasSession: Boolean(currentSession), chatStarted: Boolean(pc) })) {
      /* The server keeps it for us. An older server, which gave no host key,
         does not: say so, as before. */
      if (hostKey) awaitReclaim();
      else loseWaitingRoom();
    }
    /* If the socket died between sending the join and hearing back, the answer
       is never coming. Let the reconnect send it again rather than leaving the
       lobby disabled behind "Joining…" forever. */
    if (G.shouldRetryAutoJoin({ isAutoJoin: _isAutoJoin, joinSent: _autoJoinSent, joined: Boolean(currentSession) })) {
      autoJoinSettled();
      _autoJoinSent = false;
    }
    /* Same for a tap on an open room: its answer died with the socket, and
       while this stays set no other open room can be joined. */
    listJoinId = null;
    setTimeout(connectWebSocket, 3000);
  };
  ws.onerror   = (e) => console.error("WS error", e);
  let _signalQueue = Promise.resolve();
  ws.onmessage = (ev) => {
    try {
      const data = JSON.parse(ev.data);
      _signalQueue = _signalQueue.then(() => handleSignaling(data).catch(e => console.error("WS signal error", e)));
    } catch (e) { console.error("WS parse error", e); }
  };
}

let _keepAliveInterval = null;

// Connect on page load — don't wait for approve click
// (no data is sent until user approves; WS just warms up)
connectWebSocket();
wakeServer();

/* Every place a room secret can be held. The join is sent while the secret is
   still in pendingRoomSecret — roomSecret is only assigned once the server
   confirms — so checking roomSecret alone would leave the guard inert during
   exactly the message most likely to leak it. */
function roomSecretsInPlay() {
  return [roomSecret, pendingRoomSecret, _autoSecret,
          meeting && meeting.secret, saveOffer && saveOffer.secret, saveAsked && saveAsked.secret,
          ...people.map(p => p.secret)];
}

function wsSend(obj) {
  /* The room secret must never reach the server — see README, "Invite links".
     Refuse rather than send: dropping one signaling message is recoverable,
     whereas leaking the secret silently removes the man-in-the-middle
     protection with nothing appearing to be wrong. */
  for (const secret of roomSecretsInPlay()) {
    if (DC.payloadLeaksSecret(obj, secret)) {
      console.error(`Refusing to send "${obj && obj.type}": payload contains the room secret`);
      return;
    }
  }
  if (ws && ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(obj));
}

/* ══════════════════════════════════════════════
   LOBBY
══════════════════════════════════════════════ */

function requestSessionList() { wsSend({ type: "list-sessions" }); }
refreshBtn.onclick = requestSessionList;

/* A create the server has not answered yet. wsSend drops a message while the
   link is down, so a Create pressed then — before the server answered, or just
   after a drop — sent nothing, and the page sat on "Creating…" with every create
   button disabled for good. It is kept until answered, and sent (again) each
   time the link comes up.

   Sent again, it may find the room already made: the first one arrived, and
   only its answer was lost with the link. The server keeps such a room for
   its host, and refused the second create as "name taken" — this page's own
   room blocking its name. So each create carries a key of its own, the same
   every time it is sent (makeCreateKey), and the server answers the same key
   with the same room. The key is random, this page's, and only ever sent
   with its create: it is not the room secret, and is never in a link. */
let pendingCreate = null;

function makeCreateKey() {
  const bytes = crypto.getRandomValues(new Uint8Array(18));
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function sendPendingCreate() {
  if (pendingCreate && ws && ws.readyState === WebSocket.OPEN) wsSend(pendingCreate);
}

/* ── Get Өртөө bar ─────────────────────────
   The Mac icon opens Portal's install page for the Mac app. Inside the
   Өртөө app (its WebView adds "OrtooApp" to the user agent) the whole bar is
   hidden — there is nothing left to install. The same goes for the Windows
   app (an Edge app window opened at ?app=windows, remembered for this window
   — and the Mac app, a Chrome/Edge app window at ?app=mac
   in sessionStorage so a reload keeps it) and for the page installed from the
   browser (display-mode standalone). The Browser icon is the install button
   below.                                                                 */
document.documentElement.classList.toggle("in-ortoo-app", /\bOrtooApp\b/.test(navigator.userAgent));
document.documentElement.classList.toggle("in-desktop-app", inDesktopApp());
/* The Windows app's window and taskbar show the page's icon: make it the
   app's own icon (the link mark). Since 2026-11-27 the page's icon is the
   same mark; this keeps the window right should the two ever differ. */
if (document.documentElement.classList.contains("in-desktop-app")) {
  const icon = document.querySelector('link[rel="icon"]');
  if (icon) icon.href = "icons/app-icon.svg?v=" + APP_BUILD;
}
function inDesktopApp() {
  /* Windows and Mac app windows both hide the bar (and both ask Portal's
     knock door, see openedAsDesktopApp). */
  const kind = new URLSearchParams(location.search).get("app");
  const fromURL = kind === "windows" || kind === "mac";
  let remembered = false;
  try {
    if (fromURL) sessionStorage.setItem("ortooDesktopApp", kind);
    remembered = ["1", "windows", "mac"].includes(sessionStorage.getItem("ortooDesktopApp"));
  } catch { /* storage blocked: fall back to the URL alone */
    remembered = fromURL;
  }
  return remembered || runningInstalled();
}
document.querySelectorAll("#installBar [data-soon]").forEach(b => {
  b.onclick = () => showToast(t("comingSoon"), "info");
});

/* ── Install as an app ──────────────────────
   The button at the bottom left. Chrome, Edge and Samsung Internet offer to
   install a site that has a manifest; the offer arrives as beforeinstallprompt,
   is held here, and is spent when the button is pressed — the browser shows
   its own install window, one tap more puts the icon on the home screen or
   desktop. No page can install itself on an iPhone: there the button shows
   the taps that do it. Already installed, or a browser that cannot install a
   site (Firefox): no button. The decision is G.installOffer.              */
const installBtn     = document.getElementById("installBtn");
const installOverlay = document.getElementById("installOverlay");
let installPrompt = null;   // the browser's offer; good for one use

function runningInstalled() {
  return window.matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
}

function updateInstallButton() {
  const offer = G.installOffer({
    standalone: runningInstalled(), canPrompt: Boolean(installPrompt),
    userAgent: navigator.userAgent, maxTouchPoints: navigator.maxTouchPoints, inApp: Boolean(_inApp)
  });
  installBtn.dataset.offer = offer;
  installBtn.classList.toggle("hidden", offer === "none");
}

async function installApp() {
  if (installBtn.dataset.offer === "ios-help") { installOverlay.classList.remove("hidden"); return; }
  const offer = installPrompt;
  if (!offer) return;
  installPrompt = null;            // a browser's offer can be shown once
  offer.prompt();
  await offer.userChoice.catch(() => null);
  updateInstallButton();
}

window.addEventListener("beforeinstallprompt", e => {
  e.preventDefault();              // no banner of the browser's own: the button is the offer
  installPrompt = e;
  updateInstallButton();
});
window.addEventListener("appinstalled", () => {
  installPrompt = null;
  updateInstallButton();
  showToast(t("appInstalled"), "info");
});
installBtn.onclick = installApp;
document.getElementById("installCloseBtn").onclick = () => installOverlay.classList.add("hidden");
installOverlay.onclick = e => { if (e.target === installOverlay) installOverlay.classList.add("hidden"); };
updateInstallButton();

/* ── Opened inside another app's browser ───
   A link sent through Facebook, Instagram, Messenger and the like opens in
   that app's own browser. It is run by the app, which can add its own code to
   the pages it shows; it often may not use the camera or microphone, so calls
   fail; and it closes, chat and all, when the app is left. So the page says
   so first, and offers the ways out:

     iPhone   "Open in Safari" — hands the whole address, invite and all, to
              Safari (G.safariUrl). Some apps block it; then the note says to
              use their ⋯ menu.
     Android  "Open in browser", for the default browser — only with no invite
              in the address, since Android's way cannot carry its fragment
              (G.androidIntentUrl).
     both     the app's own "Open in browser", which takes the address as it is;
              "Copy link", to paste into Safari or Chrome; "Continue here".

   While the notice is up the invite stays in the address and nothing joins
   (inAppHold, above). "Continue here" lets go: the address is tidied and the
   invite joins, as it would have in any browser.                         */
const inAppOverlay = document.getElementById("inAppOverlay");
const inAppText    = document.getElementById("inAppText");
const inAppNote    = document.getElementById("inAppNote");

function showInAppNotice() {
  const advice = G.inAppAdvice({ inApp: _inApp, hasInvite: _isAutoJoin });
  inAppText.dataset.i18n = _inApp.app ? "inAppText" : "inAppTextUnknown";
  inAppText.dataset.i18nArg = _inApp.app || "";
  inAppText.textContent = _inApp.app ? I18N[LANG].inAppText(_inApp.app) : t("inAppTextUnknown");
  document.getElementById("inAppSafariBtn").classList.toggle("hidden", !advice.safari);
  document.getElementById("inAppDefaultBtn").classList.toggle("hidden", !advice.openDefault);
  inAppOverlay.classList.remove("hidden");
}

function leaveForBrowser(url) {
  if (!url) return;
  location.href = url;
  /* An app that blocks the hand-off simply does nothing. */
  setTimeout(() => { inAppNote.textContent = t("inAppIfNothing"); }, 1500);
}

function continueInApp() {
  try { sessionStorage.setItem("dc-inapp-continue", "1"); } catch (_) {}
  inAppHold = false;
  inAppOverlay.classList.add("hidden");
  if (_isAutoJoin) {
    history.replaceState({}, "", location.pathname);
    /* The socket opening joins, if it has not opened yet. */
    if (ws && ws.readyState === WebSocket.OPEN) checkAutoJoin();
  }
}

document.getElementById("inAppSafariBtn").onclick  = () => leaveForBrowser(G.safariUrl(location.href));
document.getElementById("inAppDefaultBtn").onclick = () => leaveForBrowser(G.androidIntentUrl(location.href));
document.getElementById("inAppCopyBtn").onclick = () => {
  const link = location.href;          // the invite included: it is still in the address
  const done = () => showToast(t("inAppCopied"), "info");
  navigator.clipboard.writeText(link).then(done).catch(() => {
    const field = document.createElement("input");
    field.value = link;
    document.body.appendChild(field);
    field.select();
    document.execCommand("copy");
    field.remove();
    done();
  });
};
document.getElementById("inAppContinueBtn").onclick = continueInApp;
if (inAppHold) showInAppNotice();

/* ── Tabs: Rooms | Create room | Email ──────
   One section at a time, so the lobby is one screen instead of three cards
   stacked. Rooms is where every visit opens — most people arriving are
   joining someone — and where the lobby returns after a chat.          */
const lobbyTabs = [...document.querySelectorAll(".lobby-tab")];
let activeLobbyTab = "rooms";

function showLobbyTab(name) {
  if (!lobbyTabs.some(tab => tab.dataset.tab === name)) return;
  const arriving = name !== activeLobbyTab;
  activeLobbyTab = name;
  for (const tab of lobbyTabs) {
    const on = tab.dataset.tab === name;
    tab.setAttribute("aria-selected", String(on));
    tab.tabIndex = on ? 0 : -1;    // one tab stop for the row; arrows move along it
    document.getElementById(tab.getAttribute("aria-controls")).classList.toggle("hidden", !on);
  }
  /* The list may be minutes old; looking at it is the moment to refresh it. */
  if (name === "rooms" && arriving) requestSessionList();
  /* On the owner's device, the notes: looked at now. */
  if (name === "mail") inboxViewed();
}

/** Which tab an arrow, Home or End key moves to from tab `index` of `count`
    (wrapping round), or -1 for any other key. */
function lobbyTabKeyTarget(key, index, count) {
  if (key === "ArrowRight") return (index + 1) % count;
  if (key === "ArrowLeft")  return (index - 1 + count) % count;
  if (key === "Home")       return 0;
  if (key === "End")        return count - 1;
  return -1;
}

lobbyTabs.forEach((tab, index) => {
  tab.onclick = () => showLobbyTab(tab.dataset.tab);
  tab.onkeydown = e => {
    const to = lobbyTabKeyTarget(e.key, index, lobbyTabs.length);
    if (to < 0) return;
    e.preventDefault();
    showLobbyTab(lobbyTabs[to].dataset.tab);
    lobbyTabs[to].focus();
  };
});

function renderSessionList(sessions) {
  _lastSessionList = sessions || [];
  roomsCount.textContent = String(_lastSessionList.length);
  roomsCount.classList.toggle("hidden", !_lastSessionList.length);
  if (!_lastSessionList.length) {
    const empty = document.createElement("div");
    empty.className = "empty-state";
    empty.textContent = t("noRooms");
    sessionsList.replaceChildren(empty);
    return;
  }
  sessionsList.replaceChildren();
  _lastSessionList.forEach(({ sessionId, createdAt, open, kind }) => {
    /* Three kinds. Anything an older server did not label is a PIN room; only
       an explicit flag makes it anything else, so a room never changes kind by
       accident. */
    const roomIs = kind === "code" ? "code" : (open === true || kind === "open") ? "open" : "pin";
    const glyph  = { pin: "🔒", open: "🔓", code: "🔑" }[roomIs];
    const label  = { pin: "roomKindPin", open: "roomKindOpen", code: "roomKindCode" }[roomIs];
    const item = document.createElement("div");
    item.className = "session-item";
    const info = document.createElement("div");
    info.className = "session-item-info";
    const name = document.createElement("div");
    name.className = "session-item-name";
    name.textContent = `${glyph} ${sessionId}`;
    const meta = document.createElement("div");
    meta.className = "session-item-meta";
    const kindTag = document.createElement("span");
    kindTag.className = roomIs === "pin" ? "room-kind" : `room-kind ${roomIs}`;
    kindTag.textContent = t(label);
    meta.append(document.createTextNode(I18N[LANG].sessionMeta(timeAgo(createdAt))), kindTag);
    info.append(name, meta);
    /* The room this browser is hosting: said as such, with nothing to press —
       a Join button here could only fail. */
    if (G.isOwnRoom({ sessionId, isHost, currentSessionId: currentSession?.sessionId })) {
      const yours = document.createElement("span");
      yours.className = "own-room-tag";
      yours.textContent = t("roomYours");
      item.append(info, yours);
      sessionsList.appendChild(item);
      return;
    }
    const joinBtn = document.createElement("button");
    joinBtn.className = "join-btn";
    joinBtn.dataset.id = sessionId;
    joinBtn.textContent = t("joinBtn");
    /* An open room has nothing to type. A code room asks for the shared word. A
       PIN room asks for the PIN. If the list is wrong about a room, the server
       says so and the right dialog opens then — see the pin-required case. */
    joinBtn.onclick = () =>
      roomIs === "open" ? joinOpenRoom(sessionId) :
      roomIs === "code" ? openCodeJoin(sessionId) :
                          openPinModal(sessionId);
    item.append(info, joinBtn);
    sessionsList.appendChild(item);
  });
}

function timeAgo(ts) {
  const { unit, value } = DCS.timeAgo(ts);
  return { s: I18N[LANG].timeS, m: I18N[LANG].timeM, h: I18N[LANG].timeH }[unit](value);
}

/* Three kinds of room, one per button.

     PIN room   the guest types the 6-digit PIN, or uses the invite link
     open room  no secret: anyone who can see the list taps Join and is in
     code room  the host invents a word, shares it, and the guest types it;
                SPAKE2 proves the word and turns the chat green with nothing to
                compare by hand (see pake.js)

   All three hold the host and one guest. */
function createRoom(kind) {
  const sessionId = sessionIdInput.value.trim();
  if (!sessionId) { showToast(t("enterSessionName"), "warn"); return; }
  if (isConnecting) return;
  if (kind === "code" && !pakeCode) { openChooseCode(sessionId); return; }
  isConnecting = true;
  setCreateButtons(true);
  createInfo.textContent = t("creating");
  roomKind = kind;   // so the host takes the code path when the channel opens
  pendingCreate = { type: "create-session", sessionId, open: kind === "open", code: kind === "code",
                    createKey: makeCreateKey() };
  sendPendingCreate();
}

/* ── A waiting room lost with the server link ─
   The server drops a socket's room when the socket goes, and cannot tell the
   host — the host's socket is the one that went. The PIN and link stayed on
   screen for a room that no longer existed, and whoever used them was told
   "not found". Now the host is told, and can make it again in one tap: same
   name, same kind, and for a code room the same word, which the guest already
   has. A PIN room gets a new PIN; there is no keeping the old one.        */
function loseWaitingRoom() {
  /* Waiting for a saved person: nothing to make again by hand — a tap on
     their name does it. */
  if (roomKind === "saved") { endMeeting(); showToast(`⚠️ ${t("savedLost")}`, "warn"); return; }
  const lost = { sessionId: currentSession.sessionId, kind: roomKind };
  forgetHostRoom();
  hostKey = null;
  reclaimPending = false;
  keepScreenOn(false);
  currentSession = null;
  roomSecret = null;
  isHost = false;
  isConnecting = false;
  const msg = document.createElement("div");
  msg.style.color = "var(--orange)";
  msg.textContent = `⚠️ ${t("roomLost")}`;
  const again = document.createElement("button");
  again.className = "recreate-btn";
  again.textContent = t("recreateRoom");
  again.onclick = () => recreateRoom(lost);
  createInfo.style.textAlign = "center";
  createInfo.replaceChildren(msg, again);
  setCreateButtons(false);
  if (activeLobbyTab !== "create") showToast(`⚠️ ${t("roomLost")}`, "warn");
  renderSessionList(_lastSessionList);
}

/* ── Taking a waiting room back ─────────────
   To send the link, the host switches to a messaging app; the phone pauses
   the page, and an iPhone cuts its link to the server at once. The server
   used to delete the room with the link, so the link the friend received was
   dead by the time they tapped it. Now the server keeps a waiting room for a
   while, and this page takes it back on reconnecting by presenting its host
   key (reclaim-session) — the same room, the same PIN, the same link.

   The phone may also close the page in the background. The room is therefore
   kept in sessionStorage too, for this tab only, and a page opened fresh takes
   it back from there (G.restorableHostRoom). It holds the room's secret and,
   for a code room, its word, so it lives no longer than the room: forgotten
   when the chat starts, the room ends, or the host leaves.             */
const HOST_ROOM_KEY = "dc-host-room";
let hostRoomRestoreTried = false;

function saveHostRoom() {
  /* Not a saved person's room: a page opened fresh meets them by a tap on
     their name again, and the server gives that page the seat. */
  if (!isHost || !currentSession || !hostKey || !roomReadyInfo || roomKind === "saved") return;
  try {
    sessionStorage.setItem(HOST_ROOM_KEY, JSON.stringify({
      v: 1, sessionId: currentSession.sessionId, hostKey, token: currentSession.token,
      pin: roomKind === "pin" ? roomReadyInfo.pin : null, kind: roomKind,
      roomSecret: roomSecret || null, word: roomKind === "code" ? pakeCode : null,
      savedAt: Date.now()
    }));
  } catch (_) { /* storage off: a reconnect can still take the room back, a reload cannot */ }
}

function forgetHostRoom() {
  try { sessionStorage.removeItem(HOST_ROOM_KEY); } catch (_) {}
}

/** Our link dropped while hosting a waiting room: the PIN and link stay on
    screen — they still work — and the room is taken back on reconnecting. */
function awaitReclaim() {
  reclaimPending = true;
  const note = document.createElement("span");
  note.style.color = "var(--orange)";
  note.textContent = `⏳ ${t("reconnectingRoom")}`;
  lobbyStatus.replaceChildren(note);
}

/** Our link dropped mid-chat: take our seat back on the new one — the host
    with its host key, the guest with its guest key. */
function resumeSeat() {
  if (!seatPending || !currentSession) return;
  if (isHost && hostKey)        wsSend({ type: "reclaim-session", sessionId: currentSession.sessionId, hostKey });
  else if (!isHost && guestKey) wsSend({ type: "rejoin-session",  sessionId: currentSession.sessionId, guestKey });
}

function sendReclaim() {
  if (!reclaimPending || !hostKey || !currentSession) return;
  wsSend({ type: "reclaim-session", sessionId: currentSession.sessionId, hostKey });
}

/** Opened fresh — a reload, or a page the phone had closed — while this tab
    was hosting a waiting room: take it up again. Once, at the first connection. */
function restoreHostRoom() {
  if (hostRoomRestoreTried) return;
  hostRoomRestoreTried = true;
  if (_isAutoJoin || currentSession || meeting) return;    // meeting: opened from a knock
  let stored = null;
  try { stored = JSON.parse(sessionStorage.getItem(HOST_ROOM_KEY) || "null"); } catch (_) {}
  const room = G.restorableHostRoom(stored, Date.now());
  if (!room) { forgetHostRoom(); return; }
  isHost = true;
  currentSession = { sessionId: room.sessionId, token: room.token };
  roomKind = room.kind;
  hostKey = room.hostKey;
  roomSecret = room.roomSecret;
  pakeCode = room.word;
  roomReadyInfo = { sessionId: room.sessionId, pin: room.pin, token: room.token, kind: room.kind, open: room.kind === "open" };
  reclaimRedraw = true;
  showLobbyTab("create");
  awaitReclaim();
}

function recreateRoom(lost) {
  sessionIdInput.value = lost.sessionId;
  createRoom(lost.kind);      // a code room still holds its word in pakeCode
}

createBtn.onclick     = () => createRoom("pin");
createOpenBtn.onclick = () => createRoom("open");
createCodeBtn.onclick = () => createRoom("code");

/** Host: ask for the word, remember it, then create the room. The word stays
    in this browser — it is never put in the create message. */
function openChooseCode(sessionId) {
  askForCode({
    title: t("chooseCodeTitle"), hint: t("chooseCodeHint"), confirmLabel: t("createBtnLabelCode"),
    onConfirm: word => { pakeCode = word; createRoom("code"); }
  });
}

/** Guest: ask for the word, then join. Admission is first-come like an open
    room; the word is proven peer to peer once connected, not sent to join. */
function openCodeJoin(sessionId) {
  if (isConnecting || listJoinId || pinJoinInFlight) return;
  askForCode({
    title: I18N[LANG].codeJoinTitle(sessionId), hint: t("codeJoinHint"), confirmLabel: t("joinBtn"),
    onConfirm: word => {
      pakeCode = word;
      roomKind = "code";
      listJoinId = sessionId;
      pendingRoomSecret = null;
      wsSend({ type: "join-session", sessionId });
    }
  });
}

/* ── Joining an open room ────────────────────── */
let listJoinId = null;   // a join sent straight from the list, not yet answered

function joinOpenRoom(sessionId) {
  /* One join at a time: a second tap, or a tap while an invite link is still
     being answered, would leave two answers and no way to tell them apart. */
  if (isConnecting || listJoinId || pinJoinInFlight) return;
  listJoinId = sessionId;
  roomKind = "open"; pakeCode = null;   // ECDH path, no shared word
  pendingRoomSecret = null;   // no link, so no shared secret — the shield starts amber
  wsSend({ type: "join-session", sessionId });
}

/* ── PIN modal ───────────────────────────────── */
let pendingJoinId = null;
let pinJoinInFlight = false;   // a join sent from this dialog, not yet answered

/** The dialog's join has been answered, or no longer matters. Join was only
    ever re-enabled after a refusal, so one successful join left it disabled
    for every room after — the dialog opened with a button that did nothing. */
function settlePinJoin() {
  pinJoinInFlight = false;
  pinJoinBtn.disabled = false;
}

function openPinModal(sessionId) {
  pendingJoinId = sessionId;
  pinSessionLabel.textContent = I18N[LANG].sessionLabel(sessionId);
  pinInput.value = "";
  pinError.textContent = "";
  settlePinJoin();   // a freshly opened dialog always has a working button
  pinOverlay.classList.remove("hidden");
  setTimeout(() => pinInput.focus(), 100);
}

pinCancelBtn.onclick = () => { pinOverlay.classList.add("hidden"); pendingJoinId = null; };
pinJoinBtn.onclick = attemptJoin;
pinInput.addEventListener("keydown", e => { if (e.key === "Enter") attemptJoin(); });

function attemptJoin() {
  const pin = pinInput.value.trim();
  if (pin.length !== 6) { pinError.textContent = t("pinMustBe6"); return; }
  pinError.textContent = "";
  pinJoinBtn.disabled = true;
  pinJoinInFlight = true;
  roomKind = "pin"; pakeCode = null;   // a PIN join is the ECDH path, not a code room
  pendingRoomSecret = null;   // PIN join — no shared secret, manual verification applies
  wsSend({ type: "join-session", sessionId: pendingJoinId, pin });
}

/* ══════════════════════════════════════════════
   SAVED PEOPLE
   ─────────────────────────────────────────────
   Talking to the same person again took a room made from nothing each time:
   a name typed, a kind picked, a link copied and sent through another app,
   and that link tapped. Once two people have saved each other, each just
   taps the other's name in the lobby: whoever is first waits, and the second
   tap connects them — green, with nothing to type, send or compare.

   Saving: in a chat already checked (green — G.mayOfferSave), one side
   offers and names the other; the other is asked, and names them back. The
   offer carries a fresh secret, sealed, over the chat itself — never through
   the server. Each device keeps the secret, the name it chose, and which
   side of the pair it is ("a" offered, "b" answered).

   Meeting: the room's name is a hash of the secret (DC.savedRoomName), so
   both devices work it out alone, and the server learns nothing it could
   join with. One message, meet-session, makes the room or joins it — see
   server.js. The secret is then mixed into the key exactly as an invite
   link's is, and the host takes no key made without it (G.mayUsePlainKey):
   a seat taken by anyone else — the server included — never opens.

   The waiting side waits here in the lobby, on the person's row, with the
   screen kept on, until they come, it is cancelled, or ten minutes pass.  */
const PEOPLE_KEY = "dc-people";

function loadPeople() {
  try { return G.savedPeople(JSON.parse(localStorage.getItem(PEOPLE_KEY) || "null")); }
  catch (_) { return []; }
}

/** Stored, or false: storage switched off, full, or a window that keeps nothing. */
function storePeople(list) {
  try { localStorage.setItem(PEOPLE_KEY, JSON.stringify({ v: 1, people: list })); return true; }
  catch (_) { return false; }
}

/** Asked before offering or accepting, so neither side is left saved alone. */
function peopleStorable() {
  try { localStorage.setItem(`${PEOPLE_KEY}-probe`, "1"); localStorage.removeItem(`${PEOPLE_KEY}-probe`); return true; }
  catch (_) { return false; }
}

/** What to call a room on screen: a saved person's room by their name, not
    the hash it is named by. */
function roomTitle(sessionId) {
  return meeting && meeting.room === sessionId ? meeting.name : sessionId;
}

function drawPeople() {
  peopleSection.classList.toggle("hidden", !people.length);
  peopleList.replaceChildren(...people.map(personRow));
  drawKnockSwitch();
  mirrorForKnocks();
}

function personRow(p) {
  const item = document.createElement("div");
  item.className = "person-item";

  if (forgetting === p.room) {
    item.classList.add("asking");
    const ask = document.createElement("span");
    ask.className = "person-ask";
    ask.textContent = I18N[LANG].forgetAsk(p.name);
    const keep = document.createElement("button");
    keep.type = "button";
    keep.className = "person-small-btn btn-quiet";
    keep.textContent = t("forgetNo");
    keep.onclick = () => { forgetting = null; drawPeople(); };
    const forget = document.createElement("button");
    forget.type = "button";
    forget.className = "person-small-btn btn-danger";
    forget.textContent = t("forgetYes");
    forget.onclick = () => forgetPerson(p);
    item.append(ask, keep, forget);
    return item;
  }

  const here = Boolean(meeting) && meeting.room === p.room;
  const open = document.createElement("button");
  open.type = "button";
  open.className = "person-open";
  open.disabled = Boolean(meeting);
  const avatar = document.createElement("span");
  avatar.className = "person-avatar";
  avatar.appendChild(tablerIcon("user"));
  const text = document.createElement("span");
  text.className = "person-text";
  const name = document.createElement("span");
  name.className = "person-name";
  name.textContent = p.name;
  /* They turned alerts on: a tap knocks if they are not there. */
  if (p.knock) {
    const bell = tablerIcon("bell");
    bell.classList.add("person-knock");
    bell.setAttribute("aria-hidden", "false");
    bell.setAttribute("role", "img");
    bell.setAttribute("aria-label", t("personAlerted"));
    bell.title = t("personAlerted");
    name.appendChild(bell);
  }
  const sub = document.createElement("span");
  sub.className = "person-sub";
  /* Tapped: the room is being made, or made and waited in — and knocked on.
     Or they tapped ours and wait for us: the row stands out (theyWait). */
  const theyAreWaiting = !here && waitingForUs.has(p.room);
  const callingThem = here && Boolean(quickCall) && quickCall.room === p.room;
  sub.textContent = t(theyAreWaiting ? "personWantsToTalk" : !here ? "personTap" : !currentSession ? "personConnecting"
                    : callingThem ? "personCallWaiting" : knockSent ? "personKnocked" : "personWaiting");
  if (theyAreWaiting) {
    item.classList.add("knocking");
    avatar.replaceChildren(tablerIcon("bell-ringing"));
  }
  text.append(name, sub);
  open.append(avatar, text);
  open.onclick = () => {
    if (heldOpen) return;                // the release of a long press, not a tap (the page's click handler clears it)
    meetPerson(p);
  };
  open.title = t("personMenuHint");
  item.appendChild(open);

  /* A call straight from the row: their chat, and the call as soon as it is
     up (quickCallPerson). Not while someone is being met. */
  if (!here) {
    for (const [icon, label, video] of [["phone", "voiceCall", false], ["video", "videoCall", true]]) {
      const tool = document.createElement("button");
      tool.type = "button";
      tool.className = "person-tool call";
      tool.disabled = Boolean(meeting);
      tool.setAttribute("aria-label", `${t(label)}: ${p.name}`);
      tool.title = t(label);
      tool.appendChild(tablerIcon(icon));
      tool.onclick = () => quickCallPerson(p, video);
      item.appendChild(tool);
    }
  }
  /* Messages for them, or from them — also while waiting for them: a word
     left instead. */
  item.appendChild(mailTool(p));
  if (here) {
    item.classList.add("waiting");
    const cancel = document.createElement("button");
    cancel.type = "button";
    cancel.className = "person-small-btn btn-quiet";
    cancel.textContent = t("personCancel");
    cancel.onclick = () => leaveBtn.click();
    item.appendChild(cancel);
    return item;
  }
  /* Rename and forget are kept out of sight: a right click, a long press on
     a phone, or the keyboard's menu key opens them on the row (personMenu).
     Asked for: the pencil and the bin on every row were more than needed. */
  item.oncontextmenu = e => { e.preventDefault(); openPersonMenu(p); };
  holdForMenu(item, p);
  if (personMenuFor === p.room) item.appendChild(personMenu(p));
  return item;
}

/* ── A call straight from the row ───────────
   Asked for: a voice or video call from a saved person's row, beside the
   envelope. It meets them as a tap on the name does — their room, a knock
   if they turned alerts on — and once the chat with them is up, places the
   call as the chat's own button would (requestCall): they are asked, as for
   any call. If they are not there yet, the row says the call will start when
   they connect; cancelling, or leaving, drops it.

   Both may press call at once. Two requests crossing would each turn the
   other away, so the host calls first and the guest a moment later — and
   not at all if the host's call is already ringing there: one tap answers
   it.

   The host calls once the guest has introduced itself (peer-info), not the
   moment its own key is agreed. Found trying it: the host is ready first,
   and a call sent then overtook the confirmation that makes the guest ready
   — dropped on arrival, so the host rang and the guest never heard it. The
   guest introduces itself only once it is ready. */
const QUICK_CALL_GUEST_WAIT_MS = 1500;
let quickCallArmed = null;          // the host's call asked for, waiting for the guest to be ready

function quickCallPerson(p, video) {
  meetPerson(p);
  if (!meeting || meeting.room !== p.room) return;     // busy: nothing was started
  quickCall = { room: p.room, video };
  drawPeople();
}

/** The chat with them is up (e2eActivate): place the call asked for — the
    guest a moment later, the host once the guest is ready (quickCallPeerReady). */
function placeQuickCall() {
  const asked = quickCall;
  quickCall = null;
  if (!asked || roomKind !== "saved" || !meeting || meeting.room !== asked.room) return;
  if (isHost) { quickCallArmed = asked; return; }
  setTimeout(() => ringQuickCall(asked), QUICK_CALL_GUEST_WAIT_MS);
}

/** The guest has introduced itself (peer-info): it is ready, and the host's call can ring there. */
function quickCallPeerReady() {
  const asked = quickCallArmed;
  quickCallArmed = null;
  if (asked && meeting && meeting.room === asked.room) ringQuickCall(asked);
}

function ringQuickCall(asked) {
  if (inCall || !e2eReady || !callRequestModal.classList.contains("hidden")) return;   // theirs rings here: answer that
  requestCall(asked.video);
}

/* ── Rename and forget, on request ──────────
   A right click opens them, and the keyboard's menu key — both are the
   browser's "contextmenu". Android sends that on a long press as well; an
   iPhone does not, so a press held for half a second opens them too (a
   finger that moves is scrolling, and lets go of it). The click a long
   press's release can send is not taken for a tap on the name. A tap
   anywhere else, or Escape, closes them; nothing opens while someone is
   being met. */
const HOLD_MS = 500;

function openPersonMenu(p) {
  if (meeting || forgetting) return;
  personMenuFor = p.room;
  drawPeople();
  const first = peopleList.querySelector(".person-menu-item");
  if (first) first.focus();                // for the keyboard: straight to Rename
}

function closePersonMenu() {
  if (personMenuFor === null) return;
  personMenuFor = null;
  drawPeople();
}

function holdForMenu(item, p) {
  let timer = null, from = null;
  const cancel = () => { clearTimeout(timer); timer = null; };
  item.addEventListener("pointerdown", e => {
    if (e.pointerType !== "touch") return;
    from = { x: e.clientX, y: e.clientY };
    cancel();
    timer = setTimeout(() => { timer = null; heldOpen = true; openPersonMenu(p); }, HOLD_MS);
  });
  item.addEventListener("pointermove", e => {
    if (timer && from && Math.hypot(e.clientX - from.x, e.clientY - from.y) > 10) cancel();
  });
  for (const type of ["pointerup", "pointercancel", "pointerleave"]) item.addEventListener(type, cancel);
}

function personMenu(p) {
  const menu = document.createElement("div");
  menu.className = "person-menu";
  menu.setAttribute("role", "menu");
  for (const [icon, label, act, kind] of [["pencil", "personRename", renamePerson, ""], ["trash", "personForget", askForget, " danger"]]) {
    const choice = document.createElement("button");
    choice.type = "button";
    choice.className = `person-menu-item${kind}`;
    choice.setAttribute("role", "menuitem");
    choice.setAttribute("aria-label", `${t(label)}: ${p.name}`);
    const words = document.createElement("span");
    words.textContent = t(label);
    choice.append(tablerIcon(icon), words);
    choice.onclick = () => { personMenuFor = null; act(p); };
    menu.appendChild(choice);
  }
  return menu;
}

/* A long press whose release sent no click (Android's does not) leaves
   nothing behind: the next touch starts afresh. */
document.addEventListener("pointerdown", () => { heldOpen = false; });
document.addEventListener("click", e => {
  /* The long press's own release: it neither meets (the name's click lets it
     pass) nor closes what it just opened. Cleared here, after the name's
     click, which runs first. Found trying it: cleared there, this closed the
     menu as its own release came up. */
  if (heldOpen) { heldOpen = false; return; }
  if (personMenuFor !== null && !(e.target && e.target.closest && e.target.closest(".person-menu"))) closePersonMenu();
});
document.addEventListener("keydown", e => { if (e.key === "Escape") closePersonMenu(); });

/** A tap on their name: make our room, or join theirs if they are waiting. */
function meetPerson(p) {
  if (meeting || listJoinId || pinJoinInFlight || (isConnecting && !currentSession)) return;
  /* A room of our own still waiting for its guest is given up for this. */
  if (currentSession) leaveBtn.click();
  meeting = p;
  waitingForUs.delete(p.room);        // tapped: coming, so no longer shown as waiting
  knockSent = false;
  isConnecting = true;
  roomKind = "saved"; pakeCode = null;
  pendingRoomSecret = p.secret;       // mixed into the key; never sent
  pendingMeet = { type: "meet-session", sessionId: p.room, side: p.side };
  sendPendingMeet();
  drawPeople();
}

function sendPendingMeet() {
  if (pendingMeet && ws && ws.readyState === WebSocket.OPEN) wsSend(pendingMeet);
}

/** First there: the room is made, and we wait in it — on their row, here in
    the lobby. A tap cancelled before this answer came has nothing to take up:
    the cancel's leave-session went after the meet, so the server has already
    let the room go. Another leave now could only take a room made since. */
function meetWaiting(data) {
  pendingMeet = null;
  if (!meeting || meeting.room !== data.sessionId) return;
  isHost = true;
  hostKey = typeof data.hostKey === "string" ? data.hostKey : null;
  reclaimPending = false;
  roomKind = "saved";
  currentSession = { sessionId: data.sessionId, token: null };
  roomSecret = meeting.secret;
  pendingRoomSecret = null;
  isConnecting = false;
  keepScreenOn(true);                 // a lock now would take the room with it
  drawPeople();
  knockFor(meeting);                  // they get alerts: tell them we are here
}

/** The wait for them is over without a chat — expired, lost, or refused. */
function endMeeting() {
  keepScreenOn(false);
  hostKey = null;
  reclaimPending = false;
  if (isHost) currentSession = null;
  roomSecret = null;
  pendingRoomSecret = null;
  isHost = false;
  isConnecting = false;
  roomKind = "pin";
  meeting = null;
  pendingMeet = null;
  knockSent = false;
  quickCall = null;                // a call asked for goes with the meeting
  quickCallArmed = null;
  lobbyStatus.replaceChildren();
  drawPeople();
}

/** This chat was opened again elsewhere — another tab, or this page opened
    afresh — and the seat went there. This copy stops, and nothing joins
    again by itself, so the two never take the seat back and forth. */
function savedSeatTaken() {
  const inChat = !chatScreen.classList.contains("hidden");
  clearConnectWatch();
  if (dataChannel) dataChannel.onclose = null;
  endCall(false);
  closePeerConnection();
  guestKey = null;
  seatPending = false;
  endMeeting();
  currentSession = null;
  if (!inChat) { showToast(t("savedElsewhere"), "info"); return; }
  voiceCallBtn.disabled = true;
  videoCallBtn.disabled = true;
  statsBar.textContent = "";
  setQuality(`⬤ ${t("seatTakenShort")}`, "failed");
  appendSys(t("savedElsewhere"));
  showReconnectButton();
}

/* ── Saving each other, in a chat ───────────── */

/** Once a chat is checked, it offers — once, as a line in the chat. */
function maybeOfferSave() {
  if (chatMessages.querySelector(".save-sys")) return;
  if (!G.mayOfferSave({ ready: e2eReady, secure: e2eSecureMode, verified: e2eVerified, savedRoom: roomKind === "saved" })) return;
  const line = document.createElement("div");
  line.className = "save-sys";
  chatMessages.appendChild(line);
  drawSaveLine("offer");
  scrollBottom();
}

/** The line: the offer, waiting for their answer, or saved. */
function drawSaveLine(state, name) {
  const line = chatMessages.querySelector(".save-sys");
  if (!line) return;
  const text = document.createElement("span");
  if (state !== "offer") {
    text.textContent = state === "waiting" ? t("saveLineWaiting") : I18N[LANG].saveLineDone(name);
    line.replaceChildren(text);
    return;
  }
  text.textContent = t("saveLineText");
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "reconnect-sys-btn";
  btn.append(tablerIcon("user-plus"), document.createTextNode(t("saveLineBtn")));
  btn.onclick = startSaveOffer;
  line.replaceChildren(text, btn);
}

function chatChecked() {
  return G.mayOfferSave({ ready: e2eReady, secure: e2eSecureMode, verified: e2eVerified, savedRoom: roomKind === "saved" });
}

/** Ours: name them, then ask them. Saved once they say yes. */
function startSaveOffer() {
  if (saveOffer || saveAsked) return;
  if (!chatChecked()) { showToast(t("savedVerifyFirst"), "warn"); return; }
  if (!peopleStorable()) { showToast(t("savedNoStorage"), "error"); return; }
  if (people.length >= G.SAVED_PEOPLE_MAX) { showToast(t("savedFull"), "warn"); return; }
  openSaveDialog("offer", {
    onConfirm: async name => {
      if (saveOffer || saveAsked || !chatChecked()) return;
      saveOffer = { secret: DC.makeRoomSecret(), name };
      if (!await dcSendE2e({ type: "save-offer", secret: saveOffer.secret })) {
        saveOffer = null;
        showToast(t("messageNotSent"), "error");
        return;
      }
      drawSaveLine("waiting");
    }
  });
}

/** Theirs: we are asked, and name them back — or say not now. */
async function receiveSaveOffer(data) {
  if (!G.saveOfferValid(data) || saveAsked) return;
  const decline = reason => dcSendE2e({ type: "save-decline", ...(reason ? { reason } : {}) }).catch(() => {});
  if (roomKind === "saved") { decline(); return; }       // already saved: nothing to ask
  /* Both pressed Save, and the offers crossed: both sides keep the same one,
     answered with the name already given. */
  if (saveOffer) {
    if (!G.keepTheirOffer(saveOffer.secret, data.secret)) return;    // they answer ours
    const { name } = saveOffer;
    saveOffer = null;
    await acceptSaveOffer(data.secret, name);
    return;
  }
  if (!chatChecked()) { decline("unverified"); showToast(t("savedVerifyFirst"), "warn"); return; }
  if (!peopleStorable()) { decline("storage"); showToast(t("savedNoStorage"), "error"); return; }
  if (people.length >= G.SAVED_PEOPLE_MAX) { decline(); showToast(t("savedFull"), "warn"); return; }
  saveAsked = { secret: data.secret };
  openSaveDialog("ask", {
    onConfirm: name => { if (saveAsked) acceptSaveOffer(saveAsked.secret, name); },
    onCancel:  () => { if (saveAsked) { saveAsked = null; decline(); } }
  });
}

async function acceptSaveOffer(secret, name) {
  saveAsked = null;
  const person = await addPerson(name, secret, "b");
  if (!person) { dcSendE2e({ type: "save-decline", reason: "storage" }).catch(() => {}); return; }
  dcSendE2e({ type: "save-accept" }).catch(() => {});
  drawSaveLine("done", person.name);
  showToast(I18N[LANG].savedDone(person.name), "info");
  savedInChatNow(person);
}

/** They said yes to ours: saved here too. */
async function receiveSaveAccept() {
  if (!saveOffer) return;
  const { secret, name } = saveOffer;
  saveOffer = null;
  const person = await addPerson(name, secret, "a");
  if (!person) return;
  drawSaveLine("done", person.name);
  showToast(I18N[LANG].savedDone(person.name), "info");
  savedInChatNow(person);
}

/** They said no, or could not. Their reason picks one of our sentences. */
function receiveSaveDecline(data) {
  if (!saveOffer) return;
  saveOffer = null;
  const reason = data && data.reason;
  showToast(t(reason === "unverified" ? "savedPeerVerifyFirst" : reason === "storage" ? "savedPeerNoStorage" : "savedDeclined"), "info");
  drawSaveLine("offer");
}

/** Keeps one more person, or says why not. Returns them as kept, or null. */
async function addPerson(rawName, secret, side) {
  const name = G.personName(rawName);
  if (!name || !G.SAVED_SECRET.test(secret)) return null;
  if (people.length >= G.SAVED_PEOPLE_MAX) { showToast(t("savedFull"), "warn"); return null; }
  const room = await DC.savedRoomName(secret);
  const next = G.savedPeople({ v: 1, people: [...people, { name, secret, room, side, savedAt: Date.now() }] });
  if (!storePeople(next)) { showToast(t("savedNoStorage"), "error"); return null; }
  people = next;
  drawPeople();
  fetchMail();                        // their mailbox, asked after from now on
  return people.find(p => p.secret === secret) || null;
}

function renamePerson(p) {
  openSaveDialog("rename", {
    value: p.name,
    onConfirm: name => {
      const next = people.map(q => q.room === p.room ? { ...q, name } : q);
      if (!storePeople(next)) { showToast(t("savedNoStorage"), "error"); return; }
      people = next;
      drawPeople();
    }
  });
}

function askForget(p) {
  forgetting = p.room;
  drawPeople();
}

function forgetPerson(p) {
  forgetting = null;
  const next = people.filter(q => q.room !== p.room);
  if (!storePeople(next)) { showToast(t("savedNoStorage"), "error"); drawPeople(); return; }
  people = next;
  /* Their conversation goes with them. */
  delete mailStore.threads[p.room];
  delete mailStore.seen[p.room];
  storeMail();
  forgetMailFiles(p.room);
  if (mailOpenFor === p.room) closeThread();
  drawPeople();
  renewKnockAddress(p);
}

/* Found in a security assessment: forgetting someone took them off this
   device and nothing more. They still held where to knock for it, and could
   go on making it say "Someone you saved wants to talk". A browser gives a
   device one address for all of them, so the only way to take it back from
   one is to give it up: with alerts on, the address is made afresh and the
   old one ended — the push service then calls it gone, and a knock to it
   goes nowhere. Everyone still saved gets the new one the next time they
   connect, as after alerts are turned on (shareKnockAddress); until then a
   knock from them finds the old one gone, so the toast says so. */
async function renewKnockAddress(forgotten) {
  if (!knockSub || knockStateNow() !== "on") return;
  if (ortooApp) return appRenew(forgotten);
  const old = knockSub;
  knockSub = null;                         // one renewal at a time; a second forget is covered by it
  try {
    await old.unsubscribe();
    const reg = await navigator.serviceWorker.ready;
    knockSub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: knockKeyBytes() });
    showToast(I18N[LANG].forgetRenewed(forgotten.name), "info");
  } catch (err) {
    console.warn("Alerts could not be made afresh:", err);
    knockSub = null;
    showToast(t("knockFailed"), "error");
  }
  knocksChanged();
}

/* ── The name dialog ─────────────────────────
   One dialog, three uses: naming someone we offer to save, naming them back
   when they offered, and renaming. */
function openSaveDialog(mode, { value = "", onConfirm, onCancel = null }) {
  const words = {
    offer:  ["saveTitle",    "saveHint",    "saveCancel"],
    ask:    ["saveAskTitle", "saveAskHint", "saveNotNow"],
    rename: ["renameTitle",  "renameHint",  "saveCancel"]
  }[mode];
  saveDialog = { mode, onConfirm, onCancel };
  saveTitle.textContent = t(words[0]);
  saveHint.textContent = t(words[1]);
  saveCancelBtn.textContent = t(words[2]);
  saveConfirmBtn.textContent = t("saveConfirm");
  saveNameInput.value = value;
  saveOverlay.classList.remove("hidden");
  setTimeout(() => saveNameInput.focus(), 100);
}

function closeSaveDialog() {
  saveOverlay.classList.add("hidden");
  saveDialog = null;
}

function confirmSaveDialog() {
  const name = G.personName(saveNameInput.value);
  if (!name) { saveNameInput.focus(); return; }
  const done = saveDialog && saveDialog.onConfirm;
  closeSaveDialog();
  if (done) done(name);
}

function cancelSaveDialog() {
  const cancel = saveDialog && saveDialog.onCancel;
  closeSaveDialog();
  if (cancel) cancel();
}

saveConfirmBtn.onclick = confirmSaveDialog;
saveCancelBtn.onclick = cancelSaveDialog;
saveNameInput.addEventListener("keydown", e => {
  if (e.key === "Enter" && !e.isComposing) { e.preventDefault(); confirmSaveDialog(); }
});

/* Saved or forgotten in another tab: the same list here. */
window.addEventListener("storage", e => {
  if (e.key !== PEOPLE_KEY) return;
  people = loadPeople();
  drawPeople();
});

people = loadPeople();
drawPeople();

/* ══════════════════════════════════════════════
   KNOCKS
   ─────────────────────────────────────────────
   Saving someone made meeting them one tap — if they opened the app too. Now
   the first to tap knocks: the other's device shows "Anu wants to talk", even
   with the app closed, and a tap on that opens the app and meets them.

   A device that wants knocks turns alerts on, with the switch by "Saved
   people": the browser asks, the worker (sw.js) is registered, and the
   browser's push service gives an address for this server's key. That
   address goes to each saved person sealed, over the chat — when they are
   saved, and each time they connect — and to the server only with a knock,
   from whoever is first in the room (see knock.js). An address the push
   service says is gone is forgotten.

   What it costs, said plainly: the push service (Google's, Apple's,
   Microsoft's or Mozilla's — whichever the browser uses) carries each knock.
   It cannot read it, but it sees that one came, and when. Nobody is knocked
   on who has not turned alerts on.                                         */

function knockStateNow() {
  return G.knockState({
    serverKey: Boolean(knockKey), supported: knockSupported || Boolean(ortooApp),
    appleTouch: !ortooApp && G.isAppleTouchDevice(navigator.userAgent, navigator.maxTouchPoints), standalone: runningInstalled(),
    permission: ortooApp ? (appNotifyAllowed() ? "granted" : "default") : knockSupported ? Notification.permission : "default",
    subscribed: Boolean(knockSub)
  });
}

function drawKnockSwitch() {
  const state = knockStateNow();
  knockBtn.classList.toggle("hidden", state === "hidden");
  knockBtn.dataset.state = state;
  if (state === "hidden") return;
  const [icon, label] = {
    off: ["bell", "knockOff"], on: ["bell-ringing", "knockOn"],
    blocked: ["bell-off", "knockBlocked"], install: ["bell", "knockInstall"]
  }[state];
  knockIcon.className = `ti ti-${icon}`;
  knockLabel.textContent = t(label);
  knockBtn.title = t("knockHint");
  knockBtn.setAttribute("aria-pressed", String(state === "on"));
}

function knockKeyBytes() {
  return Uint8Array.from(atob(knockKey.replace(/-/g, "+").replace(/_/g, "/")), c => c.charCodeAt(0));
}

/** The subscription is for the key this server signs with now. */
function subscribedToKey(sub) {
  const key = sub.options && sub.options.applicationServerKey;
  if (!key) return true;                 // a browser that does not say: believed
  return btoa(String.fromCharCode(...new Uint8Array(key))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "") === knockKey;
}

/** The worker, at this build's address — registering it again updates it. */
function knockWorker() {
  return navigator.serviceWorker.register(`sw.js?v=${APP_BUILD}`, { updateViaCache: "none" })
    .then(() => navigator.serviceWorker.ready);
}

/** The server sends knocks. Where alerts were on, they are taken up again:
    the worker brought to this build, and the subscription made afresh if the
    server's key has changed since. */
async function knockKeyArrived(key) {
  knockKey = key;
  /* In the app (phone or Windows) alerts are the app's — never the
     browser's, which in Edge would find no subscription of its own and turn
     the bell off again each time the window opened. */
  if (ortooApp) appKnocksResume();
  else if (knockSupported) {
    try {
      if (await navigator.serviceWorker.getRegistration()) {
        const reg = await knockWorker();
        let sub = await reg.pushManager.getSubscription();
        if (sub && !subscribedToKey(sub)) {
          await sub.unsubscribe();
          sub = Notification.permission === "granted"
            ? await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: knockKeyBytes() })
            : null;
        }
        knockSub = Notification.permission === "granted" ? sub : null;
      }
    } catch (err) {
      console.warn("Alerts could not be taken up:", err);
    }
  }
  drawPeople();
  ownerAlertNow(false);       // taken for the owner's before alerts were back: said now
}

async function knocksOn() {
  if (ortooApp) return appKnocksOn();
  /* Asked first, inside the tap: only then does a browser show its question. */
  const permission = await Notification.requestPermission();
  if (permission !== "granted") {
    drawKnockSwitch();
    if (permission === "denied") showToast(t("knockBlockedHint"), "warn");
    return;
  }
  try {
    const reg = await knockWorker();
    knockSub = await reg.pushManager.getSubscription() ||
               await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: knockKeyBytes() });
    showToast(t("knockOnDone"), "info");
  } catch (err) {
    console.warn("Alerts could not be turned on:", err);
    knockSub = null;
    showToast(t("knockFailed"), "error");
  }
  knocksChanged();
}

async function knocksOff() {
  if (ortooApp) setAppKnocksWanted(false);
  const sub = knockSub;
  knockSub = null;
  try { if (sub) await sub.unsubscribe(); } catch (_) { /* gone already */ }
  showToast(t("knockOffDone"), "info");
  knocksChanged();
}

/** On or off: the switch, and the person in this chat told at once. */
function knocksChanged() {
  drawPeople();
  if (knockPeer()) sendKnockAddress();
  shareKnockByMail();
  ownerAlertNow(true);
}

knockBtn.onclick = () => {
  const state = knockStateNow();
  if (state === "install") installOverlay.classList.remove("hidden");    // the Home Screen steps
  else if (state === "blocked") showToast(t("knockBlockedHint"), "warn");
  else if (state === "on") knocksOff();
  else knocksOn();
};

/** Where to knock for this device, while alerts are on. */
function knockAddress() {
  if (!knockSub || knockStateNow() !== "on") return null;
  const { endpoint, keys } = knockSub.toJSON();
  const address = { endpoint, p256dh: keys && keys.p256dh, auth: keys && keys.auth };
  return G.knockAddressValid(address) ? address : null;
}

/** Who this chat is with among the saved: the person met, or the one just
    saved here. */
function knockPeer() {
  return roomKind === "saved" ? meeting : savedInChat;
}

/** Tells them where to knock for us — or that alerts are off. */
function sendKnockAddress() {
  const address = knockAddress();
  const peer = knockPeer();
  dcSendE2e({ type: "knock-address", ...(address || { off: true }) })
    .then(sent => { if (sent !== false && peer) markKnockShared(peer.room, knockValue()); })
    .catch(() => {});
}

/* ── Where to knock, told by waiting message ──
   Asked for: turning alerts on reached a saved person only at the next live
   chat with them, so until then they could not knock. Now, whenever the
   address changes (alerts on or off, a new one after someone was forgotten),
   each saved person is also told by a waiting message — sealed like any
   other, never shown, and without "a message waits" for them. Their device
   takes it in the background the next time it fetches. What each person was
   last told is kept here (KNOCK_SHARED_KEY), so it goes once per change. */
const KNOCK_SHARED_KEY = "dc-knock-shared";
const knockMailPending = new Map();       // mail id → { room, value }, until the server keeps it

function knockSharedMap() {
  try { const m = JSON.parse(localStorage.getItem(KNOCK_SHARED_KEY) || "{}"); return m && typeof m === "object" ? m : {}; }
  catch (_) { return {}; }
}

function markKnockShared(room, value) {
  const m = knockSharedMap();
  m[room] = value;
  try { localStorage.setItem(KNOCK_SHARED_KEY, JSON.stringify(m)); } catch (_) { /* told again next time */ }
}

/** What they should know: the address now, or "off". */
function knockValue() {
  const a = knockAddress();
  return a ? a.endpoint : "off";
}

async function shareKnockByMail() {
  if (!knockKey) return;
  const address = knockAddress();
  const value = address ? address.endpoint : "off";
  const told = knockSharedMap();
  for (const p of people) {
    if (told[p.room] === value) continue;
    if (told[p.room] === undefined && value === "off") continue;       // never told: nothing to take back
    if ([...knockMailPending.values()].some(x => x.room === p.room && x.value === value)) continue;
    try {
      const id = DC.makeMailId(), at = Date.now();
      const sealed = await DC.sealMailBody(await mailKeyFor(p), { box: p.room, from: p.side, to: G.otherSide(p.side), id, at },
                                           { knock: address || { off: true } });
      knockMailPending.set(id, { room: p.room, value });
      wsSend({ type: "mail-drop", box: p.room, to: G.otherSide(p.side), id, at, iv: sealed.iv, ct: sealed.ct });
    } catch (err) { console.warn("Could not tell them where to knock:", err); }
  }
}

/** Once a channel, in a saved person's room: the address may have changed
    since — alerts turned on or off, a new subscription. */
function shareKnockAddress() {
  if (knockShared || roomKind !== "saved") return;
  knockShared = true;
  sendKnockAddress();
}

/** Saved in this chat: their address, if it came first, is theirs now — and
    they get ours. */
function savedInChatNow(person) {
  savedInChat = person;
  if (knockEarly) { const early = knockEarly; knockEarly = null; receiveKnockAddress(early); }
  sendKnockAddress();
}

/** Where to knock for them, as they sent it — or that they turned alerts off. */
function receiveKnockAddress(data) {
  const peer = knockPeer();
  if (!peer) { knockEarly = data; return; }          // still saving them here
  const address = data.off === true ? null : { endpoint: data.endpoint, p256dh: data.p256dh, auth: data.auth };
  if (address && !G.knockAddressValid(address)) return;
  setKnockAddress(peer.room, address);
}

function setKnockAddress(room, address) {
  const next = people.map(q => {
    if (q.room !== room) return q;
    const kept = { ...q };
    delete kept.knock;
    return address ? { ...kept, knock: address } : kept;
  });
  if (!storePeople(next)) return;
  people = next;
  const now = people.find(q => q.room === room);
  if (now && meeting && meeting.room === room) meeting = now;
  if (now && savedInChat && savedInChat.room === room) savedInChat = now;
  drawPeople();
}

/** First in their room, and they get alerts: knock. */
function knockFor(p) {
  if (p && p.knock) wsSend({ type: "knock", sessionId: p.room, to: p.knock });
}

/** The server's answer: knocked, or not — and an address gone for good is
    forgotten, so it is not tried again. */
function knockAnswered(data) {
  if (!meeting || data.sessionId !== meeting.room) return;
  if (data.gone === true) setKnockAddress(meeting.room, null);
  knockSent = data.ok === true;
  drawPeople();
}

/** The worker's copy, for naming who knocked: each person's room and name,
    and the page's language — nothing else. Only while alerts are on. */
function mirrorForKnocks() {
  if (ortooApp) { if (knockSub) appMirror(); return; }
  if (!knockSub || !window.indexedDB) return;
  const value = { lang: LANG, names: people.map(p => [p.room, p.name]) };
  try {
    const open = indexedDB.open("dc-knock", 1);
    open.onupgradeneeded = () => open.result.createObjectStore("kv");
    open.onsuccess = () => {
      const db = open.result;
      try {
        const tx = db.transaction("kv", "readwrite");
        tx.objectStore("kv").put(value, "people");
        tx.oncomplete = tx.onerror = tx.onabort = () => db.close();
      } catch (_) { db.close(); }
    };
  } catch (_) { /* storage off: a knock still comes, without the name */ }
}

/* ── Knocks in the Өртөө app ─────────────────
   The app (Android) has no browser push service, so the page asks the app
   (window.OrtooApp) for where to knock instead. That address is Portal's:
   Өртөө's server knocks there, signed with its knock key, and Portal — which
   runs beside the app — hands the sealed knock to the app, which opens it and
   shows "Anu wants to talk" with the name this phone gave them. Knocks need
   Portal switched on; turning alerts on switches it on. The address may come
   a little later (Portal connecting), so it is looked at again now and then.
   Whether alerts are wanted is kept here (localStorage), like a browser keeps
   its subscription.                                                        */
const APP_KNOCKS_KEY = "dc-app-knocks";
let appResumeTimer = null;

function appKnocksWanted() {
  try { return localStorage.getItem(APP_KNOCKS_KEY) === "1"; } catch (_) { return false; }
}

function setAppKnocksWanted(on) {
  try { if (on) localStorage.setItem(APP_KNOCKS_KEY, "1"); else localStorage.removeItem(APP_KNOCKS_KEY); }
  catch (_) { /* storage off: alerts last as long as this page */ }
}

function appNotifyAllowed() {
  try { return ortooApp.notifyAllowed() === true; } catch (_) { return false; }
}

/** The app's address now, checked — or null (Portal off, or not connected yet). */
function appAddress() {
  try {
    const a = JSON.parse(ortooApp.pushAddress() || "null");
    return a && G.knockAddressValid(a) ? { endpoint: a.endpoint, p256dh: a.p256dh, auth: a.auth } : null;
  } catch (_) { return null; }
}

/** Looks like a browser's subscription to the rest of this file. */
function appSub(a) {
  return { endpoint: a.endpoint, toJSON: () => ({ endpoint: a.endpoint, keys: { p256dh: a.p256dh, auth: a.auth } }),
           unsubscribe: async () => true };
}

const pause = ms => new Promise(r => setTimeout(r, ms));

/** Alerts wanted: take up the app's address. While there is none yet
    (Portal connecting), looked at again every 15 s for a while; and again
    whenever the app comes back on screen. */
let appRetries = 0;
function appKnocksResume(retry = false) {
  clearTimeout(appResumeTimer);
  if (!appKnocksWanted() || !knockKey) return;
  if (!retry) appRetries = 0;
  const a = appAddress();
  const had = knockSub ? knockSub.endpoint : null;
  knockSub = a ? appSub(a) : null;
  if ((a ? a.endpoint : null) !== had) knocksChanged();
  if (!a && appRetries++ < 20) appResumeTimer = setTimeout(() => appKnocksResume(true), 15_000);
}
if (ortooApp && typeof document.addEventListener === "function") {
  document.addEventListener("visibilitychange", () => { if (!document.hidden) appKnocksResume(); });
}

async function appKnocksOn() {
  if (!appNotifyAllowed()) {
    ortooApp.askNotify();                                   // Android's own question
    for (let i = 0; i < 60 && !appNotifyAllowed(); i++) await pause(500);
    if (!appNotifyAllowed()) { drawKnockSwitch(); showToast(t("knockBlockedHint"), "warn"); return; }
  }
  if (!ortooApp.portalOn()) ortooApp.turnPortalOn();
  setAppKnocksWanted(true);
  let a = appAddress();
  for (let i = 0; i < 40 && !a; i++) { await pause(500); a = appAddress(); }   // Portal connecting
  if (!a) { showToast(t("knockAppWaiting"), "info"); appKnocksResume(); drawKnockSwitch(); return; }
  knockSub = appSub(a);
  showToast(t("knockOnDone"), "info");
  knocksChanged();
  appKnocksResume();
}

/** Someone forgotten: a new address from the app; the old one stops working. */
async function appRenew(forgotten) {
  const before = knockSub ? knockSub.endpoint : null;
  knockSub = null;
  try { ortooApp.renewPush(); } catch (_) { /* answered below */ }
  let a = null;
  for (let i = 0; i < 24; i++) {
    await pause(500);
    a = appAddress();
    if (a && a.endpoint !== before) break;
    a = null;
  }
  if (a) { knockSub = appSub(a); showToast(I18N[LANG].forgetRenewed(forgotten.name), "info"); }
  else showToast(t("knockFailed"), "error");
  knocksChanged();
}

/** The app's copy, for naming who knocked: rooms, names and the words. */
function appMirror() {
  const w = I18N[LANG];
  try {
    ortooApp.setPeople(JSON.stringify({
      lang: LANG,
      names: people.map(p => [p.room, p.name]),
      words: { knockTitle: w.knockTitle("{name}"), knockSomeone: w.knockSomeone, knockBody: w.knockBody,
               mailTitle: w.mailNoticeTitle("{name}"), mailSomeone: w.mailNoticeSomeone, mailBody: w.mailNoticeBody }
    }));
  } catch (_) { /* a knock still comes, without the name */ }
}

/** A knock tapped in the app with this page already open. */
window.ortooAppOpened = (kind, room) => {
  if (!ortooApp || typeof room !== "string" || !G.SAVED_ROOM.test(room)) return;
  if (kind === "mail") answerMail(room); else answerKnock(room);
};

/* ── Someone waiting for us, shown on their name ──
   Asked for: when a saved person taps our name and waits, this lobby should
   show it — the knock's notification was easy to miss with the app open, and
   with alerts off there was none. While this page asks after the pair's
   mailboxes, the server says who waits for us and when they stop
   (meet-waiting): their row stands out — "wants to talk, tap to join" — and
   it is said once, with the chime if nobody is looking. Every link that comes
   up asks afresh (mailAtConnect), so nothing stays shown that has ended. */
function theyWait(room, waiting) {
  const p = people.find(q => q.room === room);
  if (!p || waitingForUs.has(room) === waiting) return;
  if (waiting) waitingForUs.add(room); else waitingForUs.delete(room);
  if (waiting && !(meeting && meeting.room === room)) {
    showToast(I18N[LANG].knockTitle(p.name), "info");
    noticeArrival();
  }
  drawPeople();
}

/** Their knock was tapped: meet them — if this page is free; if it is busy,
    say who. */
function answerKnock(room) {
  const p = people.find(q => q.room === room);
  if (!p || (meeting && meeting.room === room)) return;
  const free = chatScreen.classList.contains("hidden") && !meeting && !currentSession &&
               !isConnecting && !listJoinId && !pinJoinInFlight;
  if (!free) { showToast(I18N[LANG].knockTitle(p.name), "info"); return; }
  showLobbyTab("rooms");
  meetPerson(p);
}

/* Opened by tapping a knock: the worker names the room in the address. */
const _knockedRoom = (location.hash.match(/^#knock=(~[A-Za-z0-9_-]{43})$/) || [])[1] || null;
if (_knockedRoom) {
  history.replaceState({}, "", `${location.pathname}${location.search}`);
  answerKnock(_knockedRoom);
}
/* Tapped with this page already open: the worker says so. */
if (knockSupported) {
  navigator.serviceWorker.addEventListener("message", e => {
    const d = e.data;
    if (!d || typeof d.room !== "string" || !G.SAVED_ROOM.test(d.room)) return;
    if (d.type === "knock") answerKnock(d.room);
    else if (d.type === "mail") answerMail(d.room);
  });
}

/* ══════════════════════════════════════════════
   WAITING MESSAGES
   ─────────────────────────────────────────────
   A chat needs both people there at once. Now a saved person who is away
   can be written to: the message waits on the server — the Pi at home —
   until they open the app, and is theirs then. They can write back the same
   way. Each person's envelope, by their name, opens the conversation, and
   says how many are new.

   Sealed here, before it goes (DC.sealMail): with a key worked out from the
   secret only the two devices share, and bound to where it belongs — the
   pair's mailbox, who wrote it, to whom, its id and its time. The server
   keeps it and hands it over (mailbox.js); it cannot read it, change it, or
   pass one off as from the other. One opened as anything else does not
   open, and one delivered twice is shown once (the ids taken, kept here).

   A message goes again, by itself, until the server says it has kept it —
   so one written while the link is down is not lost. Whoever has the app
   open hears of a new one at once; whoever has alerts on and is away is
   told "Anu sent you a message". Each conversation is kept on this device
   only, up to G.MAIL_THREAD_MAX messages, and goes when the person is
   forgotten or it is cleared.

   A photo or file can wait too — see "Photos and files" below.             */
const MAIL_KEY = "dc-mail";
const mailKeys = new Map();              // "room:epoch" → that key, worked out or imported once

function loadMail() {
  try { return G.mailStore(JSON.parse(localStorage.getItem(MAIL_KEY) || "null")); }
  catch (_) { return G.mailStore(null); }
}

/** Kept, or false: storage off or full. What is on screen stays either way. */
function storeMail() {
  try { localStorage.setItem(MAIL_KEY, JSON.stringify(mailStore)); return true; }
  catch (_) { return false; }
}

function threadFor(room) {
  if (!mailStore.threads[room]) mailStore.threads[room] = { read: 0, items: [] };
  return mailStore.threads[room];
}

/** One more message in a conversation: in time order, the oldest let go past the limit. */
function addToThread(room, item) {
  const thread = threadFor(room);
  thread.items.push(item);
  thread.items.sort((x, y) => x.at - y.at);
  if (thread.items.length > G.MAIL_THREAD_MAX) thread.items.splice(0, thread.items.length - G.MAIL_THREAD_MAX);
}

/** One epoch of a pair's mailbox key: 0 worked out from their secret, as it
    always was; any other handed over at a live meeting (see "A fresh mailbox
    key at each meeting"). */
function mailKeyAt(p, epoch) {
  const id = `${p.room}:${epoch}`;
  if (!mailKeys.has(id)) mailKeys.set(id, epoch === 0 ? DC.mailboxKey(p.secret) : DC.importMailKey(G.mailKeyState(p.mk).keys[epoch]));
  return mailKeys.get(id);
}

/** The key ours are sealed with now. */
function mailKeyFor(p) {
  return mailKeyAt(p, G.mailKeyState(p.mk).send);
}

/** Every key theirs might be sealed with, most likely first. */
function mailKeysToTry(p) {
  return Promise.all(G.mailKeyOrder(p.mk).map(epoch => mailKeyAt(p, epoch)));
}

/* ── A fresh mailbox key at each meeting ─────
   Asked for: messages that wait on the Pi were sealed with one key for as
   long as two people stayed saved, so whoever later had it — and a copy of
   what passed through the server — could read them all. Now, once in each
   live chat in a saved person's own room, side "a" makes a new random key
   and hands it over sealed in that chat (mail-key); side "b" keeps it and
   seals with it at once, and says so (mail-key-ok); side "a" seals with it
   from then on. A chat that ends before the yes leaves "a" sealing with the
   old one — nothing is lost — and the next meeting hands over another. The
   rules are in guards.js (proposeMailKey, acceptMailKey, confirmMailKey). */
let mailKeySent = false;      // this channel's key, offered once
let mailKeyOffer = null;      // ours: { room, epoch } until they say they have it

/** The saved person this chat is with — in their own room only. */
function mailKeyPeer() {
  return roomKind === "saved" && meeting && chatGreen() ? meeting : null;
}

function rotateMailKey() {
  const p = mailKeyPeer();
  if (mailKeySent || !p || p.side !== "a") return;
  mailKeySent = true;
  const { mk, epoch } = G.proposeMailKey(p.mk, DC.makeMailKey());
  if (!setMailKeys(p.room, mk)) return;             // kept first: theirs under it must open here
  mailKeyOffer = { room: p.room, epoch };
  dcSendE2e({ type: "mail-key", epoch, key: mk.keys[epoch] }).catch(() => {});
}

function receiveMailKey(data) {
  const p = mailKeyPeer();
  if (!p || p.side !== "b") return;
  const { mk, ack } = G.acceptMailKey(p.mk, data);
  if (!ack || !setMailKeys(p.room, mk)) return;     // not kept: no yes, and they go on with the old one
  dcSendE2e({ type: "mail-key-ok", epoch: data.epoch }).catch(() => {});
}

function receiveMailKeyOk(data) {
  if (!mailKeyOffer || !data || data.epoch !== mailKeyOffer.epoch) return;
  const p = people.find(q => q.room === mailKeyOffer.room);
  mailKeyOffer = null;
  if (p) setMailKeys(p.room, G.confirmMailKey(p.mk, data.epoch));
}

/** Kept with the person, and what this page holds of the old keys let go. */
function setMailKeys(room, mk) {
  const next = people.map(q => (q.room === room ? { ...q, mk } : q));
  if (!storePeople(next)) return false;
  people = next;
  for (const id of [...mailKeys.keys()]) if (id.startsWith(`${room}:`)) mailKeys.delete(id);
  const now = people.find(q => q.room === room);
  if (now && meeting && meeting.room === room) meeting = now;
  if (now && savedInChat && savedInChat.room === room) savedInChat = now;
  return true;
}

/** The envelope by their name, with how many of theirs are new. */
function mailTool(p) {
  const unread = G.mailUnread(mailStore.threads[p.room]);
  const tool = document.createElement("button");
  tool.type = "button";
  tool.className = unread ? "person-tool mail has-new" : "person-tool mail";
  tool.setAttribute("aria-label", `${t("personMail")}: ${p.name}${unread ? ` — ${I18N[LANG].mailUnreadCount(unread)}` : ""}`);
  tool.title = t("personMail");
  tool.appendChild(tablerIcon("mail"));
  if (unread) {
    const count = document.createElement("span");
    count.className = "mail-count";
    count.textContent = unread > 9 ? "9+" : String(unread);
    tool.appendChild(count);
  }
  tool.onclick = () => openThread(p);
  return tool;
}

/** Ours, sealed here and handed to the server; shown at once as on its way. */
async function sendMail(p, text) {
  const id = DC.makeMailId();
  const at = Date.now();
  const sealed = await DC.sealMail(await mailKeyFor(p), { box: p.room, from: p.side, to: G.otherSide(p.side), id, at, text });
  const item = { id, at, mine: true, text, state: "sending", iv: sealed.iv, ct: sealed.ct };
  addToThread(p.room, item);
  storeMail();
  dropMail(p, item);
  drawThread();
}

/** To the server — and where to knock for them, if they get alerts, so it
    can tell them a message waits. */
function dropMail(p, item) {
  wsSend({ type: "mail-drop", box: p.room, to: G.otherSide(p.side), id: item.id, at: item.at, iv: item.iv, ct: item.ct,
           ...(item.file ? { file: true } : {}), ...(p.knock ? { knock: p.knock } : {}) });
}

/** Each time the link comes up: ours the server has not said it kept, again
    (it keeps each once), and what waits for us, asked after. */
function mailAtConnect() {
  /* Who waits for us is asked afresh with the mailboxes: a wait that ended
     while the link was down is not left showing. */
  if (waitingForUs.size) { waitingForUs.clear(); drawPeople(); }
  knockMailPending.clear();               // not kept before the link went: told again below
  shareKnockByMail();
  for (const p of people) {
    for (const item of (mailStore.threads[p.room] || { items: [] }).items) {
      if (item.mine && item.state === "sending" && item.iv && item.ct) {
        if (item.file) queueMailFile(p, item); else dropMail(p, item);   // a file: sent first, again
      }
    }
  }
  fetchMail();
}

function fetchMail() {
  if (people.length) wsSend({ type: "mail-fetch", files: true, boxes: people.map(p => ({ box: p.room, side: p.side })) });
}

/** The server kept ours — or would not, and why. */
function mailAnswered(data, kept) {
  const told = knockMailPending.get(data.id);
  if (told) {
    knockMailPending.delete(data.id);
    if (kept) markKnockShared(told.room, told.value);
    return;
  }
  for (const [room, thread] of Object.entries(mailStore.threads)) {
    const item = thread.items.find(m => m.mine && m.id === data.id);
    if (!item || item.state !== "sending") continue;
    item.state = kept ? "kept" : "refused";
    delete item.iv;                       // sealed for sending; not needed now
    delete item.ct;
    storeMail();
    if (!kept) showToast(t(G.mailRefusalKey(data.code)), "error");
    if (mailOpenFor === room) drawThread();
    return;
  }
}

/** Theirs, from the server — one delivery at a time, so two that cross are
    not both taken for new. */
let mailQueue = Promise.resolve();
function receiveMail(data) {
  mailQueue = mailQueue.then(() => (ownerBox && data.box === ownerBox ? takeNotes(data) : takeMail(data)))
    .catch(err => console.error("Messages could not be taken:", err));
  return mailQueue;
}

/** Opened here — or not at all — kept, and the server told it can let them go. */
async function takeMail(data) {
  const p = people.find(q => q.room === data.box && q.side === data.side);
  const items = Array.isArray(data.items) ? data.items.filter(m => m && typeof m.id === "string") : [];
  if (!p || !items.length) return;
  const keys = await mailKeysToTry(p);
  const seen = new Set(mailStore.seen[p.room] || []);
  const taken = [];                                      // the server may let these go
  let fresh = 0;
  let lost = 0;
  for (const m of items) {
    if (seen.has(m.id)) { taken.push(m.id); continue; }  // delivered before: shown once
    const where = { box: p.room, from: G.otherSide(p.side), to: p.side, id: m.id };
    let body = null;
    for (const key of keys) if ((body = await DC.openMailBody(key, { ...where, at: m.at, iv: m.iv, ct: m.ct }))) break;
    if (body && "knock" in body) {                       // where to knock for them now: taken, never shown
      seen.add(m.id);
      taken.push(m.id);
      if (body.knock === null) setKnockAddress(p.room, null);
      else if (G.knockAddressValid(body.knock)) setKnockAddress(p.room, body.knock);
      continue;
    }
    const file = body && body.file && G.mailFileValid(body.file) && Number.isSafeInteger(m.at) ? body.file : null;
    if (file) {
      const got = await fetchMailFile(p, keys, where, file);
      if (got === "later") continue;                     // no answer: left there, asked for next time
      seen.add(m.id);
      taken.push(m.id);
      if (got === "gone") { lost++; continue; }
      addToThread(p.room, { id: m.id, at: m.at, mine: false, file });
      fresh++;
      continue;
    }
    seen.add(m.id);                                      // opened or not, never tried again
    taken.push(m.id);
    const text = body && typeof body.text === "string" ? body.text : null;
    if (text === null || !G.messageFits(text) || !Number.isSafeInteger(m.at)) continue;
    addToThread(p.room, { id: m.id, at: m.at, mine: false, text });
    fresh++;
  }
  mailStore.seen[p.room] = [...seen].slice(-G.MAIL_SEEN_MAX);
  if (mailOpenFor === p.room) threadFor(p.room).read = Date.now();
  storeMail();
  if (taken.length) wsSend({ type: "mail-ack", box: p.room, side: p.side, ids: taken });
  if (lost) showToast(t("mailFileGone"), "warn");
  if (!fresh) return;
  drawPeople();
  if (mailOpenFor === p.room) { drawThread(); return; }
  showToast(I18N[LANG].mailArrived(p.name), "info");
  noticeArrival();
}

/* ── The conversation ────────────────────── */

function openThread(p) {
  if (mailOpenFor !== p.room) letMailUrlsGo();
  mailOpenFor = p.room;
  mailTitle.textContent = p.name;
  mailHint.textContent = t("mailHint");
  mailClearBtn.classList.remove("asking");
  mailClearBtn.textContent = t("mailClear");
  threadFor(p.room).read = Date.now();
  storeMail();
  mailOverlay.classList.remove("hidden");
  drawThread();
  drawPeople();
  fetchMail();                                           // anything newer
  setTimeout(() => mailInput.focus(), 100);
}

function closeThread() {
  closeImageViewer();                                    // its picture is about to be let go of
  mailOverlay.classList.add("hidden");
  mailOpenFor = null;
  letMailUrlsGo();
  drawPeople();
}

function drawThread() {
  if (!mailOpenFor) return;
  const items = (mailStore.threads[mailOpenFor] || { items: [] }).items;
  if (!items.length) {
    const empty = document.createElement("div");
    empty.className = "mail-empty";
    empty.textContent = t("mailEmpty");
    mailList.replaceChildren(empty);
    return;
  }
  mailList.replaceChildren(...items.map(mailBubble));
  mailList.scrollTop = mailList.scrollHeight;
}

function mailBubble(m) {
  const row = document.createElement("div");
  row.className = `mail-item ${m.mine ? "me" : "peer"}`;
  const bubble = document.createElement("div");
  bubble.className = "mail-bubble";
  if (m.file) fillMailFile(bubble, m);
  else fillMessage(bubble, m.text);                      // links tappable, nothing else made of it
  row.appendChild(bubble);
  const meta = document.createElement("div");
  meta.className = m.state === "refused" ? "mail-meta refused" : "mail-meta";
  const when = new Date(m.at).toLocaleString([], { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
  meta.textContent = m.mine ? `${when} · ${t({ sending: "mailSending", kept: "mailKept", refused: "mailNotSent" }[m.state])}` : when;
  row.appendChild(meta);
  return row;
}

function sendFromThread() {
  const p = people.find(q => q.room === mailOpenFor);
  const text = mailInput.value;
  if (!p || !text.trim()) return;
  if (!G.messageFits(text)) { showToast(I18N[LANG].messageTooLong(G.MAX_MESSAGE_CHARS), "warn"); return; }
  mailInput.value = "";
  sendMail(p, text).catch(err => { console.error("Message could not be sealed:", err); showToast(t("mailNotSent"), "error"); });
}

mailSendBtn.onclick = sendFromThread;
mailInput.addEventListener("keydown", e => {
  if (e.key !== "Enter") return;
  if (!G.enterSends({ touch: typingWithFinger(), shift: e.shiftKey, composing: e.isComposing || e.keyCode === 229 })) return;
  e.preventDefault();
  sendFromThread();
});
mailCloseBtn.onclick = closeThread;
mailOverlay.onclick = e => { if (e.target === mailOverlay) closeThread(); };

/* Clear: a second tap, so one is not enough to lose a conversation. The ids
   taken are kept, so nothing cleared comes back. */
mailClearBtn.onclick = () => {
  if (!mailOpenFor) return;
  if (!mailClearBtn.classList.contains("asking")) {
    mailClearBtn.classList.add("asking");
    mailClearBtn.textContent = t("mailClearSure");
    return;
  }
  mailClearBtn.classList.remove("asking");
  mailClearBtn.textContent = t("mailClear");
  threadFor(mailOpenFor).items = [];
  storeMail();
  forgetMailFiles(mailOpenFor);
  letMailUrlsGo();
  drawThread();
  drawPeople();
};

/* ── Photos and files ────────────────────────
   One that waits is sealed here whole (DC.sealMailFile) and sent to the
   server first — over the web, not the link: it can be 50 MB — then
   described in a message of its own, sealed like any other ({ file: { name,
   type, size } }, DC.sealMailBody), which goes as any other. The other
   device takes that message, fetches the file, opens it, and keeps it.

   Each side keeps its copy in this browser — IndexedDB, "dc-mail-files":
   the conversation in localStorage has room for words, not pictures — in
   memory where that is off, and lets it go with the conversation. A copy
   is only ever given the type presentAs allows, so a file that says it is
   a page is saved, never opened as one. One that cannot be fetched is asked
   for again next time; one the server no longer has, or that does not
   open, is said to be lost, once. */
const MAIL_FILES_DB = "dc-mail-files";
const mailFilesHere = new Map();         // `${room}/${id}` → Blob, without IndexedDB
const mailFilesQueued = new Set();       // ids on their way to the server
const mailUrls = new Map();              // `${room}/${id}` → address, while that conversation is open
let mailFileQueue = Promise.resolve();
let mailFileMaxBytes = G.MAIL_FILE_MAX;  // the server's say, from /api/ping: 0, it keeps none

function mailFilesDb() {
  return new Promise((resolve, reject) => {
    if (!window.indexedDB) { reject(new Error("no IndexedDB")); return; }
    const open = indexedDB.open(MAIL_FILES_DB, 1);
    open.onupgradeneeded = () => open.result.createObjectStore("files");
    open.onsuccess = () => resolve(open.result);
    open.onerror = () => reject(open.error);
  });
}

async function mailFilesDo(mode, fn) {
  const db = await mailFilesDb();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction("files", mode);
      const req = fn(tx.objectStore("files"));
      tx.oncomplete = () => resolve(req.result);
      tx.onerror = tx.onabort = () => reject(tx.error);
    });
  } finally { db.close(); }
}

async function keepMailFile(room, id, blob) {
  try { await mailFilesDo("readwrite", store => store.put(blob, `${room}/${id}`)); }
  catch (_) { mailFilesHere.set(`${room}/${id}`, blob); }
}

async function mailFileBlob(room, id) {
  if (mailFilesHere.has(`${room}/${id}`)) return mailFilesHere.get(`${room}/${id}`);
  try { return (await mailFilesDo("readonly", store => store.get(`${room}/${id}`))) || null; }
  catch (_) { return null; }
}

/** A conversation's files, gone from this device. ("0" follows "/".) */
function forgetMailFiles(room) {
  for (const key of [...mailFilesHere.keys()]) if (key.startsWith(`${room}/`)) mailFilesHere.delete(key);
  mailFilesDo("readwrite", store => store.delete(IDBKeyRange.bound(`${room}/`, `${room}0`, false, true))).catch(() => {});
}

function letMailUrlsGo() {
  for (const url of mailUrls.values()) URL.revokeObjectURL(url);
  mailUrls.clear();
}

/** Ours: kept here, described, shown as on its way, then sent in turn. */
async function sendMailFile(p, file) {
  if (!mailFileMaxBytes) { showToast(t("mailFilesOff"), "warn"); return; }
  if (file.size > mailFileMaxBytes) { showToast(t("mailFileTooBig"), "warn"); return; }
  const id = DC.makeMailId();
  const at = Date.now();
  const meta = { name: String(file.name || "file").slice(0, 255), type: String(file.type || "").slice(0, 100), size: file.size };
  await keepMailFile(p.room, id, new Blob([file], { type: G.presentAs("image", meta.type).blobType }));
  const sealed = await DC.sealMailBody(await mailKeyFor(p), { box: p.room, from: p.side, to: G.otherSide(p.side), id, at }, { file: meta });
  const item = { id, at, mine: true, file: meta, state: "sending", iv: sealed.iv, ct: sealed.ct };
  addToThread(p.room, item);
  storeMail();
  drawThread();
  return queueMailFile(p, item);
}

/** One at a time — the server takes only a few at once from everyone. */
function queueMailFile(p, item) {
  if (mailFilesQueued.has(item.id)) return mailFileQueue;
  mailFilesQueued.add(item.id);
  mailFileQueue = mailFileQueue
    .then(() => deliverMailFile(p, item))
    .catch(err => console.error("A file could not be sent:", err))
    .finally(() => mailFilesQueued.delete(item.id));
  return mailFileQueue;
}

/** Its bytes to the server, sealed afresh from the copy kept here, then its
    message. A server that says no: not sent, and why. No answer at all: it
    stays on its way, and goes when the link next comes up. */
async function deliverMailFile(p, item) {
  if (item.state !== "sending") return;
  const blob = await mailFileBlob(p.room, item.id);
  if (!blob) { mailAnswered({ id: item.id, code: "gone" }, false); return; }
  const to = G.otherSide(p.side);
  const sealed = await DC.sealMailFile(await mailKeyFor(p), { box: p.room, from: p.side, to, id: item.id },
                                       new Uint8Array(await blob.arrayBuffer()));
  let res;
  try {
    res = await fetch(`${SERVER_URL}/api/mailbox/file`, {
      method: "POST",
      headers: { "X-DC-Client": "1", "Content-Type": "application/octet-stream", "X-DC-Mail": `${p.room}:${to}:${item.id}:${sealed.length}` },
      body: sealed
    });
  } catch (_) { return; }
  if (!res.ok) {
    const code = await res.json().then(j => j && j.code, () => null);
    mailAnswered({ id: item.id, code }, false);
    return;
  }
  dropMail(p, item);
}

/** Theirs, fetched, opened and kept here: "ok"; "gone" — the server has no
    such file, or it does not open as this one; or "later" — no answer. Each
    key is tried: the file is sealed when it is sent, which can be after a
    meeting handed over a newer key than its message was sealed with. */
async function fetchMailFile(p, keys, where, meta) {
  return fetchSealedFile(`${p.room}:${p.side}:${where.id}`, async sealed => {
    for (const key of keys) {
      const bytes = await DC.openMailFile(key, where, sealed);
      if (bytes) return bytes;
    }
    return null;
  }, meta, p.room, where.id);
}

/** A waiting file — a message's or a note's — fetched by its "box:side:id",
    opened by `open`, and kept here under `room`: as fetchMailFile says. */
async function fetchSealedFile(named, open, meta, room, id) {
  let res;
  try {
    res = await fetch(`${SERVER_URL}/api/mailbox/file`, { headers: { "X-DC-Client": "1", "X-DC-Mail": named } });
  } catch (_) { return "later"; }
  if (res.status === 404) return "gone";
  if (!res.ok) return "later";
  let sealed;
  try { sealed = new Uint8Array(await res.arrayBuffer()); } catch (_) { return "later"; }
  const bytes = await open(sealed);
  if (!bytes || bytes.length !== meta.size) return "gone";
  await keepMailFile(room, id, new Blob([bytes], { type: G.presentAs("image", meta.type).blobType }));
  return "ok";
}

/** A photo drawn, tap to see it big; a file by its name and size, tap to save
    it — from the copy kept here, once it is read back. */
function fillMailFile(bubble, m, room = mailOpenFor, urls = mailUrls, notHere = null) {
  /* DCS.fmtBytes, not fmtBytes: this runs as the page loads, when a tapped
     "a message waits" opens a conversation — before fmtBytes is declared.
     `room` and `urls`: a conversation's, or the owner's inbox's. `notHere`:
     what to make of the chip when the file is not on this device — said
     missing, if nothing. */
  const image = G.presentAs("image", m.file.type).kind === "image";
  const chip = document.createElement("a");
  chip.className = "mail-file";
  const info = document.createElement("div");
  const name = document.createElement("div");
  name.className = "mail-file-name";
  name.textContent = m.file.name;
  const size = document.createElement("div");
  size.className = "mail-file-size";
  size.textContent = DCS.fmtBytes(m.file.size);
  info.append(name, size);
  chip.append(tablerIcon(image ? "photo" : "file"), info);
  bubble.replaceChildren(chip);
  const key = `${room}/${m.id}`;
  const show = url => {
    if (!image) { chip.href = url; chip.download = m.file.name; return; }
    const img = document.createElement("img");
    img.className = "mail-image";
    img.alt = m.file.name;
    img.onclick = () => openImageViewer(url, m.file.name);
    img.onerror = () => { bubble.classList.remove("has-image"); chip.href = url; chip.download = m.file.name; bubble.replaceChildren(chip); };
    img.src = url;
    bubble.classList.add("has-image");
    bubble.replaceChildren(img);
  };
  if (urls.has(key)) { show(urls.get(key)); return; }
  mailFileBlob(room, m.id).then(blob => {
    if (urls === mailUrls && mailOpenFor !== room) return;   // the conversation closed meanwhile
    if (!blob && notHere) { notHere(m, chip, size); return; }
    if (!blob) { chip.classList.add("missing"); size.textContent = `${DCS.fmtBytes(m.file.size)} · ${t("mailFileMissing")}`; return; }
    if (!urls.has(key)) urls.set(key, URL.createObjectURL(blob));
    show(urls.get(key));
  });
}

mailAttachBtn.onclick = () => mailFileInput.click();
mailFileInput.onchange = () => {
  const p = people.find(q => q.room === mailOpenFor);
  const files = [...mailFileInput.files];
  mailFileInput.value = "";
  if (!p) return;
  for (const file of files) {
    sendMailFile(p, file).catch(err => { console.error("A file could not be sealed:", err); showToast(t("mailNotSent"), "error"); });
  }
};

/** "A message waits" tapped: their conversation, and anything newer. */
function answerMail(room) {
  const p = people.find(q => q.room === room);
  if (p) { openThread(p); return; }
  ownerReady.then(() => { if (ownerKeysHere && room === ownerBox) openInbox(); });
}

mailStore = loadMail();
drawPeople();

/* ══════════════════════════════════════════════
   OWNER INBOX
   ─────────────────────────────────────────────
   "Leave a note" was an email to the app's owner, through a mail company
   that read every word. Now a note is sealed on the visitor's device to the
   owner's lock (DC.OWNER_LOCK, written in the app's own code), left on the
   server like a waiting message — in the inbox the lock names, side "a" —
   and opened only on the owner's devices.

   Those devices keep the owner code (dc-owner), which the two private keys
   are worked out from. On each connection the server's hello carries a word
   for that connection alone; the owner's device signs it (owner-hello), and
   from then on the server hands it the notes, lets them go when it says so,
   and alerts it where it says (owner-alert). Read in the Notes tab itself —
   asked for: no button, no window, just the notes, day by day, a day
   opening to its own.

   Kept on the server until the owner deletes them — asked for, so that
   every one of the owner's devices has every note. Each device keeps the
   words (mailStore, under the inbox's name), and is sent the whole list
   each time it asks, so one deleted on another device goes from here too.
   A photo or file stays on the server until it is tapped; then it is
   fetched, opened and kept here (IndexedDB). Deleting is said to the
   server, and said again until the list shows it gone (`deleting`).

   Set up from "Own this app?": a fresh code, to be saved, and the lock it
   makes, to be written into protocol.js. Until that is this code's lock,
   the device waits — and nobody can leave a note.                         */
const OWNER_KEY = "dc-owner";
let ownerBox = null;              // the inbox's name on the server, from OWNER_LOCK
let ownerKeysHere = null;         // this device's keys, when its code makes OWNER_LOCK
let ownerCodeHere = null;         // the code kept here, whether or not it does (yet)
let ownerLockHere = null;         // the lock that code makes
let ownerNonce = null;            // this connection's word, from the server's hello
let ownerConfirmed = false;       // the server takes this connection for the owner's
let ownerForgetting = false;
let inboxClearing = false;
let inboxNewSince = 0;            // notes after this were new when the tab was last looked at
const inboxOpenDays = new Set();  // the days opened, by dayKey
const inboxUrls = new Map();      // `${room}/${id}` → address, for the inbox's pictures
const noteAnswers = new Map();    // a note's id → what to do with the server's answer
const NOTE_ANSWER_MS = 20_000;

function loadOwnerCode() {
  try {
    const kept = JSON.parse(localStorage.getItem(OWNER_KEY) || "null");
    return kept && kept.v === 1 ? DC.normalizeOwnerCode(kept.code) : null;
  } catch (_) { return null; }
}

/** Kept (or let go, for null) — false where storage is off. */
function storeOwnerCode(code) {
  try {
    if (code) localStorage.setItem(OWNER_KEY, JSON.stringify({ v: 1, code }));
    else localStorage.removeItem(OWNER_KEY);
    return true;
  } catch (_) { return false; }
}

/** Who this device is to the inbox, from the code kept here. */
async function ownerFromCode() {
  ownerCodeHere = loadOwnerCode();
  ownerKeysHere = null;
  ownerLockHere = null;
  if (ownerCodeHere && window.DCNoble) {
    const keys = await DC.ownerKeys(ownerCodeHere, window.DCNoble.p256);
    ownerLockHere = keys ? keys.lock : null;
    if (keys && keys.lock === OWNER_LOCK) ownerKeysHere = keys;
  }
  drawOwner();
  drawWhereBtn();
  ownerConnect();
}

const ownerReady = (async () => {
  ownerBox = OWNER_LOCK ? await DC.inboxName(OWNER_LOCK) : null;
  await ownerFromCode();
})().catch(err => console.error("The inbox could not be worked out here:", err));

/** The server's hello: a connection, and its word to sign. */
function ownerHello(nonce) {
  ownerNonce = typeof nonce === "string" ? nonce : null;
  ownerConfirmed = false;
  ownerConnect();
}

/** The owner's device says it is, once a connection. */
function ownerConnect() {
  if (!ownerKeysHere || !ownerNonce || ownerConfirmed) return;
  const nonce = ownerNonce;
  DC.proveOwner(ownerKeysHere, ownerBox, nonce)
    .then(proof => { if (nonce === ownerNonce) wsSend({ type: "owner-hello", proof }); })
    .catch(err => console.error("Could not show this is the owner's device:", err));
}

/** Taken for the owner's: the notes, and where to alert this device. */
function ownerAccepted() {
  ownerConfirmed = true;
  sendDeletes();
  fetchInbox();
  ownerAlertNow(false);
}

function fetchInbox() {
  if (ownerConfirmed && ownerBox) wsSend({ type: "mail-fetch", files: true, boxes: [{ box: ownerBox, side: "a" }] });
}

/** Where the owner is alerted of a note: this device, while its alerts are on.
    One with them off says nothing — unless they were just turned off here
    (`clear`) — so it does not undo another of the owner's devices. */
function ownerAlertNow(clear) {
  if (!ownerConfirmed) return;
  const knock = knockAddress();
  if (knock || clear) wsSend({ type: "owner-alert", knock });
}

/** The owner's notes, as the server holds them — the whole list, each time.
    New ones are opened and kept here: their words, and a file's description
    (the file itself when tapped). Ones another of the owner's devices
    deleted go from here too. One that does not open is no note: the server
    is told to let it go. */
async function takeNotes(data) {
  if (!ownerKeysHere || data.side !== "a") return;
  const listed = Array.isArray(data.items) ? data.items.filter(m => m && typeof m.id === "string") : [];
  const thread = threadFor(ownerBox);
  const onServer = new Set(listed.map(m => m.id));
  const deletedElsewhere = thread.items.filter(m => m.pi && !onServer.has(m.id));
  for (const m of deletedElsewhere) forgetNoteFile(m);
  if (deletedElsewhere.length) thread.items = thread.items.filter(m => !deletedElsewhere.includes(m));
  thread.deleting = (thread.deleting || []).filter(id => onServer.has(id));   // still there: said again below
  const deleting = new Set(thread.deleting);
  const known = new Set(thread.items.map(m => m.id));
  let last = null, fresh = 0;
  for (const m of listed) {
    if (known.has(m.id) || deleting.has(m.id)) continue;
    const note = await DC.openNote(ownerKeysHere, { box: ownerBox, id: m.id, iv: m.iv, ct: m.ct });
    if (!note || !Number.isSafeInteger(m.at)) { thread.deleting.push(m.id); continue; }
    addToThread(ownerBox, { id: m.id, at: m.at, got: Date.now(), mine: false, pi: true, from: note.name,
                            ...(note.text ? { text: note.text } : {}), ...(note.file ? { file: note.file } : {}), ...(note.loc ? { loc: note.loc } : {}) });
    last = note;
    fresh++;
  }
  storeMail();
  sendDeletes();
  if (!fresh) { drawOwner(); return; }
  if (inboxShowing()) { inboxViewed(); return; }       // there on screen: shown at once, no toast
  drawOwner();
  showToast(I18N[LANG].noteArrived(last.name || t("noteAnonymous")), "info");
  noticeArrival();
}

/** Notes deleted on this device: gone from here at once, and from the server
    — for every device — as soon as it is told (said again until it is). */
function deleteNotes(ids) {
  const thread = threadFor(ownerBox);
  const drop = new Set(ids);
  for (const m of thread.items) if (drop.has(m.id)) forgetNoteFile(m);
  thread.items = thread.items.filter(m => !drop.has(m.id));
  thread.deleting = [...new Set([...(thread.deleting || []), ...ids])];
  storeMail();
  sendDeletes();
  drawOwner();
}

function sendDeletes() {
  const ids = (mailStore.threads[ownerBox] || {}).deleting || [];
  if (!ownerConfirmed) return;
  for (let i = 0; i < ids.length; i += 200) wsSend({ type: "mail-ack", box: ownerBox, side: "a", ids: ids.slice(i, i + 200) });
}

/** A note's file kept here, gone — with its picture's address. */
function forgetNoteFile(m) {
  if (!m.file) return;
  const key = `${ownerBox}/${m.id}`;
  mailFilesHere.delete(key);
  if (inboxUrls.has(key)) { URL.revokeObjectURL(inboxUrls.get(key)); inboxUrls.delete(key); }
  mailFilesDo("readwrite", store => store.delete(key)).catch(() => {});
}

/** A note's file not here yet: its chip fetches it when tapped — opened, kept
    and shown — or says why not. */
function offerNoteFile(m, chip, size) {
  const told = text => { size.textContent = `${DCS.fmtBytes(m.file.size)} · ${text}`; };
  told(t("noteTapToGet"));
  chip.classList.add("to-get");
  chip.onclick = async e => {
    if (e && e.preventDefault) e.preventDefault();
    if (chip.classList.contains("getting")) return;
    chip.classList.add("getting");
    told(t("noteGetting"));
    const where = { box: ownerBox, id: m.id };
    const got = await fetchSealedFile(`${ownerBox}:a:${m.id}`, sealed => DC.openNoteFile(ownerKeysHere, where, sealed), m.file, ownerBox, m.id);
    chip.classList.remove("getting");
    if (got === "ok") { drawInbox(); return; }
    told(t("noteTapToGet"));
    showToast(t(got === "gone" ? "mailFileGone" : "networkErr"), "warn");
  };
}

/** A note for the owner, sealed here — its file first, as for messages — and
    the server's answer: { ok: true }, or { ok: false, code }. */
async function sendNote({ name, text, file, loc }) {
  if (!OWNER_LOCK || !ownerBox) return { ok: false, code: "no-inbox" };
  if (!ws || ws.readyState !== WebSocket.OPEN) return { ok: false, code: "no-answer" };
  const id = DC.makeMailId();
  const where = { box: ownerBox, id };
  let meta = null;
  if (file) {
    meta = { name: String(file.name || "file").slice(0, 255), type: String(file.type || "").slice(0, 100), size: file.size };
    const sealed = await DC.sealNoteFile(OWNER_LOCK, where, new Uint8Array(await file.arrayBuffer()));
    let res;
    try {
      res = await fetch(`${SERVER_URL}/api/mailbox/file`, {
        method: "POST",
        headers: { "X-DC-Client": "1", "Content-Type": "application/octet-stream", "X-DC-Mail": `${ownerBox}:a:${id}:${sealed.length}` },
        body: sealed
      });
    } catch (_) { return { ok: false, code: "no-answer" }; }
    if (!res.ok) return { ok: false, code: await res.json().then(j => j && j.code, () => null) };
  }
  const sealed = await DC.sealNote(OWNER_LOCK, where, { name, text, ...(meta ? { file: meta } : {}), ...(loc ? { loc } : {}) });
  return dropNote({ type: "mail-drop", box: ownerBox, to: "a", id, at: Date.now(), iv: sealed.iv, ct: sealed.ct, ...(meta ? { file: true } : {}) });
}

/** Left on the server; the answer, or none in NOTE_ANSWER_MS. */
function dropNote(drop) {
  return new Promise(resolve => {
    const timer = setTimeout(() => { noteAnswers.delete(drop.id); resolve({ ok: false, code: "no-answer" }); }, NOTE_ANSWER_MS);
    noteAnswers.set(drop.id, answer => { clearTimeout(timer); noteAnswers.delete(drop.id); resolve(answer); });
    wsSend(drop);
  });
}

/** The server's word on a note of ours, if it was one. */
function noteAnswered(data, kept) {
  const answer = data && noteAnswers.get(data.id);
  if (!answer) return false;
  answer(kept ? { ok: true } : { ok: false, code: data.code });
  return true;
}

/* ── On screen ───────────────────────────── */

/** The panel: the inbox on the owner's devices, the form to leave a note
    everywhere else — or a word that it is not ready, with no lock yet. And
    on the tab, how many notes are new. */
function drawOwner() {
  const owner = Boolean(ownerKeysHere);
  inboxPane.classList.toggle("hidden", !owner);
  leaveForm.classList.toggle("hidden", owner || !OWNER_LOCK);
  noteOff.classList.toggle("hidden", owner || Boolean(OWNER_LOCK));
  ownerLink.classList.toggle("is-owner", owner);
  const unread = owner ? G.mailUnread(mailStore.threads[ownerBox]) : 0;
  inboxCount.classList.toggle("hidden", !unread);
  inboxCount.textContent = unread > 9 ? "9+" : String(unread);
  if (owner) drawInbox();
  if (!ownerOverlay.classList.contains("hidden")) drawOwnerDialog();
}

/** Is the inbox on screen — the Notes tab, in the lobby? */
function inboxShowing() {
  return Boolean(ownerKeysHere) && !panelMail.classList.contains("hidden") && !lobbyScreen.classList.contains("hidden");
}

/** The Notes tab looked at, on the owner's device: what came since last time
    is marked new while it is on screen, and its day opens; all of it counts
    as read now. New and read go by when a note reached this device (`got`),
    not by the sender's clock. */
function inboxViewed() {
  if (!ownerKeysHere) return;
  const thread = threadFor(ownerBox);
  inboxNewSince = thread.read || 0;
  for (const m of thread.items) if (G.arrivedAt(m) > inboxNewSince) inboxOpenDays.add(dayKey(m.at));
  thread.read = Date.now();
  storeMail();
  drawOwner();
  fetchInbox();                                          // anything newer
}

/** A day, as the device's calendar has it: "2026-11-02". */
function dayKey(at) {
  const d = new Date(at);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** "Today", "Yesterday", or the date — with the year, if not this one's. */
function dayLabel(at, now = Date.now()) {
  if (dayKey(at) === dayKey(now)) return t("dayToday");
  const yesterday = new Date(now);
  yesterday.setDate(yesterday.getDate() - 1);
  if (dayKey(at) === dayKey(yesterday.getTime())) return t("dayYesterday");
  const d = new Date(at);
  return d.toLocaleDateString([], { weekday: "short", month: "short", day: "numeric",
                                    ...(d.getFullYear() !== new Date(now).getFullYear() ? { year: "numeric" } : {}) });
}

/** The notes, day by day, newest first. A day shows how many it holds, and
    how many are new; tapped, it opens to them — and closes again. */
function drawInbox() {
  const items = (mailStore.threads[ownerBox] || { items: [] }).items.slice().sort((x, y) => y.at - x.at);
  if (!items.length) {
    const empty = document.createElement("p");
    empty.className = "inbox-empty";
    empty.textContent = t("inboxEmpty");
    inboxList.replaceChildren(empty);
    return;
  }
  const days = new Map();
  for (const m of items) {
    const key = dayKey(m.at);
    if (!days.has(key)) days.set(key, []);
    days.get(key).push(m);
  }
  inboxList.replaceChildren(...[...days].map(([key, notes]) => inboxDay(key, notes)));
}

function inboxDay(key, notes) {
  const open = inboxOpenDays.has(key);
  const day = document.createElement("div");
  day.className = open ? "inbox-day open" : "inbox-day";
  const head = document.createElement("button");
  head.type = "button";
  head.className = "inbox-day-btn";
  head.setAttribute("aria-expanded", String(open));
  const name = document.createElement("span");
  name.className = "inbox-day-name";
  name.textContent = dayLabel(notes[0].at);
  const count = document.createElement("span");
  count.className = "inbox-day-count";
  count.textContent = I18N[LANG].notesCount(notes.length);
  head.append(tablerIcon(open ? "chevron-down" : "chevron-right"), name);
  const fresh = notes.filter(m => G.arrivedAt(m) > inboxNewSince).length;
  if (fresh) {
    const badge = document.createElement("span");
    badge.className = "inbox-day-new";
    badge.textContent = I18N[LANG].notesNew(fresh);
    head.appendChild(badge);
  }
  head.appendChild(count);
  head.onclick = () => {
    if (inboxOpenDays.has(key)) inboxOpenDays.delete(key); else inboxOpenDays.add(key);
    drawInbox();
  };
  day.appendChild(head);
  if (open) {
    const list = document.createElement("div");
    list.className = "inbox-day-notes";
    list.append(...notes.map(noteRow));
    day.appendChild(list);
  }
  return day;
}

/** One note: when, who, the words — links tappable, nothing else made of
    them — and a photo drawn or a file to save. */
function noteRow(m) {
  const row = document.createElement("div");
  row.className = G.arrivedAt(m) > inboxNewSince ? "note-item new" : "note-item";
  const head = document.createElement("div");
  head.className = "note-head";
  const time = document.createElement("span");
  time.className = "note-time";
  time.textContent = new Date(m.at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  const who = document.createElement("span");
  who.className = "note-from";
  who.textContent = m.from || t("noteAnonymous");
  /* Delete: a second tap, so one is not enough to lose it. */
  const del = document.createElement("button");
  del.type = "button";
  del.className = "note-delete";
  del.setAttribute("aria-label", t("noteDelete"));
  del.appendChild(tablerIcon("trash"));
  del.onclick = () => {
    if (!del.classList.contains("asking")) {
      del.classList.add("asking");
      del.textContent = t("noteDeleteSure");
      return;
    }
    deleteNotes([m.id]);
  };
  head.append(time, who, del);
  row.appendChild(head);
  if (m.text) {
    const words = document.createElement("div");
    words.className = "note-text";
    fillMessage(words, m.text);
    row.appendChild(words);
  }
  if (m.loc) {
    const loc = document.createElement("div");
    loc.className = "note-loc";
    const map = document.createElement("a");
    map.href = `https://www.google.com/maps?q=${m.loc.lat.toFixed(6)},${m.loc.lon.toFixed(6)}`;
    map.target = "_blank";
    map.rel = "noopener noreferrer";
    map.appendChild(tablerIcon("map-pin"));
    map.appendChild(document.createTextNode(` ${m.loc.lat.toFixed(5)}, ${m.loc.lon.toFixed(5)} (${I18N[LANG].whereAccuracy(m.loc.acc)})`));
    loc.appendChild(map);
    row.appendChild(loc);
  }
  if (m.file) {
    const file = document.createElement("div");
    file.className = "mail-bubble";
    fillMailFile(file, m, ownerBox, inboxUrls, offerNoteFile);
    row.appendChild(file);
  }
  return row;
}

function letInboxUrlsGo() {
  for (const url of inboxUrls.values()) URL.revokeObjectURL(url);
  inboxUrls.clear();
}

/** "A note waits" tapped: the Notes tab, where the inbox is. */
function openInbox() {
  if (ownerKeysHere) showLobbyTab("mail");
}

/* Clear: a second tap, so one is not enough to lose them. The ids taken are
   kept, so nothing cleared comes back. */
inboxClearBtn.onclick = () => {
  if (!ownerBox) return;
  if (!inboxClearing) {
    inboxClearing = true;
    inboxClearBtn.classList.add("asking");
    inboxClearBtn.textContent = t("mailClearSure");
    return;
  }
  inboxClearing = false;
  inboxClearBtn.classList.remove("asking");
  inboxClearBtn.textContent = t("mailClear");
  deleteNotes(threadFor(ownerBox).items.map(m => m.id));
  forgetMailFiles(ownerBox);
  letInboxUrlsGo();
  inboxOpenDays.clear();
  drawOwner();
};

function openOwnerDialog() {
  ownerForgetting = false;
  ownerCodeInput.value = "";
  drawOwnerDialog();
  ownerOverlay.classList.remove("hidden");
}

function closeOwnerDialog() {
  ownerOverlay.classList.add("hidden");
  ownerForgetting = false;
}

/** No code here: make one, or enter it. A code whose lock is the app's: this
    device reads the inbox. A code whose lock is not in the app yet: save it,
    and send the lock. `note` says something else, for a moment. */
function drawOwnerDialog(note = null) {
  const owner = Boolean(ownerKeysHere);
  const waiting = Boolean(ownerCodeHere) && !owner;
  const show = (el, on) => el.classList.toggle("hidden", !on);
  ownerText.textContent = note || t(owner ? "ownerReadyText"
                                          : waiting ? (OWNER_LOCK ? "ownerWrongCode" : "ownerPendingText")
                                                    : (OWNER_LOCK ? "ownerEnterText" : "ownerStartText"));
  show(ownerCodeBox, Boolean(ownerCodeHere));
  ownerCodeBox.dataset.label = t("ownerCodeLabel");
  ownerCodeBox.textContent = ownerCodeHere ? ownerCodeHere.match(/.{4}/g).join("-") : "";
  const lockToSend = waiting && !OWNER_LOCK && Boolean(ownerLockHere);
  show(ownerLockBox, lockToSend);
  ownerLockBox.dataset.label = t("ownerLockLabel");
  ownerLockBox.textContent = lockToSend ? ownerLockHere : "";
  show(ownerCopyBtn, lockToSend);
  ownerCopyBtn.textContent = t("ownerCopyLock");
  show(ownerSetupBtn, !ownerCodeHere && !OWNER_LOCK);
  show(ownerCodeInput, !ownerCodeHere);
  show(ownerUseBtn, !ownerCodeHere);
  show(ownerForgetBtn, Boolean(ownerCodeHere));
  ownerForgetBtn.classList.toggle("asking", ownerForgetting);
  ownerForgetBtn.textContent = t(ownerForgetting ? "ownerForgetSure" : "ownerForget");
}

async function useOwnerCode(code) {
  if (!storeOwnerCode(DC.normalizeOwnerCode(code))) { showToast(t("savedNoStorage"), "error"); return; }
  await ownerFromCode();
  drawOwnerDialog();
}

ownerLink.onclick = openOwnerDialog;
ownerCloseBtn.onclick = closeOwnerDialog;
ownerOverlay.onclick = e => { if (e.target === ownerOverlay) closeOwnerDialog(); };
ownerSetupBtn.onclick = () => useOwnerCode(DC.makeOwnerCode());

/* A code for a lock already in the app is taken only if it is that lock's:
   one mistyped is said at once, not kept to wait for nothing. */
ownerUseBtn.onclick = async () => {
  const code = DC.normalizeOwnerCode(ownerCodeInput.value);
  if (!code) { drawOwnerDialog(t("ownerBadCode")); return; }
  if (OWNER_LOCK) {
    const keys = window.DCNoble ? await DC.ownerKeys(code, window.DCNoble.p256) : null;
    if (!keys || keys.lock !== OWNER_LOCK) { drawOwnerDialog(t("ownerWrongCode")); return; }
  }
  await useOwnerCode(code);
};
ownerCodeInput.addEventListener("keydown", e => {
  if (e.key !== "Enter" || e.isComposing) return;
  e.preventDefault();
  ownerUseBtn.onclick();
});

ownerCopyBtn.onclick = () => {
  if (!ownerLockHere || !navigator.clipboard) return;
  navigator.clipboard.writeText(ownerLockHere).then(() => { ownerCopyBtn.textContent = t("ownerCopied"); }, () => {});
};

/* Two taps: the code goes from this device, and the notes kept here with it. */
ownerForgetBtn.onclick = () => {
  if (!ownerForgetting) { ownerForgetting = true; drawOwnerDialog(); return; }
  ownerForgetting = false;
  if (ownerBox) {
    delete mailStore.threads[ownerBox];
    delete mailStore.seen[ownerBox];
    storeMail();
    forgetMailFiles(ownerBox);
  }
  letInboxUrlsGo();
  inboxOpenDays.clear();
  storeOwnerCode(null);
  ownerConfirmed = false;
  ownerFromCode().then(() => drawOwnerDialog());
};

/* Opened by tapping "a message waits": the worker names the room in the
   address — a saved person's, or the inbox. */
const _mailRoom = (location.hash.match(/^#mail=(~[A-Za-z0-9_-]{43})$/) || [])[1] || null;
if (_mailRoom) {
  history.replaceState({}, "", `${location.pathname}${location.search}`);
  answerMail(_mailRoom);
}

/* ══════════════════════════════════════════════
   WEBRTC — DATA CHANNEL PC
══════════════════════════════════════════════ */

function closePeerConnection() {
  /* A voice note belongs to the room it was recorded in. Leaving, or the peer
     leaving, ends both — and releases the microphone, which otherwise stayed
     live all the way back to the lobby. */
  abandonVoiceRecording();
  iceQueue = [];
  callIceQueue = [];
  e2eKey = null;
  e2eKeyPair = null;
  e2eReady = false;
  if (statsInterval) { clearInterval(statsInterval); statsInterval = null; }
  renderConnectionPath(null);   // no connection, no path — the badge must not linger
  /* Nor may the last chat's addresses or device: the panel would be describing
     someone who is no longer there. */
  _lastAddresses = null;
  peerDevice     = null;
  peerInfoSent   = false;
  /* The code handshake belongs to the channel that just closed. The word and
     the room kind are kept — a dropped connection to the same room reconnects
     and runs the handshake again. */
  pakeReset();
  keyAgreement = "ECDH";
  /* An offer to save each other belongs to the channel it was made on. */
  saveOffer = null;
  saveAsked = null;
  if (saveDialog && saveDialog.mode !== "rename") closeSaveDialog();
  knockShared = false;                     // a new channel is told again
  knockEarly = null;
  mailKeySent = false;                     // and hands over a fresh mailbox key; an unanswered one is let be
  mailKeyOffer = null;
  whereAsked = null;                       // a question, and its answer, belong to the channel too
  whereAskedHere = null;
  e2eVerifyCode = "";
  e2eVerified = false;
  e2eLocalPubRaw = null;
  e2eSecureMode = false;
  e2eCandidates = null;
  e2eKeyPending = null;
  e2ePendingConfirm = null;
  clearTimeout(e2eConfirmTimer);
  updateKeyVerifyUi();
  if (pc) {
    pc.onicecandidate = pc.oniceconnectionstatechange =
    pc.ondatachannel  = pc.ontrack = null;
    pc.close(); pc = null;
  }
  closeCallPeerConnection();
  dataChannel = null;
  drawSendButton();                      // off — unless a message may wait for the next link
  stopChatRepair();                      // nothing left to repair
}

function createPeerConnection() {
  closePeerConnection();
  serverRoomGone = false;
  pc = new RTCPeerConnection(ICE_CONFIG);

  pc.onicecandidate = ({ candidate }) => {
    // Null candidate = gathering finished. currentSession can already be gone if
    // the user left mid-gathering — candidates now outlive the old blocking wait.
    if (!candidate || !currentSession) return;
    wsSend({ type: "ice-candidate", candidate, sessionId: currentSession.sessionId });
  };

  pc.oniceconnectionstatechange = () => {
    const s = pc.iceConnectionState;
    if (s === "checking")                        setQuality(`⬤ ${t("connecting")}`, "");
    if (s === "connected" || s === "completed")  { setQuality(`⬤ ${t("connected")}`, "connected"); startStatsPolling(); stopChatRepair(); }
    if (s === "failed" && G.linkLostForGood({ iceState: s, serverRoomGone })) { endChatLinkLost(); return; }
    /* Down — disconnected or failed outright — is repaired, from either side:
       see watchChatLink. (A bare restartIce() used to stand here; nothing
       acted on it.) */
    if (s === "disconnected" || s === "failed")  { setQuality(`⬤ ${t("reconnecting")}`, "poor"); watchChatLink(); }
    if (s === "closed")                          setQuality(`⬤ ${t("connClosed")}`, "failed");
  };

  pc.ondatachannel = ({ channel }) => { dataChannel = channel; setupDataChannel(); };

  pc.ontrack = null;
}

/* "Connected" only once it is true for the person looking: the call's link
   up and, in a video call, the other person's picture showing. It used to be
   said as soon as the call was agreed — over a black screen, seconds before
   anything arrived, so a call still starting looked broken. Until then the
   label keeps "Connecting…". Called again when their picture's first frame
   arrives (the resize listener below).                                    */
function showCallConnected() {
  if (!inCall || callPc?.connectionState !== "connected") return;
  if (!callOverlay.classList.contains("voice-only") && !remoteVideo.videoWidth) return;
  callStatusLabel.textContent = t("callConnected");
}
remoteVideo.addEventListener("resize", showCallConnected);

function createCallPeerConnection() {
  closeCallPeerConnection();
  /* Collects what the other side sends. Not given to the picture yet: it is
     empty, and Safari would keep that empty stream — see showRemoteTracks. */
  remoteCallStream = new MediaStream();
  remoteVideo.srcObject = null;
  peerAway = false;
  callPc = new RTCPeerConnection(ICE_CONFIG);

  callPc.onicecandidate = ({ candidate }) => {
    if (!candidate || !currentSession) return;
    dcSendCallSignal({ type: "call-ice", candidate });
  };

  callPc.onconnectionstatechange = () => {
    if (!callPc) return;
    updateCallPauseNote();
    const state = callPc.connectionState;
    if (state === "connected") showCallConnected();
    /* Down — disconnected, or failed outright — is worked on, not ended: see
       watchCallLink. Closed is the call being put down. */
    watchCallLink();
    if (state === "closed") {
      if (inCall) endCall(false);
    }
  };

  callPc.ontrack = ({ track, transceiver }) => {
    /* The other side's screen, in channels of its own: its sound played apart
       from their voice, its picture big while they say they share it. */
    if (transceiver && transceiver === screenSoundTransceiver(callPc)) { playScreenSound(track); return; }
    if (transceiver && transceiver === screenVideoTransceiver(callPc)) { peerScreenTrack = track; showScreenBig(); return; }
    // Always store the stream even if inCall hasn't been set yet —
    // the callee's ontrack fires during setRemoteDescription(offer),
    // which happens before inCall = true on their side.
    if (!remoteCallStream) remoteCallStream = new MediaStream();
    if (!remoteCallStream.getTracks().includes(track)) remoteCallStream.addTrack(track);
    showRemoteTracks();
    track.onunmute = () => {
      /* Frames have started to arrive. A picture that is still blank by now is
         the Safari case below in some other order of events: hand it over again. */
      /* Safari only: elsewhere (the app on Android above all) a fresh stream
         restarts the player — a black flash and flicker as the call starts. */
      if (track.kind === "video" && !remoteVideo.videoWidth && ["iphone", "ipad", "macos"].includes(MY_DEVICE.os)) showRemoteTracks();
      playRemoteCallMedia();
    };

    // Play and update status only when the call is actually active
    if (inCall) {
      playRemoteCallMedia();
    } else {
      // Store for later — play() is called again when inCall becomes true
      remoteVideo._pendingPlay = true;
    }
  };
}

/* Safari — every browser on an iPhone — keeps playing the sound of a stream
   while never drawing a video track that was added to it after it was given to
   the <video>: the other person's picture stays black and their voice comes
   through. It happened only sometimes, by timing. So the picture is never given
   a stream to grow; each time a track arrives it gets a fresh one holding
   every track so far, and so sees the video from its first moment. */
function showRemoteTracks() {
  if (!remoteCallStream || !remoteCallStream.getTracks().length) return;
  remoteVideo.srcObject = new MediaStream(remoteCallStream.getTracks());
}

/* A phone may refuse to start the other person's sound without a tap of its
   own. That used to be swallowed: a call that connected in silence, with
   nothing to press. Now "Tap to hear" appears — the tap is the phone's
   permission — and goes once the sound plays. A play interrupted by a fresh
   stream (AbortError) is not that, and the next play() follows anyway. */
function playRemoteCallMedia() {
  if (!remoteVideo.srcObject) showRemoteTracks();
  levelVoice();
  remoteVideo.play()
    .then(() => { callTapToHear.classList.add("hidden"); checkVoiceHeard(); })
    .catch(err => { if (err && err.name === "NotAllowedError") callTapToHear.classList.remove("hidden"); });
}

/* ── The other person's voice, loud and steady ──
   Reported: on an Android phone, an iPhone's voice was loud and clear in one
   call and far and quiet in the next — or within one. How loud a voice
   leaves a phone changes with how far it is held from the mouth, and with
   the phone's own clean-up (echo, noise, loudness), which turns a voice down
   while it works; nothing on this side evened that out. Now it is evened out
   as it arrives (G.VOICE_LEVELLER): quiet and loud parts brought closer and
   lifted, the loudest kept from distorting. The picture still plays in the
   <video>, muted; the sound is played from here.

   Not on an iPhone or iPad (G.mayLevelVoice). Where it cannot start, the
   voice plays as it came, as before. A phone that will not start the sound
   without a tap shows "Tap to hear", as for the <video>.                   */
let voiceLeveller = null;     // { ctx, holder, track } while a voice is evened out
let voiceHeardTimer = null;

function levelVoice() {
  const track = remoteCallStream ? remoteCallStream.getAudioTracks()[0] : null;
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!G.mayLevelVoice({ webAudio: Boolean(Ctx), hasAudio: Boolean(track), os: MY_DEVICE.os })) { stopLevellingVoice(); return; }
  if (voiceLeveller && voiceLeveller.track === track) { voiceLeveller.ctx.resume().catch(() => {}); return; }
  stopLevellingVoice();
  try {
    const ctx = new Ctx();
    /* Chrome hands a received voice to Web Audio only while a media element
       plays it as well: this one, silent, does. */
    const holder = document.createElement("audio");
    holder.muted = true;
    holder.srcObject = new MediaStream([track]);
    holder.play().catch(() => {});
    const L = G.VOICE_LEVELLER;
    const even = ctx.createDynamicsCompressor();
    even.threshold.value = L.threshold;
    even.knee.value = L.knee;
    even.ratio.value = L.ratio;
    even.attack.value = L.attack;
    even.release.value = L.release;
    const limit = ctx.createDynamicsCompressor();
    limit.threshold.value = L.limit;
    limit.knee.value = 0;
    limit.ratio.value = L.limitRatio;
    limit.attack.value = L.limitAttack;
    limit.release.value = L.limitRelease;
    ctx.createMediaStreamSource(new MediaStream([track])).connect(even).connect(limit).connect(ctx.destination);
    ctx.onstatechange = () => { if (ctx.state === "running") callTapToHear.classList.add("hidden"); };
    voiceLeveller = { ctx, holder, track };
    remoteVideo.muted = true;
    ctx.resume().catch(() => {});
  } catch (err) {
    console.warn("The voice could not be evened out — played as it came:", err);
    stopLevellingVoice();
  }
}

/** Still not started a moment on: the phone wants a tap first. */
function checkVoiceHeard() {
  clearTimeout(voiceHeardTimer);
  if (!voiceLeveller) return;
  const ctx = voiceLeveller.ctx;
  voiceHeardTimer = setTimeout(() => {
    if (voiceLeveller && voiceLeveller.ctx === ctx && ctx.state !== "running" && inCall) callTapToHear.classList.remove("hidden");
  }, 1500);
}

function stopLevellingVoice() {
  clearTimeout(voiceHeardTimer);
  remoteVideo.muted = false;
  if (!voiceLeveller) return;
  voiceLeveller.ctx.onstatechange = null;
  voiceLeveller.holder.srcObject = null;
  voiceLeveller.ctx.close().catch(() => {});
  voiceLeveller = null;
}

function closeCallPeerConnection() {
  if (callPc) {
    callPc.onicecandidate = callPc.onconnectionstatechange = callPc.ontrack = null;
    callPc.close();
    callPc = null;
  }
  remoteCallStream = null;
  stopCallRecovery();                   // nothing left to reconnect
}

function isChatLinkUp() {
  if (!pc) return false;
  const ice = pc.iceConnectionState;
  return ice === "connected" || ice === "completed";
}

/** The direct link failed with no server left to repair it through. Said
    plainly, instead of "retrying" for ever. */
function endChatLinkLost() {
  setQuality(`⬤ ${t("connClosed")}`, "failed");
  appendSys(t("sysLinkLost"));
  endCall(false);
  closePeerConnection();
  showReconnectButton();
}

/* ── The chat's link, repaired ──────────────
   Found assessing why calls did not survive a phone changing networks. The
   chat's link was repaired only once declared failed — tens of seconds — only
   by the host, and only through a room that had already been deleted the
   moment either side's link to the server dropped. The server now keeps the
   seat (see rejoin-session / reclaim-session there) and this side takes it
   back on reconnecting (resumeSeat). Then, a couple of seconds after the link
   goes down (G.chatRepair), the host makes a fresh offer through the server
   and the guest asks the host to (repair-request); again every few seconds,
   while the way through the server is open. The call's own recovery rides on
   the chat's channel, so it follows once this is repaired.                  */
let chatDownSince   = 0;
let chatRepairAt    = 0;
let chatRepairs     = 0;
let chatRepairTimer = null;

function watchChatLink() {
  const s = pc?.iceConnectionState;
  if (s === "connected" || s === "completed") { stopChatRepair(); return; }
  if ((s !== "disconnected" && s !== "failed") || chatOver()) return;
  if (!chatDownSince) chatDownSince = Date.now();
  if (!chatRepairTimer) chatRepairTimer = setInterval(stepChatRepair, 1000);
}

/** Our seat on the server is ours, and so is theirs: a repair can get through. */
function serverPathOpen() {
  return Boolean(ws && ws.readyState === WebSocket.OPEN && currentSession && !seatPending && !peerServerAway && !serverRoomGone);
}

/** Nothing left to repair: no chat, or its channel closed — the other side
    gone for good, which no fresh route brings back. */
function chatOver() {
  return !pc || !currentSession || dataChannel?.readyState === "closed";
}

function stepChatRepair() {
  if (chatOver()) { stopChatRepair(); return; }
  const now = Date.now();
  const action = G.chatRepair({
    state: pc.iceConnectionState, host: isHost, pathOpen: serverPathOpen(),
    downFor: now - chatDownSince, sinceRepair: now - chatRepairAt, repairs: chatRepairs
  });
  if (action === "none") { stopChatRepair(); return; }
  if (action === "wait") return;
  chatRepairAt = now;
  chatRepairs++;
  if (action === "restart") handleFullRenegotiation();
  else wsSend({ type: "repair-request", sessionId: currentSession.sessionId });
}

function stopChatRepair() {
  clearInterval(chatRepairTimer);
  chatRepairTimer = null;
  chatDownSince = chatRepairAt = chatRepairs = 0;
}

/** The way through the server has just opened — our seat back, or theirs —
    or the other side asked (the host only): repair now rather than at the
    next step. Asked, the host restarts even if its own side still looks up:
    the guest sees what the host does not. */
function repairChatNow(asked = false) {
  if (chatOver()) return;
  if (asked) {
    if (isHost && serverPathOpen() && Date.now() - chatRepairAt >= 3000) {
      chatRepairAt = Date.now();
      chatRepairs++;
      handleFullRenegotiation();
    }
    return;
  }
  watchChatLink();
  if (chatRepairTimer) stepChatRepair();
}

/** The server no longer has our room — it restarted, or kept the seat too
    long. The chat goes on while its own link is up, and ends if it is not. */
function roomGoneForGood() {
  seatPending = false;
  serverRoomGone = true;
  if (isHost) hostKey = null;          // a key to a room that is no more:
  else guestKey = null;                //   nothing to take back next time
  if (pc && G.linkLostForGood({ iceState: pc.iceConnectionState, serverRoomGone })) endChatLinkLost();
}

async function handleFullRenegotiation() {
  if (!pc || !currentSession || !isHost) return;
  try {
    const offer = await pc.createOffer({ iceRestart: true });
    await pc.setLocalDescription(offer);
    // Send immediately — restarted ICE candidates trickle in behind it
    wsSend({ type: "renegotiate-offer", offer: pc.localDescription, sessionId: currentSession.sessionId });
  } catch (e) { console.error("Renegotiation error:", e); }
}

function setupDataChannel() {
  dataChannel.binaryType = "arraybuffer";

  dataChannel.onopen = async () => {
    // sendBtn stays disabled until the key exchange completes (usually <100ms)
    voiceCallBtn.disabled = true;
    videoCallBtn.disabled = true;
    /* Nothing is announced yet. The channel being open is not the chat being
       usable — e2eActivate() says "connected" once the key is agreed. */
    e2eReady = false;
    /* A code room proves a shared word with SPAKE2; every other room does the
       plain ECDH exchange. The kind was fixed when the room was created or
       joined, so both sides take the same branch. */
    if (roomKind === "code") await pakeBegin();
    else                     await e2eInit();
    // sendBtn enabled in e2eActivate() once the shared key is confirmed
  };

  dataChannel.onclose = () => {
    sendBtn.disabled = true;
    voiceCallBtn.disabled = true;
    videoCallBtn.disabled = true;
    /* A call goes with the chat, at once — it used to freeze on
       "Reconnecting…" for half a minute (G.callWhenChatCloses). Said first:
       the call ended, then they left. */
    const call = G.callWhenChatCloses({ inCall, ringingHere: !callRequestModal.classList.contains("hidden") });
    if (call !== "none") {
      endCall(false);
      appendSys(t(call === "missed" ? "sysMissedCall" : "sysCallEnded"));
    }
    /* The server already said they had gone and the chat went on; now the
       channel has closed too, which is them leaving. */
    appendSys(t(serverRoomGone ? "sysPeerLeft" : "sysClosed"));
    // Clean up incomplete transfers to free memory. Unconfirmed messages: settleOutbox, from showReconnectButton below.
    /* Mark them failed in the UI first: clearing the state alone left every
       in-flight bubble showing "Receiving…" with nothing ever to finish it. */
    for (const k of Object.keys(recvBuffers)) failTransfer(k);
    for (const k of Object.keys(recvBuffers)) delete recvBuffers[k];
    for (const k of Object.keys(orphanChunks)) delete orphanChunks[k];
    orphanChunkCount = 0;
    refusedTransfers.clear();
    stopChatRepair();
    showReconnectButton();
  };

  dataChannel.onerror = e => console.error("DC error", e);

  dataChannel.onmessage = ({ data }) => {
    if (typeof data === "string") {
      try { handleTextMessage(JSON.parse(data)); }
      catch (err) { console.error("DC parse error", err); }
    } else {
      handleBinaryChunk(data);
    }
  };
}

/** The host's "room is ready" panel: the PIN, the open-room notice, or the
    code room's word, and the invite link where there is one. Drawn when the
    room is made, and again when a code room's host is back waiting after an
    attempt that failed. */
function showRoomReady(data) {
  const shareUrl = `${location.origin}${location.pathname}#${DC.buildInviteHash(data.sessionId, data.token, roomSecret)}`;
  createInfo.style.textAlign = "left";
  const ready = document.createElement("div");
  ready.style.cssText = "text-align:center;margin-bottom:14px";
  ready.textContent = t("roomReady");

  const isOpen = roomKind === "open";
  const isCode = roomKind === "code";

  const pinBox = document.createElement("div");
  pinBox.style.cssText = "background:var(--sunken);border-radius:10px;padding:14px;margin-bottom:12px;text-align:center";
  const pinLabel = document.createElement("div");
  pinLabel.style.cssText = "font-size:11px;color:var(--muted);margin-bottom:6px;text-transform:uppercase;letter-spacing:1px";
  /* Each kind fills the same box: a PIN to read out, an open-room notice, or
     — for a code room — the word the host chose, to share the same way. */
  pinLabel.textContent = isCode ? t("codeRoomTitle") : isOpen ? t("openRoomTitle") : t("pinCode");
  const pinValue = document.createElement("div");
  pinValue.style.cssText = isCode
    ? "font-size:24px;font-weight:700;color:var(--accent-text);word-break:break-word"
    : isOpen
      ? "font-size:28px;line-height:1.2;color:var(--orange)"
      : "font-size:28px;font-weight:700;letter-spacing:10px;color:var(--text)";
  if (isCode)     pinValue.textContent = pakeCode || "";
  else if (isOpen) pinValue.appendChild(tablerIcon("lock-open"));
  else            pinValue.textContent = data.pin;
  const pinHint = document.createElement("div");
  pinHint.style.cssText = "font-size:11px;color:var(--muted);margin-top:4px";
  pinHint.textContent = isCode ? t("codeRoomHint") : isOpen ? t("openRoomHint") : t("pinCodeHint");
  pinBox.append(pinLabel, pinValue, pinHint);

  const linkHint = document.createElement("div");
  linkHint.style.cssText = "font-size:12px;color:var(--muted);margin-bottom:6px";
  linkHint.textContent = t("linkHint");
  const linkRow = document.createElement("div");
  linkRow.style.cssText = "display:flex;gap:6px;align-items:center";
  const shareUrlInput = document.createElement("input");
  shareUrlInput.id = "shareUrlInput";
  shareUrlInput.type = "text";
  shareUrlInput.value = shareUrl;
  shareUrlInput.readOnly = true;
  shareUrlInput.style.cssText = "font-size:11px;padding:8px 10px;border-radius:8px;flex:1;min-width:0;background:var(--sunken);color:var(--accent-text);border:1px solid var(--border)";
  const copyLinkBtn = document.createElement("button");
  copyLinkBtn.id = "copyLinkBtn";
  copyLinkBtn.style.cssText = "width:auto;margin:0;padding:8px 14px;font-size:13px;min-height:36px;border-radius:8px;flex-shrink:0";
  copyLinkBtn.textContent = t("copyBtn");
  linkRow.append(shareUrlInput, copyLinkBtn);
  /* No invite link for a code room: the link carries the room secret for
     the ECDH path, which a code room does not use. The word is the only way
     in, and a link would just fail to connect. */
  if (isCode) createInfo.replaceChildren(ready, pinBox);
  else        createInfo.replaceChildren(ready, pinBox, linkHint, linkRow);

  copyLinkBtn.onclick = () => {
    navigator.clipboard.writeText(shareUrl).then(() => {
      copyLinkBtn.textContent = t("copiedBtn");
      setTimeout(() => { const b = document.getElementById("copyLinkBtn"); if (b) b.textContent = t("copyBtn"); }, 2000);
    }).catch(() => {
      shareUrlInput.select();
      document.execCommand("copy");
      copyLinkBtn.textContent = t("copiedBtn");
    });
  };
}

/* ══════════════════════════════════════════════
   SIGNALING HANDLER
══════════════════════════════════════════════ */

/* ── Noticing an update ──────────────────────
   The server names its build on every connection, and every page reconnects
   within seconds of the server restarting for an update. So a page that was
   left open finds out it is old almost as soon as it becomes old — and fetches
   the new one, provided nobody is in the middle of anything. */

let updatePending     = null;    // a newer build to fetch once this page is idle
let updateNoticeShown = false;

/** In a room, joining one, or part-way through typing something — any of which
    a reload would throw away. */
function pageIsBusy() {
  return Boolean(currentSession) || isConnecting || pinJoinInFlight || Boolean(listJoinId) ||
         sessionIdInput.value.trim() !== "" || leaveMessage.value.trim() !== "" || senderName.value.trim() !== "";
}

/** Loads the page again under an address no cache has seen, so what comes back
    is current. The same trick as refuseToRunInAStalePage(). */
function fetchNewPage(build) {
  try { sessionStorage.setItem("dc-self-reload", String(Date.now())); } catch (_) { /* storage off — the ?r= marker still stops a loop */ }
  location.replace(`${location.pathname}?r=${encodeURIComponent(build)}${location.hash}`);
}

function handleServerBuild(serverBuild) {
  let recentlyReloaded = false;
  try { recentlyReloaded = Date.now() - Number(sessionStorage.getItem("dc-self-reload") || 0) < 60_000; } catch (_) {}

  const action = G.updateAction({
    serverBuild, pageBuild: APP_BUILD,
    retriedFor: new URLSearchParams(location.search).get("r"),
    recentlyReloaded, busy: pageIsBusy()
  });

  if (action === "reload") fetchNewPage(serverBuild);
  else if (action === "later") updatePending = serverBuild;
  else if (action === "notify" && !updateNoticeShown) {
    updateNoticeShown = true;
    showToast(t("updateOnItsWay"), "info");
  }
}

/** Is this server message about the room on screen? See mayApplyRoomEvent. */
function roomEventIsOurs(data) {
  return G.mayApplyRoomEvent({
    eventRoom: data.sessionId,
    currentRoom: currentSession && currentSession.sessionId
  });
}

async function handleSignaling(data) {
  switch (data.type) {

    case "hello":
      handleServerBuild(data.build);
      ownerHello(data.nonce);
      break;

    case "owner-ok":
      ownerAccepted();
      break;

    case "owner-refused":
      console.warn("The server did not take this device for the owner's");
      break;

    case "session-list":
      renderSessionList(data.sessions);
      break;

    case "session-created": {
      /* First to a saved person's room: we wait in it for them. */
      if (data.kind === "saved") { meetWaiting(data); break; }
      /* A room of our own instead — waiting for a saved person is given up. */
      if (meeting) { meeting = null; pendingMeet = null; drawPeople(); }
      pendingCreate = null;
      isHost = true;
      hostKey = typeof data.hostKey === "string" ? data.hostKey : null;
      reclaimPending = false;
      roomKind = data.kind === "code" ? "code" : (data.open === true ? "open" : "pin");
      currentSession = { sessionId: data.sessionId, token: data.token };
      /* Minted here, in the browser — the server never learns it. */
      roomSecret = makeRoomSecret();

      /* The PIN and link go in the Create tab. A host who wandered to another
         tab while the server was waking up is brought back to them. */
      showLobbyTab("create");
      /* A screen that locks while the host waits takes the room with it. */
      keepScreenOn(true);
      /* The list may already show this room, with a Join button. */
      renderSessionList(_lastSessionList);
      roomReadyInfo = data;
      showRoomReady(data);
      saveHostRoom();

      setCreateButtons(false);
      isConnecting = false;
      requestSessionList();
      break;
    }

    case "session-joined":
      autoJoinSettled();
      settlePinJoin();
      listJoinId = null;
      isHost = false;
      currentSession = { sessionId: data.sessionId };
      /* Ours alone, to take the seat back with if our link drops mid-chat.
         Kept in memory only: a reload is a new page, and a new join. */
      guestKey = typeof data.guestKey === "string" ? data.guestKey : null;
      seatPending = false;
      peerServerAway = false;
      /* Present only when this join came from an invite link — or a tap on a
         saved person, whose secret it is. */
      roomSecret = pendingRoomSecret;
      pendingRoomSecret = null;
      pendingMeet = null;
      /* Some other room joined — waiting for a saved person is given up. */
      if (roomKind !== "saved" && meeting) { meeting = null; drawPeople(); }
      pinOverlay.classList.add("hidden");
      switchToChat(data.sessionId);
      createPeerConnection();
      /* The host stepped away — off sending this very link, most likely. Wait
         for them rather than count down to "could not connect". */
      if (data.hostAway === true) {
        clearConnectWatch();
        appendSys(roomKind === "saved" && meeting ? I18N[LANG].savedWaitingFor(meeting.name) : t("waitingForHost"));
      }
      break;

    case "host-back":
      if (!roomEventIsOurs(data) || isHost) break;
      /* A saved person's side opened it again — a reload, another tab — and
         the chat with the copy it left is over. Start again with the new one,
         keeping what was said. */
      if (data.restart === true) {
        if (dataChannel) dataChannel.onclose = null;
        endCall(false);
        createPeerConnection();
        appendSys(I18N[LANG].savedReopened(roomTitle(currentSession.sessionId)));
      } else {
        appendSys(t("hostBack"));
      }
      watchConnecting();
      break;

    case "session-reclaimed":
      /* Our room, taken back: the same PIN, the same link. */
      if (!roomEventIsOurs(data) || !isHost) break;
      /* Back to a chat in progress: the seat is ours again and the chat's link
         can be repaired through it. Nothing about the waiting room. */
      if (data.resumed === true) {
        seatPending = false;
        serverRoomGone = false;
        repairChatNow();
        break;
      }
      reclaimPending = false;
      lobbyStatus.replaceChildren();
      currentSession.token = data.token;
      roomReadyInfo = { ...roomReadyInfo, sessionId: data.sessionId, pin: data.pin, token: data.token, kind: data.kind, open: data.open };
      if (reclaimRedraw) { reclaimRedraw = false; showRoomReady(roomReadyInfo); }
      keepScreenOn(true);
      saveHostRoom();
      renderSessionList(_lastSessionList);
      break;

    case "reclaim-failed":
      /* Gone after all — kept too long, or the server restarted. */
      if (!roomEventIsOurs(data)) break;
      /* Mid-chat: the chat goes on while its own link is up — it just can no
         longer be repaired through the server. Not the waiting room's loss. */
      if (seatPending) { roomGoneForGood(); break; }
      reclaimPending = false;
      reclaimRedraw = false;
      lobbyStatus.replaceChildren();
      forgetHostRoom();
      if (isHost && currentSession) loseWaitingRoom();
      break;

    case "guest-joined":
      if (!roomEventIsOurs(data)) break;
      forgetHostRoom();
      peerServerAway = false;            // a guest just arrived: its link is up
      /* The guest opened the same link again in another browser — out of the
         app it was sent through, into Safari or Chrome — and the seat moved
         with them. What was set up with the copy they left is let go of
         quietly (its channel closing would say "connection closed" and offer a
         way out), the chat on screen stays, and the connection starts again
         with the new copy. The line says so, since the person at the other end
         has, as far as this page can tell, changed. */
      if (data.replaced === true) {
        if (dataChannel) dataChannel.onclose = null;
        endCall(false);
      }
      switchToChat(currentSession.sessionId, { keepMessages: data.replaced === true });
      if (data.replaced === true) {
        appendSys(roomKind === "saved" ? I18N[LANG].savedReopened(roomTitle(currentSession.sessionId)) : t("guestReopened"));
      }
      createPeerConnection();
      dataChannel = pc.createDataChannel("chat");
      dataChannel.binaryType = "arraybuffer";
      setupDataChannel();
      {
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        // Send immediately — trickle ICE candidates follow via ice-candidate messages
        wsSend({ type: "offer", offer: pc.localDescription, sessionId: currentSession.sessionId });
      }
      break;

    case "offer":
      /* An offer to a connection that already has one is the host's fresh
         link (rebuildChatLink): the old one goes first. Candidates for the
         fresh one that came in ahead of it are kept. */
      if (pc && pc.remoteDescription && pc.remoteDescription.type) {
        const early = iceQueue;
        dropOldLink();
        createPeerConnection();
        iceQueue = early;
        watchConnecting();
      }
      await pc.setRemoteDescription(new RTCSessionDescription(data.offer));
      while (iceQueue.length) {
        try { await pc.addIceCandidate(iceQueue.shift()); } catch (e) { console.error(e); }
      }
      {
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        // Send immediately — trickle ICE candidates follow via ice-candidate messages
        wsSend({ type: "answer", answer: pc.localDescription, sessionId: currentSession.sessionId });
      }
      break;

    case "answer":
      await pc.setRemoteDescription(new RTCSessionDescription(data.answer));
      while (iceQueue.length) {
        try { await pc.addIceCandidate(iceQueue.shift()); } catch (e) { console.error(e); }
      }
      break;

    case "ice-candidate":
      if (!pc) break;
      if (pc.remoteDescription && pc.remoteDescription.type) {
        /* During a repair a candidate for the fresh route can arrive before
           the description it belongs to: kept, and tried again with it. */
        try { await pc.addIceCandidate(data.candidate); } catch (_) { iceQueue.push(data.candidate); }
      } else {
        iceQueue.push(data.candidate);
      }
      break;

    case "renegotiate-offer":
      if (!pc || !currentSession) break;
      await pc.setRemoteDescription(new RTCSessionDescription(data.offer));
      /* Candidates for this fresh route that came in ahead of it. */
      while (iceQueue.length) {
        try { await pc.addIceCandidate(iceQueue.shift()); } catch (_) { /* one for the old route */ }
      }
      {
        const ra = await pc.createAnswer();
        await pc.setLocalDescription(ra);
        // Send immediately — trickle ICE candidates follow via ice-candidate messages
        wsSend({ type: "renegotiate-answer", answer: pc.localDescription, sessionId: currentSession.sessionId });
      }
      break;

    case "renegotiate-answer":
      if (!pc || pc.signalingState !== "have-local-offer") break;   // an answer to nothing we asked
      await pc.setRemoteDescription(new RTCSessionDescription(data.answer));
      while (iceQueue.length) {
        try { await pc.addIceCandidate(iceQueue.shift()); } catch (_) { /* one for the old route */ }
      }
      break;

    /* ── Our seat kept through a dropped link (see rejoin-session in server.js) ── */

    case "session-rejoined":
      /* Our seat taken back: the chat can be repaired through it again. */
      if (!roomEventIsOurs(data) || isHost) break;
      seatPending = false;
      serverRoomGone = false;
      peerServerAway = data.hostAway === true;
      repairChatNow();
      break;

    case "rejoin-failed":
      /* Kept too long, or the server restarted: the room is gone. */
      if (!roomEventIsOurs(data)) break;
      roomGoneForGood();
      break;

    case "peer-away":
      /* The other side's link to the server dropped; its seat is kept. The
         chat may well go on directly — only a repair has to wait. */
      if (!roomEventIsOurs(data)) break;
      peerServerAway = true;
      break;

    case "peer-back":
      /* Back: if our link is down, repair it now. */
      if (!roomEventIsOurs(data)) break;
      peerServerAway = false;
      repairChatNow();
      break;

    case "repair-request":
      /* The guest sees our link down — perhaps before we do. */
      if (!roomEventIsOurs(data) || !isHost) break;
      repairChatNow(true);
      break;

    /* No call-offer / call-answer / call-ice cases here on purpose. Call
       signaling arrives only through the encrypted data channel (see
       handleTextMessage). Accepting it from the WebSocket would let the
       signaling server inject a call offer and start getUserMedia without the
       peer ever asking, bypassing the end-to-end channel entirely. */

    case "peer-disconnected":
      /* Named by room since the server learned to say which. It used not to,
         and a room this browser had moved on from could still end the chat in
         the room it was actually in. */
      if (!roomEventIsOurs(data)) break;
      /* A code room locked after too many wrong words, turning us away: said
         so, with how long to wait. Only before any chat — a host cannot use it
         to end one. */
      if (data.reason === "code-locked" && !isHost && roomKind === "code" && !e2eReady) {
        turnedAwayLocked(data.retryIn);
        break;
      }
      /* What a locked screen looks like from here: the other side's page is
         paused and its link to the server cut. If the link between the two
         phones is still up, the chat goes on — see G.serverLeaveEndsChat. */
      if (!G.serverLeaveEndsChat({ channelOpen: dataChannel?.readyState === "open", iceState: pc?.iceConnectionState })) {
        serverRoomGone = true;
        break;
      }
      appendSys(t("sysPeerLeft"));
      endCall(false);
      closePeerConnection();
      showReconnectButton();
      break;

    case "knock-result":
      knockAnswered(data);
      break;

    /* Waiting messages — see "WAITING MESSAGES". */
    case "mail":
      receiveMail(data);
      break;

    case "mail-waiting":
      if (ownerBox && data.box === ownerBox) fetchInbox(); else fetchMail();
      break;

    case "meet-waiting":
      /* A saved person waits for us in their room, or no longer (theyWait). */
      if (typeof data.room === "string") theyWait(data.room, data.waiting === true);
      break;

    case "mail-dropped":
      if (!noteAnswered(data, true)) mailAnswered(data, true);
      break;

    case "mail-refused":
      if (!noteAnswered(data, false)) mailAnswered(data, false);
      break;

    case "seat-taken":
      /* This invite link was opened again in another browser, and the seat
         went there — to Safari or Chrome, most often, from the app the link was
         sent through. The chat goes on there; this copy stops, says so, and
         never joins again (inviteMovedAway). Nothing to offer here: the way
         back to the lobby is the X, which leaves at once here (chatEndedHere). */
      if (!roomEventIsOurs(data)) break;
      if (roomKind === "saved") { savedSeatTaken(); break; }
      if (isHost) break;
      inviteMovedAway = true;
      guestKey = null;                   // the seat is the other copy's now
      seatPending = false;
      autoJoinSettled();
      clearConnectWatch();
      if (dataChannel) dataChannel.onclose = null;
      endCall(false);
      closePeerConnection();
      currentSession = null;
      roomSecret = null;
      isConnecting = false;
      keepScreenOn(false);
      /* What the channel's close would have tidied, had it been let run: no
         calls from a chat that has moved, and no figures for a link that has gone. */
      voiceCallBtn.disabled = true;
      videoCallBtn.disabled = true;
      statsBar.textContent = "";
      chatMessages.querySelectorAll(".reconnect-sys-wrap").forEach(el => el.remove());
      setQuality(`⬤ ${t("seatTakenShort")}`, "failed");
      appendSys(t("seatTaken"));
      /* Wrong copy? The one the person is looking at may be this one. */
      chatMessages.appendChild(continueHereButton());
      scrollBottom();
      break;

    case "guest-left":
      /* A code room's guest has gone and the server kept the room. */
      if (!roomEventIsOurs(data) || !isHost) break;
      if (!wordMatched) {
        /* Never became a chat — a stranger, or a word that did not match. */
        returnToWaitingRoom();
        break;
      }
      /* A real chat: theirs is the same news as peer-disconnected. The room
         goes, as every room does once its chat has been — offering the seat
         to someone else mid-chat would be wrong. */
      wsSend({ type: "leave-session", sessionId: currentSession?.sessionId });
      if (!G.serverLeaveEndsChat({ channelOpen: dataChannel?.readyState === "open", iceState: pc?.iceConnectionState })) {
        serverRoomGone = true;
        break;
      }
      appendSys(t("sysPeerLeft"));
      endCall(false);
      closePeerConnection();
      showReconnectButton();
      break;

    case "session-expired": {
      /* Nobody joined in time and the server has dropped the room. This used to
         arrive as peer-disconnected, which wrote "peer left" into the hidden
         chat screen and left the lobby showing a PIN and a link for a room that
         no longer existed — the host waited on it with nothing to say so. */
      if (!roomEventIsOurs(data)) break;
      if (roomKind === "saved") {
        const name = meeting ? meeting.name : "";
        endMeeting();
        showToast(`⌛ ${I18N[LANG].savedExpired(name)}`, "warn");
        break;
      }
      keepScreenOn(false);
      forgetHostRoom();
      hostKey = null;
      currentSession = null;
      roomSecret = null;
      isHost = false;
      isConnecting = false;
      const msg = document.createElement("span");
      msg.style.color = "var(--orange)";
      msg.textContent = `⌛ ${t("roomExpired")}`;
      createInfo.style.textAlign = "";
      createInfo.replaceChildren(msg);
      /* Said in the Create tab, where the PIN was. A host looking at another
         tab would not see it there, so it is also said where they are. */
      if (activeLobbyTab !== "create") showToast(`⌛ ${t("roomExpired")}`, "warn");
      setCreateButtons(false);
      break;
    }

    case "error": {
      autoJoinSettled();
      console.error("[Server error]", data.message);
      /* Said in the user's language where the server named why — its own
         message is English, and was shown as it came. */
      const key = G.serverErrorKey(data.code);
      const said = key ? t(key) : data.message;
      /* A tap on a saved person, refused — too many rooms from this network. */
      if (pendingMeet) {
        endMeeting();
        showToast(said, "error");
        break;
      }
      if (_isAutoJoin && isConnecting) {
        const msg = document.createElement("span");
        msg.style.color = "var(--danger-text)";
        msg.textContent = `❌ ${said}`;
        lobbyStatus.replaceChildren(msg);
        setLobbyButtons(false);
        isConnecting = false;
      } else {
        pendingCreate = null;
        showToast(said, "error");
        createInfo.textContent = "";
        setCreateButtons(false);
        settlePinJoin();
        isConnecting = false;
      }
      break;
    }

    case "pin-error": {
      autoJoinSettled();
      // Translate structured error codes from server
      let msg;
      if      (data.code === "rate-limited")        msg = I18N[LANG].pinRateLimited(data.remaining);
      else if (data.code === "session-join-locked") msg = I18N[LANG].sessionJoinLocked(data.remaining);
      else if (data.code === "wrong-pin")           msg = I18N[LANG].pinAttemptsLeft(data.attemptsLeft);
      else if (data.code === "not-found")     msg = t("sessionNotFound");
      else if (data.code === "full")          msg = t("sessionFull");
      else if (data.code === "own-room")      msg = t("ownRoom");
      else                                    msg = data.message || "Error";

      /* Route by which join is waiting for an answer, not by how the page was
         opened. _isAutoJoin stays true for the life of a page that arrived by
         invite link, so a wrong PIN typed there later was reported in the lobby
         — behind the dialog — and left the dialog's button disabled. */
      const listJoin = listJoinId;
      listJoinId = null;
      const target = G.joinRefusalTarget({
        pinJoin: pinJoinInFlight, listJoin: Boolean(listJoin), autoJoinPage: _isAutoJoin
      });

      if (target === "toast") {
        /* A tap on a room the list showed as open. If it wants a PIN after all
           — the list was stale — ask for it rather than complain: that is what
           the user would have been shown had the list been right. */
        if (data.code === "pin-required") openPinModal(listJoin);
        else { showToast(msg, "error"); requestSessionList(); }
      } else if (target === "lobby" && data.code === "held-elsewhere") {
        /* Another copy of this link holds the seat, and this one was not on
           screen when it asked. Nothing more joins by itself from here; the
           button takes the seat if this is the copy the person wants. */
        inviteMovedAway = true;
        const note = document.createElement("div");
        note.style.cssText = "color:var(--orange);text-align:center";
        note.textContent = t("heldElsewhere");
        lobbyStatus.replaceChildren(note, continueHereButton());
        setLobbyButtons(false);
        isConnecting = false;
      } else if (target === "lobby") {
        const wrap = document.createElement("span");
        wrap.style.color = "var(--danger-text)";
        /* Said once. A second line, "the room may have expired", followed
           every refusal — after "not found — it may have expired", and
           after "full", where it was wrong. */
        wrap.textContent = I18N[LANG].couldNotJoin(msg);
        lobbyStatus.replaceChildren(wrap);
        setLobbyButtons(false);
        isConnecting = false;
      } else {
        pinError.textContent = msg;
        settlePinJoin();
      }
      break;
    }
  }
}

/* ══════════════════════════════════════════════
   SCREEN TRANSITIONS
══════════════════════════════════════════════ */

/* ── Keep the screen on ─────────────────────
   While a room is open — waiting for a guest, or chatting — the screen does
   not dim and lock by itself. A locked phone pauses the page: an iPhone cuts
   its link to the server at once, and the direct link soon after, so the
   most common way a chat was lost was the phone being put down for a minute.
   The power button still locks it; this only stops the timeout.

   The browser lets go of the lock whenever the page is hidden, so it is taken
   again when the page comes back. Safari may want a tap first, so a tap takes
   it too if it is missing. Where there is no Screen Wake Lock, or the browser
   says no (battery saver), the screen simply behaves as usual.            */
let screenLock = null;          // the WakeLockSentinel, while held
let screenLockWanted = false;
let screenLockPending = false;

async function keepScreenOn(on) {
  screenLockWanted = on;
  if (!on) {
    const held = screenLock;
    screenLock = null;
    if (held) held.release().catch(() => {});
    return;
  }
  if (screenLock || screenLockPending || !("wakeLock" in navigator)) return;
  if (document.visibilityState !== "visible") return;     // asked for again on return
  screenLockPending = true;
  try {
    const lock = await navigator.wakeLock.request("screen");
    if (!screenLockWanted) { lock.release().catch(() => {}); return; }   // left while it was granted
    screenLock = lock;
    lock.addEventListener("release", () => { if (screenLock === lock) screenLock = null; });
  } catch (_) {
    /* Refused — battery saver, or no tap yet in Safari. Not an error. */
  } finally {
    screenLockPending = false;
  }
}

document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible" && screenLockWanted) keepScreenOn(true);
});
document.addEventListener("pointerdown", () => {
  if (screenLockWanted && !screenLock) keepScreenOn(true);
});

/* ── The phone's Back button during a chat ──
   To a phone, Back means "leave this page", so it closed the page and the chat
   with it — for both people, mid-sentence. While a chat is on screen the page
   now holds one history entry of its own, so Back lands on this page instead
   of leaving it, and asks "Leave the chat?" (G.backPress). Leaving still works
   — the question's Leave, or the X at the top, which asks the same — and Home or the app
   switcher keep the chat going while another app is used.

   During a call that fills the screen, Back makes the call small instead,
   with the chat underneath — as the call's own chat button does. It used to
   ask "Leave the chat?" over the call, one tap from ending both.

   Chrome skips a history entry a page added before the user had touched it,
   so Back would sail past it: a page opened from an invite link and connected
   untouched. There the entry is added at the first tap instead.

   Closing the tab or the window mid-chat asks first too (beforeunload) —
   listened for only while a chat is on, since merely listening for it can
   keep a browser from caching the page.                                  */
const leaveChatOverlay = document.getElementById("leaveChatOverlay");
let backGuardArmed = false;

/** Over, here: ended — its way back to the lobby showing — or moved to
    another browser (seat-taken), which offers "Continue here" instead and
    has nothing left to end for anyone. */
function chatEndedHere() {
  return Boolean(chatMessages.querySelector(".reconnect-sys-wrap")) || inviteMovedAway;
}

function chatLiveNow() {
  return G.chatIsLive({
    chatOpen: !chatScreen.classList.contains("hidden"),
    chatEnded: chatEndedHere()
  });
}

function warnBeforeUnload(e) {
  if (!chatLiveNow()) return;
  e.preventDefault();
  e.returnValue = "";
}

function armBackGuard() {
  if (backGuardArmed) return;
  if (navigator.userActivation && !navigator.userActivation.hasBeenActive) return;   // at the first tap instead
  history.pushState({ dcChat: true }, "");
  backGuardArmed = true;
}

/** The chat is over or left: give the entry back, so Back in the lobby goes
    where it always did. Only ever our own entry — going back past it would
    leave the page. */
function disarmBackGuard() {
  leaveChatOverlay.classList.add("hidden");
  window.removeEventListener("beforeunload", warnBeforeUnload);
  if (!backGuardArmed) return;
  backGuardArmed = false;
  if (history.state && history.state.dcChat) history.back();
}

window.addEventListener("popstate", () => {
  const action = G.backPress({
    chatOpen: !chatScreen.classList.contains("hidden"),
    chatEnded: chatEndedHere(),
    asking: !leaveChatOverlay.classList.contains("hidden"),
    viewing: viewingImage(),
    callFull: callFillsScreen()
  });
  if (action === "ignore") return;
  backGuardArmed = false;                  // Back has just used our entry
  if (action === "close") { closeImageViewer(); armBackGuard(); return; }
  if (action === "mini")  { setCallMini(true); armBackGuard(); return; }   // the chat, with the call small
  if (action === "lobby") { leaveBtn.click(); return; }
  armBackGuard();                          // still in the chat: hold the next Back too
  leaveChatOverlay.classList.toggle("hidden", action === "stay");
});

document.addEventListener("pointerdown", () => {
  if (!backGuardArmed && chatLiveNow()) armBackGuard();
});

document.getElementById("leaveChatStayBtn").onclick = () => leaveChatOverlay.classList.add("hidden");
document.getElementById("leaveChatLeaveBtn").onclick = () => leaveBtn.click();
leaveChatOverlay.onclick = e => { if (e.target === leaveChatOverlay) leaveChatOverlay.classList.add("hidden"); };

/* ── A connection that never comes up ───────
   Some networks block direct connections, and with no relay server two such
   devices cannot reach each other at all. Both sides used to sit on
   "Connecting…" for as long as anyone watched. After CONNECT_GIVE_UP_MS with
   no channel, the chat says so and what to try (G.connectStalled). It keeps
   trying underneath: a slow network that gets there late still connects. */
const CONNECT_GIVE_UP_MS = 30_000;
let connectWatch = null;

function watchConnecting() {
  clearConnectWatch();
  connectWatch = setTimeout(() => {
    connectWatch = null;
    if (!G.connectStalled({
      chatOpen: !chatScreen.classList.contains("hidden"),
      channelOpen: dataChannel?.readyState === "open",
      keyAgreed: e2eReady
    })) return;
    appendSys(t("sysNoDirectRoute"));
    showReconnectButton();
  }, CONNECT_GIVE_UP_MS);
}

function clearConnectWatch() {
  clearTimeout(connectWatch);
  connectWatch = null;
}

function switchToChat(sessionId, { keepMessages = false } = {}) {
  keepScreenOn(true);
  watchConnecting();
  armBackGuard();
  window.addEventListener("beforeunload", warnBeforeUnload);
  lobbyScreen.classList.add("hidden");
  chatScreen.classList.remove("hidden");
  document.getElementById("langSwitcher").style.display = "none";
  chatSessionLabel.textContent = roomTitle(sessionId);
  setQuality(`⬤ ${t("connecting")}`, "");
  if (!keepMessages) {
    savedInChat = null;                    // a new chat, perhaps someone else
    outbox = [];                           // nothing waits for someone else's link
    for (const k of Object.keys(pendingAcks)) delete pendingAcks[k];
    chatHadKey = false;
    chatWasGreen = false;
    closeReactionBar();
    chatMessages.replaceChildren();
    _stickToBottom = true;                 // a new chat starts at its newest
    newMessagesBtn.classList.add("hidden");
  }
  drawSendButton();                        // the same chat, connecting again: messages may wait
  voiceCallBtn.disabled = true;
  videoCallBtn.disabled = true;
}

leaveBtn.onclick = (e) => {
  /* The X, pressed by hand in a chat that is on: the same question Back asks.
     The app's own clicks — the question's Leave among them — are not
     trusted events, and leave at once as they always did (G.leaveAsks). */
  if (G.leaveAsks({ byHand: Boolean(e && e.isTrusted), chatLive: chatLiveNow() })) {
    leaveChatOverlay.classList.remove("hidden");
    return;
  }
  closeImageViewer();               // its picture is about to be let go of
  closeReactionBar();
  settleOutbox();                   // left with messages waiting: to someone saved, they still go
  chatHadKey = false;
  chatWasGreen = false;
  keepScreenOn(false);
  clearConnectWatch();
  forgetHostRoom();
  hostKey = null;
  guestKey = null;
  reclaimPending = false;
  seatPending = false;
  peerServerAway = false;
  wsSend({ type: "leave-session", sessionId: currentSession?.sessionId });
  endCall(false);
  closePeerConnection();
  revokeTrackedBlobUrls(); // free all file/image/voice blob memory
  currentSession = null;
  roomSecret = null;
  pendingRoomSecret = null;
  /* Leaving ends the code room entirely — the word and the wrong-guess count go
     with it. */
  roomKind = "pin";
  pakeCode = null;
  codeFailures = 0;
  codeLockedUntil = 0;
  isHost = false;
  isConnecting = false;
  /* A saved person met, or still waited for: over too. Their row is back to
     a name to tap. */
  meeting = null;
  pendingMeet = null;
  knockSent = false;
  quickCall = null;                 // a call asked for from their row goes too
  quickCallArmed = null;
  savedInChat = null;
  drawPeople();
  chatScreen.classList.add("hidden");
  lobbyScreen.classList.remove("hidden");
  /* After the chat is off screen, so the Back this queues finds no chat and
     does nothing — whenever the browser gets round to it. */
  disarmBackGuard();
  document.getElementById("langSwitcher").style.display = "";
  createInfo.textContent = "";
  lobbyStatus.replaceChildren();
  showLobbyTab("rooms");
  /* All of the lobby's controls, not just Create: a page that joined from an
     invite link had the name field and Refresh switched off for the join, and
     nothing switched them on again after the chat. */
  setLobbyButtons(false);
  sessionIdInput.value = "";
  requestSessionList();
  /* An update arrived while the chat was going. This is the moment it stops
     costing anything to take it. */
  if (updatePending) fetchNewPage(updatePending);
};

/* ══════════════════════════════════════════════
   STATS
══════════════════════════════════════════════ */

/**
 * The candidate pair ICE actually settled on.
 *
 * transport.selectedCandidatePairId names it outright where available; the scan
 * is a fallback for browsers that omit it. Reading any succeeded pair is not
 * good enough — several can succeed and only one carries traffic.
 */
const selectedCandidatePair = DCS.selectedCandidatePair;

/**
 * How the two sides are actually reaching each other.
 *
 * "relayed" is the one that matters: it means a TURN server sits in the middle
 * carrying every packet. The contents stay encrypted end to end, but that
 * server learns who is talking to whom and for how long — a different trust
 * situation from a direct connection, and one the user should not have to infer
 * from a candidate type like "srflx".
 *
 * Returns null while ICE is still deciding.
 */
const describeConnectionPath = DCS.describePath;

/** Writes the path badge that sits after the connection state in the header. */
function renderConnectionPath(path) {
  _lastPath = path;
  if (!path) { connectionPath.classList.add("hidden"); connectionPath.title = ""; return; }
  const label = { direct: "pathDirect", local: "pathLocal", relayed: "pathRelayed" }[path.kind];
  const hint  = { direct: "pathDirectHint", local: "pathLocalHint", relayed: "pathRelayedHint" }[path.kind];
  connectionPath.textContent = t(label);
  connectionPath.title       = t(hint);
  connectionPath.className   = `path-badge path-${path.kind}`;
}

async function pollStats() {
  const conn = pc;
  if (!conn) return;
  try {
    const stats = await conn.getStats();
    /* The connection can end, or be replaced, while that was being fetched.
       What came back then describes a chat that is over, and writing it would
       put the last peer's route and address back on screen. */
    if (pc !== conn) return;
    const path  = describeConnectionPath(stats);
    const pair  = selectedCandidatePair(stats);

    const { sent, recv } = DCS.trafficTotals(stats, pair);
    const quality = DCS.qualityFromRtt(pair && pair.currentRoundTripTime);

    const parts = [];
    if (quality) {
      parts.push(`RTT: ${quality.ms}ms`);
      setQuality(`⬤ ${t(quality.key)}`, quality.cls);
    }
    renderConnectionPath(path);
    _lastAddresses = DCS.pathAddresses(stats);
    renderShieldFacts();

    if (sent)  parts.push(`↑ ${fmtBytes(sent)}`);
    if (recv)  parts.push(`↓ ${fmtBytes(recv)}`);
    /* The header says direct or relayed in words; the detail belongs here. */
    if (path) parts.push(`${path.local.candidateType} → ${path.remote.candidateType}`);
    statsBar.textContent = parts.join("   ");
  } catch (_) {}
}

function startStatsPolling() {
  if (statsInterval) clearInterval(statsInterval);
  statsInterval = setInterval(pollStats, 2000);
  /* And once now. The route is known the moment the connection is up; waiting
     for the first tick left the badge and the panel blank for two seconds. */
  pollStats();
}

const fmtBytes = DCS.fmtBytes;

function setQuality(text, cls) {
  /* Writes the state only. The path badge is a separate child of
     #connectionQuality so it survives every state change. */
  connectionState.textContent = text;
  connectionQuality.className = "quality-label " + cls;
}

/* ══════════════════════════════════════════════
   TEXT MESSAGING + TYPING
══════════════════════════════════════════════ */

sendBtn.onclick = sendTextMessage;

/* Enter sends on a computer and starts a new line on a phone, whose keyboard
   has no Shift to hold and whose ↵ key says "new line" (G.enterSends). Asked
   at each press: a tablet can turn into a laptop and back. The keyboard is
   told too, so the key it draws says what it will do. */
const typingWithFinger = () => window.matchMedia?.("(pointer: coarse)").matches === true;
messageInput.setAttribute("enterkeyhint", typingWithFinger() ? "enter" : "send");
messageInput.addEventListener("keydown", e => {
  if (e.key !== "Enter") return;
  if (!G.enterSends({ touch: typingWithFinger(), shift: e.shiftKey, composing: e.isComposing || e.keyCode === 229 })) return;
  e.preventDefault();
  sendTextMessage();
});
messageInput.addEventListener("input", () => {
  messageInput.style.height = "auto";
  messageInput.style.height = Math.min(messageInput.scrollHeight, 120) + "px";
  /* A taller box takes its extra lines out of the message list above it. */
  if (_stickToBottom) scrollBottom();
  updateMessageCounter();
  sendTypingSignal();
});

/** The "9500 / 10000" counter: shown near the limit, red past it. Nothing is
    cut off — a long paste stays whole in the box, to be trimmed or split. */
function updateMessageCounter() {
  const length = messageInput.value.trim().length;
  const { counter, over } = G.draftState(length);
  messageCounter.classList.toggle("hidden", !counter);
  messageCounter.classList.toggle("over", over);
  messageCounter.textContent = counter ? `${length} / ${G.MAX_MESSAGE_CHARS}` : "";
  if (over) messageInput.setAttribute("aria-invalid", "true");
  else messageInput.removeAttribute("aria-invalid");
}

function sendTypingSignal() {
  if (!dcReady()) return;
  dcSend({ type: "typing" });
  clearTimeout(typingTimeout);
  typingTimeout = setTimeout(() => dcSend({ type: "typing-stop" }), 1500);
}

async function sendTextMessage() {
  const text = messageInput.value.trim();
  if (!text) return;
  /* Said, not silently dropped: the text stays in the box to be trimmed. */
  if (!G.messageFits(text)) {
    showToast(I18N[LANG].messageTooLong(G.MAX_MESSAGE_CHARS), "warn");
    announce(I18N[LANG].messageTooLong(G.MAX_MESSAGE_CHARS));
    return;
  }
  /* The link is down for a moment: the message waits for it, if it may. */
  if (!dcReady() || !e2eReady) {
    if (canQueue()) { queueText(text); clearMessageBox(); return; }
    if (dcReady()) appendSys(t("e2eWaiting"));
    return;
  }

  /* Whatever else fails here — the channel closing as Send is pressed — the
     message waits for the link if it may; if not, says so, and the text stays
     in the box rather than vanishing. */
  try {
    await sendSealedText(text);
  } catch (err) {
    console.error("Message not sent:", err);
    if (canQueue()) { queueText(text); clearMessageBox(); return; }
    showToast(t("messageNotSent"), "warn");
    return;
  }
  clearMessageBox();
  dcSend({ type: "typing-stop" });
}

function clearMessageBox() {
  messageInput.value = "";
  messageInput.style.height = "auto";
  updateMessageCounter();
}

/** Seals and sends one text — a new one, or one that waited, whose bubble
    (`row`) is already there — and gives it its tick. Throws if it did not go. */
async function sendSealedText(text, row = null) {
  const msgId = ++msgIdCounter;
  const n = ++e2eSendSeq;
  const { ct, iv } = await e2eEncrypt(text, DC.messageAad(myRole(), n, "text", msgId));
  dataChannel.send(JSON.stringify({ type: "text", ct, iv, msgId, n }));
  if (row) {
    row.classList.remove("waiting");
    const waitMark = row.querySelector(".ack-tick");
    if (waitMark) waitMark.remove();
  } else {
    row = appendBubble("me", text);
  }
  addAckTick(row, msgId);
  pendingAcks[msgId] = row;
  sentText.set(row, text);
  markReactable(row, G.reactionKey("text", msgId));
  return row;
}

/* ── Messages that wait ─────────────────────
   A message written while the link was down for a moment — a phone between
   networks, the other side reopening the page — used to go nowhere: the
   button was off, or "not sent". Now it is shown at once with ⏳ and waits,
   in order, for the link (G.mayQueueText: only in a chat on screen that has
   not ended and has been connected once). It is sealed only when it goes,
   with the key agreed then, and only if that link is checked as well as the
   chat was (G.mayFlushOutbox). If the chat ends first, what waited for a
   saved person goes to them as waiting messages (sendMail) — said so — and
   anything else is marked not sent. */
function chatEndedNow() {
  return Boolean(chatMessages.querySelector(".reconnect-sys-wrap"));
}

function canQueue() {
  return G.mayQueueText({ chatOpen: !chatScreen.classList.contains("hidden"), chatEnded: chatEndedNow(),
                          hadKey: chatHadKey, waiting: outbox.length });
}

/** On when a message can go now — or wait for the link. */
function drawSendButton() {
  sendBtn.disabled = !((dcReady() && e2eReady) || canQueue());
}

function queueText(text) {
  const row = appendBubble("me", text);
  row.classList.add("waiting");
  setWaitMark(row, "⏳", t("outboxWaiting"));
  outbox.push({ text, row });
  scrollBottom(true);
}

function setWaitMark(row, mark, label) {
  let meta = row.querySelector(".bubble-meta");
  if (!meta) {
    meta = document.createElement("div");
    meta.className = "bubble-meta";
    row.appendChild(meta);
  }
  let tick = meta.querySelector(".ack-tick");
  if (!tick) { tick = document.createElement("span"); meta.appendChild(tick); }
  tick.className = "ack-tick waiting";
  tick.textContent = mark;
  tick.title = label;
  tick.setAttribute("aria-label", label);
}

/** Ours that went but were never confirmed, back in line — oldest first,
    ahead of what waited since. A link can look open for half a minute after
    the other side's page has closed: one sent then went nowhere, and used to
    sit on ✓ for good. Once in a while one arrived and only its ✓✓ was lost;
    it then shows twice, which is better than not at all. */
function takeBackUnsent() {
  const rows = Object.keys(pendingAcks).map(Number).sort((x, y) => x - y).map(id => {
    const row = pendingAcks[id];
    delete pendingAcks[id];
    return row;
  });
  for (const row of rows) {
    row.classList.add("waiting");
    setWaitMark(row, "⏳", t("outboxWaiting"));
  }
  outbox = rows.map(row => ({ text: sentText.get(row), row })).concat(outbox);
}

/** The key is agreed again: what waited goes, in order. One that fails puts
    itself and the rest back to wait for the next link. */
async function flushOutbox() {
  if (!outbox.length) return;
  const green = G.shieldState({ ready: e2eReady, secure: e2eSecureMode, verified: e2eVerified }) === "ok";
  if (!G.mayFlushOutbox({ ready: dcReady() && e2eReady, wasGreen: chatWasGreen, green })) return;
  const waiting = outbox;
  outbox = [];
  for (let i = 0; i < waiting.length; i++) {
    try {
      await sendSealedText(waiting[i].text, waiting[i].row);
    } catch (err) {
      console.warn("Waiting messages held back again:", err);
      outbox = waiting.slice(i).concat(outbox);
      break;
    }
  }
  drawSendButton();
}

/** The chat is over with messages still waiting. To someone saved, they go
    as waiting messages, to read when they next open the app; otherwise they
    are marked not sent. Either way, said once. */
function settleOutbox() {
  /* Unconfirmed ones too — unless the link is still sound, as when leaving
     straight after writing: those have arrived, their ✓✓ just not back yet. */
  if (!(dcReady() && pc && pc.connectionState === "connected")) takeBackUnsent();
  if (!outbox.length) return;
  const waiting = outbox;
  outbox = [];
  const peer = knockPeer();
  const p = peer ? people.find(q => q.room === peer.room) : null;
  for (const item of waiting) {
    setWaitMark(item.row, p ? "✉" : "✕", t(p ? "outboxMailedShort" : "outboxNotSentShort"));
    if (p) sendMail(p, item.text).catch(err => console.error("A waiting message could not be sealed:", err));
  }
  appendSys(p ? I18N[LANG].outboxMailed(p.name) : t("outboxNotSent"));
}

/**
 * Every message from the data channel lands here — once as it arrived, and once
 * more for whatever an `e2e-dc` envelope held. `sealed` tells the two apart and
 * is true only on that second pass, so it cannot be claimed by the sender.
 */
function handleTextMessage(data, sealed = false) {
  /* File announcements and call setup are sent sealed, so they are believed
     only sealed. Checking `text` alone left every other type open: a clear
     transfer-meta drew a file bubble with any name, and a clear call-request
     raised the incoming-call prompt — after e2eFailClosed() as well as before.
     See mayHandleFrame for who is in a position to send one. */
  const type = data && data.type;
  if (!G.mayHandleFrame(type, sealed)) {
    console.warn(`Dropping "${type}" — it arrived outside the encrypted envelope`);
    return;
  }

  switch (type) {

    case "e2e-dc":
      if (!e2eReady) break;
      /* Opens only as the other side's, at the number it carries — and a
         number already taken is a copy, delivered again. */
      e2eDecrypt(data.ct, data.iv, DC.messageAad(peerRole(), data.n, "e2e-dc"))
        .then(json => {
          if (!DC.takeSeal(e2eRecvSeen, data.n)) { console.warn(`Dropping envelope ${data.n} — delivered before`); return; }
          handleTextMessage(JSON.parse(json), true);
        })
        .catch(err => console.error("E2E envelope decrypt failed:", err));
      break;

    case "text":
      /* Only ever show a message the agreed key opened. sendTextMessage refuses
         to send until e2eReady, so an unencrypted body is never a real peer —
         and rendering one would undo e2eFailClosed(): that disables sending, but
         a middleman caught swapping keys could still write into this window.
         Same rule, and same silent drop, as the e2e-dc envelope above. */
      if (!G.mayRenderText(data, e2eReady)) {
        console.warn("Dropping a text message that was not end-to-end encrypted");
        break;
      }
      e2eDecrypt(data.ct, data.iv, DC.messageAad(peerRole(), data.n, "text", data.msgId))
        .then(plain => {
          if (!DC.takeSeal(e2eRecvSeen, data.n)) { console.warn(`Dropping message ${data.n} — delivered before`); return; }
          /* The same limit the sending app keeps — held here too, since the
             other side can run a changed one. */
          if (!G.messageFits(plain)) {
            console.warn(`Dropping a ${plain.length}-character message — over the limit`);
            appendSys(t("messageTooLongArrived"));
            return;
          }
          markReactable(appendBubble("peer", plain), G.reactionKey("text", data.msgId));
          dcSend({ type: "ack", msgId: data.msgId });
        })
        .catch(err => {
          console.error("Decrypt failed:", err);
          appendBubble("peer", "⚠️ [decrypt error]");
        });
      break;

    case "e2e-pubkey":
      /* Exactly one exchange per channel. A second key re-derived the
         verification code while leaving the key in use untouched, so the code
         on screen stopped matching the key it was supposed to describe. */
      if (!G.mayAcceptPeerKey({ peerKeySeen: e2ePeerKeySeen })) {
        console.warn("Ignoring a second e2e-pubkey — this channel already agreed a key");
        break;
      }
      e2ePeerKeySeen = true;
      e2eDeriveKey(data.key);
      break;

    case "e2e-confirm":
      handleE2eConfirm(data).catch(err => {
        console.error("E2E confirmation failed:", err);
        e2eFailClosed();
      });
      break;

    case "e2e-fail":
      e2eFailClosed();
      break;

    case "pake-msg":
      /* Only ever on a code room, and only one per channel. */
      if (roomKind === "code") handlePakeMessage(data);
      break;

    case "pake-confirm":
      if (roomKind === "code") handlePakeConfirm(data);
      break;

    case "ack":
      if (pendingAcks[data.msgId]) { markDelivered(pendingAcks[data.msgId]); delete pendingAcks[data.msgId]; }
      break;

    case "typing":
      if (!peerTyping) {
        peerTyping = true;
        typingIndicator.textContent = t("peerTyping");
        typingIndicator.classList.remove("hidden");
      }
      break;

    case "typing-stop":
      peerTyping = false;
      typingIndicator.classList.add("hidden");
      break;

    case "reaction":
      receiveReaction(data);
      break;

    /* Saving each other — see "SAVED PEOPLE". Sealed only: none is on the
       list of types believed in the clear. */
    case "save-offer":
      receiveSaveOffer(data);
      break;

    case "save-accept":
      receiveSaveAccept();
      break;

    case "save-decline":
      receiveSaveDecline(data);
      break;

    case "peer-info":
      /* The other side describing its device. Two fields are kept and nothing
         else, and neither is ever written to the page as it arrived — see
         peerDevice. Reaching here at all means the envelope opened it:
         peer-info is not on the list of types accepted in the clear, so whoever
         carries the packets cannot plant a device name in the security panel. */
      peerDevice = { os: data.os, browser: data.browser };
      renderShieldFacts();
      sendPeerInfo();   // the host's answer; a no-op for the guest, who went first
      if (isHost) { shareKnockAddress(); rotateMailKey(); flushOutbox(); }   // likewise: the guest is listening now
      if (isHost) quickCallPeerReady();  // and a call asked for from their row can ring there
      break;

    case "knock-address":
      receiveKnockAddress(data);
      break;

    /* A fresh mailbox key — see "A fresh mailbox key at each meeting".
       Sealed only, like everything after the handshake. */
    case "mail-key":
      receiveMailKey(data);
      break;

    case "mail-key-ok":
      receiveMailKeyOk(data);
      break;

    /* "Where are you?" — sealed only, like everything after the handshake. */
    case "where-ask":
      receiveWhereAsk(data);
      break;

    case "where-answer":
      receiveWhereAnswer(data);
      break;

    case "where-decline":
      receiveWhereDecline(data);
      break;

    /* A location sent by choice — sealed only, like the rest. */
    case "location":
      receiveLocation(data);
      break;

    case "transfer-meta":
      handleTransferMeta(data);
      break;

    case "transfer-abort": {
      /* One of ours, turned away by the other side: stop sending it, and say
         it was not accepted rather than "ask the sender" to the sender. */
      const outgoing = outgoingTransfers.get(data.id);
      if (outgoing) {
        outgoing.stopped = true;
        failTransfer(data.id, "transferRefused");
        break;
      }
      /* One we already refused: its bubble already says so. */
      if (refusedTransfers.has(data.id)) break;
      /* The sender gave up. Without this the placeholder waits for a
         transfer-done that is never coming. */
      delete recvBuffers[data.id];
      takeOrphanChunks(data.id);
      failTransfer(data.id);
      break;
    }

    case "transfer-done":
      assembleTransfer(data.id).catch(err => {
        console.error("Transfer assemble failed:", err);
        failTransfer(data.id);
      });
      break;

    case "call-request":
      handleCallRequest(data);
      break;

    case "call-reject": {
      /* Hung up while it was still ringing here — the caller gave up, or
         stopped waiting (see startRinging): a missed call, not an ended one. */
      const missed = !callRequestModal.classList.contains("hidden");
      endCall(false);
      appendSys(t(missed ? "sysMissedCall" : "sysCallEnded"));
      if (missed) noticeArrival();
      break;
    }

    case "call-accept":
      initiateCallOffer(data.withVideo);
      break;

    case "call-offer":
      handleIncomingCallOffer(data);
      break;

    case "call-answer":
      handleCallAnswer(data);
      break;

    case "call-ice":
      handleCallIce(data.candidate);
      break;

    case "call-restart":
      handleCallRestart(data);
      break;

    case "call-restart-answer":
      handleCallRestartAnswer(data);
      break;

    case "relay-mode":
      receiveRelayMode(data);
      break;

    case "call-net-changed":
      /* Their network changed (see "The phone's network changed"): the side
         that placed the call asks for a fresh route now. */
      restartCallNow(false);
      break;

    case "call-away":
    case "call-back":
      /* Their page was hidden — a locked screen, or another app — or is back. */
      if (!inCall) break;
      peerAway = data.type === "call-away";
      updateCallPauseNote();
      break;

    case "call-mic":
      /* Their phone paused their microphone and could not wake it — or it is
         back (see "A microphone the phone has paused"). */
      if (!inCall) break;
      peerMicSilent = data.silent === true;
      updateCallPauseNote();
      break;

    case "call-screen":
      /* They began sharing their screen in its own channel, or stopped (see
         "A shared screen, big"). */
      if (!inCall) break;
      peerSharing = data.on === true;
      showScreenBig();
      break;

    case "call-music":
      /* They began playing music from a tab in a voice call, or stopped (see
         "Music in a call"). */
      if (!inCall) break;
      peerMusic = data.on === true;
      showMusicCard();
      break;
  }
}

/* ══════════════════════════════════════════════
   BINARY TRANSFER PROTOCOL
══════════════════════════════════════════════ */

const makeTransferId = DC.makeTransferId;

async function sendBinary(file, kind) {
  if (!dcReady()) return;
  if (!e2eReady) { appendSys(t("e2eWaiting")); return; }

  // File size limit — prevent OOM and very long transfers
  const maxMb = Math.round(MAX_P2P_FILE_BYTES / 1024 / 1024);
  if (file.size > MAX_P2P_FILE_BYTES) {
    showToast(I18N[LANG].fileTooLargeP2P(maxMb), "warn");
    return;
  }

  const id = makeTransferId();
  const totalChunks = Math.ceil(file.size / CHUNK_SIZE);
  const mimeType = file.type || "audio/webm";
  /* A picture the other side would not draw (an SVG, say) goes as a file, so
     both sides show the same thing. */
  kind = G.presentAs(kind, mimeType).kind;

  await dcSendE2e({
    type: "transfer-meta", id,
    name: file.name || "voice.webm", size: file.size,
    mimeType, kind, totalChunks
  });

  const localUrl = trackBlobUrl(URL.createObjectURL(file));  // tracked — revoked on leave
  if (kind === "file")  appendFileBubble("me", localUrl, file.name, file.size, null);
  if (kind === "image") resolveImageNow("me", localUrl, file.name);
  if (kind === "voice") resolveVoiceNow("me", localUrl, file.name);
  attachSendProgress(id);
  markReactable(findTransferRow(id), G.reactionKey("file", id));

  const idBytes = new TextEncoder().encode(id);
  let lastPct = -1;
  const outgoing = { stopped: false };
  outgoingTransfers.set(id, outgoing);
  try {
  for (let i = 0; i < totalChunks; i++) {
    /* Turned away by the other side; its transfer-abort already marked the
       bubble failed. Sending the rest would only be dropped. */
    if (outgoing.stopped) return;
    /* Read one slice at a time. file.arrayBuffer() would pull the whole file
       into the JS heap — 150 MB of it in the worst case — when only 64 KB is
       needed; the File itself stays backed by disk. */
    const chunk = await file.slice(i * CHUNK_SIZE, (i + 1) * CHUNK_SIZE).arrayBuffer();
    const { iv, ct } = await e2eEncryptBytes(chunk, DC.chunkAad(myRole(), id, i));
    const packet = DC.packChunk(idBytes, iv, ct);
    await drainBuffer();
    dataChannel.send(packet.buffer);

    const pct = Math.floor(((i + 1) / totalChunks) * 100);
    if (pct !== lastPct) { lastPct = pct; setTransferProgress(id, pct, "sending"); }
  }
  } catch (err) {
    /* The peer leaving mid-transfer is the ordinary case: dataChannel is set to
       null underneath the loop and send() throws. Nothing caught it, so the
       progress line stopped updating and sat at whatever percentage it had
       reached — for good. The sender was told the peer had left, while the file
       still claimed to be uploading. */
    console.error(`Transfer ${id} failed while sending:`, err);
    failTransfer(id);
    /* If the channel survived, the receiver is still waiting on a
       transfer-done that will never arrive. Tell it. */
    dcSendE2e({ type: "transfer-abort", id }).catch(() => {});
    return;
  } finally {
    outgoingTransfers.delete(id);
  }

  clearSendProgress(id);
  await dcSendE2e({ type: "transfer-done", id });
}

/* Plaintext chunks are folded into a Blob every DECRYPT_BATCH, so the JS heap
   holds at most one batch instead of the whole file. Blobs of this size get
   spilled to disk by the browser rather than kept in the heap. */
const DECRYPT_BATCH = 32;   // ~2 MB of plaintext per fold

/** Fresh receive state for one incoming transfer. `shown` is the verdict from
    G.incomingTransfer: the kind to show it as and the type its blob gets. */
function newRecvBuffer(meta, shown) {
  return {
    blobParts: [],            // decrypted batches, already out of the heap
    pending:   [],            // decrypted chunks awaiting the next fold
    received:  0,
    bytes:     0,             // plaintext so far, held to `size`
    failed:    false,
    lastPct:   -1,
    chain:     Promise.resolve(),   // serialises decryption so order is preserved
    name: meta.name, size: meta.size,
    kind: shown.kind, blobType: shown.blobType, totalChunks: meta.totalChunks
  };
}

/** A file is announced. Take it, or turn it away before a byte is stored. */
function handleTransferMeta(data) {
  if (recvBuffers[data.id]) return;   // already arriving under this id; keep that one
  if (refusedTransfers.has(data.id)) return;   // turned away once; not again under the same id
  const buffers = Object.values(recvBuffers);
  const verdict = G.incomingTransfer({
    meta: data,
    maxBytes:    MAX_P2P_FILE_BYTES,
    budgetBytes: INCOMING_BUDGET_BYTES,
    activeBytes: buffers.reduce((sum, b) => sum + b.size, 0),
    activeCount: buffers.length
  });
  if (!verdict.ok) { refuseTransfer(data.id, verdict.reason); return; }

  const info = newRecvBuffer(data, verdict);
  recvBuffers[data.id] = info;
  if (info.kind === "file")  appendFileBubble("peer", null, data.name, data.size, data.id);
  if (info.kind === "image") appendImagePlaceholder("peer", data.id, data.name);
  if (info.kind === "voice") appendVoicePlaceholder("peer", data.id);
  markReactable(findTransferRow(data.id), G.reactionKey("file", data.id));
  announce(info.kind === "voice" ? t("srNewVoice")
         : `${t(info.kind === "image" ? "srNewImage" : "srNewFile")}: ${data.name || ""}`);
  noticeArrival();
  /* Chunks that outran this message: feed them through in arrival order. */
  for (const early of takeOrphanChunks(data.id)) acceptChunk(info, data.id, early);
}

/**
 * Turns a transfer away — announced over the limit, or caught breaking its own
 * announcement mid-way. Frees what it holds, says so in the chat, drops whatever
 * more arrives for it, and tells the sender, whose app stops sending.
 */
function refuseTransfer(id, reason, info = null) {
  console.warn(`Transfer ${id}: refused — ${reason}`);
  const valid = typeof id === "string" && id.length === DC.TRANSFER_ID_LEN;
  /* `info` is passed from inside a transfer, which may already be off the
     table — assembleTransfer takes it off before the last chunks finish. */
  if (!info && valid) info = recvBuffers[id] || null;
  if (info) {
    info.failed = true;
    info.blobParts = [];
    info.pending = [];
    if (recvBuffers[id] === info) delete recvBuffers[id];
  }
  if (valid) {
    takeOrphanChunks(id);
    rememberRefused(id);
  }
  if (info) failTransfer(id, "transferRefused");
  else appendSys(t("transferRefused"));
  if (valid && dcReady()) dcSendE2e({ type: "transfer-abort", id }).catch(() => {});
}

/** Decrypt on arrival rather than hoarding ciphertext until transfer-done. */
function acceptChunk(info, id, packet) {
  /* The channel keeps order, so the count so far is this chunk's place. It
     opens only there, and only as the other side's (DC.chunkAad): a chunk
     delivered twice, out of place or handed back fails the transfer rather
     than quietly corrupting the file. */
  const index = info.received;
  info.received++;
  info.chain = info.chain
    .then(async () => {
      if (info.failed) return;
      /* Too short to hold an IV — the stream is corrupt, so fail the transfer
         instead of skipping bytes and delivering a damaged file. */
      const split = DC.splitChunkBody(packet);
      if (!split) throw new Error(`chunk shorter than IV (${packet.byteLength}B)`);
      const plain = await e2eDecryptBytes(split.ct, split.iv, DC.chunkAad(peerRole(), id, index));
      if (info.failed) return;   // refused while this chunk was decrypting
      info.bytes += plain.byteLength;
      /* The announced size is the most this transfer may hold. One byte past
         it and the sender is not keeping its word: stop storing now, rather
         than at a transfer-done that a changed app need never send. */
      if (!G.withinDeclaredSize(info.bytes, info.size)) {
        refuseTransfer(id, `more than the ${info.size} bytes announced`, info);
        return;
      }
      info.pending.push(plain);
      if (info.pending.length >= DECRYPT_BATCH) {
        info.blobParts.push(new Blob(info.pending));
        info.pending = [];
      }
    })
    .catch(err => {
      info.failed = true;
      console.error(`Transfer ${id}: chunk could not be decrypted —`, err);
    });
  reportTransferProgress(id, info);
}

function handleBinaryChunk(buffer) {
  const { id, body: chunkData } = DC.unpackChunk(buffer);

  /* Turned away already — the sender has not heard yet. */
  if (refusedTransfers.has(id)) return;

  const info = recvBuffers[id];
  /* No honest sender makes a chunk this big. Not decrypted, not parked. */
  if (chunkData.byteLength > MAX_CHUNK_BODY) {
    if (info) refuseTransfer(id, `a ${chunkData.byteLength}-byte chunk`, info);
    return;
  }
  if (info) { acceptChunk(info, id, chunkData); return; }

  /* Metadata is still decrypting — hold the chunk rather than dropping it.
     Past the cap we do drop, and assembleTransfer reports the gap. */
  if (orphanChunkCount >= ORPHAN_CHUNK_MAX) return;
  if (!orphanChunks[id]) orphanChunks[id] = [];
  orphanChunks[id].push(chunkData);
  orphanChunkCount++;
}

/* ── Transfer progress ──────────────────────── */

/** The one place a transfer id becomes a selector.
    The id arrives in transfer-meta, so the peer chooses it: unescaped, a
    crafted value could break the selector or steer it at a different message's
    bubble. Every lookup goes through here so no call site can forget. */
function findTransferRow(id) {
  return chatMessages.querySelector(`[data-tid="${CSS.escape(String(id))}"]`);
}

function setTransferProgress(id, pct, mode) {
  const row = findTransferRow(id);
  const el  = row && row.querySelector(".transfer-pending");
  if (el) el.textContent = `${t(mode)} ${pct}%`;
}

function reportTransferProgress(id, info) {
  if (!Number.isFinite(info.totalChunks) || info.totalChunks <= 0) return;
  /* Hold at 99% until assembly finishes, so 100% means genuinely done. */
  const pct = Math.min(99, Math.floor((info.received / info.totalChunks) * 100));
  if (pct === info.lastPct) return;
  info.lastPct = pct;
  setTransferProgress(id, pct, "receiving");
}

/** Tag the just-appended local bubble so the sender sees progress too. */
function attachSendProgress(id) {
  const row = chatMessages.lastElementChild;
  if (!row || !row.classList.contains("bubble-row")) return;
  row.dataset.tid = id;
  const host = row.querySelector(".bubble") || row;
  const line = document.createElement("div");
  line.className = "transfer-pending send-progress";
  line.style.cssText = "color:var(--muted);font-size:11px;margin-top:4px";
  line.textContent = `${t("sending")} 0%`;
  host.appendChild(line);
}

function clearSendProgress(id) {
  const row = findTransferRow(id);
  const line = row && row.querySelector(".send-progress");
  if (line) line.remove();
}

async function assembleTransfer(id) {
  if (refusedTransfers.has(id)) return;   // turned away; its bubble already says so
  const info = recvBuffers[id];
  delete recvBuffers[id];
  takeOrphanChunks(id);          // metadata never arrived for these, if any

  if (!info) {
    console.error(`Transfer ${id}: no metadata received`);
    appendSys(t("transferFailed"));
    return;
  }

  await info.chain;   // let any still-queued decryptions finish

  if (refusedTransfers.has(id)) return;   // turned away by one of those last chunks
  if (info.failed) { failTransfer(id); return; }

  /* totalChunks is authoritative. A short count means chunks were lost, and a
     silently truncated file is worse than a visible failure. Older peers may
     omit the field — skip the check rather than fail their transfers. */
  if (Number.isFinite(info.totalChunks) && info.received !== info.totalChunks) {
    console.error(`Transfer ${id}: expected ${info.totalChunks} chunks, got ${info.received}`);
    failTransfer(id);
    return;
  }

  /* Every byte announced, and no more — the same promise, checked at the end. */
  if (info.bytes !== info.size) {
    console.error(`Transfer ${id}: announced ${info.size} bytes, got ${info.bytes}`);
    failTransfer(id);
    return;
  }

  if (info.pending.length) {
    info.blobParts.push(new Blob(info.pending));
    info.pending = [];
  }
  /* blobType, never the sender's own type: see G.presentAs. */
  const blob = new Blob(info.blobParts, { type: info.blobType });
  info.blobParts = [];
  const url = trackBlobUrl(URL.createObjectURL(blob));  // tracked — revoked on leave

  if (info.kind === "file")  resolveFileBubble(id, url, info.name);
  if (info.kind === "image") resolveImagePlaceholder(id, url, info.name);
  if (info.kind === "voice") resolveVoicePlaceholder(id, url, info.name);
}

/** Marks a receiving placeholder as failed rather than delivering a truncated file. */
function failTransfer(id, messageKey = "transferFailed") {
  const row     = findTransferRow(id);
  const pending = row && row.querySelector(".transfer-pending");
  if (!pending) { appendSys(t(messageKey)); return; }
  pending.textContent = `⚠️ ${t(messageKey)}`;
  pending.classList.remove("transfer-pending");
  pending.classList.add("transfer-failed");
  pending.style.color = "var(--danger-text)";   // beats the inline colour set on the placeholder
  scrollBottom();
}

function drainBuffer() {
  return new Promise(resolve => {
    const deadline = Date.now() + 30_000; // give up after 30s — don't freeze forever
    const check = () => {
      if (!dataChannel || dataChannel.bufferedAmount < 262144) { resolve(); return; }
      if (Date.now() > deadline) { resolve(); return; } // channel stalled — proceed anyway
      setTimeout(check, 50);
    };
    check();
  });
}

/* ══════════════════════════════════════════════
   IMAGE SEND
══════════════════════════════════════════════ */

sendImageBtn.onclick = () => { attachMenu.classList.add("hidden"); imageInput.click(); };
/* Several at once: the picker used to take one, and a dozen photos meant a
   dozen trips through the menu. Sent one after another (sendFiles). Read
   before the picker is emptied, so the same ones can be picked again. */
imageInput.onchange = () => {
  const files = Array.from(imageInput.files || []);
  imageInput.value = "";
  sendFiles(files, "image");
};

/* ══════════════════════════════════════════════
   FILE SEND
══════════════════════════════════════════════ */

sendFileBtn.onclick = () => { attachMenu.classList.add("hidden"); fileInput.click(); };
fileInput.onchange = () => {
  const files = Array.from(fileInput.files || []);
  fileInput.value = "";
  sendFiles(files, "file");
};

/* ══════════════════════════════════════════════
   VOICE NOTE
══════════════════════════════════════════════ */

voiceRecordBtn.addEventListener("click", toggleVoiceRecord);
voiceRecordBtn.title = t("recordVoice");

let _isRecording = false;

/**
 * Releases the microphone and resets the button. Safe to call repeatedly, and
 * from anywhere — the stream is held at module scope precisely so that any code
 * path can switch the hardware off, not just the one that turned it on.
 */
function releaseVoiceCapture() {
  if (voiceStream) {
    voiceStream.getTracks().forEach(track => track.stop());
    voiceStream = null;
  }
  _isRecording = false;
  voiceRecordBtn.classList.remove("recording");
  voiceRecordBtn.title = t("recordVoice");
}

/**
 * Throws away a recording in progress: microphone off, audio dropped, nothing
 * sent. Called when the room goes away, since a recording only ever belongs to
 * the room it started in.
 */
function abandonVoiceRecording() {
  if (!_isRecording && !voiceStream) return;
  voiceDiscard = true;
  if (mediaRecorder && mediaRecorder.state !== "inactive") {
    try { mediaRecorder.stop(); } catch (_) { /* onstop may not fire — clean up below */ }
  }
  if (mediaRecorder && mediaRecorder.state !== "inactive") return;   // onstop will finish it
  voiceChunks = [];
  voiceSession = null;
  releaseVoiceCapture();
}

/** A recorder for a voice note, in a format both sides can play
    (G.pickVoiceFormat) — or in the browser's own choice, if it will make
    none of them. */
function newVoiceRecorder(stream) {
  const format = G.pickVoiceFormat(type => MediaRecorder.isTypeSupported(type));
  if (format) {
    try { return new MediaRecorder(stream, { mimeType: format }); }
    catch (_) { /* said it could, then would not: let it choose */ }
  }
  return new MediaRecorder(stream);
}

async function toggleVoiceRecord() {
  /* Stopping comes first and is never gated on the connection: a recording in
     progress must always be stoppable, including after the peer has gone. */
  if (_isRecording) {
    if (mediaRecorder && mediaRecorder.state !== "inactive") mediaRecorder.stop();
    else releaseVoiceCapture();
    return;
  }

  /* Opening the microphone takes a moment and _isRecording only turns true once
     it has opened. A second press in that gap — a double-click — opened a second
     stream over the first, and the first could then never be stopped. */
  if (!G.mayStartRecording({ recording: _isRecording, opening: voiceOpening })) return;

  if (!dcReady()) return;
  if (!e2eReady) { appendSys(t("e2eWaiting")); return; }

  let stream = null;
  /* The room this press was made in. Read before the await below: by the time
     the microphone opens it may no longer be the room on screen. */
  const askedIn = currentSession && currentSession.sessionId;
  voiceOpening = true;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: true });

    /* A permission prompt can stay up for as long as the user likes, and the
       room can end underneath it. abandonVoiceRecording() ran then and found
       nothing to stop, so without this the microphone came on afterwards — in
       the lobby, with no button left to turn it off. */
    if (!G.mayKeepMicOpen({ askedIn, currentRoom: currentSession && currentSession.sessionId,
                            channelOpen: dcReady() })) {
      stream.getTracks().forEach(track => track.stop());
      return;
    }

    voiceStream  = stream;
    voiceChunks  = [];
    voiceDiscard = false;
    /* Remember which room this belongs to. onstop can run long after, in a
       different room entirely — see the check there. */
    voiceSession = askedIn;

    const recorder = mediaRecorder = newVoiceRecorder(stream);
    let startedAt = 0;
    mediaRecorder.ondataavailable = e => voiceChunks.push(e.data);

    mediaRecorder.onstop = () => {
      const chunks     = voiceChunks;
      const discard    = voiceDiscard;
      const recordedIn = voiceSession;
      voiceChunks  = [];
      voiceDiscard = false;
      voiceSession = null;
      releaseVoiceCapture();

      /* Refuse to deliver audio to anyone but the room it was recorded in. The
         recorder outlives the room otherwise: leave while recording, join
         somewhere else, press the button again, and this would hand the new
         peer everything captured since — including the time in between. */
      if (!G.mayDeliverRecording({ recordedIn, currentRoom: currentSession && currentSession.sessionId,
                                   discarded: discard, channelOpen: dcReady() })) {
        if (!discard && chunks.length) console.warn("Discarding a voice note: the room it was recorded in is gone");
        return;
      }
      /* Labelled what it really is — it used to be called WebM whatever it
         was, and an iPhone showed "Error" in place of its own. */
      const type = G.voiceType(recorder.mimeType, chunks[0] && chunks[0].type);
      const blob = new Blob(chunks, { type });
      /* A tap and an at-once second tap record next to nothing, which plays
         on neither side: said, and not sent. */
      if (!G.voiceLongEnough(Date.now() - startedAt, blob.size)) {
        showToast(t("voiceTooShort"), "warn");
        return;
      }
      sendBinary(new File([blob], G.voiceFileName(type), { type }), "voice");
    };

    mediaRecorder.start();
    startedAt = Date.now();
    _isRecording = true;
    voiceRecordBtn.classList.add("recording");
    voiceRecordBtn.title = t("stopRecord");

  } catch (err) {
    /* getUserMedia may well have succeeded and MediaRecorder then failed — an
       unsupported codec does exactly that. The stream is live either way and
       must not be left running, which would keep the microphone on with the
       browser's recording indicator lit until the tab closed. */
    if (stream) stream.getTracks().forEach(track => track.stop());
    voiceStream = null;
    releaseVoiceCapture();
    const denied = err && (err.name === "NotAllowedError" || err.name === "SecurityError");
    showToast(denied ? t("micDenied") : t("micFailed"), "warn");
    if (!denied) console.error("Voice recording failed to start:", err);
  } finally {
    voiceOpening = false;
  }
}

/* ══════════════════════════════════════════════
   CALLS
══════════════════════════════════════════════ */

voiceCallBtn.onclick = () => requestCall(false);
videoCallBtn.onclick = () => requestCall(true);

/* ── A call nobody answers ──────────────────
   The other person away from the screen, or in another app, and nothing
   ended a call they never saw: the caller sat on "Calling…" for as long as
   anyone watched. After G.CALL_RING_MS it stops and says "No answer". The
   other side is told as for any hang-up, and notes a missed call (the
   call-reject case).                                                      */
let callRingTimer = null;

function startRinging() {
  stopRinging();
  callRingTimer = setTimeout(() => {
    callRingTimer = null;
    if (!G.callUnanswered({ inCall, answered: Boolean(callPc) })) return;
    endCall(true);
    appendSys(t("sysNoAnswer"));
  }, G.CALL_RING_MS);
}

function stopRinging() {
  clearTimeout(callRingTimer);
  callRingTimer = null;
}

function requestCall(withVideo) {
  if (inCall) return;
  if (!dcReady() || !pc) { appendSys(t("callNeedLink")); return; }
  if (!e2eReady) { appendSys(t("e2eWaiting")); return; }
  if (!isChatLinkUp()) { appendSys(t("callNeedLink")); return; }
  inCall = true;
  pendingCallVideo = withVideo;
  dcSendCallSignal({ type: "call-request", withVideo });
  showCallOverlay(withVideo ? t("videoCallingOut") : t("voiceCallingOut"), withVideo);
  startRinging();
}

function handleCallRequest(data) {
  if (inCall) {
    dcSendCallSignal({ type: "call-reject" });
    return;
  }
  const kind = data.withVideo ? t("incomingVideo") : t("incomingVoice");
  // Show a styled in-app modal instead of the browser's confirm() dialog
  callRequestIcon.textContent = data.withVideo ? "📹" : "📞";
  callRequestTitle.textContent = I18N[LANG].incomingCall(kind);
  callAcceptBtn.textContent  = t("callAccept");
  callDeclineBtn.textContent = t("callDecline");
  callRequestModal.classList.remove("hidden");
  startIncomingRing();

  const cleanup = () => { stopIncomingRing(); callRequestModal.classList.add("hidden"); };

  callDeclineBtn.onclick = () => {
    cleanup();
    dcSendCallSignal({ type: "call-reject" });
  };

  callAcceptBtn.onclick = () => {
    cleanup();
    if (!pc || !isChatLinkUp()) {
      appendSys(t("callNeedLink"));
      dcSendCallSignal({ type: "call-reject" });
      return;
    }
    inCall = true;
    pendingCallVideo = data.withVideo;
    dcSendCallSignal({ type: "call-accept", withVideo: data.withVideo });
    showCallOverlay(t("connecting"), data.withVideo);
    // If ontrack already fired and stored the remote stream, play it now
    if (remoteVideo.srcObject && remoteVideo._pendingPlay) {
      remoteVideo._pendingPlay = false;
      playRemoteCallMedia();
    }
  };
}

/** How much capture the user actually agreed to.

    pendingCallVideo is set the moment they press a call button or Accept, so it
    is the only record of what they consented to. The peer's withVideo flag rides
    in on every later message and cannot be trusted on its own: answering a voice
    call with `withVideo: true` would otherwise turn the camera on.

    The peer may still ask for less — no camera on their side is a fair reason to
    answer a video call with audio only — so this is an AND, not an override. */
function consentedVideo(peerWantsVideo) {
  return G.consentedVideo(pendingCallVideo, peerWantsVideo);
}

/* The call's camera, the same whether it is starting or starting again — and
   facing whichever way it was last flipped, so a restart after the screen was
   locked does not quietly turn a back camera round to the front. */
const CALL_VIDEO = { facingMode: "user", width: { ideal: 1280 }, height: { ideal: 720 } };
let cameraFacing = "user";              // "user" is the front camera, "environment" the back
function callVideo() {
  return { ...CALL_VIDEO, facingMode: cameraFacing };
}

async function attachCallMedia(withVideo) {
  stopLocalCallMedia();
  callMediaRestarts = 0;
  audioInputsSeen = null;               // device changes while this sets up are not headphones
  clearTimeout(audioChangeTimer);
  cameraFacing = "user";                // every call starts on the front camera
  showCameraFacing();
  /* audio: true — the browser's echo cancelling, as it chooses. Asking it to
     take out everything the computer plays ("all") was tried: the voice came
     out far and altered while a film played, worked over along with it. */
  localStream = await navigator.mediaDevices.getUserMedia({
    audio: true,
    video: withVideo ? callVideo() : false
  });
  localStream.getTracks().forEach(watchCallTrack);
  localVideo.srcObject = localStream;
  localVideo.muted = true;
  updateLocalVideoAspect();
  localVideo.onloadedmetadata = updateLocalVideoAspect;
  localStream.getVideoTracks().forEach(track => {
    track.onunmute = updateLocalVideoAspect;
    track.onended = () => localVideo.style.removeProperty("--local-video-aspect");
  });
  localVideo.play().catch(() => {}); // explicit play — needed on some mobile browsers
  for (const track of localStream.getTracks()) {
    await attachCallTrack(track, localStream);
  }
  updateFlipCamBtn();
  updateSpeakerBtn();
  updateShareBtn();
  noteAudioInputs();
  watchCallStats(true);
}

/* ── What the call's video is doing ─────────
   One line under the call's status: what arrives (↓) and what goes (↑) —
   format, size, frames a second, rate. Added to find out why a laptop saw
   nothing of an iPhone: "not sent", "not arriving" and "arriving but not
   decoded" all look like the same black picture, and these figures tell them
   apart. Empty in a voice call — there is no video either way.             */
let callStatsTimer = null;
let callStatsLast  = null;

function describeCallVideo(side, none) {
  if (!side) return none;
  const parts = [side.codec || "?"];
  if (side.width && side.height) parts.push(`${side.width}×${side.height}`);
  parts.push(`${side.fps} fps`);
  if (side.kbps !== null) parts.push(`${side.kbps} kb/s`);
  return parts.join(" · ");
}

/* And the sound, on a line of its own — in a voice call too. Added when an
   Android phone heard nothing from an iPhone: the rate each way says whether
   sound is sent and arrives at all, and the level whether it is sound or
   silence. A level of exactly 0 is a microphone sending zeros; "<1%" a quiet
   room. */
let callAudioLast = null;

function describeCallSound(side) {
  if (!side) return "—";
  const parts = [];
  if (side.kbps !== null) parts.push(`${side.kbps} kb/s`);
  if (side.level !== null) parts.push(side.level > 0 && side.level < 0.01 ? "<1%" : `${Math.round(side.level * 100)}%`);
  return parts.join(" ") || "…";
}

async function updateCallStats() {
  if (!inCall || !callPc) return;
  let report;
  try { report = await callPc.getStats(); } catch (_) { return; }
  const video = DCS.callVideoStats(report, callStatsLast);
  const sound = DCS.callAudioStats(report, callAudioLast);
  const route = DCS.callRoute(report);
  callStatsLast = video;
  callAudioLast = sound;
  if (route.kind) callRelayed = route.kind === "relayed";
  retryLine(report);                        // a picture held down after a bad line, helped back up
  keepCameraCap();                          // data saver on mobile data
  const lines = [];
  if (video.in || video.out) lines.push(`↓ ${describeCallVideo(video.in, t("callVideoNone"))}`, `↑ ${describeCallVideo(video.out, "—")}`);
  if (sound.in || sound.out) lines.push(`${t("callSound")} ↓ ${describeCallSound(sound.in)} · ↑ ${describeCallSound(sound.out)}`);
  if (route.kind) {
    const held = { bandwidth: "callHeldLine", cpu: "callHeldDevice" }[video.out && video.out.limit];
    lines.push([t({ direct: "pathDirect", local: "pathLocal", relayed: "pathRelayed" }[route.kind]),
                route.sendKbps !== null ? `≈ ${route.sendKbps} kb/s` : null,
                held ? t(held) : null].filter(Boolean).join(" · "));
  }
  callStats.textContent = lines.join("\n");
  noteMicLevel(sound.out);
}

function watchCallStats(on) {
  clearInterval(callStatsTimer);
  callStatsTimer = null;
  callStatsLast = null;
  callAudioLast = null;
  cameraCapSet = null;                      // a new call: its camera has no ceiling set yet
  callStats.textContent = "";
  lineRetrying.since = lineRetrying.tests = lineRetrying.roomAtTest = 0;
  resetMicCheck();                          // a call starting, or over: nothing paused yet
  if (on) callStatsTimer = setInterval(updateCallStats, 2000);
}

/* ── Upright pictures only ──────────────────
   Reported: a laptop in Edge heard an iPhone but never saw it, and the call's
   own figures showed the phone's video arriving and decoding. Turned sideways,
   the phone appeared. An iPhone held upright sends its picture sideways with
   an instruction to turn it (the video-orientation header extension), and
   Edge on that laptop drew such pictures black. The laptop's camera never
   needs turning, which is why the phone always saw the laptop.

   So the extension is taken out of every call description this side writes.
   A call negotiates it only if both offer and answer carry it, so either
   side leaving it out is enough — an older app on the other end included.
   Without it the sender turns the picture upright itself before sending, and
   every receiver gets a picture it only has to show. A browser that will not
   take the changed description is given the original: the call goes ahead as
   it always did.                                                          */
function withoutRotationExtension(desc) {
  const sdp = String(desc?.sdp || "").replace(/^a=extmap:\d+(?:\/\w+)? urn:3gpp:video-orientation\r?\n/gm, "");
  return { type: desc?.type, sdp };
}

/* ── The film's sound in stereo ─────────────
   Asked for: a shared film's sound fuller. A browser sends a call's sound in
   one channel at about 32 kb/s — made for a voice — unless the side
   receiving it asks, in the description it writes, for two (stereo=1) and
   more. So every description this side writes asks for that on the screen
   sound's own channel — the second sound channel (see "The screen's sound, a
   channel of its own") — and says it may send so too (sprop-stereo): two
   channels, up to 128 kb/s, for music and a film's effects. The voice's
   channel is left as it was. A side on an older page does not ask, and is
   sent the film as before; its asking reaches this side whatever its age. */
const SCREEN_SOUND_OPUS = { stereo: 1, "sprop-stereo": 1, maxaveragebitrate: 128000 };

function withStereoScreenSound(desc) {
  const sdp = String(desc?.sdp || "");
  let sounds = 0;
  const sections = sdp.split(/(?=^m=)/m).map(section => {
    if (!/^m=audio /.test(section) || ++sounds !== 2) return section;
    const pt = (section.match(/^a=rtpmap:(\d+) opus\/48000\/2/im) || [])[1];
    if (!pt) return section;
    const merged = params => {
      const have = new Map(params.split(";").map(p => p.trim()).filter(Boolean).map(p => {
        const at = p.indexOf("=");
        return at < 0 ? [p, ""] : [p.slice(0, at), p.slice(at + 1)];
      }));
      for (const [key, value] of Object.entries(SCREEN_SOUND_OPUS)) have.set(key, String(value));
      return [...have].map(([key, value]) => (value === "" ? key : `${key}=${value}`)).join(";");
    };
    const fmtp = new RegExp(`^a=fmtp:${pt} ([^\\r\\n]*)$`, "m");
    if (fmtp.test(section)) return section.replace(fmtp, (_, params) => `a=fmtp:${pt} ${merged(params)}`);
    const eol = section.includes("\r\n") ? "\r\n" : "\n";
    return section.replace(new RegExp(`^(a=rtpmap:${pt} opus/48000/2)$`, "im"), `$1${eol}a=fmtp:${pt} ${merged("")}`);
  });
  return { type: desc?.type, sdp: sections.join("") };
}

/** The description as this side writes it: upright, and the film's sound in
    stereo. What a browser will not take is let go of — the stereo first, then
    the turning — and the call goes ahead with the rest. */
async function setCallLocalDescription(desc) {
  const upright = withoutRotationExtension(desc);
  const tries = [withStereoScreenSound(upright), upright].filter((d, i, all) =>
    d.sdp !== desc.sdp && all.findIndex(o => o.sdp === d.sdp) === i);
  for (const written of tries) {
    try { return await callPc.setLocalDescription(written); }
    catch (_) { /* the next, plainer one */ }
  }
  return callPc.setLocalDescription(desc);
}

/* ── The call's video format ────────────────
   Reported: a laptop (Edge) calling an iPhone heard it but never saw it,
   while the iPhone saw the laptop. The format is chosen from the list of
   whoever places the call. Chrome and Edge list VP8 first, so the iPhone had
   to send VP8, which it can only do in software, and its picture never
   arrived. An iPhone placing the call lists H.264 first — what every iPhone
   encodes in hardware — and phone-to-phone calls always worked.

   So both sides list H.264 first, before the offer and before the answer.
   Where both have it, every call uses it; a browser without it falls back to
   the rest of the list as before, and one that will not take a preference
   keeps its own order.                                                     */
function h264First(codecs) {
  const h264 = codecs.filter(c => /^video\/h264$/i.test(c.mimeType));
  return [...h264, ...codecs.filter(c => !h264.includes(c))];
}

/* ── The shared screen's picture format ─────
   Asked for: a better format for the shared screen. The cameras keep H.264,
   for the iPhone's sake (above); the screen's own channel prefers AV1, then
   VP9 — a sharper picture for the same data, or as sharp for about a third
   less, at the cost of more work for the computer sharing, and for a phone
   receiving it. Each is put first only where this browser can both send and
   receive it: the answer's order decides both ways, so whatever is agreed,
   each side can use. Where either cannot, H.264 as before.               */
const SCREEN_CODECS = ["video/av1", "video/vp9", "video/h264"];

function screenCodecsFirst(codecs, canSend = () => true) {
  const rank = c => {
    const at = SCREEN_CODECS.indexOf(String(c.mimeType).toLowerCase());
    return at >= 0 && canSend(c) ? at : SCREEN_CODECS.length;
  };
  return codecs.map((c, i) => [c, i]).sort((a, b) => rank(a[0]) - rank(b[0]) || a[1] - b[1]).map(([c]) => c);
}

function preferCallVideoCodecs() {
  if (!callPc || typeof RTCRtpReceiver === "undefined" || typeof RTCRtpReceiver.getCapabilities !== "function") return;
  const codecs = RTCRtpReceiver.getCapabilities("video")?.codecs;
  if (!codecs?.length) return;
  /* What this browser can send; not known, taken to be what it can receive. */
  const sent = typeof RTCRtpSender !== "undefined" && typeof RTCRtpSender.getCapabilities === "function"
    ? new Set((RTCRtpSender.getCapabilities("video")?.codecs || []).map(c => String(c.mimeType).toLowerCase()))
    : null;
  const canSend = c => !sent || !sent.size || sent.has(String(c.mimeType).toLowerCase());
  const screen = screenVideoTransceiver(callPc);
  for (const transceiver of callPc.getTransceivers()) {
    if (transceiver.receiver?.track?.kind !== "video" || transceiver.stopped) continue;
    if (typeof transceiver.setCodecPreferences !== "function") continue;
    try { transceiver.setCodecPreferences(transceiver === screen ? screenCodecsFirst(codecs, canSend) : h264First(codecs)); }
    catch (_) { /* this browser keeps its own order */ }
  }
}

function updateLocalVideoAspect() {
  const videoTrack = localStream?.getVideoTracks()[0];
  const settings = videoTrack?.getSettings?.() || {};
  const width = localVideo.videoWidth || settings.width;
  const height = localVideo.videoHeight || settings.height;
  if (width && height) {
    localVideo.style.setProperty("--local-video-aspect", `${width} / ${height}`);
  }
}

/* ══════════════════════════════════════════════
   THE SELF-VIEW: MIRRORED HERE, MOVABLE
   ─────────────────────────────────────────────
   The mirror belongs to style.css alone — a transform on #localVideo. It flips
   the picture on this screen and nothing else: the track sent to the other side
   is the camera's own, so they see you the right way round. Flipping the track
   instead would send them a mirror image.

   The self-view can be dragged anywhere inside the call. Until it is, CSS keeps
   it in its corner; once moved it is placed by left/top, and put back inside
   whenever the call or the picture changes size — a phone turned on its side,
   a camera whose shape is known only once it starts — so it can never end up
   off screen with no way to reach it.
══════════════════════════════════════════════ */

const SELF_VIEW_MARGIN = 8;

/** Where the self-view goes when asked to sit at (x, y): the nearest spot that
    keeps all of it inside the call, `margin` clear of every edge. Null when the
    call or the picture has no size — hidden, so nothing to measure against —
    because believing a size of 0 would throw it into the top-left corner. */
function selfViewPosition(o) {
  if (!(o.w > 0 && o.h > 0 && o.areaW > 0 && o.areaH > 0)) return null;
  if (!Number.isFinite(o.x) || !Number.isFinite(o.y)) return null;
  const maxX = Math.max(o.margin, o.areaW - o.w - o.margin);
  const maxY = Math.max(o.margin, o.areaH - o.h - o.margin);
  return {
    x: Math.min(Math.max(o.x, o.margin), maxX),
    y: Math.min(Math.max(o.y, o.margin), maxY)
  };
}

function moveSelfView(x, y) {
  const at = selfViewPosition({
    x, y,
    w: localVideo.offsetWidth, h: localVideo.offsetHeight,
    areaW: callOverlay.clientWidth, areaH: callOverlay.clientHeight,
    margin: SELF_VIEW_MARGIN
  });
  if (!at) return;
  localVideo.style.left   = `${at.x}px`;
  localVideo.style.top    = `${at.y}px`;
  localVideo.style.right  = "auto";
  localVideo.style.bottom = "auto";
}

let selfViewDrag = null;   // { id, dx, dy, x0, y0, moved } while a finger or the mouse holds it
const SELF_VIEW_SLOP = 6;  // px a finger may wander and still be a tap

localVideo.addEventListener("pointerdown", (e) => {
  if (e.button !== 0 || callSwapped) return;   // big, it is not the one to drag or tap
  const box = localVideo.getBoundingClientRect();
  selfViewDrag = { id: e.pointerId, dx: e.clientX - box.left, dy: e.clientY - box.top,
                   x0: e.clientX, y0: e.clientY, moved: false };
  localVideo.setPointerCapture(e.pointerId);
  e.preventDefault();
});

localVideo.addEventListener("pointermove", (e) => {
  if (!selfViewDrag || e.pointerId !== selfViewDrag.id) return;
  if (!selfViewDrag.moved && Math.hypot(e.clientX - selfViewDrag.x0, e.clientY - selfViewDrag.y0) < SELF_VIEW_SLOP) return;
  selfViewDrag.moved = true;
  localVideo.classList.add("dragging");
  const area = callOverlay.getBoundingClientRect();
  moveSelfView(e.clientX - area.left - selfViewDrag.dx, e.clientY - area.top - selfViewDrag.dy);
});

/** Let go: a drag ends where it is; a tap — never moved past the slop, and
    not a cancelled press — swaps the two pictures (setCallSwapped). */
function endSelfViewDrag(e) {
  if (!selfViewDrag || e.pointerId !== selfViewDrag.id) return;
  const tapped = e.type === "pointerup" && !selfViewDrag.moved;
  selfViewDrag = null;
  localVideo.classList.remove("dragging");
  if (tapped) setCallSwapped(true);
}
localVideo.addEventListener("pointerup", endSelfViewDrag);
localVideo.addEventListener("pointercancel", endSelfViewDrag);
localVideo.addEventListener("lostpointercapture", endSelfViewDrag);

/* Never moved: CSS has it, and keeps it in its corner. Moved: hold it where it
   was put, as far as the new size allows. */
function keepSelfViewInside() {
  if (!localVideo.style.left) return;
  /* The call made small shows the self-view in its own corner (style.css);
     measured against the small call, this would lose the place it was put.
     Swapped, it fills the call: held to that size, it would come back in
     the top-left corner rather than where it was put. */
  if (callMini || callSwapped) return;
  moveSelfView(parseFloat(localVideo.style.left), parseFloat(localVideo.style.top));
}
/* ── Your own picture big ───────────────────
   Asked for: in a video call, a tap on your own small picture to see it big.
   It swaps the pictures' places, not their streams: theirs plays their sound,
   and moving their stream into the muted self-view would silence them. Theirs
   goes small where yours was, and a tap on it swaps back. Not in a voice call
   (no pictures) nor the small call (side by side already); a call that ends,
   or is made small, comes back the usual way round. */
let callSwapped = false;

function setCallSwapped(on) {
  if (on && (callMini || callOverlay.classList.contains("voice-only") || callOverlay.classList.contains("hidden") ||
             callOverlay.classList.contains("screen-big"))) return;
  callSwapped = on;
  callOverlay.classList.toggle("swapped", on);
  if (on) {
    /* Theirs small, with its own shape, where yours was put — or in its corner. */
    if (remoteVideo.videoWidth && remoteVideo.videoHeight) {
      remoteVideo.style.setProperty("--remote-video-aspect", `${remoteVideo.videoWidth} / ${remoteVideo.videoHeight}`);
    }
    for (const side of ["left", "top", "right", "bottom"]) remoteVideo.style[side] = localVideo.style[side];
  } else {
    for (const side of ["left", "top", "right", "bottom"]) remoteVideo.style[side] = "";
  }
}

remoteVideo.addEventListener("click", () => { if (callSwapped) setCallSwapped(false); });

/* Theirs small keeps its own shape — swapped, or beside a shared screen. */
remoteVideo.addEventListener("resize", () => {
  if (remoteVideo.videoWidth && remoteVideo.videoHeight) {
    remoteVideo.style.setProperty("--remote-video-aspect", `${remoteVideo.videoWidth} / ${remoteVideo.videoHeight}`);
  }
});

/* ── A shared screen, big ───────────────────
   Asked for: while a screen is shared, the screen big and both people
   small. Shared in a channel of its own, the camera goes on beside it: the
   screen fills the call, the other person goes small in the top corner, and
   your own picture stays small where it was. Theirs when they share — they
   say so (call-screen) — and yours when you do; theirs first if both. The
   two pictures are not swapped meanwhile. With an older page on the other
   side the screen takes the camera's place, as before, and nothing here
   changes. */
let peerSharing = false;         // the other side says it is sharing its screen
let peerScreenTrack = null;      // the picture in their screen channel
let sharedScreen = null;         // our own screen, while shared beside the camera

function showScreenBig() {
  const track = (peerSharing && peerScreenTrack) || sharedScreen;
  const big = Boolean(track);
  /* No longer big: theirs fills the call again, from wherever it was dragged. */
  if (!big && callOverlay.classList.contains("screen-big")) {
    for (const side of ["left", "top", "right", "bottom"]) remoteVideo.style[side] = "";
  }
  if (!big) screenVideo.srcObject = null;
  else if (screenVideo.srcObject?.getVideoTracks()[0] !== track) {
    screenVideo.srcObject = new MediaStream([track]);
    screenVideo.play().catch(() => {});
  }
  if (big && callSwapped) setCallSwapped(false);
  callOverlay.classList.toggle("screen-big", big);
  showScreenVolume(big && track === peerScreenTrack);    // their film only: yours is turned up or down where it plays
  layOutBeside();
}

/* ── Their small picture, movable too ───────
   Asked for: beside a shared screen, the other person's small picture moved
   by dragging, as your own is. Only while it is small there — a screen big,
   the call not made small — and kept inside the call as yours is. Where it
   was put lasts while the screen is big; after, theirs fills the call again,
   and the next share starts it in its corner. */
let theirDrag = null;    // { id, dx, dy } while a finger or the mouse holds it

function moveTheirView(x, y) {
  const at = selfViewPosition({
    x, y,
    w: remoteVideo.offsetWidth, h: remoteVideo.offsetHeight,
    areaW: callOverlay.clientWidth, areaH: callOverlay.clientHeight,
    margin: SELF_VIEW_MARGIN
  });
  if (!at) return;
  remoteVideo.style.left   = `${at.x}px`;
  remoteVideo.style.top    = `${at.y}px`;
  remoteVideo.style.right  = "auto";
  remoteVideo.style.bottom = "auto";
}

remoteVideo.addEventListener("pointerdown", (e) => {
  if (e.button !== 0 || callMini || !callOverlay.classList.contains("screen-big")) return;
  const box = remoteVideo.getBoundingClientRect();
  theirDrag = { id: e.pointerId, dx: e.clientX - box.left, dy: e.clientY - box.top };
  remoteVideo.setPointerCapture(e.pointerId);
  remoteVideo.classList.add("dragging");
  e.preventDefault();
});

remoteVideo.addEventListener("pointermove", (e) => {
  if (!theirDrag || e.pointerId !== theirDrag.id) return;
  const area = callOverlay.getBoundingClientRect();
  moveTheirView(e.clientX - area.left - theirDrag.dx, e.clientY - area.top - theirDrag.dy);
});

function endTheirDrag(e) {
  if (!theirDrag || e.pointerId !== theirDrag.id) return;
  theirDrag = null;
  remoteVideo.classList.remove("dragging");
}
remoteVideo.addEventListener("pointerup", endTheirDrag);
remoteVideo.addEventListener("pointercancel", endTheirDrag);
remoteVideo.addEventListener("lostpointercapture", endTheirDrag);

/* Moved, and the call or the picture changes size: held where it was put, as
   far as the new size allows. Only while it is small beside a screen. */
function keepTheirViewInside() {
  if (!remoteVideo.style.left || callMini || !callOverlay.classList.contains("screen-big")) return;
  moveTheirView(parseFloat(remoteVideo.style.left), parseFloat(remoteVideo.style.top));
}

if (window.ResizeObserver) {
  const selfViewSizes = new ResizeObserver(keepSelfViewInside);
  selfViewSizes.observe(callOverlay);
  selfViewSizes.observe(localVideo);
  const theirViewSizes = new ResizeObserver(keepTheirViewInside);
  theirViewSizes.observe(callOverlay);
  theirViewSizes.observe(remoteVideo);
}

/* ── The shared screen beside the pictures ──
   Reported: on a phone held sideways both small pictures lay over the shared
   screen's corners, while the space at its two sides stood empty. So where a
   screen leaves bars at its sides, it moves over just far enough to make them
   one column, and the two pictures stand in that, theirs above yours. The
   screen gives up a little of its size if the column needs it, never more
   than SCREEN_KEEPS allows; with bars above and below instead (a phone held
   upright) or no room, it is as it was: the screen in the middle, the
   pictures in their corners.

   A sideways drag on the screen puts the column on the other side. Both
   pictures can still be dragged anywhere, and stay there until the screen is
   moved. Where yours was before is kept, and given back afterwards. */
const BESIDE_MIN   = 78;     // px: the narrowest a small picture gets (style.css has the same)
const BESIDE_MAX   = 156;
const BESIDE_GAP   = 8;
const SCREEN_KEEPS = 0.85;   // of the size it would have with the call to itself
const SCREEN_SLIDE = 40;     // px of sideways drag that changes the side

/** The screen's width, a small picture's width, and the screen's left edge
    with the pictures on either side of it — or null when there is no room. */
function besidePlan(o) {
  if (!(o.areaW > 0 && o.areaH > 0 && o.videoW > 0 && o.videoH > 0)) return null;
  const alone = o.areaH * o.videoW / o.videoH;
  if (alone >= o.areaW) return null;                      // the bars are above and below
  const room = o.areaW - o.safeL - o.safeR;
  const width = Math.min(alone, room - BESIDE_MIN - 2 * BESIDE_GAP);
  if (width < alone * SCREEN_KEEPS) return null;
  const tile = Math.min(BESIDE_MAX, room - width - 2 * BESIDE_GAP);
  const column = tile + 2 * BESIDE_GAP;
  const middle = (o.areaW - width) / 2;
  return {
    width, tile,
    picturesRight: Math.min(middle, o.areaW - o.safeR - column - width),
    picturesLeft:  Math.max(middle, o.safeL + column)
  };
}

let beside = null;               // the plan in use, while the pictures stand beside the screen
let besideSide = "right";        // the side the pictures are on
let selfViewBefore = null;       // where your own picture was put before
let screenSlide = null;          // { id, x0, dx } while the screen is dragged

function clearPlace(video) {
  for (const side of ["left", "top", "right", "bottom"]) video.style[side] = "";
}

function layOutBeside() {
  const big = callOverlay.classList.contains("screen-big");
  if (big && (callMini || !callOverlay.clientWidth)) return;     // small or hidden: as it was when it comes back
  const root = getComputedStyle(document.documentElement);
  const plan = big && !callOverlay.classList.contains("voice-only") ? besidePlan({
    areaW: callOverlay.clientWidth, areaH: callOverlay.clientHeight,
    videoW: screenVideo.videoWidth, videoH: screenVideo.videoHeight,
    safeL: parseFloat(root.getPropertyValue("--safe-left")) || 0,
    safeR: parseFloat(root.getPropertyValue("--safe-right")) || 0
  }) : null;
  if (plan && !beside) {
    selfViewBefore = { left: localVideo.style.left, top: localVideo.style.top,
                       right: localVideo.style.right, bottom: localVideo.style.bottom };
    clearPlace(localVideo);
    clearPlace(remoteVideo);
  } else if (!plan && beside) {
    Object.assign(localVideo.style, selfViewBefore);
    selfViewBefore = null;
    screenSlide = null;
    callOverlay.classList.remove("screen-sliding");
  }
  beside = plan;
  callOverlay.classList.toggle("beside", Boolean(plan));
  callOverlay.classList.toggle("beside-left", Boolean(plan) && besideSide === "left");
  if (!plan) { keepSelfViewInside(); return; }
  const at = besideSide === "left" ? plan.picturesLeft : plan.picturesRight;
  callOverlay.style.setProperty("--beside-screen-w", `${plan.width}px`);
  callOverlay.style.setProperty("--beside-screen-x", `${at + (screenSlide ? screenSlide.dx : 0)}px`);
  callOverlay.style.setProperty("--beside-tile", `${plan.tile}px`);
}

screenVideo.addEventListener("resize", layOutBeside);     // its shape is known, or has changed

screenVideo.addEventListener("pointerdown", (e) => {
  if (e.button !== 0 || !beside || callMini || screenSlide) return;
  if (window.visualViewport && window.visualViewport.scale > 1.01) return;   // zoomed in: the finger looks round
  screenSlide = { id: e.pointerId, x0: e.clientX, dx: 0 };
  screenVideo.setPointerCapture(e.pointerId);
});

screenVideo.addEventListener("pointermove", (e) => {
  if (!screenSlide || e.pointerId !== screenSlide.id) return;
  const dx = e.clientX - screenSlide.x0;
  if (!screenSlide.dx && Math.abs(dx) < SELF_VIEW_SLOP) return;
  /* It follows the finger as far as it can go; the pull alone picks the side. */
  const at = besideSide === "left" ? beside.picturesLeft : beside.picturesRight;
  screenSlide.dx = Math.min(Math.max(dx, beside.picturesRight - at), beside.picturesLeft - at);
  callOverlay.classList.add("screen-sliding");
  layOutBeside();
});

function endScreenSlide(e) {
  if (!screenSlide || e.pointerId !== screenSlide.id) return;
  const pulled = e.type === "pointerup" ? e.clientX - screenSlide.x0 : 0;
  screenSlide = null;
  callOverlay.classList.remove("screen-sliding");
  if (Math.abs(pulled) >= SCREEN_SLIDE) {
    besideSide = pulled > 0 ? "left" : "right";           // the screen to the right leaves the left free
    clearPlace(localVideo);
    clearPlace(remoteVideo);
  }
  layOutBeside();
}
screenVideo.addEventListener("pointerup", endScreenSlide);
screenVideo.addEventListener("pointercancel", endScreenSlide);
screenVideo.addEventListener("lostpointercapture", endScreenSlide);

if (window.ResizeObserver) new ResizeObserver(layOutBeside).observe(callOverlay);

const makeSharedVerificationCode = DC.makeSharedVerificationCode;
const normalizeVerifyCode        = DC.normalizeVerifyCode;

/* Each state changes three things together — colour (the class), glyph and
   label — so none of them has to carry the meaning alone: colour is no use to
   someone who cannot tell amber from green, and a tick drawn in amber would
   say "checked" about a chat nobody has checked. */
const SHIELD_LOOK = {
  idle: { icon: "shield",             label: () => t("verifyKeys") },
  warn: { icon: "shield-exclamation", label: () => t("verifyWarn") },
  ok:   { icon: "shield-check",       label: () => t(e2eSecureMode ? "verifyAuto" : "verifyOk") }
};

/** Redraws the shield in the header. Amber is the case that matters: the link
    is up but unauthenticated — precisely where a man-in-the-middle would
    otherwise be invisible. This used to be a banner across the whole chat; the
    shield now does that job on its own, so every change to the verification
    state has to come through here. */
function updateShield() {
  if (!keyVerifyDropdown || !keyVerifyBtn || !keyVerifyIcon) return;
  const state = G.shieldState({ ready: e2eReady, secure: e2eSecureMode, verified: e2eVerified });
  if (state === "ok") chatWasGreen = true;     // what waits for the link goes only over a checked one
  for (const name of Object.keys(SHIELD_LOOK)) {
    keyVerifyDropdown.classList.toggle(`verify-${name}`, name === state);
  }
  const look  = SHIELD_LOOK[state];
  const label = look.label();
  keyVerifyIcon.className = `ti ti-${look.icon}`;
  keyVerifyBtn.title = label;
  keyVerifyBtn.setAttribute("aria-label", label);
  /* The panel's first line says in a sentence what the shield says in a
     colour, so the two are redrawn together and cannot disagree. */
  renderShieldFacts();
  drawWhereBtn();                              // the owner's question waits for green
}

/* What the chat is encrypted with. Written out rather than read from the keys,
   which do not expose it in a form worth showing — so test/client-source.test.js
   checks these words against the calls that actually do the work. The second
   half names how the key was agreed: ECDH for most rooms, SPAKE2 for a code one. */
const MESSAGE_CIPHER_ECDH   = "AES-256-GCM · ECDH P-256";
const MESSAGE_CIPHER_SPAKE2 = "AES-256-GCM · SPAKE2 P-256";
const CALL_CIPHER           = "DTLS-SRTP";

/** Fills in the facts under the verification code. Called whenever any of them
    can have changed: the shield's state, the route, or what the peer said. */
function renderShieldFacts() {
  if (!factWhoCanRead) return;
  const state = G.shieldState({ ready: e2eReady, secure: e2eSecureMode, verified: e2eVerified });
  const live  = state !== "idle";

  /* "Only the two of you" is a claim about there being no middleman, and it is
     only true once that has been checked. An unverified chat is encrypted to
     whoever is on the other end of the key exchange — which is the peer, unless
     someone got in between. So the amber sentence says that instead. */
  factWhoCanRead.textContent = t({ idle: "factReadIdle", warn: "factReadWarn", ok: "factReadOk" }[state]);
  factWhoCanRead.className   = `fact-read ${state}`;

  factCipherValue.textContent = live ? (keyAgreement === "SPAKE2" ? MESSAGE_CIPHER_SPAKE2 : MESSAGE_CIPHER_ECDH) : "—";
  factCallsValue.textContent  = live ? CALL_CIPHER : "—";

  const path = _lastPath;
  factPathValue.textContent = path
    ? t({ direct: "pathDirect", local: "pathLocal", relayed: "pathRelayed" }[path.kind])
    : "—";
  relayRow.classList.toggle("hidden", !relayAvailable);
  relayToggle.checked = ICE_CONFIG.iceTransportPolicy === "relay";

  /* An address the browser will not give is said to be hidden. A dash means
     there is nothing to show yet, or that a relay stands in for the devices.
     Only a real address is set in the fixed-width face — words in it read as
     if they were one. */
  const showAddress = (el, value) => {
    el.textContent = _lastAddresses ? (value || t("factHidden")) : "—";
    el.classList.toggle("mono",  Boolean(_lastAddresses && value));
    el.classList.toggle("quiet", Boolean(_lastAddresses && !value));
  };
  showAddress(factYourIpValue, _lastAddresses && _lastAddresses.local);
  showAddress(factPeerIpValue, _lastAddresses && _lastAddresses.remote);

  factYourDeviceValue.textContent = DCS.deviceLabel(MY_DEVICE) || t("factUnknown");
  factPeerDeviceValue.textContent = live ? (DCS.deviceLabel(peerDevice) || t("factUnknown")) : "—";
}

function updateKeyVerifyUi() {
  updateShield();
  if (!keyVerifyCode || !keyVerifyInput || !keyVerifyStatus) return;

  /* A code room (SPAKE2) verifies from the shared word and produces no
     comparison code, so the code box and the "compare the code" hint would sit
     empty and misleading. Show them only when there is a code to compare — the
     ECDH paths, whether verified by hand or by the invite link. */
  const hasCode = Boolean(e2eVerifyCode);
  keyVerifyCode.classList.toggle("hidden", !hasCode);
  if (keyVerifyHint) keyVerifyHint.classList.toggle("hidden", !hasCode);
  keyVerifyCode.textContent = e2eVerifyCode || "----";
  if (!e2eVerifyCode) keyVerifyInput.value = "";

  if (e2eSecureMode) {
    /* Authenticated by the invite-link secret or the shared word — nothing for
       the user to compare. */
    keyVerifyInput.classList.add("hidden");
    keyVerifyStatus.textContent = t("verifyAuto");
  } else {
    keyVerifyInput.classList.remove("hidden");
    keyVerifyStatus.textContent = e2eVerified ? t("verifyMatch") : t("verifyPending");
  }
  keyVerifyStatus.classList.toggle("ok", e2eVerified || e2eSecureMode);
  keyVerifyStatus.classList.toggle("bad", false);
}

if (keyVerifyInput) {
  keyVerifyInput.addEventListener("input", () => {
    const typed = normalizeVerifyCode(keyVerifyInput.value);
    const expected = normalizeVerifyCode(e2eVerifyCode);
    e2eVerified = Boolean(expected && typed && typed === expected);
    keyVerifyStatus.textContent = e2eVerified
      ? t("verifyMatch")
      : (typed ? t("verifyMismatch") : t("verifyPending"));
    keyVerifyStatus.classList.toggle("ok", e2eVerified);
    keyVerifyStatus.classList.toggle("bad", Boolean(typed && !e2eVerified));
    updateShield();
    maybeOfferSave();     // checked by hand: now they can be saved
  });
}

/* Draw the shield and its panel once at load, so neither is ever blank — the
   markup alone has an empty sentence and no state. Placed here because
   everything they read is declared above this line. */
updateShield();

function ensureOutgoingCallTransceivers(withVideo) {
  if (!callPc) return;
  const hasAudio = callPc.getTransceivers().some(t => t.receiver?.track?.kind === "audio" && !t.stopped);
  const hasVideo = callPc.getTransceivers().some(t => t.receiver?.track?.kind === "video" && !t.stopped);
  if (!hasAudio) callPc.addTransceiver("audio", { direction: "sendrecv" });
  /* The camera's channel. In a voice call it is kept in its place unused —
     nothing sent on it, nothing asked for — so the screen's below are the
     second of their kind in every call, which is how both sides find them. */
  if (!hasVideo) callPc.addTransceiver("video", { direction: withVideo ? "sendrecv" : "inactive" });
  /* And, after the voice and the picture, channels for a shared screen: its
     sound, and its picture. In a voice call too — asked for: music played
     from a tab, both sides hearing it well and seeing the song. */
  if (!screenSoundTransceiver(callPc)) callPc.addTransceiver("audio", { direction: "sendrecv" });
  if (!screenVideoTransceiver(callPc)) callPc.addTransceiver("video", { direction: "sendrecv" });
}

/* ── The screen's sound, a channel of its own ──
   Reported: with a film and the voice mixed into one track, the voice came
   out altered and the two were hard to tell apart — and on the other side the
   voice's leveller evened out the film along with the voice, undoing its dip.
   So a video call carries a second sound channel, for a shared screen's
   sound: the voice goes out in its own, exactly as in any call, and the film
   in this one, turned down while the sharer talks (see mixScreenSound). The
   other side plays it apart from the voice, as it came.

   It is made with the call, voice or video — the caller offers it, the
   answerer takes it both ways — so starting to share is only a track put
   into it, with nothing to agree again. It is the second sound channel on both sides, in the order
   the caller made them. A side on an older page has none to offer, or answers
   without sending on it; then the film is mixed in with the voice, as before.

   The screen's picture has a channel of its own the same way, the second
   picture channel — asked for: the shared screen big and both people small,
   so the camera goes on beside the screen rather than giving it its place
   (see "A shared screen, big"). Agreed by a page one version back, the
   sound channel may be there without it; then the screen takes the
   camera's place, as before.                                              */
function screenChannel(pc, kind) {
  if (!pc || typeof pc.getTransceivers !== "function") return null;
  return pc.getTransceivers().filter(t => t.receiver?.track?.kind === kind)[1] || null;
}
function screenSoundTransceiver(pc) { return screenChannel(pc, "audio"); }
function screenVideoTransceiver(pc) { return screenChannel(pc, "video"); }

/** A screen channel's own sender — only where both sides have agreed it. */
function agreedSender(channel) {
  return channel && !channel.stopped && channel.currentDirection === "sendrecv" ? channel.sender : null;
}
function screenSoundSender(pc) { return agreedSender(screenSoundTransceiver(pc)); }
function screenVideoSender(pc) { return agreedSender(screenVideoTransceiver(pc)); }

/** The answering side takes the channels both ways, so its own share can use them too. */
function acceptScreenChannels() {
  for (const channel of [screenSoundTransceiver(callPc), screenVideoTransceiver(callPc)]) {
    if (channel && !channel.stopped) channel.direction = "sendrecv";
  }
}

/* The other side's screen sound, played on its own — not through the voice's
   leveller, and already dipped on the sharing side. */
let screenSoundOut = null;

function playScreenSound(track) {
  if (!screenSoundOut) screenSoundOut = document.createElement("audio");
  screenSoundOut.volume = screenVolumeLevel();   // as loud as it was last set here
  screenSoundOut.srcObject = new MediaStream([track]);
  track.onunmute = playScreenSoundOut;      // the other side began sharing its sound
  playScreenSoundOut();
}

function playScreenSoundOut() {
  if (!screenSoundOut || !screenSoundOut.srcObject) return;
  screenSoundOut.play().catch(err => {
    if (err && err.name === "NotAllowedError" && inCall) callTapToHear.classList.remove("hidden");
  });
}

function stopScreenSoundOut() {
  if (!screenSoundOut) return;
  screenSoundOut.srcObject = null;
}

/* ── The film's volume ──────────────────────
   Asked for: the other side's shared film louder or quieter on this device.
   On an Android phone the volume buttons set the call's volume while the
   microphone is open — the browser's choice, which a page cannot change. The
   film has a channel of its own (above), so a slider turns it up or down
   here alone, the voice left as it is. Shown while they share, upright on
   the left edge; it fades with the call's buttons while watching and comes
   back with them. Kept on this device for the next time. Not offered where a
   page cannot set a sound's volume at all — an iPhone, whose own buttons
   do it. Music shared in a voice call comes the same way, and its card has a
   slider of its own for it: the two are one setting.                       */
const SCREEN_VOLUME_KEY = "screenVolume";
const SCREEN_VOLUME_SETTABLE = (() => {
  try { const probe = document.createElement("audio"); probe.volume = 0.5; return probe.volume === 0.5; }
  catch (_) { return false; }
})();

function screenVolumeLevel() {
  const value = Number(screenVolumeRange.value);
  return Number.isFinite(value) ? Math.min(1, Math.max(0, value / 100)) : 1;
}

function showScreenVolume(on) {
  screenVolume.classList.toggle("hidden", !(on && SCREEN_VOLUME_SETTABLE));
}

const SCREEN_VOLUME_RANGES = [screenVolumeRange, musicVolumeRange];   // the film's, and music's in a voice call

try {
  const kept = localStorage.getItem(SCREEN_VOLUME_KEY);
  if (kept !== null && Number.isFinite(Number(kept))) {
    for (const range of SCREEN_VOLUME_RANGES) range.value = String(Math.min(100, Math.max(0, Number(kept))));
  }
} catch (_) { /* nothing kept: as it came */ }

for (const range of SCREEN_VOLUME_RANGES) {
  range.addEventListener("input", () => {
    for (const other of SCREEN_VOLUME_RANGES) other.value = range.value;
    if (screenSoundOut) screenSoundOut.volume = screenVolumeLevel();
    try { localStorage.setItem(SCREEN_VOLUME_KEY, range.value); } catch (_) { /* for this time only */ }
  });
}

/* ── Music in a call ────────────────────────
   Asked for: while talking in a voice call, music from a tab — found on
   YouTube or Spotify — heard well on both sides. The tab's picture was shown
   big at first; then asked: not needed, a card is enough. So in a voice call
   a tab shared with its sound is music: its sound alone goes, in the screen
   sound's own channel — in stereo, dipped while either person talks — and
   its picture is not sent at all. A browser shares a tab's sound only with
   its picture, so the picture is kept, made small and slow (MUSIC_PICTURE),
   and goes nowhere. Each side shows a small card: theirs says music is
   playing, with how loud it plays here (the film's volume, one setting);
   ours says it is being shared. A page cannot read a song's name from
   another tab, so the card does not say it. Shared without its sound, a tab
   or a screen still shows big.

   Then asked for in a video call too: there, the share button still shows
   a tab big, and the music button (♪) shares a tab as music — its sound
   alone, the camera going on as it was. One shared at a time.           */
const MUSIC_PICTURE = { width: { max: 320 }, height: { max: 180 }, frameRate: { max: 1 } };
let peerMusic = false;           // the other side says it is sharing music
let sharedMusic = null;          // our share's picture, kept but not sent, while we share music

function showMusicCard() {
  const mine = Boolean(sharedMusic);
  musicCard.classList.toggle("hidden", !(inCall && (mine || peerMusic)));
  musicCard.classList.toggle("mine", mine && !peerMusic);   // theirs first, if both
  musicCard.classList.toggle("no-volume", !SCREEN_VOLUME_SETTABLE);
}

function stopLocalCallMedia() {
  if (localStream) {
    localStream.getTracks().forEach(tr => tr.stop());
    localStream = null;
  }
  if (callPc) {
    callPc.getSenders().forEach(sender => {
      if (sender.track && (sender.track.kind === "audio" || sender.track.kind === "video")) {
        try { callPc.removeTrack(sender); } catch (_) {}
      }
    });
  }
  localVideo.srcObject = null;
  localVideo.onloadedmetadata = null;
  localVideo.style.removeProperty("--local-video-aspect");
}

async function attachCallTrack(track, stream) {
  if (!callPc) return;
  const kept = [screenSoundTransceiver(callPc), screenVideoTransceiver(callPc)];   // for a shared screen
  const reusable = callPc.getTransceivers().find(transceiver =>
    !kept.includes(transceiver) &&
    transceiver.receiver?.track?.kind === track.kind &&
    !transceiver.sender?.track &&
    !transceiver.stopped
  );

  if (reusable) {
    reusable.direction = "sendrecv";
    await reusable.sender.replaceTrack(track);
    return;
  }

  callPc.addTrack(track, stream);
}

async function drainCallIceQueue() {
  if (!callPc || !callPc.remoteDescription || !callPc.remoteDescription.type) return;
  while (callIceQueue.length) {
    try { await callPc.addIceCandidate(new RTCIceCandidate(callIceQueue.shift())); }
    catch (e) { console.warn("queued call-ice add failed:", e); }
  }
}

/** A call that could not be set up: no camera, a refused permission, a
    description the browser would not take.

    Ended here every time — the call may have been hung up while the camera was
    still opening, and ending it again is what turns that camera back off. The
    other side is told only if the call was still on; if it was not, whoever
    ended it already told them. It used to end quietly on every path, and the
    other side sat on a dark "Connecting…" screen until someone pressed End. */
function callSetupFailed(where, err) {
  const stillOn = inCall;
  endCall(stillOn);
  if (!stillOn) return;
  console.error(`${where}:`, err);
  appendSys(I18N[LANG].sysCallFailed(err?.message || String(err)));
}

async function handleCallAnswer(data) {
  if (!callPc || !inCall) return;
  try {
    await callPc.setRemoteDescription(new RTCSessionDescription(data.answer));
  } catch (e) {
    callSetupFailed("Call answer rejected", e);
    return;
  }
  await drainCallIceQueue();
  appendSys(t("sysCallSecure"));
  if (remoteVideo._pendingPlay) {
    remoteVideo._pendingPlay = false;
    playRemoteCallMedia();
  }
}

async function handleCallIce(candidate) {
  if (!candidate) return;
  if (callPc && callPc.remoteDescription && callPc.remoteDescription.type) {
    try { await callPc.addIceCandidate(new RTCIceCandidate(candidate)); }
    catch (e) {
      /* During a fresh route (call-restart) a candidate for it can arrive
         before the description it belongs to — the two travel separately.
         Kept, and tried again once that description is in; one that still
         does not fit is dropped then. */
      callIceQueue.push(candidate);
    }
  } else {
    callIceQueue.push(candidate);
  }
}

/* ── A call whose link drops ────────────────
   Reported, asking for steadier connections: a call whose link failed —
   Wi-Fi to mobile data mid-call, a moment without signal — simply ended,
   while the chat beside it tried again. Now the call tries too
   (G.callRecovery): the side that placed it asks for a fresh route — an ICE
   restart, over the chat's encrypted channel, on the same connection, so the
   camera and microphone carry on — after a few seconds down, and again now
   and then. Only that side asks, so two offers never cross. The call says
   "Reconnecting…" meanwhile, and both sides give up and say so once it has
   been down for a minute (half a minute was too short for a lift or a
   tunnel).                                                               */
let callOfferer      = false;          // this side placed the call
let callDownSince    = 0;
let callRestartAt    = 0;
let callRestarts     = 0;
let callRecoverTimer = null;

function watchCallLink() {
  const state = callPc?.connectionState;
  if (state === "connected") { stopCallRecovery(); return; }
  if (state !== "disconnected" && state !== "failed") return;
  if (!callDownSince) callDownSince = Date.now();
  if (!callRecoverTimer) callRecoverTimer = setInterval(stepCallRecovery, 1000);
}

function stepCallRecovery() {
  if (!inCall || !callPc) { stopCallRecovery(); return; }
  const now = Date.now();
  const action = G.callRecovery({
    state: callPc.connectionState, offerer: callOfferer,
    downFor: now - callDownSince, sinceRestart: now - callRestartAt, restarts: callRestarts
  });
  if (action === "none") { stopCallRecovery(); return; }
  if (action === "give-up") {
    stopCallRecovery();
    endCall(true);
    appendSys(t("callLinkLost"));
    return;
  }
  /* The ask travels on the chat's channel; with that down too, wait for it. */
  if (action === "restart" && dcReady()) {
    callRestartAt = now;
    callRestarts++;
    restartCallRoute();
  }
}

function stopCallRecovery() {
  clearInterval(callRecoverTimer);
  callRecoverTimer = null;
  callDownSince = callRestartAt = callRestarts = 0;
}

async function restartCallRoute() {
  const pc = callPc;
  try {
    const offer = await pc.createOffer({ iceRestart: true });
    if (callPc !== pc) return;
    await setCallLocalDescription(offer);
    dcSendCallSignal({ type: "call-restart", offer: pc.localDescription });
  } catch (err) {
    console.error("Could not ask for a fresh route for the call:", err);
  }
}

/** The other side asking for a fresh route: answered on the same connection. */
async function handleCallRestart(data) {
  if (!inCall || !callPc || !data?.offer) return;
  const pc = callPc;
  try {
    await pc.setRemoteDescription(new RTCSessionDescription(data.offer));
    await drainCallIceQueue();
    const answer = await pc.createAnswer();
    if (callPc !== pc) return;
    await setCallLocalDescription(answer);
    dcSendCallSignal({ type: "call-restart-answer", answer: pc.localDescription });
  } catch (err) {
    console.error("Could not answer the call's fresh route:", err);
  }
}

async function handleCallRestartAnswer(data) {
  if (!inCall || !callPc || !data?.answer || callPc.signalingState !== "have-local-offer") return;
  try {
    await callPc.setRemoteDescription(new RTCSessionDescription(data.answer));
    await drainCallIceQueue();
  } catch (err) {
    console.error("Could not take the call's fresh route:", err);
  }
}

/* ── The phone's network changed ────────────
   Asked for: a call that freezes for about 8 seconds when the phone leaves
   Wi-Fi for mobile data. The browser first has to notice that nothing
   arrives (about 5 s), and the call then waited 3 s more before asking for a
   fresh route. But the phone says at once that its network changed
   (navigator.connection "change"; "online" where that is missing). Then the
   fresh routes are asked for straight away: the chat's (the host restarts,
   the guest asks it through the server) and the call's (the side that placed
   it restarts; the other side tells it, call-net-changed). A restart on a
   link that was still fine costs a moment's messages and changes nothing.
   Events come in bursts as a network goes and another comes: one second's
   quiet is waited for. An older page on the other side ignores the message
   and finds its own way back, as before.                                  */
const NET_SETTLE_MS = 1000;
let netChangeTimer = null;

function noteNetworkChanged() {
  if (!currentSession || !pc) return;
  clearTimeout(netChangeTimer);
  netChangeTimer = setTimeout(routesAfterNetworkChange, NET_SETTLE_MS);
}

function routesAfterNetworkChange() {
  netChangeTimer = null;
  if (chatOver()) return;
  const now = Date.now();
  if (serverPathOpen() && now - chatRepairAt >= 3000) {
    chatRepairAt = now;
    chatRepairs++;
    if (isHost) handleFullRenegotiation();
    else wsSend({ type: "repair-request", sessionId: currentSession.sessionId });
  }
  /* The call's ask goes on the chat's channel: sent now, it waits there and
     arrives as soon as the chat's own fresh route is up. */
  if (inCall && callPc && dcReady()) restartCallNow(true);
}

/** A fresh route for the call now: this side's own, where it placed the
    call; otherwise the side that did is told to ask (heard = false when it
    is that side telling us, so it is never sent back). */
function restartCallNow(here) {
  if (!inCall || !callPc) return;
  if (!callOfferer) {
    if (here) dcSendCallSignal({ type: "call-net-changed" }).catch(() => {});
    return;
  }
  const now = Date.now();
  if (callRestartAt && now - callRestartAt < 3000) return;   // one just went
  callRestartAt = now;
  callRestarts++;
  restartCallRoute();
}

if (navigator.connection && typeof navigator.connection.addEventListener === "function") {
  navigator.connection.addEventListener("change", () => { noteNetworkChanged(); keepCameraCap(); });
}
window.addEventListener("online", noteNetworkChanged);

async function initiateCallOffer(peerWantsVideo) {
  if (!pc || !currentSession) return;
  /* Reached only by the peer answering a call we placed, which is what set
     inCall in requestCall(). Without this check a peer could send call-accept
     out of the blue and attachCallMedia() below would open the camera and
     microphone with nothing on screen having asked. Mirrors the guard in
     handleIncomingCallOffer — both doors reach the same getUserMedia. */
  if (!G.mayCaptureForCall(inCall)) {
    console.warn("Ignoring unsolicited call-accept — no call was placed");
    dcSendCallSignal({ type: "call-reject" });
    return;
  }
  stopRinging();                       // answered
  const withVideo = consentedVideo(peerWantsVideo);
  showCallOverlay(withVideo ? t("videoConnecting") : t("voiceConnecting"), withVideo);
  try {
    createCallPeerConnection();
    callOfferer = true;                 // this side asks for a fresh route if the link drops
    ensureOutgoingCallTransceivers(withVideo);
    await attachCallMedia(withVideo);
    preferCallVideoCodecs();
    const offer = await callPc.createOffer();
    await setCallLocalDescription(offer);
    // Send offer immediately — trickle ICE candidates will follow via call-ice messages
    dcSendCallSignal({
      type: "call-offer",
      offer: callPc.localDescription,
      withVideo
    });
  } catch (e) {
    callSetupFailed("Call offer error", e);
  }
}

async function handleIncomingCallOffer(data) {
  if (!pc || !currentSession) return;
  /* An offer is only legitimate after call-request → the user pressing accept,
     which is what sets inCall. Without this check a peer could skip straight to
     call-offer and attachCallMedia() would open the camera and microphone with
     no prompt shown. (handleTextMessage only lets call signaling through when
     it came out of the encrypted envelope, so the sender is always the peer.) */
  if (!G.mayCaptureForCall(inCall)) {
    console.warn("Ignoring unsolicited call offer — no call was accepted");
    dcSendCallSignal({ type: "call-reject" });
    return;
  }
  const withVideo = consentedVideo(data.withVideo);
  showCallOverlay(t("connecting"), withVideo);
  try {
    createCallPeerConnection();
    callOfferer = false;                // the other side asks; this one answers
    // setRemoteDescription fires ontrack immediately, before the local media is
    // attached below, so the stream is stored and played once we are ready
    await callPc.setRemoteDescription(new RTCSessionDescription(data.offer));
    await drainCallIceQueue();
    await attachCallMedia(withVideo);
    acceptScreenChannels();
    preferCallVideoCodecs();
    const answer = await callPc.createAnswer();
    await setCallLocalDescription(answer);
    // Send answer immediately — trickle ICE candidates follow via call-ice messages
    dcSendCallSignal({
      type: "call-answer",
      answer: callPc.localDescription
    });
    appendSys(t("sysCallSecure"));
    // If ontrack already fired and stored a stream, play it now
    if (remoteVideo._pendingPlay) {
      remoteVideo._pendingPlay = false;
      playRemoteCallMedia();
    }
  } catch (e) {
    callSetupFailed("Call answer error", e);
  }
}

function stopCallMedia(clearOverlay = true) {
  stopLocalCallMedia();
  stopLevellingVoice();
  stopScreenSoundOut();
  remoteVideo.srcObject = null;
  isMuted = false;
  isCamOff = false;
  localVideo.classList.remove("cam-off");
  toggleMuteBtn.replaceChildren(tablerIcon("microphone"));
  toggleCamBtn.replaceChildren(tablerIcon("camera"));
  flipCamBtn.classList.add("hidden");
  speakerBtn.classList.add("hidden");
  sharingScreen = false;                    // the screen's track went with the rest
  if (screenMix) { screenMix.close(); screenMix = null; }   // and its sound, which was never in localStream
  if (sharedScreen) { sharedScreen.onended = null; sharedScreen.stop(); sharedScreen = null; }   // nor a screen beside the camera
  if (sharedMusic) { sharedMusic.onended = null; sharedMusic.stop(); sharedMusic = null; }      // nor music's picture
  peerSharing = false;
  peerScreenTrack = null;
  peerMusic = false;
  showScreenBig();
  showMusicCard();
  updateShareBtn();
  audioInputsSeen = null;                   // the next call notes its own
  watchCallStats(false);
  cameraFacing = "user";
  showCameraFacing();
  if (clearOverlay) {
    callOverlay.classList.add("hidden");
    callOverlay.classList.remove("voice-only");
    remoteVideo.classList.remove("hidden");
    localVideo.classList.remove("hidden");
    stopCallChrome();
    resetCallMini();
  }
}

function showCallOverlay(statusText, withVideo) {
  callStatusLabel.textContent = statusText;
  callOverlay.classList.remove("hidden");
  callOverlay.classList.toggle("voice-only", !withVideo);
  // Show the peer name in voice-only avatar
  const nameEl = document.getElementById("voiceCallPeerName");
  if (nameEl) nameEl.textContent = roomTitle(currentSession?.sessionId || "");
  if (withVideo) {
    remoteVideo.classList.remove("hidden");
    localVideo.classList.remove("hidden");
  } else {
    remoteVideo.classList.remove("hidden");
    localVideo.classList.add("hidden");
  }
  showCallChrome();
}

/* ── The call's controls step aside ─────────
   Reported: during a call the "connected" label and the buttons stayed on
   screen for good, and a shared screen was hard to see behind them. Once the
   call is connected and nothing has been touched for a few seconds, the
   status, the figures and the buttons fade (G.callChromeMayHide); on a
   computer the pointer goes too. Any tap, click, key or movement over the
   call brings them back.

   The tap that brings them back does only that: for a moment after, the
   buttons take no taps, so a tap on the empty screen cannot land on a button
   that was invisible when the finger came down. The self-view and the "away"
   note are not part of it — they stay.                                      */
const CALL_CHROME_IDLE_MS = 4000;
const callControls = callOverlay.querySelector(".call-controls");
let callChromeTimer = null;

function showCallChrome() {
  const wasHidden = callOverlay.classList.contains("chrome-hidden");
  callOverlay.classList.remove("chrome-hidden");
  if (wasHidden) {
    callOverlay.classList.add("chrome-waking");
    setTimeout(() => callOverlay.classList.remove("chrome-waking"), 350);
  }
  clearTimeout(callChromeTimer);
  callChromeTimer = setTimeout(hideCallChrome, CALL_CHROME_IDLE_MS);
}

function hideCallChrome() {
  callChromeTimer = null;
  if (callOverlay.classList.contains("hidden")) return;     // no call on screen
  if (callMini) return;                                     // the small call has no controls to fade
  const mayHide = G.callChromeMayHide({
    inCall,
    connected: callPc?.connectionState === "connected",
    /* a voice call has nothing behind them, unless a screen is shared big in it */
    video: !callOverlay.classList.contains("voice-only") || callOverlay.classList.contains("screen-big"),
    /* :hover sticks after a tap on a phone; only a real pointer counts */
    pointerOnControls: window.matchMedia?.("(hover: hover)").matches === true &&
                       (callControls.matches(":hover") || screenVolume.matches(":hover")),
    keyboardInControls: Boolean(callControls.querySelector(":focus-visible") || screenVolume.querySelector(":focus-visible"))
  });
  /* Not yet — still connecting, say: look again later rather than never. */
  if (!mayHide) { callChromeTimer = setTimeout(hideCallChrome, CALL_CHROME_IDLE_MS); return; }
  callOverlay.classList.add("chrome-hidden");
}

function stopCallChrome() {
  clearTimeout(callChromeTimer);
  callChromeTimer = null;
  callOverlay.classList.remove("chrome-hidden", "chrome-waking");
}

for (const type of ["pointermove", "pointerdown", "focusin"]) {
  callOverlay.addEventListener(type, () => { if (!callOverlay.classList.contains("hidden")) showCallChrome(); });
}
document.addEventListener("keydown", () => { if (!callOverlay.classList.contains("hidden")) showCallChrome(); });

/* ── The call made small, to use the chat ───
   A call covered the whole chat: nothing could be read, typed or sent, nor a
   file looked at, until it ended. The chat button among the call's controls
   makes it small — their picture and yours side by side in the corner under
   the header for a video call, a strip there for a voice call — with the chat usable
   underneath. A tap on it, or its expand button, brings the call back; its
   red button hangs up. The picture and the sound go on throughout: the same
   elements, only smaller.

   While the call fills the screen, whatever arrives in the chat is counted on
   the chat button, and the controls come back to show it (noteCallChat).  */
const callChatBtn   = document.getElementById("callChatBtn");
const callChatCount = document.getElementById("callChatCount");
let callMini       = false;
let callChatUnread = 0;

function setCallMini(on) {
  if (on && callSwapped) setCallSwapped(false);   // side by side in the small call: the usual way round
  callMini = on;
  callOverlay.classList.toggle("mini", on);
  if (on) {
    stopCallChrome();                 // nothing fades in the small call
    callChatUnread = 0;               // the chat is in view: all of it seen
    drawCallChatCount();
  } else {
    showCallChrome();
  }
}

/** A call is on and fills the screen — not made small, not over. */
function callFillsScreen() {
  return !callOverlay.classList.contains("hidden") && !callMini;
}

/** The call is over: the next one starts full size, with nothing counted. */
function resetCallMini() {
  if (callSwapped) setCallSwapped(false);         // and the next call starts the usual way round
  callMini = false;
  callOverlay.classList.remove("mini");
  callChatUnread = 0;
  drawCallChatCount();
}

function drawCallChatCount() {
  callChatCount.textContent = callChatUnread > 9 ? "9+" : String(callChatUnread);
  callChatCount.classList.toggle("hidden", !callChatUnread);
}

/** Something arrived in the chat. While the call fills the screen, count it
    on the chat button — and bring the controls back, so the count is seen. */
function noteCallChat() {
  if (callMini || callOverlay.classList.contains("hidden")) return;
  callChatUnread++;
  drawCallChatCount();
  showCallChrome();
}

callChatBtn.onclick = () => setCallMini(true);
document.getElementById("callExpandBtn").onclick = () => setCallMini(false);
document.getElementById("callMiniEndBtn").onclick = () => endCall(true);
/* ── The small call can be moved ────────────
   Wherever it sat it covered a corner of the chat, and that corner might be
   the one being read. It can be dragged anywhere in the chat, by finger or
   mouse, and stays where it is put — for the rest of the call and the next,
   kept inside as the chat changes size (a keyboard opening, a phone turned
   on its side) — until moved again. Its two buttons are for pressing, not
   for dragging by. The same sum keeps it inside as keeps the self-view
   inside the call: selfViewPosition.

   A press that ends where it began is a tap, and brings the call back; one
   that moved does not. That is decided when the finger lifts, not by
   "click": a finger held for dragging is sent no click at all, so a tap on
   the small call did nothing on a phone. The call comes back under the
   finger, so for a moment its buttons take nothing — a click that does
   follow cannot press the one that is now there, End call perhaps.      */
const MINI_MARGIN = 8;
const MINI_DRAG_SLOP = 6;          // px a finger may wander and still be a tap
let miniDrag = null;               // { id, dx, dy, x0, y0, moved } while held
let miniAt   = null;               // where it was put, once moved

/** Puts the small call at (x, y) in the chat, or as near as fits. */
function placeMini(x, y) {
  const at = selfViewPosition({
    x, y,
    w: callOverlay.offsetWidth, h: callOverlay.offsetHeight,
    areaW: chatScreen.clientWidth, areaH: chatScreen.clientHeight,
    margin: MINI_MARGIN
  });
  if (!at) return;
  miniAt = at;
  callOverlay.style.setProperty("--mini-x", `${at.x}px`);
  callOverlay.style.setProperty("--mini-y", `${at.y}px`);
  callOverlay.classList.add("moved");
}

callOverlay.addEventListener("pointerdown", e => {
  if (!callMini || e.button !== 0 || e.target.closest(".call-mini-btn")) return;
  const box = callOverlay.getBoundingClientRect();
  miniDrag = { id: e.pointerId, dx: e.clientX - box.left, dy: e.clientY - box.top,
               x0: e.clientX, y0: e.clientY, moved: false };
  callOverlay.setPointerCapture(e.pointerId);
});

callOverlay.addEventListener("pointermove", e => {
  if (!miniDrag || e.pointerId !== miniDrag.id) return;
  if (!miniDrag.moved && Math.hypot(e.clientX - miniDrag.x0, e.clientY - miniDrag.y0) < MINI_DRAG_SLOP) return;
  miniDrag.moved = true;
  callOverlay.classList.add("dragging");
  const area = chatScreen.getBoundingClientRect();
  placeMini(e.clientX - area.left - miniDrag.dx, e.clientY - area.top - miniDrag.dy);
});

function endMiniDrag(e) {
  if (!miniDrag || e.pointerId !== miniDrag.id) return;
  const tapped = e.type === "pointerup" && !miniDrag.moved;     // not a cancelled press
  miniDrag = null;
  callOverlay.classList.remove("dragging");
  if (!tapped) return;
  setCallMini(false);
  callOverlay.classList.add("chrome-waking");
  setTimeout(() => callOverlay.classList.remove("chrome-waking"), 350);
}
callOverlay.addEventListener("pointerup", endMiniDrag);
callOverlay.addEventListener("pointercancel", endMiniDrag);
callOverlay.addEventListener("lostpointercapture", endMiniDrag);

/** Never moved: CSS has it, in its corner. Moved: held where it was put, as
    far as the chat's new size — or the call's, video or voice — allows. */
function keepMiniInside() {
  if (callMini && miniAt) placeMini(miniAt.x, miniAt.y);
}
if (window.ResizeObserver) {
  const miniSizes = new ResizeObserver(keepMiniInside);
  miniSizes.observe(chatScreen);
  miniSizes.observe(callOverlay);
}

function tablerIcon(name, size, color) {
  const icon = document.createElement("i");
  icon.className = `ti ti-${name}`;
  icon.setAttribute("aria-hidden", "true");
  if (size) icon.style.fontSize = `${size}px`;
  if (color) icon.style.color = color;
  return icon;
}

toggleMuteBtn.onclick = () => {
  if (!localStream) return;
  isMuted = !isMuted;
  localStream.getAudioTracks().forEach(t => t.enabled = !isMuted);
  toggleMuteBtn.replaceChildren(tablerIcon(isMuted ? "microphone-off" : "microphone"));
};

toggleCamBtn.onclick = () => {
  if (!localStream) return;
  isCamOff = !isCamOff;
  localStream.getVideoTracks().forEach(t => t.enabled = !isCamOff);
  toggleCamBtn.replaceChildren(tablerIcon(isCamOff ? "camera-off" : "camera"));
  localVideo.classList.toggle("cam-off", isCamOff);   // the small call shows no black square for you
};

/* ── Flipping the camera ─────────────────────
   Front to back and back again, mid-call. The other camera's track goes into
   the same sender (replaceTrack): no new call, nothing renegotiated, the other
   side just sees a different picture.

   - The camera in use is stopped before the other one is opened. Many phones
     run only one camera at a time and refuse the second while the first is
     open; and iOS stops the first itself, which watchCallTrack would take for
     the camera dying and start a restart in the middle of the flip. stop()
     fires no "ended", so stopping it here sets nothing off.
   - G.mayFlipCamera is asked before opening — a call that is on, with a camera
     already in it, nothing else changing it — and the call is checked again
     once the camera has opened, as at every other opening.
   - If the other camera will not open, the one that was in use is opened
     again, so a failed flip leaves the call as it was, not without a picture.
   - Only the front camera is mirrored (showCameraFacing). The back one shows
     the world, and text in it should read the right way round here too.     */
async function flipCamera() {
  const current = localStream?.getVideoTracks()[0];
  if (!G.mayFlipCamera({ inCall, hasVideo: Boolean(current), busy: restartingCallMedia, sharing: screenInCameraPlace() })) return;
  restartingCallMedia = true;               // shared with the restart after a lock: one change at a time
  flipCamBtn.disabled = true;
  const pc = callPc;
  const sender = pc?.getSenders().find(s => s.track === current);
  const was = cameraFacing;
  const next = was === "environment" ? "user" : "environment";
  current.stop();
  try {
    let opened, facing = next, flipFailed = false;
    try {
      opened = await navigator.mediaDevices.getUserMedia({ audio: false, video: { ...CALL_VIDEO, facingMode: { exact: next } } });
    } catch (err) {
      console.error("Could not open the other camera:", err);
      flipFailed = true;
      facing = was;
      opened = await navigator.mediaDevices.getUserMedia({ audio: false, video: { ...CALL_VIDEO, facingMode: was } });
    }
    /* Hung up, or another call begun, while the camera was opening: put it straight back. */
    if (!G.mayCaptureForCall(inCall) || callPc !== pc || !localStream) {
      opened.getTracks().forEach(track => track.stop());
      return;
    }
    const track = opened.getVideoTracks()[0];
    track.enabled = !isCamOff;              // camera off stays off
    watchCallTrack(track);
    track.onunmute = updateLocalVideoAspect;
    track.onended = () => localVideo.style.removeProperty("--local-video-aspect");
    if (sender) await sender.replaceTrack(track);
    else        await attachCallTrack(track, localStream);
    cameraFacing = facing;
    /* A fresh stream, not a track swapped into the one on screen — Safari may
       never draw a track added to a stream it is already showing. */
    localStream = new MediaStream([...localStream.getAudioTracks(), track]);
    localVideo.srcObject = localStream;
    localVideo.play().catch(() => {});
    showCameraFacing();
    if (flipFailed) showToast(t("cameraFlipFailed"), "warn");
  } catch (err) {
    /* Neither camera would open. The call goes on with sound, and coming back
       to the page tries the camera again (restartEndedCallMedia). */
    console.error("Could not reopen the camera after a failed flip:", err);
    showToast(t("callMediaRestartFailed"), "warn");
  } finally {
    restartingCallMedia = false;
    flipCamBtn.disabled = false;
  }
}

/** The self-view is mirrored for the front camera only — never the back
    camera, and never a shared screen. */
function showCameraFacing() {
  localVideo.classList.toggle("back-camera", cameraFacing === "environment");
  localVideo.classList.toggle("screen-share", screenInCameraPlace());
}

/** A shared screen has taken the camera's place — the way kept for a call
    with an older page. Not one beside the camera, nor music, whose picture
    goes nowhere: reported, sharing music in a video call left your own
    picture unmirrored, and it stayed so after the music stopped. */
function screenInCameraPlace() {
  return sharingScreen && !sharedScreen && !sharedMusic;
}

/** Shown only on a device with a camera on each side — see G.flipCameraOffered.
    The answer is read after the device list arrives, so a call that ended in
    the meantime is not given the button back. */
async function updateFlipCamBtn() {
  let cameras = 0;
  try { cameras = (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === "videoinput").length; }
  catch (_) { /* no list, no flip */ }
  const track = localStream?.getVideoTracks()[0];
  flipCamBtn.classList.toggle("hidden", !G.flipCameraOffered({
    inCall, hasVideo: Boolean(track), facing: track?.getSettings?.().facingMode, cameras
  }));
}

flipCamBtn.onclick = () => flipCamera();

/* ── Sharing the screen ─────────────────────
   In a video call, from a browser that can — a computer's; no iPhone or iPad
   browser can share its screen. The browser's own picker chooses the screen,
   window or tab, and is the consent: nothing is shared without it.

   The screen goes out in a channel of its own beside the camera, made with
   the call (see "The screen's sound, a channel of its own"): no new call, and
   both sides show it big with both people small (showScreenBig). The camera
   goes on, sent small meanwhile, since it is only seen small.

   With an older page on the other side, the screen takes the camera's place
   in the same sender (replaceTrack), as before: the camera is stopped
   meanwhile — nothing is captured that is not being sent — and opened again
   when sharing stops, by the button or by the browser's own "Stop sharing"
   (the track ending).

   While sharing, the self-view shows what is shared, not mirrored; the flip
   has nothing to flip; headphones moving move only the microphone; and the
   page being hidden — the sharer is usually in the window being shown — does
   not tell the other side they have gone away.                              */
const SHARE_SUPPORTED = typeof navigator.mediaDevices?.getDisplayMedia === "function";
let sharingScreen = false;
let camOffBeforeShare = false;              // a camera turned off before sharing comes back off

/* Reported: shared from a laptop, the whole screen went out at full size —
   2560×1600 and more — and it was costly and laggy, worst on the phone
   receiving it. So a shared screen is held to Full HD at most, with its shape
   kept, and to its profile's size, frame rate and data rate (below). It is
   asked three ways, since browsers differ in which
   they honour — of the picker, of the captured track, and of the sender, whose
   limit is the one nothing ignores — and lifted again for the camera when
   sharing stops.                                                           */
const SCREEN_MAX = { width: 1920, height: 1080 };
/* What a share is held to, by what it most likely is. With its sound — ticked
   in the browser's picker — a share is nearly always a video, and moves: sent
   for motion. Without, it is a page to read: Full HD, sent for sharp detail.
   Reported: documents were fine at 15, videos were not at 30; then asked for
   videos at 60 frames a second, one step down in size — so 720p (1280×720)
   at 60, at the same 4 Mb/s Full HD at 30 had, about as much per pixel — and
   documents at 30, smoother to scroll. A page that sits still costs little at
   any rate, so its 2.5 Mb/s stays. The picker is asked for the most either
   takes; the track and the sender are then held to the one it is. */
const SCREEN_PROFILES = { still: { width: 1920, height: 1080, fps: 30, bitrate: 2_500_000, hint: "detail" }, moving: { width: 1280, height: 720, fps: 60, bitrate: 4_000_000, hint: "motion" } };
const SCREEN_CAPTURE = { width: { max: SCREEN_MAX.width }, height: { max: SCREEN_MAX.height }, frameRate: { max: SCREEN_PROFILES.moving.fps } };
/* A tab's sound, not played by the browser itself while shared: this page
   plays it, dipped (see mixScreenSound). Other browsers, and other choices
   in the picker, ignore it. */
const SCREEN_SOUND = { suppressLocalAudioPlayback: true };

/* Through the relay, lighter. The relay carries the call over TCP — that is
   what gets it through a network that slows the direct kind — and TCP
   queues what the line cannot take instead of dropping it, so a sender that
   asks for more than fits makes the picture lag and freeze, and the browser
   then cuts back hard. Asking for less than fits stays smooth. A page to
   read keeps its size and gives up frames; a video keeps moving, smaller. */
const RELAY_SCREEN_PROFILES = { still: { width: 1920, height: 1080, fps: 8, bitrate: 1_000_000, hint: "detail" }, moving: { width: 1280, height: 720, fps: 24, bitrate: 1_500_000, hint: "motion" } };
const RELAY_CAMERA_BITRATE = 500_000;
let callRelayed = false;                     // the call's own route, from its figures every 2 s

function screenProfile(withSound) {
  const set = callRelayed ? RELAY_SCREEN_PROFILES : SCREEN_PROFILES;
  return withSound ? set.moving : set.still;
}

/* ── The shared screen's sound ──────────────
   Reported: a video playing on the laptop sounded bad on the phone. Only the
   picture was shared, so its sound reached the call through the laptop's
   microphone, off its speakers — and the call's echo and noise filters, made
   for speech, chopped it up. Now, where the browser offers it (a tab's sound,
   or on Windows the whole screen's), the shared sound is mixed into the call
   directly with the microphone: the call has one sound to send. The
   microphone stays its own track underneath, so muting it mutes the voice and
   leaves the shared sound playing. Speakers still reach the microphone too;
   headphones on the sharing side keep it clean, which a tip says once.

   And the shared sound dips while the sharer talks — reported: a voice over
   a video was hard to hear. The microphone is listened to on its way in, and
   the screen's sound turned down while it hears talking; see duck.js. It
   runs on the audio thread (an AudioWorklet), which keeps time while this
   page is hidden behind what is being shown. Until it has loaded, or where
   it cannot, the sound goes in at full volume as before. The screen's sound
   is listened to as well, through the same band as the voice: the film's
   own voices come back through the microphone off the speakers, and were
   taken for the sharer talking until the dip could tell how much of what
   the microphone hears the film alone would explain.

   The voice itself goes in exactly as the microphone gave it. It was raised
   once, asked louder — which raised its hiss too, and needed a limit against
   clipping that bent the video's own loud moments: dirty. It stands out by
   the video going lower instead.

   And where the call has a channel for the screen's sound (see "The screen's
   sound, a channel of its own"), the voice is not in this at all: the
   microphone is only listened to, and what comes out is the film alone, for
   that channel. Mixed in with the voice is for a call with an older page.

   And played here, dipped, when the browser has stopped playing it itself.
   Reported: sharing a film from a browser tab, the sharer heard it at full
   volume all along — a page cannot turn another tab down. So the picker is
   asked to keep a shared tab's sound off this computer's speakers
   (suppressLocalAudioPlayback), and where it has, the dip's second output
   plays it here instead: down while either of them talks, so the sharer
   hears the other person over it, and hears their own dip. A window or the
   whole screen has no such choice, and plays there as it is.             */
let screenMix = null;

/* The voice's speech band, which is all the listening needs: below it is
   hum and desk knocks, above it hiss. */
const DUCK_EAR = { high: 250, low: 3500 };

function mixScreenSound(mic, sound, { withVoice = false, playHere = false, them = null } = {}) {
  const Ctx = window.AudioContext || window.webkitAudioContext;
  const ctx = new Ctx();
  const out = ctx.createMediaStreamDestination();
  const source = (track, sent) => {
    const node = ctx.createMediaStreamSource(new MediaStream([track]));
    if (sent) node.connect(out);
    return node;
  };
  let micNode = mic ? source(mic, withVoice) : null;   // sent only when mixed in; listened to either way
  const soundNode = source(sound, true);
  /* Played here as it came, until the dip has loaded — or where it cannot. */
  if (playHere) soundNode.connect(ctx.destination);
  const themNode = playHere && them ? ctx.createMediaStreamSource(new MediaStream([them])) : null;
  let ear = null, closed = false;
  if (ctx.audioWorklet && typeof AudioWorkletNode === "function") {
    ctx.audioWorklet.addModule(`duck.js?v=${APP_BUILD}`).then(() => {
      if (closed) return;                   // sharing stopped while it loaded
      const duck = new AudioWorkletNode(ctx, "duck", playHere
        ? { numberOfInputs: 4, numberOfOutputs: 2, outputChannelCount: [2, 2], processorOptions: { here: true } }
        : { numberOfInputs: 3, numberOfOutputs: 1, outputChannelCount: [2] });
      const band = input => {
        const high = ctx.createBiquadFilter();
        high.type = "highpass"; high.frequency.value = DUCK_EAR.high;
        const low = ctx.createBiquadFilter();
        low.type = "lowpass"; low.frequency.value = DUCK_EAR.low;
        high.connect(low);
        low.connect(duck, 0, input);
        return high;
      };
      ear = band(1);                        // the voice, to be listened to
      if (micNode) micNode.connect(ear);
      if (themNode) themNode.connect(band(3));   // the other person's voice, to turn it down here for them
      soundNode.disconnect();
      soundNode.connect(duck, 0, 0);        // the screen's sound, to be turned down
      soundNode.connect(band(2));           // and listened to, to know it in the microphone
      duck.connect(out, 0);
      if (playHere) duck.connect(ctx.destination, 1);   // and played here, turned down for either of them
    }).catch(err => console.warn("The shared sound will not dip while talking:", err));
  }
  if (ctx.state === "suspended") ctx.resume().catch(() => {});
  const track = out.stream.getAudioTracks()[0];
  track.contentHint = "music";              // not squeezed as if it were only a voice
  return {
    track,
    carriesVoice: Boolean(withVoice),
    playsHere: Boolean(playHere),
    setMic(next) {
      if (micNode) micNode.disconnect();
      micNode = next ? source(next, withVoice) : null;
      if (ear && micNode) micNode.connect(ear);   // headphones' microphone is listened to now
    },
    close() {
      closed = true;
      try { if (micNode) micNode.disconnect(); if (themNode) themNode.disconnect(); soundNode.disconnect(); } catch (_) { /* already apart */ }
      sound.stop();
      track.stop();
      ctx.close().catch(() => {});
    }
  };
}

/** How far a screen of this size is scaled down to fit `max` — Full HD,
    unless a profile says less — and never up. */
function screenScale(width, height, max = SCREEN_MAX) {
  if (!(width > 0 && height > 0)) return 1;
  return Math.max(1, width / max.width, height / max.height);
}

/** The track's own limits for a profile: its size and its frame rate. */
function screenConstraints(profile) {
  return { width: { max: profile.width }, height: { max: profile.height }, frameRate: { max: profile.fps } };
}

/** The sender's limits: Full HD at the profile's rate for a screen, none for
    the camera (screen null). */
async function limitScreenSender(sender, screen, profile = SCREEN_PROFILES.still) {
  if (!sender || typeof sender.getParameters !== "function") return;
  try {
    const params = sender.getParameters();
    if (!params.encodings || !params.encodings.length) return;   // nothing negotiated yet to limit
    const { width, height } = screen?.getSettings?.() || {};
    for (const encoding of params.encodings) {
      if (screen) {
        encoding.maxBitrate = profile.bitrate;
        encoding.maxFramerate = profile.fps;
        encoding.scaleResolutionDownBy = screenScale(width, height, profile);
      } else {
        delete encoding.maxBitrate;
        delete encoding.maxFramerate;
        encoding.scaleResolutionDownBy = 1;
      }
    }
    await sender.setParameters(params);
  } catch (_) { /* a browser that will not take limits sends as it would have */ }
}

/* Beside a shared screen the camera is only seen small, so it is sent small:
   the two together cost little more than the screen alone. Lifted again by
   limitScreenSender(sender, null) when sharing stops. */
const CAMERA_BESIDE_SCREEN = { maxBitrate: 500_000, maxFramerate: 15, scaleResolutionDownBy: 2 };

async function limitCameraSender(sender) {
  if (!sender || typeof sender.getParameters !== "function") return;
  try {
    const params = sender.getParameters();
    if (!params.encodings || !params.encodings.length) return;
    for (const encoding of params.encodings) Object.assign(encoding, CAMERA_BESIDE_SCREEN);
    await sender.setParameters(params);
  } catch (_) { /* a browser that will not take limits sends as it would have */ }
}

/* ── Data saver on mobile data ──────────────
   Asked for: a video call on mobile data used about 1–2.5 Mb/s for the
   camera — some 1 GB an hour. On mobile data the camera now has a ceiling
   of 600 kb/s: still a clear picture, about 300 MB an hour. On Wi-Fi, or
   where the browser does not say (an iPhone, most computers), no ceiling, as
   before. Beside a shared screen the camera has its own, smaller one
   (CAMERA_BESIDE_SCREEN), left alone here. Checked with the call's figures
   (every 2 s) and when the network changes; set only when it differs from
   what was set, so a sender is not touched every time.                   */
const MOBILE_CAMERA_BITRATE = 600_000;
let cameraCapSet = null;                    // the ceiling last set: b/s, 0 for none, null not yet

function onMobileData() {
  try { return navigator.connection?.type === "cellular"; } catch (_) { return false; }
}

async function keepCameraCap() {
  const pc = callPc;
  if (!pc || sharingScreen) { cameraCapSet = null; return; }   // the screen's limits rule then
  if (lineRetrying.busy) return;            // a line test moves the ceiling for a moment
  const caps = [onMobileData() && MOBILE_CAMERA_BITRATE, callRelayed && RELAY_CAMERA_BITRATE].filter(Boolean);
  const cap = caps.length ? Math.min(...caps) : 0;
  if (cap === cameraCapSet) return;
  const camera = localStream?.getVideoTracks()[0];
  const sender = camera && pc.getSenders().find(s => s.track === camera);
  if (!sender || typeof sender.getParameters !== "function") return;
  try {
    const params = sender.getParameters();
    if (!params.encodings || !params.encodings.length) return;   // not negotiated yet: next time
    for (const encoding of params.encodings) {
      if (cap) encoding.maxBitrate = cap;
      else delete encoding.maxBitrate;
    }
    await sender.setParameters(params);
    if (callPc === pc) cameraCapSet = cap;
  } catch (_) { /* a browser that will not take limits sends as it would have */ }
}

/* ── A picture held down after a bad line ───
   Reported: a shared screen went small while the internet was bad, and stayed
   small long after it was good again. The browser has to find out for itself
   that the line is good again, slowly, and then puts the size back a step at
   a time. Now, each time the call's figures are read (every 2 s), a picture
   the browser says it is holding down for the line is helped back up: the
   line is tested now and then, and once there is room the steps down are let
   go of all at once. See G.lineRetry for when, and what it did on a test
   line; DCS.heldVideo for what is read.

   Every picture the call sends: a shared screen and the camera made small
   beside it, by the ceilings this page gave them; and asked for next, the
   camera in a call with nothing shared, which has none — the browser's own
   ceiling for a picture its size stands in (G.usualVideoRate). On the test
   line, as for the screen: Chrome alone had the camera back at 720p 33 s
   after the line was good, and 25 s into a call that began on a good one;
   with this, 10 s and 8 s.                                                 */
const LINE_TEST_DIP = 0.95;                 // a ceiling, for a moment, before it is put back
const lineRetrying = { since: 0, tests: 0, testAt: 0, roomAtTest: 0, resetAt: 0, busy: false };

/** A sender's ceiling in b/s (its encodings' highest maxBitrate), or 0 for none. */
function senderCeiling(sender) {
  try { return Math.max(0, ...(sender.getParameters().encodings || []).map(e => e.maxBitrate || 0)); }
  catch (_) { return 0; }
}

/** What a picture should be able to send at its full size, in b/s: its
    ceiling where this page gave it one, otherwise the browser's own for a
    picture the size it is captured at. 0 when neither is known. */
function senderWants(sender) {
  const ceiling = senderCeiling(sender);
  if (ceiling) return ceiling;
  const { width, height } = sender.track?.getSettings?.() || {};
  return G.usualVideoRate(width, height);
}

async function retryLine(report) {
  const pc = callPc;
  if (!pc || lineRetrying.busy) return;
  const { held, roomKbps } = DCS.heldVideo(report);
  const sending = pc.getSenders().filter(s => s.track?.kind === "video" && senderWants(s) > 0);
  const holding = sending.filter(s => held.includes(s.track.id));
  const now = Date.now();
  if (!holding.length) { lineRetrying.since = lineRetrying.tests = lineRetrying.roomAtTest = 0; return; }
  if (!lineRetrying.since) lineRetrying.since = now;
  const action = G.lineRetry({
    held: true, roomKbps, needKbps: sending.reduce((sum, s) => sum + senderWants(s), 0) / 1000,
    heldFor: now - lineRetrying.since, tests: lineRetrying.tests,
    sinceTest: now - lineRetrying.testAt, roomAtTest: lineRetrying.roomAtTest, sinceReset: now - lineRetrying.resetAt
  });
  if (action === "none") return;
  lineRetrying.busy = true;
  try {
    if (action === "test") {
      lineRetrying.tests++;
      lineRetrying.testAt = now;
      lineRetrying.roomAtTest = roomKbps || 0;
      await testLine(holding[0]);
    } else {
      lineRetrying.resetAt = now;
      for (const sender of holding) await letGoOfSteps(sender);
    }
  } catch (_) { /* a browser that will not: it finds its own way back, as before */ }
  finally { lineRetrying.busy = false; }
}

/** The ceiling moved and put straight back. Going up is what makes the
    browser send a short burst to measure the line: a ceiling this page gave
    is lowered a touch and raised again; with none, one is set at what the
    picture's full size may send, and taken off again. That one matters: the
    browser's own falls as it makes the picture smaller, and a camera made
    small was then held at what its small size may send. Left alone if
    something else moved it in between (sharing starting or stopping, say). */
async function testLine(sender) {
  const wants = senderWants(sender);        // first: it reads the parameters too, and only the last read may be set
  const params = sender.getParameters();
  const was = params.encodings.map(e => e.maxBitrate);
  const ceilinged = was.some(Boolean);
  const moved = was.map(rate => (ceilinged ? (rate ? Math.round(rate * LINE_TEST_DIP) : rate) : wants));
  params.encodings.forEach((e, i) => { if (moved[i]) e.maxBitrate = moved[i]; });
  await sender.setParameters(params);
  const back = sender.getParameters();
  if (!back.encodings.every((e, i) => e.maxBitrate === moved[i])) return;
  back.encodings.forEach((e, i) => { if (was[i]) e.maxBitrate = was[i]; else delete e.maxBitrate; });
  await sender.setParameters(back);
}

/** Every step down let go of at once. The browser starts again from the
    picture's full size whenever its way of stepping down is changed, so it
    is changed for a moment and changed back: to the browser's own choice,
    where none had been set. */
async function letGoOfSteps(sender) {
  const params = sender.getParameters();
  const usual = params.degradationPreference;
  params.degradationPreference = usual === "balanced" ? "maintain-framerate" : "balanced";
  await sender.setParameters(params);
  const back = sender.getParameters();
  if (usual) back.degradationPreference = usual;
  else delete back.degradationPreference;
  await sender.setParameters(back);
}

/** `music`: the music button's — a tab's sound alone, in a video call too. */
async function startScreenShare({ music: asMusic = false } = {}) {
  const camera = localStream?.getVideoTracks()[0];
  if (sharingScreen) return;
  if (!G.mayShareScreen({ inCall, busy: restartingCallMedia, supported: SHARE_SUPPORTED })) return;
  restartingCallMedia = true;               // one change to the call's devices at a time
  shareBtn.disabled = true;
  const pc = callPc;
  try {
    let display;
    /* Nothing awaited before this: the picker needs the tap that asked for it. */
    /* audio: the picker offers to share the sound too — a tab's, or on Windows
       the whole screen's — and the person ticks it or not. A tab's is kept
       off this computer's speakers, to be played from here, dipped. */
    try { display = await navigator.mediaDevices.getDisplayMedia({ video: SCREEN_CAPTURE, audio: SCREEN_SOUND, systemAudio: "include" }); }
    catch (_) { return; }                   // the picker closed, or sharing refused: the call goes on as it was
    const screen = display.getVideoTracks()[0];
    const sound  = display.getAudioTracks()[0] || null;
    /* Hung up, or another call begun, while the picker was up: put it straight back. */
    if (!G.mayCaptureForCall(inCall) || callPc !== pc || !localStream || !screen) {
      display.getTracks().forEach(track => track.stop());
      return;
    }
    /* Music asked for, with no sound ticked in the picker: nothing to share — said how. */
    if (asMusic && !sound) {
      display.getTracks().forEach(track => track.stop());
      showToast(t("musicNeedsSound"), "warn");
      return;
    }
    const profile = screenProfile(Boolean(sound));
    /* With its sound, in a voice call, or from the music button: music — its
       sound alone goes (see "Music in a call"). */
    const music = Boolean(sound) && (!camera || asMusic);
    screen.contentHint = profile.hint;      // a page kept sharp; a video kept moving
    screen.onended = () => stopScreenShare();
    /* The track is asked again for the profile's size and rate — and where the
       picker did not hold to Full HD, for that too. Music's, sent nowhere,
       for as little as it can be. */
    try { await screen.applyConstraints(music ? MUSIC_PICTURE : screenConstraints(profile)); } catch (_) { /* the sender's limit still holds */ }
    /* Beside the camera, in its own channel, where both sides have one;
       otherwise in the camera's place. A voice call has no camera: in its own
       channel, or — an older page on the other side, with none — not at all,
       its sound alone going, mixed in with the voice (below). */
    const apart = music ? null : screenVideoSender(pc);
    const cameraSender = camera ? pc.getSenders().find(s => s.track === camera) : null;
    if (music) {
      /* No picture goes: the camera, if there is one, goes on as it was. */
    } else if (apart) {
      await apart.replaceTrack(screen);
      await limitScreenSender(apart, screen, profile);
      await limitCameraSender(cameraSender);
    } else if (camera) {
      if (cameraSender) await cameraSender.replaceTrack(screen);
      else              await attachCallTrack(screen, localStream);
      await limitScreenSender(pc.getSenders().find(s => s.track === screen), screen, profile);
    }
    if (sound) {
      const mic = localStream.getAudioTracks()[0] || null;
      /* Its own channel, where both sides have one; otherwise mixed in with the
         voice, in the voice's sender. */
      const own = screenSoundSender(pc);
      const voice = own ? null : pc.getSenders().find(s => s.track === mic);
      /* Only a tab's, and only where the browser has kept it off the speakers:
         the whole screen's sound would take in what this page plays. */
      const playHere = screen.getSettings?.().displaySurface === "browser" &&
                       sound.getSettings?.().suppressLocalAudioPlayback === true;
      try {
        if (!own && (!mic || !voice)) throw new Error("no microphone in the call to mix with");
        screenMix = mixScreenSound(mic, sound, {
          withVoice: !own, playHere, them: remoteCallStream?.getAudioTracks()[0] || null
        });
        await (own || voice).replaceTrack(screenMix.track);
        showToast(t("shareSoundTip"), "info");
      } catch (err) {
        /* The picture is still shared; only its sound is not. */
        console.error("Could not share the screen's sound:", err);
        if (screenMix) screenMix.close(); else sound.stop();
        screenMix = null;
      }
    }
    /* Music whose sound could not go has nothing left to share. */
    if (music && !screenMix) { screen.stop(); return; }
    sharingScreen = true;
    if (music) {
      sharedMusic = screen;
      showMusicCard();
      dcSendCallSignal({ type: "call-music", on: true }).catch(() => {});
    } else if (apart || !camera) {
      /* The camera goes on as it was, or there is none; the screen is shown
         big, here and there. */
      sharedScreen = screen;
      showScreenBig();
      if (apart) dcSendCallSignal({ type: "call-screen", on: true }).catch(() => {});
    } else {
      camera.stop();                        // only once the screen is in its place
      camOffBeforeShare = isCamOff;
      isCamOff = false;                     // sharing is choosing to be seen — the screen, not the camera
      toggleCamBtn.replaceChildren(tablerIcon("camera"));
      localStream = new MediaStream([...localStream.getAudioTracks(), screen]);
      localVideo.srcObject = localStream;
      localVideo.play().catch(() => {});
    }
    showCameraFacing();
    updateFlipCamBtn();
  } finally {
    restartingCallMedia = false;
    shareBtn.disabled = false;
    updateShareBtn();
  }
}

async function stopScreenShare() {
  const screen = sharedScreen || sharedMusic || localStream?.getVideoTracks()[0];
  if (!sharingScreen || !screen) return;
  /* Another change is finishing — the share only just began, say. Once it has. */
  if (restartingCallMedia) { setTimeout(stopScreenShare, 300); return; }
  restartingCallMedia = true;
  shareBtn.disabled = true;
  sharingScreen = false;
  screen.onended = null;
  const music = Boolean(sharedMusic);
  const apart = Boolean(sharedScreen) || music;
  if (apart) {
    /* Beside the camera, or music: the call goes back to the two people,
       here and there. */
    sharedScreen = null;
    sharedMusic = null;
    showScreenBig();
    showMusicCard();
    showCameraFacing();                     // your own picture mirrored as before
    if (dcReady()) dcSendCallSignal({ type: music ? "call-music" : "call-screen", on: false }).catch(() => {});
  } else {
    /* As it was before sharing: a camera turned off then is off again now. */
    isCamOff = camOffBeforeShare;
    toggleCamBtn.replaceChildren(tablerIcon(isCamOff ? "camera-off" : "camera"));
  }
  const pc = callPc;
  const sender = pc?.getSenders().find(s => s.track === screen);
  try {
    if (!G.mayCaptureForCall(inCall)) { if (apart) screen.stop(); return; }   // hung up: the call's own ending stops the rest
    /* The screen's sound out of the call: its own channel left empty, or the
       voice alone again in the sender the mix was in. */
    if (screenMix) {
      const carrier = pc?.getSenders().find(s => s.track === screenMix.track);
      const mic = localStream?.getAudioTracks()[0];
      if (carrier && !screenMix.carriesVoice) await carrier.replaceTrack(null);
      else if (carrier && mic) await carrier.replaceTrack(mic);
      screenMix.close();
      screenMix = null;
    }
    if (apart) {
      /* Its channel left empty, and the camera sent at its own size again. */
      if (sender) {
        await sender.replaceTrack(null);
        await limitScreenSender(sender, null);
      }
      await limitScreenSender(pc?.getSenders().find(s => s.track && s.track === localStream?.getVideoTracks()[0]), null);
      screen.stop();
      return;
    }
    let camera = null;
    try {
      camera = (await navigator.mediaDevices.getUserMedia({ audio: false, video: callVideo() })).getVideoTracks()[0];
    } catch (err) {
      /* No camera: the screen stops anyway, and is left ended in the call, so
         coming back to the page tries the camera again (restartEndedCallMedia). */
      console.error("Could not open the camera again after sharing:", err);
      showToast(t("callMediaRestartFailed"), "warn");
    }
    if (!G.mayCaptureForCall(inCall) || callPc !== pc || !localStream) { camera?.stop(); return; }
    if (camera) {
      camera.enabled = !isCamOff;
      watchCallTrack(camera);
      camera.onunmute = updateLocalVideoAspect;
      camera.onended = () => localVideo.style.removeProperty("--local-video-aspect");
      if (sender) await sender.replaceTrack(camera);
      else        await attachCallTrack(camera, localStream);
      localStream = new MediaStream([...localStream.getAudioTracks(), camera]);
      localVideo.srcObject = localStream;
      localVideo.play().catch(() => {});
    }
    /* The camera goes out at its own size again — and so does one that a
       later return to the page brings back, if it would not open now. */
    await limitScreenSender(sender, null);
    screen.stop();
    showCameraFacing();
    updateFlipCamBtn();
  } finally {
    restartingCallMedia = false;
    shareBtn.disabled = false;
    updateShareBtn();
  }
}

/** The two share buttons: the screen's and music's. Sharing one, the other
    steps aside — and the one in use stops it. */
function updateShareBtn() {
  const offered = G.shareOffered({ inCall, supported: SHARE_SUPPORTED });
  const playing = sharingScreen && Boolean(sharedMusic);
  const showing = sharingScreen && !sharedMusic;
  shareBtn.classList.toggle("hidden", !offered || playing);
  shareBtn.classList.toggle("sharing", showing);
  shareBtn.replaceChildren(tablerIcon(showing ? "screen-share-off" : "screen-share"));
  shareBtn.setAttribute("aria-label", t(showing ? "stopSharing" : "shareScreen"));
  if (!musicBtn) return;
  musicBtn.classList.toggle("hidden", !offered || showing);
  musicBtn.classList.toggle("sharing", playing);
  musicBtn.replaceChildren(tablerIcon(playing ? "music-off" : "music"));
  musicBtn.setAttribute("aria-label", t(playing ? "stopMusic" : "shareMusic"));
}

shareBtn.onclick = () => (sharingScreen ? stopScreenShare() : startScreenShare());
if (musicBtn) musicBtn.onclick = () => (sharingScreen ? stopScreenShare() : startScreenShare({ music: true }));

/* ── Headphones connected mid-call ──────────
   Reported: Bluetooth headphones connected during a video call on an iPhone,
   and the other person went on coming out of the phone's speaker. There a
   call's sound goes wherever its microphone is, and the call's microphone was
   the phone's own — opened before the headphones arrived.

   So while a call is on, a change in the phone's microphones — headphones on
   or off — opens the microphone again, which picks whatever the phone now
   prefers, and swaps it into the call in place (replaceTrack: nothing
   renegotiated). The sound follows it. The new one is opened before the old
   is stopped, so if it will not open the call keeps the sound it had. A
   change that is only a camera leaves the microphone alone.                  */
/* The call's microphones as noted once its own devices were in — null until
   then, and between calls. It used to start as "" and was never cleared, so
   while a call was still setting up it was compared with the last call's list
   (or with nothing): a phone reporting a device change as its camera and
   microphone started looked like headphones, and the call's microphone — or
   microphone and camera — was opened again in the middle of being set up.
   Reported as a laptop that could hear the phone but never saw it. */
let audioInputsSeen = null;
let audioChangeTimer = null;

async function audioInputsNow() {
  try {
    return (await navigator.mediaDevices.enumerateDevices())
      .filter(d => d.kind === "audioinput")
      .map(d => `${d.deviceId}|${d.label}`).sort().join(",");
  } catch (_) { return ""; }
}

/** What the call started with — a change is measured against it. */
function noteAudioInputs() {
  const pc = callPc;
  audioInputsNow().then(list => { if (callPc === pc && inCall) audioInputsSeen = list; });
}

function micCount(list) {
  return list ? list.split(",").length : 0;
}

async function followAudioDevice() {
  const old = localStream?.getAudioTracks()[0];
  if (!G.mayMoveMic({ inCall, hasAudio: Boolean(old), busy: restartingCallMedia })) return;
  /* Not noted yet: the call's own devices are still starting, and a change
     now is them, not headphones. */
  if (audioInputsSeen === null) return;
  const list = await audioInputsNow();
  if (list === audioInputsSeen) return;
  /* While a screen is shared there is no camera to open again: the
     microphone moves alone, and the share goes on. */
  const action = G.micChangeAction({
    before: micCount(audioInputsSeen), after: micCount(list), hasVideo: Boolean(localStream?.getVideoTracks().length) && !sharingScreen
  });
  audioInputsSeen = list;
  /* Headphones taken off in a video call: as the call started, so the sound
     goes back to the loudspeaker rather than the earpiece. */
  if (action === "mic-and-camera") { await restartLikeCallStart(); return; }
  restartingCallMedia = true;               // one change to the call's devices at a time
  const pc = callPc;
  try {
    const fresh = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
    /* Hung up, or another call begun, while it was opening: put it straight back. */
    if (!G.mayCaptureForCall(inCall) || callPc !== pc || !localStream) {
      fresh.getTracks().forEach(track => track.stop());
      return;
    }
    const mic = fresh.getAudioTracks()[0];
    mic.enabled = !isMuted;                 // muted stays muted
    watchCallTrack(mic);
    const sender = pc?.getSenders().find(s => s.track === old);
    /* While a screen's sound is shared, its dip listens to the new microphone.
       Where the voice is mixed in with it, the sender carries the mix: the new
       microphone goes into the mix in the old one's place, and nowhere else. */
    if (screenMix) screenMix.setMic(mic);
    if (screenMix?.carriesVoice) { /* in the mix already */ }
    else if (sender) await sender.replaceTrack(mic);
    else             await attachCallTrack(mic, localStream);
    localStream = new MediaStream([mic, ...localStream.getVideoTracks()]);
    old.stop();                             // only once the new one is in the call
  } catch (err) {
    console.error("Could not move the call's microphone to the new device:", err);
  } finally {
    restartingCallMedia = false;
  }
}

/* ── The loudspeaker ────────────────────────
   Reported: after headphones came off mid-call, the sound was on the
   iPhone's quiet earpiece, and there was no way to get the loudspeaker back.
   A page on an iPhone cannot choose between them — no browser there offers
   it. What it can do is what happens as a video call starts, which is when
   the phone picks the loudspeaker: stop the call's microphone and camera
   altogether and open both again (restartLikeCallStart). The headphones
   coming off do that by themselves (micChangeAction); the button does it on
   request. The picture blinks while the camera comes back.

   Only on an iPhone or iPad, only in a video call (G.speakerOffered). It is
   the phone's decision in the end: if it keeps the earpiece, this cannot
   overrule it.                                                              */
async function restartLikeCallStart() {
  const old = localStream;
  if (!G.mayMoveMic({ inCall, hasAudio: Boolean(old?.getAudioTracks()[0]), busy: restartingCallMedia })) return;
  if (sharingScreen) return;                // it would put the camera back over the shared screen
  const withVideo = old.getVideoTracks().length > 0;
  restartingCallMedia = true;               // shared with the flip and the restart after a lock
  speakerBtn.disabled = true;
  const pc = callPc;
  const senders = old.getTracks().map(track => ({ kind: track.kind, sender: pc?.getSenders().find(s => s.track === track) }));
  /* All of it stopped first: the phone decides where the sound goes when the
     capture starts, and it has to start. stop() fires no "ended". */
  old.getTracks().forEach(track => track.stop());
  try {
    const fresh = await navigator.mediaDevices.getUserMedia({ audio: true, video: withVideo ? callVideo() : false });
    /* Hung up, or another call begun, while it was opening: put it straight back. */
    if (!G.mayCaptureForCall(inCall) || callPc !== pc || !localStream) {
      fresh.getTracks().forEach(track => track.stop());
      return;
    }
    for (const track of fresh.getTracks()) {
      track.enabled = track.kind === "audio" ? !isMuted : !isCamOff;   // muted stays muted, camera off stays off
      watchCallTrack(track);
      if (track.kind === "video") {
        track.onunmute = updateLocalVideoAspect;
        track.onended = () => localVideo.style.removeProperty("--local-video-aspect");
      }
      const sender = senders.find(s => s.kind === track.kind)?.sender;
      if (sender) await sender.replaceTrack(track);
      else        await attachCallTrack(track, fresh);
    }
    localStream = fresh;
    localVideo.srcObject = localStream;
    localVideo.play().catch(() => {});
    showCameraFacing();
  } catch (err) {
    /* Left ended, so coming back to the page tries again (restartEndedCallMedia). */
    console.error("Could not open the call's microphone and camera again:", err);
    showToast(t("callMediaRestartFailed"), "warn");
  } finally {
    restartingCallMedia = false;
    speakerBtn.disabled = false;
  }
}

function updateSpeakerBtn() {
  speakerBtn.classList.toggle("hidden", !G.speakerOffered({
    inCall, hasVideo: Boolean(localStream?.getVideoTracks().length), os: MY_DEVICE.os
  }));
}

speakerBtn.onclick = () => restartLikeCallStart();

/* Connecting headphones fires this more than once; act on where it settles. */
navigator.mediaDevices?.addEventListener?.("devicechange", () => {
  clearTimeout(audioChangeTimer);
  audioChangeTimer = setTimeout(followAudioDevice, 600);
});

endCallBtn.onclick = () => endCall(true);

function endCall(notify = true) {
  stopRinging();
  callRelayed = false;                     // the next call finds its own route
  inCall = false;
  peerAway = false;
  updateCallPauseNote();
  pendingCallVideo = false;
  callIceQueue = [];
  remoteVideo._pendingPlay = false;
  stopIncomingRing();
  callRequestModal.classList.add("hidden");
  if (notify && dcReady()) dcSendCallSignal({ type: "call-reject" });
  stopCallMedia(true);
  closeCallPeerConnection();
}

/* ── A call across a locked screen ──────────
   A phone locked mid-call pauses the page. Two things went wrong after:

   - its microphone and camera could stay off. The phone may stop them for
     good while locked, and nothing started them again, so back on the screen
     the call was still up but the other side heard and saw nothing. Coming
     back now starts again whatever ended (G.tracksToRestart) and swaps it into
     the call in place — no new call, no renegotiation.
   - the other side was left with a frozen picture, or silence, and no word
     why. Each side now tells the other when its page is hidden and when it is
     back (call-away, call-back, sealed like all call signalling), and the call
     screen says so (G.callPauseNote). If that message never gets out before
     the phone sleeps, the call's own link going down says "Reconnecting…".  */
const callPauseNote = document.getElementById("callPauseNote");
const callPauseText = document.getElementById("callPauseText");
let peerAway = false;                  // the other side's page is hidden, by its own word
let restartingCallMedia = false;
let callMediaRestarts = 0;
const CALL_MEDIA_RESTART_MAX = 5;      // a device that keeps failing is not retried for ever

function updateCallPauseNote() {
  const note = G.callPauseNote({ inCall, peerAway, peerMicSilent, linkState: callPc?.connectionState });
  callPauseText.textContent = note === "away" ? t("callPeerAway") : note === "reconnecting" ? t("reconnecting")
                            : note === "mic" ? t("callPeerMicSilent") : "";
  callPauseNote.classList.toggle("hidden", !note);
}

/* ── A microphone the phone has paused ──────
   Reported: an Android phone heard nothing at all from an iPhone — from the
   start of the call, voice or video, now and then — while the iPhone heard
   the Android phone, in Safari. A phone can pause a page's microphone without
   ending it: the track says it is muted (by the phone — the person's own
   mute only switches it off), or it stays live and sends nothing but zeros.
   Only a microphone that ended was ever started again (watchCallTrack).

   Now both are watched (G.micCheck): the track's mute and unmute, and its
   level in the call's stats every two seconds. Paused a moment, the
   microphone is opened again as a call starts it — with the camera in a
   video call, so an iPhone keeps the loudspeaker (restartLikeCallStart).
   Still paused after two tries, this side says "Your microphone isn't
   picking up sound — tap to try again" (the tap tries again), and the other
   is told (call-mic, sealed like all call signalling), so its silence is
   not taken for a fault at that end.                                       */
let micZeroSince  = 0;        // our microphone has read exactly 0 in the stats since
let micMutedSince = 0;        // the phone has had our microphone muted since
let micHeard      = false;    // this microphone has sent sound — anything above 0 — at least once
let micReopens    = 0;
let micToldSilent = false;    // the other side has been told our microphone is silent
let peerMicSilent = false;    // theirs is, by their word

function resetMicCheck() {
  micZeroSince = micMutedSince = micReopens = 0;
  micHeard = micToldSilent = peerMicSilent = false;
  callMicNote.classList.add("hidden");
  callTapToHear.classList.add("hidden");
}

/** The microphone's level from the call's stats. Exactly 0, while it is on
    and not muted by the person, starts the clock on "zeros" — but only until
    it has sent any sound at all. The fault reported was silence from the
    start; once a microphone has been heard, quiet is someone being quiet,
    whatever a phone's noise filter makes of it. */
function noteMicLevel(out) {
  const mic = localStream?.getAudioTracks()[0];
  if (out && out.level > 0) micHeard = true;
  if (micHeard || !out || out.level !== 0 || !mic || !mic.enabled) micZeroSince = 0;
  else if (!micZeroSince) micZeroSince = Date.now();
  checkMic();
}

function checkMic() {
  const mic = localStream?.getAudioTracks()[0];
  const now = Date.now();
  if (mic && mic.muted) { if (!micMutedSince) micMutedSince = now; }
  else micMutedSince = 0;
  const since = micMutedSince || micZeroSince;
  const action = G.micCheck({
    inCall, hasMic: Boolean(mic), userMuted: isMuted || Boolean(mic && !mic.enabled),
    visible: document.visibilityState === "visible",
    pausedBy: micMutedSince ? "phone" : micZeroSince ? "zeros" : null,
    pausedFor: since ? now - since : -1, reopens: micReopens
  });
  if (action === "ok") { micReopens = 0; tellMicSilent(false); return; }
  if (action === "wait") return;
  if (action === "reopen") {
    micReopens++;
    micZeroSince = micMutedSince = 0;       // the new microphone's own clock, and not heard yet
    micHeard = false;
    restartLikeCallStart();
    return;
  }
  tellMicSilent(true);
}

function tellMicSilent(silent) {
  callMicNote.classList.toggle("hidden", !silent);
  if (silent === micToldSilent || !dcReady()) return;
  micToldSilent = silent;
  dcSendCallSignal({ type: "call-mic", silent }).catch(() => {});
}

callMicNote.onclick = () => {
  micReopens = 0;
  micZeroSince = micMutedSince = 0;
  micHeard = false;
  callMicNote.classList.add("hidden");
  restartLikeCallStart();
};

callTapToHear.onclick = () => {
  playScreenSoundOut();
  if (voiceLeveller) voiceLeveller.ctx.resume().then(() => callTapToHear.classList.add("hidden")).catch(() => {});
  remoteVideo.play().then(() => { if (!voiceLeveller) callTapToHear.classList.add("hidden"); }).catch(() => {});
};

/** A call track that ends while the page is showing — the phone took the
    camera, say — is started again at once; one that ends while hidden waits
    for the page to come back. stop() on hanging up fires no "ended". */
function watchCallTrack(track) {
  track.addEventListener("ended", () => {
    if (document.visibilityState === "visible") restartEndedCallMedia();
  });
  /* Paused by the phone, not ended: see "A microphone the phone has paused". */
  if (track.kind !== "audio") return;
  track.addEventListener("mute", () => setTimeout(checkMic, G.MIC_CHECK.phoneMs + 100));
  track.addEventListener("unmute", checkMic);
}

async function restartEndedCallMedia() {
  if (restartingCallMedia || !localStream || !callPc) return;
  const kinds = G.tracksToRestart({
    inCall, tracks: localStream.getTracks().map(({ kind, readyState }) => ({ kind, readyState }))
  });
  if (!kinds.length || callMediaRestarts >= CALL_MEDIA_RESTART_MAX) return;
  restartingCallMedia = true;
  callMediaRestarts++;
  try {
    const fresh = await navigator.mediaDevices.getUserMedia({
      audio: kinds.includes("audio"),
      video: kinds.includes("video") ? callVideo() : false
    });
    /* Hung up while the phone was asking: put it all straight back. */
    if (!G.mayCaptureForCall(inCall) || !callPc || !localStream) {
      fresh.getTracks().forEach(track => track.stop());
      return;
    }
    const kept = localStream.getTracks().filter(track => track.readyState !== "ended");
    for (const track of fresh.getTracks()) {
      /* Muted stays muted, camera off stays off. */
      track.enabled = track.kind === "audio" ? !isMuted : !isCamOff;
      watchCallTrack(track);
      /* While a screen's sound is shared, its dip listens to the new microphone
         — and where the voice is mixed in with it, that is where it goes. */
      if (track.kind === "audio" && screenMix) {
        screenMix.setMic(track);
        if (screenMix.carriesVoice) continue;
      }
      const old = localStream.getTracks().find(o => o.kind === track.kind && o.readyState === "ended");
      const sender = old && callPc.getSenders().find(s => s.track === old);
      if (sender) await sender.replaceTrack(track);
      else        await attachCallTrack(track, localStream);
    }
    /* A fresh stream rather than a track swapped into the old one: Safari may
       never draw a track added to a stream it is showing. The self-view gets
       it only when the camera was the one restarted — otherwise its picture
       has not changed, and handing it over would only make it flicker. */
    localStream = new MediaStream([...kept, ...fresh.getTracks()]);
    if (kinds.includes("video")) {
      localVideo.srcObject = localStream;
      localVideo.play().catch(() => {});
    }
  } catch (err) {
    console.error("Could not start the call's microphone or camera again:", err);
    showToast(t("callMediaRestartFailed"), "warn");
  } finally {
    restartingCallMedia = false;
  }
}

document.addEventListener("visibilitychange", () => {
  if (!inCall) return;
  const away = document.visibilityState === "hidden";
  /* Sharing a screen, the sharer is usually in the window being shown — the
     page hidden behind it is not someone gone away. */
  if (dcReady() && !(away && sharingScreen)) dcSendCallSignal({ type: away ? "call-away" : "call-back" }).catch(() => {});
  if (!away) restartEndedCallMedia();
});

/* ══════════════════════════════════════════════
   ATTACH MENU
══════════════════════════════════════════════ */

attachBtn.onclick = e => { e.stopPropagation(); attachMenu.classList.toggle("hidden"); };
document.addEventListener("click", () => attachMenu.classList.add("hidden"));

/* ══════════════════════════════════════════════
   PICTURE VIEWER
   ─────────────────────────────────────────────
   A picture in the chat opened in a new browser tab. On a phone that took
   the person out of the chat — the page behind it could be paused, the way
   the Back button used to lose a chat — and getting back meant finding the
   tab. It now opens here, over the chat, fitted to the screen: a tap zooms
   in where it lands, a finger (or the wheel) looks round, a tap fits it
   again. Save keeps it; ✕, Esc, a tap on the dark round it, or the phone's
   Back closes it (G.backPress "close"). Nothing leaves the page.
══════════════════════════════════════════════ */
const imageViewer      = document.getElementById("imageViewer");
const imageViewerStage = document.getElementById("imageViewerStage");
const imageViewerImg   = document.getElementById("imageViewerImg");
const imageViewerName  = document.getElementById("imageViewerName");
const imageViewerSave  = document.getElementById("imageViewerSave");
const imageViewerClose = document.getElementById("imageViewerClose");
const VIEWER_ZOOM = 2.5;             // times the fitted size
let viewerOpener = null;             // what had the focus, to give it back

function openImageViewer(url, name) {
  viewerOpener = document.activeElement;
  imageViewerImg.src = url;
  imageViewerImg.alt = name || t("image");
  imageViewerName.textContent = name || "";
  imageViewerSave.href = url;
  imageViewerSave.download = name || "image";
  zoomViewer(false);
  imageViewer.classList.remove("hidden");
  imageViewerClose.focus();
}

function viewingImage() {
  return !imageViewer.classList.contains("hidden");
}

function closeImageViewer() {
  if (!viewingImage()) return;
  imageViewer.classList.add("hidden");
  zoomViewer(false);
  imageViewerImg.removeAttribute("src");
  if (viewerOpener && typeof viewerOpener.focus === "function") viewerOpener.focus();
  viewerOpener = null;
}

/** In, to VIEWER_ZOOM times the fitted size with the point tapped kept under
    the finger; or back to fitted. */
function zoomViewer(on, at) {
  if (!on) {
    imageViewer.classList.remove("zoomed");
    imageViewerImg.style.width = "";
    return;
  }
  const fitted = imageViewerImg.getBoundingClientRect();
  if (!(fitted.width > 0)) return;              // not drawn yet
  const fx = at ? (at.x - fitted.left) / fitted.width : 0.5;
  const fy = at ? (at.y - fitted.top) / fitted.height : 0.5;
  imageViewerImg.style.width = `${Math.round(fitted.width * VIEWER_ZOOM)}px`;
  imageViewer.classList.add("zoomed");
  const stage = imageViewerStage.getBoundingClientRect();
  const px = at ? at.x - stage.left : stage.width / 2;
  const py = at ? at.y - stage.top : stage.height / 2;
  imageViewerStage.scrollLeft = fx * imageViewerImg.offsetWidth - px;
  imageViewerStage.scrollTop  = fy * imageViewerImg.offsetHeight - py;
}

imageViewerImg.addEventListener("click", e => {
  e.stopPropagation();
  zoomViewer(!imageViewer.classList.contains("zoomed"), { x: e.clientX, y: e.clientY });
});
/* The dark round the picture: out of a zoom, or — fitted — closed. */
imageViewerStage.addEventListener("click", e => {
  if (e.target !== imageViewerStage) return;
  if (imageViewer.classList.contains("zoomed")) zoomViewer(false);
  else closeImageViewer();
});
imageViewerClose.onclick = closeImageViewer;
document.addEventListener("keydown", e => {
  if (e.key === "Escape" && viewingImage()) closeImageViewer();
});

/* ══════════════════════════════════════════════
   PASTE OR DROP A FILE
   ─────────────────────────────────────────────
   On a computer a file reached the chat only through the paperclip menu. A
   picture pasted into the message box — a screenshot, Ctrl+V — is now sent
   as a picture, and files dropped on the chat are sent one after another,
   each as what it is (G.droppedKind). Text pastes as text, as always. And a
   file dropped anywhere else on the page no longer opens in the tab in place
   of the page, which ended the chat.
══════════════════════════════════════════════ */
const dropHint = document.getElementById("dropHint");
let dragDepth = 0;                   // dragenter/leave fire for every child crossed

/** Sends files one after another, each finished before the next begins: as
    `kind` when the person said which (the photo or the file button), else
    each as what it is. */
async function sendFiles(files, kind) {
  for (const file of files) await sendBinary(file, kind || G.droppedKind(file.type));
}

function carriesFiles(e) {
  return Boolean(e.dataTransfer) && Array.from(e.dataTransfer.types || []).includes("Files");
}

function hideDropHint() {
  dragDepth = 0;
  dropHint.classList.add("hidden");
}

messageInput.addEventListener("paste", e => {
  const files = Array.from((e.clipboardData && e.clipboardData.files) || []);
  if (!files.length) return;          // text: pasted as text
  e.preventDefault();
  sendFiles(files);
});

chatScreen.addEventListener("dragenter", e => {
  if (!carriesFiles(e)) return;
  e.preventDefault();
  dragDepth++;
  dropHint.classList.remove("hidden");
});
chatScreen.addEventListener("dragover", e => {
  if (!carriesFiles(e)) return;
  e.preventDefault();
  e.dataTransfer.dropEffect = "copy";
});
chatScreen.addEventListener("dragleave", e => {
  if (!carriesFiles(e)) return;
  if (--dragDepth <= 0) hideDropHint();
});
chatScreen.addEventListener("drop", e => {
  if (!carriesFiles(e)) return;
  e.preventDefault();
  hideDropHint();
  sendFiles(Array.from(e.dataTransfer.files || []));
});
/* Anywhere else, a dropped file would open in the tab in place of the page. */
window.addEventListener("dragover", e => { if (carriesFiles(e)) e.preventDefault(); });
window.addEventListener("drop", e => { if (carriesFiles(e)) e.preventDefault(); });

/* ══════════════════════════════════════════════
   REACTIONS
   ─────────────────────────────────────────────
   A message could only be answered with another message. Now any message —
   text, picture, voice note or file, either side's — takes an emoji: hold it
   with a finger, or right-click it or use the small button beside it with a
   mouse, and a bar of six opens (G.REACTIONS). The one picked shows under
   the message on both screens; picked again, it is taken back; another
   replaces it. One each per message.

   A reaction goes sealed, like everything else said (dcSendE2e) — "reaction"
   is not one of the types accepted in the clear — and arrives as a message
   both sides can name (G.reactionKey) with one of the six, or it is not
   drawn (G.reactionValid). Holding a message on a phone no longer selects
   its text, so the bar copies a text message too.
══════════════════════════════════════════════ */
const reactionBar  = document.getElementById("reactionBar");
const LONG_PRESS_MS = 450;
let reactingTo   = null;     // the message the bar is open for
let pressTimer   = null;     // a finger held on a message
let pressStart   = null;     // where it went down
let swallowClick = null;     // the message whose next click the hold has used

for (const emoji of G.REACTIONS) {
  const choice = document.createElement("button");
  choice.type = "button";
  choice.className = "reaction-choice";
  choice.dataset.emoji = emoji;
  choice.textContent = emoji;
  choice.setAttribute("aria-label", emoji);
  reactionBar.appendChild(choice);
}
const reactionCopy = document.createElement("button");
reactionCopy.type = "button";
reactionCopy.className = "reaction-copy";
reactionCopy.dataset.i18nAria = "copyBtn";
reactionCopy.setAttribute("aria-label", t("copyBtn"));
reactionCopy.appendChild(tablerIcon("copy"));
reactionBar.appendChild(reactionCopy);

/** Lets a message be reacted to, named by `key` (G.reactionKey). A message
    with no name both sides share is left as it was. */
function markReactable(row, key) {
  if (!row || !key) return;
  row.dataset.reactKey = key;
  const open = document.createElement("button");
  open.type = "button";
  open.className = "react-open";
  open.dataset.i18nAria = "react";
  open.setAttribute("aria-label", t("react"));
  open.appendChild(tablerIcon("mood-smile"));
  open.onclick = e => { e.stopPropagation(); openReactionBar(row); };
  row.appendChild(open);
}

/** The newest message of `who`'s with this name. (A guest who opens the same
    invite again starts counting afresh; the newest is the one meant.) */
function findReactRow(who, key) {
  const rows = chatMessages.querySelectorAll(`.bubble-row.${who}[data-react-key="${CSS.escape(key)}"]`);
  return rows.length ? rows[rows.length - 1] : null;
}

/** A text message's words, for Copy; nothing for a picture or a file. */
function reactRowText(row) {
  const bubble = row.querySelector(".bubble");
  return String(row.dataset.reactKey || "").startsWith("t:") && bubble ? bubble.textContent : "";
}

/** The badge under a message: theirs and yours (G.reactionBadge). */
function drawReactions(row) {
  const shown = G.reactionBadge(row.dataset.reactMine || "", row.dataset.reactTheirs || "");
  let badge = row.querySelector(".reactions");
  if (!shown.length) { if (badge) badge.remove(); return; }
  if (!badge) {
    badge = document.createElement("button");
    badge.type = "button";
    badge.className = "reactions";
    badge.onclick = e => { e.stopPropagation(); openReactionBar(row); };
    row.querySelector(".bubble").after(badge);
  }
  badge.textContent = shown.map(s => (s.count > 1 ? `${s.emoji} ${s.count}` : s.emoji)).join(" ");
  badge.classList.toggle("mine", Boolean(row.dataset.reactMine));
}

function openReactionBar(row) {
  reactingTo = row;
  const mine = row.dataset.reactMine || "";
  for (const choice of reactionBar.querySelectorAll(".reaction-choice")) {
    choice.classList.toggle("chosen", choice.dataset.emoji === mine);
  }
  reactionCopy.classList.toggle("hidden", !reactRowText(row));
  reactionBar.classList.remove("hidden");
  /* Over the message, or under it if there is no room above; inside the chat. */
  const area = chatScreen.getBoundingClientRect();
  const box  = (row.querySelector(".bubble") || row).getBoundingClientRect();
  const w = reactionBar.offsetWidth, h = reactionBar.offsetHeight;
  let top = box.top - area.top - h - 6;
  if (top < 70) top = box.bottom - area.top + 6;
  const left = (row.classList.contains("me") ? box.right - w : box.left) - area.left;
  reactionBar.style.left = `${Math.max(8, Math.min(left, area.width - w - 8))}px`;
  reactionBar.style.top  = `${top}px`;
}

function closeReactionBar() {
  if (!reactingTo) return;
  reactingTo = null;
  reactionBar.classList.add("hidden");
}

/** Gives a reaction — or, picked again, takes it back — and tells the other side. */
async function react(row, picked) {
  if (!dcReady() || !e2eReady) { showToast(t("messageNotSent"), "warn"); return; }
  const emoji = G.nextReaction(row.dataset.reactMine || "", picked);
  const sent = await dcSendE2e({ type: "reaction", key: row.dataset.reactKey, mine: row.classList.contains("me"), emoji })
    .catch(() => false);
  if (!sent) { showToast(t("messageNotSent"), "warn"); return; }
  row.dataset.reactMine = emoji;
  drawReactions(row);
}

/** The other side's reaction arrived — on its message or yours. */
function receiveReaction(data) {
  if (!G.reactionValid(data)) return;
  const row = findReactRow(data.mine ? "peer" : "me", data.key);
  if (!row) return;
  row.dataset.reactTheirs = data.emoji;
  drawReactions(row);
  if (data.emoji && !data.mine) {
    announce(I18N[LANG].srReaction(data.emoji));
    noticeArrival();
  }
}

function copyMessage(row) {
  const text = reactRowText(row);
  if (!text) return;
  const done = () => showToast(t("copiedBtn"), "info");
  navigator.clipboard.writeText(text).then(done).catch(() => {
    const field = document.createElement("textarea");
    field.value = text;
    document.body.appendChild(field);
    field.select();
    document.execCommand("copy");
    field.remove();
    done();
  });
}

reactionBar.addEventListener("click", e => {
  const button = e.target.closest("button");
  const row = reactingTo;
  if (!button || !row) return;
  closeReactionBar();
  if (button === reactionCopy) copyMessage(row);
  else react(row, button.dataset.emoji);
});

/* A mouse: right-click a message — the bar, in place of the browser's menu. */
chatMessages.addEventListener("contextmenu", e => {
  const row = e.target.closest(".bubble-row[data-react-key]");
  if (!row) return;
  e.preventDefault();
  if (reactingTo !== row) openReactionBar(row);
});

/* A finger: held still on a message. */
function cancelPress() {
  clearTimeout(pressTimer);
  pressTimer = null;
}
chatMessages.addEventListener("pointerdown", e => {
  if (e.pointerType === "mouse") return;
  const row = e.target.closest(".bubble-row[data-react-key]");
  if (!row || e.target.closest(".react-open, .reactions")) return;
  cancelPress();
  pressStart = { x: e.clientX, y: e.clientY };
  pressTimer = setTimeout(() => { pressTimer = null; swallowClick = row; openReactionBar(row); }, LONG_PRESS_MS);
});
chatMessages.addEventListener("pointermove", e => {
  if (pressTimer && Math.hypot(e.clientX - pressStart.x, e.clientY - pressStart.y) > 10) cancelPress();
});
chatMessages.addEventListener("pointerup", cancelPress);
chatMessages.addEventListener("pointercancel", cancelPress);
/* The finger lifting after a hold is not a tap: it does not open the picture
   or follow the link it was held on. Caught on the way down, before them. */
chatMessages.addEventListener("click", e => {
  const used = swallowClick;
  swallowClick = null;
  if (used && e.target.closest(".bubble-row") === used) { e.preventDefault(); e.stopPropagation(); }
}, true);

/* Closed by a touch anywhere else, Esc, or the chat moving under it. */
document.addEventListener("pointerdown", e => {
  if (reactingTo && !reactionBar.contains(e.target)) closeReactionBar();
}, true);
document.addEventListener("keydown", e => { if (e.key === "Escape") closeReactionBar(); });
chatMessages.addEventListener("scroll", closeReactionBar);

/* ══════════════════════════════════════════════
   BUBBLE RENDERERS
══════════════════════════════════════════════ */

/** A message's words, its web addresses made links (G.splitLinks) that open in
    a new tab, so the chat stays where it is. A web address used to be plain
    text, to be copied out by hand. Built from text and <a> alone, never from
    markup: nothing in a message can become anything but words or an http(s)
    link. Each link says where it really goes when pointed at. */
function fillMessage(el, text) {
  const parts = G.splitLinks(text);
  if (!parts.some(part => part.href)) { el.textContent = text; return; }
  for (const part of parts) {
    if (!part.href) { el.appendChild(document.createTextNode(part.text)); continue; }
    const link = document.createElement("a");
    link.href = part.href;
    link.textContent = part.text;
    link.title = part.href;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    el.appendChild(link);
  }
}

function appendBubble(who, text) {
  const row    = document.createElement("div");
  row.className = `bubble-row ${who}`;
  const bubble = document.createElement("div");
  bubble.className = "bubble";
  fillMessage(bubble, text);
  row.appendChild(bubble);
  const meta = document.createElement("div");
  meta.className = "bubble-meta";
  meta.textContent = now();
  row.appendChild(meta);
  chatMessages.appendChild(row);
  scrollBottom(who === "me");       // what you sent, you see; theirs waits if you are reading
  if (who === "peer") { announce(`${t("srNewMessage")}: ${text}`); noticeArrival(); }
  return row;
}

function resolveImageNow(who, url, name) {
  const row    = document.createElement("div");
  row.className = `bubble-row ${who}`;
  const bubble = document.createElement("div");
  bubble.className = "bubble";
  const img = document.createElement("img");
  img.src = url; img.alt = name;
  img.onclick = () => openImageViewer(url, name);
  bubble.appendChild(img);
  row.appendChild(bubble);
  const meta = document.createElement("div");
  meta.className = "bubble-meta";
  meta.textContent = now();
  row.appendChild(meta);
  chatMessages.appendChild(row);
  scrollBottom(who === "me");
}

/** A voice note's player. One this browser cannot play — a note from a
    browser that records in a format this one does not know — becomes a line
    saying so, with a way to save it, rather than a player saying "Error". */
function voicePlayer(url, name) {
  const audio = document.createElement("audio");
  audio.src = url; audio.controls = true;
  audio.onerror = () => {
    const link = document.createElement("a");
    link.href = url;
    link.download = name || "voice";
    link.textContent = `⚠️ ${t("voiceCantPlay")}`;
    audio.replaceWith(link);
  };
  return audio;
}

function resolveVoiceNow(who, url, name) {
  const row    = document.createElement("div");
  row.className = `bubble-row ${who}`;
  const bubble = document.createElement("div");
  bubble.className = "bubble";
  const wrap = document.createElement("div");
  wrap.className = "voice-bubble";
  wrap.appendChild(tablerIcon("microphone", 18, "var(--accent-text)"));
  wrap.appendChild(voicePlayer(url, name));
  bubble.appendChild(wrap);
  row.appendChild(bubble);
  const meta = document.createElement("div");
  meta.className = "bubble-meta";
  meta.textContent = now();
  row.appendChild(meta);
  chatMessages.appendChild(row);
  scrollBottom(who === "me");
}

function appendImagePlaceholder(who, id, name) {
  const row    = document.createElement("div");
  row.className = `bubble-row ${who}`;
  row.dataset.tid = id;
  const bubble = document.createElement("div");
  bubble.className = "bubble";
  const label = document.createElement("div");
  label.className = "transfer-pending";
  label.style.cssText = "color:var(--muted);font-size:13px";
  label.textContent = `🖼️ ${name || t("image")} — ${t("receiving")}`;
  bubble.appendChild(label);
  const meta = document.createElement("div");
  meta.className = "bubble-meta";
  meta.textContent = now();
  bubble.appendChild(meta);
  row.appendChild(bubble);
  chatMessages.appendChild(row);
  scrollBottom();
}

function resolveImagePlaceholder(id, url, name) {
  const row = findTransferRow(id);
  if (!row) return;
  const bubble = row.querySelector(".bubble");
  const img = document.createElement("img");
  /* Opening it full size is offered only once it has drawn as a picture. One
     that will not draw — a HEIC photo outside Safari, or bytes that are no
     picture at all — is offered as a download instead of a broken image. */
  img.onload  = () => { img.onclick = () => openImageViewer(url, name); };
  img.onerror = () => {
    const link = document.createElement("a");
    link.href = url;
    link.download = name;
    link.textContent = `🖼️ ${name || t("image")} — ${t("download")}`;
    img.replaceWith(link);
  };
  img.src = url; img.alt = name;
  bubble.replaceChildren(img);
  let meta = row.querySelector(".bubble-meta");
  if (!meta) { meta = document.createElement("div"); meta.className = "bubble-meta"; row.appendChild(meta); }
  meta.textContent = now();
  scrollBottom();
}

function appendFileBubble(who, url, name, size, id) {
  const row    = document.createElement("div");
  row.className = `bubble-row ${who}`;
  if (id) row.dataset.tid = id;
  const bubble = document.createElement("div");
  bubble.className = "bubble";
  const fileBubble = document.createElement("div");
  fileBubble.className = "file-bubble";
  const icon = document.createElement("div");
  icon.className = "file-icon";
  icon.appendChild(tablerIcon("file", 22));
  const info = document.createElement("div");
  const fileName = document.createElement("div");
  fileName.className = "file-name";
  fileName.textContent = name;
  const fileSize = document.createElement("div");
  fileSize.className = "file-size";
  fileSize.textContent = fmtBytes(size);
  info.append(fileName, fileSize);
  if (url) {
    const link = document.createElement("a");
    link.href = url;
    link.download = name;
    link.textContent = t("download");
    info.appendChild(link);
  } else {
    const pending = document.createElement("span");
    pending.className = "file-pending transfer-pending";
    pending.style.cssText = "color:var(--muted);font-size:12px";
    pending.textContent = t("receiving");
    info.appendChild(pending);
  }
  fileBubble.append(icon, info);
  bubble.appendChild(fileBubble);
  row.appendChild(bubble);
  const meta = document.createElement("div");
  meta.className = "bubble-meta";
  meta.textContent = now();
  row.appendChild(meta);
  chatMessages.appendChild(row);
  scrollBottom(who === "me");
}

function resolveFileBubble(id, url, name) {
  const row = findTransferRow(id);
  if (!row) return;
  const pending = row.querySelector(".file-pending");
  if (pending) {
    const link = document.createElement("a");
    link.href = url;
    link.download = name;
    link.textContent = t("download");
    pending.replaceWith(link);
  }
}

function appendVoicePlaceholder(who, id) {
  const row    = document.createElement("div");
  row.className = `bubble-row ${who}`;
  row.dataset.tid = id;
  const bubble = document.createElement("div");
  bubble.className = "bubble";
  const vb = document.createElement("div");
  vb.className = "voice-bubble";
  const mic = document.createElement("span");
  mic.textContent = "🎤";
  const pending = document.createElement("span");
  pending.className = "transfer-pending";
  pending.style.cssText = "color:var(--muted);font-size:12px";
  pending.textContent = t("receiving");
  vb.append(mic, pending);
  bubble.appendChild(vb);
  const meta = document.createElement("div");
  meta.className = "bubble-meta";
  meta.textContent = now();
  bubble.appendChild(meta);
  row.appendChild(bubble);
  chatMessages.appendChild(row);
  scrollBottom();
}

function resolveVoicePlaceholder(id, url, name) {
  const row = findTransferRow(id);
  if (!row) return;
  const vb = row.querySelector(".voice-bubble");
  if (!vb) return;
  const mic = document.createElement("span");
  mic.textContent = "🎤";
  vb.replaceChildren(mic, voicePlayer(url, name));
  scrollBottom();
}

function appendSys(text) {
  const el = document.createElement("div");
  el.className = "sys-msg";
  el.textContent = text;
  chatMessages.appendChild(el);
  scrollBottom();
  announce(text);
}

function addAckTick(row, msgId) {
  let meta = row.querySelector(".bubble-meta");
  if (!meta) {
    meta = document.createElement("div");
    meta.className = "bubble-meta";
    row.appendChild(meta);
  }
  const tick = document.createElement("span");
  tick.className = "ack-tick sent";
  tick.textContent = "✓";
  tick.dataset.msgId = msgId;
  meta.appendChild(tick);
}

function markDelivered(row) {
  const tick = row.querySelector(".ack-tick");
  if (tick) { tick.className = "ack-tick delivered"; tick.textContent = "✓✓"; }
}

function now() {
  return new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

/* ── Reading older messages ─────────────────
   Every arrival scrolled the chat to the bottom, even while someone had
   scrolled up to read something earlier: it was pulled away from under them.
   Now the chat stays put while they read, and a "↓ New messages" button over
   the message box says something came; it takes them down. Their own
   messages still go to the bottom (`force`) — they want to see what they
   sent. Reaching the bottom by hand puts the button away too (the scroll
   listener, beside fitToVisibleArea). */
function scrollBottom(force = false) {
  if (force || _stickToBottom) {
    chatMessages.scrollTop = chatMessages.scrollHeight;
    _stickToBottom = true;
    newMessagesBtn.classList.add("hidden");
    return;
  }
  newMessagesBtn.classList.remove("hidden");
}
newMessagesBtn.onclick = () => scrollBottom(true);

/* ══════════════════════════════════════════════
   WHERE ARE YOU — ASKED BY THE OWNER
══════════════════════════════════════════════ */

/* Asked for: the app's owner, talking with their child, wanted a button that
   asks where the child is right now — the place, the battery, the phone.
   Only the owner's device shows it, and the question is signed with the
   owner's key (DC.signWhereAsk), so the other side shows it only if the
   app's own lock checks it: a page of anyone else's making cannot ask.
   The other side always chooses — Share or Not now — and the phone asks for
   the location itself as well. The answer travels sealed in the chat and is
   drawn on both sides, so they see exactly what they shared. Only in a
   checked chat: an unchecked one may have a middleman, and the answer says
   where someone is. */
const WHERE_LOCATION_WAIT_MS = 20000;
const WHERE_LOOKUP_WAIT_MS   = 8000;
/* City and internet provider from the other side's address, looked up by the
   owner's browser; the only place it goes. Allowed in csp.js. */
const WHERE_LOOKUP = "https://ipinfo.io";
let whereAsked = null;        // ours: { nonce } until they answer or say no
let whereAskedHere = null;    // theirs: { nonce } while the choice is on screen

function chatGreen() {
  return G.shieldState({ ready: e2eReady, secure: e2eSecureMode, verified: e2eVerified }) === "ok";
}

/** The button: on the owner's device, in a checked chat. */
function drawWhereBtn() {
  if (!whereBtn) return;
  whereBtn.classList.toggle("hidden", !G.mayAskWhere({ owner: Boolean(ownerKeysHere), green: chatGreen() }));
}

async function askWhere() {
  if (!G.mayAskWhere({ owner: Boolean(ownerKeysHere), green: chatGreen() })) { showToast(t("whereNotGreen"), "warn"); return; }
  const code = e2eVerifyCode;
  const nonce = DC.makeWhereNonce();
  let sig;
  try { sig = await DC.signWhereAsk(ownerKeysHere, code, nonce); }
  catch (_) { showToast(t("messageNotSent"), "error"); return; }
  if (code !== e2eVerifyCode) return;                  // another chat by now
  if (!await dcSendE2e({ type: "where-ask", nonce, sig })) { showToast(t("messageNotSent"), "error"); return; }
  whereAsked = { nonce };
  appendSys(t("whereAsked"));
}

/** Theirs: shown only if the owner signed it, for this chat. */
async function receiveWhereAsk(data) {
  if (!G.whereAskValid(data)) return;
  const code = e2eVerifyCode;
  if (!await DC.checkWhereAsk(OWNER_LOCK, code, data.nonce, data.sig)) return;   // not the owner's: nothing shown
  if (code !== e2eVerifyCode) return;
  if (!chatGreen()) { dcSendE2e({ type: "where-decline", nonce: data.nonce, reason: "unverified" }).catch(() => {}); return; }
  whereAskedHere = { nonce: data.nonce };
  drawWhereChoice("ask");
  noticeArrival();
}

/** The line in the chat: the question with its two buttons, then what became of it. */
function drawWhereChoice(state) {
  let line = chatMessages.querySelector(".where-sys");
  if (state === "ask") {
    if (line) line.remove();                           // asked again: the line moves down
    line = document.createElement("div");
    line.className = "save-sys where-sys";
    chatMessages.appendChild(line);
  }
  if (!line) return;
  const text = document.createElement("span");
  text.textContent = t({ ask: "whereAskText", finding: "whereFinding",
                         declined: "whereNotSharedLine", over: "whereOver" }[state]);
  if (state !== "ask") { line.replaceChildren(text); return; }
  const share = document.createElement("button");
  share.type = "button";
  share.className = "reconnect-sys-btn";
  share.append(tablerIcon("map-pin"), document.createTextNode(t("whereShare")));
  share.onclick = shareWhere;
  const no = document.createElement("button");
  no.type = "button";
  no.className = "reconnect-sys-btn";
  no.textContent = t("whereNotNow");
  no.onclick = declineWhere;
  const actions = document.createElement("div");
  actions.className = "where-sys-actions";
  actions.append(share, no);
  line.replaceChildren(text, actions);
  scrollBottom();
}

async function shareWhere() {
  const asked = whereAskedHere;
  if (!asked) { drawWhereChoice("over"); return; }
  drawWhereChoice("finding");
  const answer = await whereAboutHere();
  if (whereAskedHere !== asked) return;               // the chat ended, or they asked again
  whereAskedHere = null;
  if (!await dcSendE2e({ type: "where-answer", nonce: asked.nonce, ...answer })) { drawWhereChoice("over"); return; }
  /* Quiet on this side: a small "Shared", not the location — so someone
     glancing at the phone cannot read it. The one who shared can still tap to
     see exactly what they sent. */
  drawWhereShared(G.whereAnswer({ nonce: asked.nonce, ...answer }, asked.nonce));
}

/** The responder's side after sharing: the small "Shared" line and a tap to
    see what was sent — the card is drawn only when they ask for it. */
function drawWhereShared(info) {
  const line = chatMessages.querySelector(".where-sys");
  if (!line) return;
  const text = document.createElement("span");
  text.textContent = t("whereSharedLine");
  const review = document.createElement("button");
  review.type = "button";
  review.className = "reconnect-sys-btn";
  review.textContent = t("whereReview");
  review.onclick = () => { review.remove(); drawWhereCard(info, "mine"); };
  const actions = document.createElement("div");
  actions.className = "where-sys-actions";
  actions.append(review);
  line.replaceChildren(text, actions);
  scrollBottom();
}

function declineWhere() {
  const asked = whereAskedHere;
  whereAskedHere = null;
  if (asked) dcSendE2e({ type: "where-decline", nonce: asked.nonce }).catch(() => {});
  drawWhereChoice(asked ? "declined" : "over");
}

/** What this phone can say about itself. Each part is asked on its own, and
    one the browser does not have is left out, never guessed: an iPhone gives
    no battery and no model. */
async function whereAboutHere() {
  const [loc, battery, hints] = await Promise.all([whereLocation(), whereBattery(), whereHints()]);
  const conn = navigator.connection || {};
  return {
    loc, battery,
    os: MY_DEVICE.os, browser: MY_DEVICE.browser,
    model: hints.model || "", osVersion: hints.platformVersion || "",
    net: conn.type || null, speed: conn.effectiveType || null,
    lang: navigator.language || "",
    screen: { w: screen.width, h: screen.height }
  };
}

function whereLocation() {
  return new Promise(resolve => {
    if (!navigator.geolocation) { resolve({ err: "unsupported" }); return; }
    navigator.geolocation.getCurrentPosition(
      p => resolve({ lat: p.coords.latitude, lon: p.coords.longitude, acc: p.coords.accuracy }),
      e => resolve({ err: e && e.code === 1 ? "denied" : e && e.code === 3 ? "timeout" : "unavailable" }),
      { enableHighAccuracy: true, timeout: WHERE_LOCATION_WAIT_MS, maximumAge: 0 });
  });
}

async function whereBattery() {
  try {
    if (!navigator.getBattery) return null;
    const b = await navigator.getBattery();
    return { level: b.level, charging: b.charging };
  } catch (_) { return null; }
}

async function whereHints() {
  try {
    const ua = navigator.userAgentData;
    return ua && ua.getHighEntropyValues ? await ua.getHighEntropyValues(["model", "platformVersion"]) : {};
  } catch (_) { return {}; }
}

/** Ours, answered: kept only if it answers the question we asked. */
function receiveWhereAnswer(data) {
  if (!whereAsked) return;
  const info = G.whereAnswer(data, whereAsked.nonce);
  if (!info) return;
  whereAsked = null;
  const card = drawWhereCard(info, "theirs");
  lookUpPlace(card.querySelector(".where-place"), _lastAddresses && _lastAddresses.remote);
  noticeArrival();
}

function receiveWhereDecline(data) {
  if (!whereAsked || !data || data.nonce !== whereAsked.nonce) return;
  whereAsked = null;
  appendSys(t(data.reason === "unverified" ? "whereDeclinedUnverified" : "whereDeclined"));
}

/** The card: the same on both sides, with the place looked up on the owner's.
    Every value goes in as text — the model and language are the other
    phone's own words. */
function drawWhereCard(info, whose) {
  const card = document.createElement("div");
  card.className = `where-card ${whose}`;
  const title = document.createElement("div");
  title.className = "where-card-title";
  title.append(tablerIcon("map-pin"), document.createTextNode(`${t(whose === "mine" ? "whereMine" : "whereTheirs")} · ${now()}`));
  const list = document.createElement("dl");
  const row = (label, value, extra) => {
    const item = document.createElement("div");
    item.className = "fact";
    const dt = document.createElement("dt");
    dt.textContent = label;
    const dd = document.createElement("dd");
    dd.textContent = value;
    if (extra) dd.append(" ", extra);
    item.append(dt, dd);
    list.append(item);
    return dd;
  };
  const none = t("whereNotAvailable");
  if (info.loc) {
    const map = document.createElement("a");
    map.href = `https://www.google.com/maps?q=${info.loc.lat.toFixed(6)},${info.loc.lon.toFixed(6)}`;
    map.target = "_blank";
    map.rel = "noopener noreferrer";
    map.textContent = t("whereMap");
    row(t("whereLocation"), `${info.loc.lat.toFixed(5)}, ${info.loc.lon.toFixed(5)} (${I18N[LANG].whereAccuracy(info.loc.acc)})`, map);
  } else {
    row(t("whereLocation"), t({ denied: "whereLocDenied", timeout: "whereLocTimeout" }[info.locError] || "whereLocUnavailable"));
  }
  if (whose === "theirs") row(t("wherePlace"), t("whereLookingUp")).classList.add("where-place");
  row(t("whereBattery"), info.battery
    ? `${Math.round(info.battery.level * 100)}%${info.battery.charging ? ` · ${t("whereCharging")}` : ""}` : none);
  row(t("wherePhone"), [DCS.deviceLabel({ os: info.os, browser: info.browser }), info.osVersion, info.model].filter(Boolean).join(" · ") || none);
  row(t("whereNetwork"), [info.net && t(`whereNet_${info.net}`), info.speed].filter(Boolean).join(" · ") || none);
  row(t("whereLanguage"), info.lang || none);
  row(t("whereScreen"), info.screen ? `${info.screen.w}×${info.screen.h}` : none);
  card.append(title, list);
  chatMessages.appendChild(card);
  scrollBottom();
  return card;
}

/** The city and provider for their address, as this side sees it — never one
    they sent. A private address has none to look up. */
async function lookUpPlace(dd, ip) {
  if (!dd) return;
  if (!DCS.isPublicAddress(ip)) { dd.textContent = t(ip ? "wherePlaceLocal" : "whereNotAvailable"); return; }
  try {
    const r = await fetch(`${WHERE_LOOKUP}/${encodeURIComponent(ip)}/json`, {
      credentials: "omit", referrerPolicy: "no-referrer", cache: "no-store",
      ...(AbortSignal.timeout ? { signal: AbortSignal.timeout(WHERE_LOOKUP_WAIT_MS) } : {})
    });
    const place = r.ok ? G.ipPlace(await r.json()) : null;
    dd.textContent = place
      ? `${[...new Set([place.city, place.region, place.country].filter(Boolean))].join(", ")}${place.provider ? ` · ${place.provider}` : ""} (${ip})`
      : `${t("whereNotAvailable")} (${ip})`;
  } catch (_) { dd.textContent = `${t("whereNotAvailable")} (${ip})`; }
}

if (whereBtn) whereBtn.onclick = askWhere;

/* ── My location, sent by choice ─────────────
   Asked for: if the owner can ask where someone is, anyone can also just say
   — "Location" in the attach menu, in any chat. The tap is the choice, and the
   phone asks for its permission too. The location goes sealed like a
   message, and both sides get the same bubble: how sure the phone was, and a
   map to open. The numbers themselves are in the map's link, not on the
   screen, for someone glancing at either phone. In a chat not checked, it
   asks first: someone in between could read it. */
let locationFinding = false;

async function sendLocation(evenUnchecked = false) {
  attachMenu.classList.add("hidden");
  if (!dcReady() || !e2eReady) { showToast(t("messageNotSent"), "warn"); return; }
  if (!chatGreen() && !evenUnchecked) { drawLocationCheck(); return; }
  if (locationFinding) return;
  locationFinding = true;
  showToast(t("locationFinding"), "info");
  const loc = await whereLocation();
  locationFinding = false;
  if (loc.err) {
    showToast(t({ denied: "locationDenied", timeout: "locationTimeout" }[loc.err] || "locationUnavailable"), "warn");
    return;
  }
  const sent = { type: "location", lat: loc.lat, lon: loc.lon, acc: Math.round(loc.acc) };
  if (!await dcSendE2e(sent)) { showToast(t("messageNotSent"), "error"); return; }
  drawLocation("me", G.chatLocation(sent));
}

/** Theirs: drawn if it is a place. */
function receiveLocation(data) {
  const loc = G.chatLocation(data);
  if (!loc) return;
  drawLocation("peer", loc);
  noticeArrival();
}

/** In a chat not checked: said, and asked — Send or Cancel. */
function drawLocationCheck() {
  const old = chatMessages.querySelector(".location-check");
  if (old) old.remove();
  const line = document.createElement("div");
  line.className = "save-sys location-check";
  const text = document.createElement("span");
  text.textContent = t("locationUncheckedAsk");
  const send = document.createElement("button");
  send.type = "button";
  send.className = "reconnect-sys-btn";
  send.append(tablerIcon("map-pin"), document.createTextNode(t("locationSendAnyway")));
  send.onclick = () => { line.remove(); sendLocation(true); };
  const cancel = document.createElement("button");
  cancel.type = "button";
  cancel.className = "reconnect-sys-btn";
  cancel.textContent = t("locationCancel");
  cancel.onclick = () => line.remove();
  const actions = document.createElement("div");
  actions.className = "where-sys-actions";
  actions.append(send, cancel);
  line.append(text, actions);
  chatMessages.appendChild(line);
  scrollBottom();
}

/** The bubble, the same on both sides but for who it says it is. */
function drawLocation(who, loc) {
  const row = document.createElement("div");
  row.className = `bubble-row ${who}`;
  const bubble = document.createElement("div");
  bubble.className = "bubble location-bubble";
  const title = document.createElement("div");
  title.className = "location-title";
  title.append(tablerIcon("map-pin"), document.createTextNode(t(who === "me" ? "locationMine" : "locationTheirs")));
  const sure = document.createElement("div");
  sure.className = "location-acc";
  sure.textContent = I18N[LANG].whereAccuracy(loc.acc);
  const map = document.createElement("a");
  map.className = "location-map";
  map.href = `https://www.google.com/maps?q=${loc.lat.toFixed(6)},${loc.lon.toFixed(6)}`;
  map.target = "_blank";
  map.rel = "noopener noreferrer";
  map.textContent = t("locationOpen");
  bubble.append(title, sure, map);
  const meta = document.createElement("div");
  meta.className = "bubble-meta";
  meta.textContent = now();
  row.append(bubble, meta);
  chatMessages.appendChild(row);
  scrollBottom(who === "me");
}

if (sendLocationBtn) sendLocationBtn.onclick = () => sendLocation();

/* ══════════════════════════════════════════════
   LEAVE A MESSAGE
══════════════════════════════════════════════ */

leaveFileBtn.onclick = () => leaveFile.click();

leaveFile.onchange = () => {
  const f = leaveFile.files[0];
  if (f && f.size > noteFileMaxBytes) {
    setLeaveStatus(I18N[LANG].leaveFileTooBig(noteFileMaxMb()), "err");
    leaveFile.value = "";
    leaveFileName.textContent = "";
    const span = leaveFileBtn.querySelector("span[data-i18n]");
    if (span) span.textContent = t("attachFile");
    return;
  }
  leaveFileName.textContent = f ? `${f.name} (${fmtBytes(f.size)})` : "";
  // Update the text span inside leaveFileBtn
  const span = leaveFileBtn.querySelector("span[data-i18n]");
  if (span) span.textContent = f ? t("changeFile") : t("attachFile");
};

/* A note for the owner — sealed here, see "OWNER INBOX" (sendNote). */
leaveSendBtn.onclick = async () => {
  const msg = leaveMessage.value.trim();
  const lf = leaveFile.files[0];
  if (!msg && !lf) { setLeaveStatus(t("writeFirst"), "err"); return; }
  if (msg.length > DC.NOTE_TEXT_MAX) { setLeaveStatus(I18N[LANG].noteTooLong(DC.NOTE_TEXT_MAX), "err"); return; }
  if (lf && lf.size > noteFileMaxBytes) { setLeaveStatus(I18N[LANG].leaveFileTooBig(noteFileMaxMb()), "err"); return; }
  leaveSendBtn.disabled = true;
  /* The location is the sender's choice: the box is ticked by default, and the
     browser prompts before the position is read. Unticked, nothing is asked;
     denied or unavailable, the note still goes, without it. */
  let loc = null;
  if (leaveLocation && leaveLocation.checked) {
    setLeaveStatus(t("leaveFindingLocation"), "sending");
    const got = await whereLocation();
    if (got && typeof got.lat === "number") loc = { lat: got.lat, lon: got.lon, acc: got.acc };
  }
  setLeaveStatus(t("sending"), "sending");
  try {
    const answer = await sendNote({ name: senderName.value.trim().slice(0, DC.NOTE_NAME_MAX), text: msg, file: lf || null, loc });
    if (answer.ok) {
      setLeaveStatus(t("msgSent"), "ok");
      leaveMessage.value = "";
      senderName.value   = "";
      leaveFile.value    = "";
      leaveFileName.textContent = "";
      const span = leaveFileBtn.querySelector("span[data-i18n]");
      if (span) span.textContent = t("attachFile");
    } else {
      setLeaveStatus(leaveErrorText(answer.code), "err");
    }
  } catch (err) {
    console.error("A note could not be sealed:", err);
    setLeaveStatus(t("noteFailed"), "err");
  } finally {
    leaveSendBtn.disabled = false;
  }
};

/** Why a note was not left, in the user's language. */
function leaveErrorText(code) {
  if (code === "no-inbox")  return t("noteNoInbox");
  if (code === "no-answer") return t("networkErr");
  if (code === "too-many")  return t("noteTooMany");
  if (code === "full" || code === "server-full") return t("noteInboxFull");
  if (code === "too-large") return I18N[LANG].leaveFileTooBig(noteFileMaxMb());
  if (code === "busy")      return t("mailTryLater");
  if (code === "off")       return t("mailFilesOff");
  return t("noteFailed");
}

function setLeaveStatus(text, type) {
  leaveStatus.textContent = text;
  leaveStatus.className   = "leave-status " + type;
}

/* ══════════════════════════════════════════════
   HELPERS
══════════════════════════════════════════════ */

function dcReady() {
  return dataChannel && dataChannel.readyState === "open";
}

function dcSend(obj) {
  if (dcReady()) dataChannel.send(JSON.stringify(obj));
}
