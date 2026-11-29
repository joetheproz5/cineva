const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const app = fs.readFileSync(path.resolve(__dirname, "..", "app.js"), "utf8");

function extract(name) {
  const inline = app.match(new RegExp(`(?:async )?function ${name}\\([^\\n]*\\) \\{[^\\n]*\\}`));
  if (inline) return inline[0];
  const block = app.match(new RegExp(`(?:async )?function ${name}\\([^\\n]*\\)[\\s\\S]*?\\n\\}`));
  if (block) return block[0];
  const arrow = app.match(new RegExp(`const ${name} = [^\\n]*`));
  if (arrow) return arrow[0];
  throw new Error(`Could not extract ${name}`);
}

function storage() {
  const value = {};
  for (const name of ["getItem", "setItem", "removeItem"]) {
    Object.defineProperty(value, name, {
      enumerable:false,
      value:name === "getItem" ? key => Object.prototype.hasOwnProperty.call(value, key) ? value[key] : null
        : name === "setItem" ? (key, item) => { value[key] = String(item); }
        : key => { delete value[key]; }
    });
  }
  return value;
}

function contextFor(functions, extra = {}) {
  const context = { localStorage:storage(), state:{ account:null, user:null }, console, ...extra };
  vm.createContext(context);
  vm.runInContext(functions.join("\n"), context);
  return context;
}

const fullAccount = {
  activeProfileId:"main",
  preferences:{ introEnabled:false, language:"Arabic", maturity:"18+" },
  parentPinHash:"account-pin",
  profiles:[{
    id:"main",
    name:"Alice",
    avatar:"/assets/avatars/red-panda.webp",
    color:"#d3131c",
    pinHash:"profile-pin",
    watchStats:{ version:1, totalSeconds:3600, byTitle:{ "tv:7":{ type:"tv", id:7, seconds:3600 } } }
  }]
};

test("sign-out scrub keeps only the guest-read intro preference", () => {
  const context = contextFor([extract("scrubAccountForGuest")], {
    ACCOUNT_KEY:"seven.account.settings",
    ACCOUNT_OWNER_KEY:"seven.account.owner",
    state:{ account:fullAccount }
  });
  context.localStorage.setItem("seven.account.settings", JSON.stringify(fullAccount));
  context.localStorage.setItem("seven.account.owner", "acct-a");
  context.scrubAccountForGuest();
  const saved = JSON.parse(context.localStorage.getItem("seven.account.settings"));
  assert.deepEqual(saved, { preferences:{ introEnabled:false } });
  assert.equal(context.localStorage.getItem("seven.account.owner"), null);
  const serialized = JSON.stringify(saved);
  assert.doesNotMatch(serialized, /Alice|avatar|pinHash|watchStats|totalSeconds|profiles/);
});

test("guest startup still reads the retained intro preference", () => {
  const context = contextFor([extract("scrubAccountForGuest"), extract("launchIntroEnabled")], {
    ACCOUNT_KEY:"seven.account.settings",
    ACCOUNT_OWNER_KEY:"seven.account.owner",
    SESSION_KEY:"seven.session",
    ACTIVE_PROFILE_CHOICE_PREFIX:"seven.active-profile-choice.",
    state:{ account:fullAccount },
    window:{ SplashSpec:{ soundStorageKey:"seven.startup.sound" } }
  });
  context.localStorage.setItem("seven.account.settings", JSON.stringify(fullAccount));
  context.localStorage.setItem("seven.account.owner", "acct-a");
  context.scrubAccountForGuest();
  assert.equal(context.launchIntroEnabled(), false);
});

test("signing in again restores the full server account and profiles", () => {
  const context = contextFor([
    extract("defaultAccount"),
    extract("hydrateAccount")
  ], {
    ACCOUNT_KEY:"seven.account.settings",
    ACCOUNT_OWNER_KEY:"seven.account.owner",
    DEFAULT_PREFERENCES:{ introEnabled:true, language:"English" },
    EMPTY_SECRET_HASH:"e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
    state:{
      user:{ id:"acct-a", user_metadata:{ seven_account:fullAccount } },
      session:null,
      account:null
    },
    maturityForProfile:() => "18+",
    restoreActiveProfileSelection:() => {},
    saveAccount:() => Promise.resolve(),
    window:{ SEVENSettingsSync:{ attach() {} }, SEVENProfileStats:null }
  });
  context.localStorage.setItem("seven.account.settings", JSON.stringify({ preferences:{ introEnabled:false } }));
  context.hydrateAccount();
  assert.equal(context.state.account.profiles.length, 1);
  assert.equal(context.state.account.profiles[0].name, "Alice");
  assert.equal(context.state.account.profiles[0].avatar, "/assets/avatars/red-panda.webp");
  assert.equal(context.state.account.profiles[0].pinHash, "profile-pin");
  assert.equal(context.state.account.profiles[0].watchStats.totalSeconds, 3600);
  assert.equal(context.state.account.preferences.introEnabled, false);
});
