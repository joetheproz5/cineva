const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const web = path.resolve(__dirname, "..");
const callbackScript = fs.readFileSync(path.join(web, "oauth-callback.js"), "utf8");
const appScript = fs.readFileSync(path.join(web, "app.js"), "utf8");
const windowsShell = fs.readFileSync(path.resolve(web, "..", "Windows", "Seven.Desktop", "MainWindow.xaml.cs"), "utf8");

function runCallback({ search, opener = null, channelAck = false, hasBroadcastChannel = true }) {
  const elements = new Map(["#return-title", "#return-message", "#return-app", "#return-hint"].map(id => [id, {
    textContent:"",
    href:"",
    hidden:true,
    listeners:[],
    addEventListener(...args) { this.listeners.push(args); },
  }]));
  const timeouts = [];
  const channels = [];
  const windowListeners = new Map();
  const location = {
    search,
    pathname:"/oauth-callback.html",
    href:`https://seven.test/oauth-callback.html${search}`,
    origin:"https://seven.test",
    replace(url) { this.replaced = url; },
  };
  const history = { state:null, replaceState(_state, _title, url) {
    this.replaced = url;
    const cleanUrl = new URL(url, location.href);
    location.href = cleanUrl.href;
    location.search = cleanUrl.search;
  } };
  class MockBroadcastChannel {
    constructor(name) { this.name = name; this.closed = false; channels.push(this); }
    postMessage(data) {
      this.message = data;
      if (channelAck) this.onmessage?.({ data:{ type:"seven-social-oauth-callback-received", handoffId:data.handoffId } });
    }
    close() { this.closed = true; }
  }
  const window = {
    opener,
    closed:false,
    close() { this.didClose = true; },
    addEventListener(type, listener) {
      windowListeners.set(type, listener);
      if (type === "message" && opener) opener.onHandoffListener = listener;
    },
    removeEventListener(type, listener) { if (windowListeners.get(type) === listener) windowListeners.delete(type); },
  };
  if (hasBroadcastChannel) window.BroadcastChannel = MockBroadcastChannel;
  const session = new Map([["seven.oauth.provider", "discord"]]);
  const context = {
    URL,
    URLSearchParams,
    location,
    history,
    sessionStorage:{ getItem:key => session.get(key) || null, removeItem:key => session.delete(key) },
    document:{ querySelector:selector => elements.get(selector) },
    window,
    BroadcastChannel:MockBroadcastChannel,
    crypto:{ randomUUID:() => "handoff-test-id" },
    setTimeout(callback) { timeouts.push(callback); return timeouts.length; },
    clearTimeout() {},
    Date,
    Math,
  };
  vm.runInNewContext(callbackScript, context);
  return { elements, timeouts, channels, location, history, window, opener, windowListeners };
}

test("Windows desktop uses the hosted callback and a user-activated SEVEN return link", () => {
  assert.match(appScript, /nativeBridge\?\.desktop\s*\?\s*new URL\("oauth-callback\.html", document\.baseURI\)\.href/);
  assert.match(appScript, /seven-social-oauth-callback-received/);
  assert.match(appScript, /Finish signing in in your browser, then choose Return to SEVEN\./);

  const result = runCallback({ search:"?code=oauth-code-1" });
  assert.equal(result.elements.get("#return-app").hidden, true);
  assert.equal(result.timeouts.length, 1);
  result.timeouts[0]();

  const button = result.elements.get("#return-app");
  const returnUrl = new URL(button.href);
  assert.equal(returnUrl.protocol, "tv.seven.app:");
  assert.equal(returnUrl.hostname, "oauth");
  assert.equal(returnUrl.pathname, "/callback");
  assert.equal(returnUrl.searchParams.get("code"), "oauth-code-1");
  assert.equal(button.hidden, false);
  assert.equal(result.elements.get("#return-title").textContent, "Return to SEVEN");
  assert.equal(result.elements.get("#return-hint").hidden, false);
  assert.equal(result.history.replaced, "/oauth-callback.html");
  assert.equal(result.location.href.includes("oauth-code-1"), false);
  assert.equal(result.location.search, "");
});

test("Windows desktop accepts only the hosted SEVEN callback or the legacy app URI", () => {
  assert.match(windowsShell, /redirect\.IdnHost\.Equals\("seven-9fm\.pages\.dev", StringComparison\.OrdinalIgnoreCase\)/);
  assert.match(windowsShell, /redirect\.AbsolutePath\.Equals\("\/oauth-callback\.html", StringComparison\.Ordinal\)/);
  assert.match(windowsShell, /redirect\.IsDefaultPort/);
  assert.match(windowsShell, /redirect\.Query\.Length == 0/);
  assert.match(windowsShell, /redirect\.Fragment\.Length == 0/);
  assert.match(windowsShell, /return nativeCallback \|\| hostedCallback;/);
  assert.match(windowsShell, /SEVEN rejected the sign-in return address/);
});

test("the existing PWA opener still receives and closes its OAuth popup", () => {
  let result;
  let received;
  const opener = { closed:false, postMessage(callback, origin) {
    received = { callback, origin };
    this.onHandoffListener?.({
      origin:"https://seven.test",
      data:{ type:"seven-social-oauth-callback-received", handoffId:callback.handoffId },
    });
  } };
  result = runCallback({ search:"?code=pwa-code", opener });
  assert.equal(received.callback.code, "pwa-code");
  assert.equal(received.callback.provider, "discord");
  assert.equal(received.origin, "https://seven.test");
  assert.equal(result.window.didClose, true);
  assert.equal(result.channels.length, 0);
  assert.equal(result.timeouts.length, 1);
});

test("a PWA BroadcastChannel receiver acknowledges delivery before the fallback appears", () => {
  const result = runCallback({ search:"?code=pwa-channel-code", channelAck:true });
  assert.equal(result.channels.length, 1);
  assert.equal(result.channels[0].closed, true);
  assert.equal(result.window.didClose, true);
  assert.equal(result.elements.get("#return-title").textContent, "Sign-in sent to SEVEN");
  assert.equal(result.elements.get("#return-app").hidden, true);
  assert.equal(result.timeouts.length, 1);
});

test("a provider error hands back to SEVEN without placing a code in the return URL", () => {
  const result = runCallback({ search:"?error=access_denied&code=partial", hasBroadcastChannel:false });
  const button = result.elements.get("#return-app");
  const returnUrl = new URL(button.href);
  assert.equal(returnUrl.searchParams.get("error"), "oauth_failed");
  assert.equal(returnUrl.searchParams.has("code"), false);
  assert.equal(result.elements.get("#return-title").textContent, "Sign-in could not finish");
  assert.equal(button.hidden, false);
});
