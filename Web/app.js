const TMDB_IMAGE = "https://image.tmdb.org/t/p/w500";
const TMDB_BACKDROP = "https://image.tmdb.org/t/p/original";
let titleMenuSequence = 0;
const TMDB_STILL = "https://image.tmdb.org/t/p/w780";
const POSTER_FALLBACK = "/assets/poster-placeholder.svg";
const STILL_FALLBACK = "/assets/still-placeholder.svg";
const PROFILE_FALLBACK = "/assets/profile-placeholder.svg";
const FEATURED_ID = 71712;
const DOWNLOAD_URL = "https://seven-9fm.pages.dev/download";
const RELEASE_ALERTS_API = "https://seven-release-alerts.trexghaoui.workers.dev";
const RELEASE_DEVICE_TOKEN_KEY = "seven.release-alerts.device-token";
const app = document.querySelector("#app");
window.SEVENBottomSheet = (() => {
  const focusableSelector = "a[href],button:not(:disabled),input:not(:disabled),select:not(:disabled),textarea:not(:disabled),[tabindex]:not([tabindex='-1'])";
  const transitionTime = element => {
    const style = getComputedStyle(element);
    const durations = style.transitionDuration.split(",").map(value => value.trim());
    const delays = style.transitionDelay.split(",").map(value => value.trim());
    const ms = value => value.endsWith("ms") ? Number.parseFloat(value) || 0 : (Number.parseFloat(value) || 0) * 1000;
    return Math.max(0, ...durations.map((duration, index) => ms(duration) + ms(delays[index % Math.max(1, delays.length)] || "0s")));
  };
  const visibleFocusable = panel => [...panel.querySelectorAll(focusableSelector)].filter(element => element.getClientRects().length && getComputedStyle(element).visibility !== "hidden");
  function open({ overlay, panel = overlay?.querySelector(".seven-bottom-sheet-panel"), opener = document.activeElement, initialFocus } = {}) {
    if (!overlay || !panel) return null;
    let closing = false, closed = false, timer = 0;
    const returnFocus = opener instanceof HTMLElement ? opener : null;
    if (!panel.hasAttribute("role")) panel.setAttribute("role", "dialog");
    if (!panel.hasAttribute("tabindex")) panel.tabIndex = -1;
    panel.setAttribute("aria-modal", "true");
    overlay.classList.remove("is-closing");
    overlay.classList.remove("is-open");
    overlay.removeAttribute("aria-hidden");
    overlay.inert = false;
    const finish = () => {
      if (closed) return;
      closed = true;
      clearTimeout(timer);
      overlay.removeEventListener("click", onBackdrop);
      document.removeEventListener("keydown", onKeydown, true);
      overlay.remove();
      if (returnFocus?.isConnected && !returnFocus.disabled) returnFocus.focus({ preventScroll:true });
    };
    const close = () => {
      if (closing) return;
      closing = true;
      overlay.classList.add("is-closing");
      overlay.classList.remove("is-open");
      overlay.setAttribute("aria-hidden", "true");
      overlay.inert = true;
      const wait = transitionTime(panel);
      if (!wait) { finish(); return; }
      const onTransitionEnd = event => {
        if (event.target !== panel) return;
        panel.removeEventListener("transitionend", onTransitionEnd);
        finish();
      };
      panel.addEventListener("transitionend", onTransitionEnd);
      timer = window.setTimeout(() => { panel.removeEventListener("transitionend", onTransitionEnd); finish(); }, wait + 60);
    };
    const onBackdrop = event => { if (event.target === overlay) close(); };
    const onKeydown = event => {
      if (event.key === "Escape") { event.preventDefault(); close(); return; }
      if (event.key !== "Tab") return;
      const elements = visibleFocusable(panel);
      if (!elements.length) { event.preventDefault(); panel.focus(); return; }
      const first = elements[0], last = elements[elements.length - 1];
      if (event.shiftKey && (document.activeElement === first || !panel.contains(document.activeElement))) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && (document.activeElement === last || !panel.contains(document.activeElement))) { event.preventDefault(); first.focus(); }
    };
    overlay.addEventListener("click", onBackdrop);
    document.addEventListener("keydown", onKeydown, true);
    requestAnimationFrame(() => {
      if (closing || closed) return;
      getComputedStyle(panel).transform;
      overlay.classList.add("is-open");
      const target = typeof initialFocus === "string" ? panel.querySelector(initialFocus) : initialFocus;
      (target || visibleFocusable(panel)[0] || panel).focus({ preventScroll:true });
    });
    return { close, overlay, panel };
  }
  return { open };
})();
const APP_ROUTE_STATE_KEYS = ["movie", "series", "person", "personBackRoute", "player", "selectedSeason", "episodes", "episodesSeriesId", "episodesSeason", "seriesNext", "seriesNextSeriesId", "trailer", "search", "searchResults", "searchFilter", "searchView", "browse", "allCatalog", "exploreView", "mSearch", "mSearchReturn", "forYou", "historyReturn", "historyFilter", "myListReturn", "myListFilter", "myListSort", "watchlistReturn", "watchlistView", "trackerWeek", "watchlistFilter", "watchlistSort", "accountReturn", "profileDraft", "profileEditorIsNew", "profileSettingsCategory", "profileSettingsReturn", "onboardingStep", "onboardingDraft", "titleDiscovery", "franchise"];
const SETTINGS_PAGE_TRANSITION = Object.freeze({ phoneBreakpointPx:768, phoneDurationMs:320, phoneEasing:"cubic-bezier(0.32,0.72,0,1)", desktopDurationMs:220, desktopEasing:"cubic-bezier(0.22,1,0.36,1)", desktopExitDurationMs:100, reducedDurationMs:100, safetyTimeoutMs:400, phoneOutgoingOffset:"-28%", phoneDimOpacity:0.3, desktopOffsetPx:12 });
const appRouteSnapshots = new Map();
let appNavigationIndex = 0, appNavigationReady = false, appNavigationRestoring = false, appNavigationIdentity = "";
let settingsTransitionIntent = null, settingsTransitionActive = null, settingsToastAfterTransition = "";
let searchRequest = 0;
let catalogRecoveryScheduled = false;
let coverflowResizeTimer;
let coverflowViewportWidth = window.innerWidth;
let sessionRefreshTimer;
let sessionRefreshPromise;
let sessionRestorePromise = null;
let deferredInstallPrompt;
const continuePosterRepairs = new Set();
const state = { featured: null, featuredPool: [], featuredIndex: 0, heroTimer: null, catalog: {}, newEpisodes: [], releaseReminders: new Set(), releaseRemindersLoaded: false, releaseVapidKey: null, releaseVapidKeyPromise: null, route: "home", search: "", user: null, session: null, account: null, activeProfileSource:null, profileGateSelectionPending:null, accountProgress: [], myList: [], watchlist: [], watchlistOwnerId: null, watchlistProfileId: null, watchlistLoaded: false, watchlistLoading: false, watchlistLoadSequence:0, watchlistMutationVersion:0, watchlistError: null, watchlistFilter: "all", watchlistSort: "recent", watchlistPending: new Set(), watchlistTargets:new Map(), movie: null, person: null, personBackRoute: "home", trailer: null, seriesNextSeriesId:null, progressTimer: null, pendingProgress: null, playerContextKey: null, pendingEpisodeCompletion: null, startupReady: false, introAnimationComplete: false, introExitStarted: false, introSkipRequested:false, introHandle: null, introSafetyTimer: null, introScreenFadeTimer: null, footerScrollFrame: 0, watchStatsSyncTimer: null, watchStatsSyncPromise: null, watchStatsSyncPending: false };
let profileGateLayoutAbortController = null;
state.guestImportPending = null;
state.guestImportPromptShown = false;
const GUEST_IMPORT_POLICY = "ask";
const GUEST_IMPORT_STORAGE_PREFIX = "seven.progress.guest-import.";
function guestImportStorageKey(userId) { return `${GUEST_IMPORT_STORAGE_PREFIX}${userId}`; }
function readPendingGuestImport(userId) { try { const saved = JSON.parse(localStorage.getItem(guestImportStorageKey(userId)) || "null"); return saved && Array.isArray(saved.keys) ? { userId:String(userId), keys:new Set(saved.keys), owner:saved.owner || null } : null; } catch { return null; } }
function savePendingGuestImport(pending) { try { localStorage.setItem(guestImportStorageKey(pending.userId), JSON.stringify({ keys:[...pending.keys], owner:pending.owner || null })); } catch {} }
// Page scroll locks are reference-counted by owner so a dialog, the mobile
// search page, or a title overlay can never leave <body> permanently fixed.
const pageScrollLockOwners = new Set();
let pageScrollLockSnapshot = null;
function lockPageScroll(owner) {
  if (!owner) return;
  pageScrollLockOwners.add(owner);
  if (pageScrollLockOwners.size > 1) return;
  pageScrollLockSnapshot = {
    body: document.body.style.getPropertyValue("overflow"),
    root: document.documentElement.style.getPropertyValue("overflow")
  };
  document.body.style.setProperty("overflow", "hidden");
  document.documentElement.style.setProperty("overflow", "hidden");
}
function unlockPageScroll(owner) {
  if (owner) pageScrollLockOwners.delete(owner); else pageScrollLockOwners.clear();
  if (pageScrollLockOwners.size || !pageScrollLockSnapshot) return;
  const snapshot = pageScrollLockSnapshot;
  pageScrollLockSnapshot = null;
  if (snapshot.body) document.body.style.setProperty("overflow", snapshot.body);
  else document.body.style.removeProperty("overflow");
  if (snapshot.root) document.documentElement.style.setProperty("overflow", snapshot.root);
  else document.documentElement.style.removeProperty("overflow");
}
// Last-resort recovery for a render that replaced #app while a modal or menu
// still held the page lock (for example an async title-page refresh).
function repairPageScrollState() {
  if (document.querySelector(".modal, .title-portal-layer, .msearch-page, .seven-intro, .screen-time-block")) return;
  if (document.body.style.getPropertyValue("overflow") === "hidden" || document.documentElement.style.getPropertyValue("overflow") === "hidden") unlockPageScroll();
  const appScreen = document.getElementById("app");
  if (appScreen?.hasAttribute("inert") && !document.querySelector(".seven-intro")) {
    appScreen.removeAttribute("inert");
    appScreen.removeAttribute("aria-hidden");
    appScreen.style.removeProperty("pointer-events");
  }
}
window.addEventListener("pageshow", () => requestAnimationFrame(repairPageScrollState));
const playbackWatch = { sample:null, buffered:0, bufferType:null, accessToken:null, batch:null, sending:false, timer:null };
const SESSION_KEY = "cineva.supabase.session";
const SESSION_REFRESH_LOCK = "seven-auth-session-refresh";
const PENDING_EMAIL_VERIFICATION_KEY = "seven.auth.pending-email-verification";
const VERIFIED_EMAIL_KEY = "seven.auth.email-verified";
const ACCOUNT_KEY = "seven.account.settings";
const ACCOUNT_OWNER_KEY = "seven.account.owner";
const ACTIVE_PROFILE_CHOICE_PREFIX = "seven.active-profile-choice.";
const MY_LIST_KEY = "seven.my-list";
const WATCHLIST_STORAGE_PREFIX = "seven.account.watchlist.";
const PROFILE_WATCHLIST_STORAGE_PREFIX = "seven.profile.watchlist.";
const DISPLAY_LANGUAGES = { English:"en-US", Arabic:"ar-SA", French:"fr-FR" };
const UI_STRINGS = {
  Arabic: {
    "Coming":"قريباً", "Out today":"متاح اليوم",
    "Release dates from TMDB":"مواعيد الإصدار من TMDB", "Releases":"موعد الإصدار", "Remind me":"ذكّرني", "Reminder set":"تم ضبط التذكير", "Notify on this device":"أرسل تنبيهاً إلى هذا الجهاز", "Release alerts are not supported in this browser. Try an installed PWA or a supported browser.":"تنبيهات الإصدار غير مدعومة في هذا المتصفح. جرّب تثبيت التطبيق أو استخدام متصفح يدعمها.", "Allow notifications to get release alerts.":"اسمح بالإشعارات لتلقي تنبيهات الإصدار.", "Notification permission is blocked. Change it in your browser settings.":"تم حظر الإشعارات. غيّر الإعداد من إعدادات المتصفح.", "Release alerts are not connected yet. Try again in a moment.":"لم يتم الاتصال بتنبيهات الإصدار بعد. حاول مجدداً بعد قليل.", "We’ll notify this device when the listed release date arrives.":"سنرسل تنبيهاً إلى هذا الجهاز عند حلول موعد الإصدار المسجل.", "Release reminder removed.":"تمت إزالة تذكير الإصدار.",
    "Home":"الرئيسية", "For You":"مخصص لك", "Movies":"أفلام", "Series":"مسلسلات", "Favourites":"المفضلة", "Favs":"المفضلة",
    "Titles, movies, series":"عناوين، أفلام، مسلسلات", "Account":"الحساب", "Search":"بحث",
    "Play something":"شغّل شيئاً", "We’ll pick a trailer for you":"سنختار لك إعلاناً تشويقياً",
    "Not sure what to watch?":"لا تعرف ماذا تشاهد؟", "Swipe through trailers and find something new.":"تصفح الإعلانات التشويقية واكتشف شيئاً جديداً.",
    "WHO’S WATCHING?":"من يشاهد؟", "Choose a profile":"اختر ملفاً شخصياً", "Manage profiles":"إدارة الملفات",
    "You're offline":"أنت غير متصل", "NO CONNECTION":"لا يوجد اتصال", "Try again":"حاول مجدداً",
    "SEVEN needs an internet connection to load titles and your profiles. Check your network and try again.":"يحتاج SEVEN إلى اتصال بالإنترنت لتحميل العناوين وملفاتك الشخصية. تحقق من اتصالك وحاول مجدداً.",
    "Profiles":"الملفات الشخصية", "Your SEVEN":"SEVEN الخاص بك", "Playback":"التشغيل", "Security":"الأمان", "Categories":"الفئات",
    "Browse":"تصفح", "Watching now":"يشاهد الآن", "Settings":"الإعدادات", "Switch profile":"تبديل الملف الشخصي", "All settings":"كل الإعدادات",
    "Profile & parental controls":"الملف الشخصي والرقابة الأبوية", "Viewing experience":"تجربة المشاهدة", "Activity & privacy":"النشاط والخصوصية", "Settings saved.":"تم حفظ الإعدادات.", "Allow browser notifications to enable episode alerts.":"اسمح بإشعارات المتصفح لتفعيل تنبيهات الحلقات.", "Your profile":"ملفك الشخصي", "Create a profile":"إنشاء ملف شخصي", "CURRENT PROFILE":"الملف الحالي", "PROFILE SETTINGS":"إعدادات الملف الشخصي", "Choose a profile name and avatar.":"اختر اسم الملف والصورة الرمزية.", "Choose what this profile can discover and watch.":"اختر ما يمكن لهذا الملف اكتشافه ومشاهدته.", "Make playback fit your preferences.":"خصص التشغيل حسب تفضيلاتك.", "Choose the language and content you want to see.":"اختر اللغة والمحتوى الذي تريد مشاهدته.", "Review saved titles, ratings, and watch history.":"راجع العناوين المحفوظة والتقييمات وسجل المشاهدة.", "Protect the profile and manage account access.":"احمِ الملف وأدر الوصول إلى الحساب.", "Manage each profile's details and viewing limits.":"أدر تفاصيل كل ملف وحدود المشاهدة.", "Manage people, playback, and privacy for this profile.":"أدر الأشخاص والتشغيل والخصوصية لهذا الملف.",
    "Activity":"النشاط", "Viewing preferences":"تفضيلات المشاهدة", "Security and privacy":"الأمان والخصوصية",
    "Who’s watching?":"من يشاهد؟",
    "Profile stats":"إحصائيات الملف", "Favourites":"المفضلة", "Viewing activity":"نشاط المشاهدة", "Your ratings":"تقييماتك", "Not for me":"ليس عني",
    "Change password":"تغيير كلمة المرور", "Install SEVEN":"تثبيت SEVEN", "Clear viewing history":"مسح سجل المشاهدة", "Sign out":"تسجيل الخروج",
    "Change":"تغيير", "Install":"تثبيت", "Clear":"مسح", "Sign out ":"", "Open":"فتح", "View":"عرض", "Delete":"حذف", "Save changes":"حفظ التغييرات", "Create profile":"إنشاء ملف",
    "Edit this profile":"تعديل هذا الملف", "Family controls":"تحكم الأسرة", "Language & display":"اللغة والعرض", "Your SEVEN activity":"نشاطك في SEVEN", "Privacy & security":"الخصوصية والأمان",
    "Autoplay next episode":"تشغيل الحلقة التالية تلقائياً", "Cinematic intro":"المقدمة السينمائية", "Autoplay spotlight":"تشغيل الدور تلقائياً", "New episode alerts":"تنبيهات الحلقات الجديدة",
    "Maturity setting":"تصنيف العم", "Display language":"لغة العرض",
    "Kids profile":"ملف أطفال", "Screen time limit":"حد وقت الشاشة", "Daily limit":"الحد اليومي", "Show movies":"عرض الأفلام", "Show series":"عرض المسلسلات", "Preferred player":"مشغل الفيديو المفضل",
    "Profile PIN":"رمز الملف الشخصي", "Parent access code":"رمز الوصول الأبوي",
    "Set a profile PIN":"تعيين رمز الملف", "Change profile PIN":"تغيير رمز الملف",
    "SCREEN TIME":"وقت الشاشة", "Time's up for today":"انتهى الوقت لهذا اليوم", "Parent access code ":"رمز الوصول الأبوي",
    "Unlock options":"فتح الخيارات", "+30 min":"+30 دقيقة", "+1 hour":"+1 ساعة", "Off for today":"إيقاف لهذا اليوم",
    "Watch now":"شاهد الآن", "Next trailer":"الإعلان التالي", "Next episode":"الحلقة التالية", "Back":"رجوع",
    "Continue watching":"متابعة المشاهدة", "New episodes":"حلقات جديدة", "Trending now":"الأكثر رواجاً الآن", "New movies":"أفلام جديدة", "New series":"مسلسلات جديدة", "Popular movies":"أفلام شائعة", "Popular series":"مسلسلات شائعة", "Coming soon":"قريباً", "All-time greats":"الأعظم على الإطلاق", "Action & adventure":"أكشن ومغامرة",
    "RECENT SEARCHES":"عمليات البحث الأخيرة", "Top searches":"الأكثر بحثاً", "Clear":"مسح",
    "Password updated.":"تم تحديث كلمة المرور.", "Done":"تم"
  },
  French: {
    "Release dates from TMDB":"Dates de sortie TMDB", "Releases":"Sortie le", "Remind me":"Me prévenir", "Reminder set":"Rappel activé", "Notify on this device":"Notifier cet appareil", "Release alerts are not supported in this browser. Try an installed PWA or a supported browser.":"Les alertes ne sont pas prises en charge par ce navigateur. Installez la PWA ou utilisez un navigateur compatible.", "Allow notifications to get release alerts.":"Autorisez les notifications pour recevoir les alertes de sortie.", "Notification permission is blocked. Change it in your browser settings.":"Les notifications sont bloquées. Modifiez ce réglage dans votre navigateur.", "Release alerts are not connected yet. Try again in a moment.":"Les alertes ne sont pas encore connectées. Réessayez dans un instant.", "We’ll notify this device when the listed release date arrives.":"Cet appareil sera averti à la date de sortie indiquée.", "Release reminder removed.":"Rappel de sortie supprimé.",
    "Coming":"À venir", "Out today":"Disponible aujourd’hui",
    "Home":"Accueil", "For You":"Pour vous", "Movies":"Films", "Series":"Séries", "Favourites":"Favoris", "Favs":"Favoris",
    "Titles, movies, series":"Titres, films, séries", "Account":"Compte", "Search":"Rechercher",
    "Play something":"Lancer quelque chose", "We’ll pick a trailer for you":"On choisit une bande-annonce pour vous",
    "Not sure what to watch?":"Vous ne savez pas quoi regarder ?", "Swipe through trailers and find something new.":"Parcourez les bandes-annonces et découvrez.",
    "WHO’S WATCHING?":"QUI REGARDE ?", "Choose a profile":"Choisir un profil", "Manage profiles":"Gérer les profils",
    "You're offline":"Vous êtes hors ligne", "NO CONNECTION":"AUCUNE CONNEXION", "Try again":"Réessayer",
    "SEVEN needs an internet connection to load titles and your profiles. Check your network and try again.":"SEVEN nécessite une connexion Internet pour charger les titres et vos profils. Vérifiez votre réseau et réessayez.",
    "Profiles":"Profils", "Your SEVEN":"Votre SEVEN", "Playback":"Lecture", "Security":"Sécurité", "Categories":"Catégories",
    "Browse":"Parcourir", "Watching now":"En cours", "Settings":"Paramètres", "Switch profile":"Changer de profil", "All settings":"Tous les paramètres",
    "Profile & parental controls":"Profil et contrôle parental", "Viewing experience":"Expérience de visionnage", "Activity & privacy":"Activité et confidentialité", "Settings saved.":"Paramètres enregistrés.", "Allow browser notifications to enable episode alerts.":"Autorisez les notifications du navigateur pour activer les alertes.", "Your profile":"Votre profil", "Create a profile":"Créer un profil", "CURRENT PROFILE":"PROFIL ACTUEL", "PROFILE SETTINGS":"PARAMÈTRES DU PROFIL", "Choose a profile name and avatar.":"Choisissez un nom et un avatar.", "Choose what this profile can discover and watch.":"Choisissez le contenu que ce profil peut découvrir et regarder.", "Make playback fit your preferences.":"Personnalisez la lecture selon vos préférences.", "Choose the language and content you want to see.":"Choisissez la langue et les contenus à afficher.", "Review saved titles, ratings, and watch history.":"Consultez les titres enregistrés, les notes et l'historique.", "Protect the profile and manage account access.":"Protégez le profil et gérez l'accès au compte.", "Manage each profile's details and viewing limits.":"Gérez les détails et les limites de chaque profil.", "Manage people, playback, and privacy for this profile.":"Gérez les profils, la lecture et la confidentialité.",
    "Activity":"Activité", "Viewing preferences":"Préférences de lecture", "Security and privacy":"Sécurité et confidentialité",
    "Who’s watching?":"Qui regarde ?",
    "Profile stats":"Statistiques du profil", "Favourites":"Favoris", "Viewing activity":"Activité de visionnage", "Your ratings":"Vos notes", "Not for me":"Pas pour moi",
    "Change password":"Changer le mot de passe", "Install SEVEN":"Installer SEVEN", "Clear viewing history":"Effacer l'historique", "Sign out":"Se déconnecter",
    "Change":"Changer", "Install":"Installer", "Clear":"Effacer", "Open":"Ouvrir", "View":"Voir", "Delete":"Supprimer", "Save changes":"Enregistrer", "Create profile":"Créer le profil",
    "Edit this profile":"Modifier ce profil", "Family controls":"Contrôles familiaux", "Language & display":"Langue et affichage", "Your SEVEN activity":"Votre activité SEVEN", "Privacy & security":"Confidentialité et sécurité",
    "Autoplay next episode":"Lecture auto. épisode suivant", "Cinematic intro":"Intro cinématique", "Autoplay spotlight":"Rotation de la une", "New episode alerts":"Alertes nouveaux épisodes",
    "Maturity setting":"Classification", "Display language":"Langue d'affichage",
    "Kids profile":"Profil enfant", "Screen time limit":"Limite de temps d'écran", "Daily limit":"Limite quotidienne", "Show movies":"Afficher les films", "Show series":"Afficher les séries", "Preferred player":"Lecteur préféré",
    "Profile PIN":"Code du profil", "Parent access code":"Code d'accès parental",
    "Set a profile PIN":"Définir un code", "Change profile PIN":"Changer le code",
    "SCREEN TIME":"TEMPS D'ÉCRAN", "Time's up for today":"Le temps est écoulé pour aujourd'hui",
    "Unlock options":"Débloquer les options", "+30 min":"+30 min", "+1 hour":"+1 heure", "Off for today":"Désactivé aujourd'hui",
    "Watch now":"Regarder", "Next trailer":"BA suivante", "Next episode":"Épisode suivant", "Back":"Retour",
    "Continue watching":"Reprendre", "New episodes":"Nouveaux épisodes", "Trending now":"Tendances", "New movies":"Nouveaux films", "New series":"Nouvelles séries", "Popular movies":"Films populaires", "Popular series":"Séries populaires", "Coming soon":"Prochainement", "All-time greats":"Les grands classiques", "Action & adventure":"Action et aventure",
    "RECENT SEARCHES":"RECHERCHES RÉCENTES", "Top searches":"Recherches populaires", "Clear":"Effacer",
    "Password updated.":"Mot de passe mis à jour.", "Done":"Terminé"
  }
};
function t(text) { return UI_STRINGS[currentPreferences().language]?.[text] ?? text; }
Object.assign(UI_STRINGS.French, { "Checking age rating…":"Vérification de la classification…", "Not available for this profile":"Indisponible pour ce profil", "This title will open once its rating is checked.":"Ce titre s’ouvrira après vérification de sa classification.", "We couldn’t verify a US age rating for this title. Unrated titles stay hidden on restricted profiles.":"La classification américaine de ce titre est indisponible. Les titres non classifiés restent masqués sur les profils restreints.", "This profile’s content settings don’t allow this title.":"Les paramètres de contenu de ce profil n’autorisent pas ce titre.", "Back to Home":"Retour à l’accueil" });
Object.assign(UI_STRINGS.Arabic, { "Checking age rating…":"جارٍ التحقق من التصنيف العمري…", "Not available for this profile":"غير متاح لهذا الملف الشخصي", "This title will open once its rating is checked.":"سيفتح هذا العنوان بعد التحقق من تصنيفه العمري.", "We couldn’t verify a US age rating for this title. Unrated titles stay hidden on restricted profiles.":"تعذّر التحقق من التصنيف العمري الأمريكي لهذا العنوان. تبقى العناوين غير المصنفة مخفية في الملفات المقيّدة.", "This profile’s content settings don’t allow this title.":"إعدادات المحتوى لهذا الملف لا تسمح بهذا العنوان.", "Back to Home":"العودة إلى الرئيسية" });
function applyLocale() {
  const language = currentPreferences().language || "English";
  document.documentElement.lang = { English:"en", Arabic:"ar", French:"fr" }[language] || "en";
  document.documentElement.dir = language === "Arabic" ? "rtl" : "ltr";
}
const DEFAULT_PREFERENCES = { autoplayNext:false, autoplayPreviews:true, episodeAlerts:false, maturity:"18+", language:"English", familySafe:false, favoriteGenres:[], contentMix:"both", blockScary:false, searchEnabled:true, moviesEnabled:true, seriesEnabled:true, introEnabled:true, playerProvider:"cinesrc" };
const PLAYER_PROVIDERS = Object.freeze(["cinesrc", "vidfast"]);
const PLAYER_PROVIDER_LABELS = Object.freeze({ cinesrc:"CineSrc 4K", vidfast:"VidFast 4K" });
const PLAYER_DEFAULT_PROVIDER = "cinesrc";
function preferencePlayerProvider(provider) { return PLAYER_PROVIDERS.includes(provider) ? provider : PLAYER_DEFAULT_PROVIDER; }
function playerProviderOptionsHTML(selectedProvider) { return PLAYER_PROVIDERS.map(provider => `<option value="${provider}" ${provider === preferencePlayerProvider(selectedProvider) ? "selected" : ""}>${PLAYER_PROVIDER_LABELS[provider]}</option>`).join(""); }
const UP_NEXT_POLICY = "after-latest";
const PREVIOUS_EPISODE_WATCHED_PERCENT = 50;
const NEXT_EPISODE_CONFIRMATION_PERCENT = 25;
function selectedPlayerProvider() { const activeParty = typeof party === "undefined" ? null : party, partyProvider = activeParty?.code && activeParty.role === "guest" && activeParty.following ? activeParty.provider : null; if (PLAYER_PROVIDERS.includes(partyProvider)) return partyProvider; const fallback = preferencePlayerProvider(currentPreferences().playerProvider), player = state.route === "player" ? state.player : null; if (PLAYER_PROVIDERS.includes(player?.providerOverride)) return player.providerOverride; return window.SEVENPlayerSecurity?.preferredTitleProvider(player, fallback) || fallback; }
function playbackProgressPercent(record = {}) { const duration = Number(record.duration), currentTime = Number(record.currentTime), savedProgress = Number(record.progress); if (Number.isFinite(duration) && duration > 0 && Number.isFinite(currentTime) && currentTime >= 0) return Math.min(100, currentTime / duration * 100); return Number.isFinite(savedProgress) ? Math.min(100, Math.max(0, savedProgress)) : 0; }
function isDirectNextEpisode(previous, current) { return previous?.type === "tv" && current?.type === "tv" && Number(previous.id) === Number(current.id) && Number(previous.season) === Number(current.season) && Number(current.episode) === Number(previous.episode) + 1; }
function shouldConfirmPreviousEpisode(previous, current, previousRecord, currentProgress) { return isDirectNextEpisode(previous, current) && playbackProgressPercent(previousRecord) >= PREVIOUS_EPISODE_WATCHED_PERCENT && Number(currentProgress) >= NEXT_EPISODE_CONFIRMATION_PERCENT; }
const activeProfileId = () => {
  const id = state.account?.activeProfileId;
  return id && state.account?.profiles?.some(profile => profile.id === id) ? id : null;
};
function hasPendingProfileGateSelection() { return Boolean(state.profileGateSelectionPending && state.profileGateSelectionPending === activeProfileId()); }
const profileOwnerKey = () => state.user?.id || state.session?.user?.id || "guest";
const activeProfileChoiceKey = () => `${ACTIVE_PROFILE_CHOICE_PREFIX}${profileOwnerKey()}`;
function profileSelectionDebugBuild() { return window.__SEVEN_DEBUG__ === true || ["localhost", "127.0.0.1", "::1"].includes(location.hostname); }
function logActiveProfileSource(source) { if (profileSelectionDebugBuild()) console.info(`[SEVEN] Active profile: ${source}`); }
function setActiveProfile(id, source, { persistChoice = true } = {}) {
  const allowedSources = new Set(["explicit tap", "restored from storage", "guest default"]);
  console.assert(allowedSources.has(source), "Active profile can only come from an explicit picker tap, a valid local restore, or the signed-out guest default.");
  if (!allowedSources.has(source)) throw new Error("Invalid active profile source.");
  if (source === "guest default" && state.user?.id) return false;
  if (!state.account?.profiles?.some(profile => profile.id === id)) return false;
  state.account.activeProfileId = id;
  state.activeProfileSource = source;
  if (source === "explicit tap") state.profileGateSelectionPending = id;
  if (persistChoice && source === "explicit tap") try { localStorage.setItem(activeProfileChoiceKey(), id); } catch {}
  logActiveProfileSource(source);
  return true;
}
function clearActiveProfileChoice() {
  if (state.account) state.account.activeProfileId = null;
  state.activeProfileSource = null;
  state.profileGateSelectionPending = null;
  try { localStorage.removeItem(activeProfileChoiceKey()); } catch {}
  logActiveProfileSource("none");
}
function restoreActiveProfileSelection() {
  if (state.account) state.account.activeProfileId = null;
  state.activeProfileSource = null;
  let savedId = "";
  try { savedId = localStorage.getItem(activeProfileChoiceKey()) || ""; } catch {}
  if (savedId && setActiveProfile(savedId, "restored from storage", { persistChoice:false })) return savedId;
  if (savedId) try { localStorage.removeItem(activeProfileChoiceKey()); } catch {}
  if (!state.user?.id) {
    const guestProfile = state.account?.profiles?.[0];
    if (guestProfile && setActiveProfile(guestProfile.id, "guest default", { persistChoice:false })) return guestProfile.id;
  }
  logActiveProfileSource("none");
  return null;
}
const watchKey = item => activeProfileId() ? `seven-progress-${activeProfileId()}-${item.type}-${item.id}-${item.season || 0}-${item.episode || 0}` : null;
const titleOf = item => item.title || item.name || item.original_title || item.original_name || "Untitled";
const yearOf = item => (item.release_date || item.first_air_date || "").slice(0, 4);
const posterOf = item => item.poster_path ? `${TMDB_IMAGE}${item.poster_path}` : POSTER_FALLBACK;
const stillOf = item => item.backdrop_path ? `${TMDB_STILL}${item.backdrop_path}` : posterOf(item);
function fallbackRemoteArtwork(event) {
  const image = event.target;
  if (image?.tagName !== "IMG" || image.dataset.artworkFallback || !(image.currentSrc || image.src).includes("image.tmdb.org")) return;
  const surface = image.closest(".episode-art, .player-episode-art, .series-next-art, .msearch-top-item");
  const fallback = surface ? STILL_FALLBACK : image.closest(".cast-card, .person-photo") ? PROFILE_FALLBACK : POSTER_FALLBACK;
  image.dataset.artworkFallback = "true";
  image.classList.add("artwork-fallback");
  image.src = fallback;
}
document.addEventListener("error", fallbackRemoteArtwork, true);
const escapeHTML = value => String(value || "").replace(/[&<>'"]/g, char => ({"&":"&amp;","<":"&lt;",">":"&gt;","'":"&#39;",'"':"&quot;"})[char]);
function scrollToTop() { window.scrollTo(0, 0); document.documentElement.scrollTop = 0; document.body.scrollTop = 0; }
function animateScrollToTop() {
  const root = document.scrollingElement || document.documentElement;
  const startY = Math.max(Number(window.scrollY) || 0, Number(root.scrollTop) || 0, Number(document.body.scrollTop) || 0);
  if (startY <= 0) return;
  cancelAnimationFrame(state.footerScrollFrame);
  const duration = Math.min(1100, Math.max(420, startY * .42));
  let startedAt = null;
  const step = timestamp => {
    if (startedAt === null) startedAt = timestamp;
    const progress = Math.min((timestamp - startedAt) / duration, 1);
    const eased = 1 - Math.pow(1 - progress, 4);
    const top = Math.round(startY * (1 - eased));
    root.scrollTop = top;
    if (document.body !== root) document.body.scrollTop = top;
    if (Math.abs((Number(root.scrollTop) || 0) - top) > 1) window.scrollTo(0, top);
    if (progress < 1) state.footerScrollFrame = requestAnimationFrame(step);
    else {
      root.scrollTop = 0;
      document.body.scrollTop = 0;
      state.footerScrollFrame = 0;
    }
  };
  state.footerScrollFrame = requestAnimationFrame(step);
}

async function localAPI(path, options = {}) { const response = await fetch(path, options); const data = await response.json().catch(() => ({})); if (!response.ok) { const error = new Error(data.error || data.msg || "Request failed."); error.status = response.status; error.code = data.code; error.account=data.account; error.revision=data.revision; if(data.code === "SEVEN_SESSION_REVOKED") globalThis.window?.SEVENDevices?.rejected(data,new Headers(options.headers).get("Authorization")?.replace(/^Bearer /,"")); throw error; } return data; }
function authorizedHeaders() { return state.session?.access_token ? { Authorization:`Bearer ${state.session.access_token}` } : {}; }
function analyticsAllowed() { return window.SevenPrivacy?.analyticsAllowed() === true; }
function reportAccountVisit() { if (state.session?.access_token) window.SevenMetrics?.trackAccountVisit(state.session.access_token); }
window.addEventListener('seven:privacy-change',()=>{resetPlaybackWatchTracking();if(analyticsAllowed())reportAccountVisit();});
function resetPlaybackWatchTracking() { clearTimeout(playbackWatch.timer); playbackWatch.sample = null; playbackWatch.buffered = 0; playbackWatch.bufferType = null; playbackWatch.accessToken = null; playbackWatch.batch = null; playbackWatch.sending = false; playbackWatch.timer = null; }
function recordProfileWatchTime(item, seconds) {
  const profile = currentProfile(), stats = window.SEVENProfileStats;
  if (!state.session || !profile || !stats) return;
  stats.ensureWatchStats(profile, progressEntries());
  stats.addWatchTime(profile, item, seconds);
  persistLocalAccount();
  state.watchStatsSyncPending = true;
  scheduleProfileWatchStatsSync();
}
function persistLocalAccount() {
  localStorage.setItem(ACCOUNT_KEY, JSON.stringify(state.account));
  const owner = state.user?.id || state.session?.user?.id;
  if (owner) localStorage.setItem(ACCOUNT_OWNER_KEY, owner);
}
async function clearProfilePlaybackStats(profileId = activeProfileId()) {
  if (!profileId) return;
  if (state.watchStatsSyncPromise) await state.watchStatsSyncPromise;
  const profile = state.account?.profiles?.find(item => item.id === profileId);
  if (profile && window.SEVENProfileStats) window.SEVENProfileStats.clearWatchStats(profile);
  clearTimeout(state.watchStatsSyncTimer); state.watchStatsSyncTimer = null; state.watchStatsSyncPending = false;
  await saveAccount();
}
function scheduleProfileWatchStatsSync() {
  if (!state.session || !state.account || !state.watchStatsSyncPending || state.watchStatsSyncTimer) return;
  state.watchStatsSyncTimer = setTimeout(() => { state.watchStatsSyncTimer = null; void flushProfileWatchStats(); }, 120000);
}
async function flushProfileWatchStats(keepalive = false) {
  clearTimeout(state.watchStatsSyncTimer); state.watchStatsSyncTimer = null;
  if (!state.session || !state.account || !state.watchStatsSyncPending) return;
  if (state.watchStatsSyncPromise) {
    await state.watchStatsSyncPromise;
    if (keepalive && state.watchStatsSyncPending) return flushProfileWatchStats(true);
    return;
  }
  const snapshot = JSON.parse(JSON.stringify(state.account));
  state.watchStatsSyncPending = false;
  state.watchStatsSyncPromise = (async () => {
    try {
      await window.SEVENSettingsSync?.save(snapshot);
    } catch { state.watchStatsSyncPending = true; }
    finally { state.watchStatsSyncPromise = null; if (state.watchStatsSyncPending) scheduleProfileWatchStatsSync(); }
  })();
  await state.watchStatsSyncPromise;
}
function watchTimeEventId() { if (crypto.randomUUID) return crypto.randomUUID(); const bytes = crypto.getRandomValues(new Uint8Array(16)); bytes[6] = (bytes[6] & 15) | 64; bytes[8] = (bytes[8] & 63) | 128; const hex = Array.from(bytes, byte => byte.toString(16).padStart(2, "0")).join(""); return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`; }
function scheduleWatchTimeFlush(delay = 12000) { if (!playbackWatch.timer) playbackWatch.timer = setTimeout(() => { playbackWatch.timer = null; void flushWatchTime(); }, delay); }
async function flushWatchTime() {
  if (!analyticsAllowed()) { resetPlaybackWatchTracking(); return; }
  if (!playbackWatch.batch && playbackWatch.buffered >= 0.5) {
    const seconds = Math.round(playbackWatch.buffered * 10) / 10;
    playbackWatch.batch = { eventId:watchTimeEventId(), seconds, userType:playbackWatch.bufferType || (state.session ? "account" : "guest"), accessToken:playbackWatch.accessToken || state.session?.access_token || null };
    playbackWatch.buffered = 0;
    playbackWatch.bufferType = null;
    playbackWatch.accessToken = null;
  }
  if (!playbackWatch.batch || playbackWatch.sending) return;
  playbackWatch.sending = true;
  try {
    const batch = playbackWatch.batch, isAccount = batch.userType === "account", path = isAccount ? "/api/account/watch-time" : "/api/metrics/event";
    const body = isAccount ? { eventId:batch.eventId, seconds:batch.seconds } : { event:"watch-time", eventId:batch.eventId, seconds:batch.seconds };
    const headers = { "Content-Type":"application/json" };
    if (isAccount && (batch.accessToken || state.session?.access_token)) headers.Authorization = `Bearer ${batch.accessToken || state.session.access_token}`;
    await localAPI(path, { method:"POST", headers, body:JSON.stringify(body), keepalive:true });
    playbackWatch.batch = null;
  } catch { /* Retry the same idempotent event when another sample arrives. */ }
  finally {
    playbackWatch.sending = false;
    if (playbackWatch.batch || playbackWatch.buffered >= 0.5) scheduleWatchTimeFlush(10000);
  }
}
function samplePlaybackWatchTime(currentTime) {
  const now = Date.now(), key = state.player ? watchKey(state.player) : "", userType = state.session ? "account" : "guest", previous = playbackWatch.sample;
  if (previous && previous.userType !== userType) {
    if (analyticsAllowed() && playbackWatch.buffered >= 0.5) void flushWatchTime();
    else { clearTimeout(playbackWatch.timer); playbackWatch.buffered = 0; playbackWatch.bufferType = null; playbackWatch.accessToken = null; playbackWatch.timer = null; }
    playbackWatch.sample = null;
  }
  const priorSample = playbackWatch.sample;
  playbackWatch.sample = { key, currentTime, at:now, userType };
  if (!priorSample || priorSample.userType !== userType) return;
  if (priorSample.key !== key) return;
  const elapsed = (now - priorSample.at) / 1000, advanced = currentTime - priorSample.currentTime;
  // Count forward-playing media time; discard seeks, rewinds and long gaps.
  if (elapsed > 0 && elapsed <= 30 && advanced > 0.15 && advanced <= elapsed * 2.25 + 1) {
    recordProfileWatchTime(state.player, advanced);
    if (!analyticsAllowed()) { clearTimeout(playbackWatch.timer); playbackWatch.buffered = 0; playbackWatch.bufferType = null; playbackWatch.accessToken = null; playbackWatch.timer = null; return; }
    playbackWatch.bufferType = userType;
    playbackWatch.accessToken = userType === "account" ? state.session?.access_token || playbackWatch.accessToken : null;
    playbackWatch.buffered += advanced;
    if (playbackWatch.buffered >= 15) void flushWatchTime();
    else scheduleWatchTimeFlush();
  }
}
window.addEventListener("pagehide", () => { void flushWatchTime(); void flushProfileWatchStats(true); });
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") void flushWatchTime(); });
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") void flushProfileWatchStats(true); });
window.addEventListener("pagehide", () => { saveProgressOutbox(); void flushProgressOutbox({ keepalive:true }); });
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") { saveProgressOutbox(); void flushProgressOutbox({ keepalive:true }); } else resumeProgressOutbox(); });
window.addEventListener("online", resumeProgressOutbox);
function defaultAccount() { const name = state.user?.user_metadata?.display_name || state.user?.email?.split("@")[0] || "Main profile"; return { activeProfileId:null, onboardingComplete:true, onboardingStep:1, profiles:[{ id:"main", name, color:"#d3131c", kids:false }], preferences:{ ...DEFAULT_PREFERENCES } }; }
const EMPTY_SECRET_HASH = "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855";
function hydrateAccount() {
  let local = null;
  try {
    const candidate = JSON.parse(localStorage.getItem(ACCOUNT_KEY) || "null"), owner = localStorage.getItem(ACCOUNT_OWNER_KEY);
    if ((!state.user?.id && !owner) || (state.user?.id && owner === state.user.id)) local = candidate;
  } catch {}
  const remote = state.user?.user_metadata?.seven_account, saved = remote || local || {}, fallback = defaultAccount();
  state.account = { ...fallback, ...saved, activeProfileId:null, parentAccessEnabled:saved.parentAccessEnabled === true, profiles:Array.isArray(saved.profiles) && saved.profiles.length ? saved.profiles : fallback.profiles, preferences:{ ...fallback.preferences, ...(saved.preferences || {}) } };
  state.accountProgress=[]; state.myList=[]; state.watchlist=[]; state.watchlistOwnerId=null; state.watchlistProfileId=null; state.watchlistLoaded=false; state.watchlistLoadSequence++;
  restoreActiveProfileSelection();
  let migratedKidsPin = false, cleanedEmptyPin = false, mergedLocalStats = false;
  state.account.profiles.forEach(profile => {
    profile.preferences = { ...(profile.preferences || {}), maturity:maturityForProfile(profile) };
    const deviceProfile = local?.profiles?.find(item => item.id === profile.id);
    if (remote && state.account.activeProfileId === profile.id && deviceProfile?.watchStats && window.SEVENProfileStats) {
      const merged = window.SEVENProfileStats.mergeWatchStats(profile.watchStats, deviceProfile.watchStats);
      if (merged && JSON.stringify(merged) !== JSON.stringify(profile.watchStats || null)) mergedLocalStats = true;
      if (merged) profile.watchStats = merged;
    }
    if (profile.pinHash === EMPTY_SECRET_HASH) { delete profile.pinHash; cleanedEmptyPin = true; }
    if (!profile.kids || !profile.pinHash) return;
    if (!state.account.parentPinHash) state.account.parentPinHash = profile.pinHash;
    delete profile.pinHash;
    migratedKidsPin = true;
  });
  if (["cinepro", "vidlink", "vidking"].includes(state.account.preferences.playerProvider)) state.account.preferences.playerProvider = "cinesrc";
  localStorage.setItem(ACCOUNT_KEY, JSON.stringify(state.account));
  if (state.user?.id) localStorage.setItem(ACCOUNT_OWNER_KEY, state.user.id);
  if (mergedLocalStats && state.session) { state.watchStatsSyncPending = true; scheduleProfileWatchStatsSync(); }
  globalThis.window?.SEVENSettingsSync?.attach();
  if ((migratedKidsPin || cleanedEmptyPin) && state.session) void saveAccount();
}
function migrateLegacyProgress() { const profileId = activeProfileId(); if (profileId !== "main") return; const prefix = `seven-progress-${profileId}-`; Object.keys(localStorage).filter(key => key.startsWith("cineva-progress-")).forEach(key => { const next = key.replace("cineva-progress-", prefix); if (!localStorage.getItem(next)) localStorage.setItem(next, localStorage.getItem(key)); }); }
function parentAccessConfigured() { return Boolean(state.account?.parentAccessEnabled || state.account?.parentPinHash); }
async function refreshParentAccessStatus() { if (!state.session || !state.account) return; try { const data = await localAPI("/api/account/parent-access", { headers:authorizedHeaders() }); if (data.enabled) { const hadLegacyHash = Boolean(state.account.parentPinHash); state.account.parentAccessEnabled = true; delete state.account.parentPinHash; if (hadLegacyHash) await saveAccount(); } else if (!state.account.parentPinHash) state.account.parentAccessEnabled = false; localStorage.setItem(ACCOUNT_KEY, JSON.stringify(state.account)); } catch { /* Keep a legacy local verifier available until the user migrates it. */ } }
async function saveAccount(remote = true, options = {}) { persistLocalAccount(); if (!remote || !state.session) return {saved:false,local:true}; if(!globalThis.window?.SEVENSettingsSync) return {saved:false,queued:true}; return window.SEVENSettingsSync.save(state.account,options); }
let sessionAuthGeneration=0;
function sessionCanRefresh(session=state.session){return !!(session?.cookie_session||session?.refresh_token);}
function readStoredSession() { try { return JSON.parse(localStorage.getItem(SESSION_KEY) || "null"); } catch { return null; } }
function sessionStartedAt(session) { const saved = Number(session?.seven_started_at); if (saved) return saved; const expiresAt = Number(session?.expires_at), expiresIn = Number(session?.expires_in); return expiresAt && expiresIn ? expiresAt * 1000 - expiresIn * 1000 : Date.now(); }
function flushWatchTypeChange() { void flushWatchTime(); playbackWatch.sample = null; if (playbackWatch.buffered < 0.5) { clearTimeout(playbackWatch.timer); playbackWatch.buffered = 0; playbackWatch.bufferType = null; playbackWatch.accessToken = null; playbackWatch.timer = null; } }
function persistSession(session, startedAt = sessionStartedAt(session)) {
  const owner = localStorage.getItem(ACCOUNT_OWNER_KEY), incomingUser = session?.user?.id;
  const localProgressKeys = Object.keys(localStorage).filter(key => key.startsWith("seven-progress-") || key.startsWith("cineva-progress-"));
  if (incomingUser) {
    const savedPending = readPendingGuestImport(incomingUser);
    if (savedPending) state.guestImportPending = savedPending;
    else if (owner !== incomingUser && localProgressKeys.length && !state.guestImportPending) {
      state.guestImportPending = { userId:String(incomingUser), keys:new Set(localProgressKeys), owner:owner || null };
      savePendingGuestImport(state.guestImportPending);
      if (GUEST_IMPORT_POLICY !== "ask") resolveGuestImport(GUEST_IMPORT_POLICY === "add" ? "add" : "discard", false);
    }
  }
  if (owner && incomingUser && owner !== incomingUser) {
    sessionAuthGeneration++;
    void flushProfileWatchStats();
    clearTimeout(state.watchStatsSyncTimer); state.watchStatsSyncTimer = null; state.watchStatsSyncPending = false;
    localStorage.removeItem(MY_LIST_KEY);
    clearWatchlistCache(owner);
    state.accountProgress = [];
    state.myList = [];
    state.watchlist = [];
    state.watchlistOwnerId = null;
    state.watchlistProfileId = null;
    state.watchlistLoaded = false;
    state.watchlistLoadSequence++;
    state.watchlistLoading = false;
    state.watchlistPending.clear();
  }
  if (!state.session && session?.access_token) flushWatchTypeChange();
  state.session = { ...session, seven_started_at:startedAt };
  // Access tokens live in memory only; the renewable secret is an HttpOnly cookie.
  const cachedUser=JSON.parse(JSON.stringify(session.user||state.user||null));
  if(cachedUser){const scrub=value=>{if(value&&typeof value==="object")for(const key of Object.keys(value)){if(/token|password|secret/i.test(key))delete value[key];else scrub(value[key]);}};scrub(cachedUser);}
  localStorage.setItem(SESSION_KEY, JSON.stringify({cookie_session:session.cookie_session===true,user:cachedUser,seven_started_at:startedAt,expires_at:session.expires_at}));
  reportAccountVisit();
  globalThis.window?.SEVENDevices?.start();
  globalThis.scheduleProgressOutbox?.(0);
  if (state.guestImportPending && GUEST_IMPORT_POLICY === "ask") setTimeout(showGuestImportPrompt, 0);
}
function resolveGuestImport(choice, closeSheet = true) {
  const pending = state.guestImportPending;
  if (!pending) return;
  if (choice === "add") {
    for (const key of pending.keys) {
      let record = null;
      try { record = JSON.parse(localStorage.getItem(key) || "null"); } catch {}
      if (!record || typeof record !== "object") continue;
      enqueueProgressOutbox({ kind:"progress", contentKey:key, payload:progressPayloadFromRecord({ ...record, key }), watched:watchedAfterProgress(record, playbackProgressPercent(record)), manual:true });
    }
  } else {
    for (const key of pending.keys) localStorage.removeItem(key);
  }
  state.guestImportPending = null;
  state.guestImportPromptShown = true;
  try { localStorage.removeItem(guestImportStorageKey(pending.userId)); } catch {}
  if (closeSheet) document.querySelector(".guest-import-sheet")?.remove();
  if (choice === "add" && activeProfileId()) void loadCloudProgress();
}
function showGuestImportPrompt() {
  const pending = state.guestImportPending;
  if (!pending || GUEST_IMPORT_POLICY !== "ask" || state.guestImportPromptShown || document.querySelector(".guest-import-sheet")) return;
  state.guestImportPromptShown = true;
  const overlay = document.createElement("div");
  overlay.className = "modal seven-bottom-sheet guest-import-sheet";
  overlay.innerHTML = `<div class="seven-bottom-sheet-panel" role="dialog" aria-modal="true" aria-labelledby="guest-import-title"><h2 id="guest-import-title">Add this device&#39;s viewing history to your account?</h2><p>We found viewing progress saved on this device. Add it to this account, or discard it.</p><div class="guest-import-actions"><button type="button" class="primary" data-guest-import-add>Add</button><button type="button" class="tonal" data-guest-import-discard>Discard</button></div></div>`;
  document.body.append(overlay);
  const sheet = window.SEVENBottomSheet?.open({ overlay, panel:overlay.querySelector(".seven-bottom-sheet-panel"), opener:document.activeElement });
  overlay.querySelector("[data-guest-import-add]").onclick = () => { resolveGuestImport("add"); sheet?.close?.(); };
  overlay.querySelector("[data-guest-import-discard]").onclick = () => { resolveGuestImport("discard"); sheet?.close?.(); };
}
function scrubAccountForGuest() {
  const preferences = state.account?.preferences || {};
  const safe = { preferences:{} };
  if (typeof preferences.introEnabled === "boolean") safe.preferences.introEnabled = preferences.introEnabled;
  try { localStorage.setItem(ACCOUNT_KEY, JSON.stringify(safe)); } catch {}
  try { localStorage.removeItem(ACCOUNT_OWNER_KEY); } catch {}
}
function clearSession() {
  sessionAuthGeneration++;
  const departingUser = state.user?.id || state.session?.user?.id;
  if (departingUser) try { localStorage.removeItem(guestImportStorageKey(departingUser)); } catch {}
  state.guestImportPending = null;
  state.guestImportPromptShown = false;
  state.profileGateSelectionPending = null;
  globalThis.window?.SEVENUndo?.clear();
  globalThis.window?.SEVENDevices?.stop();
  globalThis.window?.SEVENTrackerUI?.clear();
  void flushProfileWatchStats();
  globalThis.window?.SEVENSettingsSync?.stop();
  flushWatchTypeChange();
  clearTimeout(sessionRefreshTimer);
  clearTimeout(state.progressTimer);
  state.pendingProgress = null;
  state.accountProgress = [];
  state.myList = [];
  if (state.watchlistOwnerId) clearWatchlistCache(state.watchlistOwnerId);
  state.watchlist = [];
  state.watchlistOwnerId = null;
  state.watchlistProfileId = null;
  state.watchlistLoaded = false;
  state.watchlistLoading = false;
  state.watchlistLoadSequence++;
  state.watchlistError = null;
  state.watchlistPending.clear();
  Object.keys(localStorage).filter(key => key.startsWith("seven-progress-") || key.startsWith("cineva-progress-")).forEach(key => localStorage.removeItem(key));
  localStorage.removeItem(MY_LIST_KEY);
  localStorage.removeItem(SESSION_KEY);
  sessionStorage.removeItem("seven.parent-access");
  scrubAccountForGuest();
  state.session = null;
  state.user = null;
  state.account = defaultAccount();
  restoreActiveProfileSelection();
}
async function signOut() { await flushProgressOutbox({ timeout:3000 }); clearProgressOutbox(); globalThis.window?.SEVENDevices?.logout(); clearSession(); resetAppNavigation(); state.profileDraft = null; state.profileEditorIsNew = null; state.profileSettingsCategory = null; state.profileSettingsReturn = null; state.accountReturn = null; state.route = "home"; render(); }
function accessTokenExpiresSoon(session = state.session) { return !session?.access_token || !session.expires_at || Number(session.expires_at) * 1000 - Date.now() < 90 * 1000; }
function scheduleSessionRefresh() { clearTimeout(sessionRefreshTimer); if (!sessionCanRefresh()) return; const delay = Math.max(30_000, Math.min(45 * 60 * 1000, Number(state.session.expires_at || 0) * 1000 - Date.now() - 90_000)); sessionRefreshTimer = setTimeout(async () => { try { await refreshSession(); } catch (error) { if ([400, 401, 403].includes(error.status)) clearSession(); } scheduleSessionRefresh(); }, delay); }
async function withSessionRefreshLock(callback) {
  if (navigator.locks?.request) return navigator.locks.request(SESSION_REFRESH_LOCK, { mode:"exclusive" }, callback);
  return callback();
}
async function refreshSession() {
  if (sessionRefreshPromise) return sessionRefreshPromise;
  if(localStorage.getItem('seven.auth.logout.pending')){const error=Error('Finish signing out before continuing.');error.status=401;throw error;}
  const generation=sessionAuthGeneration,startedAt=sessionStartedAt(state.session||readStoredSession());
  sessionRefreshPromise=(async()=>{
    const data=await withSessionRefreshLock(async()=>{
      if(generation!==sessionAuthGeneration)throw Error("Account changed.");
      const stored=readStoredSession(),legacy=state.session?.refresh_token||stored?.refresh_token;
      if(!sessionCanRefresh()&&!stored?.cookie_session&&!legacy){const error=Error("Your session has expired.");error.status=401;throw error;}
      return localAPI("/api/auth/refresh",{signal:AbortSignal.timeout(30000),method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(legacy?{refresh_token:legacy}:{})});
    });
    if(generation!==sessionAuthGeneration)throw Error("Account changed.");
    if(!data.session?.access_token)throw Error("Could not refresh your session.");
    const verified=await window.SEVENAuthSecurity.complete(data);
    if(generation!==sessionAuthGeneration)throw Error("Account changed.");
    persistSession(verified.session,verified.session.seven_started_at||startedAt);
    state.user=verified.user||verified.session.user||state.user;
    return state.session;
  })().finally(()=>{sessionRefreshPromise=null;});
  return sessionRefreshPromise;
}
function refreshSessionIfNeeded() {
  if (!sessionCanRefresh() || !accessTokenExpiresSoon()) return;
  void refreshSession().then(scheduleSessionRefresh).catch(error => { if ([400, 401, 403].includes(error.status)) clearSession(); else scheduleSessionRefresh(); });
}
window.addEventListener("storage",event=>{
  if(event.key!==SESSION_KEY)return;
  if(!event.newValue){if(state.session){clearSession();state.route="home";render();}return;}
  let incoming;try{incoming=JSON.parse(event.newValue);}catch{return;}
  if(state.user?.id&&incoming?.user?.id&&state.user.id!==incoming.user.id){location.reload();return;}
  if(incoming?.cookie_session&&(!state.session||accessTokenExpiresSoon()))void beginSessionRestore();
});
async function restoreSession() {
  if(localStorage.getItem('seven.auth.logout.pending')){try{await window.SEVENDevices?.finishLogout();}catch{}hydrateAccount();hydrateMyList();hydrateWatchlist();return;}
  const stored=readStoredSession();
  if(!stored?.cookie_session&&!stored?.refresh_token&&!stored?.access_token){hydrateAccount();hydrateMyList();hydrateWatchlist();return;}
  // The cached identity is for offline UI only. Every server operation verifies the real token.
  state.session=stored.access_token?stored:{...stored,access_token:"seven-offline",expires_at:0};
  state.user=stored.user||null;
  try{await refreshSession();}
  catch(error){if([400,401,403].includes(error.status)){clearSession();}else if(error.message==="Verification cancelled."){clearSession();void fetch("/api/auth/logout",{method:"POST",headers:{"Content-Type":"application/json"},body:"{}"}).catch(()=>{});}}
  hydrateAccount();await refreshParentAccessStatus();hydrateMyList();hydrateWatchlist();
  if(state.session){if(!accessTokenExpiresSoon())await Promise.allSettled([loadCloudProgress(),loadMyList(),loadAccountWatchlist()]);migrateLegacyProgress();scheduleSessionRefresh();}
  globalThis.flushProgressOutbox?.();
}
function beginSessionRestore() {
  if (sessionRestorePromise) return sessionRestorePromise;
  // Start synchronously so boot can route from the cached identity before the splash releases.
  const pending = restoreSession();
  sessionRestorePromise = pending;
  pending.then(
    () => { if (sessionRestorePromise === pending) sessionRestorePromise = null; },
    () => { if (sessionRestorePromise === pending) sessionRestorePromise = null; }
  );
  return pending;
}
async function waitForSessionRestore() {
  let pending;
  do {
    pending = sessionRestorePromise;
    if (!pending) return;
    await pending.catch(() => {});
  } while (pending !== sessionRestorePromise);
}
function accountProgressRecord(row) { const duration = Number(row.duration_seconds) || 0, currentTime = Number(row.progress_seconds) || 0; return { key:row.content_key, currentTime, duration, progress:duration > 0 ? Math.min(100, currentTime / duration * 100) : 0, watched:Boolean(row.is_watched), type:row.content_type, id:Number(row.tmdb_id), season:Number(row.season) || null, episode:Number(row.episode) || null, title:row.title || "Untitled", posterPath:row.poster_path || null, lastWatchedAt:row.last_watched_at || new Date().toISOString() }; }
function upsertAccountProgress(row) { const profileId = activeProfileId(); if (!state.session || !profileId || !row.content_key?.startsWith(`seven-progress-${profileId}-`)) return; const record = accountProgressRecord(row); state.accountProgress = [record, ...state.accountProgress.filter(item => item.key !== record.key)].sort((a, b) => new Date(b.lastWatchedAt || 0) - new Date(a.lastWatchedAt || 0)); }
function localProgressForProfile(profileId) { const prefix = `seven-progress-${profileId}-`; return Object.keys(localStorage).filter(key => key.startsWith(prefix) && progressKeyVisible(key)).map(key => { try { const record = JSON.parse(localStorage.getItem(key) || "null"); return record && typeof record === "object" ? { ...record, key } : null; } catch { return null; } }).filter(row => row?.type && Number(row.id) > 0); }
function mergeProfileProgress(profileId, ...lists) { const prefix = `seven-progress-${profileId}-`, merged = new Map(); for (const row of lists.flat()) { if (!row?.key?.startsWith(prefix) || !row.type || !Number(row.id)) continue; const previous = merged.get(row.key), previousAt = Date.parse(previous?.lastWatchedAt || "") || 0, rowAt = Date.parse(row.lastWatchedAt || "") || 0; if (!previous || rowAt >= previousAt) merged.set(row.key, row); } const rows = [...merged.values()].sort((a, b) => (Date.parse(b.lastWatchedAt || "") || 0) - (Date.parse(a.lastWatchedAt || "") || 0)); rows.forEach(row => { try { localStorage.setItem(row.key, JSON.stringify(row)); } catch {} }); return rows; }
async function loadCloudProgress() {
  const profileId = activeProfileId();
  if (!profileId) return [];
  const ownerId = state.user?.id || state.session?.user?.id || null, prefix = `seven-progress-${profileId}-`;
  const localRows = localProgressForProfile(profileId);
  state.accountProgress = mergeProfileProgress(profileId, state.accountProgress.filter(row => row.key?.startsWith(prefix)), localRows);
  let rows;
  try { rows = await localAPI("/api/account/progress", { headers:authorizedHeaders() }); }
  catch (error) { if (activeProfileId() === profileId && state.route === "home") refreshHomeContinueRail(); throw error; }
  if (activeProfileId() !== profileId || (state.user?.id || state.session?.user?.id || null) !== ownerId) return [];
  const cloudRows = (Array.isArray(rows) ? rows : []).map(accountProgressRecord).filter(row => row.key?.startsWith(prefix) && row.type && row.id);
  state.accountProgress = mergeProfileProgress(profileId, localRows, cloudRows);
  if (ownerId && state.session) {
    const cloudByKey = new Map(cloudRows.map(row => [row.key, row]));
    for (const local of localRows) {
      const cloud = cloudByKey.get(local.key);
      if (progressNeedsPush(local, cloud)) enqueueProgressOutbox({ kind:"progress", contentKey:local.key, payload:progressPayloadFromRecord(local), watched:watchedAfterProgress(local, playbackProgressPercent(local)), manual:false });
    }
  }
  if (state.route === "home") refreshHomeContinueRail();
  return state.accountProgress;
}
function listKey(item) { return `${item.profileId}:${item.type}:${item.id}`; }
function listRecord(row) { return { profileId:row.profileId || row.profile_id || "main", type:row.type || row.content_type, id:Number(row.id || row.tmdb_id), title:row.title || "Untitled", poster_path:row.poster_path || row.posterPath || null, backdrop_path:row.backdrop_path || row.backdropPath || null, release_date:row.release_date || row.releaseDate || null, vote_average:Number(row.vote_average || row.voteAverage) || 0, addedAt:row.addedAt || row.added_at || new Date().toISOString() }; }
function hydrateMyList() { if (!activeProfileId()) { state.myList = []; return; } const owner = localStorage.getItem(ACCOUNT_OWNER_KEY); if (owner && (!state.user?.id || owner !== state.user.id)) { state.myList = []; return; } try { state.myList = JSON.parse(localStorage.getItem(MY_LIST_KEY) || "[]").map(listRecord).filter(item => item.type && item.id); } catch { state.myList = []; } }
function persistMyList() { if (!activeProfileId()) return; localStorage.setItem(MY_LIST_KEY, JSON.stringify(state.myList)); const owner = state.user?.id || state.session?.user?.id; if (owner) localStorage.setItem(ACCOUNT_OWNER_KEY, owner); }
function listItems() { const profileId = activeProfileId(); return profileId ? state.myList.filter(item => item.profileId === profileId).sort((a, b) => new Date(b.addedAt) - new Date(a.addedAt)) : []; }
function savedTitleIdentity(item) { return { type:item.type || item.content_type || item.media_type || contentType(item), id:Number(item.id ?? item.tmdb_id) }; }
function isInMyList(item) { const profileId = activeProfileId(); return Boolean(profileId && state.myList.some(entry => entry.profileId === profileId && entry.type === item.type && Number(entry.id) === Number(item.id))); }
async function loadMyList() { if (!state.session || !activeProfileId()) return []; const rows = await localAPI("/api/account/list", { headers:authorizedHeaders() }); const merged = new Map(state.myList.map(item => [listKey(item), item])); rows.map(listRecord).forEach(item => merged.set(listKey(item), item)); state.myList = [...merged.values()]; persistMyList(); return state.myList; }
function accountWatchlistUserId() { if (!state.session?.access_token || state.user?.is_anonymous || state.session?.user?.is_anonymous) return null; return state.session?.user?.id || state.user?.id || null; }
function watchlistStorageKey(userId = accountWatchlistUserId(), profileId = activeProfileId()) { return userId && profileId ? `${PROFILE_WATCHLIST_STORAGE_PREFIX}${userId}.${profileId}` : null; }
function clearWatchlistCache(userId, profileId = null) { if (!userId) return; const profilePrefix = `${PROFILE_WATCHLIST_STORAGE_PREFIX}${userId}.`; Object.keys(localStorage).filter(key => key === `${WATCHLIST_STORAGE_PREFIX}${userId}` || key.startsWith(profilePrefix) && (!profileId || key === watchlistStorageKey(userId, profileId))).forEach(key => localStorage.removeItem(key)); }
function watchlistKey(item) { return `${item.type}:${Number(item.id)}`; }
function watchlistRecord(row) { return { type:row.type || row.content_type, id:Number(row.id ?? row.tmdb_id), title:String(row.title || "Untitled"), poster_path:row.poster_path || row.posterPath || null, backdrop_path:row.backdrop_path || row.backdropPath || null, release_date:row.release_date || row.releaseDate || null, vote_average:Number(row.vote_average ?? row.voteAverage) || 0, addedAt:row.addedAt || row.added_at || new Date().toISOString() }; }
function hydrateWatchlist() { const ownerId = accountWatchlistUserId(), profileId = activeProfileId(); state.watchlistOwnerId = ownerId; state.watchlistProfileId = ownerId && profileId ? profileId : null; state.watchlistLoaded = false; state.watchlistError = null; state.watchlistLoadSequence++; if (!ownerId || !profileId) { state.watchlist = []; return; } try { state.watchlist = JSON.parse(localStorage.getItem(watchlistStorageKey(ownerId, profileId)) || "[]").map(watchlistRecord).filter(item => ["movie", "tv"].includes(item.type) && Number.isSafeInteger(item.id) && item.id > 0); } catch { state.watchlist = []; } }
function persistWatchlist() { const ownerId = accountWatchlistUserId(), profileId = activeProfileId(); if (!ownerId || !profileId || state.watchlistOwnerId !== ownerId || state.watchlistProfileId !== profileId) return; localStorage.setItem(watchlistStorageKey(ownerId, profileId), JSON.stringify(state.watchlist)); }
function isInWatchlist(item) { const { type, id } = savedTitleIdentity(item); return state.watchlistOwnerId === accountWatchlistUserId() && state.watchlistProfileId === activeProfileId() && state.watchlist.some(entry => entry.type === type && Number(entry.id) === id); }
function watchlistAction(item, variant = "detail") { const { type, id } = savedTitleIdentity(item), key = watchlistKey({ type, id }), saved = isInWatchlist({ type, id }), pending = state.watchlistPending.has(`${accountWatchlistUserId()}:${activeProfileId()}:${key}`); state.watchlistTargets.set(key, { ...item, type, id }); return variant === "card" ? `<button type="button" class="card-watchlist ${saved ? "saved" : ""}" data-toggle-watchlist="${escapeHTML(key)}" aria-label="${saved ? "Remove" : "Add"} ${escapeHTML(titleOf(item))} ${saved ? "from" : "to"} Watchlist" aria-pressed="${saved}" title="${saved ? "Remove from" : "Add to"} Watchlist" ${pending ? "disabled" : ""}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3.75h12v17l-6-3.8-6 3.8z"/></svg></button>` : `<button type="button" class="secondary watchlist-action ${saved ? "saved" : ""}" data-toggle-watchlist="${escapeHTML(key)}" aria-label="${saved ? "Remove from" : "Add to"} Watchlist" title="${saved ? "Remove from" : "Add to"} Watchlist" aria-pressed="${saved}" ${pending ? "disabled" : ""}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3.75h12v17l-6-3.8-6 3.8z"/></svg><span>${pending ? "Saving" : saved ? "Saved" : "Watchlist"}</span></button>`; }
async function loadAccountWatchlist(refreshView = false) {
  const ownerId = accountWatchlistUserId(), profileId = activeProfileId(); if (!profileId || !ownerId) { state.watchlist = []; state.watchlistOwnerId = null; state.watchlistProfileId = null; state.watchlistLoaded = true; return; }
  if (state.watchlistOwnerId !== ownerId || state.watchlistProfileId !== profileId) hydrateWatchlist();
  const sequence = ++state.watchlistLoadSequence, mutationVersion = state.watchlistMutationVersion;
  state.watchlistLoading = true; state.watchlistError = null;
  if (refreshView && state.route === "watchlist") render();
  try {
    const rows = await localAPI(`/api/account/watchlist?profile=${encodeURIComponent(profileId)}`, { headers:authorizedHeaders() });
    if (accountWatchlistUserId() !== ownerId || activeProfileId() !== profileId || sequence !== state.watchlistLoadSequence) return;
    if (!Array.isArray(rows)) throw new Error("The Watchlist response was invalid.");
    if (mutationVersion !== state.watchlistMutationVersion) { state.watchlistLoaded = true; return; }
    state.watchlist = rows.map(watchlistRecord).filter(item => ["movie", "tv"].includes(item.type) && Number.isSafeInteger(item.id) && item.id > 0);
    state.watchlistLoaded = true; persistWatchlist(); localStorage.removeItem(`${WATCHLIST_STORAGE_PREFIX}${ownerId}`);
  } catch (error) {
    if (accountWatchlistUserId() !== ownerId || activeProfileId() !== profileId || sequence !== state.watchlistLoadSequence) return;
    state.watchlistLoaded = true; state.watchlistError = error.message || "Watchlist could not be synced.";
  } finally {
    if (accountWatchlistUserId() === ownerId && activeProfileId() === profileId && sequence === state.watchlistLoadSequence) { state.watchlistLoading = false; syncWatchlistControls(); void globalThis.window?.SEVENTrackerUI?.newEpisodes(); }
  }
}
function watchlistToast(message) { document.querySelector(".watchlist-toast")?.remove(); app.insertAdjacentHTML("beforeend", `<div class="watchlist-toast" role="status" aria-live="polite">${escapeHTML(message)}</div>`); setTimeout(() => document.querySelector(".watchlist-toast")?.remove(), 3600); }
function syncWatchlistControls() {
  if (state.route === "watchlist") { if(document.querySelector(".modal"))state.undoViewDirty=true;else render();return; }
  document.querySelectorAll("[data-toggle-watchlist]").forEach(button => {
    const key = button.dataset.toggleWatchlist, [type, rawId] = key.split(":"), saved = isInWatchlist({ type, id:Number(rawId) });
    const pending = state.watchlistPending.has(`${accountWatchlistUserId()}:${activeProfileId()}:${key}`);
    const label = `${saved ? "Remove from" : "Add to"} Watchlist`, item = state.watchlistTargets.get(key);
    button.classList.toggle("saved", saved);
    button.setAttribute("aria-pressed", String(saved));
    button.setAttribute("aria-busy", String(pending));
    button.setAttribute("aria-label", item && button.classList.contains("card-watchlist") ? `${saved ? "Remove" : "Add"} ${titleOf(item)} ${saved ? "from" : "to"} Watchlist` : label);
    button.title = label; button.disabled = pending;
    const text = button.querySelector("span");
    if (text) text.textContent = pending ? "Saving" : saved ? "Saved" : "Watchlist";
  });
}
async function toggleWatchlist(item, {undoable=true} = {}) {
  const ownerId = accountWatchlistUserId();
  if (!ownerId) { showAuth("login", "Sign in to save titles to your profile’s Watchlist."); return; }
  const profileId = activeProfileId();
  if (!profileId) { state.route = "profiles"; render(); return; }
  if (state.watchlistOwnerId !== ownerId || state.watchlistProfileId !== profileId) hydrateWatchlist();
  const { type, id } = savedTitleIdentity(item), key = watchlistKey({ type, id });
  const pendingKey = `${ownerId}:${profileId}:${key}`;
  if (!["movie", "tv"].includes(type) || !Number.isSafeInteger(id) || id < 1 || state.watchlistPending.has(pendingKey)) return;
  const ticket=undoable?globalThis.window?.SEVENUndo?.begin("watchlist:"+key):null;
  const before = state.watchlist.map(watchlistRecord), existing = state.watchlist.some(entry => watchlistKey(entry) === key), reconcileAfter = state.watchlistLoading;
  const removed=before.find(entry=>watchlistKey(entry)===key);
  let failureMessage = "";
  state.watchlistPending.add(pendingKey);
  state.watchlistLoaded = true; state.watchlistMutationVersion++;
  if (existing) state.watchlist = state.watchlist.filter(entry => watchlistKey(entry) !== key);
  else state.watchlist = [watchlistRecord({ type, id, title:titleOf(item), poster_path:item.poster_path || item.posterPath, backdrop_path:item.backdrop_path || item.backdropPath, release_date:item.release_date || item.first_air_date || item.releaseDate, vote_average:item.vote_average, addedAt:item.addedAt||new Date().toISOString() }), ...state.watchlist];
  persistWatchlist(); syncWatchlistControls();
  try {
    const request = existing
      ? localAPI(`/api/account/watchlist?profile=${encodeURIComponent(profileId)}&type=${encodeURIComponent(type)}&id=${encodeURIComponent(id)}`, { method:"DELETE", headers:authorizedHeaders() })
      : localAPI("/api/account/watchlist", { method:"POST", headers:{ "Content-Type":"application/json", ...authorizedHeaders() }, body:JSON.stringify({ profile_id:profileId, content_type:type, tmdb_id:id, title:titleOf(item), poster_path:item.poster_path || item.posterPath || null, backdrop_path:item.backdrop_path || item.backdropPath || null, release_date:item.release_date || item.first_air_date || item.releaseDate || null, vote_average:item.vote_average ?? null,...(!undoable?{added_at:item.addedAt}:{}) }) });
    await request;
    if (accountWatchlistUserId() === ownerId && activeProfileId() === profileId) state.watchlistError = null;
    if(existing&&undoable)globalThis.window?.SEVENUndo?.offer(ticket,"Removed from Watchlist.",async()=>{if(!await toggleWatchlist(removed,{undoable:false}))throw Error("Could not restore this title. Try again.");return {undone:true};},()=>!isInWatchlist(removed)&&!state.watchlistPending.has(pendingKey));
  } catch (error) {
    if (accountWatchlistUserId() === ownerId && activeProfileId() === profileId) { state.watchlist = state.watchlist.filter(entry=>watchlistKey(entry)!==key);if(removed)state.watchlist.push(removed);persistWatchlist();failureMessage = error.message || "Could not update your Watchlist. Try again."; }
  } finally {
    state.watchlistPending.delete(pendingKey);
    if (state.route === "watchlist") state.watchlistLoaded = true;
    syncWatchlistControls();
    if (failureMessage && undoable) watchlistToast(failureMessage);
    if (reconcileAfter && accountWatchlistUserId() === ownerId && activeProfileId() === profileId) void loadAccountWatchlist(true);
  }
  return !failureMessage&&accountWatchlistUserId()===ownerId&&activeProfileId()===profileId;
}
function episodeAlertKey(item) { return `${item.id}:${item.episode?.season_number || 0}:${item.episode?.episode_number || 0}`; }
function alertStorageKey() { return `seven.new-episode-alerts.${activeProfileId()}`; }
async function requestEpisodeAlerts() { try { await createReleasePushSubscription(); return true; } catch(error) { showToast(error.message); return false; } }
function notifyNewEpisodes() { void window.SEVENTrackerUI?.syncAlerts(); }
function releaseReminderKey(type, id) { return `${type}:${Number(id)}`; }
function releaseDeviceToken(create = false) {
  let token = localStorage.getItem(RELEASE_DEVICE_TOKEN_KEY);
  if (!token && create) {
    const bytes = crypto.getRandomValues(new Uint8Array(32));
    token = btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
    localStorage.setItem(RELEASE_DEVICE_TOKEN_KEY, token);
  }
  return token;
}
function releaseBase64UrlBytes(value) {
  const padded = value.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - value.length % 4) % 4);
  return Uint8Array.from(atob(padded), character => character.charCodeAt(0));
}
async function releaseAlertsRequest(path, { token = releaseDeviceToken(), ...options } = {}) {
  const headers = new Headers(options.headers || {});
  headers.set("Accept", "application/json");
  if (token) headers.set("Authorization", `Bearer ${token}`);
  if (options.body && !(options.body instanceof FormData)) headers.set("Content-Type", "application/json");
  const response = await fetch(`${RELEASE_ALERTS_API}${path}`, { ...options, headers, cache:"no-store" });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.error || "Release alerts are unavailable. Please try again.");
  return body;
}
async function loadReleaseVapidKey() {
  if (state.releaseVapidKey) return state.releaseVapidKey;
  if (!state.releaseVapidKeyPromise) state.releaseVapidKeyPromise = releaseAlertsRequest("/api/vapid-public-key", { token:null })
    .then(payload => state.releaseVapidKey = payload.publicKey || null)
    .catch(() => null)
    .finally(() => { state.releaseVapidKeyPromise = null; });
  return state.releaseVapidKeyPromise;
}
function setReleaseReminderButton(button, enabled) {
  button.classList.toggle("is-set", enabled);
  button.setAttribute("aria-pressed", String(enabled));
  button.setAttribute("aria-label", `${t(enabled ? "Reminder set" : "Remind me")} · ${button.dataset.releaseTitle}`);
  button.querySelector("span")?.replaceChildren(document.createTextNode(t(enabled ? "Reminder set" : "Remind me")));
}
function syncReleaseReminderButtons() {
  document.querySelectorAll("[data-release-reminder]").forEach(button => {
    const [type, id] = button.dataset.releaseReminder.split(":");
    setReleaseReminderButton(button, state.releaseReminders.has(releaseReminderKey(type, id)));
  });
}
async function loadDeviceReleaseReminders() {
  const token = releaseDeviceToken();
  if (!token || state.releaseRemindersLoaded) return;
  try {
    const payload = await releaseAlertsRequest("/api/reminders", { token });
    state.releaseReminders = new Set((payload.reminders || []).map(item => releaseReminderKey(item.type, item.id)));
    state.releaseRemindersLoaded = true;
    syncReleaseReminderButtons();
  } catch { /* A device without a subscription has nothing to restore. */ }
}
async function createReleasePushSubscription() {
  const supported = window.isSecureContext && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
  if (!supported) throw new Error(t("Release alerts are not supported in this browser. Try an installed PWA or a supported browser."));
  if (Notification.permission === "denied") throw new Error(t("Notification permission is blocked. Change it in your browser settings."));
  const permission = Notification.permission === "granted" ? "granted" : await Notification.requestPermission();
  if (permission !== "granted") throw new Error(t("Allow notifications to get release alerts."));
  if (!state.releaseVapidKey && !await loadReleaseVapidKey()) throw new Error(t("Release alerts are not connected yet. Try again in a moment."));
  const registration = await navigator.serviceWorker.ready;
  if (!registration.pushManager) throw new Error(t("Release alerts are not supported in this browser. Try an installed PWA or a supported browser."));
  let subscription = await registration.pushManager.getSubscription();
  if (!subscription) subscription = await registration.pushManager.subscribe({ userVisibleOnly:true, applicationServerKey:releaseBase64UrlBytes(state.releaseVapidKey) });
  const token = releaseDeviceToken(true);
  await releaseAlertsRequest("/api/subscriptions", { token, method:"POST", body:JSON.stringify({ subscription:subscription.toJSON() }) });
  return token;
}
async function toggleReleaseReminder(button) {
  if (button.disabled) return;
  button.disabled = true;
  const [type, rawId] = button.dataset.releaseReminder.split(":"), id = Number(rawId), key = releaseReminderKey(type, id), exists = state.releaseReminders.has(key);
  try {
    if (exists) {
      const token = releaseDeviceToken();
      await releaseAlertsRequest(`/api/reminders?type=${encodeURIComponent(type)}&id=${id}`, { token, method:"DELETE" });
      state.releaseReminders.delete(key);
      watchlistToast(t("Release reminder removed."));
    } else {
      const token = await createReleasePushSubscription();
      await releaseAlertsRequest("/api/reminders", { token, method:"POST", body:JSON.stringify({
        type, id, title:button.dataset.releaseTitle,
        releaseDate:button.dataset.releaseDate,
        posterPath:button.dataset.releasePoster || null
      }) });
      state.releaseReminders.add(key);
      state.releaseRemindersLoaded = true;
      watchlistToast(t("We’ll notify this device when the listed release date arrives."));
    }
    setReleaseReminderButton(button, state.releaseReminders.has(key));
  } catch (error) {
    watchlistToast(error.message || t("Release alerts are not connected yet. Try again in a moment."));
  } finally {
    button.disabled = false;
  }
}
function upcomingCard(item) {
  const type = contentType(item), id = Number(item.id), date = releaseDateOf(item), key = releaseReminderKey(type, id), saved = state.releaseReminders.has(key), formatted = new Date(`${date}T12:00:00`).toLocaleDateString(undefined, { month:"short", day:"numeric" });
  return `<article class="card upcoming-card"><button class="upcoming-open" data-open="${type}:${id}" aria-label="More about ${escapeHTML(titleOf(item))}"><span class="poster-wrap"><img src="${posterOf(item)}" alt="" loading="lazy"><i>${type === "tv" ? "SERIES" : "MOVIE"}</i><em class="upcoming-date">${escapeHTML(formatted)}</em><strong class="card-play" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M8 5v14l11-7z"/></svg></strong></span><span class="upcoming-copy"><b>${escapeHTML(titleOf(item))}</b><small>${escapeHTML(t("Releases"))} ${escapeHTML(formatted)} · ${escapeHTML(yearOf(item) || "TBA")}</small></span></button><button class="upcoming-reminder ${saved ? "is-set" : ""}" type="button" data-release-reminder="${type}:${id}" data-release-date="${escapeHTML(date)}" data-release-title="${escapeHTML(titleOf(item))}" data-release-poster="${escapeHTML(item.poster_path || "")}" aria-pressed="${saved}" aria-label="${escapeHTML(`${t(saved ? "Reminder set" : "Remind me")} · ${titleOf(item)}`)}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4"/></svg><span>${t(saved ? "Reminder set" : "Remind me")}</span></button></article>`;
}
async function loadNewEpisodes() { return window.SEVENTrackerUI?.newEpisodes(); }
function undoActionScope() { return JSON.stringify([accountWatchlistUserId() || state.user?.id || "guest",activeProfileId(),Boolean(state.session)]); }
async function refreshUndoView() {
  if(state.route==="player")return; // Undo must never restart a playing iframe.
  if(state.route==="profile-settings"||state.route==="onboarding")return; // Keep forms and unsaved input in place.
  if(document.querySelector('.modal:not(.tracker-episode-modal)')){state.undoViewDirty=true;return;}
  const modal=document.querySelector(".tracker-episode-modal");
  if(modal){const id=Number(modal.dataset.trackerSeries),season=Number(modal.querySelector("[data-tracker-season]")?.value);modal.querySelectorAll("[data-tracker-status]").forEach(button=>{const done=isWatched({type:"tv",id,season,episode:Number(button.dataset.trackerStatus)});button.setAttribute("aria-pressed",String(done));button.textContent=done?"Watched":"Mark watched";});void window.SEVENTrackerUI?.refresh();return;}
  if(state.route==="series"){const scope=undoActionScope(),id=state.series?.id;await loadSeriesNext();if(state.route==="series"&&state.series?.id===id&&undoActionScope()===scope)render();return;}
  render();
}
const favouriteMutations=new Set();
async function toggleMyList(item,{undoable=true}={}) {
  const profileId=activeProfileId();if(!profileId){state.route="profiles";render();return false;}const scope=undoActionScope(),identity=savedTitleIdentity(item),key=listKey({profileId,...identity}),pending=scope+":"+key;
  if(favouriteMutations.has(pending))return false;
  const previous=state.myList.find(entry=>listKey(entry)===key),entry=previous||listRecord({profileId,...identity,title:titleOf(item),poster_path:item.poster_path,backdrop_path:item.backdrop_path,release_date:item.release_date||item.first_air_date,vote_average:item.vote_average,addedAt:item.addedAt||new Date().toISOString()}),ticket=undoable?globalThis.window?.SEVENUndo?.begin("favourite:"+key):null;
  favouriteMutations.add(pending);state.myList=state.myList.filter(value=>listKey(value)!==key);if(!previous)state.myList.unshift(entry);persistMyList();
  try {
    if(state.session)await localAPI(previous?`/api/account/list?profile=${encodeURIComponent(profileId)}&type=${encodeURIComponent(entry.type)}&id=${encodeURIComponent(entry.id)}`:"/api/account/list",{method:previous?"DELETE":"POST",headers:{"Content-Type":"application/json",...authorizedHeaders()},...(!previous?{body:JSON.stringify({profile_id:profileId,content_type:entry.type,tmdb_id:entry.id,title:entry.title,poster_path:entry.poster_path,backdrop_path:entry.backdrop_path,release_date:entry.release_date,vote_average:entry.vote_average,...(!undoable?{added_at:entry.addedAt}:{})})}:{})});
    if(undoActionScope()!==scope)return false;
    if(previous&&undoable)globalThis.window?.SEVENUndo?.offer(ticket,"Removed from Favourites.",async()=>{if(!await toggleMyList(entry,{undoable:false}))throw Error("Could not restore this title. Try again.");return {undone:true};},()=>!isInMyList(entry)&&!favouriteMutations.has(pending));
    return true;
  } catch(error) {
    if(undoActionScope()===scope){state.myList=state.myList.filter(value=>listKey(value)!==key);if(previous)state.myList.push(previous);persistMyList();if(undoable)showToast(error.message||"Could not update Favourites. Try again.");}
    return false;
  } finally {
    favouriteMutations.delete(pending);
    if(undoActionScope()===scope){if(entry.type==="tv")void loadNewEpisodes();await refreshUndoView();}
  }
}

async function api(path, params = {}) {
  const query = new URLSearchParams(params); if (!query.has("language")) query.set("language", DISPLAY_LANGUAGES[currentPreferences().language] || DISPLAY_LANGUAGES.English);
  if (/^(movie|tv)\/\d+$/.test(path)) query.set("append_to_response", [...new Set([...(query.get("append_to_response") || "").split(",").filter(Boolean), path.startsWith("movie/") ? "release_dates" : "content_ratings"])].join(","));
  const controller = new AbortController(), timeout = setTimeout(() => controller.abort(), 12000);
  let response;
  try { response = await fetch(`/api/tmdb/${path}?${query}`, { signal:controller.signal }); }
  catch (error) {
    if (controller.signal.aborted) { const timeoutError = new Error("TMDB took too long to respond."); timeoutError.status = 504; throw timeoutError; }
    throw error;
  } finally { clearTimeout(timeout); }
  if (!response.ok) throw new Error((await response.json().catch(() => ({}))).error || "TMDB is not configured");
  const payload = await response.json();
  return window.SEVENAge.prepare(payload, path, currentProfile()?.kids === true);
}
function useFamilyCatalog() { return currentProfile()?.kids || currentPreferences().familySafe === true; }
async function refreshCatalogForLanguage() {
  const scope = catalogPolicyScope();
  if (state.catalogRequest && state.catalogRequestScope === scope) return state.catalogRequest;
  state.catalogRequestScope = scope;
  const request = refreshCatalogNow().then(() => { if (scope === catalogPolicyScope()) state.catalogKey = activeProfileId(); });
  state.catalogRequest = request;
  let scopeChanged = false;
  try { await request; scopeChanged = scope !== catalogPolicyScope(); }
  finally { if (state.catalogRequest === request) state.catalogRequest = null; }
  // A profile or content preference can change while the parallel catalog calls
  // are in flight. Never leave Home empty after discarding that stale response.
  if (scopeChanged) return refreshCatalogForLanguage();
}
function catalogPolicyScope() { const preferences = currentPreferences(); return JSON.stringify([state.user?.id || "guest",activeProfileId(),currentProfile()?.kids,["maturity","familySafe","blockScary","moviesEnabled","seriesEnabled","language"].map(key => preferences[key])]); }
async function refreshCatalogNow() {
  const scope = catalogPolicyScope();
  if (useFamilyCatalog()) {
    const year = new Date().getFullYear(), certification = currentProfile()?.kids && profileMaturity() === "Kids" ? "PG" : "PG-13", movieParams = { certification_country:"US", "certification.lte":certification, with_genres:"16|10751", sort_by:"popularity.desc" }, showParams = { with_genres:"16|10751", sort_by:"popularity.desc" };
    const [movies, shows, recent, airing, upcomingMovies, upcomingShows, greatMovies, greatShows, adventureMovies, actionShows, trendingData] = await Promise.all([
      api("discover/movie", movieParams), api("discover/tv", showParams),
      api("discover/movie", { ...movieParams, "primary_release_date.gte":`${year - 1}-01-01`, sort_by:"primary_release_date.desc" }),
      api("discover/tv", { ...showParams, "first_air_date.gte":`${year - 1}-01-01`, sort_by:"first_air_date.desc" }),
      api("discover/movie", { ...movieParams, "primary_release_date.gte":profileGateDateKey(), sort_by:"primary_release_date.asc" }),
      api("discover/tv", { ...showParams, "first_air_date.gte":profileGateDateKey(), sort_by:"first_air_date.asc" }),
      api("discover/movie", { ...movieParams, sort_by:"vote_average.desc", "vote_count.gte":80 }),
      api("discover/tv", { ...showParams, sort_by:"vote_average.desc", "vote_count.gte":80 }),
      api("discover/movie", { certification_country:"US", "certification.lte":certification, with_genres:"12", sort_by:"popularity.desc" }),
      api("discover/tv", { with_genres:"10759", sort_by:"popularity.desc" }),
      api("trending/all/week")
    ]);
    if (scope !== catalogPolicyScope()) return;
    const movieList = results(movies), showList = results(shows), recentList = results(recent), airingList = results(airing), trending = results(trendingData);
    state.featuredPool = spotlightCandidates(recentList, airingList, movieList);
    state.featured = state.featuredPool[0] || trending[0] || null;
    state.featuredIndex = 0;
    window.SEVENHero.preload(state.featuredPool);
    state.catalog = { "Trending now":trending, "New movies":recentList, "New series":airingList, "Popular movies":movieList, "Popular series":showList, "Coming soon":upcomingTitles(upcomingMovies, upcomingShows), "All-time greats":shuffle([...results(greatMovies), ...results(greatShows)]), "Action & adventure":shuffle([...results(adventureMovies), ...results(actionShows)]) };
    void loadNewEpisodes();
    return;
  }
  const [featured, trending, movies, shows, recent, airing, upcomingMovies, upcomingShows, topMovies, topShows, actionMovies, actionShows] = await Promise.all([
    api(`tv/${FEATURED_ID}`), api("trending/all/week"), api("movie/popular"), api("tv/popular"), api("movie/now_playing"), api("tv/on_the_air"),
    api("discover/movie", { "primary_release_date.gte":profileGateDateKey(), sort_by:"primary_release_date.asc" }), api("discover/tv", { "first_air_date.gte":profileGateDateKey(), sort_by:"first_air_date.asc" }), api("movie/top_rated"), api("tv/top_rated"),
    api("discover/movie", { with_genres:"28", sort_by:"popularity.desc" }), api("discover/tv", { with_genres:"10759", sort_by:"popularity.desc" })
  ]);
  const month = new Date().getMonth(), year = new Date().getFullYear();
  let seasonalName = "", seasonalParams = null;
  if (month === 8 || month === 9) { seasonalName = "Spooky picks"; seasonalParams = { with_genres:"27", sort_by:"popularity.desc" }; }
  else if (month === 11) { seasonalName = "Holiday favorites"; seasonalParams = { with_keywords:"1563", sort_by:"popularity.desc" }; }
  else if (month === 1) { seasonalName = "Date night picks"; seasonalParams = { with_genres:"10749", sort_by:"popularity.desc" }; }
  else if (month >= 5 && month <= 7) { seasonalName = "Summer blockbusters"; seasonalParams = { with_genres:"28", "primary_release_date.gte":`${year}-06-01`, "primary_release_date.lte":`${year}-08-31`, sort_by:"popularity.desc" }; }
  const seasonalData = seasonalParams ? await api("discover/movie", seasonalParams).catch(() => null) : null;
  if (scope !== catalogPolicyScope()) return;
  state.featuredPool = spotlightCandidates(results(recent), results(airing), results(trending));
  state.featured = state.featuredPool[0] || normalize(featured, "tv");
  state.featuredIndex = 0;
  window.SEVENHero.preload(state.featuredPool);
  state.catalog = { "Trending now": results(trending), "New movies": results(recent), "New series": results(airing), "Popular movies": results(movies), "Popular series": results(shows), "Coming soon": upcomingTitles(upcomingMovies, upcomingShows), "All-time greats": shuffle([...results(topMovies), ...results(topShows)]), "Action & adventure": shuffle([...results(actionMovies), ...results(actionShows)]), ...(seasonalName && seasonalData ? { [seasonalName]: results(seasonalData) } : {}) };
  void loadNewEpisodes();
}
function playMovieNow(movie, resume = false) { const key = { type:"movie", id:movie.id }; state.player = { ...key, title:titleOf(movie), overview:movie.overview, posterPath:movie.poster_path, genreIds:(movie.genres || []).map(genre => genre.id), startAt:resume ? savedStart(key) : 0 }; lastPlayerProgress = null; state.route = "player"; partyHostTitleChanged(); render(); scrollToTop(); }
const GOOGLE_OAUTH_VERIFIER_KEY = "seven.google.oauth.verifier";
const DISCORD_OAUTH_VERIFIER_KEY = "seven.discord.oauth.verifier";
const SOCIAL_OAUTH_CALLBACK_KEY = "seven.social.oauth.callback";
const SOCIAL_OAUTH_CHANNEL_NAME = "seven.social.oauth";
const NATIVE_OAUTH_TRANSACTION_KEY = "seven.native.oauth.transaction";
let nativeOAuthBooted = false, queuedNativeOAuthCallback = "";
let pendingPwaOAuthWindow = null, pendingPwaOAuthChannel = null, pendingPwaOAuthProvider = "", pendingPwaOAuthTimer = 0, socialOAuthTimeout = 0;
function socialProviderLabel(provider) { return provider === "discord" ? "Discord" : "Google"; }
function nativeOAuthBridge() {
  if (window.SEVENNative) {
    if (typeof window.SEVENNative.startOAuth === "function") return { start:url => { if (!window.SEVENNative.startOAuth(url)) throw Error("The Android app could not open the sign-in page. Update SEVEN and try again."); } };
    return { start:() => { throw Error("This Android app version does not support Google or Discord sign-in. Install the latest SEVEN app, then try again."); } };
  }
  if (window.webkit?.messageHandlers?.sevenNativeAuth) return { start:url => window.webkit.messageHandlers.sevenNativeAuth.postMessage({ type:"startOAuth", url }) };
  if (window.chrome?.webview) return { desktop:true, start:url => new Promise((resolve, reject) => {
    const webview = window.chrome.webview;
    const requestId = crypto.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    let settled = false;
    const finish = (callback, value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timeout);
      webview.removeEventListener("message", onMessage);
      callback(value);
    };
    const onMessage = event => {
      if (event.data?.type !== "oauthLaunchResult" || event.data.requestId !== requestId) return;
      if (event.data.success === true) finish(resolve);
      else finish(reject, Error(event.data.error || "SEVEN could not open the sign-in window."));
    };
    const timeout = setTimeout(() => {
      const error = Error("The SEVEN desktop app did not confirm the sign-in window. If your browser did not open, update and restart the app, then try again.");
      error.code = "oauth-bridge-timeout";
      finish(reject, error);
    }, 2500);
    webview.addEventListener("message", onMessage);
    try { webview.postMessage({ type:"startOAuth", requestId, url }); }
    catch (error) { finish(reject, Error(error?.message || "SEVEN could not open the sign-in window.")); }
  }) };
  return null;
}
async function consumeSocialOAuthRedirect(nativeCallbackUrl = "") {
  let callback;
  let nativeTransaction = null;
  if (nativeCallbackUrl) {
    try {
      const callbackURL = new URL(nativeCallbackUrl), params = callbackURL.searchParams;
      if (callbackURL.protocol !== "tv.seven.app:" || callbackURL.hostname !== "oauth" || callbackURL.pathname !== "/callback") throw Error();
      nativeTransaction = JSON.parse(localStorage.getItem(NATIVE_OAUTH_TRANSACTION_KEY) || "null");
      if (!nativeTransaction || !["google", "discord"].includes(nativeTransaction.provider) || typeof nativeTransaction.verifier !== "string" || !Number.isFinite(nativeTransaction.createdAt) || Date.now() - nativeTransaction.createdAt > 10 * 60 * 1000) throw Error();
      localStorage.removeItem(NATIVE_OAUTH_TRANSACTION_KEY);
      callback = { provider:nativeTransaction.provider, code:params.get("code") || "", error:params.has("error") || params.has("error_code") || params.has("error_description") };
    } catch {
      localStorage.removeItem(NATIVE_OAUTH_TRANSACTION_KEY);
      return "Social sign-in could not be completed. Please try again.";
    }
  } else {
    try { callback = JSON.parse(sessionStorage.getItem(SOCIAL_OAUTH_CALLBACK_KEY) || sessionStorage.getItem("seven.google.oauth.callback") || "null"); } catch { callback = null; }
  }
  if (!callback) return "";
  sessionStorage.removeItem(SOCIAL_OAUTH_CALLBACK_KEY);
  sessionStorage.removeItem("seven.google.oauth.callback");
  const provider = callback.provider === "discord" ? "discord" : "google", providerLabel = socialProviderLabel(provider);
  const code = typeof callback.code === "string" ? callback.code : "", providerError = callback.error === true;
  const verifierKey = provider === "discord" ? DISCORD_OAUTH_VERIFIER_KEY : GOOGLE_OAUTH_VERIFIER_KEY;
  const verifier = nativeTransaction?.verifier || sessionStorage.getItem(verifierKey) || (provider === "google" ? sessionStorage.getItem(GOOGLE_OAUTH_VERIFIER_KEY) : "");
  sessionStorage.removeItem(verifierKey);
  if (provider === "google") sessionStorage.removeItem(GOOGLE_OAUTH_VERIFIER_KEY);
  if (providerError) return `${providerLabel} sign-in was cancelled or could not be completed. Please try again.`;
  if (!code || !verifier) return `${providerLabel} sign-in could not be completed. Please try again.`;
  try {
    const data = await localAPI("/api/auth/oauth-exchange", { signal:AbortSignal.timeout(25000), method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify({code,codeVerifier:verifier}) });
    if (!data.session?.access_token) throw Error("No sign-in session was returned.");
    const verified = await window.SEVENAuthSecurity.complete(data);
    persistSession(verified.session, Date.now());
    state.user = verified.user || verified.session.user || null;
    return "";
  } catch { return `${providerLabel} sign-in could not be completed. Please try again.`; }
}
async function finishSocialOAuth(callbackURL = "") {
  clearTimeout(socialOAuthTimeout); socialOAuthTimeout = 0;
  clearInterval(pendingPwaOAuthTimer); pendingPwaOAuthTimer = 0;
  try { pendingPwaOAuthChannel?.close(); } catch { }
  pendingPwaOAuthChannel = null; pendingPwaOAuthWindow = null; pendingPwaOAuthProvider = "";
  const error = await consumeSocialOAuthRedirect(callbackURL);
  if (error) {
    resetSocialOAuthButtons();
    if (document.querySelector("#auth-message")) document.querySelector("#auth-message").textContent = error;
    else showAuth("login", error);
    return;
  }
  if (!state.user?.id) { showAuth("login", "Social sign-in could not be completed. Please try again."); return; }
  hydrateAccount();
  await refreshParentAccessStatus();
  hydrateMyList();
  hydrateWatchlist();
  await Promise.allSettled([loadCloudProgress(), loadMyList(), loadAccountWatchlist()]);
  migrateLegacyProgress();
  scheduleSessionRefresh();
  const firstRun = needsFirstRunOnboarding();
  if (firstRun) beginOnboarding();
  state.route = firstRun ? "onboarding" : "profiles";
  render();
}
function resetSocialOAuthButtons() {
  document.querySelectorAll("[data-social-auth]").forEach(button => {
    button.disabled = false;
    const label = button.querySelector("[data-social-label]");
    if (label) label.textContent = `Continue with ${button.dataset.socialAuth === "discord" ? "Discord" : "Google"}`;
  });
}
window.SEVENNativeAuthCallback = callbackURL => {
  if (typeof callbackURL !== "string" || callbackURL.length > 4096) return;
  if (!nativeOAuthBooted) { queuedNativeOAuthCallback = callbackURL; return; }
  void finishSocialOAuth(callbackURL);
};
window.SEVENNativeAuthCancelled = () => {
  clearTimeout(socialOAuthTimeout); socialOAuthTimeout = 0;
  localStorage.removeItem(NATIVE_OAUTH_TRANSACTION_KEY);
  sessionStorage.removeItem(GOOGLE_OAUTH_VERIFIER_KEY); sessionStorage.removeItem(DISCORD_OAUTH_VERIFIER_KEY); sessionStorage.removeItem("seven.oauth.provider");
  clearInterval(pendingPwaOAuthTimer); pendingPwaOAuthTimer = 0;
  try { pendingPwaOAuthWindow?.close(); } catch { }
  try { pendingPwaOAuthChannel?.close(); } catch { }
  pendingPwaOAuthWindow = null; pendingPwaOAuthChannel = null; pendingPwaOAuthProvider = "";
  resetSocialOAuthButtons();
  const message = document.querySelector("#auth-message");
  if (message) message.textContent = "Sign-in cancelled. You can try again.";
};
function receivePopupOAuthCallback(callback, acknowledge = null) {
  if (!pendingPwaOAuthWindow || callback?.type !== "seven-social-oauth-callback"
      || !["google", "discord"].includes(callback.provider) || callback.provider !== pendingPwaOAuthProvider
      || typeof callback.code !== "string" || callback.code.length > 2048) return;
  const popup = pendingPwaOAuthWindow;
  const channel = pendingPwaOAuthChannel;
  clearInterval(pendingPwaOAuthTimer); pendingPwaOAuthTimer = 0; pendingPwaOAuthWindow = null;
  sessionStorage.setItem(SOCIAL_OAUTH_CALLBACK_KEY, JSON.stringify({ provider:callback.provider, code:callback.code, error:callback.error === true }));
  if (typeof callback.handoffId === "string") {
    const response = { type:"seven-social-oauth-callback-received", handoffId:callback.handoffId };
    try { acknowledge?.(response); } catch { }
    try { channel?.postMessage(response); } catch { }
  }
  try { popup.close(); } catch { }
  try { channel?.close(); } catch { }
  pendingPwaOAuthChannel = null; pendingPwaOAuthProvider = "";
  void finishSocialOAuth();
}
window.addEventListener("message", event => {
  if (event.origin === location.origin && event.source === pendingPwaOAuthWindow) {
    receivePopupOAuthCallback(event.data, response => event.source.postMessage(response, event.origin));
  }
});
async function startSocialOAuth(provider, mode) {
  if (!['google','discord'].includes(provider)) return;
  const button = document.querySelector(`[data-social-auth="${provider}"]`), label = button?.querySelector("[data-social-label]"), message = document.querySelector("#auth-message"), providerLabel = socialProviderLabel(provider);
  if (!button || button.disabled || document.querySelector("[data-social-auth]:disabled")) return;
  button.disabled = true; if (label) label.textContent = `Connecting to ${providerLabel}…`; if (message) message.textContent = "";
  let nativeBridge = null;
  let pwaPopup = null;
  try {
    nativeBridge = nativeOAuthBridge();
    if (!nativeBridge) {
      try { pwaPopup = window.open("about:blank", "_blank", "popup,width=520,height=700"); } catch { pwaPopup = null; }
      if (!pwaPopup) throw Error("Your browser blocked the sign-in pop-up. Allow pop-ups for SEVEN, then try again.");
      pendingPwaOAuthWindow = pwaPopup;
      pendingPwaOAuthProvider = provider;
      if ("BroadcastChannel" in window) {
        pendingPwaOAuthChannel = new BroadcastChannel(SOCIAL_OAUTH_CHANNEL_NAME);
        pendingPwaOAuthChannel.onmessage = event => receivePopupOAuthCallback(event.data);
      }
    }
    const config = await localAPI("/api/config", {signal:AbortSignal.timeout(10000)});
    if (!config.supabase?.url) throw Error(`${providerLabel} sign-in is not configured yet.`);
    const supabaseUrl = new URL(config.supabase.url);
    if (supabaseUrl.protocol !== "https:" && supabaseUrl.hostname !== "localhost") throw Error(`${providerLabel} sign-in is not configured yet.`);
    const bytes = crypto.getRandomValues(new Uint8Array(32)), verifier = btoa(String.fromCharCode(...bytes)).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/g,"");
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier));
    const challenge = btoa(String.fromCharCode(...new Uint8Array(digest))).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/g,"");
    if (nativeBridge) localStorage.setItem(NATIVE_OAUTH_TRANSACTION_KEY, JSON.stringify({ provider, verifier, createdAt:Date.now() }));
    else {
      sessionStorage.setItem(provider === "discord" ? DISCORD_OAUTH_VERIFIER_KEY : GOOGLE_OAUTH_VERIFIER_KEY, verifier);
      sessionStorage.setItem("seven.oauth.provider", provider);
      try {
        if (pwaPopup) {
          pwaPopup.sessionStorage.setItem(provider === "discord" ? DISCORD_OAUTH_VERIFIER_KEY : GOOGLE_OAUTH_VERIFIER_KEY, verifier);
          pwaPopup.sessionStorage.setItem("seven.oauth.provider", provider);
        }
      } catch { /* Keep the installed PWA transaction available in the opener. */ }
    }
    const redirect = nativeBridge?.desktop ? new URL("oauth-callback.html", document.baseURI).href : nativeBridge ? "tv.seven.app://oauth/callback" : new URL("oauth-callback.html", document.baseURI).href;
    const authorize = new URL("/auth/v1/authorize", supabaseUrl); authorize.searchParams.set("provider",provider); authorize.searchParams.set("redirect_to",redirect); authorize.searchParams.set("code_challenge",challenge); authorize.searchParams.set("code_challenge_method","s256");
    if (nativeBridge) {
      await nativeBridge.start(authorize.href);
      if (nativeBridge.desktop && message) message.textContent = "Finish signing in in your browser, then choose Return to SEVEN.";
    }
    else {
      pwaPopup.location.replace(authorize.href);
      clearInterval(pendingPwaOAuthTimer);
      pendingPwaOAuthTimer = setInterval(() => {
        if (pendingPwaOAuthWindow !== pwaPopup || !pwaPopup.closed) return;
        clearInterval(pendingPwaOAuthTimer); pendingPwaOAuthTimer = 0; pendingPwaOAuthWindow = null;
        try { pendingPwaOAuthChannel?.close(); } catch { }
        pendingPwaOAuthChannel = null; pendingPwaOAuthProvider = "";
        sessionStorage.removeItem(provider === "discord" ? DISCORD_OAUTH_VERIFIER_KEY : GOOGLE_OAUTH_VERIFIER_KEY);
        sessionStorage.removeItem("seven.oauth.provider");
        button.disabled = false; if (label) label.textContent = `Continue with ${providerLabel}`;
        if (message) message.textContent = `${providerLabel} sign-in window was closed. Try again when you’re ready.`;
      }, 500);
    }
    if (nativeBridge || pwaPopup) socialOAuthTimeout = setTimeout(() => window.SEVENNativeAuthCancelled?.(), 9 * 60 * 1000);
  } catch (error) {
    try { pwaPopup?.close(); } catch { }
    if (pendingPwaOAuthWindow === pwaPopup) pendingPwaOAuthWindow = null;
    clearInterval(pendingPwaOAuthTimer); pendingPwaOAuthTimer = 0;
    try { pendingPwaOAuthChannel?.close(); } catch { }
    pendingPwaOAuthChannel = null; pendingPwaOAuthProvider = "";
    clearTimeout(socialOAuthTimeout); socialOAuthTimeout = 0;
    const bridgeDidNotConfirm = error.code === "oauth-bridge-timeout";
    if (!bridgeDidNotConfirm) try { localStorage.removeItem(NATIVE_OAUTH_TRANSACTION_KEY); } catch { }
    try { sessionStorage.removeItem(provider === "discord" ? DISCORD_OAUTH_VERIFIER_KEY : GOOGLE_OAUTH_VERIFIER_KEY); sessionStorage.removeItem("seven.oauth.provider"); } catch { }
    if (message) message.textContent = error.message || `${providerLabel} sign-in is temporarily unavailable.`;
    button.disabled = false; if (label) label.textContent = `Continue with ${providerLabel}`;
    if (bridgeDidNotConfirm) socialOAuthTimeout = setTimeout(() => window.SEVENNativeAuthCancelled?.(), 9 * 60 * 1000);
  }
}
async function boot() {
  renderLoading();
  const verifiedEmail = await consumeEmailVerificationRedirect();
  const socialAuthError = await consumeSocialOAuthRedirect();
  const params = new URLSearchParams(location.search);
  state.pendingWatch = params.get("watch") || null;
  const deep = (params.get("title") || "").match(/^(movie|tv):(\d+)(?::(\d+):(\d+))?$/);
  const restoring = beginSessionRestore();
  let initialAccountRender = null;
  // The saved identity and profiles are safe to show locally while the renewable
  // session is checked. This keeps a slow refresh from exposing the splash's
  // final logo frame before the profile selector has even been rendered.
  if (state.user && !deep && navigator.onLine) {
    applyLocale();
    hydrateAccount();
    state.route = needsFirstRunOnboarding() ? "onboarding" : "profiles";
    if (state.route === "onboarding") beginOnboarding();
    render();
    initialAccountRender = { userId:state.user.id, route:state.route, account:JSON.stringify(state.account) };
    markStartupReady();
  }
  await restoring;
  applyLocale();
  if (state.pendingWatch && deep) {
    if (deep[1] === "movie") { await openItem("movie", Number(deep[2])); if (state.movie) playMovieNow(state.movie); return; }
    await openItem("tv", Number(deep[2]));
    if (state.series) { state.selectedSeason = Number(deep[3]) || 1; playEpisode(Number(deep[4]) || 1, false); }
    return;
  }
  if (deep) { await openItem(deep[1], Number(deep[2])); return; }
  if (!navigator.onLine) return renderOfflineScreen();
  if (state.user) {
    const nextRoute = needsFirstRunOnboarding() ? "onboarding" : "profiles";
    if (!hasPendingProfileGateSelection()) {
      state.route = nextRoute;
      const accountChanged = !initialAccountRender
        || initialAccountRender.userId !== state.user.id
        || initialAccountRender.route !== state.route
        || initialAccountRender.account !== JSON.stringify(state.account);
      if (accountChanged) {
        if (state.route === "onboarding") beginOnboarding();
        render();
      }
    }
    markStartupReady();
    await loadStartupData();
  } else {
    state.route = "home";
    const startupData = loadStartupData();
    render();
    markStartupReady();
    await startupData;
  }
  if (socialAuthError) showAuth("login", socialAuthError);
  else if (verifiedEmail) await finishEmailVerification(verifiedEmail);
  else if (state.emailVerificationError) {
    const pendingVerification=readPendingEmailVerification();
    if(pendingVerification){showAuthPending(pendingVerification.email);document.querySelector('[data-email-message]').textContent=state.emailVerificationError;}
    else showAuth('login',state.emailVerificationError);
  }
  else if(params.get('auth')==='login'&&!state.user)showAuth('login');
  else {
    const pendingVerification = readPendingEmailVerification();
    if (pendingVerification) showAuthPending(pendingVerification.email);
  }
}
async function loadStartupData() {
  if (!navigator.onLine) return renderOfflineScreen();
  try {
    await refreshCatalogForLanguage();
    state.error = null;
  } catch (error) {
    const status = error.status || 0, message = String(error.message || "");
    if (!navigator.onLine || [502, 503, 504].includes(status) || /failed to fetch|network/i.test(message)) return renderOfflineScreen();
    state.featured = { id: FEATURED_ID, type: "tv", name: "The Good Doctor", overview: "Add a TMDB Read Access Token to enable posters, descriptions, categories, and search.", backdrop_path: null };
    state.catalog = {};
    state.error = error.message;
  }
  if (!state.user || state.route !== "profiles") render();
}
function renderOfflineScreen() {
  app.innerHTML = `<main class="offline-screen"><img class="offline-logo" src="assets/seven-wordmark-v2.png" alt="SEVEN"><span class="brand">${t("NO CONNECTION")}</span><h1>${t("You're offline")}</h1><p>${t("SEVEN needs an internet connection to load titles and your profiles. Check your network and try again.")}</p><button class="offline-retry" data-retry-connection>${t("Try again")}</button></main>`;
  document.querySelector("[data-retry-connection]").onclick = retryConnection;
}
async function retryConnection() {
  renderLoading();
  if (state.user) { state.route = "profiles"; render(); }
  await loadStartupData();
}
function shuffle(items) { const copy = [...items]; for (let index = copy.length - 1; index > 0; index -= 1) { const target = Math.floor(Math.random() * (index + 1)); [copy[index], copy[target]] = [copy[target], copy[index]]; } return copy; }
function spotlightCandidates(...groups) {
  const seen = new Set();
  return shuffle(groups.flat()).filter(item => {
    if (!item?.id || !(item.backdrop_path || item.poster_path)) return false;
    const key = `${contentType(item)}:${item.id}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  }).slice(0, 12);
}
function sharedTitleTarget() { const value = new URLSearchParams(window.location.search).get("title") || "", match = value.match(/^(movie|tv):(\d+)$/); return match ? { type:match[1], id:Number(match[2]) } : null; }
function maturityForProfile(profile) { return profile?.kids ? (["Kids", "13+", "16+"].includes(profile.preferences?.maturity) ? profile.preferences.maturity : "Kids") : "18+"; }
function profileMaturity() { return maturityForProfile(currentProfile()); }
function contentType(item) { return ["movie", "tv"].includes(item.type) ? item.type : (item.media_type === "tv" || item.name || item.original_name ? "tv" : "movie"); }
function restrictedTitles(profile = currentProfile()) { return Array.isArray(profile?.restrictedTitles) ? profile.restrictedTitles.filter(item => item?.id && item?.type) : []; }
function contentGenreIds(item) { return item.genre_ids || item.genreIds || (item.genres || []).map(genre => genre.id); }
function contentAllowed(item, { directSearch = false } = {}) { if (!item) return false; const profile = currentProfile(), preferences = currentPreferences(), type = contentType(item), genres = contentGenreIds(item), has = id => genres.includes(id), restricted = restrictedTitles(profile).some(entry => entry.type === type && Number(entry.id) === Number(item.id)); if (restricted || (!directSearch && isHiddenTitle(item))) return false; if (preferences.moviesEnabled === false && type === "movie") return false; if (preferences.seriesEnabled === false && type === "tv") return false; if (!directSearch && preferences.familySafe && [27, 53, 80, 9648, 10752].some(has)) return false; if (!directSearch && preferences.blockScary && [27, 53, 9648].some(has)) return false; return window.SEVENAge.allowed(item, profileMaturity()); }
// Sparse saved records lack genres. The age check uses fetched classifications, not saved card data.
let ageRefreshTimer = null;
function primeSavedAgeRatings() {
  if (!currentProfile()?.kids) return;
  let items = [];
  if (state.route === "home") items = state.accountProgress.filter(item => item.key?.startsWith(`seven-progress-${activeProfileId()}-`)).slice(0,200);
  else if (state.route === "my-list") items = listItems();
  else if (state.route === "watchlist" && state.watchlistProfileId === activeProfileId() && state.watchlistOwnerId === accountWatchlistUserId()) items = state.watchlist;
  else if (["history","stats"].includes(state.route)) items = historyEntries();
  else if (state.route === "liked") items = likedTitles();
  else if (state.route === "hidden") items = hiddenTitles();
  // Only public title identities are requested; private lists/history never leave this device here.
  items.slice(0,1000).forEach(item => { void window.SEVENAge.ensure(item); });
}
window.addEventListener("seven-age-ratings-ready", () => {
  clearTimeout(ageRefreshTimer);
  ageRefreshTimer = setTimeout(() => {
    if (!currentProfile()?.kids || state.catalogRequest || window.SEVENAge.pending()) return;
    if (!["home","my-list","watchlist","history","hidden","liked","stats","person","movie","series","player","franchise"].includes(state.route)) return;
    // Don't replace an already playing iframe or interrupt text entry/PINs/dialogs.
    if (state.route === "player" && document.querySelector("iframe.player")) return;
    if (document.querySelector(".modal") || /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName || "")) return;
    const x = scrollX, y = scrollY; render(); window.scrollTo(x,y);
  }, 80);
});
function renderRestrictedTitle(item) {
  stopPlayerProgressPolling();
  const record = window.SEVENAge.get(item), waiting = currentProfile()?.kids && !record;
  if (waiting) void window.SEVENAge.ensure(item);
  app.innerHTML = `${header()}<main class="age-restriction-page"><h1>${t(waiting ? "Checking age rating…" : "Not available for this profile")}</h1><p>${t(waiting ? "This title will open once its rating is checked." : currentProfile()?.kids && record?.status !== "rated" ? "We couldn’t verify a US age rating for this title. Unrated titles stay hidden on restricted profiles." : "This profile’s content settings don’t allow this title.")}</p><div><button class="secondary" type="button" data-home>${t("Back to Home")}</button>${!waiting && currentProfile()?.kids && record?.status !== "rated" ? `<button class="secondary" type="button" data-retry-age>${t("Try again")}</button>` : ""}</div></main>${footer()}`;
  bindCommon();
  document.querySelector("[data-retry-age]")?.addEventListener("click", () => { void window.SEVENAge.ensure(item,{force:true}); renderRestrictedTitle(item); });
}
function results(payload, options) { return (payload.results || []).filter(item => item.media_type !== "person" && contentAllowed(item, options)).map(item => normalize(item)); }
function normalize(item, fallbackType) { return { ...item, type: ["movie", "tv"].includes(item.type) ? item.type : (item.media_type === "movie" || item.title ? "movie" : fallbackType || "tv") }; }
function releaseDateOf(item) { return String(item.release_date || item.first_air_date || item.releaseDate || "").slice(0, 10); }
function upcomingTitles(movieResults, seriesResults) {
  const today = profileGateDateKey(), items = [
    ...results(movieResults).map(item => normalize(item, "movie")),
    ...results(seriesResults).map(item => normalize(item, "tv"))
  ];
  const unique = new Map();
  items.filter(item => /^\d{4}-\d{2}-\d{2}$/.test(releaseDateOf(item)) && releaseDateOf(item) >= today)
    .forEach(item => unique.set(`${contentType(item)}:${item.id}`, { ...item, type:contentType(item) }));
  return [...unique.values()].sort((a, b) => releaseDateOf(a).localeCompare(releaseDateOf(b)) || (Number(b.popularity) || 0) - (Number(a.popularity) || 0)).slice(0, 20);
}
function header() {
  const profile = currentProfile();
  const titleRoute = ["movie", "series"].includes(state.route);
  const activeNav = state.route === "home" ? "home" : state.route === "for-you" ? "for-you" : state.route === "catalog" ? (state.browse?.type === "tv" ? "shows" : "movies") : "";
  const account = state.user ? `<button class="account signed-in" data-account title="Account" aria-label="Account">${profile ? `${profileAvatar(profile)}<i class="account-caret" aria-hidden="true">▾</i>` : "Account"}</button>` : `<button class="account account-guest" data-auth aria-label="Guest profile. Sign in or create an account" title="Guest profile"><svg class="account-guest-icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8" r="3.25"/><path d="M5.5 20c.65-3.55 2.82-5.4 6.5-5.4s5.85 1.85 6.5 5.4"/></svg></button>`;
  const search = currentPreferences().searchEnabled !== false ? `<div class="search" role="search"><span>⌕</span><input id="search" value="${escapeHTML(state.search)}" placeholder="Titles, actors, directors" autocomplete="off" enterkeyhint="search" maxlength="160" aria-label="Search titles, actors and directors"><div class="search-suggestions" hidden></div></div><button class="msearch-open" data-msearch aria-label="Search"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/></svg></button>` : "";
  const homeLink = `<button class="nav-link ${activeNav === "home" ? "active" : ""}" data-home><svg class="nav-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="m3 10 9-7 9 7v10a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1Z"/></svg><span>${t("Home")}</span></button>`;
  const forYouLink = `<button class="nav-link ${activeNav === "for-you" ? "active" : ""}" data-for-you><svg class="nav-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="m12 3 1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8ZM19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8Z"/></svg><span>${t("For You")}</span></button>`;
  const moviesLink = `<button class="nav-link ${activeNav === "movies" ? "active" : ""}" data-movies><svg class="nav-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5h16v15H4Z M4 9h16 M8 5l3 4m2-4 3 4M8 20l3-4m2 4 3-4"/></svg><span>${t("Movies")}</span></button>`;
  const seriesLink = `<button class="nav-link ${activeNav === "shows" ? "active" : ""}" data-shows><svg class="nav-icon" viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="M8 2l3 3m5-3-3 3"/></svg><span>${t("Series")}</span></button>`;
  const navigation = `<nav aria-label="Main navigation">${homeLink}${forYouLink}${moviesLink}${seriesLink}</nav>`;
  const browseActive = ["catalog", "all-catalog", "movie", "series", "franchise"].includes(state.route);
  const mobileNavigation = `<nav class="app-mobile-nav" aria-label="Mobile main navigation">${homeLink}${forYouLink}<button class="nav-link ${browseActive ? "active" : ""}" data-mobile-browse><svg class="nav-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5h16v15H4Z M4 9h16 M8 5l3 4m2-4 3 4"/></svg><span>${t("Browse")}</span></button></nav>`;
  return `<header class="main-header app-header"><button class="wordmark logo-only${titleRoute ? " title-route-wordmark" : ""}" data-home aria-label="SEVEN home"><img src="assets/seven-wordmark-v2.png" alt="SEVEN"></button>${navigation}${search}${account}</header>${mobileNavigation}`;
}
function footer() { return `<footer class="site-footer"><div class="footer-shell"><div class="footer-main"><div class="footer-brand"><button class="footer-wordmark" data-home aria-label="SEVEN home">SEVEN</button><span>${t("Stories worth finding.")}</span></div><nav class="footer-links" aria-label="Footer navigation"><button data-home>${t("Home")}</button><button data-for-you>${t("For You")}</button><button data-movies>${t("Movies")}</button><button data-shows>${t("Series")}</button><button data-favourites>${t("Favourites")}</button><button data-watchlist>${t("Watchlist")}</button></nav><a class="footer-top" href="#app" aria-label="${t("Back to top")}"><span aria-hidden="true">↑</span></a></div><div class="footer-bottom"><small class="footer-disclaimer">Title details, artwork, and trailers are powered by <a href="https://www.themoviedb.org/" target="_blank" rel="noreferrer">TMDB</a>. SEVEN uses the TMDB API but is not endorsed or certified by TMDB. TMDB provides metadata only, not playback rights.</small><span class="footer-copyright">© 2026 SEVEN. All rights reserved.</span></div></div></footer>`; }
function appRouteIdentity() {
  const route = state.route;
  if (route === "movie") return `${route}:${state.movie?.id || ""}`;
  if (route === "series") return `${route}:${state.series?.id || ""}`;
  if (route === "franchise") return `${route}:${state.franchise?.collection?.id || ""}`;
  if (route === "person") return `${route}:${state.person?.id || ""}`;
  if (route === "player") return `${route}:${state.player?.type || ""}:${state.player?.id || ""}:${state.player?.season || 0}:${state.player?.episode || 0}`;
  if (route === "catalog") return `${route}:${state.browse?.type || ""}:${state.browse?.genre || "all"}`;
  if (route === "all-catalog") return `${route}:${state.allCatalog?.type || ""}:${state.allCatalog?.genre || "all"}`;
  if (route === "search") return `${route}:${String(state.search || "").trim().toLowerCase()}`;
  if (route === "explore") return `${route}:${state.exploreView?.name || ""}`;
  if (route === "onboarding") return `${route}:${state.onboardingStep || 1}`;
  if (route === "profile-settings") return `${route}:${state.profileSettingsCategory || "home"}:${state.profileDraft?.id || ""}`;
  return route;
}
function appRouteSnapshot() {
  return { route:state.route, identity:appRouteIdentity(), scrollX:window.scrollX || 0, scrollY:window.scrollY || 0, values:Object.fromEntries(APP_ROUTE_STATE_KEYS.map(key => [key, state[key]])) };
}
function appNavigationEntry(index) {
  const current = history.state && typeof history.state === "object" ? history.state : {};
  return { ...current, sevenNavigation:{ index } };
}
function syncAppRouteHistory() {
  if (appNavigationRestoring) return;
  const snapshot = appRouteSnapshot();
  if (!appNavigationReady) {
    appNavigationReady = true;
    appNavigationIndex = 0;
    appNavigationIdentity = snapshot.identity;
    if ("scrollRestoration" in history) history.scrollRestoration = "manual";
    history.replaceState(appNavigationEntry(0), "", location.href);
    appRouteSnapshots.clear();
    appRouteSnapshots.set(0, snapshot);
    return;
  }
  if (snapshot.identity === appNavigationIdentity) {
    appRouteSnapshots.set(appNavigationIndex, snapshot);
    return;
  }
  const previous = appRouteSnapshots.get(appNavigationIndex);
  if (previous) { previous.scrollX = window.scrollX || 0; previous.scrollY = window.scrollY || 0; }
  for (const index of appRouteSnapshots.keys()) if (index > appNavigationIndex) appRouteSnapshots.delete(index);
  appNavigationIndex += 1;
  history.pushState(appNavigationEntry(appNavigationIndex), "", location.href);
  appNavigationIdentity = snapshot.identity;
  appRouteSnapshots.set(appNavigationIndex, { ...snapshot, scrollX:0, scrollY:0 });
}
function navigateBackInApp(fallback) {
  if (history.state?.sevenNavigation?.index === appNavigationIndex && appNavigationIndex > 0 && appRouteSnapshots.has(appNavigationIndex - 1)) {
    history.back();
    return true;
  }
  fallback?.();
  return false;
}
function resetAppNavigation() { appRouteSnapshots.clear(); appNavigationIndex = 0; appNavigationReady = false; appNavigationIdentity = ""; }
function settingsPageContent() {
  return app?.querySelector(":scope > main.settings-screen, :scope > main.settings-subpage, :scope > .settings-transition-stage > main.settings-screen:not(.settings-transition-outgoing), :scope > .settings-transition-stage > main.settings-subpage:not(.settings-transition-outgoing)") || null;
}
function settingsPageTransitionSupported() { return Boolean(document.documentElement.animate || Element.prototype.animate); }
function markSettingsPageTransition(direction) {
  const request = { direction, sourceIdentity:appRouteIdentity(), sourceScrollX:window.scrollX || 0, sourceScrollY:window.scrollY || 0, restoreScroll:null };
  settingsTransitionIntent = request;
  return request;
}
function settingsTransitionIsReduced() {
  return Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)").matches || window.SEVEN_REDUCED_MOTION === true || window.SEVEN_NATIVE_ANIMATION_SCALE === 0);
}
function settingsTransitionAnnouncer() {
  let node = document.querySelector(".settings-page-announcer");
  if (!node) { node = document.createElement("div"); node.className = "settings-page-announcer"; node.setAttribute("role", "status"); node.setAttribute("aria-live", "polite"); node.setAttribute("aria-atomic", "true"); document.body.append(node); }
  return node;
}
function removeDuplicateSettingsPageIds(outgoing, incoming) {
  const incomingIds = new Set([...(incoming.id ? [incoming.id] : []), ...[...incoming.querySelectorAll("[id]")].map(node => node.id)]);
  const references = ["for", "aria-labelledby", "aria-describedby", "aria-controls", "aria-owns", "aria-activedescendant", "headers"];
  const replacements = new Map();
  const nodes = [outgoing, ...outgoing.querySelectorAll("[id]")];
  for (const node of nodes) {
    if (node.id && incomingIds.has(node.id)) {
      if (node.id === "profile-settings-form") node.classList.add("settings-transition-profile-form");
      const replacement = `settings-outgoing-${node.id}`;
      replacements.set(node.id, replacement);
      node.id = replacement;
    }
  }
  [outgoing, ...outgoing.querySelectorAll("*")].forEach(node => references.forEach(attribute => {
    const value = node.getAttribute(attribute);
    if (value) node.setAttribute(attribute, value.split(/\s+/).map(id => replacements.get(id) || id).join(" "));
  }));
}
function finishSettingsPageTransition() {
  const transition = settingsTransitionActive;
  if (!transition) return;
  settingsTransitionActive = null;
  clearTimeout(transition.timeout);
  transition.animations.forEach(animation => { try { animation.cancel(); } catch {} });
  transition.scrim?.remove();
  if (transition.incoming?.isConnected) {
    transition.incoming.classList.remove("settings-transition-page", "settings-transition-incoming");
    if (transition.originalIncomingStyle === null) transition.incoming.removeAttribute("style");
    else transition.incoming.setAttribute("style", transition.originalIncomingStyle);
    transition.stage?.replaceWith(transition.incoming);
  } else transition.stage?.remove();
  transition.outgoing?.remove();
  const restore = transition.restoreScroll || { x:0, y:0 };
  window.scrollTo(restore.x, restore.y);
  syncHeaderScroll();
  if (settingsToastAfterTransition) {
    const notice = settingsToastAfterTransition;
    settingsToastAfterTransition = "";
    window.SEVENSettingsUI?.toast(notice);
  }
}
function beginSettingsPageTransition(request, outgoing, incoming, oldGeometry) {
  const reduced = settingsTransitionIsReduced();
  const phone = window.innerWidth <= SETTINGS_PAGE_TRANSITION.phoneBreakpointPx || window.matchMedia?.("(pointer: coarse)").matches;
  const direction = request.direction;
  const totalDuration = reduced ? SETTINGS_PAGE_TRANSITION.reducedDurationMs : phone ? SETTINGS_PAGE_TRANSITION.phoneDurationMs : SETTINGS_PAGE_TRANSITION.desktopExitDurationMs + SETTINGS_PAGE_TRANSITION.desktopDurationMs;
  const restoreScroll = request.restoreScroll || { x:0, y:0 };
  const incomingRect = incoming.getBoundingClientRect();
  const incomingStyle = getComputedStyle(incoming);
  const originalIncomingStyle = incoming.getAttribute("style");
  const parent = incoming.parentElement;
  const parentStyle = getComputedStyle(parent);
  const parentWidth = parent.clientWidth - parseFloat(parentStyle.borderLeftWidth || "0") - parseFloat(parentStyle.borderRightWidth || "0") - parseFloat(parentStyle.paddingLeft || "0") - parseFloat(parentStyle.paddingRight || "0");
  const incomingHeight = Math.max(incomingRect.height, incoming.scrollHeight);
  const outgoingHeight = Math.max(oldGeometry.height, oldGeometry.scrollHeight || 0);
  const stage = document.createElement("div");
  stage.className = "settings-transition-stage";
  stage.style.width = `${Math.max(0, parentWidth)}px`;
  stage.style.height = `${Math.max(incomingHeight, outgoingHeight)}px`;
  stage.style.marginTop = `${parseFloat(incomingStyle.marginTop) || 0}px`;
  stage.style.marginBottom = `${parseFloat(incomingStyle.marginBottom) || 0}px`;
  incoming.replaceWith(stage);
  stage.append(outgoing, incoming);

  const placeLayer = (page, width, height, left, layerClass, zIndex) => {
    page.classList.add("settings-transition-page", layerClass);
    page.style.boxSizing = "border-box";
    page.style.position = "absolute";
    page.style.top = "0";
    page.style.left = `${left}px`;
    page.style.width = `${width}px`;
    page.style.height = `${height}px`;
    page.style.margin = "0";
    page.style.zIndex = String(zIndex);
    page.style.willChange = "transform, opacity";
  };
  const incomingWidth = incomingRect.width || parentWidth;
  const outgoingWidth = oldGeometry.width || incomingWidth;
  const stagePageLeft = Math.max(0, (parentWidth - incomingWidth) / 2);
  placeLayer(outgoing, outgoingWidth, outgoingHeight, Math.max(0, (parentWidth - outgoingWidth) / 2), "settings-transition-outgoing", direction === "forward" ? 1 : 3);
  placeLayer(incoming, incomingWidth, Math.max(incomingHeight, 1), stagePageLeft, "settings-transition-incoming", direction === "forward" ? 3 : 1);
  if (phone && !reduced) incoming.style.backgroundColor = "var(--bg, #050505)";
  outgoing.inert = true;
  outgoing.setAttribute("aria-hidden", "true");
  removeDuplicateSettingsPageIds(outgoing, incoming);

  const scrim = phone && !reduced ? document.createElement("div") : null;
  if (scrim) {
    scrim.className = "settings-transition-scrim";
    scrim.setAttribute("aria-hidden", "true");
    scrim.style.position = "absolute";
    scrim.style.top = "0";
    scrim.style.left = "0";
    scrim.style.width = "100%";
    scrim.style.height = "100%";
    scrim.style.zIndex = "2";
    scrim.style.pointerEvents = "none";
    scrim.style.background = "#000";
    scrim.style.opacity = direction === "back" ? String(SETTINGS_PAGE_TRANSITION.phoneDimOpacity) : "0";
    scrim.style.willChange = "opacity";
    stage.append(scrim);
  }

  const transition = { stage, outgoing, incoming, scrim, animations:[], timeout:0, originalIncomingStyle, restoreScroll };
  settingsTransitionActive = transition;
  const animate = (element, keyframes, duration, easing, delay = 0) => {
    if (duration <= 0 || !element?.animate) return;
    transition.animations.push(element.animate(keyframes, { duration, easing, delay, fill:"both" }));
  };
  window.scrollTo(0, 0);
  const outgoingY = -(request.sourceScrollY || 0);
  const incomingY = direction === "back" ? -(restoreScroll.y || 0) : 0;
  if (reduced) {
    animate(outgoing, [{ opacity:1 }, { opacity:0 }], totalDuration, "ease-out");
    animate(incoming, [{ opacity:0 }, { opacity:1 }], totalDuration, "ease-out");
  } else if (phone) {
    if (direction === "forward") {
      animate(outgoing, [{ transform:`translate3d(0,${outgoingY}px,0)` }, { transform:`translate3d(${SETTINGS_PAGE_TRANSITION.phoneOutgoingOffset},${outgoingY}px,0)` }], totalDuration, SETTINGS_PAGE_TRANSITION.phoneEasing);
      animate(incoming, [{ transform:"translate3d(100%,0,0)" }, { transform:"translate3d(0,0,0)" }], totalDuration, SETTINGS_PAGE_TRANSITION.phoneEasing);
      animate(scrim, [{ opacity:0 }, { opacity:SETTINGS_PAGE_TRANSITION.phoneDimOpacity }], totalDuration, SETTINGS_PAGE_TRANSITION.phoneEasing);
    } else {
      animate(incoming, [{ transform:`translate3d(${SETTINGS_PAGE_TRANSITION.phoneOutgoingOffset},${incomingY}px,0)` }, { transform:`translate3d(0,${incomingY}px,0)` }], totalDuration, SETTINGS_PAGE_TRANSITION.phoneEasing);
      animate(outgoing, [{ transform:`translate3d(0,${outgoingY}px,0)` }, { transform:`translate3d(100%,${outgoingY}px,0)` }], totalDuration, SETTINGS_PAGE_TRANSITION.phoneEasing);
      animate(scrim, [{ opacity:SETTINGS_PAGE_TRANSITION.phoneDimOpacity }, { opacity:0 }], totalDuration, SETTINGS_PAGE_TRANSITION.phoneEasing);
    }
  } else if (direction === "forward") {
    animate(outgoing, [{ opacity:1, transform:`translate3d(0,${outgoingY}px,0)` }, { opacity:0, transform:`translate3d(0,${outgoingY}px,0)` }], SETTINGS_PAGE_TRANSITION.desktopExitDurationMs, "ease-out");
    animate(incoming, [{ opacity:0, transform:"translate3d(12px,0,0)" }, { opacity:1, transform:"translate3d(0,0,0)" }], SETTINGS_PAGE_TRANSITION.desktopDurationMs, SETTINGS_PAGE_TRANSITION.desktopEasing, SETTINGS_PAGE_TRANSITION.desktopExitDurationMs);
  } else {
    const backOffset = SETTINGS_PAGE_TRANSITION.desktopOffsetPx * -1;
    animate(outgoing, [{ opacity:1, transform:`translate3d(0,${outgoingY}px,0)` }, { opacity:0, transform:`translate3d(0,${outgoingY}px,0)` }], SETTINGS_PAGE_TRANSITION.desktopExitDurationMs, "ease-out");
    animate(incoming, [{ opacity:0, transform:`translate3d(${backOffset}px,${incomingY}px,0)` }, { opacity:1, transform:`translate3d(0,${incomingY}px,0)` }], SETTINGS_PAGE_TRANSITION.desktopDurationMs, SETTINGS_PAGE_TRANSITION.desktopEasing, SETTINGS_PAGE_TRANSITION.desktopExitDurationMs);
  }

  const heading = incoming.querySelector("h1");
  if (heading) {
    if (!heading.hasAttribute("tabindex")) heading.setAttribute("tabindex", "-1");
    heading.focus({ preventScroll:true });
    const title = heading.textContent.trim();
    if (title) { document.title = `${title} | SEVEN`; settingsTransitionAnnouncer().textContent = title; }
  }
  transition.timeout = window.setTimeout(finishSettingsPageTransition, SETTINGS_PAGE_TRANSITION.safetyTimeoutMs);
  const endDelay = reduced ? totalDuration : phone ? totalDuration : SETTINGS_PAGE_TRANSITION.desktopExitDurationMs + SETTINGS_PAGE_TRANSITION.desktopDurationMs;
  window.setTimeout(() => { if (settingsTransitionActive === transition) finishSettingsPageTransition(); }, endDelay);
}
function renderWithSettingsPageTransition(renderPage) {
  if (settingsTransitionActive) finishSettingsPageTransition();
  const request = settingsTransitionIntent;
  settingsTransitionIntent = null;
  const outgoing = request ? settingsPageContent() : null;
  const oldRect = outgoing?.getBoundingClientRect();
  const oldGeometry = outgoing ? { width:oldRect.width, height:Math.max(oldRect.height, outgoing.scrollHeight) } : null;
  const sourceIdentity = request?.sourceIdentity;
  if (outgoing && request) { outgoing.inert = true; outgoing.setAttribute("aria-hidden", "true"); }
  renderPage();
  const incoming = request ? settingsPageContent() : null;
  const destinationIdentity = appRouteIdentity();
  if (outgoing && incoming && outgoing !== incoming && sourceIdentity !== destinationIdentity && settingsPageTransitionSupported()) beginSettingsPageTransition(request, outgoing, incoming, oldGeometry);
  else {
    outgoing?.removeAttribute("aria-hidden");
    if (outgoing) outgoing.inert = false;
    if (settingsToastAfterTransition) { const notice = settingsToastAfterTransition; settingsToastAfterTransition = ""; window.SEVENSettingsUI?.toast(notice); }
  }
}
document.addEventListener("click", event => {
  const control = event.target.closest?.("button, a");
  if (!control) return;
  const settingsPage = control.closest(".settings-screen, .settings-subpage");
  if (!settingsPage) return;
  if (control.matches("[data-profile-category], [data-manage-profile], [data-profile-stats], [data-my-list], [data-view-history], [data-liked-titles], [data-hidden-titles]")) {
    const request = markSettingsPageTransition("forward");
    queueMicrotask(() => { if (settingsTransitionIntent === request) settingsTransitionIntent = null; });
  }
}, true);
document.addEventListener("click", event => {
  const control = event.target.closest?.("button, a");
  if (!control || ![...control.attributes].some(attribute => /^data-(?:back(?:-|$)|.+-back$)/.test(attribute.name))) return;
  if (control.matches("[data-profile-form-cancel]")) return;
  const hasPrevious = history.state?.sevenNavigation?.index === appNavigationIndex && appNavigationIndex > 0 && appRouteSnapshots.has(appNavigationIndex - 1);
  if (control.closest(".settings-screen, .settings-subpage")) {
    const request = markSettingsPageTransition("back");
    if (!hasPrevious) queueMicrotask(() => { if (settingsTransitionIntent === request) settingsTransitionIntent = null; });
  }
  if (!hasPrevious) return;
  event.preventDefault();
  event.stopImmediatePropagation();
  history.back();
}, true);
function restoreAppNavigation(event) {
  const index = event.state?.sevenNavigation?.index;
  const inAppSettingsBack = settingsTransitionIntent?.direction === "back";
  if (Number.isInteger(state.profileHistoryRepairIndex)) {
    const expected = state.profileHistoryRepairIndex; state.profileHistoryRepairIndex = null;
    if (index === expected) return;
  }
  if (state.profileDiscardConfirmed) { state.profileDiscardConfirmed = false; state.profileDiscardPending = false; }
  else if (state.route === "profile-settings" && state.profileSettingsCategory === "profile" && state.profileEditorDirtyCheck?.() && Number.isInteger(index) && index < appNavigationIndex) {
    const animateSettingsBack = settingsTransitionIntent?.direction === "back";
    settingsTransitionIntent = null;
    state.profileHistoryRepairIndex = appNavigationIndex;
    history.forward();
    if (!state.profileDiscardPending) {
      state.profileDiscardPending = true;
      void confirmProfileEditorDiscard().then(discard => { state.profileDiscardPending = false; if (discard) { state.profileDiscardConfirmed = true; if (animateSettingsBack) markSettingsPageTransition("back"); history.back(); } });
    }
    return;
  }
  if (!Number.isInteger(index) || index === appNavigationIndex) return;
  const snapshot = appRouteSnapshots.get(index);
  if (state.route === "profile-settings" && state.profileSettingsCategory === "profile" && !(snapshot?.route === "profile-settings" && snapshot.values.profileSettingsCategory === "profile")) cleanupProfileEditorListeners();
  if (!snapshot) {
    appNavigationIndex = 0;
    state.route = state.user ? "profiles" : "home";
    appNavigationRestoring = true;
    render();
    appNavigationRestoring = false;
    appNavigationIdentity = appRouteIdentity();
    appRouteSnapshots.clear();
    appRouteSnapshots.set(0, appRouteSnapshot());
    history.replaceState(appNavigationEntry(0), "", location.href);
    window.scrollTo(0, 0);
    return;
  }
  appNavigationIndex = index;
  appNavigationIdentity = snapshot.identity;
  if (inAppSettingsBack) settingsTransitionIntent.restoreScroll = { x:snapshot.scrollX, y:snapshot.scrollY };
  const returningPlayer = state.route === "player" && state.player?.type === "tv" ? { ...state.player } : null;
  appNavigationRestoring = true;
  Object.assign(state, snapshot.values, { route:snapshot.route });
  if (snapshot.route === "series" && returningPlayer && Number(state.series?.id) === Number(returningPlayer.id)) {
    state.selectedSeason = Number(returningPlayer.season) || Number(state.selectedSeason) || 1;
    state.seriesNext = null;
    state.seriesNextSeriesId = null;
  }
  render();
  appNavigationRestoring = false;
  if (snapshot.route === "series" && !state.series?.titleLoading) {
    const id = Number(state.series?.id), season = Number(state.selectedSeason) || 1;
    const episodesReady = Number(state.episodesSeriesId) === id && Number(state.episodesSeason) === season && Array.isArray(state.episodes?.episodes);
    const nextReady = Number(state.seriesNextSeriesId) === id;
    if (id && (!episodesReady || !nextReady)) {
      const request = state.titleOpenRequest = (state.titleOpenRequest || 0) + 1;
      const scope = `${state.user?.id || "guest"}:${activeProfileId()}:${profileMaturity()}`;
      loadSeriesTitleExtras(id, season, request, scope);
    }
  }
  if (!inAppSettingsBack) requestAnimationFrame(() => { window.scrollTo(snapshot.scrollX, snapshot.scrollY); syncHeaderScroll(); });
}
window.addEventListener("popstate", restoreAppNavigation);
function render() { const result = renderWithSettingsPageTransition(renderCurrentRoute); setTimeout(repairPageScrollState, 0); return result; }
function renderCurrentRoute() {
  // Menus and dialogs live outside #app, so a route change must dismiss them
  // explicitly or their scrims keep intercepting touch/wheel input.
  preparePageForRender();
  if (document.querySelector(".auth-modal")) document.removeEventListener("keydown", handleAuthModalKeydown, true);
  if (!(state.route === "profile-settings" && state.profileSettingsCategory === "profile")) cleanupProfileEditorListeners();
  primeSavedAgeRatings();
  if (state.route !== "profiles" && profileGateLayoutAbortController) { profileGateLayoutAbortController.abort(); profileGateLayoutAbortController = null; }
  if (state.account && !state.user?.id && !activeProfileId()) restoreActiveProfileSelection();
  if (!state.user?.id && state.route === "profiles") state.route = "home";
  const profileEditorWithoutActive = state.route === "profile-settings" && state.profileSettingsCategory === "profile" && Boolean(state.profileDraft);
  if (state.account && state.user?.id && !activeProfileId() && state.route !== "profiles" && state.route !== "onboarding" && !profileEditorWithoutActive) {
    state.profileDraft = null; state.profileEditorIsNew = null; state.profileSettingsCategory = null; state.route = "profiles";
  }
  if (state.route === "account" && state.user && currentProfile()) {
    state.profileDraft = { ...currentProfile() }; state.profileEditorIsNew = false; state.profileSettingsCategory = null; state.profileSettingsReturn = state.accountReturn || "home"; state.route = "profile-settings";
  }
  syncAppRouteHistory();
  document.documentElement.classList.toggle("seven-collection-view", state.route === "franchise");
  if (state.route !== "home") {
    window.SEVENHero?.cancel();
    clearTimeout(state.heroTimer);
    state.heroTimer = null;
  }
  state.watchlistTargets = new Map();
  if (state.route !== "player") stopPlayerProgressPolling();
  if (state.route !== "player" && party.code && !party.following && !state.pendingWatch) partyLeave();
  if (state.route === "onboarding" && state.user) return renderOnboarding();
  if (state.route === "profiles" && state.account) return renderProfileGate();
  if (state.route === "account" && state.user) return renderAccount();
  if (state.route === "profile-settings" && state.user) return renderProfileSettings();
  if (state.route === "my-list") return renderMyList();
  if (state.route === "watchlist") return renderWatchlist();
  if (state.route === "hidden" && state.user) return renderHiddenTitles();
  if (state.route === "liked" && state.user) return renderLikedTitles();
  if (state.route === "stats" && state.user) return renderProfileStats();
  if (state.route === "player") return renderPlayer();
  if (state.route === "movie") return renderMovie();
  if (state.route === "series") return renderSeries();
  if (state.route === "franchise") return window.SEVENDiscoveryUI.renderFranchise();
  if (state.route === "person") return renderPerson();
  if (state.route === "search") return renderSearch();
  if (state.route === "for-you") return renderForYou();
  if (state.route === "catalog") return renderCatalog();
  if (state.route === "all-catalog") return renderAllCatalog();
  if (state.route === "explore") return renderExplore();
  if (state.route === "history") return renderHistory();
  if (state.route === "trailers") return renderTrailers();
  if (state.route === "msearch") return renderMSearch();
  renderHome();
}
async function profileSecret(value) { if (!globalThis.crypto?.subtle) throw new Error("Profile locks need a modern browser."); const bytes = new TextEncoder().encode(value), hash = await globalThis.crypto.subtle.digest("SHA-256", bytes); return Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, "0")).join(""); }
const PARENT_ACCESS_KEY = "seven.parent-access";
function hasParentAccess() { return !parentAccessConfigured(); }
function grantParentAccess() { sessionStorage.removeItem(PARENT_ACCESS_KEY); }
function showParentCodeSetup() {
  if (document.querySelector(".parent-setup")) return;
  app.insertAdjacentHTML("beforeend", `<div class="modal parent-setup"><form class="auth-card" id="parent-setup-form"><button class="modal-close" type="button" data-close>×</button><span class="brand">PARENT ACCESS</span><h2>Protect kids settings</h2><p>Set a parent access code. It unlocks account and profile settings only—it does not lock the profile picker.</p><label>Parent access code<input name="pin" required inputmode="numeric" autocomplete="new-password" pattern="[0-9]{4,8}" minlength="4" maxlength="8" placeholder="4–8 digits"></label><label>Confirm code<input name="confirmPin" required inputmode="numeric" autocomplete="new-password" pattern="[0-9]{4,8}" minlength="4" maxlength="8" placeholder="Repeat code"></label><p class="form-error" id="parent-setup-error"></p><button class="primary auth-submit" type="submit">Save parent code</button></form></div>`);
  document.querySelector(".parent-setup [data-close]").onclick = () => document.querySelector(".parent-setup")?.remove();
  document.querySelector("#parent-setup-form").onsubmit = async event => {
    event.preventDefault();
    const values = new FormData(event.currentTarget), pin = String(values.get("pin") || ""), confirmPin = String(values.get("confirmPin") || ""), error = document.querySelector("#parent-setup-error"), submit = event.currentTarget.querySelector("[type=submit]");
    try {
      if (pin !== confirmPin) throw new Error("Those codes do not match.");
      submit.disabled = true;
      await localAPI("/api/account/parent-access", { method:"PUT", headers:{ "Content-Type":"application/json", ...authorizedHeaders() }, body:JSON.stringify({ newCode:pin }) });
      state.account.parentAccessEnabled = true;
      delete state.account.parentPinHash;
      grantParentAccess();
      await saveAccount();
      document.querySelector(".parent-setup")?.remove();
      const rows = document.querySelector(".screen-time-rows"), kidsEnabled = document.querySelector('[name="kids"]')?.checked === true;
      if (rows && kidsEnabled) { rows.classList.remove("row-disabled"); rows.querySelectorAll("input, select").forEach(field => { field.disabled = false; }); }
    } catch (failure) { error.textContent = failure.message; }
    finally { submit.disabled = false; }
  };
}
function showParentCodeChange() {
  if (!parentAccessConfigured()) return showParentCodeSetup();
  document.querySelector(".modal")?.remove();
  app.insertAdjacentHTML("beforeend", `<div class="modal parent-code-change"><form class="auth-card" id="parent-code-change-form"><button class="modal-close" type="button" data-close>×</button><span class="brand">PARENT ACCESS</span><h2>Change parent code</h2><p>Enter your current parent access code before choosing a new one.</p><p class="auth-security-loading" role="status"><span aria-hidden="true"></span>Opening form…</p></form></div>`);
  const close = () => document.querySelector(".parent-code-change")?.remove();
  document.querySelector(".parent-code-change [data-close]").onclick = close;
  requestAnimationFrame(() => {
    const form = document.querySelector("#parent-code-change-form");
    if (!form?.isConnected) return;
    form.querySelector(".auth-security-loading")?.remove();
    form.insertAdjacentHTML("beforeend", `<label>Current code<input name="currentPin" required inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{4,8}" minlength="4" maxlength="8" placeholder="4–8 digits"></label><label>New code<input name="pin" required inputmode="numeric" autocomplete="new-password" pattern="[0-9]{4,8}" minlength="4" maxlength="8" placeholder="4–8 digits"></label><label>Confirm new code<input name="confirmPin" required inputmode="numeric" autocomplete="new-password" pattern="[0-9]{4,8}" minlength="4" maxlength="8" placeholder="Repeat new code"></label><p class="form-error" id="parent-code-change-error"></p><button class="primary auth-submit" type="submit">Update parent code</button><button class="auth-switch danger-action" type="button" data-disable-parent-code>Turn off parent access code</button>`);
    form.querySelector('[name="currentPin"]')?.focus({preventScroll:true});
    form.onsubmit = async event => {
    event.preventDefault();
    const form = event.currentTarget, values = new FormData(form), currentPin = String(values.get("currentPin") || ""), pin = String(values.get("pin") || ""), confirmPin = String(values.get("confirmPin") || ""), error = form.querySelector("#parent-code-change-error"), submit = form.querySelector("[type=submit]");
    error.textContent = "";
    try {
      if (state.account.parentPinHash ? await profileSecret(currentPin) !== state.account.parentPinHash : !(await localAPI("/api/account/parent-access", { method:"POST", headers:{ "Content-Type":"application/json", ...authorizedHeaders() }, body:JSON.stringify({ code:currentPin }) })).verified) throw new Error("That parent access code is not correct.");
      if (pin !== confirmPin) throw new Error("Those codes do not match.");
      if (pin === currentPin) throw new Error("Choose a code different from your current one.");
      submit.disabled = true;
      await localAPI("/api/account/parent-access", { method:"PUT", headers:{ "Content-Type":"application/json", ...authorizedHeaders() }, body:JSON.stringify({ currentCode:state.account.parentPinHash ? null : currentPin, newCode:pin }) });
      state.account.parentAccessEnabled = true;
      delete state.account.parentPinHash;
      grantParentAccess();
      await saveAccount();
      close();
      renderProfileSettings();
    } catch (failure) { error.textContent = failure.message; } finally { submit.disabled = false; }
  };
    form.querySelector("[data-disable-parent-code]").onclick = async () => {
    const form = document.querySelector("#parent-code-change-form"), currentPin = String(new FormData(form).get("currentPin") || ""), error = form.querySelector("#parent-code-change-error");
    error.textContent = "";
    try {
      if (state.account.parentPinHash ? await profileSecret(currentPin) !== state.account.parentPinHash : !(await localAPI("/api/account/parent-access", { method:"POST", headers:{ "Content-Type":"application/json", ...authorizedHeaders() }, body:JSON.stringify({ code:currentPin }) })).verified) throw new Error("Enter your current parent access code to turn it off.");
      if (!await window.SEVENSettingsUI.confirm("Profile and account settings will no longer require this code.", {title:"Turn off parent access code?",confirmLabel:"Turn off",danger:true})) return;
      if (!state.account.parentPinHash) await localAPI("/api/account/parent-access", { method:"DELETE", headers:{ "Content-Type":"application/json", ...authorizedHeaders() }, body:JSON.stringify({ currentCode:currentPin }) });
      delete state.account.parentPinHash;
      state.account.parentAccessEnabled = false;
      sessionStorage.removeItem(PARENT_ACCESS_KEY);
      await saveAccount();
      close();
      renderProfileSettings();
    } catch (failure) { error.textContent = failure.message; }
    };
  });
}
function showParentUnlock() {
  app.insertAdjacentHTML("beforeend", `<div class="modal profile-unlock parent-unlock"><form class="auth-card" id="parent-unlock-form"><button class="modal-close" type="button" data-close>×</button><span class="brand">PARENT ACCESS</span><h2>Enter parent code</h2><p>Account and profile settings are protected on this shared device.</p><label>Parent access code<input name="pin" required inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{4,8}" minlength="4" maxlength="8" placeholder="4–8 digits"></label><p class="form-error" id="parent-pin-error"></p><button class="primary auth-submit" type="submit">Continue</button></form></div>`);
  document.querySelector(".parent-unlock [data-close]").onclick = () => document.querySelector(".parent-unlock")?.remove();
  document.querySelector("#parent-unlock-form").onsubmit = async event => {
    event.preventDefault();
    const pin = String(new FormData(event.currentTarget).get("pin") || ""), error = document.querySelector("#parent-pin-error"), submit = event.currentTarget.querySelector("[type=submit]");
    try {
      submit.disabled = true;
      if (state.account.parentPinHash) {
        if (await profileSecret(pin) !== state.account.parentPinHash) { error.textContent = "That parent code is not correct."; return; }
        await localAPI("/api/account/parent-access", { method:"PUT", headers:{ "Content-Type":"application/json", ...authorizedHeaders() }, body:JSON.stringify({ newCode:pin }) });
        state.account.parentAccessEnabled = true;
        delete state.account.parentPinHash;
        await saveAccount();
      } else if (!(await localAPI("/api/account/parent-access", { method:"POST", headers:{ "Content-Type":"application/json", ...authorizedHeaders() }, body:JSON.stringify({ code:pin }) })).verified) { error.textContent = "That parent code is not correct."; return; }
      document.querySelector(".parent-unlock")?.remove();
      openAccount();
    } catch (failure) { error.textContent = failure.message; } finally { submit.disabled = false; }
  };
}
function exitProfileGate(then) {
  const gate = document.querySelector(".profile-gate");
  if (!gate || gate.classList.contains("profile-gate-exit")) { then(); return; }
  gate.classList.add("profile-gate-exit");
  setTimeout(then, 430);
}
async function activateProfile(id, { handoff = false } = {}) {
  globalThis.window?.SEVENTrackerUI?.clear(); state.watchlistView = "saved"; state.trackerWeek = 0;
  if (!setActiveProfile(id, "explicit tap")) return;
  const catalogStale = state.catalogKey !== id;
  searchRequest++; state.searchView = null; state.searchResults = []; state.search = ""; state.mSearch = null;
  hydrateMyList(); hydrateWatchlist();
  void saveAccount();
  state.profileGateSelectionPending = id;
  const clearPendingSelection = () => { if (state.profileGateSelectionPending === id) state.profileGateSelectionPending = null; };
  const enterHome = () => { clearPendingSelection(); state.route = "home"; if (handoff) state.profileGateHomeEntry = true; scrollToTop(); render(); tickScreenTime(); };
  if (catalogStale) state.catalogRequest = null;
  await waitForSessionRestore();
  if (activeProfileId() !== id) { clearPendingSelection(); return; }
  try { migrateLegacyProgress(); await Promise.allSettled([loadCloudProgress(), loadMyList(), loadAccountWatchlist()]); await refreshCatalogForLanguage(); } catch {}
  if (activeProfileId() !== id) { clearPendingSelection(); return; }
  if (handoff) {
    const gate = document.querySelector(".profile-gate");
    const startedAt = Number(gate?.dataset.selectionStartedAt) || performance.now();
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const minimumSequence = reducedMotion ? 360 : 760;
    await new Promise(resolve => setTimeout(resolve, Math.max(0, minimumSequence - (performance.now() - startedAt))));
    if (state.route !== "profiles") return;
    gate?.classList.add("profile-gate-selection-exit");
    await new Promise(resolve => setTimeout(resolve, reducedMotion ? 0 : 280));
    if (state.route === "profiles") enterHome();
  } else exitProfileGate(enterHome);
}
function beginProfileGateSelection(id) {
  const gate = document.querySelector(".profile-gate"), account = state.account || defaultAccount(), profile = account.profiles.find(item => item.id === id);
  if (!profile) return;
  if (!gate) { void activateProfile(id); return; }
  if (gate.classList.contains("profile-gate-selecting")) return;
  const button = [...gate.querySelectorAll("[data-watch-profile]")].find(item => item.dataset.watchProfile === id);
  const avatar = button?.querySelector(".profile-avatar"), rect = avatar?.getBoundingClientRect() || button?.getBoundingClientRect();
  const gateRect = gate.getBoundingClientRect(), centerX = gateRect.left + gateRect.width / 2, centerY = gateRect.top + gateRect.height / 2;
  const handoffSize = window.matchMedia("(max-width: 599px)").matches ? 132 : 176;
  if (rect) {
    gate.style.setProperty("--handoff-x", `${rect.left + rect.width / 2 - centerX}px`);
    gate.style.setProperty("--handoff-y", `${rect.top + rect.height / 2 - centerY}px`);
    gate.style.setProperty("--handoff-scale", String(rect.width / handoffSize));
    gate.style.setProperty("--handoff-size", `${handoffSize}px`);
    gate.style.setProperty("--handoff-label-offset", `${handoffSize / 2 + 27}px`);
    gate.insertAdjacentHTML("beforeend", '<div class="profile-gate-handoff-layer" aria-hidden="true"><div class="profile-gate-handoff-avatar">' + profileGateAvatar(profile) + '</div></div><div class="profile-gate-loading" role="status" aria-live="polite"><i aria-hidden="true"></i><span>' + escapeHTML(t("Loading your profile")) + '</span></div>');
    bindProfileGateAvatarLoads(gate);
  }
  gate.dataset.selectionStartedAt = String(performance.now());
  gate.classList.add("profile-gate-selecting");
  button?.classList.add("profile-choice-selected");
  gate.querySelectorAll("button").forEach(item => { item.disabled = true; });
  void activateProfile(id, { handoff:true });
}
function showProfileUnlock(profile) { app.insertAdjacentHTML("beforeend", `<div class="modal profile-unlock"><form class="auth-card" id="profile-unlock-form"><button class="modal-close" type="button" data-close>×</button><span class="brand">PROFILE LOCKED</span>${profileAvatar(profile)}<h2>${escapeHTML(profile.name)}</h2><p>Enter this profile’s PIN to keep watching.</p><label>Profile PIN<input name="pin" required inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{4,8}" minlength="4" maxlength="8" placeholder="4–8 digits"></label><p class="form-error" id="profile-pin-error"></p><button class="primary auth-submit" type="submit">Continue</button></form></div>`); document.querySelector(".profile-unlock [data-close]").onclick = () => document.querySelector(".profile-unlock")?.remove(); document.querySelector("#profile-unlock-form").onsubmit = async event => { event.preventDefault(); const pin = new FormData(event.currentTarget).get("pin"), error = document.querySelector("#profile-pin-error"); try { if (await profileSecret(pin) !== profile.pinHash) { error.textContent = "That PIN is not correct."; return; } document.querySelector(".profile-unlock")?.remove(); beginProfileGateSelection(profile.id); } catch (failure) { error.textContent = failure.message; } }; }
function profileGateDateKey(date = new Date()) { return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`; }
function renderProfileGate() {
  const account = state.account || defaultAccount(), hasIntro = Boolean(document.querySelector(".seven-intro"));
  const profileTiles = account.profiles.map((profile, index) => '<button type="button" class="profile-choice" data-watch-profile="' + escapeHTML(profile.id) + '" aria-label="Profile ' + escapeHTML(profile.name) + '" style="--profile-index:' + index + '">' + profileGateAvatar(profile) + '<b title="' + escapeHTML(profile.name) + '">' + escapeHTML(profile.name) + '</b></button>').join("");
  const addIndex = account.profiles.length;
  const addProfile = account.profiles.length < 5 ? '<button type="button" class="profile-choice profile-gate-add" data-add-profile-gate style="--profile-index:' + addIndex + '" aria-label="Add profile"><span class="profile-gate-add-plus" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M12 4.5v15M4.5 12h15"/></svg></span><span class="profile-gate-add-label">Add profile</span></button>' : "";
  app.innerHTML = '<main class="profile-gate ' + (hasIntro ? "profile-gate-pending" : "profile-gate-ready") + '"><div class="profile-gate-glow" aria-hidden="true"></div><header class="profile-gate-top"><img src="assets/seven-wordmark.svg" alt="SEVEN" width="1544" height="407"></header><section class="profile-gate-content" aria-labelledby="profile-gate-title"><h1 id="profile-gate-title">' + t("Who’s watching?") + '</h1><div class="profile-gate-tile-area"><div class="profile-gate-tile-stack"><div class="profile-chooser" aria-label="Profiles">' + profileTiles + '</div>' + addProfile + '</div></div></section></main>';
  const gate = document.querySelector(".profile-gate");
  profileGateLayoutAbortController?.abort();
  const layoutAbortController = new AbortController();
  profileGateLayoutAbortController = layoutAbortController;
  const syncTileArea = () => {
    if (!gate?.isConnected) return;
    const content = gate.querySelector(".profile-gate-content"), title = gate.querySelector("#profile-gate-title"), area = gate.querySelector(".profile-gate-tile-area");
    if (!content || !title || !area) return;
    const width = window.innerWidth || document.documentElement.clientWidth, height = window.visualViewport?.height || window.innerHeight || document.documentElement.clientHeight;
    const mobile = width < 600, tileCount = account.profiles.length + (account.profiles.length < 5 ? 1 : 0);
    const oldTileSize = mobile ? 112 : 140, oldColumns = mobile ? 2 : Math.max(1, Math.floor((Math.min(width - 64, 1080) + 32) / 172));
    const rows = Math.max(1, Math.ceil(tileCount / oldColumns)), oldLabelHeight = parseFloat(getComputedStyle(title).fontSize) * 15 / 28 * 1.25;
    const oldCardHeight = oldTileSize + 12 + oldLabelHeight, oldRowGap = mobile ? 28 : 32;
    const oldContentHeight = title.getBoundingClientRect().height + 40 + rows * oldCardHeight + (rows - 1) * oldRowGap;
    const stableTitleTop = height * 0.45 - oldContentHeight / 2;
    const availableAreaHeight = Math.max(0, height - stableTitleTop - title.getBoundingClientRect().height - 40);
    area.style.height = availableAreaHeight + "px";
    content.style.setProperty("--profile-gate-title-shift", ((content.getBoundingClientRect().height - oldContentHeight) / 2) + "px");
  };
  const queueTileAreaSync = () => requestAnimationFrame(syncTileArea);
  window.addEventListener("resize", queueTileAreaSync, { passive:true, signal:layoutAbortController.signal });
  window.visualViewport?.addEventListener("resize", queueTileAreaSync, { passive:true, signal:layoutAbortController.signal });
  syncTileArea();
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) gate?.classList.replace("profile-gate-pending", "profile-gate-ready");
  bindProfileGateAvatarLoads(gate);
  document.querySelectorAll("[data-watch-profile]").forEach(button => button.onclick = () => { const profile = account.profiles.find(item => item.id === button.dataset.watchProfile); if (!profile) return; if (profile.pinHash && !profile.kids) showProfileUnlock(profile); else beginProfileGateSelection(profile.id); });
  document.querySelector("[data-add-profile-gate]")?.addEventListener("click", () => showProfileEditor("", "profiles", "profile"));
  gate?.querySelectorAll(".profile-choice").forEach(button => button.addEventListener("keydown", event => {
    const direction = { ArrowLeft:"left", ArrowRight:"right", ArrowUp:"up", ArrowDown:"down" }[event.key];
    if (!direction) return;
    const tiles = [...gate.querySelectorAll(".profile-choice:not(:disabled)")], current = button.getBoundingClientRect();
    const cx = current.left + current.width / 2, cy = current.top + current.height / 2;
    const candidates = tiles.filter(tile => tile !== button).map(tile => {
      const rect = tile.getBoundingClientRect(), dx = rect.left + rect.width / 2 - cx, dy = rect.top + rect.height / 2 - cy;
      const primary = direction === "left" ? -dx : direction === "right" ? dx : direction === "up" ? -dy : dy;
      const cross = direction === "left" || direction === "right" ? Math.abs(dy) : Math.abs(dx);
      return { tile, primary, score:primary * primary + cross * cross * 2 };
    }).filter(item => item.primary > 0).sort((a, b) => a.score - b.score);
    event.preventDefault();
    candidates[0]?.tile.focus();
  }));
}
function bindProfileGateAvatarLoads(gate) {
  gate?.querySelectorAll("[data-profile-gate-avatar]").forEach(image => {
    let decoding = false;
    const markLoaded = () => {
      if (decoding) return;
      decoding = true;
      const reveal = () => { if (image.isConnected) image.closest(".profile-avatar")?.classList.add("is-loaded"); };
      if (typeof image.decode === "function") void image.decode().then(reveal, () => {});
      else reveal();
    };
    image.addEventListener("load", markLoaded, { once:true });
    if (image.complete && image.naturalWidth) markLoaded();
  });
}
function renderLoading() { app.innerHTML = `<header><span class="wordmark logo-only"><img src="assets/seven-wordmark-v2.png" alt="SEVEN"></span></header><section class="hero skeleton"></section><section class="rail"><div class="skeleton-line wide"></div><div class="cards">${Array.from({length:7}, () => `<div class="card-skeleton skeleton"></div>`).join("")}</div></section><section class="rail"><div class="skeleton-line"></div><div class="cards">${Array.from({length:7}, () => `<div class="card-skeleton skeleton"></div>`).join("")}</div></section>`; }
function homeSkeleton() { return `${collectionSkeletonRail({ home:true })}${collectionSkeletonRail({ home:true })}`; }
function renderHome() {
  if (!Object.keys(state.catalog || {}).length && !state.catalogRequest && !state.error && navigator.onLine && !catalogRecoveryScheduled) {
    catalogRecoveryScheduled = true;
    setTimeout(() => {
      catalogRecoveryScheduled = false;
      if (state.route !== "home" || state.catalogRequest || Object.keys(state.catalog || {}).length || state.error || !navigator.onLine) return;
      void loadStartupData().catch(error => { state.error = error?.message || "Catalog could not load."; if (state.route === "home") render(); });
    }, 0);
  }
  const animateProfileEntry = Boolean(state.profileGateHomeEntry);
  state.profileGateHomeEntry = false;
  state.featuredPool = state.featuredPool.filter(contentAllowed);
  if (!contentAllowed(state.featured)) state.featured = state.featuredPool[0] || null;
  state.featuredIndex = Math.max(0,state.featuredPool.findIndex(item => contentType(item) === contentType(state.featured || {}) && item.id === state.featured?.id));
  const f = state.featured, loadingCatalog = !Object.keys(state.catalog || {}).length && !state.error;
  const continuing = continueWatching();
  const newEpisodes = (state.newEpisodes || []).filter(contentAllowed);
  const otherCatalog = Object.entries(state.catalog).filter(([name]) => name !== "Coming soon");
  collectionRailSequence = 0;
  app.innerHTML = `${header()}<main class="home-page ${animateProfileEntry ? "home-page-profile-entry" : ""}"><section class="hero" id="featured">${loadingCatalog ? `<div class="hero-skeleton skeleton"></div>` : f ? featuredMarkup(f) : ""}</section>${state.error ? `<p class="setup">TMDB setup needed: ${escapeHTML(state.error)}. See README.</p>` : ""}<section class="home-library"><div id="continue-watching-slot">${continuing.length ? continueRail(continuing) : ""}</div>${newEpisodes.length ? newEpisodeRail(newEpisodes) : ""}<div id="rails">${otherCatalog.map(([name, items]) => rail(name, items)).join("") || (loadingCatalog ? homeSkeleton() : "")}</div><section class="play-something-banner" aria-labelledby="play-something-title"><div class="play-something-copy"><h2 id="play-something-title">${t("Not sure what to watch?")}</h2><p>${t("We’ll pick a trailer for you")}</p></div><div class="play-something-actions"><button type="button" class="primary" data-trailers>${t("Play something")}</button><button type="button" class="play-something-new-picks" data-trailers>New picks</button></div></section></section></main>${footer()}`;
  bindCommon(); bindContinueRailActions(document); window.SEVENHero.mount(); scheduleHero(); syncHeaderScroll();
  document.querySelectorAll("[data-trailers]").forEach(button => button.onclick = openTrailers);
  bindHomeRails();
  if (continuing.length) void repairContinuePosters(continuing);
}
function heroNavigation() {
  const count = state.featuredPool.length;
  if (count < 2) return "";
  const indicators = state.featuredPool.map((_, index) => `<button class="hero-indicator${index === state.featuredIndex ? " is-active" : ""}" type="button" data-hero-index="${index}" aria-label="Go to slide ${index + 1}"${index === state.featuredIndex ? ' aria-current="true"' : ""}><span aria-hidden="true"></span></button>`).join("");
  return `<div class="hero-nav" aria-label="Featured titles"><button class="hero-arrow hero-arrow-prev" type="button" data-hero-direction="-1" aria-label="Previous featured title"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m14.5 5-7 7 7 7"/></svg></button><div class="hero-indicators" role="group" aria-label="Featured slides">${indicators}</div><span class="hero-slide-live" data-hero-slide-live role="status" aria-live="polite" aria-atomic="true"></span><button class="hero-arrow hero-arrow-next" type="button" data-hero-direction="1" aria-label="Next featured title"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9.5 5 7 7-7 7"/></svg></button></div>`;
}
function featuredMarkup(f = state.featured) {
  if (!f) return `<div class="hero-skeleton skeleton"></div>`;
  const backdrop = f.backdrop_path ? `${TMDB_BACKDROP}${f.backdrop_path}` : posterOf(f), type = contentType(f), year = yearOf(f), description = String(f.overview || "").trim();
  const posterPath = String(f.poster_path || f.posterPath || "").trim(), backdropPath = String(f.backdrop_path || "").trim(), posterBase = TMDB_IMAGE.replace(/\/w\d+$/, "");
  const posterLoading = f === state.featured ? "eager" : "lazy";
  const phoneStyle = window.SEVENHero?.HERO_PHONE_STYLE === "poster" ? "poster" : "backdrop";
  const phoneBackdropMode = phoneStyle === "backdrop";
  const phoneArtPath = backdropPath || posterPath;
  const phoneArtSrcset = backdropPath
    ? `${posterBase}/w780${escapeHTML(backdropPath)} 780w, ${posterBase}/w1280${escapeHTML(backdropPath)} 1280w`
    : posterPath ? `${posterBase}/w500${escapeHTML(posterPath)} 500w, ${posterBase}/w780${escapeHTML(posterPath)} 780w` : "";
  const phoneBackdropArt = phoneBackdropMode
    ? `<picture class="home-hero-phone-backdrop-art${backdropPath ? "" : " is-poster-fallback"}">${phoneArtSrcset ? `<source media="(max-width: 767px)" srcset="${phoneArtSrcset}" sizes="100vw">` : ""}<img src="${phoneArtPath ? "data:image/gif;base64,R0lGODlhAQABAAD/ACwAAAAAAQABAAACADs=" : escapeHTML(posterOf(f))}" alt="" loading="${posterLoading}" fetchpriority="${posterLoading === "eager" ? "high" : "auto"}" decoding="async"></picture>`
    : "";
  const phonePoster = phoneStyle === "poster" && posterPath ? `<picture class="home-hero-phone-art"><source media="(max-width: 767px)" srcset="${escapeHTML(posterBase)}/w500${escapeHTML(posterPath)} 500w, ${escapeHTML(posterBase)}/w780${escapeHTML(posterPath)} 780w" sizes="100vw"><img src="data:image/gif;base64,R0lGODlhAQABAAD/ACwAAAAAAQABAAACADs=" alt="" loading="${posterLoading}" fetchpriority="${posterLoading === "eager" ? "high" : "auto"}" decoding="async"></picture>` : "";
  const reservePhoneSynopsis = phoneBackdropMode && !description ? `<p class="hero-synopsis phone-hero-synopsis-reserve" aria-hidden="true"></p>` : "";
  const backdropStyle = phoneBackdropMode && window.matchMedia?.("(max-width: 767px)").matches
    ? `style="background-color:var(--bg,#050505)"`
    : `style="background-image:url('${escapeHTML(backdrop)}')"`;
  const meta = [year, type === "tv" ? "Series" : "Movie"].filter(Boolean).join(" · ");
  return `<div class="home-hero-backdrop" ${backdropStyle}>${phoneBackdropArt}${phonePoster}</div><div class="home-hero-grade" aria-hidden="true"></div><div class="home-hero-shade"></div><div class="home-hero-layout"><div class="home-hero-content${description ? " has-synopsis" : ""}"><h1>${escapeHTML(titleOf(f))}</h1>${meta ? `<div class="hero-meta">${escapeHTML(meta)}</div>` : ""}${description ? `<p class="hero-synopsis">${escapeHTML(description)}</p>` : reservePhoneSynopsis}<div class="hero-actions"><button class="hero-play" data-open="${type}:${f.id}"><svg class="hero-play-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14l11-7z"/></svg><span>${t("Watch now")}</span></button><button type="button" class="hero-info-link" data-open="${type}:${f.id}"><span>More info</span></button></div></div></div>${heroNavigation()}`;
}
function scheduleHero() {
  if (state.featuredPool.length < 2 || currentPreferences().autoplayPreviews === false) {
    clearTimeout(state.heroTimer);
    state.heroTimer = null;
    return;
  }
  if (state.heroTimer !== null) return;
  let advance;
  const arm = delay => {
    clearTimeout(state.heroTimer);
    state.heroTimer = setTimeout(advance, delay);
  };
  advance = async () => {
    state.heroTimer = null;
    if (state.route !== "home") return;
    if (document.hidden) {
      arm(1000);
      return;
    }
    try {
      const moved = await window.SEVENHero?.move(1, { automatic:true });
      if (state.route === "home") arm(moved ? 4000 : 1000);
    } catch { if (state.route === "home") arm(1000); }
  };
  arm(4000);
}
function railTitle(name) { return `<h2 class="rail-heading">${escapeHTML(t(name === "My List" ? "Favourites" : name))}</h2>`; }
function rail(name, items) {
  const visible = items.filter(contentAllowed);
  if (!visible.length) return "";
  const key = `${state.route}:${name}`;
  return posterRail(name, visible, key, { home:true });
}
function newEpisodeRail(items) {
  const episodes = items.map(item => ({ ...item, type:"tv" }));
  return posterRail("New episodes", episodes, `${state.route}:New episodes`, { home:true, viewAll:false, cardOptions:() => ({ watchlist:false }) });
}
function card(item, rank = 0) { if (!contentAllowed(item)) return ""; return `<article class="card ${rank ? "ranked-card" : ""}"><button class="card-open" data-open="${item.type}:${item.id}" aria-label="More about ${escapeHTML(titleOf(item))}"><span class="poster-wrap"><img src="${posterOf(item)}" alt="" loading="lazy"><span class="card-shade"></span><i>${item.type === "tv" ? "SERIES" : "MOVIE"}</i>${item.vote_average ? `<em class="card-score">★ ${item.vote_average.toFixed(1)}</em>` : ""}<strong class="card-play" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M8 5v14l11-7z"/></svg></strong></span><span class="card-copy ${rank ? "ranked-copy" : ""}">${rank ? `<em class="card-rank" aria-label="Rank ${rank}">${String(rank).padStart(2, "0")}</em>` : ""}<b>${escapeHTML(titleOf(item))}</b><small>${yearOf(item) || "New"} · ${item.type === "tv" ? "Series" : "Movie"}</small></span></button>${watchlistAction(item, "card")}</article>`; }
function mobileSearchCard(item) { return `<button class="msearch-card" data-open="${item.type}:${item.id}"><span class="msearch-poster"><img src="${posterOf(item)}" alt="" loading="lazy"><i>${item.type === "tv" ? "SERIES" : "MOVIE"}</i>${item.vote_average ? `<em>★ ${item.vote_average.toFixed(1)}</em>` : ""}</span><span class="msearch-copy"><b>${escapeHTML(titleOf(item))}</b><small>${yearOf(item) || "New"} · ${item.type === "tv" ? "Series" : "Movie"}</small></span></button>`; }
function parseProgressKey(key) { const match = String(key || "").match(/^seven-progress-(.+)-(movie|tv)-(\d+)-(\d+)-(\d+)$/); if (!match) return null; return { profileId:match[1], type:match[2], id:Number(match[3]), season:Number(match[4]), episode:Number(match[5]) }; }
function progressKeyVisible(key) { return !state.guestImportPending?.keys?.has(key); }
function progressNeedsPush(local, cloud) { const localAt = Date.parse(local?.lastWatchedAt || "") || 0, cloudAt = Date.parse(cloud?.lastWatchedAt || "") || 0; return !cloud || localAt > cloudAt; }
function progressPayloadFromRecord(record) {
  return { content_key:record.key, content_type:record.type, tmdb_id:Number(record.id), season:record.season || null, episode:record.episode || null, title:record.title || "Untitled", poster_path:record.posterPath || null, progress_seconds:Number(record.currentTime) || 0, duration_seconds:Number(record.duration) || 0, is_watched:watchedAfterProgress(record, playbackProgressPercent(record)), last_watched_at:record.lastWatchedAt || new Date().toISOString() };
}
function progressEntries() { const profileId = activeProfileId(); if (!profileId) return []; const prefix = `seven-progress-${profileId}-`; return Object.keys(localStorage).filter(key => key.startsWith(prefix) && progressKeyVisible(key)).map(key => { try { const record = JSON.parse(localStorage.getItem(key) || "null"); return record && typeof record === "object" ? { ...record, key, watched:watchedAfterProgress(record, playbackProgressPercent(record)) } : null; } catch { return null; } }).filter(Boolean); }
function historyEntries() { const profileId = activeProfileId(); if (!profileId) return []; const prefix = `seven-progress-${profileId}-`; return Object.keys(localStorage).filter(key => key.startsWith(prefix) && progressKeyVisible(key)).map(key => { try { const record = JSON.parse(localStorage.getItem(key) || "{}"); return { ...record, key, watched:watchedAfterProgress(record, playbackProgressPercent(record)) }; } catch { return null; } }).filter(item => item?.title).sort((a, b) => new Date(b.lastWatchedAt || 0) - new Date(a.lastWatchedAt || 0)); }
function forgetAccountProgress(key) { state.accountProgress = state.accountProgress.filter(item => item.key !== key); }
function forgetProfileProgress(profileId = activeProfileId()) { if (!profileId) return; const prefix = `seven-progress-${profileId}-`; state.accountProgress = state.accountProgress.filter(item => !item.key?.startsWith(prefix)); }
function historyDate(value) { const date = new Date(value); return Number.isNaN(date.valueOf()) ? "Watched recently" : `Watched ${date.toLocaleDateString(undefined, { month:"short", day:"numeric" })}`; }
function watchDuration(entry) { const duration = Number(entry.duration) || 0, current = Number(entry.currentTime) || 0; return Math.max(0, Math.min(current, duration || current)); }
function watchTimeLabel(seconds) { const hours = Math.floor(seconds / 3600), minutes = Math.floor(seconds % 3600 / 60); return hours ? `${hours}h ${minutes}m` : `${minutes}m`; }
function dateToken(value) { const date = new Date(value); return Number.isNaN(date.valueOf()) ? "" : `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`; }
function longestWatchStreak(entries) { const dates = [...new Set(entries.map(entry => dateToken(entry.lastWatchedAt)).filter(Boolean))].sort(); let longest = 0, run = 0, previous = null; dates.forEach(token => { const day = new Date(`${token}T00:00:00`); run = previous && (day - previous) / 86400000 === 1 ? run + 1 : 1; longest = Math.max(longest, run); previous = day; }); return longest; }
function profileStats() {
  const entries = progressEntries().filter(entry => entry?.type && entry.id && entry.title), profile = currentProfile(), previousVersion = profile?.watchStats?.version;
  const summary = window.SEVENProfileStats.summarize(entries, profile);
  if (profile && previousVersion !== window.SEVENProfileStats.VERSION) {
    persistLocalAccount();
    state.watchStatsSyncPending = true;
    scheduleProfileWatchStatsSync();
  }
  return { ...summary, genres:summary.genres.map(id => GENRES[Number(id)]).filter(Boolean).slice(0, 4) };
}
function savedProgress(item) { const key = watchKey(item); if (!key || !progressKeyVisible(key)) return {}; try { return JSON.parse(localStorage.getItem(key) || "{}"); } catch { return {}; } }
function watchedAfterProgress(saved, progress) { return Boolean(saved?.watched) || Number(progress) >= 90; }
function isWatched(item) { const saved = savedProgress(item); return watchedAfterProgress(saved, playbackProgressPercent(saved)); }
function seasonZeroEpisodeCount(series) { const specials = (series?.seasons || []).find(season => Number(season.season_number) === 0); return Math.max(0, Number(specials?.episode_count) || 0); }
function releasedEpisode(series, season, episode, episodes = null) {
  if (Number(season) <= 0) return false;
  const list = episodes || (Number(state.episodesSeason) === Number(season) && Number(state.episodesSeriesId) === Number(series?.id) ? (state.episodes?.episodes || []) : []);
  const metadata = list.find(item => Number(item.episode_number) === Number(episode));
  const airDate = metadata?.air_date;
  return !airDate || airDate <= new Date().toISOString().slice(0, 10);
}
function seriesTracking(series) {
  const entries = progressEntries().filter(item => item.type === "tv" && Number(item.id) === Number(series.id));
  const watchedEntries = entries.filter(item => Number(item.season) > 0 && releasedEpisode(series, item.season, item.episode) && watchedAfterProgress(item, playbackProgressPercent(item)));
  const latest = [...entries].sort((a, b) => (new Date(b.lastWatchedAt || 0) - new Date(a.lastWatchedAt || 0)) || (Number(b.season) - Number(a.season)) || (Number(b.episode) - Number(a.episode)))[0];
  const latestWatched = [...watchedEntries].sort((a, b) => (new Date(b.lastWatchedAt || 0) - new Date(a.lastWatchedAt || 0)) || (Number(b.season) - Number(a.season)) || (Number(b.episode) - Number(a.episode)))[0] || null;
  const resume = latest && !watchedAfterProgress(latest, playbackProgressPercent(latest)) && Number(latest.progress) < 90 && Number(latest.duration) > 0 && Number(latest.currentTime) > 0 ? latest : null;
  const total = Math.max(0, (Number(series.number_of_episodes) || 0) - seasonZeroEpisodeCount(series));
  return { watched:Math.min(watchedEntries.length, total), total, latest, latestWatched, resume };
}
function nextEpisodeInSeason(series) {
  const tracking = seriesTracking(series), episodes = (state.episodes?.episodes || []).filter(episode => releasedEpisode(series, state.selectedSeason, episode.episode_number));
  if (!episodes.length) return null;
  const unwatched = episode => !isWatched({ type:"tv", id:series.id, season:state.selectedSeason, episode:episode.episode_number });
  if (UP_NEXT_POLICY === "after-latest" && tracking.latestWatched && Number(tracking.latestWatched.season) === Number(state.selectedSeason)) {
    const next = episodes.filter(episode => Number(episode.episode_number) > Number(tracking.latestWatched.episode)).find(unwatched);
    if (next) return next;
  } else if (UP_NEXT_POLICY === "first-gap" && tracking.resume && Number(tracking.resume.season) === Number(state.selectedSeason)) {
    const index = episodes.findIndex(episode => Number(episode.episode_number) === Number(tracking.resume.episode));
    const next = episodes.slice(index + 1).find(unwatched);
    if (next) return next;
  }
  return episodes.find(unwatched) || null;
}
async function loadSeriesNext(isCurrent = () => true) {
  const series = state.series;
  if (!series) return null;
  const rememberNext = episode => {
    if (!isCurrent()) return null;
    state.seriesNext = episode;
    state.seriesNextSeriesId = Number(series.id);
    return episode;
  };
  const seasons = (series.seasons || []).filter(season => season.season_number > 0).sort((a, b) => a.season_number - b.season_number);
  const selectedSeason = Number(state.selectedSeason);
  const scan = async (season, afterEpisode = null) => {
    if (!isCurrent()) return null;
    const selectedEpisodesReady = Number(state.episodesSeriesId) === Number(series.id) && Number(state.episodesSeason) === selectedSeason;
    const data = Number(season.season_number) === selectedSeason && selectedEpisodesReady ? state.episodes : await api(`tv/${series.id}/season/${season.season_number}`);
    const episodes = (data?.episodes || []).filter(item => releasedEpisode(series, season.season_number, item.episode_number, data?.episodes || []));
    const pool = afterEpisode == null ? episodes : episodes.filter(item => Number(item.episode_number) > Number(afterEpisode));
    return pool.find(item => !isWatched({ type:"tv", id:series.id, season:season.season_number, episode:item.episode_number })) || null;
  };
  try {
    const tracking = seriesTracking(series), latest = tracking.latestWatched;
    const startSeason = Number(latest?.season || tracking.resume?.season || tracking.latest?.season || selectedSeason || seasons[0]?.season_number || 1);
    for (const season of seasons.filter(item => item.season_number >= startSeason)) {
      const episode = await scan(season, latest && Number(latest.season) === Number(season.season_number) ? latest.episode : null);
      if (episode) { const resumeAt = savedStart({ type:"tv", id:series.id, season:season.season_number, episode:episode.episode_number }); return rememberNext({ season:Number(season.season_number), episode, resume:resumeAt > 0 }); }
    }
    for (const season of seasons) {
      const episode = await scan(season);
      if (episode) { const resumeAt = savedStart({ type:"tv", id:series.id, season:season.season_number, episode:episode.episode_number }); return rememberNext({ season:Number(season.season_number), episode, resume:resumeAt > 0 }); }
    }
  } catch { /* Fall back to the current season when episode metadata is unavailable. */ }
  return rememberNext(null);
}
async function setEpisodeStatus(episode, watched) {
  if (!activeProfileId()) { state.route="profiles"; render(); return; }
  const series=state.series,season=state.selectedSeason,profile=activeProfileId();
  try { await window.SEVENTrackerUI.saveStatus(series,season,episode,watched,{allowGuest:true}); if(state.route==="series"&&Number(state.series?.id)===Number(series.id)&&activeProfileId()===profile){await loadSeriesNext();render();} }
  catch(error){showToast(error.message||"Episode progress could not be saved.");}
}
async function resumeSeries(record) { state.selectedSeason = Number(record.season) || 1; await loadEpisodes(); playEpisode(Number(record.episode), true); }
function continueWatching() {
  const profileId = activeProfileId(); if (!state.session || !profileId) return [];
  const prefix = `seven-progress-${profileId}-`, latest = new Map();
  state.accountProgress.filter(item => item.key?.startsWith(prefix) && item.type && item.id && item.title).sort((a, b) => new Date(b.lastWatchedAt || 0) - new Date(a.lastWatchedAt || 0)).forEach(item => { const key = `${item.type}:${item.id}`; if (!latest.has(key)) latest.set(key, item); });
  return [...latest.values()].filter(item => contentAllowed(item) && Number(item.duration) > 0 && Number(item.currentTime) >= 5 && Number(item.duration) - Number(item.currentTime) >= 600 && !watchedAfterProgress(item, playbackProgressPercent(item))).slice(0, 16);
}
function catalogPoster(type, id) { for (const items of Object.values(state.catalog || {})) { const match = items.find(item => contentType(item) === type && Number(item.id) === Number(id) && item.poster_path); if (match) return match.poster_path; } return null; }
async function repairContinuePosters(items) {
  const titles = [...new Map(items.map(item => [`${item.type}:${item.id}`, { type:item.type, id:Number(item.id) }])).values()].filter(item => item.id && !continuePosterRepairs.has(`${item.type}:${item.id}`));
  await Promise.all(titles.map(async ({ type, id }) => {
    const repairKey = `${type}:${id}`;
    continuePosterRepairs.add(repairKey);
    let posterPath = catalogPoster(type, id);
    if (!posterPath) { try { posterPath = (await api(`${type}/${id}`)).poster_path; } catch { continuePosterRepairs.delete(repairKey); return; } }
    if (!posterPath) { continuePosterRepairs.delete(repairKey); return; }
    const changed = [];
    state.accountProgress.filter(record => record.key?.startsWith(`seven-progress-${activeProfileId()}-`) && record.type === type && Number(record.id) === id && record.posterPath !== posterPath).forEach(record => { record.posterPath = posterPath; localStorage.setItem(record.key, JSON.stringify(record)); changed.push({ storageKey:record.key, record }); });
    const imageBase = TMDB_IMAGE.replace(/\/w\d+$/, ""), imagePath = posterPath.startsWith("/") ? posterPath : `/${posterPath}`;
    document.querySelectorAll(`[data-continue^="${type}:${id}:"]`).forEach(button => {
      const frame = button.querySelector(".collection-poster-frame");
      if (!frame) return;
      let image = frame.querySelector("img");
      if (!image) {
        image = document.createElement("img");
        image.alt = "";
        image.loading = "lazy";
        image.decoding = "async";
        frame.querySelector(".collection-poster-fallback")?.remove();
        frame.insertBefore(image, frame.firstChild);
      }
      image.sizes = homePosterImageSizes();
      image.srcset = [185,342,500].map(size => `${imageBase}/w${size}${imagePath} ${size}w`).join(", ");
      image.src = `${imageBase}/w342${imagePath}`;
    });
    if (state.session && changed.length) await Promise.allSettled(changed.map(({ storageKey, record }) => localAPI("/api/account/progress", { method:"POST", headers:{ "Content-Type":"application/json", ...authorizedHeaders() }, body:JSON.stringify({ content_key:storageKey, content_type:type, tmdb_id:id, season:record.season || null, episode:record.episode || null, title:record.title || "Untitled", poster_path:posterPath, progress_seconds:Number(record.currentTime) || 0, duration_seconds:Number(record.duration) || 0, is_watched:watchedAfterProgress(record, record.progress || playbackProgressPercent(record)), last_watched_at:record.lastWatchedAt || new Date().toISOString() }) })));
  }));
}
function continueRail(items) {
  return posterRail("Continue watching", items, `${state.route}:Continue watching`, {
    home:true,
    viewAll:false,
    cardOptions:item => {
      const resume = `Resume from ${timeLabel(Math.floor(item.currentTime || 0))}`;
      const episode = item.type === "tv" && item.season && item.episode ? `S${item.season} · E${item.episode}` : "";
      const identity = `${item.type}:${item.id}:${item.season || 0}:${item.episode || 0}`;
      return {
        continueKey:identity,
        accessibleExtra:[episode, resume].filter(Boolean),
        overlayMeta:[episode, resume].filter(Boolean).join(" · "),
        caption:episode,
        watchlist:false,
        progress:playbackProgressPercent(item),
        action:`<button type="button" class="collection-poster-remove home-continue-remove" data-remove-continue="${escapeHTML(identity)}" aria-label="Remove ${escapeHTML(item.title)} from Continue watching"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg></button>`
      };
    }
  });
}
function refreshHomeContinueRail() { const slot = document.querySelector("#continue-watching-slot"); if (!slot) return; const items = continueWatching(); slot.innerHTML = items.length ? continueRail(items) : ""; bindHomeRails(slot); bindContinueRailActions(slot); if (items.length) void repairContinuePosters(items); }
function bindContinueRailActions(root = document) {
  root.querySelectorAll("[data-continue]").forEach(button => button.onclick = () => { if (!activeProfileId()) { state.route = "profiles"; render(); return; } const [type, id, season, episode] = button.dataset.continue.split(":"), item = { type, id:Number(id), season:Number(season) || undefined, episode:Number(episode) || undefined }, saved = JSON.parse(localStorage.getItem(watchKey(item)) || "{}"); state.player = { ...item, title:saved.title, overview:"", posterPath:saved.posterPath, genreIds:saved.genreIds || [], startAt:savedStart(item) }; state.route = "player"; render(); scrollToTop(); });
  root.querySelectorAll("[data-remove-continue]").forEach(button => button.onclick = async () => { const [type, id, season, episode] = button.dataset.removeContinue.split(":"), item = { type, id:Number(id), season:Number(season), episode:Number(episode) }, key = watchKey(item); localStorage.removeItem(key); forgetAccountProgress(key); if (state.session) { queueProgressDeleteKey(key); void flushProgressOutbox(); } render(); });
}
function titleOpenPreview(type, id, trigger) {
  const cached = [
    ...Object.values(state.catalog || {}).flat(),
    ...(state.featuredPool || []),
    ...(state.searchResults || []),
    ...Object.values(state.browse?.rails || {}).flat(),
    ...(Array.isArray(state.allCatalog?.items) ? state.allCatalog.items : [])
  ].filter(Boolean).find(item => contentType(item) === type && Number(item.id) === Number(id));
  if (cached) return { ...normalize(cached, type), titleLoading:false, titlePending:true };
  const cardTitle = trigger?.querySelector(".card-copy b, .msearch-copy b, .collection-poster-copy b, .upcoming-copy b, .my-list-open b, .stats-title-copy b")?.textContent?.trim();
  const labelTitle = trigger?.getAttribute("aria-label")?.replace(/^More about\s+/i, "").split(/,\s*(?:\d{4}|Movie|Series)$/i)[0]?.trim();
  const imageURL = trigger?.querySelector("img")?.currentSrc || trigger?.querySelector("img")?.src || "";
  const posterPath = imageURL.match(/\/t\/p\/[^/]+(\/[^?#]+)/)?.[1] || null;
  const title = cardTitle || labelTitle || "Opening title…";
  return { id:Number(id), type, title, ...(type === "tv" ? { name:title } : {}), poster_path:posterPath, overview:"", titleLoading:true };
}
function preserveTitleHeadingPosition(previousTop) {
  if (!Number.isFinite(previousTop)) return;
  const copy = document.querySelector(".title-hero-copy"), heading = copy?.querySelector("h1");
  if (!copy || !heading) return;
  const offset = previousTop - heading.getBoundingClientRect().top;
  if (Math.abs(offset) < 0.5) return;
  copy.style.transform = `translateY(${offset}px)`;
}
async function openItem(type, id, trigger = null) {
  if (!activeProfileId()) { state.route = "profiles"; render(); return; }
  const scope = `${state.user?.id || "guest"}:${activeProfileId()}:${profileMaturity()}`, request = state.titleOpenRequest = (state.titleOpenRequest || 0) + 1;
  const preview = titleOpenPreview(type, id, trigger);
  state.trailer = null;
  if (type === "movie") { state.movie = preview; state.series = null; state.route = "movie"; }
  else { state.series = preview; state.movie = null; state.episodes = null; state.episodesSeriesId = null; state.episodesSeason = null; state.seriesNext = null; state.selectedSeason = 1; state.route = "series"; }
  if (!preview.titleLoading) { render(); scrollToTop(); }
  try {
    const item = normalize(await api(`${type}/${id}`, { append_to_response:"credits,keywords,videos" }), type);
    if (!titleOpenRequestIsCurrent(request, scope, type, id)) return;
    Object.assign(preview, item, { titleLoading:false });
    if (!contentAllowed(item, {directSearch:true})) { render(); scrollToTop(); return; }
    state.trailer = trailerFrom(item.videos);
    if (type === "movie") {
      render(); scrollToTop();
      if (!state.trailer) loadTitleTrailerInBackground(type, item.id, request, scope);
      return;
    }
    const tracking = seriesTracking(item);
    state.selectedSeason = Number(tracking.resume?.season || tracking.latest?.season) || 1;
    state.episodes = null; state.episodesSeriesId = null; state.episodesSeason = null; state.seriesNext = null; state.seriesNextSeriesId = null;
    render(); scrollToTop();
    loadSeriesTitleExtras(item.id, Number(state.selectedSeason), request, scope);
    if (!state.trailer) loadTitleTrailerInBackground(type, item.id, request, scope);
    return;
  } catch (error) { if (!titleOpenRequestIsCurrent(request, scope, type, id)) return; state.error = error.message; state.route = "home"; render(); scrollToTop(); }
}
function titleOpenRequestIsCurrent(request, scope, type, id) { return request === state.titleOpenRequest && scope === `${state.user?.id || "guest"}:${activeProfileId()}:${profileMaturity()}` && state.route === (type === "movie" ? "movie" : "series") && Number((type === "movie" ? state.movie : state.series)?.id) === Number(id); }
function loadTitleTrailerInBackground(type, id, request, scope) { void loadTrailer(type, id).then(trailer => { if (!trailer || !titleOpenRequestIsCurrent(request, scope, type, id)) return; state.trailer = trailer; const actions = document.querySelector(".title-page-more-menu .title-more-menu-actions"); if (actions && !actions.querySelector("[data-trailer]")) { actions.insertAdjacentHTML("beforeend", trailerAction().replace('class="secondary"', 'class="title-menu-item"')); actions.querySelector("[data-trailer]")?.addEventListener("click", showTrailer); } }); }
function loadSeriesTitleExtras(id, season, request, scope) { const isCurrent = () => titleOpenRequestIsCurrent(request, scope, "tv", id) && Number(state.selectedSeason) === Number(season), episodesReady = () => Number(state.episodesSeriesId) === Number(id) && Number(state.episodesSeason) === Number(season) && Array.isArray(state.episodes?.episodes), refresh = () => { const top = window.scrollY; render(); window.scrollTo(0, top); }; void (async () => { try { if (!episodesReady()) await loadEpisodes(); if (!isCurrent()) return; refresh(); if (Number(state.seriesNextSeriesId) !== Number(id)) await loadSeriesNext(isCurrent); if (isCurrent()) refresh(); } catch { if (!isCurrent()) return; state.episodes = { episodes:[] }; state.episodesSeriesId = Number(id); state.episodesSeason = Number(season); refresh(); } })(); }
async function loadEpisodes() { const seriesId = Number(state.series?.id), season = Number(state.selectedSeason); if (!seriesId || !season) return null; try { const episodes = await api(`tv/${seriesId}/season/${season}`); if (Number(state.series?.id) === seriesId && Number(state.selectedSeason) === season) { state.episodes = episodes; state.episodesSeriesId = seriesId; state.episodesSeason = season; } return episodes; } catch { if (Number(state.series?.id) === seriesId && Number(state.selectedSeason) === season) { state.episodes = { episodes:[] }; state.episodesSeriesId = seriesId; state.episodesSeason = season; } return null; } }
function trailerFrom(videos) { return (videos?.results || []).find(video => video.site === "YouTube" && video.type === "Trailer") || (videos?.results || []).find(video => video.site === "YouTube") || null; }
async function loadTrailer(type, id) { try { return trailerFrom(await api(`${type}/${id}/videos`)); } catch { return null; } }
function trailerAction() { return state.trailer ? `<button class="secondary" data-trailer><svg class="title-menu-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13l11-6.5z"/></svg><span>Trailer</span></button>` : ""; }
function shareAction() { return `<button type="button" class="secondary share-action" data-share-title><svg class="title-menu-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M14 5h5v5M19 5l-8 8M19 14v4a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1h4"/></svg><span>Share</span></button>`; }
function titleMoreAction(item, extraActions = "") { return `<div class="title-more"><button type="button" class="secondary title-more-trigger" data-title-more aria-haspopup="true" aria-expanded="false" aria-label="More title actions" title="More"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="5" cy="12" r="1.5"/><circle cx="12" cy="12" r="1.5"/><circle cx="19" cy="12" r="1.5"/></svg></button><div class="title-more-menu" hidden><div class="title-more-menu-actions">${extraActions}<button type="button" class="secondary list-action ${isInMyList(item) ? "saved" : ""}" data-toggle-my-list><svg class="title-menu-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M20.8 8.9c0 5.1-8.8 10-8.8 10s-8.8-4.9-8.8-10A4.6 4.6 0 0 1 12 6.8a4.6 4.6 0 0 1 8.8 2.1Z"/></svg><span>${isInMyList(item) ? "In Favourites" : "Add to Favourites"}</span></button>${trailerAction()}${shareAction()}</div>${ratingAction(item)}</div></div>`; }
function sharedTitleURL(item) { const url = new URL("./", window.location.href); url.searchParams.set("title", `${item.type}:${item.id}`); return url.href; }
function showToast(message) { document.querySelector(".seven-toast")?.remove(); app.insertAdjacentHTML("beforeend", `<div class="seven-toast" role="status">${escapeHTML(message)}</div>`); setTimeout(() => document.querySelector(".seven-toast")?.remove(), 2600); }
async function shareTitle(item) { const url = sharedTitleURL(item), payload = { title:`${titleOf(item)} · SEVEN`, text:`Check out ${titleOf(item)} on SEVEN.`, url }; try { if (navigator.share) { await navigator.share(payload); return; } } catch (error) { if (error?.name === "AbortError") return; } try { await navigator.clipboard.writeText(url); showToast("Link copied — send it to someone."); } catch { window.prompt("Copy this SEVEN link", url); } }
function mediaInfo(item, type) { const credits = item.credits || {}, cast = (credits.cast || []).slice(0, 18), keywords = (item.keywords?.keywords || item.keywords?.results || []).slice(0, 18), people = type === "movie" ? (credits.crew || []).filter(person => ["Director","Writer","Screenplay"].includes(person.job)).slice(0, 4) : (item.created_by || []).slice(0, 4); const facts = type === "movie" ? [["Type","Movie"],["Released",item.release_date || "—"],["Runtime",item.runtime ? `${item.runtime} min` : "—"],["Status",item.status || "—"],["Language",(item.original_language || "—").toUpperCase()],["Countries",(item.production_countries || []).map(country => country.iso_3166_1).join(", ") || "—"]] : [["Type","Series"],["First aired",item.first_air_date || "—"],["Last aired",item.last_air_date || "Ongoing"],["Seasons",item.number_of_seasons || "—"],["Episodes",item.number_of_episodes || "—"],["Status",item.status || "—"],["Language",(item.original_language || "—").toUpperCase()],["Networks",(item.networks || []).map(network => network.name).join(", ") || "—"]]; facts.unshift(["Age rating", window.SEVENAge.label(item)]); return `<section class="media-info"><div class="info-block"><span class="brand">ABOUT</span><div class="fact-grid">${facts.map(([label, value]) => `<div><small>${escapeHTML(label)}</small><b>${escapeHTML(value)}</b></div>`).join("")}</div></div><div class="info-block"><span class="brand">GENRES</span><div class="tag-row">${(item.genres || []).map(genre => `<span>${escapeHTML(genre.name)}</span>`).join("") || "<span>Not listed</span>"}</div></div>${people.length ? `<div class="info-block"><span class="brand">${type === "movie" ? "CREW" : "CREATED BY"}</span><p class="creator-list">${people.map(person => `${escapeHTML(person.name)}${person.job ? ` · ${escapeHTML(person.job)}` : ""}`).join("<br>")}</p></div>` : ""}${keywords.length ? `<div class="info-block"><span class="brand">KEYWORDS</span><div class="tag-row">${keywords.map(keyword => `<span>${escapeHTML(keyword.name)}</span>`).join("")}</div></div>` : ""}${cast.length ? `<div class="info-block cast-block"><span class="brand">CAST</span><div class="cast-row">${cast.map(person => `<button class="cast-card" data-person="${person.id}" aria-label="Open ${escapeHTML(person.name)}"><img src="${person.profile_path ? TMDB_IMAGE + person.profile_path : PROFILE_FALLBACK}" alt="${escapeHTML(person.name)}" loading="lazy"><b>${escapeHTML(person.name)}</b><small>${escapeHTML(person.character || "Cast")}</small></button>`).join("")}</div></div>` : ""}</section>`; }
function titleImageAt(path, size) { if (!path) return ""; return `${TMDB_IMAGE.replace(/\/w\d+$/, "")}/w${size}${path.startsWith("/") ? path : `/${path}`}`; }
function titleResponsiveImage(path, alt = "", sizes = "(max-width: 650px) 128px, 160px", widths = [185, 342]) { return path ? `<img src="${escapeHTML(titleImageAt(path, widths[1]))}" srcset="${widths.map(width => `${escapeHTML(titleImageAt(path, width))} ${width}w`).join(", ")}" sizes="${escapeHTML(sizes)}" alt="${escapeHTML(alt)}" loading="lazy" decoding="async">` : `<span class="title-image-fallback" aria-hidden="true"></span>`; }
function titleHeroArt(item) { const backdrop = item.backdrop_path, path = backdrop || item.poster_path; if (!path) return ""; const base = TMDB_BACKDROP.replace(/\/original$/, ""), widths = backdrop ? [780, 1280] : [500, 780]; return `<picture class="title-hero-art${backdrop ? "" : " is-poster-fallback"}"><source srcset="${widths.map(width => `${escapeHTML(base)}/w${width}${escapeHTML(path)} ${width}w`).join(", ")}" sizes="100vw"><img src="${escapeHTML(base)}/w${widths[1]}${escapeHTML(path)}" alt="" fetchpriority="high" loading="eager" decoding="async"></picture>`; }
function titlePageMoreAction(item, extraActions = "") { const id = `title-menu-${++titleMenuSequence}`; return `<div class="title-more"><button type="button" class="title-more-trigger" id="${id}-trigger" data-title-more aria-controls="${id}" aria-haspopup="dialog" aria-expanded="false" aria-label="More title actions"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="5" cy="12" r="1.5"/><circle cx="12" cy="12" r="1.5"/><circle cx="19" cy="12" r="1.5"/></svg></button><span class="title-menu-placeholder" hidden></span><div class="title-more-menu title-page-more-menu" id="${id}" role="dialog" aria-label="More title actions" hidden><div class="title-more-menu-actions">${extraActions}<button type="button" class="title-menu-item ${isInMyList(item) ? "saved" : ""}" data-toggle-my-list><svg class="title-menu-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M20.8 8.9c0 5.1-8.8 10-8.8 10A4.6 4.6 0 0 1 12 6.8a4.6 4.6 0 0 1 8.8 2.1Z"/></svg><span>${isInMyList(item) ? "Remove from favourites" : "Add to favourites"}</span></button>${trailerAction()}${shareAction()}</div>${ratingAction(item)}</div></div>`; }
function currentTitleHeadingTop() { return document.querySelector(".title-hero-copy h1")?.getBoundingClientRect().top ?? null; }
function renderTitleLoading(item, type) { const previousHeadingTop = currentTitleHeadingTop(), title = titleOf(item) || "Opening title…", label = type === "movie" ? "MOVIE" : "SERIES"; app.innerHTML = `${header()}<main class="title-detail-page title-opening-page"><section class="title-detail-hero ${type}-title-hero"><div class="title-hero-art-layer">${titleHeroArt(item)}</div><div class="title-hero-scrim" aria-hidden="true"></div><button class="title-back" type="button" data-home><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m15 18-6-6 6-6"/></svg><span>Browse</span></button><div class="title-hero-layout"><div class="title-hero-copy"><span class="brand">${label}</span><h1>${escapeHTML(title)}</h1><p class="title-opening-status" role="status">Loading title details…</p><div class="title-opening-bars" aria-hidden="true"><i></i><i></i><i></i></div></div></div></section></main>${footer()}`; preserveTitleHeadingPosition(previousHeadingTop); bindCommon(); }
function titleHero(item, type, primary, extraActions = "") { const title = titleOf(item), genres = (item.genres || []).map(genre => genre.name).filter(Boolean).join(" · "), year = yearOf(item), seasons = Number(item.number_of_seasons) || (item.seasons || []).filter(season => season.season_number > 0).length, detail = type === "movie" ? (item.runtime ? `${item.runtime} min` : "Movie") : `${seasons} ${seasons === 1 ? "season" : "seasons"}`, rating = Number(item.vote_average) > 0 ? `★ ${Number(item.vote_average).toFixed(1)}` : "", meta = [year, detail, rating].filter(Boolean).join(" · "); return `<section class="title-detail-hero ${type}-title-hero"><div class="title-hero-art-layer">${titleHeroArt(item)}</div><div class="title-hero-scrim" aria-hidden="true"></div><button class="title-back" type="button" data-home><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m15 18-6-6 6-6"/></svg><span>Browse</span></button><div class="title-hero-layout"><div class="title-hero-copy"><h1 title="${escapeHTML(title)}">${escapeHTML(title)}</h1><p class="title-meta">${escapeHTML(meta)}</p>${genres ? `<p class="title-genres">${escapeHTML(genres)}</p>` : ""}<p class="title-synopsis" data-title-synopsis aria-live="polite"><span>${escapeHTML(item.overview || "")}</span><button class="title-synopsis-more" type="button" data-title-synopsis-more aria-expanded="false" hidden>More</button></p><div class="title-page-actions">${primary}${watchlistAction(item)}${titlePageMoreAction(item, extraActions)}</div></div></div></section>`; }
const titleRelatedVisible = new Map();
function titleRelatedItems(item, type) { const genres = new Set(contentGenreIds(item).map(Number)), seen = new Set([`${type}:${Number(item.id)}`]); return Object.values(state.catalog || {}).flat().map(candidate => normalize(candidate)).filter(candidate => { const key = `${contentType(candidate)}:${Number(candidate.id)}`; if (contentType(candidate) !== type || seen.has(key) || !candidate.poster_path || !contentAllowed(candidate)) return false; seen.add(key); return true; }).map(candidate => ({ item:candidate, overlap:contentGenreIds(candidate).filter(id => genres.has(Number(id))).length })).sort((a, b) => b.overlap - a.overlap || Number(b.item.vote_average || 0) - Number(a.item.vote_average || 0) || Number(b.item.popularity || 0) - Number(a.item.popularity || 0)).map(entry => entry.item); }
function titleRelatedCard(item) { const type = contentType(item), title = titleOf(item); return `<article class="collection-poster-card title-related-card"><button type="button" class="collection-poster-open" data-open="${type}:${Number(item.id)}" aria-label="${escapeHTML([title, yearOf(item), type === "tv" ? "Series" : "Movie"].filter(Boolean).join(", "))}"><span class="collection-poster-frame">${item.poster_path ? titleResponsiveImage(item.poster_path, "", "(max-width: 650px) calc((100vw - 56px) / 3), (min-width: 1200px) 180px, 20vw", [185, 342]) : `<span class="collection-poster-fallback">${escapeHTML(title)}</span>`}<span class="collection-poster-overlay"><span class="collection-poster-play" aria-hidden="true">▶</span><span class="collection-poster-copy"><b>${escapeHTML(title)}</b><small>${escapeHTML([yearOf(item), type === "tv" ? "Series" : "Movie"].filter(Boolean).join(" · "))}</small></span></span></span></button></article>`; }
function titleMoreLikeThis(item, type) { const items = titleRelatedItems(item, type); if (!items.length) return ""; const key = `${type}:${Number(item.id)}`, shown = Math.min(items.length, titleRelatedVisible.get(key) || 6); return `<section class="title-section title-related" aria-labelledby="title-related-heading"><div class="collection-rail-heading"><h2 id="title-related-heading">More like this</h2></div><div class="title-related-grid" style="--title-card-count:${cardsPerView()}">${items.slice(0, shown).map(titleRelatedCard).join("")}</div>${shown < items.length ? `<button type="button" class="collection-action-button title-show-more" data-title-show-more="${escapeHTML(key)}">Show more</button>` : ""}</section>`; }
function titleCastSection(item) { const cast = (item.credits?.cast || []).slice(0, 18); if (!cast.length) return ""; const cards = cast.map(person => { const initials = String(person.name || "?").trim().split(/\s+/).slice(0, 2).map(part => part[0]).join("").toUpperCase(); return `<button class="title-cast-card" type="button" data-person="${Number(person.id)}" aria-label="Open ${escapeHTML([person.name, person.character].filter(Boolean).join(", "))}">${person.profile_path ? `<span class="title-cast-art">${titleResponsiveImage(person.profile_path, person.name, "112px")}</span>` : `<span class="title-cast-art title-cast-initials" aria-hidden="true">${escapeHTML(initials)}</span>`}<b>${escapeHTML(person.name || "Cast")}</b><small>${escapeHTML(person.character || "Cast")}</small></button>`; }).join(""); return `<section class="title-section title-cast-section" aria-labelledby="title-cast-heading"><div class="collection-rail-heading"><h2 id="title-cast-heading">Cast</h2></div><div class="title-cast-rail"><button type="button" class="title-cast-arrow title-cast-prev" aria-label="Previous cast members"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m15 18-6-6 6-6"/></svg></button><div class="title-cast-track" tabindex="0" aria-label="Cast">${cards}</div><button type="button" class="title-cast-arrow title-cast-next" aria-label="Next cast members"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 18 6-6-6-6"/></svg></button></div></section>`; }
function titleDetailsSection(item, type) { const facts = [["Age rating", window.SEVENAge.label(item)], ["Type", type === "movie" ? "Movie" : "Series"], ...(type === "movie" ? [["Released", item.release_date], ["Runtime", item.runtime ? `${item.runtime} min` : ""], ["Status", item.status], ["Language", item.original_language?.toUpperCase()], ["Countries", (item.production_countries || []).map(country => country.iso_3166_1).filter(Boolean).join(", ")]] : [["First aired", item.first_air_date], ["Last aired", item.last_air_date || (item.status === "Returning Series" ? "Ongoing" : "")], ["Status", item.status], ["Language", item.original_language?.toUpperCase()], ["Seasons", item.number_of_seasons], ["Episodes", item.number_of_episodes], ["Networks", (item.networks || []).map(network => network.name).filter(Boolean).join(", ")], ["Countries", (item.origin_country || []).join(", ")]])]; const crew = item.credits?.crew || [], crewFacts = type === "movie" ? ["Director", "Writer", "Screenplay"].map(job => [job, [...new Set(crew.filter(person => person.job === job).map(person => person.name).filter(Boolean))].join(", ")]) : [["Created by", (item.created_by || []).map(person => person.name).filter(Boolean).join(", ")]]; facts.push(...crewFacts); const values = facts.filter(([, value]) => value !== null && value !== undefined && String(value).trim() !== ""); const keywords = (item.keywords?.keywords || item.keywords?.results || []).slice(0, 18).map(keyword => keyword.name).filter(Boolean); return `<section class="title-section title-details-section" aria-labelledby="title-details-heading"><div class="collection-rail-heading"><h2 id="title-details-heading">Details</h2></div><dl class="title-facts-grid">${values.map(([label, value]) => `<div><dt>${escapeHTML(label)}</dt><dd>${escapeHTML(String(value))}</dd></div>`).join("")}</dl>${keywords.length ? `<div class="title-keywords"><h3>Keywords</h3><div class="title-keywords-line" data-title-keywords>${escapeHTML(keywords.join(" · "))}</div><button type="button" class="title-keywords-more" data-title-keywords-more aria-expanded="false" hidden>Show all</button></div>` : ""}</section>`; }
function titleSynopsisOverflow() { const synopsis = document.querySelector("[data-title-synopsis]"), more = document.querySelector("[data-title-synopsis-more]"); if (synopsis && more) { requestAnimationFrame(() => { if (synopsis.isConnected) more.hidden = synopsis.scrollHeight <= synopsis.clientHeight + 1; }); more.onclick = () => { const expanded = more.getAttribute("aria-expanded") === "true"; more.setAttribute("aria-expanded", String(!expanded)); synopsis.classList.toggle("is-expanded", !expanded); more.textContent = expanded ? "More" : "Less"; }; } const keywords = document.querySelector("[data-title-keywords]"), keywordsMore = document.querySelector("[data-title-keywords-more]"); if (keywords && keywordsMore) { requestAnimationFrame(() => { if (keywords.isConnected) keywordsMore.hidden = keywords.scrollHeight <= keywords.clientHeight + 1; }); keywordsMore.onclick = () => { const expanded = keywordsMore.getAttribute("aria-expanded") === "true"; keywordsMore.setAttribute("aria-expanded", String(!expanded)); keywords.classList.toggle("is-expanded", !expanded); keywordsMore.textContent = expanded ? "Show all" : "Show less"; }; } }
let titlePageResizeBound = false;
function updateTitlePageSizing() { document.querySelectorAll(".title-related-grid").forEach(grid => grid.style.setProperty("--title-card-count", cardsPerView())); document.querySelectorAll(".title-cast-rail").forEach(rail => { const track = rail.querySelector(".title-cast-track"); if (!track) return; rail.dataset.leftFade = String(track.scrollLeft > 1); rail.dataset.rightFade = String(track.scrollLeft + track.clientWidth < track.scrollWidth - 1); rail.querySelector(".title-cast-prev").disabled = track.scrollLeft <= 1; rail.querySelector(".title-cast-next").disabled = track.scrollLeft + track.clientWidth >= track.scrollWidth - 1; }); }
function titlePageSharedBindings(type, item) { bindCommon(); titleSynopsisOverflow(); if (!titlePageResizeBound) { window.addEventListener("resize", updateTitlePageSizing, { passive:true }); titlePageResizeBound = true; } document.querySelectorAll("[data-title-show-more]").forEach(button => button.onclick = () => { titleRelatedVisible.set(button.dataset.titleShowMore, (titleRelatedVisible.get(button.dataset.titleShowMore) || 6) + 6); type === "movie" ? renderMovie() : render(); }); document.querySelectorAll(".title-cast-rail").forEach(rail => { const track = rail.querySelector(".title-cast-track"), update = () => { rail.dataset.leftFade = String(track.scrollLeft > 1); rail.dataset.rightFade = String(track.scrollLeft + track.clientWidth < track.scrollWidth - 1); rail.querySelector(".title-cast-prev").disabled = track.scrollLeft <= 1; rail.querySelector(".title-cast-next").disabled = track.scrollLeft + track.clientWidth >= track.scrollWidth - 1; }; update(); track.addEventListener("scroll", update, { passive:true }); rail.querySelector(".title-cast-prev").onclick = () => track.scrollBy({ left:-track.clientWidth * .82, behavior:"smooth" }); rail.querySelector(".title-cast-next").onclick = () => track.scrollBy({ left:track.clientWidth * .82, behavior:"smooth" }); }); updateTitlePageSizing(); document.querySelector("[data-toggle-my-list]")?.addEventListener("click", () => toggleMyList(item)); document.querySelector("[data-trailer]")?.addEventListener("click", showTrailer); document.querySelector("[data-hide-title]")?.addEventListener("click", () => hideTitle(item)); document.querySelector("[data-like-title]")?.addEventListener("click", () => likeTitle(item)); document.querySelector("[data-share-title]")?.addEventListener("click", () => shareTitle(item)); }
function titleSeasonMenuMarkup(seasons) { return seasons.map(season => `<button type="button" role="menuitemradio" aria-checked="${Number(season.season_number) === Number(state.selectedSeason)}" data-season-option="${Number(season.season_number)}">Season ${Number(season.season_number)}</button>`).join(""); }
let activeSeasonMenu = null;
function closeSeasonMenu(restoreFocus = false) {
  if (!activeSeasonMenu) return;
  const { layer, trigger } = activeSeasonMenu;
  activeSeasonMenu = null;
  layer.remove();
  trigger?.setAttribute("aria-expanded", "false");
  if (restoreFocus && trigger?.isConnected) trigger.focus();
}
function closeTitleOverlays(restoreFocus = false) {
  closeTitleMenus(restoreFocus);
  closeSeasonMenu(restoreFocus);
  // Safety net for a layer whose owner reference was lost while #app was
  // replaced by an async refresh.
  document.querySelectorAll(".title-portal-layer").forEach(layer => layer.remove());
}
function preparePageForRender() {
  closeTitleOverlays();
  unlockPageScroll("auth");
  if (state.route !== "msearch") unlockPageScroll("msearch");
}
function openSeasonMenu(trigger, seasons) {
  closeTitleOverlays();
  const seriesId = Number(state.series?.id), layer = document.createElement("div");
  layer.className = "title-portal-layer season-portal-layer";
  layer.innerHTML = `<div class="title-portal-scrim" data-portal-close></div><div class="title-season-menu" role="menu" aria-label="Choose season">${titleSeasonMenuMarkup(seasons)}</div>`;
  document.body.append(layer);
  const rect = trigger.getBoundingClientRect(), menu = layer.querySelector(".title-season-menu"), mobile = matchMedia("(max-width: 650px)").matches;
  if (!mobile) { menu.style.position = "fixed"; menu.style.top = `${Math.min(rect.bottom + 8, innerHeight - menu.offsetHeight - 12)}px`; menu.style.left = `${Math.max(12, Math.min(rect.left, innerWidth - menu.offsetWidth - 12))}px`; }
  const close = (restoreFocus = true) => {
    if (activeSeasonMenu?.layer === layer) activeSeasonMenu = null;
    layer.remove();
    trigger.setAttribute("aria-expanded", "false");
    if (restoreFocus && trigger.isConnected) trigger.focus();
  };
  activeSeasonMenu = { layer, trigger };
  trigger.setAttribute("aria-expanded", "true");
  layer.addEventListener("click", async event => {
    if (event.target.closest("[data-portal-close]")) { close(); return; }
    const option = event.target.closest("[data-season-option]");
    if (!option) return;
    state.selectedSeason = Number(option.dataset.seasonOption);
    close();
    await loadEpisodes();
    if (state.route === "series" && Number(state.series?.id) === seriesId) render();
  });
  layer.addEventListener("keydown", event => {
    const buttons = [...menu.querySelectorAll("button")];
    if (event.key === "Escape") { event.preventDefault(); close(); }
    else if (event.key === "Tab" && buttons.length) {
      const first = buttons[0], last = buttons[buttons.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    }
  });
  menu.querySelector("button[aria-checked='true']")?.focus();
}
function bindSeriesTitlePage(series) { const seasons = (series.seasons || []).filter(season => season.season_number > 0); document.querySelectorAll("[data-series-season]").forEach(button => button.onclick = async () => { state.selectedSeason = Number(button.dataset.seriesSeason); await loadEpisodes(); render(); document.querySelector('[data-series-season][aria-current="true"]')?.scrollIntoView({ block:"nearest", inline:"nearest" }); }); const picker = document.querySelector("[data-season-picker]"); if (picker) picker.onclick = () => openSeasonMenu(picker, seasons); document.querySelectorAll("[data-play-episode]").forEach(button => button.onclick = () => playEpisode(Number(button.dataset.playEpisode), false)); document.querySelectorAll("[data-toggle-episode]").forEach(button => button.onclick = () => { const episode = (state.episodes?.episodes || []).find(value => Number(value.episode_number) === Number(button.dataset.toggleEpisode)); if (episode) setEpisodeStatus(episode, !isWatched({ type:"tv", id:series.id, season:state.selectedSeason, episode:episode.episode_number })); }); document.querySelectorAll("[data-play-series]").forEach(button => button.onclick = () => playSeriesEpisode(Number(button.dataset.season), Number(button.dataset.episode), false)); document.querySelector("[data-play-up-next]")?.addEventListener("click", button => playSeriesEpisode(Number(button.currentTarget.dataset.season), Number(button.currentTarget.dataset.episode), button.currentTarget.dataset.resume === "true")); document.querySelector("[data-resume-series]")?.addEventListener("click", () => resumeSeries(seriesTracking(series).resume)); }
function creditType(credit) { return credit.media_type === "movie" || credit.title ? "movie" : "tv"; }
function creditYear(credit) { return (credit.release_date || credit.first_air_date || "").slice(0, 4); }
function personCreditData(person) {
  const credits = person?.combined_credits || {}, dedupe = list => [...new Map(list.filter(credit => contentAllowed(credit) && credit?.id && (credit.title || credit.name)).map(credit => [`${creditType(credit)}:${credit.id}`, credit])).values()].sort((a, b) => String(b.release_date || b.first_air_date || "").localeCompare(String(a.release_date || a.first_air_date || "")));
  const acting = dedupe(credits.cast || []), crew = dedupe(credits.crew || []), movies = acting.filter(credit => creditType(credit) === "movie"), series = acting.filter(credit => creditType(credit) === "tv");
  return { acting, crew, groups:[["Movies", "movies", movies], ["Series", "series", series], ["Behind the scenes", "crew", crew]], total:acting.length + crew.length };
}
const personCreditExpandedRows = new Map();
let personGridResizeBound = false, personGridResizeTimer = null;
let personCreditImageObserver = null;
function personCreditRole(credit) { return String(credit.character || credit.job || credit.department || "").trim(); }
function personCreditImageMarkup(path) {
  const sizes = "(max-width: 650px) calc((100vw - 56px) / 3), (min-width: 1200px) 180px, 20vw", src = titleImageAt(path, 342), srcset = [185,342].map(width => `${titleImageAt(path,width)} ${width}w`).join(", ");
  return `<img class="person-credit-image" data-person-src="${escapeHTML(src)}" data-person-srcset="${escapeHTML(srcset)}" data-person-sizes="${escapeHTML(sizes)}" alt="" loading="lazy" decoding="async">`;
}
function bindPersonCreditImages() {
  const images = [...document.querySelectorAll(".person-credit-image:not([data-person-observed])")];
  if (!images.length) return;
  const load = image => {
    image.dataset.personObserved = "true";
    image.addEventListener("load", () => { image.dataset.personLoaded = "true"; }, { once:true });
    image.addEventListener("error", () => image.remove(), { once:true });
    image.sizes = image.dataset.personSizes;
    image.srcset = image.dataset.personSrcset;
    image.src = image.dataset.personSrc;
  };
  if (!("IntersectionObserver" in window)) { images.forEach(load); return; }
  if (!personCreditImageObserver) personCreditImageObserver = new IntersectionObserver(entries => entries.forEach(entry => {
    if (!entry.isIntersecting) return;
    load(entry.target);
    personCreditImageObserver.unobserve(entry.target);
  }), { rootMargin:"0px" });
  images.forEach(image => personCreditImageObserver.observe(image));
}
function personCreditCard(credit) {
  const type = creditType(credit), title = titleOf(credit) || "Untitled", year = creditYear(credit), role = personCreditRole(credit), kind = type === "movie" ? "Movie" : "Series", key = `${type}:${Number(credit.id)}`;
  const accessibleName = [title, year, role, kind].filter(Boolean).join(", ");
  const meta = [year, role].filter(Boolean).join(" · ");
  const poster = credit.poster_path ? `<span class="collection-poster-fallback" aria-hidden="true">${escapeHTML(title)}</span>${personCreditImageMarkup(credit.poster_path)}` : `<span class="collection-poster-fallback">${escapeHTML(title)}</span>`;
  const overlay = `<span class="collection-poster-overlay" aria-hidden="true"><span class="collection-poster-copy"><b>${escapeHTML(title)}</b>${meta ? `<small>${escapeHTML(meta)}</small>` : ""}</span></span>`;
  return `<article class="collection-poster-card person-credit-card"><button type="button" class="collection-poster-open" data-open="${key}" aria-label="${escapeHTML(accessibleName)}"><span class="collection-poster-frame">${poster}${overlay}</span><span class="person-credit-copy"><b>${escapeHTML(title)}</b>${meta ? `<small>${escapeHTML(meta)}</small>` : ""}</span></button>${watchlistAction({ ...credit, type, id:Number(credit.id) }, "card")}</article>`;
}
function personColumns(width = window.innerWidth) { return width < 650 ? 3 : cardsPerView(width); }
function personRail(title, group, credits, personId) {
  if (!credits.length) return "";
  const columns = personColumns(), key = `${Number(personId)}:${group}`, extraRows = personCreditExpandedRows.get(key) || 0, visible = Math.min(credits.length, columns * (2 + extraRows)), gridId = `person-credit-grid-${Number(personId)}-${group}`;
  return `<section class="person-credit-group" aria-labelledby="${gridId}-heading"><div class="collection-rail-heading"><h3 id="${gridId}-heading">${escapeHTML(title)}</h3><span class="person-credit-count">${credits.length} titles</span></div><div class="person-credit-grid" id="${gridId}" style="--person-credit-columns:${columns}">${credits.slice(0, visible).map(personCreditCard).join("")}</div><span class="visually-hidden" aria-live="polite" data-person-grid-status>Showing ${visible} of ${credits.length} ${escapeHTML(title.toLowerCase())}</span>${visible < credits.length ? `<button type="button" class="collection-action-button person-show-more" data-person-show-more="${escapeHTML(key)}" aria-controls="${gridId}" aria-expanded="${extraRows > 0}">Show more</button>` : ""}</section>`;
}
function personFilmographyMarkup(person, groups, total) {
  const columns = personColumns(), skeletons = Array.from({ length:columns * 2 }, () => `<div class="person-credit-skeleton-card" aria-hidden="true"><span class="collection-poster-skeleton"></span><span class="person-credit-skeleton-copy"><i></i><i></i></span></div>`).join("");
  if (!person) return `<section class="person-filmography person-filmography-loading" aria-busy="true"><div class="person-filmography-heading"><h2>Filmography</h2></div><div class="person-credit-grid" style="--person-credit-columns:${columns}">${skeletons}</div></section>`;
  const content = groups.map(([title, group, credits]) => personRail(title, group, credits, person.id)).join("");
  return `<section class="person-filmography"><div class="person-filmography-heading"><h2>Filmography</h2><p>${total} TMDB credits</p></div>${content}</section>`;
}
function refreshPersonFilmography(focusKey = "", fallbackOpenKey = "") {
  const section = document.querySelector(".person-filmography"), person = state.person;
  if (!section || !person) return;
  const { groups, total } = personCreditData(person);
  personCreditImageObserver?.disconnect(); personCreditImageObserver = null;
  section.outerHTML = personFilmographyMarkup(person, groups, total);
  bindPersonFilmography();
  if (focusKey) {
    const next = [...document.querySelectorAll("[data-person-show-more]")].find(button => button.dataset.personShowMore === focusKey);
    (next || [...document.querySelectorAll(".person-credit-card .collection-poster-open")].find(button => button.dataset.open === fallbackOpenKey))?.focus({ preventScroll:true });
  }
}
function bindPersonFilmography() {
  document.querySelectorAll(".person-credit-card [data-open]").forEach(button => button.onclick = () => { const [type, id] = button.dataset.open.split(":"); openItem(type, id, button); });
  document.querySelectorAll("[data-person-show-more]").forEach(button => button.onclick = () => {
    const key = button.dataset.personShowMore, nextRows = (personCreditExpandedRows.get(key) || 0) + 2, page = window.scrollY;
    personCreditExpandedRows.set(key, nextRows);
    const lastOpenKey = button.closest(".person-credit-group")?.querySelector(".person-credit-card:last-child .collection-poster-open")?.dataset?.open || "";
    refreshPersonFilmography(key, lastOpenKey);
    window.scrollTo({ top:page, behavior:"instant" });
  });
  document.querySelectorAll(".person-credit-card [data-toggle-watchlist]").forEach(button => button.onclick = event => { event.stopPropagation(); const item = state.watchlistTargets.get(button.dataset.toggleWatchlist); if (item) void toggleWatchlist(item); });
  bindPersonCreditImages();
}
function bindPersonGridResize() {
  if (personGridResizeBound) return;
  personGridResizeBound = true;
  window.addEventListener("resize", () => {
    clearTimeout(personGridResizeTimer);
    personGridResizeTimer = setTimeout(() => {
      if (state.route !== "person" || !state.person) return;
      const columns = String(personColumns()), grids = [...document.querySelectorAll(".person-credit-grid")];
      if (!grids.some(grid => grid.style.getPropertyValue("--person-credit-columns") !== columns)) return;
      const active = document.activeElement, showMoreKey = active?.dataset?.personShowMore || "", openKey = active?.closest?.(".person-credit-card")?.querySelector(".collection-poster-open")?.dataset?.open || "";
      refreshPersonFilmography(showMoreKey, openKey);
    }, 120);
  }, { passive:true });
}
function safeExternalURL(value) { try { const url = new URL(value); return ["http:", "https:"].includes(url.protocol) ? url.href : ""; } catch { return ""; } }
function personFacts(person) { const gender = ({ 1:"Female", 2:"Male", 3:"Non-binary" })[person.gender] || ""; return [["Known for", person.known_for_department], ["Born", person.birthday], ["Place of birth", person.place_of_birth], ["Gender", gender], ["Died", person.deathday], ["Also known as", (person.also_known_as || []).join(", ")]].filter(([, value]) => String(value || "").trim()); }
function personInitials(name) { const parts = String(name || "").trim().split(/\s+/).filter(Boolean); return parts.length > 1 ? `${[...parts[0]][0]}${[...parts.at(-1)][0]}` : [...(parts[0] || "?")][0]; }
function personPhotoMarkup(person) { const photo = person.profile_path; if (!photo) return `<div class="person-photo person-photo-fallback" role="img" aria-label="${escapeHTML(person.name)}">${escapeHTML(personInitials(person.name))}</div>`; const base = TMDB_IMAGE.replace(/\/w\d+$/, ""), path = photo.startsWith("/") ? photo : `/${photo}`, profile = (person.images?.profiles || []).find(image => image.file_path === photo), h632Width = profile?.width && profile?.height ? Math.max(1, Math.round(profile.width * Math.min(1, 632 / profile.height))) : 421, sources = [`${base}/w185${path} 185w`, `${base}/h632${path} ${h632Width}w`].join(", "); return `<img class="person-photo" src="${escapeHTML(base)}/w185${escapeHTML(path)}" srcset="${escapeHTML(sources)}" sizes="(max-width: 650px) 104px, 200px" width="200" height="250" alt="${escapeHTML(person.name)}" fetchpriority="high" loading="eager" decoding="async">`; }
function personLinkMarkup(person) { const external = person.external_ids || {}, links = [[safeExternalURL(person.homepage), "Official site"], [external.imdb_id ? `https://www.imdb.com/name/${encodeURIComponent(external.imdb_id)}/` : "", "IMDb"], [external.instagram_id ? `https://www.instagram.com/${encodeURIComponent(external.instagram_id)}/` : "", "Instagram"], [external.facebook_id ? `https://www.facebook.com/${encodeURIComponent(external.facebook_id)}` : "", "Facebook"]].filter(([url]) => url); if (!links.length) return ""; const icon = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 5h5v5M19 5l-8 8M10 6H6a1 1 0 0 0-1 1v11a1 1 0 0 0 1 1h11a1 1 0 0 0 1-1v-4"/></svg>`; return `<nav class="person-links" aria-label="External links">${links.map(([url, label]) => `<a class="secondary person-link" href="${escapeHTML(url)}" target="_blank" rel="noopener noreferrer" aria-label="${escapeHTML(`${label} (opens in a new tab)`)}"><span>${escapeHTML(label)}</span>${icon}</a>`).join("")}</nav>`; }
function personBiographyMarkup(person) { if (!String(person.biography || "").trim()) return ""; const paragraphs = String(person.biography).trim().split(/\n\s*\n+/).map(value => value.trim()).filter(Boolean); return `<section class="person-biography" aria-label="Biography"><div class="person-bio-copy is-collapsed" id="person-biography-copy">${paragraphs.map(paragraph => `<p>${escapeHTML(paragraph).replace(/\n/g, "<br>")}</p>`).join("")}</div><button class="person-text-button person-bio-toggle" type="button" data-person-bio-toggle aria-controls="person-biography-copy" aria-expanded="false" hidden>More</button></section>`; }
function personFactsMarkup(person) { const facts = personFacts(person); if (!facts.length) return ""; return `<section class="person-details" aria-labelledby="person-details-heading"><h2 id="person-details-heading">Details</h2><dl class="person-facts">${facts.map(([label, value]) => `<div><dt>${escapeHTML(label)}</dt><dd>${label === "Also known as" ? `<span class="person-fact-value is-collapsed" id="person-fact-aliases" data-person-fact-value>${escapeHTML(value)}</span><button class="person-text-button person-fact-toggle" type="button" data-person-fact-toggle aria-controls="person-fact-aliases" aria-expanded="false" hidden>Show all</button>` : escapeHTML(value)}</dd></div>`).join("")}</dl></section>`; }
function bindPersonTextControls() {
  const bio = document.querySelector(".person-bio-copy"), bioToggle = document.querySelector("[data-person-bio-toggle]");
  if (bio && bioToggle) {
    const firstParagraph = bio.querySelector("p");
    requestAnimationFrame(() => { bioToggle.hidden = Boolean(firstParagraph) && bio.children.length === 1 && firstParagraph.scrollHeight <= firstParagraph.clientHeight + 1; });
    bioToggle.onclick = () => { const expanded = bio.classList.toggle("is-expanded"); bio.classList.toggle("is-collapsed", !expanded); bioToggle.setAttribute("aria-expanded", String(expanded)); bioToggle.textContent = expanded ? "Less" : "More"; };
  }
  const aliases = document.querySelector("[data-person-fact-value]"), aliasesToggle = document.querySelector("[data-person-fact-toggle]");
  if (aliases && aliasesToggle) {
    requestAnimationFrame(() => { aliasesToggle.hidden = aliases.scrollHeight <= aliases.clientHeight + 1; });
    aliasesToggle.onclick = () => { const expanded = aliases.classList.toggle("is-expanded"); aliases.classList.toggle("is-collapsed", !expanded); aliasesToggle.setAttribute("aria-expanded", String(expanded)); aliasesToggle.textContent = expanded ? "Show less" : "Show all"; };
  }
}
async function openPerson(id) {
  state.personBackRoute = state.route;
  state.person = null;
  state.personError = "";
  state.route = "person";
  scrollToTop();
  render();
  try { state.person = await api(`person/${id}`, { append_to_response:"combined_credits,external_ids,images" }); }
  catch (error) { state.personError = error.message; }
  render();
}
function renderPerson() {
  const person = state.person;
  if (!person) {
    app.innerHTML = `${header()}<main class="person-page"><button class="title-back person-page-back" type="button" data-person-back><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m15 18-6-6 6-6"/></svg><span>Back</span></button><section class="person-header person-loading" aria-busy="true"><div class="person-photo skeleton"></div><div class="person-summary"><div class="skeleton-line wide"></div><p>${escapeHTML(state.personError || "Loading person details from TMDB…")}</p></div></section>${personFilmographyMarkup(null, [], 0)}</main>${footer()}`;
    bindCommon();
    document.querySelector("[data-person-back]").onclick = () => navigateBackInApp(() => { state.route = state.personBackRoute || "home"; render(); });
    return;
  }

  const { groups, total } = personCreditData(person), filmography = personFilmographyMarkup(person, groups, total);
  document.title = person.name || "SEVEN";
  const department = person.known_for_department ? `<p class="person-department">${escapeHTML(person.known_for_department)}</p>` : "";
  const links = personLinkMarkup(person), biography = personBiographyMarkup(person), facts = personFactsMarkup(person);
  app.innerHTML = `${header()}<main class="person-page"><button class="title-back person-page-back" type="button" data-person-back><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m15 18-6-6 6-6"/></svg><span>Back</span></button><section class="person-header"><div class="person-photo-wrap">${personPhotoMarkup(person)}</div><div class="person-summary"><h1>${escapeHTML(person.name || "")}</h1>${department}${links}</div>${biography}</section>${facts}${filmography}</main>${footer()}`;
  bindCommon();
  document.querySelector("[data-person-back]").onclick = () => navigateBackInApp(() => { state.route = state.personBackRoute || "home"; render(); });
  bindPersonTextControls();
  bindPersonFilmography();
  bindPersonGridResize();
}
function renderMovie() {
  preparePageForRender();
  const previousHeadingTop = currentTitleHeadingTop();
  if (state.movie?.titleLoading) return renderTitleLoading(state.movie, "movie");
  if (!contentAllowed(state.movie, {directSearch:true})) return renderRestrictedTitle(state.movie);
  const movie = state.movie, resumeAt = savedStart({ type:"movie", id:movie.id }), primary = resumeAt ? `<button class="primary title-page-play" data-resume-movie><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14l11-7z"/></svg><span>Resume from ${timeLabel(resumeAt)}</span></button>` : `<button class="primary title-page-play" data-play-movie><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14l11-7z"/></svg><span>Play movie</span></button>`, extraActions = resumeAt ? `<button type="button" class="title-menu-item" data-play-movie><svg class="title-menu-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7v5h5M5.2 12a7 7 0 1 0 2-4.95L4 12"/></svg><span>Start over</span></button>` : "";
  app.innerHTML = `${header()}<main class="title-detail-page movie-title-page">${titleHero(movie, "movie", primary, extraActions)}<div class="title-content">${titleMoreLikeThis(movie, "movie")}${titleCastSection(movie)}${titleDetailsSection(movie, "movie")}</div></main>${footer()}`;
  preserveTitleHeadingPosition(previousHeadingTop);
  titlePageSharedBindings("movie", movie); document.querySelector("[data-play-movie]")?.addEventListener("click", () => playMovieNow(movie)); document.querySelector("[data-resume-movie]")?.addEventListener("click", () => playMovieNow(movie, true));
}
function renderSeries() {
  preparePageForRender();
  const previousHeadingTop = currentTitleHeadingTop();
  if (state.series?.titleLoading) return renderTitleLoading(state.series, "tv");
  if (!contentAllowed(state.series, {directSearch:true})) return renderRestrictedTitle(state.series);
  const s = state.series, seasons = (s.seasons || []).filter(x => x.season_number > 0).sort((a,b) => a.season_number - b.season_number), tracking = seriesTracking(s), upNext = state.seriesNext, next = upNext?.episode || nextEpisodeInSeason(s), nextSeason = Number(upNext?.season || state.selectedSeason || 1), hasProgress = Boolean(tracking.watched || tracking.resume || tracking.latest);
  const episodesReady = Number(state.episodesSeriesId) === Number(s.id) && Number(state.episodesSeason) === Number(state.selectedSeason);
  const episodeRows = (episodesReady ? state.episodes?.episodes || [] : []).map(episode => {
    const key = { type:"tv", id:s.id, season:state.selectedSeason, episode:episode.episode_number }, watched = isWatched(key), progress = playbackProgressPercent(savedProgress(key)), runtime = episode.runtime ? `${episode.runtime} min` : "";
    return `<article class="title-episode-row ${watched ? "is-watched" : ""}"><button type="button" class="title-episode-main" data-play-episode="${episode.episode_number}" aria-label="Play S${state.selectedSeason} episode ${episode.episode_number}: ${escapeHTML(episode.name || `Episode ${episode.episode_number}`)}"><span class="title-episode-art">${titleResponsiveImage(episode.still_path, "", "(max-width: 650px) 128px, 160px", [185, 342])}${progress > 0 && progress < 100 ? `<i class="title-thumb-progress" aria-hidden="true"><span style="width:${progress}%"></span></i>` : ""}</span><span class="title-episode-copy"><b>${episode.episode_number}. ${escapeHTML(episode.name || `Episode ${episode.episode_number}`)}</b><span class="title-episode-description">${escapeHTML(episode.overview || "")}</span><small>${watched ? "Watched" : ""}</small></span>${runtime ? `<span class="title-episode-runtime">${escapeHTML(runtime)}</span>` : ""}</button><button type="button" class="title-episode-toggle" data-toggle-episode="${episode.episode_number}" aria-label="${watched ? "Mark unwatched" : "Mark watched"}" aria-pressed="${watched}">${watched ? "✓" : "+"}</button></article>`;
  }).join("");
  const playLabel = tracking.resume ? `Continue S${tracking.resume.season} · E${tracking.resume.episode}` : `Play episode ${next?.episode_number || 1}`, primary = tracking.resume ? `<button type="button" class="primary title-page-play" data-resume-series><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14l11-7z"/></svg><span>${escapeHTML(playLabel)}</span></button>` : `<button type="button" class="primary title-page-play" data-play-series data-season="${nextSeason}" data-episode="${Number(next?.episode_number) || 1}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14l11-7z"/></svg><span>${escapeHTML(playLabel)}</span></button>`, extraActions = tracking.resume ? `<button type="button" class="title-menu-item" data-play-series data-season="${nextSeason}" data-episode="${Number(next?.episode_number) || 1}"><svg class="title-menu-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7v5h5M5.2 12a7 7 0 1 0 2-4.95L4 12"/></svg><span>Start season</span></button>` : "";
  const continueRow = hasProgress && next ? `<button type="button" class="title-continue-row" data-play-up-next data-season="${nextSeason}" data-episode="${Number(next.episode_number)}" data-resume="${Boolean(upNext?.resume)}"><span class="title-continue-art">${titleResponsiveImage(next.still_path, "", "96px", [185, 342])}${upNext?.resume ? `<i class="title-thumb-progress"><span style="width:${playbackProgressPercent(savedProgress({ type:"tv", id:s.id, season:nextSeason, episode:next.episode_number }))}%"></span></i>` : ""}</span><span class="title-continue-copy"><b>Continue S${nextSeason} · E${next.episode_number}</b><strong>${escapeHTML(next.name || `Episode ${next.episode_number}`)}</strong><small>${tracking.watched} of ${tracking.total || s.number_of_episodes || "—"} episodes watched</small></span></button>` : "";
  const seasonsMarkup = seasons.length > 6 ? `<button type="button" class="title-season-picker" data-season-picker aria-haspopup="menu" aria-expanded="false">Season ${Number(state.selectedSeason) || 1}<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m7 10 5 5 5-5"/></svg></button>` : `<nav class="collection-tabs title-season-tabs" aria-label="Choose season">${seasons.map(season => `<button type="button" class="${Number(season.season_number) === Number(state.selectedSeason) ? "active" : ""}" data-series-season="${Number(season.season_number)}" aria-current="${Number(season.season_number) === Number(state.selectedSeason) ? "true" : "false"}">Season ${Number(season.season_number)}</button>`).join("")}</nav>`;
  const backdrop = titleHero(s, "tv", primary, extraActions), episodes = `<section class="title-section title-episodes-section" aria-labelledby="title-episodes-heading"><div class="title-section-heading"><h2 id="title-episodes-heading">Episodes</h2>${seasonsMarkup}</div><div id="episodes-list" class="title-episode-list">${episodeRows || `<p class="title-episode-empty"${episodesReady ? "" : ' role="status"'}>${episodesReady ? "No episodes are available for this season." : "Loading episodes…"}</p>`}</div></section>`;
  app.innerHTML = `${header()}<main class="title-detail-page series-title-page">${backdrop}<div class="title-content">${continueRow}${episodes}${titleMoreLikeThis(s, "tv")}${titleCastSection(s)}${titleDetailsSection(s, "tv")}</div></main>${footer()}`;
  preserveTitleHeadingPosition(previousHeadingTop);
  titlePageSharedBindings("tv", s); bindSeriesTitlePage(s);
}
function showTrailer() { if (!state.trailer?.key) return; app.insertAdjacentHTML("beforeend", `<div class="modal trailer-modal"><section class="trailer-card"><button class="modal-close" data-close>×</button><iframe src="https://www.youtube-nocookie.com/embed/${encodeURIComponent(state.trailer.key)}?autoplay=1&rel=0" title="${escapeHTML(state.trailer.name || "Trailer")}" allow="autoplay; fullscreen; picture-in-picture" allowfullscreen></iframe></section></div>`); document.querySelector(".trailer-modal [data-close]").onclick = () => document.querySelector(".trailer-modal")?.remove(); }
function savedStart(item) { const key=watchKey(item);if(!key)return 0;try { const saved = JSON.parse(localStorage.getItem(key) || "{}"), time = Math.floor(Number(saved.currentTime) || 0), duration = Number(saved.duration) || 0; return time >= 5 && (!duration || time < duration - 5) ? time : 0; } catch { return 0; } }
function timeLabel(seconds) { const minutes = Math.floor(seconds / 60), remainder = String(seconds % 60).padStart(2, "0"); return `${minutes}:${remainder}`; }
function resumeAction(item, attribute) { const seconds = savedStart(item); return seconds ? `<button class="secondary resume-action" ${attribute}><b>↻</b> Resume from ${timeLabel(seconds)}</button>` : ""; }
async function playSeriesEpisode(season, episode, resume = false) { if (Number(state.selectedSeason) !== Number(season)) { state.selectedSeason = Number(season); await loadEpisodes(); } playEpisode(Number(episode), resume); }
function playEpisode(number, resume = false) { if (!activeProfileId()) { state.route="profiles"; render(); return; } const episode = (state.episodes.episodes || []).find(x => x.episode_number === number) || {}, key = { type:"tv", id:state.series.id, season:state.selectedSeason, episode:number }, previous = state.player; state.pendingEpisodeCompletion = isDirectNextEpisode(previous, key) && playbackProgressPercent(savedProgress(previous)) >= PREVIOUS_EPISODE_WATCHED_PERCENT ? { ...previous } : null; state.player = { ...key, title:episode.name || titleOf(state.series), overview:episode.overview || state.series.overview, posterPath:state.series.poster_path || episode.still_path, genreIds:(state.series.genres || []).map(genre => genre.id), startAt:resume ? savedStart(key) : 0 }; lastPlayerProgress = null; state.route = "player"; partyHostTitleChanged(); render(); scrollToTop(); }
function playerURL(item, progress = 0) {
  const provider = selectedPlayerProvider();
  const autoplayNext = currentPreferences().autoplayNext === true;
  const season = item.season || 1, episode = item.episode || 1, start = Math.max(0, Math.floor(progress) || 0);
  if (provider === "vidfast") {
    const base = item.type === "movie" ? `movie/${item.id}` : `tv/${item.id}/${season}/${episode}`;
    return `https://vidfast.vc/${base}?autoPlay=true&autoNext=${autoplayNext}&nextButton=true&theme=b20710&hideServerControls=false${start ? `&startAt=${start}` : ""}`;
  }
  // CineSrc's own auto-next also fires from its intro/outro segment data and
  // can advance at the start of an episode. SEVEN only follows explicit
  // CineSrc controls; the provider is never allowed to auto-advance.
  const params = new URLSearchParams({ autoplay:"true", autonext:"false", autoskip:"false", color:"#b20710" });
  if (item.type === "tv") { params.set("s", String(season)); params.set("e", String(episode)); }
  if (start) { params.set("t", String(start)); params.set("continueprompt", "false"); }
  return `https://cinesrc.st/embed/${item.type === "movie" ? `movie/${item.id}` : `tv/${item.id}`}?${params}`;
}
function nextPlayerEpisode(item) { if (item.type !== "tv" || Number(state.series?.id) !== Number(item.id) || Number(state.selectedSeason) !== Number(item.season)) return null; return (state.episodes?.episodes || []).filter(episode => Number(episode.episode_number) > Number(item.episode)).sort((a, b) => Number(a.episode_number) - Number(b.episode_number))[0] || null; }
const cineSrcPoll = { timer:null, currentTime:null, duration:null, requestEpoch:0 };
let playerEpisodeContextRequest = 0;
let lastPlayerProgress = null;
const PLAYBACK_SETTLE_MS = 1500;
const PLAYBACK_MIN_DURATION = 60;
const PLAYBACK_SAMPLE_GAP_MS = 2000;
const PLAYBACK_DURATION_RATIO = 0.15;
const PLAYBACK_DURATION_ABSOLUTE = 60;
let playbackEpoch = 0;
let playbackEpochState = null;
function playbackDurationMatches(value, baseline) {
  const difference = Math.abs(Number(value) - Number(baseline));
  return difference <= PLAYBACK_DURATION_ABSOLUTE || difference <= Number(baseline) * PLAYBACK_DURATION_RATIO;
}
function beginPlaybackEpoch(reason = "change") {
  const player = state.player;
  const contentKey = player ? watchKey(player) : null;
  playbackEpoch += 1;
  playbackEpochState = {
    epoch: playbackEpoch,
    contentKey,
    type: player?.type || null,
    id: player?.id || null,
    season: player?.season ?? null,
    episode: player?.episode ?? null,
    player: player ? { ...player } : null,
    startedAt: Date.now(),
    lastSample: null,
    streak: 0,
    baselineDuration: 0,
    pendingDuration: null,
    pendingCount: 0,
    endedEligible: false,
    reason
  };
  lastPlayerProgress = null;
  cineSrcPoll.currentTime = null;
  cineSrcPoll.duration = null;
  cineSrcPoll.requestEpoch = playbackEpoch;
  return playbackEpochState;
}
function capturePlaybackEpoch() {
  if (!playbackEpochState) {
    beginPlaybackEpoch("capture");
    playbackEpochState.startedAt = 0;
  }
  return playbackEpochState ? { ...playbackEpochState, player: playbackEpochState.player ? { ...playbackEpochState.player } : null } : null;
}
function stopPlayerProgressPolling() { clearInterval(cineSrcPoll.timer); cineSrcPoll.timer = null; cineSrcPoll.currentTime = null; cineSrcPoll.duration = null; }

function sendPlayerCommand(provider, command, value = null) {
  const frame = document.querySelector("iframe.player"), target = window.SEVENPlayerSecurity?.playerCommandFrame(provider);
  if (!frame?.contentWindow || !target) return false;
  const hasValue = value != null && Number.isFinite(Number(value));
  if (provider === "cinesrc") frame.contentWindow.postMessage({ type:"cinesrc:command", command, args:command === "seek" && hasValue ? [Number(value)] : [] }, target);
  else if (provider === "vidfast") frame.contentWindow.postMessage({ command, ...(hasValue ? { time:Number(value) } : {}) }, target);
  return true;
}
function startPlayerProgressPolling() {
  stopPlayerProgressPolling();
  if (selectedPlayerProvider() !== "cinesrc") return;
  // CineSrc's embed ships without the documented timeupdate postMessage events,
  // but it answers getCurrentTime/getDuration commands, so poll for real times.
  cineSrcPoll.timer = setInterval(() => { if (state.route === "player") pollCineSrcProgress(); else stopPlayerProgressPolling(); }, 3000);
  pollCineSrcProgress();
}
function pollCineSrcProgress() {
  const provider = selectedPlayerProvider();
  if (provider !== "cinesrc" || state.route !== "player" || !document.querySelector("iframe.player")) return;
  cineSrcPoll.requestEpoch = playbackEpoch;
  sendPlayerCommand(provider, "getCurrentTime");
  sendPlayerCommand(provider, "getDuration");
}
function handlePlayerResponse(data, snapshot = capturePlaybackEpoch()) {
  if (!snapshot || snapshot.epoch !== playbackEpoch || !playbackEpochState) return;
  if (Date.now() - playbackEpochState.startedAt < PLAYBACK_SETTLE_MS) { cineSrcPoll.currentTime = null; cineSrcPoll.duration = null; return; }
  if (data.command === "getCurrentTime") cineSrcPoll.currentTime = data.result;
  else if (data.command === "getDuration") cineSrcPoll.duration = data.result;
  else return;
  if (cineSrcPoll.currentTime != null && Number(cineSrcPoll.duration) > 0) {
    recordPlaybackEvent({ event:"timeupdate", currentTime:cineSrcPoll.currentTime, duration:cineSrcPoll.duration }, snapshot);
    cineSrcPoll.currentTime = null;
    cineSrcPoll.duration = null;
  }
}
function playerEpisodePanel(player) {
  if (player.type !== "tv") return "";
  if (Number(state.series?.id) !== Number(player.id) || Number(state.episodesSeriesId) !== Number(player.id) || Number(state.episodesSeason) !== Number(state.selectedSeason)) return `<section class="episode-section player-episodes player-episodes-loading" data-player-episode-panel><span class="brand">EPISODES</span><p>Loading Season ${state.selectedSeason}…</p></section>`;

  const seasons = (state.series.seasons || []).filter(season => season.season_number > 0);
  const rows = (state.episodes?.episodes || []).map(episode => {
    const item = { type:"tv", id:player.id, season:state.selectedSeason, episode:episode.episode_number };
    const watched = isWatched(item);
    const current = Number(state.selectedSeason) === Number(player.season) && Number(episode.episode_number) === Number(player.episode);
    const resume = savedStart(item), status = current ? "" : watched ? `<em class="episode-state is-watched">✓ Watched</em>` : resume ? `<em class="episode-state is-resume">Resume from ${timeLabel(resume)}</em>` : "";
    return `<article class="episode ${watched ? "is-watched" : ""} ${current ? "is-current" : ""}"><button class="episode-main" data-player-episode="${episode.episode_number}"><span class="player-episode-art"><img src="${episode.still_path ? TMDB_IMAGE + episode.still_path : STILL_FALLBACK}" alt=""><i aria-hidden="true">▶</i></span><span><b><em>${String(episode.episode_number).padStart(2, "0")}</em>${escapeHTML(episode.name)}${episode.vote_average ? `<i class="episode-score">★ ${Number(episode.vote_average).toFixed(1)}</i>` : ""}</b><small class="episode-description">${escapeHTML(episode.overview || "No description available.")}</small>${status}</span><strong class="episode-open" aria-hidden="true">▶</strong></button>${current ? '<span class="episode-current">Now playing</span>' : ""}</article>`;
  }).join("");

  const seasonPicker = `<nav class="season-rail" aria-label="Choose season">${seasons.map(season => `<button type="button" data-player-season="${season.season_number}" aria-current="${Number(season.season_number) === Number(state.selectedSeason) ? "true" : "false"}"><span>Season</span><b>${season.season_number}</b></button>`).join("")}</nav>`;
  return `<section class="episode-section player-episodes" data-player-episode-panel><div class="rail-title"><h2>Episodes</h2><span>${Number(state.selectedSeason) === Number(player.season) ? `Watching Season ${player.season}` : `Season ${state.selectedSeason}`}</span></div>${seasonPicker}<div class="player-episodes-list">${rows || '<p class="episode-empty">No episodes are available for this season.</p>'}</div></section>`;
}
function bindPlayerEpisodes(player) {
  document.querySelectorAll("[data-player-season]").forEach(button => button.addEventListener("click", async () => {
    state.selectedSeason = Number(button.dataset.playerSeason);
    await loadEpisodes();
    document.querySelector("[data-player-episode-panel]")?.replaceWith(document.createRange().createContextualFragment(playerEpisodePanel(player)));
    bindPlayerEpisodes(player);
  }));
  document.querySelectorAll("[data-player-episode]").forEach(button => button.onclick = () => playEpisode(Number(button.dataset.playerEpisode), false));
}
function openMobileSearch() {
  if (state.route !== "msearch") state.mSearchReturn = state.route;
  state.route = "msearch";
  state.mSearch ||= { query: state.search || "", results: state.searchResults || [], trending: state.catalog["Trending now"]?.slice(0, 12) || null };
  if (state.searchView?.query) state.mSearch.query = state.searchView.query;
  if (!state.mSearch.trending) api("trending/all/week").then(payload => { state.mSearch.trending = results(payload).slice(0, 12); if (state.route === "msearch" && (state.mSearch.query || "").trim().length < 2) renderMSearch(); }).catch(() => { state.mSearch.trending = []; });
  render();
  setTimeout(() => document.querySelector("#msearch-input")?.focus(), 80);
}
function renderMSearch() {
  const view = state.mSearch || { query:"", results:[], trending:null };
  app.innerHTML = `${header()}<div class="msearch-page"><div class="msearch-bar"><button class="msearch-back" data-msearch-back aria-label="${t("Back")}">‹</button><div class="msearch-input-wrap"><span class="msearch-magnifier" aria-hidden="true">⌕</span><input id="msearch-input" type="search" placeholder="Titles, actors, directors" value="${escapeHTML(view.query || "")}" autocomplete="off" enterkeyhint="search" maxlength="160"><button class="msearch-clear" data-msearch-clear ${view.query ? "" : "hidden"} aria-label="Clear">×</button></div></div><div id="msearch-body"></div></div>`;
  bindCommon();
  const body = document.querySelector("#msearch-body"), input = document.querySelector("#msearch-input"), clearButton = document.querySelector("[data-msearch-clear]");
  const viewport = window.visualViewport;
  const alignViewport = () => {
    const page = document.querySelector(".msearch-page");
    if (!page) { viewport?.removeEventListener("resize", alignViewport); viewport?.removeEventListener("scroll", alignViewport); return; }
    const top = `${viewport?.offsetTop || 0}px`, height = `${viewport?.height || window.innerHeight}px`;
    if (page.style.top !== top || page.style.height !== height) { page.style.top = top; page.style.height = height; }
  };
  viewport?.addEventListener("resize", alignViewport);
  viewport?.addEventListener("scroll", alignViewport);
  alignViewport();
  lockPageScroll("msearch");
  const renderIdle = () => {
    const trending = view.trending?.filter(contentAllowed);
    body.innerHTML = `<h2 class="msearch-title">${t("Top searches")}</h2><div class="msearch-top">${!trending ? Array.from({ length: 8 }, () => `<div class="msearch-top-item"><div class="skeleton" style="aspect-ratio:16/9"></div></div>`).join("") : trending.length ? trending.map((item, index) => `<button class="msearch-top-item" data-open="${item.type}:${item.id}"><img src="${item.backdrop_path ? TMDB_IMAGE + item.backdrop_path : posterOf(item)}" alt="" loading="lazy"><b>${index + 1}</b><span>${escapeHTML(titleOf(item))}</span></button>`).join("") : `<p class="msearch-empty">Nothing to show yet.</p>`}</div>`;
    bindCommon();
  };
  if ((view.query || "").trim().length >= 2) {
    if (!state.searchView || state.searchView.query !== view.query.trim()) { state.searchView = createSearchView(view.query); void loadSearchView(state.searchView); }
    paintSearchResults();
  } else renderIdle();
  clearButton.onclick = () => { clearTimeout(timer); searchRequest++; input.value = ""; view.query = ""; view.results = []; state.search = ""; state.searchView = null; clearButton.hidden = true; renderIdle(); input.focus(); };
  document.querySelector("[data-msearch-back]").onclick = () => navigateBackInApp(() => { state.route = state.mSearchReturn || "home"; state.mSearchReturn = null; render(); });
  let timer;
  input.oninput = () => {
    view.query = input.value;
    state.search = input.value;
    state.searchView = null;
    searchRequest++;
    clearButton.hidden = !input.value;
    clearTimeout(timer);
    timer = setTimeout(async () => {
      const query = input.value.trim();
      if (query.length < 2) { view.results = []; renderIdle(); return; }
      if (state.route !== "msearch" || !input.isConnected) return;
      state.searchView = createSearchView(query);
      void addRecentSearch(query);
      await loadSearchView(state.searchView);
    }, 300);
  };
}
async function openTrailers() {
  state.route = "trailers";
  state.trailerFeed = { loading: true };
  render();
  try {
    const trending = results(await api("trending/all/week")).filter(item => item.overview).slice(0, 12);
    const withVideos = await Promise.all(trending.map(async item => {
      try {
        const data = await api(`${item.type}/${item.id}/videos`);
        const videos = (data.results || []).filter(video => video.site === "YouTube");
        const video = videos.find(video => video.type === "Trailer") || videos.find(video => video.type === "Teaser") || videos[0];
        return video ? { ...item, key: video.key } : null;
      } catch { return null; }
    }));
    state.trailerFeed = { items: withVideos.filter(Boolean).slice(0, 8) };
  } catch (error) { state.trailerFeed = { items: [], error: error.message }; }
  if (state.route === "trailers") render();
}
function renderTrailers() {
  const feed = state.trailerFeed || { loading: true };
  const slides = feed.loading ? Array.from({ length: 4 }, () => `<div class="trailer-slide"><div class="trailer-skeleton skeleton"></div></div>`).join("") : feed.error && !feed.items.length ? `<div class="trailer-slide"><p class="trailer-error">${escapeHTML(feed.error)}</p></div>` : feed.items.filter(contentAllowed).map(item => `
    <div class="trailer-slide">
      ${item.key ? `<iframe class="trailer-frame" src="https://www.youtube-nocookie.com/embed/${item.key}?autoplay=1&mute=1&controls=0&modestbranding=1&rel=0&loop=1&playlist=${item.key}" allow="autoplay; encrypted-media" loading="lazy" title="${escapeHTML(titleOf(item))} trailer"></iframe>` : `<div class="trailer-skeleton skeleton"></div>`}
      <div class="trailer-shade" aria-hidden="true"></div>
      <div class="trailer-info"><span class="brand">${item.type === "tv" ? "SERIES" : "MOVIE"} · ${yearOf(item) || "NEW"}</span><h2>${escapeHTML(titleOf(item))}</h2><p>${escapeHTML(item.overview || "")}</p><div class="trailer-actions"><button class="primary" data-open="${item.type}:${item.id}">${t("Watch now")}</button><button class="ghost" data-trailer-next>${t("Next trailer")}</button></div></div>
    </div>`).join("");
  app.innerHTML = `<div class="trailer-feed"><button class="trailer-close" data-trailer-close aria-label="Close trailers">×</button>${slides}</div>`;
  bindCommon();
  document.querySelector("[data-trailer-close]").onclick = () => navigateBackInApp(() => { state.route = "home"; scrollToTop(); render(); });
  document.querySelectorAll("[data-trailer-next]").forEach(button => button.onclick = () => { const next = button.closest(".trailer-slide")?.nextElementSibling; next?.scrollIntoView({ behavior: "smooth" }); });
}
async function ensurePlayerContext(player) {
  if (player.type !== "tv" || Number(state.series?.id) === Number(player.id) || state.playerContextKey) return;
  const contextKey = String(player.id), request = ++playerEpisodeContextRequest;
  state.playerContextKey = contextKey;
  try { await refreshPlayerEpisodeContext(Number(player.id), Number(player.season) || 1, request); }
  catch { /* The player remains available even if episode metadata cannot load. */ }
  finally { if (state.playerContextKey === contextKey) state.playerContextKey = null; }
}
async function refreshPlayerEpisodeContext(id, season, request = ++playerEpisodeContextRequest) {
  let series = Number(state.series?.id) === Number(id) ? state.series : normalize(await api(`tv/${id}`, { append_to_response:"credits,keywords,videos" }), "tv");
  if (request !== playerEpisodeContextRequest || state.route !== "player" || Number(state.player?.id) !== Number(id)) return;
  const activeSeason = Number(state.player.season) || Number(season) || 1;
  const episodes = Number(state.episodesSeriesId) === Number(id) && Number(state.episodesSeason) === activeSeason && state.episodes ? state.episodes : await api(`tv/${id}/season/${activeSeason}`);
  if (request !== playerEpisodeContextRequest || state.route !== "player" || Number(state.player?.id) !== Number(id) || Number(state.player?.season) !== activeSeason) return;
  state.series = series;
  state.selectedSeason = activeSeason;
  state.episodes = episodes;
  state.episodesSeriesId = Number(id);
  state.episodesSeason = activeSeason;
  syncPlayerEpisodeDisplay();
}
function syncPlayerEpisodeDisplay() {
  const player = state.player;
  if (!player || player.type !== "tv") return;
  const episode = Number(state.episodesSeriesId) === Number(player.id) && Number(state.episodesSeason) === Number(player.season) ? (state.episodes?.episodes || []).find(item => Number(item.episode_number) === Number(player.episode)) : null;
  if (episode) {
    player.title = episode.name || `Episode ${player.episode}`;
    player.overview = episode.overview || state.series?.overview || "";
    player.posterPath = state.series?.poster_path || episode.still_path || player.posterPath || null;
  }
  const label = document.querySelector("[data-player-episode-label]"), title = document.querySelector("[data-now-playing-title]");
  if (label) label.textContent = playerMeta(player);
  if (title) title.textContent = player.title || `Episode ${player.episode}`;
  const panel = document.querySelector("[data-player-episode-panel]");
  if (panel && Number(state.series?.id) === Number(player.id)) {
    panel.replaceWith(document.createRange().createContextualFragment(playerEpisodePanel(player)));
    bindPlayerEpisodes(player);
  }
}
function playerMeta(player) {
  if (!player) return "";
  if (player.type === "tv") return [Number(state.series?.id) === Number(player.id) ? state.series?.name : "", `Season ${player.season}`, `Episode ${player.episode}`].filter(Boolean).join(" · ");
  const year = Number(state.movie?.id) === Number(player.id) ? String(state.movie.release_date || "").slice(0, 4) : "";
  return [year, "Movie"].filter(Boolean).join(" · ");
}
async function followingNativeEpisode(player) {
  const id = Number(player.id), currentSeason = Number(player.season), currentEpisode = Number(player.episode);
  let series = Number(state.series?.id) === id ? state.series : null;
  if (!series) series = normalize(await api(`tv/${id}`, { append_to_response:"credits,keywords,videos" }), "tv");
  const seasons = (series.seasons || []).map(item => Number(item.season_number)).filter(number => number > currentSeason).sort((a, b) => a - b);
  const currentEpisodes = Number(state.episodesSeriesId) === id && Number(state.episodesSeason) === currentSeason && state.episodes ? state.episodes : await api(`tv/${id}/season/${currentSeason}`);
  const next = (currentEpisodes.episodes || []).find(item => Number(item.episode_number) > currentEpisode);
  if (next) return { season:currentSeason, episode:Number(next.episode_number) };
  for (const season of seasons) {
    const payload = await api(`tv/${id}/season/${season}`), first = (payload.episodes || []).find(item => Number(item.episode_number) > 0);
    if (first) return { season, episode:Number(first.episode_number) };
  }
  return null;
}
async function syncNativePlayerEpisode(change) {
  const previous = state.player;
  if (!previous || previous.type !== "tv") return;
  if (change.showId != null && Number(change.showId) !== Number(previous.id)) return;
  let target = change;
  if (change.next) target = await followingNativeEpisode(previous);
  if (state.route !== "player" || state.player !== previous) return;
  if (!target || !Number.isInteger(Number(target.season)) || !Number.isInteger(Number(target.episode))) return;
  const season = Number(target.season), episode = Number(target.episode);
  if (season < 0 || episode < 1 || (season === Number(previous.season) && episode === Number(previous.episode))) return;
  const oldEpisode = { ...previous };
  state.pendingEpisodeCompletion = isDirectNextEpisode(oldEpisode, { ...previous, season, episode }) && playbackProgressPercent(savedProgress(oldEpisode)) >= PREVIOUS_EPISODE_WATCHED_PERCENT ? oldEpisode : null;
  state.player = { ...previous, season, episode, title:`Episode ${episode}`, startAt:0 };
  beginPlaybackEpoch("native-episode");
  state.selectedSeason = season;
  partyHostTitleChanged();
  syncPlayerEpisodeDisplay();
  if (Number(state.episodesSeriesId) === Number(previous.id) && Number(state.episodesSeason) === season && Number(state.series?.id) === Number(previous.id)) return;
  const request = ++playerEpisodeContextRequest;
  try { await refreshPlayerEpisodeContext(Number(previous.id), season, request); }
  catch { /* Keep the counter in sync even if episode metadata is temporarily unavailable. */ }
}
function startupSoundEnabled() { try { return localStorage.getItem(window.SplashSpec?.soundStorageKey || "seven.startup.sound") !== "false"; } catch { return true; } }
function launchIntroEnabled() { try { const cached=JSON.parse(localStorage.getItem(ACCOUNT_KEY)||"null"),storedSession=JSON.parse(localStorage.getItem(SESSION_KEY)||"null"),storedOwner=localStorage.getItem(ACCOUNT_OWNER_KEY),owner=storedSession?.user?.id||storedOwner||"guest",expectedOwner=storedSession?.user?.id||"guest",choice=localStorage.getItem(`${ACTIVE_PROFILE_CHOICE_PREFIX}${owner}`),profile=owner===expectedOwner?cached?.profiles?.find(item=>item.id===choice):null,enabled=profile?.preferences?.introEnabled??cached?.preferences?.introEnabled;return enabled!==false; } catch { return true; } }
function dismissIntro() {
  clearTimeout(state.introSafetyTimer);
  state.introSafetyTimer = null;
  clearTimeout(state.introScreenFadeTimer);
  state.introScreenFadeTimer = null;
  state.introHandle?.destroy();
  state.introHandle = null;
  const appScreen = document.getElementById("app");
  if (appScreen) {
    appScreen.removeAttribute("inert");
    appScreen.removeAttribute("aria-hidden");
    appScreen.style.removeProperty("transition");
    appScreen.style.removeProperty("opacity");
    appScreen.style.removeProperty("transform");
    appScreen.style.removeProperty("pointer-events");
  }
  document.querySelector(".profile-gate")?.classList.replace("profile-gate-pending", "profile-gate-ready");
  appScreen?.focus?.({ preventScroll:true });
}
function maybeFinishIntro(skip = false) {
  if (!state.startupReady || !state.introAnimationComplete || state.introExitStarted) return;
  if (!state.introHandle) return;
  state.introExitStarted = true;
  clearTimeout(state.introSafetyTimer);
  state.introHandle.exit({ skip:skip || state.introSkipRequested });
}
function beginSplashExit(phases) {
  const appScreen = document.getElementById("app");
  if (!appScreen) return;
  appScreen.style.opacity = "0";
  appScreen.style.transform = "scale(1.02)";
  appScreen.style.pointerEvents = "none";
  appScreen.style.transition = "none";
  void appScreen.offsetWidth;
  clearTimeout(state.introScreenFadeTimer);
  state.introScreenFadeTimer = setTimeout(() => {
    state.introScreenFadeTimer = null;
    if (!appScreen.isConnected) return;
    appScreen.removeAttribute("inert");
    appScreen.removeAttribute("aria-hidden");
    appScreen.style.pointerEvents = "";
    appScreen.style.transition = `opacity ${phases.screenFadeWallMs}ms ${phases.screenEasing}, transform ${phases.screenFadeWallMs}ms ${phases.screenEasing}`;
    requestAnimationFrame(() => {
      appScreen.style.opacity = "1";
      appScreen.style.transform = "scale(1)";
    });
  }, phases.screenDelayWallMs);
}
function renderLaunchIntro(override = null) {
  const bootstrap = override ? null : window.SEVENSplashBootstrap;
  const options = override || bootstrap?.options || window.SEVENSplash?.resolveLaunchOptions({ enabled: launchIntroEnabled() });
  if (!options || !window.SEVENSplash) {
    state.introAnimationComplete = true;
    return;
  }
  if (options.debug) state.startupReady = true;
  state.introSkipRequested = false;
  state.introExitStarted = false;
  state.introAnimationComplete = false;
  const appScreen = document.getElementById("app");
  if (appScreen) {
    appScreen.setAttribute("inert", "");
    appScreen.setAttribute("aria-hidden", "true");
    appScreen.style.opacity = "0";
    appScreen.style.transform = "scale(1.02)";
    appScreen.style.pointerEvents = "none";
    appScreen.style.transition = "none";
  }
  const callbacks = {
    onEntryComplete() {
      state.introAnimationComplete = true;
      maybeFinishIntro();
    },
    onSkip() {
      state.introSkipRequested = true;
      state.introAnimationComplete = true;
      clearTimeout(state.introSafetyTimer);
      markStartupReady();
      maybeFinishIntro(true);
    },
    onExitStart: beginSplashExit,
    onExitComplete: dismissIntro,
  };
  if (bootstrap?.handle && !options.debug) {
    state.introHandle = bootstrap.handle;
    state.introAnimationComplete = bootstrap.entryComplete;
    bootstrap.attach(callbacks);
  } else {
    state.introHandle = window.SEVENSplash.createOverlay(options, callbacks);
    document.body.appendChild(state.introHandle.element);
    state.introHandle.start();
  }
  if (!options.debug) {
    state.introSafetyTimer = setTimeout(() => {
      state.introAnimationComplete = true;
      state.introHandle?.finish();
      markStartupReady();
      maybeFinishIntro();
    }, window.SplashSpec.readyTimeout);
  }
  if (!document.querySelector(".splash-debug")) {
    window.SEVENSplash.mountDebugControls(({ version, scale, sliceStaggerMs, sliceDurationMs, glintStartMs, glintDurationMs }) => {
      dismissIntro();
      state.startupReady = true;
      renderLaunchIntro({ version, scale, sliceStaggerMs, sliceDurationMs, glintStartMs, glintDurationMs, reducedMotion: window.SEVENSplash.reducedMotionRequested(), debug: true });
    });
  }
}
function screenTimeState(profile = currentProfile()) {
  if (!profile?.kids || !profile.screenTime?.enabled) return null;
  const today = new Date().toISOString().slice(0, 10), st = profile.screenTime;
  if (st.date !== today) { st.date = today; st.used = 0; st.bonus = 0; }
  return st;
}
function screenTimeExceeded(st) { return (st.used || 0) >= st.minutes + (st.bonus || 0); }
function screenTimeMinutesLeft(st) { return Math.max(0, st.minutes + (st.bonus || 0) - (st.used || 0)); }
function syncScreenTimeBlock(profile, st) {
  const existing = document.querySelector(".screen-time-block");
  if (st && screenTimeExceeded(st)) { if (!existing) showScreenTimeBlock(profile, st); }
  else existing?.remove();
}
function tickScreenTime() {
  const profile = currentProfile(), st = screenTimeState(profile);
  if (!st || state.route === "profiles" || document.visibilityState !== "visible") return syncScreenTimeBlock(profile, st);
  if (!screenTimeExceeded(st)) {
    st.used = (st.used || 0) + 1;
    localStorage.setItem(ACCOUNT_KEY, JSON.stringify(state.account));
    if (st.used % 5 === 0 && state.session) void saveAccount();
  }
  syncScreenTimeBlock(profile, st);
}
async function verifyParentCodeInput(code) {
  if (!code) return false;
  if (state.account.parentPinHash) return (await profileSecret(code)) === state.account.parentPinHash;
  try { const data = await localAPI("/api/account/parent-access", { method:"POST", headers:{ "Content-Type":"application/json", ...authorizedHeaders() }, body:JSON.stringify({ code }) }); return data.verified === true; } catch { return false; }
}
function extendScreenTime(profile, minutes) {
  const st = screenTimeState(profile);
  if (!st) return;
  st.bonus = (st.bonus || 0) + minutes;
  localStorage.setItem(ACCOUNT_KEY, JSON.stringify(state.account));
  void saveAccount();
  document.querySelector(".screen-time-block")?.remove();
}
function showScreenTimeBlock(profile, st) {
  const overlay = document.createElement("div");
  overlay.className = "screen-time-block";
  const extendButtons = `<div class="screen-time-actions"><button type="button" data-extend-time="30">${t("+30 min")}</button><button type="button" data-extend-time="60">${t("+1 hour")}</button><button type="button" data-extend-time="1440" class="screen-time-off">${t("Off for today")}</button></div>`;
  overlay.innerHTML = `<div class="screen-time-card"><svg class="screen-time-lock" viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="10.5" width="14" height="10" rx="2" fill="currentColor"/><path d="M8 10.5V7a4 4 0 0 1 8 0v3.5" fill="none" stroke="currentColor" stroke-width="2.2"/></svg><span class="brand">${t("SCREEN TIME")}</span><h2>${t("Time's up for today")}</h2><p>${escapeHTML(profile.name || "This profile")} has used all ${st.minutes} minutes of screen time. See you tomorrow!</p>${parentAccessConfigured() ? `<label class="screen-time-code">${t("Parent access code")}<input type="password" inputmode="numeric" maxlength="8" placeholder="Code" autocomplete="off"></label><p class="screen-time-error" hidden></p><div class="screen-time-actions"><button type="button" class="screen-time-unlock">${t("Unlock options")}</button></div>` : extendButtons}</div>`;
  overlay.addEventListener("click", event => event.stopPropagation());
  document.body.appendChild(overlay);
  const codeInput = overlay.querySelector(".screen-time-code input"), errorEl = overlay.querySelector(".screen-time-error"), unlockButton = overlay.querySelector(".screen-time-unlock");
  unlockButton?.addEventListener("click", async () => {
    if (!unlockButton.dataset.verified) {
      if (!await verifyParentCodeInput(codeInput.value)) { errorEl.hidden = false; errorEl.textContent = "That code is not correct."; return; }
      errorEl.hidden = true;
      unlockButton.dataset.verified = "1";
      unlockButton.closest(".screen-time-actions").outerHTML = extendButtons;
      bindExtendButtons(overlay, profile);
      codeInput.closest(".screen-time-code")?.remove();
      return;
    }
  });
  bindExtendButtons(overlay, profile);
}
function bindExtendButtons(overlay, profile) {
  overlay.querySelectorAll("[data-extend-time]").forEach(button => button.onclick = () => extendScreenTime(profile, Number(button.dataset.extendTime)));
}
const party = { code:null, role:null, socket:null, topic:null, ref:1, members:{}, hostClientId:null, hostKey:"", hostPosition:0, hostEvent:"", hostPlaying:true, hostProvider:null, guestTime:0, guestPlaying:true, lastHostTime:0, provider:null, following:false, followingKey:"", didInitialSync:false, outOfSync:false, localCommand:null, pendingControl:null, chat:[], heartbeat:null, error:"", pollError:"", sendError:"" };
function partyCode() { const alphabet = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"; let code = ""; for (let index = 0; index < 6; index++) code += alphabet[Math.floor(Math.random() * alphabet.length)]; return code; }
async function partyConnect(code, role) {
  await localAPI(`/api/party?code=${encodeURIComponent(code)}&limit=1`);
  party.code = code; party.role = role; party.error = ""; party.pollError = ""; party.sendError = ""; party.cursor = new Date(Date.now() - 4000).toISOString(); party.clientId ||= Math.random().toString(36).slice(2, 10);
  if (!party.pollTimer) party.pollTimer = setInterval(partyPoll, 2000);
  if (!party.hostTimer) party.hostTimer = setInterval(() => {
    if (party.role === "host") partyBroadcastState();
    Object.keys(party.members).forEach(name => { if (Date.now() - party.members[name].at > 45000) delete party.members[name]; });
    renderPartyPanel();
  }, 4000);
  void partyPoll();
}
async function partyPoll() {
  if (!party.code || party.pollingBusy) return;
  party.pollingBusy = true;
  try {
    const rows = await localAPI(`/api/party?code=${encodeURIComponent(party.code)}&since=${encodeURIComponent(party.cursor)}`);
    if (party.pollError) { party.pollError = ""; renderPartyPanel(); }
    for (const row of Array.isArray(rows) ? rows : []) {
      const data = row.payload;
      if (row.created_at > party.cursor) party.cursor = row.created_at;
      if (!data || data.sender === party.clientId) continue;
      partyReceive(data);
    }
  } catch {
    if (!party.pollError) { party.pollError = "Party connection interrupted. Reconnecting…"; renderPartyPanel(); }
  } finally { party.pollingBusy = false; }
}
async function partySend(data) {
  if (!party.code) return false;
  data = { ...data, sender: party.clientId };
  try {
    await localAPI("/api/party", { method:"POST", headers:{ "Content-Type":"application/json" }, body:JSON.stringify({ code:party.code, payload:data }) });
    if (party.sendError) { party.sendError = ""; renderPartyPanel(); }
    return true;
  } catch {
    party.sendError = "Could not send a party update. Check the connection and try again.";
    renderPartyPanel();
    return false;
  }
}
function partyTouchMember(name, color) { if (name) party.members[name] = { color:color || "#e50914", at:Date.now() }; }
function partyPlayerKey(player = state.player) { return player ? `${player.type}:${player.id}:${player.season || 0}:${player.episode || 0}` : ""; }
function partyCanControl(provider = selectedPlayerProvider()) { return provider === "cinesrc" || provider === "vidfast"; }
function partyNeedsHostFollow(hostKey, currentKey, following, followingKey) { return Boolean(hostKey && hostKey !== currentKey && (!following || followingKey !== hostKey)); }
function partyHostTitleChanged() {
  if (party.role !== "host" || !party.code) return;
  party.lastHostTime = 0;
  party.hostPlaying = true;
  party.hostEvent = "title";
  partyBroadcastState();
}
function partyPositionAt(position, playing, sentAt) {
  const base = Math.max(0, Number(position) || 0), elapsed = playing && sentAt != null && Number.isFinite(Number(sentAt)) ? Math.max(0, Math.min(15, (Date.now() - Number(sentAt)) / 1000)) : 0;
  return Math.floor(base + elapsed);
}
function partyBroadcastState() {
  const p = state.player;
  if (!p || party.role !== "host") return;
  partySend({ kind:"state", key:partyPlayerKey(p), position:Math.floor(party.lastHostTime || 0), playing:party.hostPlaying !== false, provider:selectedPlayerProvider(), sentAt:Date.now(), event:party.hostEvent, name:currentProfile()?.name || "Host", color:currentProfile()?.color });
}
function partySendHostControl(action, position = party.lastHostTime, playing = action === "play") {
  if (party.role !== "host" || !party.code || !partyCanControl()) return;
  const time = Math.max(0, Math.floor(Number(position) || 0));
  party.lastHostTime = time;
  party.hostPlaying = Boolean(playing);
  party.hostEvent = action;
  partySend({ kind:"control", key:partyPlayerKey(), action, position:time, playing:party.hostPlaying, provider:selectedPlayerProvider(), sentAt:Date.now() });
  partyBroadcastState();
  renderPartyPanel();
}
function partyApplyRemoteControl(action, position, playing = null) {
  const provider = selectedPlayerProvider();
  if (!partyCanControl(provider)) return false;
  const frame = document.querySelector("iframe.player");
  const time = Math.max(0, Math.floor(Number(position) || 0));
  if (!frame || frame.dataset.partyPlayerReady !== "true") {
    party.pendingControl = { action, position:time, playing };
    return true;
  }
  party.pendingControl = null;
  if (["seek", "sync", "play", "pause"].includes(action)) sendPlayerCommand(provider, "seek", time);
  if (action === "play" || action === "pause" || action === "sync") {
    const shouldPlay = action === "play" ? true : action === "pause" ? false : playing !== false;
    sendPlayerCommand(provider, shouldPlay ? "play" : "pause");
    party.guestPlaying = shouldPlay;
  } else if (playing != null) {
    sendPlayerCommand(provider, playing ? "play" : "pause");
    party.guestPlaying = Boolean(playing);
  }
  party.guestTime = time;
  return true;
}
function partyHostPlayback(action) {
  if (party.role !== "host" || !partyCanControl()) return;
  const time = Math.max(0, Math.floor(Number(party.lastHostTime) || 0));
  party.localCommand = { action, at:Date.now() };
  sendPlayerCommand(selectedPlayerProvider(), action);
  partySendHostControl(action, time, action === "play");
}
function partyPlayerControl(control) {
  const action = control.action, time = control.time == null
    ? Math.max(0, Math.floor(party.role === "host" ? Number(party.lastHostTime) || 0 : Number(party.guestTime) || 0))
    : Math.max(0, Math.floor(control.time));
  if (party.role === "host") {
    const playing = action === "play" ? true : action === "pause" ? false : party.hostPlaying !== false;
    party.lastHostTime = time;
    party.hostPlaying = playing;
    party.hostEvent = control.event || action;
    const local = party.localCommand;
    if (local && local.action === action && Date.now() - local.at < 1800) party.localCommand = null;
    else partySendHostControl(action, time, playing);
  } else if (party.role === "guest") {
    party.guestTime = time;
    party.guestPlaying = action === "play" ? true : action === "pause" ? false : party.guestPlaying;
  }
}
function partyReceive(data) {
  if (data.kind === "hello" && party.role === "host") { partyTouchMember(data.name, data.color); partyBroadcastState(); renderPartyPanel(); return; }
  if (data.kind === "join") {
    if (party.role === "guest" && data.role === "host" && !party.hostClientId) party.hostClientId = data.sender;
    partyTouchMember(data.name, data.color);
    renderPartyPanel();
    return;
  }
  if (data.kind === "state" && party.role === "guest") {
    if (!party.hostClientId) party.hostClientId = data.sender;
    if (party.hostClientId !== data.sender) return;
    const previousPlaying = party.hostPlaying;
    party.hostKey = data.key || ""; party.hostPlaying = data.playing !== false; party.hostProvider = PLAYER_PROVIDERS.includes(data.provider) ? data.provider : null; if (!party.hostProvider) party.provider = null;
    party.hostPosition = partyPositionAt(data.position, party.hostPlaying, data.sentAt);
    partyTouchMember(data.name, data.color);
    const currentKey = partyPlayerKey();
    if (data.key && data.key !== currentKey) {
      party.outOfSync = false;
      if (partyNeedsHostFollow(data.key, currentKey, party.following, party.followingKey)) {
        party.followingKey = data.key;
        party.syncPosition = party.hostPosition;
        void partyFollowHost();
      }
      renderPartyPanel();
      return;
    }
    if (!party.following && data.key === currentKey) { party.following = true; party.followingKey = data.key; }
    const providerChanged = party.following && party.hostProvider && party.provider !== party.hostProvider;
    if (providerChanged) {
      party.provider = party.hostProvider;
      party.syncPosition = party.hostPosition;
      render();
      return;
    }
    const drift = Math.abs(party.guestTime - party.hostPosition);
    if (!party.didInitialSync) {
      party.didInitialSync = true;
      if (party.following) partyApplyRemoteControl("sync", party.hostPosition, party.hostPlaying);
    } else if (party.following && previousPlaying !== party.hostPlaying && party.guestPlaying !== party.hostPlaying) {
      partyApplyRemoteControl(party.hostPlaying ? "play" : "pause", party.hostPosition, party.hostPlaying);
    } else if (party.following && drift > 12) {
      partyApplyRemoteControl("sync", party.hostPosition, party.hostPlaying);
    }
    party.outOfSync = false;
    renderPartyPanel();
    return;
  }
  if (data.kind === "control" && party.role === "guest") {
    if (!party.hostClientId || data.sender !== party.hostClientId) return;
    party.hostKey = data.key || party.hostKey;
    party.hostPlaying = data.playing !== false;
    party.hostProvider = PLAYER_PROVIDERS.includes(data.provider) ? data.provider : null; if (!party.hostProvider) party.provider = null;
    party.hostPosition = partyPositionAt(data.position, party.hostPlaying, data.sentAt);
    if (party.following && party.hostKey !== partyPlayerKey()) {
      if (party.followingKey !== party.hostKey) { party.followingKey = party.hostKey; party.syncPosition = party.hostPosition; void partyFollowHost(); }
      return;
    }
    if (party.following) partyApplyRemoteControl(data.action, party.hostPosition, party.hostPlaying);
    renderPartyPanel();
    return;
  }
  if (data.kind === "chat") { party.chat.push({ name:String(data.name || "Guest").slice(0, 24), color:data.color || "#e50914", text:String(data.text || "").slice(0, 300) }); party.chat = party.chat.slice(-50); partyTouchMember(data.name, data.color); renderPartyPanel(); return; }
}
async function partyStart() {
  try {
    const code = partyCode();
    await partyConnect(code, "host");
    partySend({ kind:"join", role:"host", name:currentProfile()?.name || "Host", color:currentProfile()?.color });
    partyBroadcastState();
    const url = partyInviteURL(code);
    history.replaceState(history.state, "", url);
    renderPartyPanel();
  } catch (error) { party.error = error.message; renderPartyPanel(); }
}
function partyInviteURL(code) {
  const url = new URL("./", window.location.href);
  url.searchParams.set("watch", code);
  if (state.player) url.searchParams.set("title", state.player.type === "tv" ? `tv:${state.player.id}:${state.player.season}:${state.player.episode}` : `movie:${state.player.id}`);
  return url;
}
async function partyJoin(code) {
  try {
    await partyConnect(code, "guest");
    partySend({ kind:"hello", name:currentProfile()?.name || "Guest", color:currentProfile()?.color });
    renderPartyPanel();
  } catch (error) { party.error = error.message; renderPartyPanel(); }
}
function partyLeave() {
  try { party.socket?.close(); } catch {}
  clearInterval(party.pollTimer);
  clearInterval(party.hostTimer);
  party.pollTimer = null; party.hostTimer = null;
  party.code = null; party.role = null; party.socket = null; party.members = {}; party.chat = []; party.hostClientId = null; party.didInitialSync = false; party.outOfSync = false; party.following = false; party.followingKey = ""; party.hostKey = ""; party.hostPosition = 0; party.hostPlaying = true; party.hostProvider = null; party.provider = null; party.guestTime = 0; party.guestPlaying = true; party.lastHostTime = 0; party.localCommand = null; party.pendingControl = null; party.cursor = null; party.error = ""; party.pollError = ""; party.sendError = "";
  const url = new URL(location.href);
  url.searchParams.delete("watch");
  history.replaceState(history.state, "", url);
}
async function partyFollowHost() {
  const [type, id, season, episode] = (party.hostKey || "").split(":");
  if (!type || !id) return;
  party.following = true;
  party.followingKey = party.hostKey;
  party.provider = party.hostProvider || party.provider;
  party.syncPosition = party.hostPosition;
  party.didInitialSync = true;
  if (type === "movie") {
    await openItem("movie", id);
    if (state.route === "movie" && Number(state.movie?.id) === Number(id)) playMovieNow(state.movie, false);
    return;
  }
  await openItem("tv", id);
  if (state.route === "series" && state.series && Number(state.series.id) === Number(id)) {
    state.selectedSeason = Number(season) || 1;
    await loadEpisodes();
    if (state.route === "series" && Number(state.series?.id) === Number(id)) playEpisode(Number(episode) || 1, false);
  }
}
function partySyncToHost() {
  if (!state.player) return;
  party.syncPosition = party.hostPosition;
  party.outOfSync = false;
  if (!partyApplyRemoteControl("sync", party.hostPosition, party.hostPlaying)) render();
}
function ensurePartyPanel() {
  let panel = document.querySelector(".party-panel");
  if (!party.code && !party.error) { panel?.remove(); return null; }
  if (!panel && state.route === "player") {
    document.querySelector(".now")?.insertAdjacentHTML("afterend", `<section class="party-panel"></section>`);
    panel = document.querySelector(".party-panel");
  }
  return panel;
}
function renderPartyPanel() {
  if (party.code) document.querySelector("[data-party-start]")?.remove();
  const panel = ensurePartyPanel();
  if (!panel) return;
  if (!party.code) { if (party.error) panel.innerHTML = `<div class="party-head"><span class="brand">WATCH PARTY</span></div><p class="party-status">${escapeHTML(party.error)}</p>`; return; }
  const members = Object.entries(party.members);
  const currentKey = partyPlayerKey();
  const differentTitle = party.role === "guest" && party.hostKey && party.hostKey !== currentKey;
  const followingDifferentTitle = differentTitle && party.following && party.followingKey === party.hostKey;
  const inviteURL = partyInviteURL(party.code).href;
  const leaderControls = party.role === "host" ? partyCanControl() ? `<div class="party-leader-controls"><span>Leader controls</span><div><button type="button" data-party-playback="${party.hostPlaying ? "pause" : "play"}">${party.hostPlaying ? "Pause for everyone" : "Resume for everyone"}</button><button type="button" data-party-sync-all>Sync everyone</button></div></div>` : `<p class="party-control-note">Switch to CineSrc or VidFast to control playback for everyone.</p>` : "";
  const status = party.role === "host" ? "Share the invite link — friends join in one tap." : party.hostPlaying ? "You're watching in sync with the host." : "The host paused playback.";
  const partyError = party.sendError || party.pollError || party.error;
  const unsupportedHostProvider = party.role === "guest" && party.hostProvider && !partyCanControl(party.hostProvider);
  const stateContent = partyError
    ? `<p class="party-status" role="status">${escapeHTML(partyError)}</p>`
    : followingDifferentTitle
      ? `<p class="party-status" role="status">Joining the host's playback…</p>`
      : unsupportedHostProvider
        ? `<p class="party-control-note" role="status">Ask the host to switch to CineSrc or VidFast for synced playback controls.</p>`
      : differentTitle
        ? `<button class="party-sync primary" data-party-follow>Play along with the host</button>`
    : party.role === "guest" && party.outOfSync
      ? `<button class="party-sync primary" data-party-sync>Sync with host</button>`
      : `<p class="party-status" role="status">${escapeHTML(status)}</p>`;
  if (!panel.querySelector("[data-party-chat]")) {
    panel.innerHTML = `
      <div class="party-head"><span class="brand" data-party-heading></span><button class="party-leave" data-party-leave>Leave</button></div>
      <div class="party-code-row"><code class="party-code"></code><button class="party-copy" data-party-copy>Copy invite link</button></div>
      <div class="party-members"><b data-party-member-count></b><span data-party-member-names></span></div>
      <div data-party-state></div><div data-party-leader-controls></div>
      <div class="party-chat-log" data-party-log></div>
      <form class="party-chat-form" data-party-chat><input type="text" maxlength="240" placeholder="Say something…" autocomplete="off"><button type="submit">Send</button></form>`;
    panel.querySelector("[data-party-leave]").onclick = () => { partyLeave(); render(); };
    panel.querySelector("[data-party-chat]").onsubmit = event => {
      event.preventDefault();
      const input = event.currentTarget.querySelector("input"), text = input.value.trim();
      if (!text) return;
      const message = { kind:"chat", name:currentProfile()?.name || "Guest", color:currentProfile()?.color || "#e50914", text };
      party.chat.push({ name:message.name, color:message.color, text:message.text }); party.chat = party.chat.slice(-50);
      partySend(message);
      input.value = "";
      renderPartyPanel();
    };
  }
  panel.querySelector("[data-party-heading]").textContent = `WATCH PARTY${party.role === "host" ? " · YOU'RE HOSTING" : ""}`;
  panel.querySelector(".party-code").textContent = party.code;
  panel.querySelector("[data-party-copy]").onclick = async event => { try { await navigator.clipboard.writeText(inviteURL); event.currentTarget.textContent = "Link copied!"; } catch { event.currentTarget.textContent = inviteURL; } };
  panel.querySelector("[data-party-member-count]").textContent = `${members.length + 1} ${members.length ? "people" : "person"} here`;
  panel.querySelector("[data-party-member-names]").textContent = ["You", ...members.map(([name]) => name)].slice(0, 6).join(", ");
  panel.querySelector("[data-party-state]").innerHTML = stateContent;
  panel.querySelector("[data-party-leader-controls]").innerHTML = leaderControls;
  panel.querySelector("[data-party-follow]")?.addEventListener("click", partyFollowHost);
  panel.querySelector("[data-party-sync]")?.addEventListener("click", partySyncToHost);
  panel.querySelector("[data-party-playback]")?.addEventListener("click", event => partyHostPlayback(event.currentTarget.dataset.partyPlayback));
  panel.querySelector("[data-party-sync-all]")?.addEventListener("click", () => partySendHostControl("sync", party.lastHostTime, party.hostPlaying));
  const log = panel.querySelector("[data-party-log]");
  const wasAtBottom = log.scrollHeight - log.scrollTop - log.clientHeight < 24;
  log.innerHTML = party.chat.length ? party.chat.map(message => `<p><b style="color:${escapeHTML(message.color)}">${escapeHTML(message.name)}</b> ${escapeHTML(message.text)}</p>`).join("") : `<p class="party-chat-empty">Say hi to your party.</p>`;
  if (wasAtBottom || party.chat.length === 0) log.scrollTop = log.scrollHeight;
}
function showPartyModal() {
  document.querySelector(".modal")?.remove();
  app.insertAdjacentHTML("beforeend", `<div class="modal party-modal"><section class="auth-card"><button class="modal-close" type="button" data-party-modal-close>×</button><span class="brand">WATCH PARTY</span><h2>Watch together</h2><p>Start a party and share the code — or join a friend's with theirs.</p><button class="primary auth-submit" type="button" data-party-start-modal>Start a party</button><div class="party-join-row"><input type="text" maxlength="6" placeholder="CODE" aria-label="Party code" autocomplete="off" spellcheck="false"><button class="secondary" type="button" data-party-join-modal>Join</button></div><p class="form-error" data-party-modal-error hidden></p></section></div>`);
  document.querySelector("[data-party-modal-close]").onclick = () => document.querySelector(".party-modal")?.remove();
  document.querySelector(".party-modal").addEventListener("click", event => { if (event.target.classList.contains("party-modal")) document.querySelector(".party-modal")?.remove(); });
  document.querySelector("[data-party-start-modal]").onclick = async () => { document.querySelector(".party-modal")?.remove(); await partyStart(); };
  const join = async () => {
    const input = document.querySelector(".party-join-row input"), error = document.querySelector("[data-party-modal-error]"), code = input.value.trim().toUpperCase();
    if (!/^[A-Z0-9]{4,8}$/.test(code)) { error.hidden = false; error.textContent = "Enter the 6-character party code."; return; }
    document.querySelector(".party-modal")?.remove();
    await partyJoin(code);
  };
  document.querySelector("[data-party-join-modal]").onclick = join;
  document.querySelector(".party-join-row input").onkeydown = event => { if (event.key === "Enter") { event.preventDefault(); join(); } };
}
function providerMenuHTML() {
  const labels = PLAYER_PROVIDER_LABELS, current = selectedPlayerProvider();
  return `<div class="provider-menu"><button class="provider-toggle" data-provider-menu aria-label="Video source: ${labels[current] || "CineSrc 4K"}"><span class="watch-visually-hidden">Video source</span><span aria-hidden="true">${labels[current] || "CineSrc 4K"}</span><svg class="watch-provider-chevron" viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg></button><div class="provider-list" data-provider-list hidden>${PLAYER_PROVIDERS.map(provider => `<button class="provider-option ${provider === current ? "active" : ""}" data-provider-select="${provider}">${labels[provider]}${provider === current ? " ✓" : ""}</button>`).join("")}</div></div>`;}
function renderPlayer() {
  if (!contentAllowed(state.player, {directSearch:true})) return renderRestrictedTitle(state.player);
  beginPlaybackEpoch("player-render");
  const p = state.player, saved = JSON.parse(localStorage.getItem(watchKey(p)) || "{}"), meta = playerMeta(p), startAt = party.code ? Math.max(0, Number(party.syncPosition) || 0) : Math.max(0, Number(p.startAt) || 0), playbackNote = startAt ? (party.code ? `Playing with your party from ${timeLabel(startAt)}` : `Resuming from ${timeLabel(startAt)}`) : savedStart(p) ? `Resume is available from ${timeLabel(savedStart(p))}` : escapeHTML(p.overview || "Playback progress is saved on this device.");
  const media = `<iframe class="player" src="${playerURL(p, startAt)}" title="Video player: ${escapeHTML(p.title || (p.type === "tv" ? `Episode ${p.episode}` : "Movie"))}" allow="autoplay; encrypted-media; fullscreen; picture-in-picture" referrerpolicy="strict-origin-when-cross-origin" allowfullscreen webkitallowfullscreen mozallowfullscreen></iframe>`;
  const partyControl = party.code ? "" : `<button class="party-quick tonal" type="button" data-party-modal aria-label="Watch party" title="Watch party"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="8" cy="8.1" r="2.25"/><path d="M3.9 17.9c.45-3.03 1.92-4.62 4.1-4.62s3.65 1.59 4.1 4.62"/><circle cx="15.9" cy="9.3" r="1.7"/><path d="M14.2 14.3c.6-.58 1.18-.87 1.78-.87 1.6 0 2.72 1.22 3.08 3.46"/><path class="party-play" d="m16.8 5.2 3.35 1.95-3.35 1.95z"/></svg><span>Watch party</span></button>`;
  app.innerHTML = `${header()}<main class="watch-page"><button class="back text-button watch-back" data-back type="button"><span aria-hidden="true">‹</span> Back</button><section class="player-stage watch-player-stage"><div class="player-frame">${media}</div></section><section class="now watch-title-block"><div class="player-stage-bar now-heading watch-title-row"><div class="watch-title-copy"><h1 data-now-playing-title>${escapeHTML(p.title)}</h1><p class="player-stage-context watch-meta" data-player-episode-label>${escapeHTML(meta)}</p></div><div class="player-stage-actions watch-actions">${partyControl}${providerMenuHTML()}</div></div><div class="progress player-saved-progress"><i id="bar" style="width:${saved.progress || 0}%"></i></div><p id="time" class="player-saved-time">${playbackNote}</p></section>${party.code || state.pendingWatch ? `<section class="party-panel"></section>` : ""}${playerEpisodePanel(p)}</main>${footer()}`;
  bindCommon(); bindPlayerEpisodes(p); bindPlayerControlLift(); ensurePlayerContext(p); startPlayerProgressPolling();
  if (state.pendingWatch && !party.code) { const code = state.pendingWatch; state.pendingWatch = null; partyJoin(code); }
  document.querySelector("[data-party-modal]")?.addEventListener("click", showPartyModal);
  document.querySelector("[data-provider-menu]")?.addEventListener("click", event => { event.stopPropagation(); const list = document.querySelector("[data-provider-list]"); if (list) list.hidden = !list.hidden; });
  document.querySelectorAll("[data-provider-select]").forEach(option => option.onclick = async () => { p.providerOverride = option.dataset.providerSelect; updateCurrentPreferences({ playerProvider: option.dataset.providerSelect }); await saveAccount(); if (party.code && party.role === "host") { party.hostProvider = option.dataset.providerSelect; party.syncPosition = party.lastHostTime; partyBroadcastState(); } render(); });
  document.querySelector("iframe.player")?.addEventListener("load", event => {
    const frame = event.currentTarget;
    frame.dataset.partyPlayerReady = "true";
    if (party.role !== "guest" || !party.following) return;
    setTimeout(() => {
      if (document.querySelector("iframe.player") !== frame) return;
      const pending = party.pendingControl;
      partyApplyRemoteControl(pending?.action || "sync", pending?.position ?? party.hostPosition, pending?.playing ?? party.hostPlaying);
    }, 700);
  });
  renderPartyPanel();
  document.querySelector("[data-back]").onclick = () => navigateBackInApp(() => { state.route = p.type === "tv" ? "series" : "home"; render(); });
}
function simplifiedTitleQuery(query) {
  const simplified = query.trim().replace(/\b(new|latest|series|tv\s+show|show|movie|film|gameplay|trailer|official)\b/gi, " ").replace(/\s+/g, " ").trim();
  return simplified.length >= 2 && simplified.toLowerCase() !== query.trim().toLowerCase() ? simplified : null;
}
function searchResults(payload) {
  const titles = (payload.results || []).filter(item => item.media_type !== "person");
  return titles.filter(item => contentAllowed(item, { directSearch:true })).map(item => normalize(item));
}
async function findTitles(query) {
  const view = createSearchView(query);
  await window.SEVENSearch.load(view, api, item => contentAllowed(item, { directSearch:true }));
  if (view.error) throw new Error(view.error);
  return view.items;
}
async function search(query) {
  searchRequest++; state.search = query.trim(); state.searchFilter = "all";
  if (state.search.length < 2) { state.searchResults = []; state.searchView = null; state.route = "home"; render(); return; }
  void addRecentSearch(state.search); state.searchView = createSearchView(state.search); state.route = "search";
  render(); await loadSearchView(state.searchView);
}
function hideSearchSuggestions(input) { const menu = input?.closest(".search")?.querySelector(".search-suggestions"); if (menu) { menu.hidden = true; menu.innerHTML = ""; } }
function showRecentSearches(input) {
  const menu = input?.closest(".search")?.querySelector(".search-suggestions");
  if (!menu) return;
  const list = recentSearches();
  if (!list.length) return hideSearchSuggestions(input);
  menu.innerHTML = `<div class="search-recent-header"><span>RECENT SEARCHES</span><button type="button" class="search-recent-clear-all" data-clear-recent-searches>Clear</button></div><div class="search-recent-list">${list.slice(0, 3).map(query => `<div class="search-recent-item"><button type="button" class="search-recent-query" data-search-recent="${escapeHTML(query)}"><svg class="search-recent-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 7v5l3 3M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z"/></svg><span>${escapeHTML(query)}</span></button><button type="button" class="search-recent-remove" data-remove-recent-search="${escapeHTML(query)}" aria-label="Remove ${escapeHTML(query)}">×</button></div>`).join("")}</div>`;
  menu.hidden = false;
  menu.querySelectorAll("[data-search-recent]").forEach(button => { button.onmousedown = event => event.preventDefault(); button.onclick = () => { const query = button.dataset.searchRecent; if (input) input.value = query; hideSearchSuggestions(input); search(query); }; });
  menu.querySelectorAll("[data-remove-recent-search]").forEach(button => { button.onmousedown = event => event.preventDefault(); button.onclick = async () => { await removeRecentSearch(button.dataset.removeRecentSearch); if (input && input.value.trim().length < 2) showRecentSearches(input); }; });
  menu.querySelector("[data-clear-recent-searches]")?.addEventListener("click", async event => { event.preventDefault(); await clearRecentSearches(); hideSearchSuggestions(input); });
}
function showSearchSuggestions(input, query, items) { const menu = input.closest(".search")?.querySelector(".search-suggestions"); if (!menu) return; const picks = items.filter(item => contentAllowed(item,{directSearch:true})).slice(0, 5); menu.innerHTML = picks.length ? `${picks.map(item => `<button class="search-suggestion" data-search-result="${item.type}:${item.id}"><img src="${posterOf(item)}" alt=""><span><b>${escapeHTML(titleOf(item))}</b><small>${yearOf(item) || "New"} · ${item.type === "tv" ? "Series" : "Movie"}</small></span></button>`).join("")}<button class="search-all" data-search-all>See all results for “${escapeHTML(query)}” <b>›</b></button>` : `<p class="search-empty">No quick matches yet.</p>`; menu.hidden = false; menu.querySelectorAll("[data-search-result]").forEach(button => button.onclick = () => { void addRecentSearch(query.trim()); const [type, id] = button.dataset.searchResult.split(":"); openItem(type, id); }); menu.querySelector("[data-search-all]")?.addEventListener("click", () => { hideSearchSuggestions(input); void search(query); }); }
async function suggestSearch(input) { const query = input.value.trim(), request = ++searchRequest; state.search = input.value; if (query.length < 2) return showRecentSearches(input); try { const found = await findTitles(query); if (request !== searchRequest || input.value.trim() !== query) return; state.searchResults = found; showSearchSuggestions(input, query, found); } catch { if (request === searchRequest) hideSearchSuggestions(input); } }
function createSearchView(query) {
  return window.SEVENSearch.create(query, Object.values(state.catalog).flat().filter(item => contentAllowed(item, { directSearch:true })));
}
function searchToolbar(view) {
  const filters = view.filters, year = new Date().getFullYear();
  const select = (key, label, options) => '<label><span>' + label + '</span><select data-search-option="' + key + '">' + options.map(([value, title]) => '<option value="' + escapeHTML(value) + '"' + (filters[key] === value ? ' selected' : '') + '>' + escapeHTML(title) + '</option>').join('') + '</select></label>';
  const years = [...new Set([filters.year, ...Array.from({ length:80 }, (_, i) => String(year + 1 - i))].filter(Boolean))].sort((a,b) => Number(b)-Number(a));
  const languages = [["","Any language"],["en","English"],["ar","Arabic"],["fr","French"],["es","Spanish"],["de","German"],["hi","Hindi"],["ko","Korean"],["ja","Japanese"],["zh","Chinese"],["tr","Turkish"],["it","Italian"],["pt","Portuguese"]];
  if (filters.language && !languages.some(([code]) => code === filters.language)) languages.push([filters.language, filters.language.toUpperCase()]);
  return '<div class="smart-search-toolbar">' +
    select("type", "Type", [["all","Movies & series"],["movie","Movies"],["tv","Series"]]) +
    select("scope", "Search by", [["all","Titles & people"],["titles","Title"],["actor","Actor"],["director","Director"]]) +
    '<button class="search-filter-toggle" type="button" data-search-expand aria-expanded="' + !!view.expanded + '">Filters' + (["genre","year","language"].some(key => filters[key]) ? ' · On' : '') + '</button>' +
    '<div class="smart-search-extra' + (view.expanded ? ' expanded' : '') + '">' +
    select("genre","Genre",[["","Any genre"],...COLLECTION_GENRES]) +
    select("year","Year",[["","Any year"],...years.map(value => [value,value])]) +
    select("language","Original language",languages) + '</div>' +
    (Object.entries(filters).some(([key,value]) => value !== window.SEVENSearch.defaults[key]) || view.person ? '<button type="button" class="search-reset" data-search-reset>Clear filters</button>' : '') + '</div>';
}
function searchPanel(view, mobile) {
  if (!view) return "";
  const items = view.items.filter(item => contentAllowed(item,{directSearch:true})), people = view.people;
  const context = view.person ? (window.SEVENSearch.roleFor(view) === "director" ? "Directed by " : "With ") + view.person.name : "";
  return searchToolbar(view) +
    (view.suggestion ? '<p class="search-note">Did you mean <button type="button" class="search-spelling" data-search-correction>' + escapeHTML(view.suggestion) + '</button>?</p>' : "") +
    (view.correction ? '<p class="search-note">Showing results for <b>' + escapeHTML(view.correction) + '</b></p>' : "") +
    (people.length ? '<div class="search-people" aria-label="Matching actors and directors">' + people.map(person => '<button type="button" data-search-person="' + Number(person.id) + '" aria-pressed="' + (view.person?.id === person.id) + '">' + escapeHTML(person.name) + '<small>' + (person.known_for_department === "Directing" ? "Director" : "Actor") + '</small></button>').join("") + '</div>' : "") +
    (context ? '<h3 class="search-context">' + escapeHTML(context) + '</h3>' : "") +
    '<div class="search-feedback" role="status" aria-live="polite">' + (view.loading ? "Searching…" : view.error ? "Couldn’t load search results." : items.length ? items.length + " titles" : view.exhausted ? "No matches. Try another name or clear your filters." : "No matches yet. More results may match your filters.") + '</div>' +
    (view.loading && !items.length ? '<div class="msearch-grid search-skeletons">' + Array.from({length:6}, () => '<div class="msearch-skeleton skeleton"></div>').join("") + '</div>' : mobile ? '<div class="msearch-grid">' + items.map(mobileSearchCard).join("") + '</div>' : '<div class="result-grid search-result-grid">' + items.map(item => card(item)).join("") + '</div>') +
    (view.error || !view.exhausted ? '<div class="search-more"><button type="button" data-search-more' + (view.loading ? ' disabled' : '') + '>' + (view.loading ? "Searching…" : view.error ? "Try again" : items.length ? "Show more" : "Keep looking") + '</button></div>' : "");
}
function paintSearchResults() {
  if (!["search","msearch"].includes(state.route)) return;
  const slot = document.querySelector(state.route === "msearch" ? "#msearch-body" : "#search-body");
  if (!slot) return;
  const focusKey = slot.contains(document.activeElement) ? document.activeElement.dataset.searchOption : "";
  slot.innerHTML = searchPanel(state.searchView, state.route === "msearch");
  bindCommon(); bindSearchOptions(slot);
  if (focusKey) slot.querySelector('[data-search-option="' + focusKey + '"]')?.focus({ preventScroll:true });
}
async function loadSearchView(view, more = false) {
  const profile = activeProfileId(), isCurrent = () => state.searchView === view && activeProfileId() === profile && ["search","msearch"].includes(state.route);
  const promise = window.SEVENSearch.load(view, api, item => contentAllowed(item, { directSearch:true }), isCurrent, more);
  paintSearchResults(); await promise;
  if (!isCurrent()) return;
  state.searchResults = view.items;
  if (state.mSearch) state.mSearch.results = view.items;
  paintSearchResults();
}
function bindSearchOptions(slot) {
  slot.querySelector("[data-search-correction]")?.addEventListener("click", () => {
    const query = state.searchView.suggestion;
    if (state.route === "msearch") {
      state.mSearch.query = query; state.search = query; state.searchView = createSearchView(query);
      const input = document.querySelector("#msearch-input"); if (input) input.value = query;
      void loadSearchView(state.searchView);
    } else void search(query);
  });
  const change = (filters, person) => { state.searchView = window.SEVENSearch.configure(state.searchView, filters, person); void loadSearchView(state.searchView); };
  slot.querySelectorAll("[data-search-option]").forEach(select => select.onchange = () => change({ [select.dataset.searchOption]:select.value }));
  slot.querySelectorAll("[data-search-person]").forEach(button => button.onclick = () => {
    const person = state.searchView.people.find(entry => Number(entry.id) === Number(button.dataset.searchPerson));
    if (person) change({ scope:["actor","director"].includes(state.searchView.filters.scope) ? state.searchView.filters.scope : person.known_for_department === "Directing" ? "director" : "actor" }, person);
  });
  slot.querySelector("[data-search-reset]")?.addEventListener("click", () => change(window.SEVENSearch.defaults, null));
  slot.querySelector("[data-search-more]")?.addEventListener("click", () => void loadSearchView(state.searchView, !state.searchView.error));
  slot.querySelector("[data-search-expand]")?.addEventListener("click", event => {
    const expanded = state.searchView.expanded = !state.searchView.expanded;
    slot.querySelector(".smart-search-extra")?.classList.toggle("expanded", expanded);
    event.currentTarget.setAttribute("aria-expanded", String(expanded));
  });
}
function renderSearch() {
  state.searchView ||= createSearchView(state.search || "");
  app.innerHTML = header() + '<section class="search-page"><h2>Search</h2><p class="search-query">' + escapeHTML(state.searchView.query) + '</p><div id="search-body">' + searchPanel(state.searchView, false) + '</div></section>' + footer();
  bindCommon(); bindSearchOptions(document.querySelector("#search-body"));
}
const GENRES = { 12:"Adventure", 16:"Animation", 18:"Drama", 28:"Action", 35:"Comedy", 53:"Thriller", 80:"Crime", 99:"Documentary", 10749:"Romance", 878:"Science fiction", 9648:"Mystery", 10751:"Family", 10759:"Action & adventure", 10765:"Sci-fi & fantasy" };
function forYouSignature() {
  const preferences=currentPreferences();
  return JSON.stringify([activeProfileId(),currentProfile()?.kids,restrictedTitles(),["favoriteGenres","contentMix","maturity","familySafe","blockScary","moviesEnabled","seriesEnabled"].map(key=>preferences[key]),likedTitles(),hiddenTitles(),historyEntries().map(item=>[item.type,item.id,item.season,item.episode,item.currentTime,item.duration,item.watched,item.genreIds,item.lastWatchedAt])]);
}
async function openForYou() {
  if (!activeProfileId()) { state.route = "profiles"; render(); return; }
  state.route = "for-you";
  const profileId = activeProfileId(), view = state.forYou = { loading:true, profileId, signature:forYouSignature(), rails:{}, sources:{} };
  render();
  const preferences = currentPreferences(), ranking = window.SEVENRecommendations;
  const seeds = Object.values(state.catalog).flat();
  const model = ranking.build({ profileId, preferences, history:historyEntries(), liked:likedTitles(), hidden:hiddenTitles(), metadata:seeds });
  const movieGenre = ranking.topGenres(model,"movie").join("|"), seriesGenre = ranking.topGenres(model,"tv").join("|");
  const showMovies = preferences.contentMix !== "series" && preferences.moviesEnabled !== false, showSeries = preferences.contentMix !== "movies" && preferences.seriesEnabled !== false, familySafe = useFamilyCatalog();
  const today = new Date(model.now).toISOString().slice(0,10), recentFrom = String(new Date(model.now).getFullYear()-1) + "-01-01";
  const movieParams = { ...(movieGenre ? { with_genres:movieGenre } : {}), sort_by:"popularity.desc", "primary_release_date.lte":today };
  const seriesParams = { ...(seriesGenre ? { with_genres:seriesGenre } : {}), sort_by:"popularity.desc", "first_air_date.lte":today };
  if (familySafe) {
    movieParams.certification_country = "US"; movieParams["certification.lte"] = currentProfile()?.kids && profileMaturity() === "Kids" ? "PG" : "PG-13";
    // TMDB TV discover does not support certification filters; verified content_ratings enforce the limit.
  }
  const requests = [];
  const addSources = (type, params) => {
    const dateKey = type === "movie" ? "primary_release_date" : "first_air_date";
    requests.push({ path:"discover/"+type, type, params:{...params,page:1} },{ path:"discover/"+type, type, params:{...params,page:2} });
    const broad = {...params, "vote_count.gte":50}; delete broad.with_genres;
    requests.push({path:"discover/"+type,type,params:broad});
    requests.push({path:"discover/"+type,type,params:{...params,[dateKey+".gte"]:recentFrom,sort_by:dateKey+".desc"}});
    const anchor = model.anchors.find(item=>item.type===type && Number(item.id)>0);
    if (anchor) requests.push({path:type+"/"+Number(anchor.id)+"/recommendations",type,params:{page:1},anchor});
  };
  if (showMovies) addSources("movie",movieParams);
  if (showSeries) addSources("tv",seriesParams);
  const responses = await Promise.allSettled(requests.map(source=>api(source.path,source.params)));
  if (state.forYou !== view || activeProfileId() !== profileId) return;
  const pools = {movie:[],tv:[]};
  for(const item of seeds) if(pools[contentType(item)]) pools[contentType(item)].push(normalize(item));
  responses.forEach((response,index)=>{
    if(response.status!=="fulfilled")return;
    const source=requests[index],items=(response.value.results || []).map(item=>normalize(item,source.type));
    pools[source.type].push(...items);
    if(source.anchor) ranking.addRelated(model,source.anchor,items);
  });
  const addRails = type => {
    const name=type==="movie" ? "Movies for you" : "Series for you",freshName=type==="movie" ? "New movies" : "New series";
    const items=ranking.rank(pools[type],model,{allowed:contentAllowed});
    view.rails[name]=items;
    const excluded = new Set(items.slice(0,12).map(ranking.keyOf));
    view.rails[freshName]=ranking.rank(pools[type].filter(item=>String(item.release_date || item.first_air_date || "")>=recentFrom),model,{allowed:contentAllowed,exclude:excluded});
    // View all pages the same ranked snapshot rather than switching back to popularity.
    view.sources[name]=[];view.sources[freshName]=[];
  };
  if(showMovies)addRails("movie");
  if(showSeries)addRails("tv");
  view.genre=movieGenre || seriesGenre;
  view.reason=model.signals ? "Based on what you watch, rate, and choose." : "Popular and highly rated picks.";
  view.loading=false;
  if (!Object.values(view.rails).some(items=>items.length) && requests.length && responses.every(response=>response.status==="rejected")) view.error="Couldn’t load recommendations. Try again.";
  if (state.route==="for-you") render();
}
const CARDS_PER_VIEW = [{ min:0, count:3 }, { min:600, count:4 }, { min:900, count:5 }, { min:1200, count:6 }, { min:1600, count:7 }];
let collectionRailSequence = 0, collectionResizeBound = false;
function cardsPerView(width = window.innerWidth) { return CARDS_PER_VIEW.reduce((count, entry) => width >= entry.min ? entry.count : count, 3); }
function posterImageSizes() {
  const sizes = [...CARDS_PER_VIEW].slice(1).reverse().map(({ min, count }) => `(min-width: ${min}px) calc((min(100vw, 1480px) - clamp(18px, 3vw, 44px) - clamp(18px, 3vw, 44px) - ${(count - 1) * 12}px) / ${count})`);
  return `${sizes.join(", ")}, calc((100vw - 32px - 16px) / 3)`;
}
function homePosterImageSizes() {
  const sizes = [...CARDS_PER_VIEW].slice(1).reverse().map(({ min, count }) => `(min-width: ${min}px) calc((min(100vw, 1200px) - 48px - ${(count - 1) * 12}px) / ${count})`);
  return `${sizes.join(", ")}, (min-width: 600px) and (max-width: 650px) calc((100vw - 24px - 24px) / 4), calc((100vw - 24px - 16px) / 3)`;
}
function collectionPageHeader(title, count = "", actions = "") {
  return `<div class="collection-page-heading"><div class="collection-heading-copy"><h1>${escapeHTML(title)}</h1>${count ? `<span class="collection-title-count">${escapeHTML(count)}</span>` : ""}</div>${actions ? `<div class="collection-header-actions">${actions}</div>` : ""}</div>`;
}
function collectionEmptyState(title, detail, action = "") {
  return `<section class="collection-empty-state"><b>${escapeHTML(title)}</b><p>${escapeHTML(detail)}</p>${action}</section>`;
}
function posterGrid(items, variant = "watchlist") { return `<div class="collection-poster-grid">${items.map(item => posterCard(item, variant)).join("")}</div>`; }
function posterCard(item, variant = "watchlist", options = {}) {
  const type = contentType(item), id = Number(item.id), title = titleOf(item), year = yearOf(item), typeLabel = type === "tv" ? "Series" : "Movie", path = item.poster_path || item.posterPath || "", accessible = [title, year, typeLabel, ...(options.accessibleExtra || [])].filter(Boolean).join(", ");
  const imageBase = TMDB_IMAGE.replace(/\/w\d+$/, ""), imagePath = path ? (path.startsWith("/") ? path : `/${path}`) : "";
  const imageWidths = options.home ? [185,342,500] : [185,342,500,780], imageSizes = options.home ? homePosterImageSizes() : posterImageSizes();
  const image = path ? `<img src="${escapeHTML(imageBase)}/w342${escapeHTML(imagePath)}" srcset="${imageWidths.map(size => `${escapeHTML(imageBase)}/w${size}${escapeHTML(imagePath)} ${size}w`).join(", ")}" sizes="${imageSizes}" alt="" loading="lazy" decoding="async">` : `<span class="collection-poster-fallback">${escapeHTML(title)}</span>`;
  const score = Number(item.vote_average) > 0 ? ` · ★ ${Number(item.vote_average).toFixed(1)}` : "";
  const overlayMeta = options.overlayMeta || `${[year, typeLabel].filter(Boolean).join(" · ")}${score}`;
  const overlay = `<span class="collection-poster-overlay"><span class="collection-poster-play" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M8 5v14l11-7z"/></svg></span><span class="collection-poster-copy"><b>${escapeHTML(title)}</b><small>${escapeHTML(overlayMeta)}</small></span></span>`;
  const progress = options.progress !== undefined ? `<span class="home-poster-progress"${Number(options.progress) > 0 ? ` role="progressbar" aria-label="${escapeHTML(title)} viewing progress" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.min(100, Number(options.progress))}"` : ' aria-hidden="true"'}><span style="width:${Math.min(100, Number(options.progress) || 0)}%"></span></span>` : "";
  const caption = options.caption ? `<span class="home-continue-caption">${escapeHTML(options.caption)}</span>` : "";
  const openAttributes = options.continueKey ? `data-continue="${escapeHTML(options.continueKey)}"` : `data-open="${type}:${id}"`;
  let action = options.action || "";
  if (!action && options.watchlist !== false) {
    if (variant === "favourites") action = `<button type="button" class="collection-poster-remove" data-remove-list="${type}:${id}" aria-label="Remove ${escapeHTML(title)} from Favourites"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21s-8.2-4.8-9.7-10.2C1.1 6.5 3.6 3.5 7 3.5c2.1 0 3.8 1.1 5 3 1.2-1.9 2.9-3 5-3 3.4 0 5.9 3 4.7 7.3C20.2 16.2 12 21 12 21z"/></svg></button>`;
    else if (variant === "watchlist") action = `<button type="button" class="collection-poster-remove" data-watchlist-remove="${type}:${id}" aria-label="Remove ${escapeHTML(title)} from Watchlist"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3.75h12v17l-6-3.8-6 3.8z"/></svg></button>`;
    else action = watchlistAction(item, "card");
  }
  return `<article class="collection-poster-card${options.home ? " home-poster-card" : ""}"><button type="button" class="collection-poster-open" ${openAttributes} aria-label="${escapeHTML(accessible)}"><span class="collection-poster-frame">${image}${overlay}${progress}</span>${caption}</button>${action}</article>`;
}
function posterRail(name, items, key = `${state.route}:${name}`, options = {}) {
  const visible = items.filter(contentAllowed);
  if (!visible.length) return "";
  const displayName = name === "My List" ? "Favourites" : name, id = `collection-rail-${String(`${state.route}-${name}`).toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${++collectionRailSequence}`;
  if (options.viewAll !== false) { state.explorable ||= {}; state.explorable[key] = { name:displayName, items:visible, fromRoute:state.route, sources:collectionSources(name) }; }
  const displayItems = options.displayItems || visible;
  const disabled = displayItems.length <= cardsPerView(window.innerWidth) ? " disabled" : "", home = Boolean(options.home), rowClass = home ? " home-poster-rail" : "", viewAll = options.viewAll === false ? "" : `<button type="button" class="collection-view-all" data-explore="${escapeHTML(key)}">View all</button>`;
  const cards = displayItems.map(item => posterCard(item, "rail", { home, ...options.cardOptions?.(item) })).join("");
  return `<section class="collection-poster-rail${rowClass}"><div class="collection-rail-heading"><h2>${escapeHTML(t(displayName))}</h2>${viewAll}</div><button type="button" class="collection-rail-arrow collection-rail-prev" data-collection-scroll="${id}" data-direction="-1" data-rail-count="${displayItems.length}" aria-label="Previous ${escapeHTML(displayName)} titles"${disabled}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m14.5 5-7 7 7 7"/></svg></button><button type="button" class="collection-rail-arrow collection-rail-next" data-collection-scroll="${id}" data-direction="1" data-rail-count="${displayItems.length}" aria-label="Next ${escapeHTML(displayName)} titles"${disabled}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9.5 5 7 7-7 7"/></svg></button><div class="collection-poster-track${home ? " home-poster-track" : ""}" id="${id}" aria-label="${escapeHTML(displayName)}">${cards}</div></section>`;
}
function collectionSkeletonRail(options = {}) {
  const home = Boolean(options.home), skeletons = Array.from({ length:home ? cardsPerView() + 1 : 7 }, () => `<span class="collection-poster-skeleton"></span>`).join("");
  return `<section class="collection-poster-rail collection-loading-rail${home ? " home-poster-rail" : ""}" aria-busy="true"><div class="collection-rail-heading"><span class="collection-heading-skeleton"></span></div><div class="collection-poster-track${home ? " home-poster-track" : ""}">${skeletons}</div></section>`;
}
function updateCollectionSizing() {
  const count = cardsPerView(window.innerWidth);
  document.querySelectorAll(".collection-page").forEach(page => {
    const mobile = window.matchMedia("(max-width: 650px)").matches, gap = mobile ? 8 : 12;
    const pagePadding = mobile ? 32 : 0;
    page.style.setProperty("--cards-per-view", count);
    page.style.setProperty("--collection-card-width", `${(page.clientWidth - pagePadding - (count - 1) * gap) / count}px`);
  });
  document.querySelectorAll(".collection-rail-arrow[data-rail-count]").forEach(button => { button.disabled = Number(button.dataset.railCount) <= count; });
  document.querySelectorAll(".collection-chip-scroll").forEach(row => {
    row.dataset.leftFade = row.scrollLeft > 1 ? "true" : "false";
    row.dataset.rightFade = row.scrollLeft + row.clientWidth < row.scrollWidth - 1 ? "true" : "false";
  });
}
function bindCollectionPage() {
  updateCollectionSizing();
  if (!collectionResizeBound) { window.addEventListener("resize", updateCollectionSizing, { passive:true }); collectionResizeBound = true; }
  document.querySelectorAll(".collection-chip-scroll").forEach(row => row.addEventListener("scroll", updateCollectionSizing, { passive:true }));
  document.querySelectorAll("[data-collection-scroll]").forEach(button => button.onclick = () => {
    const track = document.getElementById(button.dataset.collectionScroll), direction = Number(button.dataset.direction) || 1;
    if (track) track.scrollBy({ left:direction * track.clientWidth * .82, behavior:"smooth" });
  });
}
let homeRailResizeBound = false;
function updateHomeRailSizing() {
  const library = document.querySelector(".home-library");
  if (!library) return;
  const count = cardsPerView(window.innerWidth), gap = window.matchMedia("(max-width: 650px)").matches ? 8 : 12;
  const width = Math.max(0, (library.clientWidth - gap * (count - 1)) / count);
  library.style.setProperty("--cards-per-view", count);
  library.style.setProperty("--collection-card-width", `${width}px`);
  library.style.setProperty("--collection-rail-gap", `${gap}px`);
  library.querySelectorAll(".collection-rail-arrow[data-rail-count]").forEach(button => { button.disabled = Number(button.dataset.railCount) <= count; });
}
function bindHomeRails(root = document) {
  updateHomeRailSizing();
  if (!homeRailResizeBound) { window.addEventListener("resize", updateHomeRailSizing, { passive:true }); homeRailResizeBound = true; }
  root.querySelectorAll(".home-poster-rail [data-collection-scroll]").forEach(button => button.onclick = () => {
    const track = document.getElementById(button.dataset.collectionScroll), direction = Number(button.dataset.direction) || 1;
    if (track) track.scrollBy({ left:direction * track.clientWidth * .82, behavior:window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  });
  root.querySelectorAll(".home-poster-track").forEach(track => track.addEventListener("keydown", event => {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    event.preventDefault();
    track.scrollBy({ left:(event.key === "ArrowLeft" ? -1 : 1) * Math.max(80, track.clientWidth * .82), behavior:window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  }));
}
function forYouRail(name, items) {
  const key = `for-you:${name}`, html = posterRail(name, items.slice(0, 12), key), collection = state.explorable?.[key];
  if (collection) collection.items = items.filter(contentAllowed);
  return html;
}
function renderForYou() {
  const view=state.forYou || {loading:true};
  if(view.profileId !== activeProfileId() || !view.loading && view.signature !== forYouSignature()) {void openForYou();return;}
  collectionRailSequence = 0;
  const rails = view.loading ? Array.from({ length:3 }, collectionSkeletonRail).join("") : view.error ? `<p class="collection-error" role="alert">${escapeHTML(view.error)} <button type="button" data-for-you-retry>Try again</button></p>` : Object.values(view.rails).some(items => items.length) ? Object.entries(view.rails).map(([name,items]) => forYouRail(name,items)).join("") : `<p class="collection-page-note">No titles match this profile’s current preferences.</p>`;
  app.innerHTML = `${header()}<main class="collection-page collection-for-you">${collectionPageHeader("For You")}${rails}</main>${footer()}`;
  bindCommon(); bindCollectionPage(); document.querySelector("[data-for-you-retry]")?.addEventListener("click",openForYou);
}
const MOVIE_FILTERS = [["All",null],["Action",28],["Adventure",12],["Animation",16],["Comedy",35],["Crime",80],["Drama",18],["Family",10751],["Horror",27],["Romance",10749],["Sci-Fi",878],["Thriller",53]];
const SERIES_FILTERS = [["All",null],["Action",10759],["Animation",16],["Comedy",35],["Crime",80],["Documentary",99],["Drama",18],["Mystery",9648],["Sci-Fi",10765]];
function discoverGenre(type, genre, sortBy) { const params = { with_genres:genre, sort_by:sortBy }; if (sortBy === "vote_average.desc") params["vote_count.gte"] = 100; return api(`discover/${type}`, params); }
const DEFAULT_CATALOG_FILTERS = { date:"any", score:"", sort:"popularity.desc", certificate:"" };
function collectionSources(name) {
  if (state.route === "for-you") return state.forYou?.sources?.[name] || [];
  const source = (path, type, params = {}) => ({ path, type, params });
  if (state.route === "catalog" && state.browse?.genre) {
    const type = state.browse.type, sort = name.startsWith("Top rated") ? "vote_average.desc" : name.startsWith("New") ? (type === "movie" ? "primary_release_date.desc" : "first_air_date.desc") : "popularity.desc";
    return [source(`discover/${type}`, type, { with_genres:state.browse.genre, sort_by:sort, ...(sort === "vote_average.desc" ? { "vote_count.gte":100 } : {}) })];
  }
  const today = profileGateDateKey();
  const sources = {
    "Trending now":[source("trending/all/week", null)],
    "New movies":[source("movie/now_playing", "movie")], "Now playing":[source("movie/now_playing", "movie")],
    "New series":[source("tv/on_the_air", "tv")], "On the air":[source("tv/on_the_air", "tv")],
    "Popular movies":[source("movie/popular", "movie")], "Popular series":[source("tv/popular", "tv")],
    "Top rated movies":[source("movie/top_rated", "movie")], "Top rated series":[source("tv/top_rated", "tv")],
    "Airing today":[source("tv/airing_today", "tv")],
    "Coming soon":state.route === "catalog" ? [source("movie/upcoming", "movie")] : [source("discover/movie", "movie", { "primary_release_date.gte":today, sort_by:"primary_release_date.asc" }), source("discover/tv", "tv", { "first_air_date.gte":today, sort_by:"first_air_date.asc" })],
    "All-time greats":[source("movie/top_rated", "movie"), source("tv/top_rated", "tv")],
    "Action & adventure":[source("discover/movie", "movie", { with_genres:"28", sort_by:"popularity.desc" }), source("discover/tv", "tv", { with_genres:"10759", sort_by:"popularity.desc" })],
    "Spooky picks":[source("discover/movie", "movie", { with_genres:"27", sort_by:"popularity.desc" })],
    "Holiday favorites":[source("discover/movie", "movie", { with_keywords:"1563", sort_by:"popularity.desc" })],
    "Date night picks":[source("discover/movie", "movie", { with_genres:"10749", sort_by:"popularity.desc" })],
    "Summer blockbusters":[source("discover/movie", "movie", { with_genres:"28", "primary_release_date.gte":`${new Date().getFullYear()}-06-01`, "primary_release_date.lte":`${new Date().getFullYear()}-08-31`, sort_by:"popularity.desc" })]
  };
  return sources[name] || [];
}
const COLLECTION_GENRES = [["28:10759","Action"],["12:10759","Adventure"],["16:16","Animation"],["35:35","Comedy"],["80:80","Crime"],["99:99","Documentary"],["18:18","Drama"],["10751:10751","Family"],["27:","Horror"],["9648:9648","Mystery"],["10749:","Romance"],["878:10765","Sci-Fi"],["53:","Thriller"]];
function titleBrowserToolbar(view, mixed = true) {
  const activeCount = [mixed && view.filters.type !== "all", view.filters.genre, view.filters.sort !== "default", view.filters.date !== "any", view.filters.score].filter(Boolean).length;
  return `<div class="collection-toolbar"><button type="button" class="filter-trigger" data-open-title-browser-filters aria-haspopup="dialog" aria-label="Open collection filters${activeCount ? `, ${activeCount} active` : ""}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h16M7 12h10m-7 6h4"/></svg>Filters${activeCount ? `<span class="filter-trigger-count">${activeCount}</span>` : ""}</button></div>`;
}
function showTitleBrowserFilters(view, route) {
  const mixed = route === "explore", fixedType = mixed ? view.filters.type : view.type;
  const options = (entries, value) => entries.map(([key, label]) => `<option value="${escapeHTML(key)}" ${String(value) === String(key) ? "selected" : ""}>${escapeHTML(label)}</option>`).join("");
  const genresFor = (type, selected = "") => {
    const genres = COLLECTION_GENRES.filter(([genre]) => type === "all" || window.SEVENCatalogBrowser.genreFor(genre, type));
    const selectedGenre = String(selected).includes(":") ? selected : (genres.find(([genre]) => window.SEVENCatalogBrowser.genreFor(genre, type) === String(selected))?.[0] || "");
    return options([["", "All genres"], ...genres], selectedGenre);
  };
  const sort = ["primary_release_date.desc", "first_air_date.desc"].includes(view.filters.sort) ? "newest" : view.filters.sort;
  const typeField = mixed ? `<label>Type<select name="type">${options([["all", "Movies & series"], ["movie", "Movies"], ["tv", "Series"]], fixedType)}</select></label>` : "";
  document.querySelector(".modal")?.remove();
  app.insertAdjacentHTML("beforeend", `<div class="modal"><form class="filter-panel collection-filter-panel" id="title-browser-filter-form" role="dialog" aria-modal="true" aria-labelledby="title-browser-filter-title"><button type="button" class="modal-close" data-close aria-label="Close filters">×</button><span class="brand">COLLECTION FILTERS</span><h2 id="title-browser-filter-title">Refine titles</h2>${typeField}<label>Genre<select name="genre">${genresFor(fixedType, view.filters.genre)}</select></label><label>Sort<select name="sort">${options([["default", "Collection order"], ["popularity.desc", "Most popular"], ["newest", "Newest release"], ["vote_average.desc", "Highest rated"]], sort)}</select></label><label>Released<select name="date">${options([["any", "Any time"], ["year", "This year"], ["five", "Last 5 years"], ["2010s", "2010–2019"], ["older", "Before 2010"]], view.filters.date)}</select></label><label>Rating<select name="score">${options([["", "Any score"], ["5", "5.0+"], ["6", "6.0+"], ["7", "7.0+"], ["8", "8.0+"]], view.filters.score)}</select></label><button type="submit" class="primary auth-submit">Apply filters</button><button type="button" class="filter-clear" data-clear-title-browser-filters>Clear filters</button></form></div>`);
  const modal = document.querySelector(".modal"), form = modal.querySelector("#title-browser-filter-form"), genreField = form.elements.namedItem("genre"), typeSelect = form.elements.namedItem("type");
  typeSelect?.addEventListener("change", () => { genreField.innerHTML = genresFor(typeSelect.value); });
  modal.querySelector("[data-close]").onclick = () => modal.remove();
  const apply = filters => { modal.remove(); if (route === "explore") void openExplore(view, filters); else void openAllCatalog(view.type, null, 1, false, filters); };
  modal.querySelector("[data-clear-title-browser-filters]").onclick = () => apply({ ...window.SEVENCatalogBrowser.defaults, type:mixed ? "all" : view.type });
  form.onsubmit = event => {
    event.preventDefault();
    const values = new FormData(form);
    apply({ ...view.filters, type:mixed ? values.get("type") : view.type, genre:values.get("genre") || "", sort:values.get("sort") || "default", date:values.get("date") || "any", score:values.get("score") || "" });
  };
}
function titleBrowserStatus(view) {
  return `${view.error ? `<p class="collection-error" role="alert">${escapeHTML(view.error)}</p>` : ""}${view.loading ? `<button class="load-more" type="button" disabled aria-busy="true">Loading…</button>` : view.error || !view.exhausted ? `<button class="load-more" type="button" data-load-more>${view.error ? "Try again" : "Show more"}</button>` : ""}${!view.loading && !view.error && !view.items.length ? `<p class="collection-empty">No titles match these filters.</p>` : ""}`;
}
function updateTitleBrowser(view, route) {
  const grid = document.querySelector(`[data-title-grid="${route}"]`), status = document.querySelector("[data-title-status]");
  if (!grid || !status) { render(); return; }
  const ranked = view.name === "Trending now" && view.filters.sort === "default";
  const keys = [...grid.querySelectorAll(".card-open")].map(button => button.dataset.open);
  const unchanged = keys.every((key, index) => key === `${view.items[index]?.type}:${view.items[index]?.id}`);
  if (unchanged) grid.insertAdjacentHTML("beforeend", view.items.slice(keys.length).map((item, index) => card(item, ranked ? keys.length + index + 1 : 0)).join(""));
  else grid.innerHTML = view.items.map((item, index) => card(item, ranked ? index + 1 : 0)).join("");
  const count = document.querySelector(".collection-count");
  if (count) count.textContent = `${view.items.length} titles${route === "explore" && view.filters.sort !== "default" && (view.localItems || view.sources.some(source => !source.path.startsWith("discover/"))) ? " · Sorting loaded titles" : ""}`;
  status.innerHTML = titleBrowserStatus(view);
  bindCommon(); bindTitleBrowser(view, route);
}
async function loadTitleBrowser(view, route, append = false) {
  const isCurrent = () => state.route === route && (route === "explore" ? state.exploreView : state.allCatalog) === view;
  const pending = window.SEVENCatalogBrowser.loadBatch(view, api, contentAllowed, isCurrent);
  if (isCurrent()) { if (append) updateTitleBrowser(view, route); else render(); }
  await pending;
  if (isCurrent()) { if (append) updateTitleBrowser(view, route); else render(); }
}
function bindTitleBrowser(view, route) {
  document.querySelector("[data-load-more]")?.addEventListener("click", () => { if (!view.loading) void loadTitleBrowser(view, route, true); });
  document.querySelector("[data-open-title-browser-filters]")?.addEventListener("click", () => showTitleBrowserFilters(view, route));
}
async function openExplore(collection, filters = null) {
  const sources = collection.definitionSources || collection.sources || [];
  const view = { ...window.SEVENCatalogBrowser.create(sources, collection.seedItems || collection.items, filters || {}), name:collection.name, fromRoute:collection.fromRoute, definitionSources:sources, seedItems:collection.seedItems || collection.items };
  state.exploreView = view; state.route = "explore";
  scrollToTop();
  await loadTitleBrowser(view, "explore");
}
function filterTrigger() { return `<button class="filter-trigger" data-open-filters aria-label="Open filters"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h16M7 12h10m-7 6h4"/></svg> Filters</button>`; }
function discoveryParams(type, page, genre, filters) { const params = { sort_by:filters.sort || "popularity.desc", page }; if (genre) params.with_genres = genre; if (filters.score) { params["vote_average.gte"] = filters.score; params["vote_count.gte"] = 50; } const year = new Date().getFullYear(), dateKey = type === "movie" ? "primary_release_date" : "first_air_date"; if (filters.date === "year") params[`${dateKey}.gte`] = `${year}-01-01`; if (filters.date === "five") params[`${dateKey}.gte`] = `${year - 5}-01-01`; if (filters.date === "2010s") { params[`${dateKey}.gte`] = "2010-01-01"; params[`${dateKey}.lte`] = "2019-12-31"; } if (filters.date === "older") params[`${dateKey}.lte`] = "2009-12-31"; if (type === "movie" && filters.certificate) { params.certification_country = "US"; params.certification = filters.certificate; } return params; }
function showCatalogFilters(type) { const saved = { ...DEFAULT_CATALOG_FILTERS, ...(state.catalogFilters?.[type] || {}) }, isMovie = type === "movie"; document.querySelector(".modal")?.remove(); app.insertAdjacentHTML("beforeend", `<div class="modal"><form class="filter-panel" id="catalog-filter-form"><button type="button" class="modal-close" data-close>×</button><h2>Refine your picks</h2><label>Release date<select name="date"><option value="any">Any time</option><option value="year">This year</option><option value="five">Last 5 years</option><option value="2010s">2010–2019</option><option value="older">Before 2010</option></select></label><label>Minimum audience score<select name="score"><option value="">Any score</option><option value="5">5.0+</option><option value="6">6.0+</option><option value="7">7.0+</option><option value="8">8.0+</option></select></label>${isMovie ? `<label>Age rating (US)<select name="certificate"><option value="">Any rating</option><option value="G">G</option><option value="PG">PG</option><option value="PG-13">PG-13</option><option value="R">R</option></select></label>` : `<p class="filter-note">TV age ratings vary by region; SEVEN keeps date and audience-score filters available here.</p>`}<label>Sort by<select name="sort"><option value="popularity.desc">Most popular</option><option value="primary_release_date.desc">Newest release</option><option value="first_air_date.desc">Newest release</option><option value="vote_average.desc">Highest rated</option></select></label><button class="primary auth-submit" type="submit">Show results</button><button class="filter-clear" type="button" data-clear-filters>Clear filters</button></form></div>`); const form = document.querySelector("#catalog-filter-form"); Object.entries(saved).forEach(([name, value]) => { const field = form.elements.namedItem(name); if (field) field.value = value; }); document.querySelector("[data-close]").onclick = () => document.querySelector(".modal")?.remove(); document.querySelector("[data-clear-filters]").onclick = () => { state.catalogFilters ||= {}; state.catalogFilters[type] = { ...DEFAULT_CATALOG_FILTERS }; document.querySelector(".modal")?.remove(); openAllCatalog(type); }; form.onsubmit = event => { event.preventDefault(); const values = new FormData(form); const filters = { date:values.get("date"), score:values.get("score"), sort:values.get("sort"), certificate:values.get("certificate") || "" }; if (type === "tv" && filters.sort === "primary_release_date.desc") filters.sort = "first_air_date.desc"; state.catalogFilters ||= {}; state.catalogFilters[type] = filters; document.querySelector(".modal")?.remove(); openAllCatalog(type, null, 1, false, filters); }; }
async function openCatalog(type, genre = null) { state.route = "catalog"; state.browse = { type, genre, loading:true }; render(); const baseRoutes = type === "movie" ? [["Now playing","movie/now_playing"],["Popular movies","movie/popular"],["Top rated movies","movie/top_rated"]] : [["On the air","tv/on_the_air"],["Popular series","tv/popular"],["Top rated series","tv/top_rated"],["Airing today","tv/airing_today"]]; const routes = genre ? [[`Popular ${GENRES[genre] || ""}`.trim(),"popularity.desc"],[`Top rated ${GENRES[genre] || ""}`.trim(),"vote_average.desc"],[`New ${GENRES[genre] || ""}`.trim(), type === "movie" ? "primary_release_date.desc" : "first_air_date.desc"]] : baseRoutes; try { const responses = await Promise.all(routes.map(([, route]) => genre ? discoverGenre(type, genre, route) : api(route))); state.browse = { type, genre, rails:Object.fromEntries(routes.map(([name], index) => [name, results(responses[index])])) }; } catch (error) { state.browse = { type, genre, error:error.message, rails:{} }; } render(); }
function renderCatalog() {
  const view = state.browse || { loading:true, type:"movie" }, label = view.type === "movie" ? "Movies" : "Series", filters = view.type === "movie" ? MOVIE_FILTERS : SERIES_FILTERS;
  const actions = `<div class="collection-browse-actions"><button type="button" class="collection-action-button collection-filter-action" data-open-filters aria-label="Open filters"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h16M7 12h10m-7 6h4"/></svg>Filters</button><button type="button" class="collection-action-button" data-all-catalog>Browse all</button></div>`;
  const tabs = `<div class="collection-tabs collection-browse-tabs" role="tablist" aria-label="Browse movies or series"><button type="button" role="tab" aria-selected="${view.type === "movie"}" class="${view.type === "movie" ? "active" : ""}" data-catalog-type="movie">Movies</button><button type="button" role="tab" aria-selected="${view.type === "tv"}" class="${view.type === "tv" ? "active" : ""}" data-catalog-type="tv">Series</button></div>`;
  const chips = `<div class="collection-chip-clip"><div class="collection-chip-scroll" role="group" aria-label="Filter ${label}">${filters.map(([name, id]) => `<button type="button" class="collection-chip ${view.genre === id ? "active" : ""}" aria-pressed="${view.genre === id}" data-filter="${id ?? "all"}">${name}</button>`).join("")}</div></div>`;
  const rails = view.loading ? Array.from({ length:3 }, collectionSkeletonRail).join("") : view.error ? `<p class="collection-error" role="alert">${escapeHTML(view.error)}</p>` : Object.entries(view.rails || {}).map(([name, items]) => posterRail(name, items)).join("");
  app.innerHTML = `${header()}<main class="collection-page collection-browse">${collectionPageHeader(label, "", actions)}${tabs}${chips}<div class="collection-page-rails">${rails}</div></main>${footer()}`;
  bindCommon(); bindCollectionPage();
  document.querySelector("[data-open-filters]").onclick = () => showCatalogFilters(view.type);
  document.querySelector("[data-all-catalog]").onclick = () => openAllCatalog(view.type);
  document.querySelectorAll("[data-catalog-type]").forEach(button => button.onclick = () => { state.mobileBrowseType = button.dataset.catalogType; openCatalog(button.dataset.catalogType); });
  document.querySelectorAll("[data-filter]").forEach(button => button.onclick = () => openCatalog(view.type, button.dataset.filter === "all" ? null : Number(button.dataset.filter)));
}
async function openAllCatalog(type, genre = null, page = 1, append = false, selectedFilters = null) {
  if (append && state.allCatalog?.type === type) return loadTitleBrowser(state.allCatalog, "all-catalog", true);
  const filters = { ...DEFAULT_CATALOG_FILTERS, ...(selectedFilters || state.catalogFilters?.[type] || {}), type }, selectedGenre = genre == null ? filters.genre || "" : String(genre);
  filters.genre = selectedGenre;
  state.catalogFilters ||= {}; state.catalogFilters[type] = filters;
  const view = { ...window.SEVENCatalogBrowser.create([{ path:`discover/${type}`, type, params:{ sort_by:"popularity.desc" } }], [], filters), type, genre:selectedGenre };
  state.route = "all-catalog"; state.allCatalog = view;
  scrollToTop();
  await loadTitleBrowser(view, "all-catalog");
}
function renderAllCatalog() {
  const view = state.allCatalog;
  if (!view) return;
  const label = view.type === "movie" ? "All movies" : "All series";
  app.innerHTML = `${header()}<button class="back" data-back-all>‹ ${view.type === "movie" ? "Movies" : "Series"}</button><section class="browse-page"><span class="brand">BROWSE SEVEN</span><h2>${label}</h2>${titleBrowserToolbar(view, false)}<p class="collection-count" role="status">${view.items.length} titles</p></section><div class="result-grid explore-grid" data-title-grid="all-catalog">${view.items.map(item => card(item)).join("")}</div><div data-title-status>${titleBrowserStatus(view)}</div>${footer()}`;
  bindCommon(); bindTitleBrowser(view, "all-catalog");
  document.querySelector("[data-back-all]").onclick = () => navigateBackInApp(() => { state.route = "catalog"; render(); });
}
function renderExplore() {
  const view = state.exploreView;
  if (!view) { state.route = "home"; return renderHome(); }
  const ranked = view.name === "Trending now" && view.filters.sort === "default", loadedSort = view.filters.sort !== "default" && (view.localItems || view.sources.some(source => !source.path.startsWith("discover/")));
  app.innerHTML = `${header()}<button class="back" data-back-explore>‹ Back</button><section class="search-page"><span class="brand">SEVEN COLLECTION</span><h2>${escapeHTML(view.name)}</h2>${titleBrowserToolbar(view)}<p class="collection-count" role="status">${view.items.length} titles${loadedSort ? " · Sorting loaded titles" : ""}</p><div class="result-grid explore-grid" data-title-grid="explore">${view.items.map((item, index) => card(item, ranked ? index + 1 : 0)).join("")}</div><div data-title-status>${titleBrowserStatus(view)}</div></section>${footer()}`;
  bindCommon(); bindTitleBrowser(view, "explore");
  document.querySelector("[data-back-explore]").onclick = () => navigateBackInApp(() => { state.route = view.fromRoute; state.exploreView = null; render(); });
}
function settingsSubpageBack(id) { return `<button class="settings-back-link" type="button" data-${id}-back><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m15 18-6-6 6-6"/></svg><span>Settings</span></button>`; }
function returnToSettingsHome() { state.historyReturn = null; state.profileSettingsCategory = "home"; state.profileDraft = currentProfile() ? { ...currentProfile() } : state.profileDraft; state.profileEditorIsNew = false; state.route = "profile-settings"; scrollToTop(); renderProfileSettings(); }
function renderHistory() { const filter = state.historyFilter || "all", allEntries = historyEntries().filter(item => contentAllowed(item,{directSearch:true})), entries = allEntries.filter(entry => filter === "all" || filter === "progress" && !entry.watched || filter === "watched" && entry.watched); app.innerHTML = `${header()}<main class="history-page settings-subpage">${settingsSubpageBack("history")}<h1>Viewing activity</h1><p>Everything watched with this profile. You can replay, resume, or hide an item from this device and your synced history.</p>${allEntries.length ? `<div class="history-toolbar"><div class="history-filters" role="group" aria-label="Filter viewing activity">${[["all","All"],["progress","In progress"],["watched","Watched"]].map(([value, label]) => `<button type="button" class="collection-chip ${filter === value ? "active" : ""}" aria-pressed="${filter === value}" data-history-filter="${value}">${label}</button>`).join("")}</div><span>${allEntries.length} ${allEntries.length === 1 ? "title" : "titles"}</span></div>${entries.length ? `<div class="history-list">${entries.map(entry => `<article class="history-item"><button class="history-main" data-history="${encodeURIComponent(entry.key)}"><img src="${entry.posterPath ? TMDB_IMAGE + entry.posterPath : POSTER_FALLBACK}" alt=""><span><b>${escapeHTML(entry.title)}</b><small>${entry.type === "tv" ? `Series · S${entry.season} E${entry.episode}` : "Movie"} · ${historyDate(entry.lastWatchedAt)}</small>${entry.watched ? "" : `<em>Resume from ${timeLabel(Math.floor(entry.currentTime || 0))}</em>`}</span></button><button class="history-remove" data-remove-history="${encodeURIComponent(entry.key)}" aria-label="Remove from history">×</button></article>`).join("")}</div>` : `<p class="history-empty">No ${filter === "progress" ? "unfinished titles" : "completed titles"} in this profile’s activity yet.</p>`}` : `<p class="history-empty">No viewing activity for this profile yet.</p>`}</main>${footer()}`; bindCommon(); document.querySelector("[data-history-back]").onclick = returnToSettingsHome; document.querySelectorAll("[data-history-filter]").forEach(button => button.onclick = () => { state.historyFilter = button.dataset.historyFilter; render(); }); document.querySelectorAll("[data-history]").forEach(button => button.onclick = () => openHistoryItem(decodeURIComponent(button.dataset.history))); document.querySelectorAll("[data-remove-history]").forEach(button => button.onclick = () => removeHistoryItem(decodeURIComponent(button.dataset.removeHistory))); }
function renderMyList() {
  const filter = state.myListFilter || "all", sort = state.myListSort || "recent";
  if (!state.user) {
    app.innerHTML = `${header()}<main class="collection-page collection-favourites">${collectionPageHeader("Favourites", "0 titles")}<div class="collection-locked"><p>Sign in to open your Favourites.</p><button class="primary" data-favourites-auth>Sign in</button></div></main>`;
    bindCommon(); document.querySelector("[data-favourites-auth]").onclick = () => showAuth(); return;
  }
  const allItems = listItems().filter(contentAllowed), items = allItems.filter(item => filter === "all" || item.type === filter).sort((a, b) => sort === "title" ? titleOf(a).localeCompare(titleOf(b)) : sort === "rating" ? b.vote_average - a.vote_average : new Date(b.addedAt) - new Date(a.addedAt));
  const chips = `<div class="collection-chip-clip"><div class="collection-chip-scroll" role="group" aria-label="Filter favourites">${[["all","All"],["movie","Movies"],["tv","Series"]].map(([value,label]) => `<button type="button" class="collection-chip ${filter === value ? "active" : ""}" aria-pressed="${filter === value}" data-list-filter="${value}">${label}</button>`).join("")}</div></div>`;
  const sortControl = `<label class="collection-sort"><span class="visually-hidden">Sort</span><select data-list-sort aria-label="Sort favourites"><option value="recent" ${sort === "recent" ? "selected" : ""}>Recently added</option><option value="title" ${sort === "title" ? "selected" : ""}>Title A–Z</option><option value="rating" ${sort === "rating" ? "selected" : ""}>Highest rated</option></select><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m7 10 5 5 5-5"/></svg></label>`;
  const toolbar = `<div class="collection-list-toolbar">${chips}${sortControl}</div>`;
  const content = !allItems.length ? collectionEmptyState("No favourites yet", "Add titles to your favourites and they’ll show up here.", `<button type="button" class="primary collection-empty-action" data-my-list-browse>Browse titles</button>`) : items.length ? posterGrid(items, "favourites") : collectionEmptyState("Nothing here", `No ${filter === "tv" ? "series" : "movies"} in your favourites.`);
  app.innerHTML = `${header()}<main class="collection-page collection-favourites">${collectionPageHeader("Favourites", `${allItems.length} ${allItems.length === 1 ? "title" : "titles"}`)}${toolbar}${content}</main>`;
  bindCommon(); bindCollectionPage();
  document.querySelector("[data-my-list-browse]")?.addEventListener("click", () => openCatalog("movie"));
  document.querySelectorAll("[data-list-filter]").forEach(button => button.onclick = () => { state.myListFilter = button.dataset.listFilter; render(); });
  document.querySelector("[data-list-sort]")?.addEventListener("change", event => { state.myListSort = event.currentTarget.value; render(); });
  document.querySelectorAll("[data-remove-list]").forEach(button => button.onclick = () => { const [type, id] = button.dataset.removeList.split(":"); const item = allItems.find(entry => entry.type === type && Number(entry.id) === Number(id)); if (item) toggleMyList(item); });
}
function renderWatchlist() {
  const ownerId = accountWatchlistUserId();
  if (!ownerId) {
    state.watchlist = []; state.watchlistOwnerId = null;
    app.innerHTML = `${header()}<main class="collection-page collection-watchlist">${collectionPageHeader("Watchlist", "0 titles")}<div class="collection-locked"><p>Your Watchlist is saved to your profile.</p><button class="primary" data-watchlist-auth>Sign in</button><button class="collection-create-account" data-watchlist-create>Create account</button></div></main>${footer()}`;
    bindCommon(); document.querySelector("[data-watchlist-auth]").onclick = () => showAuth("login", "Sign in to open your profile Watchlist."); document.querySelector("[data-watchlist-create]").onclick = () => showAuth("signup"); return;
  }
  if (state.watchlistOwnerId !== ownerId || state.watchlistProfileId !== activeProfileId()) hydrateWatchlist();
  const filter = state.watchlistFilter || "all", sort = state.watchlistSort || "recent", allItems = state.watchlist.filter(contentAllowed), items = allItems.filter(item => filter === "all" || item.type === filter).slice().sort((a, b) => sort === "title" ? titleOf(a).localeCompare(titleOf(b)) : sort === "rating" ? b.vote_average - a.vote_average : new Date(b.addedAt) - new Date(a.addedAt));
  const mode = state.watchlistView || "saved", followed = window.SEVENTrackerUI.follows().filter(contentAllowed), count = mode === "saved" ? allItems.length : followed.length;
  const importAction = `<button type="button" class="collection-action-button" data-progress-import>Import history</button>`;
  const syncStatus = state.watchlistError ? `<div class="watchlist-sync-error" role="status"><span>Couldn’t sync your Watchlist.</span><button type="button" data-watchlist-retry>Try again</button></div>` : state.watchlistLoading ? `<p class="watchlist-sync-note" role="status">Loading…</p>` : "";
  const tabs = window.SEVENTrackerUI.toolbar({ includeImport:false });
  const chips = `<div class="collection-chip-clip"><div class="collection-chip-scroll" role="group" aria-label="Filter your Watchlist">${[["all","All"],["movie","Movies"],["tv","Series"]].map(([value,label]) => `<button type="button" class="collection-chip ${filter === value ? "active" : ""}" aria-pressed="${filter === value}" data-watchlist-filter="${value}">${label}</button>`).join("")}</div></div>`;
  const sortControl = `<label class="collection-sort"><span class="visually-hidden">Sort</span><select data-watchlist-sort aria-label="Sort Watchlist"><option value="recent" ${sort === "recent" ? "selected" : ""}>Recently added</option><option value="title" ${sort === "title" ? "selected" : ""}>Title A–Z</option><option value="rating" ${sort === "rating" ? "selected" : ""}>Highest rated</option></select><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m7 10 5 5 5-5"/></svg></label>`;
  const toolbar = mode === "saved" && allItems.length ? `<div class="collection-list-toolbar">${chips}${sortControl}</div>` : "";
  const skeletons = `<div class="collection-poster-grid collection-loading-grid" aria-label="Loading Watchlist">${Array.from({ length:8 }, () => `<span class="collection-poster-skeleton"></span>`).join("")}</div>`;
  const content = mode !== "saved" ? "" : state.watchlistLoading && !state.watchlistLoaded && !allItems.length ? skeletons : !allItems.length ? collectionEmptyState("Your watchlist is empty", "Save titles to watch later and they’ll show up here.", `<button type="button" class="primary collection-empty-action" data-watchlist-browse="movie">Browse titles</button>`) : items.length ? posterGrid(items, "watchlist") : collectionEmptyState("Nothing here", `No ${filter === "tv" ? "series" : "movies"} in your Watchlist.`);
  app.innerHTML = `${header()}<main class="collection-page collection-watchlist">${collectionPageHeader("Watchlist", `${count} ${count === 1 ? "title" : "titles"}`, importAction)}${tabs}${syncStatus}${toolbar}${content}</main>${footer()}`;
  bindCommon(); bindCollectionPage();
  if (!state.watchlistLoaded && !state.watchlistLoading) void loadAccountWatchlist(true);
  document.querySelectorAll("[data-watchlist-filter]").forEach(button => button.onclick = () => { state.watchlistFilter = button.dataset.watchlistFilter; render(); });
  document.querySelector("[data-watchlist-sort]")?.addEventListener("change", event => { state.watchlistSort = event.currentTarget.value; render(); });
  document.querySelectorAll("[data-watchlist-remove]").forEach(button => button.onclick = () => { const [type, id] = button.dataset.watchlistRemove.split(":"); const item = allItems.find(entry => entry.type === type && Number(entry.id) === Number(id)); if (item) void toggleWatchlist(item); });
  document.querySelectorAll("[data-watchlist-browse]").forEach(button => button.onclick = () => openCatalog(button.dataset.watchlistBrowse));
  document.querySelector("[data-watchlist-retry]")?.addEventListener("click", () => void loadAccountWatchlist(true));
  window.SEVENTrackerUI.bind(); window.SEVENTrackerUI.paint();
  if (mode !== "saved") void window.SEVENTrackerUI.refresh();
}
function openWatchlist() { state.watchlistReturn = state.route; state.route = "watchlist"; scrollToTop(); render(); }
function openHistoryItem(key) { const profileId=activeProfileId();if(!profileId||!String(key).startsWith(`seven-progress-${profileId}-`)){if(!profileId){state.route="profiles";render();}return;}const saved = JSON.parse(localStorage.getItem(key) || "{}"), item = { type:saved.type, id:Number(saved.id), season:Number(saved.season) || undefined, episode:Number(saved.episode) || undefined, title:saved.title, overview:"", posterPath:saved.posterPath, genreIds:saved.genreIds || [], startAt:savedStart(saved) }; if (!item.type || !item.id) return; state.player = item; state.route = "player"; render(); scrollToTop(); }
async function removeHistoryItem(key) { const profileId=activeProfileId();if(!profileId||!String(key).startsWith(`seven-progress-${profileId}-`)){if(!profileId){state.route="profiles";render();}return;}localStorage.removeItem(key); forgetAccountProgress(key); if (state.session) { queueProgressDeleteKey(key); void flushProgressOutbox(); } renderHistory(); }
let authReturnFocus = null, authScrollY = 0;
function closeAuthModal() {
  const modal = document.querySelector(".auth-modal");
  if (!modal || document.querySelector("#auth-form")?.getAttribute("aria-busy") === "true") return;
  document.removeEventListener("keydown", handleAuthModalKeydown, true);
  modal.remove();
  unlockPageScroll("auth");
  window.scrollTo(0, authScrollY);
  const target = authReturnFocus;
  authReturnFocus = null;
  if (target?.isConnected) target.focus({preventScroll:true});
}
function handleAuthModalKeydown(event) {
  const modal = document.querySelector(".auth-modal");
  if (!modal) return;
  if (event.key === "Escape") { event.preventDefault(); closeAuthModal(); return; }
  if (event.key !== "Tab") return;
  const focusable = [...modal.querySelectorAll("button:not(:disabled), input:not(:disabled), a[href], [tabindex]:not([tabindex='-1'])")].filter(element => element.getClientRects().length && getComputedStyle(element).visibility !== "hidden");
  if (!focusable.length) { event.preventDefault(); return; }
  const first = focusable[0], last = focusable[focusable.length - 1];
  if (event.shiftKey && (document.activeElement === first || !modal.contains(document.activeElement))) { event.preventDefault(); last.focus(); }
  else if (!event.shiftKey && (document.activeElement === last || !modal.contains(document.activeElement))) { event.preventDefault(); first.focus(); }
}
function showAuth(mode = "login", message = "", email = "") {
  const existing = document.querySelector(".auth-modal");
  existing?.remove();
  if (!existing) {
    document.querySelector(".modal")?.remove();
    authReturnFocus = document.activeElement;
    authScrollY = window.scrollY;
    lockPageScroll("auth");
    document.addEventListener("keydown", handleAuthModalKeydown, true);
  }
  const create = mode === "signup";
  const authArtwork = state.featured?.backdrop_path ? `${TMDB_BACKDROP}${state.featured.backdrop_path}` : "";
  const authFeaturedTitle = state.featured ? titleOf(state.featured) : "";
  app.insertAdjacentHTML("beforeend", `
    <div class="modal auth-modal">
      <form class="auth-card auth-flow ${create ? "auth-signup" : "auth-login"}" id="auth-form" role="dialog" aria-modal="true" aria-labelledby="auth-title" aria-busy="false" novalidate>
        <aside class="auth-visual" aria-hidden="true" ${authArtwork ? `style="--auth-art:url('${escapeHTML(authArtwork)}')"` : ""}>
          <img class="auth-visual-wordmark" src="assets/seven-wordmark-v2.png" alt="">
          <div class="auth-visual-caption"><h3>${escapeHTML(authFeaturedTitle || "Pick up where you left off.")}</h3><p>Keep your watchlist and viewing progress together.</p></div>
        </aside>
        <div class="auth-content">
          <button type="button" class="modal-close" data-close aria-label="Close ${create ? "sign-up" : "sign-in"} dialog">×</button>
          <img class="auth-wordmark" src="assets/seven-wordmark-v2.png" alt="SEVEN">
          <h2 id="auth-title">${create ? "Create your account" : "Welcome back"}</h2>
          <p class="auth-subtitle">${create ? "Save your progress and preferences." : "Sign in to continue watching."}</p>
          <div class="auth-socials">
            <button class="google-auth" type="button" data-social-auth="google" aria-label="Continue with Google"><img src="assets/icons/google-g.svg" alt="" width="20" height="20"><span data-social-label>Continue with Google</span></button>
            <button class="google-auth discord-auth" type="button" data-social-auth="discord" aria-label="Continue with Discord"><img src="assets/icons/discord-symbol.svg" alt="" width="20" height="15"><span data-social-label>Continue with Discord</span></button>
          </div>
          <span class="auth-field-error auth-server-error" id="auth-message" role="status" aria-live="polite">${escapeHTML(message)}</span>
          <div class="auth-divider"><span>or</span></div>
          <div class="auth-fields">
            ${create ? `<div class="auth-field"><label for="auth-display-name">Display name <span class="auth-optional">(optional)</span></label><input id="auth-display-name" name="displayName" type="text" maxlength="50" autocomplete="name" aria-describedby="display-name-hint"><span id="display-name-hint" class="auth-field-hint">Shown on your profile.</span></div>` : ""}
            <div class="auth-field"><label for="auth-email">Email</label><input id="auth-email" name="email" type="email" required autocomplete="email" placeholder="you@example.com" aria-describedby="email-error"><span class="auth-field-error" id="email-error" aria-live="polite"></span></div>
            <div class="auth-field"><label for="auth-password">Password</label><div class="auth-password-wrap"><input id="auth-password" name="password" type="password" required ${create ? 'maxlength="72"' : ''} autocomplete="${create ? "new-password" : "current-password"}" aria-describedby="${create ? "password-hint " : ""}password-error auth-message"><button type="button" class="password-toggle" data-password-toggle aria-label="Show password" aria-pressed="false"><svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0"/><circle cx="12" cy="12" r="3"/></svg></button></div>${create ? '<span class="auth-field-hint" id="password-hint">Use at least 12 characters.</span>' : ""}<span class="auth-field-error" id="password-error" aria-live="polite"></span></div>
          </div>
          <button class="primary auth-submit" type="submit">${create ? "Create account" : "Sign in"}</button>
          ${create ? '<p class="auth-privacy-note">By creating an account, you agree to <a href="privacy.html" data-privacy-settings>how SEVEN uses your data</a>.</p>' : ""}
          <button class="auth-switch" type="button" data-switch>${create ? "Already have an account? Sign in" : "New to SEVEN? Create an account"}</button>
        </div>
        <section class="auth-success-stage" role="status" aria-live="polite" aria-atomic="true"><img class="auth-wordmark" src="assets/seven-wordmark-v2.png" alt="SEVEN"><h2 data-auth-success-title></h2><p data-auth-success-copy></p><button type="button" class="auth-pending-login" data-pending-login hidden>Continue to sign in</button></section>
      </form>
    </div>`);
  const modal = document.querySelector(".auth-modal"), form = modal.querySelector("#auth-form"), emailInput = form.elements.email, passwordInput = form.elements.password;
  if (email) emailInput.value = email;
  modal.addEventListener("click", event => { if (event.target === modal) closeAuthModal(); });
  modal.querySelector("[data-close]").onclick = closeAuthModal;
  document.querySelector("[data-switch]").onclick = () => showAuth(create ? "login" : "signup");
  modal.querySelectorAll("[data-social-auth]").forEach(button => button.onclick = () => void startSocialOAuth(button.dataset.socialAuth, mode));
  modal.querySelector("[data-password-toggle]").onclick = event => {
    const button = event.currentTarget, visible = passwordInput.type === "password";
    passwordInput.type = visible ? "text" : "password";
    button.setAttribute("aria-pressed", String(visible));
    button.setAttribute("aria-label", visible ? "Hide password" : "Show password");
  };
  emailInput.addEventListener("input", () => { form.querySelector("#email-error").textContent = ""; emailInput.removeAttribute("aria-invalid"); });
  passwordInput.addEventListener("input", () => { form.querySelector("#password-error").textContent = ""; form.querySelector("#auth-message").textContent = ""; passwordInput.removeAttribute("aria-invalid"); });
  form.onsubmit = event => submitAuth(event, mode);
  requestAnimationFrame(() => modal.querySelector("[data-close]")?.focus({preventScroll:true}));
}
async function showAuthSuccess(form, title, description) {
  form.querySelector("[data-auth-success-title]").textContent = title;
  form.querySelector("[data-auth-success-copy]").textContent = description;
  form.querySelector("[data-close]").disabled = true;
  form.classList.remove("auth-submitting", "auth-waiting");
  form.classList.add("auth-success");
  form.setAttribute("aria-busy", "false");
  const reducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  await new Promise(resolve => setTimeout(resolve, reducedMotion ? 180 : 900));
}
function readPendingEmailVerification() {
  try {
    const pending = JSON.parse(localStorage.getItem(PENDING_EMAIL_VERIFICATION_KEY) || "null");
    return pending?.email ? { email:String(pending.email), createdAt:Number(pending.createdAt) || 0 } : null;
  } catch { return null; }
}
async function consumeEmailVerificationRedirect() {
  const params = new URLSearchParams(location.hash.replace(/^#/, ""));
  if(params.has('error')||params.has('error_code')){
    history.replaceState(history.state,'',`${location.pathname}${location.search}`);
    state.emailVerificationError='This verification link has expired or already been used. Try signing in if you already verified, or request a new email.';
    return null;
  }
  const accessToken = params.get("access_token"), type = params.get("type"), pending = readPendingEmailVerification();
  if (!accessToken || (type && type !== "signup") || (!type && !pending)) return null;
  history.replaceState(history.state, "", `${location.pathname}${location.search}`);
  try {
    const user = await localAPI("/api/auth/user", { headers:{ Authorization:`Bearer ${accessToken}` } });
    const email = String(user?.email || "").trim().toLowerCase();
    if (!email || !user.email_confirmed_at || (pending?.email && pending.email.trim().toLowerCase() !== email)) return null;
    localStorage.setItem(VERIFIED_EMAIL_KEY, JSON.stringify({ email, verifiedAt:Date.now() }));
    localStorage.removeItem(PENDING_EMAIL_VERIFICATION_KEY);
    return email;
  } catch { return null; }
}
function showAuthPending(email, pending = null) {
  let form = document.querySelector("#auth-form");
  if (!form) { showAuth("signup"); form = document.querySelector("#auth-form"); }
  const current = pending || readPendingEmailVerification() || { email, createdAt:Date.now() };
  state.pendingEmailVerification = { email:String(email || current.email), createdAt:current.createdAt };
  form.querySelector("[data-auth-success-title]").textContent = "Verify your email";
  form.querySelector("[data-auth-success-copy]").textContent = `Enter the code sent to ${email}, or open the verification link in your email.`;
  form.querySelector('[data-email-confirmation]')?.remove();
  const verification = document.createElement('div'); verification.dataset.emailConfirmation='';
  verification.innerHTML='<label>Verification code<input name="signupCode" inputmode="numeric" autocomplete="one-time-code" pattern="([0-9]{6}|[0-9]{8})" maxlength="8" aria-label="Email verification code"></label><button type="button" class="primary" data-confirm-email>Verify email</button><button type="button" class="secondary" data-resend-email>Resend email</button><p role="status" aria-live="polite" data-email-message></p>';
  form.querySelector('[data-auth-success-copy]').after(verification);
  const confirm=verification.querySelector('[data-confirm-email]'),resend=verification.querySelector('[data-resend-email]'),code=verification.querySelector('input'),notice=verification.querySelector('[data-email-message]');
  confirm.onclick=async()=>{if(confirm.disabled)return;if(!/^(?:\d{6}|\d{8})$/.test(code.value))return void(notice.textContent='Enter the complete code from your email.');confirm.disabled=true;resend.disabled=true;notice.textContent='Verifying…';try{const result=await localAPI('/api/auth/verify-email',{signal:AbortSignal.timeout(25000),method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email,code:code.value})});code.value='';if(!result.verified)throw Error('Could not confirm your email.');localStorage.setItem(VERIFIED_EMAIL_KEY,JSON.stringify({email,verifiedAt:Date.now()}));await finishEmailVerification(email);}catch(error){notice.textContent=error.message;}finally{confirm.disabled=false;resend.disabled=false;}};
  code.addEventListener('keydown',event=>{if(event.key==='Enter'){event.preventDefault();void confirm.click();}});
  resend.onclick=async()=>{if(resend.disabled)return;resend.disabled=true;notice.textContent='Sending…';try{await localAPI('/api/auth/resend-verification',{signal:AbortSignal.timeout(20000),method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email})});notice.textContent='If verification is needed, a new email is on its way.';let wait=60;resend.textContent='Resend in 60s';const timer=setInterval(()=>{if(!resend.isConnected)return clearInterval(timer);wait--;resend.textContent=wait>0?'Resend in '+wait+'s':'Resend email';if(wait<=0){clearInterval(timer);resend.disabled=false;}},1000);}catch(error){notice.textContent=error.message;resend.disabled=false;}};
  form.querySelector("[data-close]").disabled = true;
  form.querySelectorAll(".auth-content input, [data-switch], [type=submit]").forEach(control => { control.disabled = true; });
  const continueButton = form.querySelector("[data-pending-login]");
  if (continueButton) {
    continueButton.hidden = false;
    continueButton.onclick = () => {
      localStorage.removeItem(PENDING_EMAIL_VERIFICATION_KEY);
      state.pendingEmailVerification = null;
      showAuth("login", "Sign in to finish setting up your account.", email);
    };
  }
  form.classList.remove("auth-submitting");
  form.classList.add("auth-success", "auth-waiting");
  form.setAttribute("aria-busy", "false");
}
async function finishEmailVerification(email) {
  localStorage.removeItem(PENDING_EMAIL_VERIFICATION_KEY);
  state.pendingEmailVerification = null;
  let form = document.querySelector("#auth-form");
  if (!form) { showAuth("login"); form = document.querySelector("#auth-form"); }
  await showAuthSuccess(form, "Email verified successfully", "Taking you to sign in…");
  showAuth("login", "Email verified successfully. Sign in to continue.", email);
}
window.addEventListener("storage", event => {
  if (event.key !== VERIFIED_EMAIL_KEY || !event.newValue || !state.pendingEmailVerification) return;
  try {
    const verified = JSON.parse(event.newValue), pending = state.pendingEmailVerification;
    if (verified?.email?.trim().toLowerCase() === pending.email.trim().toLowerCase() && Number(verified.verifiedAt) >= pending.createdAt) void finishEmailVerification(verified.email);
  } catch { /* Ignore invalid cross-tab auth notices. */ }
});
function showChangePassword() {
  document.querySelector(".modal")?.remove();
  app.insertAdjacentHTML("beforeend", `<div class="modal password-change"><form class="auth-card" id="password-change-form"><button type="button" class="modal-close" data-close>×</button><span class="brand">ACCOUNT SECURITY</span><h2>Change password</h2><p>Confirm your current password to choose a new one.</p><label>Current password<input name="currentPassword" type="password" required autocomplete="current-password"></label><label>New password<input name="password" type="password" required minlength="12" maxlength="72" autocomplete="new-password" placeholder="At least 12 characters"></label><label>Confirm new password<input name="confirmPassword" type="password" required minlength="12" maxlength="72" autocomplete="new-password" placeholder="Repeat your new password"></label><p class="form-error" id="password-change-error"></p><button class="primary auth-submit" type="submit">Update password</button></form></div>`);
  document.querySelector(".password-change [data-close]").onclick = () => document.querySelector(".password-change")?.remove();
  document.querySelector("#password-change-form").onsubmit = async event => {
    event.preventDefault();
    const form = event.currentTarget, values = new FormData(form), currentPassword = String(values.get("currentPassword") || ""), password = String(values.get("password") || ""), confirmation = String(values.get("confirmPassword") || ""), message = form.querySelector("#password-change-error"), submit = form.querySelector("[type=submit]");
    message.textContent = "";
    if (password !== confirmation) return void (message.textContent = "New passwords do not match.");
    if (password === currentPassword) return void (message.textContent = "Choose a password different from your current password.");
    const policyError=window.SEVENPasswordPolicy.error(password);if(policyError)return void(message.textContent=policyError);
    try {
      submit.disabled = true;
      await localAPI("/api/account/settings", { method:"PUT", headers:{ "Content-Type":"application/json", ...authorizedHeaders() }, body:JSON.stringify({ currentPassword, password }) });
      document.querySelector(".password-change")?.remove();
      app.insertAdjacentHTML("beforeend", `<div class="seven-update password-success"><span>Password updated.</span><button type="button" data-close-password-success>Done</button></div>`);
      document.querySelector("[data-close-password-success]").onclick = () => document.querySelector(".password-success")?.remove();
    } catch (error) { message.textContent = error.message; } finally { submit.disabled = false; }
  };
}
async function submitAuth(event, mode) {
  event.preventDefault();
  const formElement = event.currentTarget, values = new FormData(formElement), message = formElement.querySelector("#auth-message"), submit = formElement.querySelector("[type=submit]"), close = formElement.querySelector("[data-close]"), create = mode === "signup";
  const emailInput = formElement.elements.email, passwordInput = formElement.elements.password, emailError = formElement.querySelector("#email-error"), passwordError = formElement.querySelector("#password-error");
  message.textContent = ""; emailError.textContent = ""; passwordError.textContent = "";
  if (!emailInput.value.trim() || !emailInput.validity.valid) {
    emailError.textContent = emailInput.value.trim() ? "Enter a valid email address." : "Enter your email address.";
    emailInput.setAttribute("aria-invalid", "true"); emailInput.focus(); return;
  }
  const invalidPassword = !passwordInput.value ? "Enter your password." : create ? window.SEVENPasswordPolicy.error(passwordInput.value) : "";
  if (invalidPassword) { passwordError.textContent = invalidPassword; passwordInput.setAttribute("aria-invalid", "true"); passwordInput.focus(); return; }
  submit.disabled = true;
  submit.setAttribute("aria-busy", "true");
  submit.textContent = create ? "Creating account…" : "Signing in…";
  close.disabled = true;
  formElement.querySelectorAll("input, [data-switch], [data-social-auth], [data-password-toggle]").forEach(control => { control.disabled = true; });
  formElement.classList.add("auth-submitting");
  formElement.setAttribute("aria-busy", "true");
  message.textContent = "";
  try {
    const payload = { email:values.get("email"), password:values.get("password"), displayName:values.get("displayName") };
    await window.SEVENDevices?.finishLogout();
    let data = await withSessionRefreshLock(()=>localAPI(`/api/auth/${create ? "signup" : "login"}`, { signal:AbortSignal.timeout(35000),method:"POST", headers:{ "Content-Type":"application/json" }, body:JSON.stringify(payload) }));
    if(data.session?.access_token)data=await window.SEVENAuthSecurity.complete(data);
    if (create && !data.session?.access_token && data.user) {
      const pending = { email:String(payload.email || "").trim().toLowerCase(), createdAt:Date.now() };
      state.pendingEmailVerification = pending;
      localStorage.setItem(PENDING_EMAIL_VERIFICATION_KEY, JSON.stringify(pending));
      showAuthPending(pending.email, pending);
      return;
    }
    if (!data.session?.access_token) throw new Error("No sign-in session was returned. Please try again.");
    persistSession(data.session, Date.now());
    localStorage.removeItem(PENDING_EMAIL_VERIFICATION_KEY);
    state.pendingEmailVerification = null;
    state.user = data.user || data.session.user || await localAPI("/api/auth/user", { headers:authorizedHeaders() });
    if (!state.user?.id) throw new Error("Your account was created, but we couldn’t finish signing you in. Please try signing in.");
    hydrateAccount();
    await refreshParentAccessStatus();
    hydrateMyList();
    hydrateWatchlist();
    await Promise.allSettled([loadCloudProgress(), loadMyList(), loadAccountWatchlist()]);
    migrateLegacyProgress();
    scheduleSessionRefresh();
    const firstRun = create || needsFirstRunOnboarding();
    await showAuthSuccess(formElement, create ? "Account created" : "Signed in successfully", firstRun ? "Let’s set up your profile…" : "Taking you to your profiles…");
    if (firstRun) { beginOnboarding(); state.route = "onboarding"; }
    else state.route = "profiles";
    render();
  } catch (error) {
    if(error.code==='SEVEN_EMAIL_UNCONFIRMED'){const pending={email:String(values.get('email')||'').trim().toLowerCase(),createdAt:Date.now()};localStorage.setItem(PENDING_EMAIL_VERIFICATION_KEY,JSON.stringify(pending));showAuthPending(pending.email,pending);return;}
    formElement.classList.remove("auth-submitting", "auth-success");
    formElement.setAttribute("aria-busy", "false");
    message.textContent = error.message || "We couldn’t sign you in. Please try again.";
  } finally {
    submit.disabled = false;
    submit.removeAttribute("aria-busy");
    if (formElement.isConnected && !formElement.classList.contains("auth-success")) {
      submit.textContent = create ? "Create account" : "Sign in";
      close.disabled = false;
      formElement.querySelectorAll("input, [data-switch], [data-social-auth], [data-password-toggle]").forEach(control => { control.disabled = false; });
    }
  }
}
function renderProfileStats() {
  const profile = currentProfile(), stats = profileStats(), top = stats.titles.filter(contentAllowed).slice(0, 4);
  const genres = stats.genres.length ? stats.genres.map(escapeHTML).join(" · ") : "Watch a title to reveal your tastes.";
  app.innerHTML = `${header()}<main class="profile-stats-page settings-subpage">${settingsSubpageBack("stats")}<h1>Profile stats</h1><p>Earlier saved progress is an estimate; new watch time is counted as playback advances.</p>${stats.titlesStarted ? `<section class="stats-summary"><div><strong>${watchTimeLabel(stats.seconds)}</strong><span>Watch time</span></div><div><strong>${stats.titlesStarted}</strong><span>Titles started</span></div><div><strong>${stats.moviesFinished}</strong><span>Movies finished</span></div><div><strong>${stats.episodesWatched}</strong><span>Episodes watched</span></div></section><section class="stats-detail-grid"><div class="stats-row"><div><h2>Watching streak</h2><p>Longest run of consecutive days with playback.</p></div><strong>${stats.streak} ${stats.streak === 1 ? "day" : "days"}</strong></div><div class="stats-row"><div><h2>Top genres</h2><p class="stats-genres">${genres}</p></div></div></section><section class="stats-most-watched"><div class="rail-title"><h2>Most watched</h2><span>Based on playback time</span></div><div class="stats-title-grid">${top.map((item,index) => `<button class="stats-title" data-open="${item.type}:${item.id}"><span class="stats-rank">${String(index + 1).padStart(2,"0")}</span><img src="${item.posterPath ? TMDB_IMAGE + item.posterPath : POSTER_FALLBACK}" alt=""><span class="stats-title-copy"><b>${escapeHTML(item.title)}</b><small>${item.type === "tv" ? "Series" : "Movie"} · ${watchTimeLabel(item.seconds)}</small></span></button>`).join("")}</div></section>` : `<section class="stats-empty collection-empty-state"><b>Your recap will appear here</b><p>Start watching a movie or episode and SEVEN will build your real profile stats.</p><button class="settings-empty-action" type="button" data-home>Browse titles</button></section>`}</main>${footer()}`;
  bindCommon();
  document.querySelectorAll("[data-stats-back]").forEach(button => button.onclick = returnToSettingsHome);
}
function renderHiddenTitles() {
  const items = hiddenTitles().filter(item => contentAllowed(item,{directSearch:true}));
  app.innerHTML = `${header()}<main class="my-list-page hidden-titles-page settings-subpage">${settingsSubpageBack("hidden")}<h1>Not for me</h1><p>These titles are hidden from your recommendations and browse rows.</p>${items.length ? `<div class="my-list-grid">${items.map(item => `<article class="my-list-card"><button class="my-list-open" data-open="${item.type}:${item.id}"><img src="${posterOf(item)}" alt=""><b>${escapeHTML(item.title)}</b><small>${item.type === "tv" ? "Series" : "Movie"}${item.release_date ? ` · ${escapeHTML(String(item.release_date).slice(0, 4))}` : ""}</small></button><button class="my-list-remove" data-restore-hidden="${escapeHTML(hiddenTitleKey(item))}">Show this title again</button></article>`).join("")}</div>` : `${collectionEmptyState("Nothing is hidden", "Use “Not for me” on a movie or series page to keep your recommendations focused.", `<button class="settings-empty-action" type="button" data-hidden-back>Back to Settings</button>`)}`}</main>${footer()}`;
  bindCommon();
  document.querySelectorAll("[data-hidden-back]").forEach(button => button.onclick = returnToSettingsHome);
  document.querySelectorAll("[data-restore-hidden]").forEach(button => button.onclick = () => restoreHiddenTitle(button.dataset.restoreHidden));
}
function renderLikedTitles() {
  const items = likedTitles().filter(contentAllowed);
  app.innerHTML = `${header()}<main class="my-list-page liked-titles-page settings-subpage">${settingsSubpageBack("liked")}<h1>Your ratings</h1><p>These preferences help tailor your For You page.</p>${items.length ? `<div class="my-list-grid">${items.map(item => `<article class="my-list-card"><button class="my-list-open" data-open="${item.type}:${item.id}"><img src="${posterOf(item)}" alt=""><b>${escapeHTML(item.title)}</b><small>${item.type === "tv" ? "Series" : "Movie"}${item.release_date ? ` · ${escapeHTML(String(item.release_date).slice(0, 4))}` : ""}</small></button><button class="my-list-remove" data-remove-like="${escapeHTML(hiddenTitleKey(item))}">Remove rating</button></article>`).join("")}</div>` : `${collectionEmptyState("No ratings yet", "Tap “I like this” on any movie or series page to personalize recommendations.", `<button class="settings-empty-action" type="button" data-liked-back>Back to Settings</button>`)}`}</main>${footer()}`;
  bindCommon();
  document.querySelectorAll("[data-liked-back]").forEach(button => button.onclick = returnToSettingsHome);
  document.querySelectorAll("[data-remove-like]").forEach(button => button.onclick = async () => { const profile = currentProfile(); profile.likedTitles = likedTitles().filter(item => hiddenTitleKey(item) !== button.dataset.removeLike); await saveAccount(); renderLikedTitles(); });
}
const PROFILE_COLORS = ["#d41520", "#2f73c9", "#8e44ad", "#008f73", "#d08a16"];
const AVATAR_OPTIONS = [
  ["Arctic fox", "assets/avatars/red-panda.png"], ["Astronaut", "assets/avatars/black-cat.png"], ["Robot", "assets/avatars/astronaut.png"],
  ["Baby dragon", "assets/avatars/dino.png"], ["Owl", "assets/avatars/duck.png"], ["Penguin", "assets/avatars/robot.png"],
  ["Raccoon", "assets/avatars/raccoon.webp"], ["Bear cub", "assets/avatars/bear-cub.webp"], ["Hedgehog", "assets/avatars/hedgehog.webp"]
];
const RETIRED_AVATAR_SOURCES = new Set(["assets/avatars/wolf-pup.webp"]);
const ONBOARDING_GENRES = [[28,"Action",10759],[12,"Adventure",10759],[16,"Animation",16],[35,"Comedy",35],[80,"Crime",80],[99,"Documentary",99],[18,"Drama",18],[10751,"Family",10751],[27,"Horror",27],[9648,"Mystery",9648],[10749,"Romance",10749],[53,"Thriller",53]];
const FAMILY_FRIENDLY_GENRES = new Set([12,16,35,99,10751]);
function isProfileAvatar(value) { return AVATAR_OPTIONS.some(([, path]) => path === value) || RETIRED_AVATAR_SOURCES.has(value) || /^data:image\/(?:jpeg|png|webp);base64,[a-z0-9+/=]+$/i.test(String(value || "")); }
function prepareUploadedAvatar(file) { return new Promise((resolve, reject) => { if (!file?.type?.startsWith("image/")) return reject(new Error("Choose an image file.")); if (file.size > 10 * 1024 * 1024) return reject(new Error("Choose an image smaller than 10 MB.")); const reader = new FileReader(); reader.onerror = () => reject(new Error("That image could not be read.")); reader.onload = () => { const image = new Image(); image.onerror = () => reject(new Error("That image format is not supported.")); image.onload = () => { const edge = 120, canvas = document.createElement("canvas"), scale = Math.max(edge / image.naturalWidth, edge / image.naturalHeight), width = image.naturalWidth * scale, height = image.naturalHeight * scale; canvas.width = edge; canvas.height = edge; canvas.getContext("2d").drawImage(image, (edge - width) / 2, (edge - height) / 2, width, height); const avatar = canvas.toDataURL("image/jpeg", .78); if (avatar.length > 30000) return reject(new Error("Choose a simpler photo so it can sync with your profile.")); resolve(avatar); }; image.src = String(reader.result); }; reader.readAsDataURL(file); }); }
function isSocialOAuthUser() {
  const provider = state.user?.app_metadata?.provider;
  return ["google","discord"].includes(provider) || state.user?.identities?.some(identity => ["google","discord"].includes(identity.provider));
}
function socialProfileSetupPending() {
  const metadata = state.user?.user_metadata || {}, account = metadata.seven_account;
  if (account?.socialProfileSetupPending === true || account?.googleProfileSetupPending === true) return true;
  if (isSocialOAuthUser()) {
    const profile = account?.profiles?.find(item => item.id === "main") || account?.profiles?.[0];
    const setupComplete = account?.onboardingComplete === true && Boolean(profile?.avatar) && Boolean(profile?.name?.trim());
    const createdAt = Date.parse(state.user?.created_at || ""), recentlyCreated = Number.isFinite(createdAt) && Date.now() - createdAt < 7 * 24 * 60 * 60 * 1000;
    return !setupComplete && (Boolean(account) || recentlyCreated);
  }
  return false;
}
function needsFirstRunOnboarding() {
  const saved = state.user?.user_metadata?.seven_account;
  if (socialProfileSetupPending()) return true;
  if (saved && Object.hasOwn(saved, "onboardingComplete")) return saved.onboardingComplete === false;
  if (state.account?.onboardingComplete === false) return true;
  const createdAt = Date.parse(state.user?.created_at || "");
  const isRecentSocialSignup = Number.isFinite(createdAt) && Date.now() - createdAt < 15 * 60 * 1000 && isSocialOAuthUser();
  return isRecentSocialSignup || Number.isFinite(createdAt) && Date.now() - createdAt < 7 * 24 * 60 * 60 * 1000;
}
function beginOnboarding() {
  const profile = onboardingProfile() || defaultAccount().profiles[0], preferences = onboardingPreferences(profile);
  const savedStep = Number(state.account?.onboardingStep);
  state.onboardingStep = Number.isInteger(savedStep) && savedStep >= 2 && savedStep <= 4 ? savedStep : 1;
  const socialNameRequired = socialProfileSetupPending();
  state.onboardingDraft = { name:socialNameRequired ? "" : profile.name || "", avatar:profile.avatar || AVATAR_OPTIONS[0][1], favoriteGenres:(preferences.favoriteGenres || []).map(Number).filter(id => ONBOARDING_GENRES.some(([genreId]) => genreId === id)).slice(0,3), contentMix:preferences.contentMix || "both", familySafe:preferences.familySafe === true };
}
function onboardingProfile() { return state.account?.profiles?.find(profile => profile.id === "main") || state.account?.profiles?.[0] || null; }
function onboardingPreferences(profile = onboardingProfile()) { return { ...DEFAULT_PREFERENCES, ...(state.account?.preferences || {}), ...(profile?.preferences || {}) }; }
function renderOnboarding() {
  if (!state.onboardingDraft) beginOnboarding();
  syncAppRouteHistory();
  const draft = state.onboardingDraft, step = state.onboardingStep || 1, profile = { name:draft.name, avatar:draft.avatar, color:"#d3131c" };
  const avatarChoices = AVATAR_OPTIONS.map(([name, path]) => `<button type="button" class="onboarding-avatar ${draft.avatar === path ? "selected" : ""}" data-onboarding-avatar="${path}" aria-label="Choose ${name}" aria-pressed="${draft.avatar === path}"><img src="${profileAvatarSource(path)}" alt=""><span>${name}</span></button>`).join("");
  const genreChoices = ONBOARDING_GENRES.filter(([id]) => !draft.familySafe || FAMILY_FRIENDLY_GENRES.has(id)).map(([id, name]) => `<button type="button" class="onboarding-chip ${draft.favoriteGenres.includes(id) ? "selected" : ""}" data-onboarding-genre="${id}" aria-pressed="${draft.favoriteGenres.includes(id)}" ${draft.favoriteGenres.length >= 3 && !draft.favoriteGenres.includes(id) ? "disabled" : ""}>${name}</button>`).join("");
  const mixChoices = [["both","Movies & series","A balanced mix of films and series."],["movies","Movies only","Keep your discovery focused on films."],["series","Series only","Find your next series to settle into."]].map(([value,label,detail]) => `<button type="button" class="onboarding-mix ${draft.contentMix === value ? "selected" : ""}" data-onboarding-mix="${value}" aria-pressed="${draft.contentMix === value}"><span><b>${label}</b><small>${detail}</small></span><i aria-hidden="true"></i></button>`).join("");
  const actions = (label, nextStep) => `<p class="onboarding-error" data-onboarding-error role="status" aria-live="polite"></p><div class="onboarding-actions"><div class="onboarding-actions-start"><button class="onboarding-back" type="button" data-onboarding-back>← Back</button></div><button class="primary" type="button" data-onboarding-continue data-next-step="${nextStep}">${label} <span aria-hidden="true">→</span></button></div>`;
  const defaultAction = (label, step) => `<button class="onboarding-default-action" type="button" data-onboarding-default="${step}" data-default-label="${escapeHTML(label)}"><span>${label}</span><i aria-hidden="true">→</i></button>`;
  const socialNameRequired = socialProfileSetupPending();
  const profileStep = `<section class="onboarding-panel"><div class="onboarding-kicker">01 / PROFILE</div><h1>Let’s make this profile yours.</h1><p>Choose a name and picture. You can change them later.</p><div class="onboarding-identity"><div class="onboarding-avatar-preview">${profileAvatar(profile)}</div><label class="onboarding-name">Profile name<input data-onboarding-name maxlength="24" required value="${escapeHTML(draft.name)}" placeholder="What should we call you?"></label></div><div class="onboarding-avatar-grid">${avatarChoices}<label class="onboarding-avatar-upload"><input type="file" accept="image/png,image/jpeg,image/webp" data-onboarding-upload><span>＋</span><b>Use a photo</b></label></div><p class="onboarding-error" data-onboarding-error role="status" aria-live="polite"></p><div class="onboarding-actions onboarding-actions-profile"><div class="onboarding-actions-start"></div><button class="primary" type="button" data-onboarding-next>Continue <span aria-hidden="true">→</span></button></div>${socialNameRequired ? "" : defaultAction("Keep current profile", 1)}</section>`;
  const genresStep = `<section class="onboarding-panel onboarding-panel-choices"><div class="onboarding-kicker">02 / YOUR TASTE</div><h1>What do you like watching?</h1><p>Pick up to three genres. We’ll use them to shape your For You page.</p><div class="onboarding-choice-group"><div class="onboarding-choice-heading"><b>Choose your favourites</b><span>${draft.favoriteGenres.length} of 3 selected</span></div><div class="onboarding-genre-grid">${genreChoices}</div></div>${actions("Continue", 3)}${defaultAction("No genre preference", 2)}</section>`;
  const mixStep = `<section class="onboarding-panel onboarding-panel-choices"><div class="onboarding-kicker">03 / YOUR MIX</div><h1>What would you like to browse?</h1><p>We’ll tune your movie and series rows around what you enjoy.</p><div class="onboarding-choice-group"><div class="onboarding-choice-heading"><b>Your SEVEN mix</b><span>Choose one</span></div><div class="onboarding-mix-grid">${mixChoices}</div></div>${actions("Continue", 4)}</section>`;
  // Inline Lucide eye and shield-check icons; see Web/assets/icons/LUCIDE-LICENSE.txt.
  const familyStep = `<section class="onboarding-panel onboarding-panel-choices"><div class="onboarding-kicker">04 / CONTENT FILTER</div><h1>Who’s watching?</h1><p>Set the tone for browsing and recommendations. You can change this any time in profile settings.</p><div class="onboarding-choice-group"><div class="onboarding-choice-heading"><b>Content preferences</b><span>Choose one</span></div><div class="onboarding-family-grid"><button class="onboarding-family-choice ${!draft.familySafe ? "selected" : ""}" type="button" data-onboarding-safe="false" aria-pressed="${!draft.familySafe}"><span class="onboarding-family-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0"/><circle cx="12" cy="12" r="3"/></svg></span><span><b>Show me everything</b><small>Keep the full SEVEN catalog in browsing and picks.</small></span><i aria-hidden="true"></i></button><button class="onboarding-family-choice ${draft.familySafe ? "selected" : ""}" type="button" data-onboarding-safe="true" aria-pressed="${draft.familySafe}"><span class="onboarding-family-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"/><path d="m9 12 2 2 4-4"/></svg></span><span><b>Keep it family-friendly</b><small>Favor age-friendly titles across browsing and recommendations.</small></span><i aria-hidden="true"></i></button></div></div>${actions("Start watching", 4)}</section>`;
  const steps = { 1:profileStep, 2:genresStep, 3:mixStep, 4:familyStep }, stepMarkup = steps[step] || profileStep;
  app.innerHTML = `<main class="onboarding-page"><header class="onboarding-top"><span class="brand">SEVEN</span><span>YOUR EXPERIENCE</span></header><div class="onboarding-progress" role="progressbar" aria-label="Personalization progress" aria-valuemin="1" aria-valuemax="4" aria-valuenow="${step}"><i style="width:${step * 25}%"></i></div><div class="onboarding-step-count">STEP ${String(step).padStart(2,"0")} <span>OF 04</span></div>${stepMarkup}</main>`;
  bindOnboarding();
}
function updateOnboardingAvatarUI() {
  const draft = state.onboardingDraft;
  document.querySelectorAll("[data-onboarding-avatar]").forEach(button => {
    const selected = draft.avatar === button.dataset.onboardingAvatar;
    button.classList.toggle("selected", selected);
    button.setAttribute("aria-pressed", String(selected));
  });
  const preview = document.querySelector(".onboarding-avatar-preview");
  if (preview) preview.innerHTML = profileAvatar({ name:draft.name, avatar:draft.avatar, color:"#d3131c" });
}
function updateOnboardingGenresUI() {
  const draft = state.onboardingDraft;
  document.querySelectorAll("[data-onboarding-genre]").forEach(button => {
    const selected = draft.favoriteGenres.includes(Number(button.dataset.onboardingGenre));
    button.classList.toggle("selected", selected);
    button.setAttribute("aria-pressed", String(selected));
    button.disabled = draft.favoriteGenres.length >= 3 && !selected;
  });
  const count = document.querySelector(".onboarding-choice-heading span");
  if (count) count.textContent = `${draft.favoriteGenres.length} of 3 selected`;
}
function updateOnboardingMixUI() {
  document.querySelectorAll("[data-onboarding-mix]").forEach(button => {
    const selected = state.onboardingDraft.contentMix === button.dataset.onboardingMix;
    button.classList.toggle("selected", selected);
    button.setAttribute("aria-pressed", String(selected));
  });
}
function updateOnboardingFamilyUI() {
  document.querySelectorAll("[data-onboarding-safe]").forEach(button => {
    const selected = state.onboardingDraft.familySafe === (button.dataset.onboardingSafe === "true");
    button.classList.toggle("selected", selected);
    button.setAttribute("aria-pressed", String(selected));
  });
}
function bindOnboarding() {
  const draft = state.onboardingDraft;
  document.querySelector("[data-onboarding-name]")?.addEventListener("input", event => { draft.name = event.currentTarget.value; });
  document.querySelector("[data-onboarding-next]")?.addEventListener("click", () => {
    draft.name = String(document.querySelector("[data-onboarding-name]")?.value || "").trim();
    if (!draft.name) { document.querySelector("[data-onboarding-error]").textContent = "Add a profile name to continue."; return; }
    void saveOnboardingProfile();
  });
  document.querySelectorAll("[data-onboarding-avatar]").forEach(button => button.addEventListener("click", () => { draft.avatar = button.dataset.onboardingAvatar; updateOnboardingAvatarUI(); }));
  document.querySelector("[data-onboarding-upload]")?.addEventListener("change", async event => {
    try { draft.avatar = await prepareUploadedAvatar(event.currentTarget.files?.[0]); updateOnboardingAvatarUI(); }
    catch (error) { document.querySelector("[data-onboarding-error]").textContent = error.message; }
  });
  document.querySelectorAll("[data-onboarding-genre]").forEach(button => button.addEventListener("click", () => {
    const id = Number(button.dataset.onboardingGenre), selected = new Set(draft.favoriteGenres);
    if (selected.has(id)) selected.delete(id); else if (selected.size < 3) selected.add(id);
    draft.favoriteGenres = [...selected]; updateOnboardingGenresUI();
  }));
  document.querySelectorAll("[data-onboarding-mix]").forEach(button => button.addEventListener("click", () => { draft.contentMix = button.dataset.onboardingMix; updateOnboardingMixUI(); }));
  document.querySelectorAll("[data-onboarding-safe]").forEach(button => button.addEventListener("click", () => {
    draft.familySafe = button.dataset.onboardingSafe === "true";
    if (draft.familySafe) draft.favoriteGenres = draft.favoriteGenres.filter(id => FAMILY_FRIENDLY_GENRES.has(id));
    updateOnboardingFamilyUI();
  }));
  document.querySelector("[data-onboarding-continue]")?.addEventListener("click", event => {
    const nextStep = Number(event.currentTarget.dataset.nextStep);
    if (Number(state.onboardingStep) === 4) void finishOnboarding();
    else void saveOnboardingChoices(nextStep);
  });
  document.querySelector("[data-onboarding-default]")?.addEventListener("click", event => {
    const button = event.currentTarget, step = Number(button.dataset.onboardingDefault);
    if (step === 1) {
      const profile = onboardingProfile();
      draft.name = profile?.name || state.user?.user_metadata?.display_name || state.user?.email?.split("@")[0] || "Main profile";
      draft.avatar = profile?.avatar || AVATAR_OPTIONS[0][1];
      void saveOnboardingProfile(button);
    } else if (step === 2) {
      draft.favoriteGenres = [];
      void saveOnboardingChoices(3, button);
    }
  });
  document.querySelector("[data-onboarding-back]")?.addEventListener("click", () => { state.onboardingStep = Math.max(1, Number(state.onboardingStep || 1) - 1); renderOnboarding(); });
}
async function persistOnboardingAccount() {
  if (!state.session?.access_token) throw new Error("Sign in again to save this profile.");
  persistLocalAccount();
  if(!window.SEVENSettingsSync) throw new Error("Settings sync is unavailable. Reopen SEVEN and try again.");
  await window.SEVENSettingsSync.save(state.account,{strict:true});
}
async function saveOnboardingProfile(submitButton = null) {
  const draft = state.onboardingDraft, profile = onboardingProfile(), error = document.querySelector("[data-onboarding-error]"), button = submitButton || document.querySelector("[data-onboarding-next]");
  if (!draft || !profile) { if (error) error.textContent = "This profile could not be loaded. Please try again."; return; }
  if (button) { button.disabled = true; button.textContent = submitButton ? "Keeping profile…" : "Saving profile…"; }
  profile.name = String(draft.name).trim().slice(0,24);
  profile.avatar = isProfileAvatar(draft.avatar) ? draft.avatar : AVATAR_OPTIONS[0][1];
  profile.color = "#d3131c";
  state.account.onboardingComplete = false;
  state.account.onboardingStep = 2;
  try { await persistOnboardingAccount(); state.onboardingStep = 2; renderOnboarding(); }
  catch (failure) {
    if (error) error.textContent = failure.message || "We couldn’t save your profile. Try again.";
    if (button) { button.disabled = false; button.innerHTML = submitButton ? `<span>${escapeHTML(button.dataset.defaultLabel)}</span><i aria-hidden="true">→</i>` : 'Continue <span aria-hidden="true">→</span>'; }
  }
}
async function saveOnboardingChoices(nextStep, submitButton = null) {
  const draft = state.onboardingDraft, profile = onboardingProfile(), error = document.querySelector("[data-onboarding-error]"), button = submitButton || document.querySelector("[data-onboarding-continue]");
  if (!draft || !profile) { if (error) error.textContent = "This profile could not be loaded. Please try again."; return; }
  if (button) { button.disabled = true; button.textContent = submitButton ? "Saving…" : "Saving your choices…"; }
  profile.preferences = { ...onboardingPreferences(profile), favoriteGenres:draft.favoriteGenres.slice(0,3), contentMix:["movies","series"].includes(draft.contentMix) ? draft.contentMix : "both", familySafe:draft.familySafe === true };
  state.account.onboardingComplete = false;
  state.account.onboardingStep = nextStep;
  try { await persistOnboardingAccount(); state.onboardingStep = nextStep; renderOnboarding(); }
  catch (failure) {
    if (error) error.textContent = failure.message || "We couldn’t save your choices. Try again.";
    if (button) { button.disabled = false; button.innerHTML = submitButton ? `<span>${escapeHTML(button.dataset.defaultLabel)}</span><i aria-hidden="true">→</i>` : 'Continue <span aria-hidden="true">→</span>'; }
  }
}
async function finishOnboarding(submitButton = null) {
  const draft = state.onboardingDraft, error = document.querySelector("[data-onboarding-error]"), submit = submitButton || document.querySelector("[data-onboarding-continue]");
  if (!draft || !state.session?.access_token) { if (error) error.textContent = "Sign in again to save this profile."; return; }
  const profile = onboardingProfile();
  if (!profile) { if (error) error.textContent = "This profile could not be loaded. Please try again."; return; }
  if (!String(draft.name || "").trim()) { if (error) error.textContent = "Add a profile name before continuing."; return; }
  if (submit) { submit.disabled = true; submit.textContent = submit.hasAttribute("data-onboarding-default") ? "Saving…" : "Saving your profile…"; }
  profile.name = String(draft.name).trim().slice(0,24);
  profile.avatar = isProfileAvatar(draft.avatar) ? draft.avatar : AVATAR_OPTIONS[0][1];
  profile.color = "#d3131c";
  profile.preferences = { ...onboardingPreferences(profile), favoriteGenres:draft.favoriteGenres.slice(0,3), contentMix:["movies","series"].includes(draft.contentMix) ? draft.contentMix : "both", familySafe:draft.familySafe === true };
  state.account.onboardingComplete = true;
  delete state.account.onboardingStep;
  if (state.account.googleProfileSetupPending === true) delete state.account.googleProfileSetupPending;
  if (state.account.socialProfileSetupPending === true) delete state.account.socialProfileSetupPending;
  try {
    await persistOnboardingAccount();
    state.catalogKey = null; state.catalogRequest = null; state.onboardingDraft = null;
    resetAppNavigation();
    state.route = "profiles"; render();
  } catch (failure) {
    state.account.onboardingComplete = false;
    state.account.onboardingStep = Number(state.onboardingStep) || 1;
    if (error) error.textContent = failure.message || "We couldn’t save your profile. Try again.";
    if (submit) { submit.disabled = false; submit.innerHTML = submit.hasAttribute("data-onboarding-default") ? `<span>${escapeHTML(submit.dataset.defaultLabel)}</span><i aria-hidden="true">→</i>` : 'Start watching <span aria-hidden="true">→</span>'; }
  }
}
function currentProfile() { const id = activeProfileId(); return id ? state.account?.profiles?.find(profile => profile.id === id) || null : null; }
function recentSearches(profile = currentProfile()) {
  if (!activeProfileId()) return [];
  if (Array.isArray(profile?.recentSearches)) return profile.recentSearches.filter(query => typeof query === "string" && query.trim());
  try { const raw = JSON.parse(localStorage.getItem(`seven-recent-searches-${activeProfileId()}`) || "[]"); return Array.isArray(raw) ? raw.filter(query => typeof query === "string" && query.trim()) : []; } catch { return []; }
}
async function addRecentSearch(query, profile = currentProfile()) {
  if (!activeProfileId()) return;
  const clean = typeof query === "string" ? query.trim() : "";
  if (clean.length < 2) return;
  const updated = [clean, ...recentSearches(profile).filter(item => item.toLowerCase() !== clean.toLowerCase())].slice(0, 12);
  if (profile) profile.recentSearches = updated;
  localStorage.setItem(`seven-recent-searches-${activeProfileId()}`, JSON.stringify(updated));
  if (state.user) await saveAccount();
}
async function removeRecentSearch(query, profile = currentProfile()) {
  if (!activeProfileId()) return;
  const clean = typeof query === "string" ? query.trim() : "";
  const updated = recentSearches(profile).filter(item => item.toLowerCase() !== clean.toLowerCase());
  if (profile) profile.recentSearches = updated;
  localStorage.setItem(`seven-recent-searches-${activeProfileId()}`, JSON.stringify(updated));
  if (state.user) await saveAccount();
}
async function clearRecentSearches(profile = currentProfile()) {
  if (!activeProfileId()) return;
  if (profile) profile.recentSearches = [];
  localStorage.removeItem(`seven-recent-searches-${activeProfileId()}`);
  if (state.user) await saveAccount();
}
function hiddenTitleKey(item) { return `${item.type}:${Number(item.id)}`; }
const feedbackUndoPending=new Set();
function restoreUndoItem(items,previous,index,key) { const next=(items||[]).filter(item=>hiddenTitleKey(item)!==key);if(previous)next.splice(Math.min(Math.max(0,index),next.length),0,previous);return next; }
async function undoHiddenTitle(ticket,record,hiddenBefore,likedBefore,hiddenIndex,likedIndex,featuredBefore) {
  const scope=undoActionScope(),key=hiddenTitleKey(record),pending=scope+":"+key,profileId=activeProfileId(),account=JSON.parse(JSON.stringify(state.account)),target=account.profiles.find(profile=>profile.id===profileId);
  if(!target||feedbackUndoPending.has(pending))throw Error("Wait for the current change to finish.");
  feedbackUndoPending.add(pending);
  try {
    target.hiddenTitles=restoreUndoItem(target.hiddenTitles,hiddenBefore,hiddenIndex,key);target.likedTitles=restoreUndoItem(target.likedTitles,likedBefore,likedIndex,key);
    if(state.session)await window.SEVENSettingsSync.save(account);
    if(!ticket.isCurrent()||undoActionScope()!==scope)return {changed:true};
    const profile=currentProfile();profile.hiddenTitles=restoreUndoItem(profile.hiddenTitles,hiddenBefore,hiddenIndex,key);profile.likedTitles=restoreUndoItem(profile.likedTitles,likedBefore,likedIndex,key);persistLocalAccount();
    for(const item of featuredBefore)if(!state.featuredPool.some(entry=>hiddenTitleKey(entry)===key)&&contentAllowed(item))state.featuredPool.push(item);
    await refreshUndoView();return {undone:true};
  } finally {feedbackUndoPending.delete(pending);}
}
function hiddenTitles() { return Array.isArray(currentProfile()?.hiddenTitles) ? currentProfile().hiddenTitles.filter(item => item?.type && item?.id) : []; }
function isHiddenTitle(item) { return hiddenTitles().some(hidden => hiddenTitleKey(hidden) === hiddenTitleKey(item)); }
function likedTitles() { return Array.isArray(currentProfile()?.likedTitles) ? currentProfile().likedTitles.filter(item => item?.type && item?.id) : []; }
function isLikedTitle(item) { return likedTitles().some(liked => hiddenTitleKey(liked) === hiddenTitleKey(item)); }
function hideAction() { return ""; }
function ratingAction(item) { if (!state.user) return ""; const liked = isLikedTitle(item); return `<div class="title-feedback"><span>Rate this title</span><div class="rate-buttons"><button type="button" class="rate-btn up ${liked ? "selected" : ""}" data-like-title aria-label="I like this"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 21h3V9H2v12zM22 10c0-1.1-.9-2-2-2h-6.3l1-4.6c.1-.5-.1-1-.5-1.3l-1.1-1c-.4-.4-1-.4-1.4 0L6 7v14h11c.8 0 1.5-.5 1.8-1.3l2.1-7c.1-.2.1-.4.1-.7v-2z"/></svg></button><button type="button" class="rate-btn down" data-hide-title aria-label="Not for me"><svg viewBox="0 0 24 24" aria-hidden="true" style="transform:rotate(180deg)"><path d="M2 21h3V9H2v12zM22 10c0-1.1-.9-2-2-2h-6.3l1-4.6c.1-.5-.1-1-.5-1.3l-1.1-1c-.4-.4-1-.4-1.4 0L6 7v14h11c.8 0 1.5-.5 1.8-1.3l2.1-7c.1-.2.1-.4.1-.7v-2z"/></svg></button></div><em class="rate-note">${liked ? "Thanks — recommendations updated." : ""}</em></div>`; }
async function likeTitle(item) {
  const profile = currentProfile();
  if (!profile) { if(state.account){state.route="profiles";render();return;} return showAuth(); }
  if(feedbackUndoPending.has(undoActionScope()+":"+hiddenTitleKey(item)))return;
  globalThis.window?.SEVENUndo?.begin("feedback:"+hiddenTitleKey(item));
  const key = hiddenTitleKey(item), existing = likedTitles().filter(liked => hiddenTitleKey(liked) !== key);
  if (isLikedTitle(item)) profile.likedTitles = existing;
  else profile.likedTitles = [{ type:item.type, id:Number(item.id), title:titleOf(item), poster_path:item.poster_path || null, release_date:item.release_date || item.first_air_date || null, vote_average:Number(item.vote_average) || 0, genreIds:item.genre_ids || (item.genres || []).map(genre => genre.id), likedAt:new Date().toISOString() }, ...existing];
  await saveAccount();
  render();
}
async function hideTitle(item) {
  const profile = currentProfile();
  if (!profile) { if(state.account){state.route="profiles";render();return;} return showAuth(); }
  const key = hiddenTitleKey(item);
  const scope=undoActionScope();if(feedbackUndoPending.has(scope+":"+key))return;
  const ticket=globalThis.window?.SEVENUndo?.begin("feedback:"+key),hiddenBefore=hiddenTitles().find(item=>hiddenTitleKey(item)===key),likedBefore=likedTitles().find(item=>hiddenTitleKey(item)===key),hiddenIndex=hiddenTitles().findIndex(item=>hiddenTitleKey(item)===key),likedIndex=likedTitles().findIndex(item=>hiddenTitleKey(item)===key),featuredBefore=state.featuredPool.filter(item=>hiddenTitleKey(item)===key);
  const record = { type:item.type, id:Number(item.id), title:titleOf(item), poster_path:item.poster_path || null, release_date:item.release_date || item.first_air_date || null, vote_average:Number(item.vote_average) || 0, genreIds:item.genre_ids || (item.genres || []).map(genre=>genre.id), hiddenAt:new Date().toISOString() };
  profile.hiddenTitles = [record, ...hiddenTitles().filter(hidden => hiddenTitleKey(hidden) !== key)];
  profile.likedTitles = likedTitles().filter(liked => hiddenTitleKey(liked) !== key);
  state.featuredPool = state.featuredPool.filter(featured => !isHiddenTitle(featured));
  if (isHiddenTitle(state.featured)) { state.featuredIndex = 0; state.featured = state.featuredPool[0] || null; }
  await saveAccount();
  if(undoActionScope()!==scope)return;
  globalThis.window?.SEVENUndo?.offer(ticket,"Title hidden.",()=>undoHiddenTitle(ticket,record,hiddenBefore,likedBefore,hiddenIndex,likedIndex,featuredBefore),()=>hiddenTitles().find(item=>hiddenTitleKey(item)===key)?.hiddenAt===record.hiddenAt&&!feedbackUndoPending.has(scope+":"+key));
  state.route = "home";
  scrollToTop();
  render();
}
async function restoreHiddenTitle(key) {
  const profile = currentProfile();
  if (!profile) { if(state.account){state.route="profiles";render();} return; }
  if(feedbackUndoPending.has(undoActionScope()+":"+key))return;
  globalThis.window?.SEVENUndo?.begin("feedback:"+key);
  profile.hiddenTitles = hiddenTitles().filter(item => hiddenTitleKey(item) !== key);
  await saveAccount();
  renderHiddenTitles();
}
function currentPreferences() { return { ...DEFAULT_PREFERENCES, ...(state.account?.preferences || {}), ...(currentProfile()?.preferences || {}), maturity:maturityForProfile(currentProfile()) }; }
function updateCurrentPreferences(values) { const profile = currentProfile(); if (profile) profile.preferences = { ...currentPreferences(), ...values, maturity:maturityForProfile({ ...profile, preferences:{ ...profile.preferences, ...values } }) }; }
function profileAvatar(profile) {
  const initial = profileGateInitial(profile);
  if (!isProfileAvatar(profile?.avatar)) return profileInitialAvatarMarkup(initial);
  return `<span class="profile-avatar profile-avatar-image" style="--profile-avatar-tone:var(--profile-avatar-tone-${initial.tone})"><img src="${escapeHTML(profileAvatarSource(profile.avatar))}" alt=""></span>`;
}
function profileInitialAvatarMarkup(initial, classes = "", letterClasses = "", letterAttributes = "") {
  return `<span class="profile-avatar profile-avatar-initial ${classes}" style="--profile-avatar-tone:var(--profile-avatar-tone-${initial.tone})" aria-hidden="true"><span class="profile-avatar-initial-letter ${letterClasses}" ${letterAttributes}>${escapeHTML(initial.letter)}</span></span>`;
}
function profileGateInitial(profile) {
  const value = String(profile?.id || profile?.name || "?");
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) hash = Math.imul(hash ^ value.charCodeAt(index), 16777619) >>> 0;
  return { tone:(hash % 6) + 1, letter:Array.from(String(profile?.name || "?").trim())[0] || "?" };
}
function profileAvatarSource(avatar) {
  const builtins = {
    "assets/avatars/red-panda.png":"assets/avatars/red-panda.webp",
    "assets/avatars/black-cat.png":"assets/avatars/black-cat.webp",
    "assets/avatars/astronaut.png":"assets/avatars/astronaut.webp",
    "assets/avatars/dino.png":"assets/avatars/dino.webp",
    "assets/avatars/duck.png":"assets/avatars/duck.webp",
    "assets/avatars/robot.png":"assets/avatars/robot.webp"
  };
  return builtins[avatar] || avatar;
}
function profileGateAvatar(profile) {
  const initial = profileGateInitial(profile);
  if (!isProfileAvatar(profile?.avatar)) return profileInitialAvatarMarkup(initial, "profile-gate-initial");
  const src = profileAvatarSource(profile.avatar);
  return '<span class="profile-avatar profile-avatar-image" style="--profile-avatar-tone:var(--profile-avatar-tone-' + initial.tone + ')" aria-hidden="true"><span class="profile-gate-avatar-fallback">' + escapeHTML(initial.letter) + '</span><img data-profile-gate-avatar src="' + escapeHTML(src) + '" alt="" width="512" height="512" decoding="async" loading="eager" fetchpriority="high"></span>';
}
function accountNavItem(tab, icon, label, active) { return `<button class="account-nav-item ${tab === active ? "active" : ""}" data-account-tab="${tab}" aria-current="${tab === active ? "page" : "false"}"><i aria-hidden="true">${icon}</i><span>${label}</span></button>`; }
function accountAction(icon, title, detail, action, value = "Open") { const settings = state.route === "profile-settings" && state.profileSettingsCategory !== "profile", element = settings ? "a href=\"#settings\" data-settings-action" : "button"; return `<${element} class="account-action-card" ${action}><i aria-hidden="true">${icon}</i><span><b>${t(title)}</b><small>${t(detail)}</small></span><em>${t(String(value))} ›</em></${settings ? "a" : "button"}>`; }
function parentAccessCodeAction() { const hasCode = parentAccessConfigured(); return `<a href="#settings" data-settings-action class="account-action-card profile-parent-code-action" data-change-parent-code><i aria-hidden="true">⌘</i><span><b>${t(hasCode ? "Change parent access code" : "Set parent access code")}</b><small>${t(hasCode ? "Confirm your current code before changing or turning it off." : "Protect profile and account settings without locking the profile picker.")}</small></span><em>${hasCode ? "Change" : "Set"} ›</em></a>`; }
function playbackPreferencesPanel(account, profile) { return `<section class="account-content-panel"><div class="account-content-heading"><span class="brand">PLAYBACK & ACCESS</span><h2>${t("Viewing preferences")}</h2><p>These choices apply only to ${escapeHTML(profile?.name || "this profile")}.</p></div><div class="settings-stack"><label class="account-toggle"><span>Autoplay next episode<small>Continue series automatically when available</small></span><input type="checkbox" data-pref="autoplayNext" ${account.preferences.autoplayNext !== false ? "checked" : ""}><i></i></label><label class="account-toggle"><span>Cinematic intro<small>Play the SEVEN ident when the app opens</small></span><input type="checkbox" data-pref="introEnabled" ${account.preferences.introEnabled !== false ? "checked" : ""}><i></i></label><label class="account-toggle"><span>Startup sound<small>Play the ident sound when a sound file is installed</small></span><input type="checkbox" data-pref="startupSound" ${startupSoundEnabled() ? "checked" : ""}><i></i></label><label class="account-toggle"><span>Autoplay spotlight<small>Rotate featured titles on Home</small></span><input type="checkbox" data-pref="autoplayPreviews" ${account.preferences.autoplayPreviews !== false ? "checked" : ""}><i></i></label><label class="account-toggle"><span>New episode alerts<small>Notify me when a show in Favourites has a new episode</small></span><input type="checkbox" data-pref="episodeAlerts" ${account.preferences.episodeAlerts === true ? "checked" : ""}><i></i></label><div class="account-selects"><label class="account-select">Maturity setting<select data-pref="maturity" ${!profile?.kids ? "disabled" : ""}><option ${account.preferences.maturity === "Kids" ? "selected" : ""}>Kids</option><option ${account.preferences.maturity === "13+" ? "selected" : ""}>13+</option><option ${account.preferences.maturity === "16+" ? "selected" : ""}>16+</option><option ${account.preferences.maturity === "18+" ? "selected" : ""}>18+</option></select></label><label class="account-select">Video player<select data-pref="playerProvider">${playerProviderOptionsHTML(account.preferences.playerProvider)}</select></label><label class="account-select">Display language<select data-pref="language"><option ${account.preferences.language === "English" ? "selected" : ""}>English</option><option ${account.preferences.language === "Arabic" ? "selected" : ""}>Arabic</option><option ${account.preferences.language === "French" ? "selected" : ""}>French</option></select></label></div></section>`; }
function accountPanel(account, profile, tab) {
  if (tab === "playback") return playbackPreferencesPanel(account, profile);
  if (tab === "activity") return `<section class="account-content-panel"><div class="account-content-heading"><span class="brand">YOUR SEVEN</span><h2>${escapeHTML(profile?.name || "Your")} activity</h2><p>Everything this profile has saved, watched, rated, or hidden.</p></div><div class="account-action-grid">${accountAction("◴", "Profile stats", "Watch time, streaks, genres, and completed titles", "data-profile-stats")}${accountAction("♥", "Favourites", `Movies and series saved by ${escapeHTML(profile?.name || "this profile")}`, "data-my-list")}${accountAction("▤", "Viewing activity", "Review or remove watched titles", "data-view-history")}${accountAction("★", "Your ratings", "Titles used to shape recommendations", "data-liked-titles", likedTitles().length || "View")}${accountAction("⊘", "Not for me", "Bring hidden titles back into browse rows", "data-hidden-titles", hiddenTitles().length || "View")}</div></section>`;
  if (tab === "security") return `<section class="account-content-panel"><div class="account-content-heading"><span class="brand">ACCOUNT & DEVICE</span><h2>${t("Security and privacy")}</h2><p>Manage this device and your account credentials.</p></div><div class="account-security-layout"><div class="account-action-grid">${globalThis.window?.SEVENDevices?.isMain(profile) ? accountAction("▣", "Manage devices", "View signed-in devices and revoke access", "data-manage-devices", "Manage") : ""}${accountAction("⌁", "Change password", "Confirm your current password before setting a new one", "data-change-password", "Change")}${accountAction("⌂", "Install SEVEN", "Add SEVEN to this device’s Home Screen", "data-install-seven", "Install")}${accountAction("⌫", "Clear viewing history", `Remove activity for ${escapeHTML(profile?.name || "this profile")}`, "data-clear-history", "Clear")}</div></div></section>`;
  const profiles = account.profiles.map(item => `<div class="profile-card ${item.id === profile?.id ? "active" : ""}"><button data-select-profile="${item.id}">${profileAvatar(item)}<b>${escapeHTML(item.name)}</b><small>${item.kids ? "Kids" : "Standard"}</small></button><button class="profile-edit" data-edit-profile="${item.id}" aria-label="Edit ${escapeHTML(item.name)}">✎</button></div>`).join("");
  const profileAdd = account.profiles.length < 5 ? `<button class="profile-add" data-add-profile><span>+</span><b>Add profile</b></button>` : "";
  return `<section class="account-content-panel account-profiles-panel"><div class="account-content-heading"><span class="brand">PROFILES</span><h2>${t("Who’s watching?")}</h2><p>Choose a profile, or edit its avatar, PIN, and maturity settings.</p></div><div class="profiles">${profiles}${profileAdd}</div></section>`;
}
function accountHub() {
  const account = { ...(state.account || defaultAccount()), preferences:currentPreferences() }, profile = currentProfile(), tab = state.accountTab || "profiles", navOpen = state.accountSidebarOpen !== false;
  return `${header()}<main class="account-page account-workspace-page"><div class="account-page-top"><button class="account-back" data-account-back>‹ ${t("Browse")}</button><div class="account-heading"><span class="brand">SEVEN ACCOUNT</span><h1>${t("Account")}</h1><p>${escapeHTML(state.user?.email || "Signed in")}</p></div><div class="account-active-profile">${profileAvatar(profile)}<span><b>${escapeHTML(profile?.name || "Profile")}</b><small>${t("Watching now")}</small></span></div></div><div class="account-workspace ${navOpen ? "nav-open" : "nav-closed"}"><aside class="account-sidebar" aria-label="Account categories"><button class="account-nav-toggle" data-toggle-account-nav aria-label="${navOpen ? "Collapse" : "Expand"} account categories">☰ <span>${t("Categories")}</span></button><nav>${accountNavItem("profiles", "◉", t("Profiles"), tab)}${accountNavItem("activity", "▦", t("Your SEVEN"), tab)}${accountNavItem("playback", "▷", t("Playback"), tab)}${accountNavItem("security", "⌾", t("Security"), tab)}</nav></aside><div class="account-workspace-content">${accountPanel(account, profile, tab)}</div></div></main>`;
}
function showProfileEditor(id = "", returnRoute = "account", initialCategory = "profile") {
  const existing = state.account.profiles.find(profile => profile.id === id);
  if (!existing && state.account.profiles.length >= 5) return;
  state.profileDraft = existing ? { ...existing } : { id:`profile-${Date.now()}`, name:"", color:PROFILE_COLORS[state.account.profiles.length % PROFILE_COLORS.length], kids:false };
  state.profileEditorIsNew = !existing;
  state.profileSettingsReturn = returnRoute;
  state.profileSettingsCategory = initialCategory;
  state.profileFormReturnCategory = null;
  state.route = "profile-settings"; scrollToTop(); render();
}
function profileCategoryRow(id, title, detail) {
  const icons = { profiles:"users", profile:"user-edit", family:"shield", playback:"play-circle", language:"globe", activity:"stats", security:"lock" };
  return `<a href="#settings" class="profile-category-row" data-profile-category="${id}"><i class="settings-leading-icon" data-settings-icon="${icons[id] || "users"}" aria-hidden="true"></i><span class="profile-category-copy"><b>${t(title)}</b><small>${t(detail)}</small></span><svg class="profile-category-arrow" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 5 7 7-7 7"/></svg></a>`;
}
function profileSignoutRow() { return `<button class="profile-category-row settings-signout-row" type="button" data-signout><i class="settings-leading-icon" data-settings-icon="exit" aria-hidden="true"></i><span class="profile-category-copy"><b>Sign out</b><small>Sign out of your SEVEN account on this device</small></span></button>`; }
function profileSettingsHome(profile, isNew) {
  return `<section class="profile-settings-hub"><header class="profile-settings-intro collection-page-heading"><div class="collection-heading-copy"><h1>${t("Settings")}</h1></div></header><section class="profile-hub-hero"><button class="profile-hub-avatar" data-profile-category="profile" aria-label="Edit ${escapeHTML(profile.name || "profile")}">${profileAvatar(profile)}</button><div class="profile-hub-identity"><h2>${escapeHTML(profile.name || "New profile")}</h2><p>${t(profile.kids ? "Kids profile" : "Standard profile")}</p></div><button class="profile-hub-switch" type="button" data-switch-profile>${t("Switch profile")}</button></section><div class="profile-settings-groups"><section class="profile-settings-group"><div class="profile-settings-group-heading"><h3>${t("Profile & parental controls")}</h3></div><div class="profile-category-list">${profileCategoryRow("profiles", "Manage profiles", "Add or edit who can watch")}${profileCategoryRow("profile", "Edit this profile", "Name and avatar")}${profileCategoryRow("family", "Family controls", "Maturity, title restrictions, and kids mode")}</div></section><section class="profile-settings-group"><div class="profile-settings-group-heading"><h3>${t("Viewing experience")}</h3></div><div class="profile-category-list">${profileCategoryRow("playback", "Playback", "Autoplay and episode alerts")}${profileCategoryRow("language", "Language & display", "Language used throughout SEVEN")}</div></section><section class="profile-settings-group"><div class="profile-settings-group-heading"><h3>${t("Activity & privacy")}</h3></div><div class="profile-category-list">${profileCategoryRow("activity", "Your SEVEN activity", "Stats, favourites, and viewing history")}${profileCategoryRow("security", "Privacy & security", "Profile PIN, device, and account actions")}</div></section>${isNew ? `<p class="profile-hub-note">Finish your profile details, then save to add it to this account.</p>` : `<section class="profile-settings-group profile-settings-signout">${profileSignoutRow()}</section>`}</div></section>`;
}
function iosDnsProtectionCard() {
  return `<section class="profile-pin-card dns-filtering-card"><span class="brand">OPTIONAL · IPHONE-WIDE</span><h2>Block known ad domains</h2><p>SEVEN blocks many player pop-ups. For broader filtering, use AdGuard’s free public DNS profile on iPhone. It can reduce requests to known ad and tracker domains, but cannot catch every ad.</p><small>On the official page, choose the Default server and download its iOS profile. Then review and install it in Settings. This changes DNS for the whole iPhone, not just SEVEN, and may affect playback.</small><a class="dns-filtering-link" href="https://adguard-dns.io/en/public-dns.html" target="_blank" rel="noopener noreferrer">View iPhone DNS setup <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 4h6v6m0-6-9 9"/><path d="M18 13v6a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h6"/></svg></a></section>`;
}
function installSevenSettingsAction() { return isInstalledPWA ? "" : `<a class="account-action-card" data-install-seven href="${DOWNLOAD_URL}" rel="noopener"><i aria-hidden="true">⌂</i><span><b>${t("Install SEVEN")}</b><small>${t("Add SEVEN to this device’s Home Screen")}</small></span><em>${t("Install")} ›</em></a>`; }
function profileEditorInitial(name) {
  const value = String(name || "").trim(), letter = Array.from(value)[0] || "?";
  return { letter, tone:profileGateInitial({ name:value || "?" }).tone };
}
function profileEditorFaceMarkup(avatar, name) {
  if (isProfileAvatar(avatar)) return `<span class="profile-editor-avatar-image"><img src="${escapeHTML(profileAvatarSource(avatar))}" width="512" height="512" alt="" decoding="async"></span>`;
  const initial = profileEditorInitial(name);
  return profileInitialAvatarMarkup(initial, "profile-editor-avatar-initial", "profile-editor-initial-letter", "data-profile-initial");
}
function profileEditorInitialSelection(profile, isNew) {
  if (!isNew) return isProfileAvatar(profile?.avatar) ? profile.avatar : null;
  const used = new Set((state.account?.profiles || []).filter(item => item.id !== profile?.id).map(item => item.avatar).filter(isProfileAvatar));
  return AVATAR_OPTIONS.find(([, avatar]) => !used.has(avatar))?.[1] || AVATAR_OPTIONS[0]?.[1] || null;
}
function profileEditorFormMarkup(profile, isNew, canRemove) {
  const selectedAvatar = profileEditorInitialSelection(profile, isNew), isPreset = AVATAR_OPTIONS.some(([, path]) => path === profile.avatar), customAvatar = !isNew && isProfileAvatar(profile.avatar) && !isPreset && !RETIRED_AVATAR_SOURCES.has(profile.avatar);
  const avatarTiles = AVATAR_OPTIONS.map(([, path], index) => `<button type="button" role="radio" class="profile-editor-avatar-choice ${selectedAvatar === path ? "selected" : ""}" data-avatar-choice="preset-${index}" aria-label="Avatar ${index + 1}" aria-checked="${selectedAvatar === path}"><span class="profile-editor-avatar-face">${profileEditorFaceMarkup(path, profile.name)}</span></button>`).join("")
    + (customAvatar ? `<button type="button" role="radio" class="profile-editor-avatar-choice selected" data-avatar-choice="current" aria-label="Avatar ${AVATAR_OPTIONS.length + 1}" aria-checked="true"><span class="profile-editor-avatar-face">${profileEditorFaceMarkup(profile.avatar, profile.name)}</span></button>` : "");
  const avatarCount = AVATAR_OPTIONS.length + (customAvatar ? 1 : 0);
  const avatarColumns = Math.min(6, avatarCount <= 6 ? avatarCount : Math.ceil(avatarCount / 2));
  const avatarGridWidth = avatarColumns * 96 - 6;
  const counterVisible = String(profile.name || "").length >= 19;
  return `<main class="profile-editor-route profile-settings-redesign" data-profile-editor><div class="profile-editor-column"><header class="profile-editor-topbar"><button type="button" class="profile-editor-cancel" data-profile-form-cancel>Cancel</button><h1>${isNew ? "New profile" : "Edit profile"}</h1></header><form id="profile-settings-form" class="profile-editor-form" novalidate><div class="profile-editor-content"><div class="profile-editor-preview" data-avatar-preview aria-hidden="true"><span class="profile-editor-avatar-face">${profileEditorFaceMarkup(selectedAvatar, profile.name)}</span></div><div class="profile-editor-name"><label class="profile-editor-visually-hidden" for="profile-editor-name">Profile name</label><input id="profile-editor-name" name="name" type="text" required maxlength="24" value="${escapeHTML(profile.name)}" placeholder="Profile name" aria-label="Profile name" aria-describedby="profile-editor-field-error profile-editor-counter" autocapitalize="words" autocomplete="off" enterkeyhint="done"><span class="profile-editor-underline" aria-hidden="true"></span><div class="profile-editor-field-meta"><p id="profile-editor-field-error" class="profile-editor-field-error" role="status" aria-live="polite"></p><span id="profile-editor-counter" class="profile-editor-counter" ${counterVisible ? "" : "hidden"}>${String(profile.name || "").length} / 24</span></div></div><section class="profile-editor-avatar-picker" aria-labelledby="profile-editor-avatar-title" style="--profile-editor-avatar-grid-width:${avatarGridWidth}px"><h2 id="profile-editor-avatar-title">Choose an avatar</h2><div class="profile-editor-avatar-grid" role="radiogroup" aria-labelledby="profile-editor-avatar-title">${avatarTiles}</div></section>${canRemove ? `<button type="button" class="profile-editor-delete" data-remove-profile>Delete profile</button>` : ""}</div><div class="profile-editor-actions"><p class="profile-editor-save-error" role="status" aria-live="polite"></p><button type="submit" class="primary profile-editor-submit" disabled><span class="profile-editor-submit-label">${isNew ? "Create profile" : "Save changes"}</span><i class="profile-editor-submit-progress" aria-hidden="true"></i></button></div></form></div></main>`;
}
function profileEditorSettingsMarkup(profile, canRemove, backLabel) {
  const full = profileEditorFormMarkup(profile, false, canRemove), start = full.indexOf('<form id="profile-settings-form"'), end = full.indexOf("</form>", start) + "</form>".length;
  const form = full.slice(start, end).replace('class="profile-editor-form"', 'class="profile-editor-form profile-editor-settings-form"');
  const back = `<button type="button" class="profile-category-back" data-profile-form-cancel data-settings-back><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m15 18-6-6 6-6"/></svg>${t(backLabel)}</button>`;
  return `${header()}<main class="profile-settings-page profile-settings-mobile-first profile-settings-redesign settings-screen profile-settings-edit-page" data-settings-category="profile"><div class="profile-settings-container"><div class="profile-settings-detail-page"><header class="profile-settings-page-heading">${back}<div class="collection-heading-copy"><h1>${t("Edit profile")}</h1></div></header>${form}</div></div></main>`;
}
function profileSettingsDetail(profile, category, preferences, isNew) {
  preferences = { ...preferences, maturity:maturityForProfile(profile) };
  const canRemove = !isNew && state.account.profiles.length > 1 && profile.id !== (globalThis.window?.SEVENDevices?.mainId() || "main"), save = `<div class="profile-settings-actions"><button class="primary" type="submit">${t(isNew ? "Create profile" : "Save changes")}</button></div>`;
  if (category === "profiles") { const profiles = state.account.profiles.map(item => `<button class="profile-manager-card ${item.id === activeProfileId() ? "current" : ""}" data-manage-profile="${item.id}" ${item.id === activeProfileId() ? 'aria-current="true"' : ""}>${profileAvatar(item)}<b>${escapeHTML(item.name)}</b><small>${item.kids ? "Kids" : "Standard"}${item.id === activeProfileId() ? " · Current" : ""}</small></button>`).join(""); return `<section class="profile-manager"><div class="profile-manager-grid">${profiles}</div>${state.account.profiles.length < 5 ? `<button type="button" class="profile-manager-add" data-add-profile-mobile><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg><span>Add profile</span></button>` : ""}<p>Add up to five profiles, each with its own viewing preferences and PIN.</p></section>`; }
  if (category === "profile") return `<form id="profile-settings-form" class="profile-settings-form"><section class="profile-detail-card"><span class="brand">PROFILE</span><div class="profile-mobile-identity"><div class="profile-settings-avatar" data-avatar-preview>${profileAvatar(profile)}</div><button class="profile-avatar-change" type="button" data-toggle-avatar-picker aria-expanded="false" aria-controls="avatar-choices">✎</button><label class="profile-name-field">Profile name<input name="name" required maxlength="24" value="${escapeHTML(profile.name)}" placeholder="Profile name"></label><small class="profile-name-hint">This name appears in the profile picker.</small></div><section class="profile-avatar-chooser" id="avatar-choices" hidden><span class="brand">CHOOSE AN AVATAR</span><div class="profile-avatar-grid">${AVATAR_OPTIONS.map(([name, path]) => `<button type="button" data-avatar-option="${path}" class="${profile.avatar === path ? "selected" : ""}" aria-label="Choose ${name}"><img src="${profileAvatarSource(path)}" alt="${name}"><span>${name}</span></button>`).join("")}<label class="profile-avatar-upload"><input type="file" accept="image/png,image/jpeg,image/webp" data-avatar-upload><span>＋</span><b>Upload photo</b></label></div></section></section><p class="form-error profile-settings-error" id="profile-error"></p>${save}</form>${canRemove ? `<section class="profile-danger-zone"><h2>Remove this profile</h2><p>Its preferences and profile-only data will be deleted from this account.</p>${accountAction("×", "Delete profile", `Delete ${escapeHTML(profile.name)} and its preferences`, "data-remove-profile", "Delete")}</section>` : ""}`;
  if (category === "family") { const blocked = restrictedTitles(profile), parentCode = `<section class="profile-pin-card parent-access-card family-parent-code"><h2>${t("Parent access code")}</h2><p>${state.account?.parentPinHash ? "This code opens account and profile settings only. It never locks the profile chooser." : "Set a code to protect account and profile settings without locking a profile."}</p><label class="profile-pin-field">${t(state.account?.parentPinHash ? "Change parent access code" : "Set parent access code")}<input name="parentPin" type="password" inputmode="numeric" autocomplete="new-password" pattern="[0-9]{4,8}" minlength="4" maxlength="8" placeholder="${state.account?.parentPinHash ? "Leave blank to keep current code" : "4–8 digits"}"></label>${state.account?.parentPinHash ? `<label class="profile-remove-pin"><input type="checkbox" name="removeParentPin"> Turn off parent access code</label>` : ""}</section>`; return `<form id="profile-settings-form"><section class="profile-detail-card family-controls"><span class="brand">FAMILY CONTROLS</span><label class="profile-mobile-row profile-mobile-toggle"><i aria-hidden="true">♙</i><span><b>${t("Kids profile")}</b><small>Use child-friendly browsing and stricter content filtering.</small></span><input name="kids" type="checkbox" ${profile.kids ? "checked" : ""}><em></em></label><label class="profile-mobile-row profile-mobile-select"><i aria-hidden="true">◈</i><span><b>${t("Maturity rating")}</b><small>Uses US movie and TV classifications. Unrated titles are hidden. Kids off always allows 18+.</small></span><select name="maturity" ${!profile.kids ? "disabled" : ""}><option ${preferences.maturity === "Kids" ? "selected" : ""}>Kids</option><option ${preferences.maturity === "13+" ? "selected" : ""}>13+</option><option ${preferences.maturity === "16+" ? "selected" : ""}>16+</option><option ${preferences.maturity === "18+" ? "selected" : ""} ${profile.kids ? "disabled" : ""}>18+</option></select></label><div class="screen-time-rows ${profile.kids ? "" : "row-disabled"}"><label class="profile-mobile-row profile-mobile-toggle"><i aria-hidden="true">⏱</i><span><b>${t("Screen time limit")}</b><small>${profile.kids ? "Limit how long this profile can watch each day." : "Turn on Kids profile to use screen time limits."}</small></span><input name="screenTimeEnabled" type="checkbox" ${profile.kids && profile.screenTime?.enabled ? "checked" : ""} ${profile.kids ? "" : "disabled"}"><em></em></label><label class="profile-mobile-row profile-mobile-select"><i aria-hidden="true">◔</i><span><b>${t("Daily limit")}</b><small>Minutes of screen time per day.</small></span><select name="screenTimeMinutes" ${profile.kids ? "" : "disabled"}>${[30, 60, 90, 120, 180].map(minutes => `<option value="${minutes}" ${Number(profile.screenTime?.minutes || 60) === minutes ? "selected" : ""}>${minutes} min</option>`).join("")}</select></label></div><label class="profile-mobile-row profile-mobile-toggle"><i aria-hidden="true">♥</i><span><b>Extra family-safe filtering</b><small>Hide intense crime, war, mystery, thriller, and horror titles.</small></span><input name="familySafe" type="checkbox" ${preferences.familySafe === true ? "checked" : ""}><em></em></label><label class="profile-mobile-row profile-mobile-toggle"><i aria-hidden="true">◐</i><span><b>Block scary titles</b><small>Hide horror, thriller, and mystery titles from browsing.</small></span><input name="blockScary" type="checkbox" ${preferences.blockScary === true ? "checked" : ""}><em></em></label><label class="profile-mobile-row profile-mobile-toggle"><i aria-hidden="true">⌕</i><span><b>Allow title search</b><small>Turn off search to keep this profile’s browsing simple.</small></span><input name="searchEnabled" type="checkbox" ${preferences.searchEnabled !== false ? "checked" : ""}><em></em></label>${parentCode}</section><section class="profile-detail-card family-restrictions"><span class="brand">TITLE RESTRICTIONS</span><h2>Block specific titles</h2><p>Blocked titles disappear from Home, search, collections, and catalogs for this profile.</p>${isNew ? `<p class="family-restriction-note">Create this profile before adding title restrictions.</p>` : `<label class="family-title-search">Find a title to block<span><input id="family-title-search" placeholder="Search titles" maxlength="80" autocomplete="off"><button type="button" data-family-search>Find</button></span></label><div class="family-title-results" id="family-title-results" hidden></div><div class="family-blocked-list">${blocked.length ? blocked.map(item => `<article><img src="${item.posterPath ? TMDB_IMAGE + escapeHTML(item.posterPath) : POSTER_FALLBACK}" alt=""><span><b>${escapeHTML(item.title)}</b><small>${item.type === "tv" ? "Series" : "Movie"}</small></span><button type="button" data-unblock-title="${item.type}:${item.id}">Allow</button></article>`).join("") : `<small class="family-restriction-note">No titles are blocked on this profile.</small>`}</div>`}</section><p class="form-error profile-settings-error" id="profile-error"></p>${save}</form>`; }
  if (category === "playback") { return `<form id="profile-settings-form" class="profile-settings-form"><section class="profile-detail-card"><span class="brand">PLAYBACK</span><h2 class="profile-settings-card-title">Playback behavior</h2><label class="profile-mobile-row profile-mobile-toggle"><span><b>${t("Autoplay next episode")}</b><small>Continue a series automatically when an episode ends.</small></span><input name="autoplayNext" type="checkbox" ${preferences.autoplayNext !== false ? "checked" : ""}><em></em></label><label class="profile-mobile-row profile-mobile-toggle"><span><b>${t("Cinematic intro")}</b><small>Play the SEVEN ident when this profile opens the app.</small></span><input name="introEnabled" type="checkbox" ${preferences.introEnabled !== false ? "checked" : ""}><em></em></label><label class="profile-mobile-row profile-mobile-toggle"><span><b>${t("Autoplay spotlight")}</b><small>Rotate featured titles automatically on Home.</small></span><input name="autoplayPreviews" type="checkbox" ${preferences.autoplayPreviews !== false ? "checked" : ""}><em></em></label><label class="profile-mobile-row profile-mobile-toggle"><span><b>${t("New episode alerts")}</b><small>Notify you when a series in Favourites has a new episode.</small></span><input name="episodeAlerts" type="checkbox" ${preferences.episodeAlerts === true ? "checked" : ""}><em></em></label><div class="profile-settings-subsection"><h2 class="profile-settings-card-title">Preferred video source</h2><label class="profile-mobile-row profile-mobile-select"><span><b>${t("Preferred player")}</b><small>Choose which available source opens first.</small></span><select name="playerProvider" class="preferred-player-select">${playerProviderOptionsHTML(preferences.playerProvider)}</select></label></div></section><p class="form-error profile-settings-error" id="profile-error"></p>${save}</form>`; }
  if (category === "language") return `<form id="profile-settings-form" class="profile-settings-form"><section class="profile-detail-card"><span class="brand">LANGUAGE & DISPLAY</span><h2 class="profile-settings-card-title">App language</h2><label class="profile-mobile-row profile-mobile-select"><span><b>${t("Display language")}</b><small>Choose the language used throughout SEVEN.</small></span><select name="language"><option ${preferences.language === "English" ? "selected" : ""}>English</option><option ${preferences.language === "Arabic" ? "selected" : ""}>Arabic</option><option ${preferences.language === "French" ? "selected" : ""}>French</option></select></label><div class="profile-settings-subsection"><h2 class="profile-settings-card-title">Browse preferences</h2><label class="profile-mobile-row profile-mobile-toggle"><span><b>${t("Show movies")}</b><small>Include films in Home, search, and browse rows.</small></span><input name="moviesEnabled" type="checkbox" ${preferences.moviesEnabled !== false ? "checked" : ""}><em></em></label><label class="profile-mobile-row profile-mobile-toggle"><span><b>${t("Show series")}</b><small>Include series in Home, search, and browse rows.</small></span><input name="seriesEnabled" type="checkbox" ${preferences.seriesEnabled !== false ? "checked" : ""}><em></em></label></div></section><p class="form-error profile-settings-error" id="profile-error"></p>${save}</form>`;
  if (category === "activity") return `<section class="profile-detail-card"><div class="profile-category-actions">${accountAction("◴", "Profile stats", "Watch time, streaks, genres, and completed titles", "data-profile-stats")}${accountAction("♥", "Favourites", "Movies and series saved by this profile", "data-my-list")}${accountAction("▤", "Viewing activity", "Review or remove watched titles", "data-view-history")}${accountAction("★", "Your ratings", "Titles shaping recommendations", "data-liked-titles")}${accountAction("⊘", "Not for me", "Restore titles hidden from browse rows", "data-hidden-titles", hiddenTitles().length || "View")}</div></section>`;
  if (profile.kids) return `<section class="profile-detail-card"><span class="brand">PRIVACY & SECURITY</span><form id="profile-settings-form"><section class="profile-pin-card parent-access-card"><h2>${t("Parent access code")}</h2><p>${state.account?.parentPinHash ? "This code protects profile and account settings for 15 minutes after it is entered. Kids profiles do not use a profile-picker PIN." : "Set one code to protect kids settings and profile management on shared devices."}</p><label class="profile-pin-field">${t(state.account?.parentPinHash ? "Change parent access code" : "Set parent access code")}<input name="parentPin" type="password" inputmode="numeric" autocomplete="new-password" pattern="[0-9]{4,8}" minlength="4" maxlength="8" placeholder="${state.account?.parentPinHash ? "Leave blank to keep current code" : "Optional: 4–8 digits"}"></label>${state.account?.parentPinHash ? `<label class="profile-remove-pin"><input type="checkbox" name="removeParentPin"> Turn off parent access code</label>` : ""}</section><p class="form-error profile-settings-error" id="profile-error"></p>${save}</form><div class="profile-category-actions">${installSevenSettingsAction()}${accountAction("⌫", "Clear viewing history", "Remove activity for this profile", "data-clear-history", "Clear")}</div></section>`;
  return `<section class="profile-detail-card"><span class="brand">PRIVACY & SECURITY</span><form id="profile-settings-form"><section class="profile-pin-card"><h2>${t("Profile PIN")}</h2><p>Keep this profile private on shared devices.</p><label class="profile-pin-field">${t(profile.pinHash ? "Change profile PIN" : "Set a profile PIN")}<input name="pin" type="password" inputmode="numeric" autocomplete="new-password" pattern="[0-9]{4,8}" minlength="4" maxlength="8" placeholder="${profile.pinHash ? "Leave blank to keep current PIN" : "Optional: 4–8 digits"}"></label>${profile.pinHash ? `<label class="profile-remove-pin"><input type="checkbox" name="removePin"> Remove PIN protection</label>` : ""}</section><section class="profile-pin-card parent-access-card"><h2>${t("Parent access code")}</h2><p>${state.account?.parentPinHash ? "This code protects profile and account settings for 15 minutes after it is entered." : "Set one code to protect profile and account settings on shared devices."}</p><label class="profile-pin-field">${t(state.account?.parentPinHash ? "Change parent access code" : "Set parent access code")}<input name="parentPin" type="password" inputmode="numeric" autocomplete="new-password" pattern="[0-9]{4,8}" minlength="4" maxlength="8" placeholder="${state.account?.parentPinHash ? "Leave blank to keep current code" : "Optional: 4–8 digits"}"></label>${state.account?.parentPinHash ? `<label class="profile-remove-pin"><input type="checkbox" name="removeParentPin"> Turn off parent access code</label>` : ""}</section><p class="form-error profile-settings-error" id="profile-error"></p>${save}</form><div class="profile-category-actions">${installSevenSettingsAction()}${accountAction("⌫", "Clear viewing history", "Remove activity for this profile", "data-clear-history", "Clear")}</div></section>`;
}
function confirmProfileEditorDiscard() {
  return window.SEVENSettingsUI.confirm("Your profile changes haven’t been saved.", { title:"Discard changes?", confirmLabel:"Discard", cancelLabel:"Keep editing" });
}
function cleanupProfileEditorListeners() {
  state.profileEditorViewportCleanup?.(); state.profileEditorViewportCleanup = null;
  state.profileEditorDirtyCheck = null; state.profileEditorSaving = false; state.profileEditorEscapeHandler = null;
}
function returnFromProfileEditor(savedNotice = "") {
  const returnCategory = state.profileFormReturnCategory;
  const settingsEdit = state.profileEditorIsNew !== true && ["home", "profiles"].includes(returnCategory);
  cleanupProfileEditorListeners();
  if (settingsEdit) {
    const previousIndex = appNavigationIndex - 1;
    const previousSnapshot = appRouteSnapshots.get(previousIndex);
    if (previousSnapshot?.route === "profile-settings" && previousSnapshot.values.profileSettingsCategory === returnCategory) {
      const active = currentProfile();
      previousSnapshot.values.profileDraft = active ? { ...active } : previousSnapshot.values.profileDraft;
      settingsToastAfterTransition = savedNotice;
      const request = markSettingsPageTransition("back");
      request.restoreScroll = { x:previousSnapshot.scrollX, y:previousSnapshot.scrollY };
      history.back();
      return;
    }
    const active = currentProfile();
    state.profileDraft = active ? { ...active } : state.profileDraft;
    state.profileEditorIsNew = false;
    state.profileSettingsCategory = returnCategory;
    state.profileFormReturnCategory = null;
    settingsToastAfterTransition = savedNotice;
    markSettingsPageTransition("back");
    renderProfileSettings();
    return;
  }
  state.profileDraft = null; state.profileEditorIsNew = null; state.profileSettingsCategory = null; state.profileFormReturnCategory = null;
  if (!activeProfileId()) { state.profileSettingsReturn = null; state.route = "profiles"; }
  else if (returnCategory) { state.route = "profile-settings"; state.profileSettingsCategory = returnCategory; }
  else { state.route = state.profileSettingsReturn || "account"; state.profileSettingsReturn = null; }
  render(); scrollToTop();
}
function removeProfileFromState(profileId) {
  const wasActive=activeProfileId()===profileId;
  const prefix=`seven-progress-${profileId}-`;
  Object.keys(localStorage).filter(key=>key.startsWith(prefix)).forEach(key=>localStorage.removeItem(key));
  state.accountProgress=state.accountProgress.filter(item=>!item.key?.startsWith(prefix));
  if (typeof progressOutbox !== "undefined" && progressOutbox.items) { progressOutbox.items=progressOutbox.items.filter(item=>item.profileId!==profileId && !item.contentKey?.startsWith(prefix)); saveProgressOutbox(); }
  if (typeof queueProgressDeleteProfile === "function") queueProgressDeleteProfile(profileId);
  state.account.profiles=state.account.profiles.filter(item=>item.id!==profileId);
  if(wasActive){clearActiveProfileChoice();state.accountProgress=[];state.myList=[];hydrateWatchlist();}
  return wasActive;
}
async function requestProfileEditorCancel() {
  if (state.profileEditorSaving) return;
  const dirty = Boolean(state.profileEditorDirtyCheck?.());
  if (dirty && !await confirmProfileEditorDiscard()) return;
  if (dirty) state.profileDiscardConfirmed = true;
  const settingsEdit = state.profileEditorIsNew !== true && ["home", "profiles"].includes(state.profileFormReturnCategory);
  if (!settingsEdit) {
    if (!navigateBackInApp(returnFromProfileEditor)) state.profileDiscardConfirmed = false;
    return;
  }
  returnFromProfileEditor();
}
function bindProfileEditor(profile, isNew, canRemove, initialAccount) {
  const form = document.querySelector("#profile-settings-form"), input = form?.elements.name, preview = document.querySelector("[data-avatar-preview]"), fieldError = document.querySelector("#profile-editor-field-error"), counter = document.querySelector("#profile-editor-counter"), saveError = document.querySelector(".profile-editor-save-error"), submit = form?.querySelector("[type=submit]"), group = form?.querySelector("[role=radiogroup]");
  if (!form || !input || !submit || !group) return;
  const initialName = String(profile.name || ""), originalAvatar = profile.avatar || null, initialAvatar = profileEditorInitialSelection(profile, isNew), avatarKey = value => {
    if (!isProfileAvatar(value)) return null;
    const preset = AVATAR_OPTIONS.findIndex(([, path]) => path === value);
    return preset >= 0 ? `preset-${preset}` : "current";
  };
  let selectedAvatar = initialAvatar, previewKey = isProfileAvatar(initialAvatar) ? String(initialAvatar) : (() => { const initial = profileEditorInitial(initialName); return `initial:${initial.letter}:${initial.tone}`; })(), saving = false;
  const normalizedName = () => input.value.trim().replace(/\s+/g, " ");
  const nameMeasure = document.createElement("canvas").getContext("2d");
  const fitNameInput = () => {
    input.style.removeProperty("--profile-editor-name-fit-scale");
    if (!nameMeasure) return;
    const style = getComputedStyle(input), text = input.value || input.placeholder;
    nameMeasure.font = style.font;
    const width = nameMeasure.measureText(text).width, available = input.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
    if (width > available && width > 0 && available > 0) input.style.setProperty("--profile-editor-name-fit-scale", String(Math.max(.8, available / width)));
  };
  const dirty = () => input.value !== initialName || avatarKey(selectedAvatar) !== avatarKey(isNew ? initialAvatar : originalAvatar);
  state.profileEditorDirtyCheck = dirty;
  state.profileEditorSaving = false;
  const updatePreview = () => {
    const initial = profileEditorInitial(input.value), key = isProfileAvatar(selectedAvatar) ? String(selectedAvatar) : `initial:${initial.letter}:${initial.tone}`;
    if (key === previewKey) return;
    previewKey = key;
    const prior = [...preview.querySelectorAll(":scope > .profile-editor-avatar-face")];
    prior.filter(face => face.classList.contains("is-leaving")).forEach(face => face.remove());
    const next = document.createElement("span"); next.className = "profile-editor-avatar-face is-entering"; next.innerHTML = profileEditorFaceMarkup(selectedAvatar, input.value); preview.append(next);
    requestAnimationFrame(() => { next.classList.remove("is-entering"); prior.forEach(face => face.classList.add("is-leaving")); });
    setTimeout(() => prior.forEach(face => face.remove()), 170);
  };
  const updateSelection = () => {
    const buttons = [...group.querySelectorAll("[role=radio]")], selectedKey = avatarKey(selectedAvatar), hasSelection = selectedKey !== null;
    buttons.forEach((button, index) => {
      const selected = hasSelection && button.dataset.avatarChoice === selectedKey;
      button.classList.toggle("selected", selected); button.setAttribute("aria-checked", String(selected)); button.tabIndex = selected || (!hasSelection && index === 0) ? 0 : -1;
    });
    profile.avatar = selectedAvatar;
    updatePreview(); updateState();
  };
  const updateState = ({ showError = false } = {}) => {
    const name = normalizedName(), valid = name.length > 0 && input.value.length <= input.maxLength;
    const message = (showError || input.dataset.touched === "true") && !valid ? "Enter a profile name." : "";
    fieldError.textContent = message;
    input.setAttribute("aria-invalid", String(Boolean(message)));
    const length = input.value.length; counter.textContent = `${length} / ${input.maxLength}`; counter.hidden = length < input.maxLength - 5;
    const changed = dirty(); submit.disabled = saving || !valid || (!isNew && !changed);
    if (!saving && submit.getAttribute("aria-busy") === "true") submit.removeAttribute("aria-busy");
  };
  const setAvatar = value => { selectedAvatar = value || null; saveError.textContent = ""; updateSelection(); };
  const radioButtons = [...group.querySelectorAll("[role=radio]")], hasSelectedRadio = radioButtons.some(button => button.getAttribute("aria-checked") === "true");
  radioButtons.forEach((button, index) => {
    button.tabIndex = button.getAttribute("aria-checked") === "true" || (!hasSelectedRadio && index === 0) ? 0 : -1;
    button.addEventListener("click", () => {
      const key = button.dataset.avatarChoice;
      if (key === "current") setAvatar(originalAvatar);
      else setAvatar(AVATAR_OPTIONS[Number(key.slice("preset-".length))]?.[1] || null);
    });
    button.addEventListener("keydown", event => {
      const direction = { ArrowRight:1, ArrowDown:1, ArrowLeft:-1, ArrowUp:-1 }[event.key];
      if (!direction) return;
      const buttons = [...group.querySelectorAll("[role=radio]")], index = buttons.indexOf(button), next = buttons[(index + direction + buttons.length) % buttons.length];
      event.preventDefault(); next.focus(); next.click();
    });
  });
  input.addEventListener("input", () => { saveError.textContent = ""; fitNameInput(); updatePreview(); updateState(); });
  input.addEventListener("blur", () => { input.dataset.touched = "true"; updateState(); });
  input.addEventListener("focus", () => { setTimeout(() => input.scrollIntoView({ block:"center", behavior:"auto" }), 80); });
  fitNameInput(); updateState(); updatePreview();
  document.querySelector("[data-profile-form-cancel]").addEventListener("click", () => { void requestProfileEditorCancel(); });
  document.addEventListener("keydown", state.profileEditorEscapeHandler = event => {
    if (event.key === "Escape" && state.route === "profile-settings" && state.profileSettingsCategory === "profile") { event.preventDefault(); void requestProfileEditorCancel(); }
  }, { once:false });
  const viewport = window.visualViewport, syncViewport = () => {
    const offset = viewport ? Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop) : 0;
    document.querySelector(".profile-editor-route, .profile-settings-edit-page")?.style.setProperty("--profile-keyboard-offset", `${offset}px`);
    fitNameInput();
    if (document.activeElement === input && viewport) input.scrollIntoView({ block:"center", behavior:"auto" });
  };
  state.profileEditorViewportCleanup?.();
  viewport?.addEventListener("resize", syncViewport); viewport?.addEventListener("scroll", syncViewport); window.addEventListener("resize", syncViewport); syncViewport();
  state.profileEditorViewportCleanup = () => { viewport?.removeEventListener("resize", syncViewport); viewport?.removeEventListener("scroll", syncViewport); window.removeEventListener("resize", syncViewport); if (state.profileEditorEscapeHandler) document.removeEventListener("keydown", state.profileEditorEscapeHandler); };
  form.addEventListener("submit", async event => {
    event.preventDefault(); saveError.textContent = "";
    const name = normalizedName();
    if (!name) { input.dataset.touched = "true"; updateState({ showError:true }); input.focus(); return; }
    if (submit.disabled || saving) return;
    saving = true; state.profileEditorSaving = true; submit.disabled = true; submit.setAttribute("aria-busy", "true"); form.querySelectorAll("input,button").forEach(control => { control.disabled = true; }); document.querySelector("[data-profile-form-cancel]").disabled = true;
    const previous = state.account.profiles.find(item => item.id === profile.id) || profile;
    const next = { ...previous, name, preferences:{ ...(previous.preferences || {}) } };
    if (selectedAvatar) next.avatar = selectedAvatar; else delete next.avatar;
    if (isNew) state.account.profiles.push(next);
    else state.account.profiles = state.account.profiles.map(item => item.id === profile.id ? next : item);
    state.profileDraft = next;
    try {
      await saveAccount(true, { base:initialAccount });
      const savedNotice = window.SEVENSettingsSync?.state().phase === "saved" ? "Settings saved." : "Saved on this device. Waiting to sync.";
      returnFromProfileEditor(isNew ? "" : savedNotice);
    } catch {
      if (isNew) state.account.profiles = state.account.profiles.filter(item => item.id !== next.id);
      else state.account.profiles = state.account.profiles.map(item => item.id === profile.id ? previous : item);
      state.profileDraft = profile;
      saveError.textContent = isNew ? "Couldn't create profile. Try again." : "Couldn't save changes. Try again.";
      saving = false; state.profileEditorSaving = false; submit.removeAttribute("aria-busy"); form.querySelectorAll("input,button").forEach(control => { control.disabled = false; }); document.querySelector("[data-profile-form-cancel]").disabled = false; updateState();
    }
  });
  document.querySelector("[data-remove-profile]")?.addEventListener("click", async event => {
    const button = event.currentTarget;
    if (button.disabled) return;
    button.disabled = true;
    const accepted = await window.SEVENSettingsUI.confirm(`Delete ${profile.name || "this profile"} and its saved preferences.`, { title:"Delete profile?", confirmLabel:"Delete profile", danger:true });
    if (!accepted) { button.disabled = false; return; }
    const ownerId = accountWatchlistUserId(), wasActive = removeProfileFromState(profile.id);
    clearWatchlistCache(ownerId, profile.id);
    if (state.session && ownerId) void localAPI(`/api/account/watchlist?profile=${encodeURIComponent(profile.id)}&all=true`, { method:"DELETE", headers:authorizedHeaders() }).catch(() => {});
    await saveAccount();
    if (wasActive) { state.profileSettingsReturn = null; state.profileFormReturnCategory = null; state.route = "profiles"; state.profileDraft = null; state.profileEditorIsNew = null; state.profileSettingsCategory = null; render(); }
    else returnFromProfileEditor();
  });
}
function renderProfileSettings() { return renderWithSettingsPageTransition(renderProfileSettingsContent); }
function renderProfileSettingsContent() {
  globalThis.window?.SEVENSettingsUI?.capture();
  syncAppRouteHistory();
  const profile = state.profileDraft;
  if (!profile) { state.route = "account"; return render(); }
  const initialAccount = JSON.parse(JSON.stringify(state.account));let avatarTouched=false;
  const isNew = state.profileEditorIsNew, preferences = { ...currentPreferences(), ...(profile.preferences || {}) }, category = state.profileSettingsCategory || "home", titles = { profiles:"Manage profiles", profile:"Edit this profile", family:"Family controls", playback:"Playback", language:"Language & display", activity:"Your SEVEN activity", security:"Privacy & security" };
  const detailHeading = category === "home" ? "" : `<header class="profile-settings-page-heading"><button class="profile-category-back" data-profile-category-back><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m15 18-6-6 6-6"/></svg>${t("Settings")}</button><div class="collection-heading-copy"><h1>${t(titles[category])}</h1></div></header>`;
  if (category === "profile") {
    const canRemove = !isNew && state.account.profiles.length > 1 && profile.id !== (globalThis.window?.SEVENDevices?.mainId() || "main");
    const settingsEdit = !isNew && ["home", "profiles"].includes(state.profileFormReturnCategory);
    app.innerHTML = settingsEdit
      ? profileEditorSettingsMarkup(profile, canRemove, state.profileFormReturnCategory === "profiles" ? "Manage profiles" : "Settings")
      : profileEditorFormMarkup(profile, isNew, canRemove);
    bindCommon(); bindProfileEditor(profile, isNew, canRemove, initialAccount);
    globalThis.window?.SEVENSettingsUI?.enhance();
    return;
  }
  const savedNotice = category === "home" ? state.profileSettingsNotice : "";
  if (category === "home") state.profileSettingsNotice = "";
  app.innerHTML = `${header()}<main class="profile-settings-page profile-settings-mobile-first profile-settings-redesign settings-screen" data-settings-category="${escapeHTML(category)}"><div class="profile-settings-container">${category === "home" ? profileSettingsHome(profile, isNew) : `<div class="profile-settings-detail-page">${detailHeading}${profileSettingsDetail(profile, category, preferences, isNew)}</div>`}</div></main>`;
  if (savedNotice) window.SEVENSettingsUI?.toast(savedNotice);
  if (category === "security") document.querySelector(".profile-settings-detail-page")?.insertAdjacentHTML("beforeend", iosDnsProtectionCard());
  if(category==='security')document.querySelector('.profile-category-actions')?.insertAdjacentHTML('afterbegin',accountAction('◌','Privacy choices','Optional analytics and how SEVEN uses your data','data-privacy-settings','Manage'));
  document.querySelectorAll(".screen-time-rows input, .screen-time-rows select").forEach(field => { field.disabled = !profile.kids; });
  const initialFields=new Map([...document.querySelectorAll('#profile-settings-form input[name],#profile-settings-form select[name]')].map(field=>[field.name,field.type==='checkbox'?field.checked:field.value]));
  bindCommon();
  document.querySelectorAll(".parent-access-card").forEach(card => { const detail = parentAccessConfigured() ? "This code protects profile and account settings. It never locks the profile picker." : "Set a code to protect profile and account settings without locking the profile picker."; card.innerHTML = `<h2>${t("Parent access code")}</h2><p>${escapeHTML(detail)}</p>${parentAccessCodeAction()}`; });
  document.querySelector("[data-switch-profile]")?.addEventListener("click", () => { state.profileDraft = null; state.profileEditorIsNew = null; state.profileSettingsCategory = null; state.profileSettingsReturn = null; state.route = "profiles"; scrollToTop(); render(); });
  document.querySelector("[data-profile-category-back]")?.addEventListener("click", () => { state.profileSettingsCategory = "home"; renderProfileSettings(); scrollToTop(); });
  document.querySelectorAll("[data-profile-category]").forEach(button => button.onclick = () => { state.profileFormReturnCategory = button.dataset.profileCategory === "profile" ? category : null; state.profileSettingsCategory = button.dataset.profileCategory; renderProfileSettings(); scrollToTop(); });
  document.querySelectorAll("[data-manage-profile]").forEach(button => button.onclick = () => { const selected = state.account.profiles.find(item => item.id === button.dataset.manageProfile); if (!selected) return; state.profileDraft = { ...selected }; state.profileEditorIsNew = false; state.profileFormReturnCategory = category; state.profileSettingsCategory = "profile"; renderProfileSettings(); });
  document.querySelector("[data-add-profile-mobile]")?.addEventListener("click", () => { state.profileDraft = { id:`profile-${Date.now()}`, name:"", color:PROFILE_COLORS[state.account.profiles.length % PROFILE_COLORS.length], kids:false }; state.profileEditorIsNew = true; state.profileFormReturnCategory = category; state.profileSettingsCategory = "profile"; renderProfileSettings(); });
  document.querySelector("[data-toggle-avatar-picker]")?.addEventListener("click", event => { const picker = document.querySelector("#avatar-choices"), open = picker.hasAttribute("hidden"); picker.toggleAttribute("hidden", !open); event.currentTarget.setAttribute("aria-expanded", String(open)); });
  document.querySelectorAll("[data-change-parent-code]").forEach(button => button.addEventListener("click", showParentCodeChange));
  document.querySelectorAll("[data-avatar-option]").forEach(button => button.onclick = () => { avatarTouched=true; profile.avatar = button.dataset.avatarOption; document.querySelector("[data-avatar-preview]").innerHTML = profileAvatar(profile); document.querySelectorAll("[data-avatar-option]").forEach(option => option.classList.toggle("selected", option === button)); });
  document.querySelector("[data-avatar-upload]")?.addEventListener("change", async event => { const error = document.querySelector("#profile-error"); try { error.textContent = ""; profile.avatar = await prepareUploadedAvatar(event.currentTarget.files?.[0]);avatarTouched=true; document.querySelector("[data-avatar-preview]").innerHTML = profileAvatar(profile); document.querySelectorAll("[data-avatar-option]").forEach(option => option.classList.remove("selected")); } catch (failure) { error.textContent = failure.message; } });
  document.querySelector('[name="kids"]')?.addEventListener("change", event => { const maturity = document.querySelector('[name="maturity"]'); if (maturity) { maturity.disabled = !event.currentTarget.checked; maturity.value = event.currentTarget.checked ? "Kids" : "18+"; } const rows = document.querySelector(".screen-time-rows"), enabled = event.currentTarget.checked && parentAccessConfigured(); rows?.classList.toggle("row-disabled", !enabled); rows?.querySelectorAll("input, select").forEach(field => { field.disabled = !enabled; }); if (event.currentTarget.checked && !parentAccessConfigured()) showParentCodeSetup(); });
  document.querySelector("[data-family-search]")?.addEventListener("click", async () => { const input = document.querySelector("#family-title-search"), resultsSlot = document.querySelector("#family-title-results"), error = document.querySelector("#family-title-error") || document.querySelector("#profile-error"), query = input.value.trim(); if (query.length < 2) { error.textContent = "Enter at least two characters to find a title."; return; } const request = state.familySearchRequest = (state.familySearchRequest || 0) + 1; try { error.textContent = ""; resultsSlot.hidden = false; resultsSlot.innerHTML = `<small>Searching…</small>`; const response = await api("search/multi", { query }); if (!resultsSlot.isConnected || state.profileDraft?.id !== profile.id || request !== state.familySearchRequest) return; const found = (response.results || []).filter(item => item.media_type !== "person" && ["movie", "tv"].includes(contentType(item))).slice(0, 6).map(item => normalize(item)); state.familyTitleResults = found; resultsSlot.innerHTML = found.length ? found.map(item => `<article><img src="${posterOf(item)}" alt=""><span><b>${escapeHTML(titleOf(item))}</b><small>${item.type === "tv" ? "Series" : "Movie"} · ${yearOf(item) || "New"}</small></span><button type="button" data-block-title="${item.type}:${item.id}">Block</button></article>`).join("") : `<small>No titles found.</small>`; resultsSlot.querySelectorAll("[data-block-title]").forEach(button => button.onclick = async () => { const [type, id] = button.dataset.blockTitle.split(":"), item = found.find(result => result.type === type && Number(result.id) === Number(id)); if (!item || button.disabled) return; button.disabled = true; const target=state.account.profiles.find(entry=>entry.id===profile.id)||profile; target.restrictedTitles = [...restrictedTitles(target).filter(entry => !(entry.type === type && Number(entry.id) === Number(id))), { id:Number(item.id), type:item.type, title:titleOf(item), posterPath:item.poster_path || item.posterPath || null }]; state.account.profiles = state.account.profiles.map(entry => entry.id === profile.id ? { ...target } : entry); if(state.profileDraft?.id===target.id)state.profileDraft={...state.profileDraft,restrictedTitles:target.restrictedTitles}; await saveAccount(); if (state.route === "profile-settings" && state.profileDraft?.id === profile.id) renderProfileSettings(); }); } catch (failure) { if (!resultsSlot.isConnected || state.profileDraft?.id !== profile.id || request !== state.familySearchRequest) return; resultsSlot.hidden = true; error.textContent = failure.message; } });
  document.querySelectorAll("[data-unblock-title]").forEach(button => button.onclick = async () => { if (button.disabled) return; button.disabled = true; const [type, id] = button.dataset.unblockTitle.split(":" ); const target=state.account.profiles.find(entry=>entry.id===profile.id)||profile; target.restrictedTitles = restrictedTitles(target).filter(item => !(item.type === type && Number(item.id) === Number(id))); state.account.profiles = state.account.profiles.map(entry => entry.id === profile.id ? { ...target } : entry); if(state.profileDraft?.id===target.id)state.profileDraft={...state.profileDraft,restrictedTitles:target.restrictedTitles}; await saveAccount(); if (state.route === "profile-settings" && state.profileDraft?.id === profile.id) renderProfileSettings(); });
  document.querySelector("#profile-settings-form")?.addEventListener("submit", async event => {
    event.preventDefault();
    const form = event.currentTarget, values = new FormData(form), pin = String(values.get("pin") || ""), parentPin = String(values.get("parentPin") || ""), error = document.querySelector("#profile-error"), fresh = state.account.profiles.find(item=>item.id===profile.id) || profile, next = { ...fresh, preferences:{ ...(fresh.preferences || {}) } };
    if(avatarTouched)next.avatar=profile.avatar;
    const changed=name=>{const field=form.elements[name];return field&&!field.disabled&&(field.type==='checkbox'?field.checked:field.value)!==initialFields.get(name);};
    try {
      if (form.elements.name) { if(changed('name')||isNew)next.name = String(values.get("name") || "").trim(); if (!next.name) throw new Error("Enter a profile name."); }
      ["maturity", "language", "playerProvider"].forEach(name => { if (changed(name)) next.preferences[name] = String(values.get(name)); });
      ["kids", "autoplayNext", "introEnabled", "autoplayPreviews", "episodeAlerts", "familySafe", "blockScary", "searchEnabled", "moviesEnabled", "seriesEnabled"].forEach(name => { if (changed(name)) { if (name === "kids") next.kids = form.elements[name].checked; else next.preferences[name] = form.elements[name].checked; } });
      if (form.elements.episodeAlerts?.checked && !await requestEpisodeAlerts()) { form.elements.episodeAlerts.checked = false; throw new Error("Allow browser notifications to enable episode alerts."); }
      const refreshFamilyCatalog = next.id === activeProfileId() && ["kids", "maturity", "familySafe", "blockScary", "language"].some(name => form.elements[name]);
      if (next.kids) { if (!parentAccessConfigured()) throw new Error("Set a parent access code before enabling Kids profile."); next.preferences.maturity = maturityForProfile(next); delete next.pinHash; if (form.elements.screenTimeEnabled) next.screenTime = { ...(next.screenTime || {}), enabled: changed("screenTimeEnabled")?form.elements.screenTimeEnabled.checked:next.screenTime?.enabled===true, minutes: changed("screenTimeMinutes")?Number(values.get("screenTimeMinutes"))||60:Number(next.screenTime?.minutes)||60 }; } else { next.preferences.maturity = "18+"; delete next.screenTime; if (pin) next.pinHash = await profileSecret(pin); else if (form.elements.removePin?.checked) delete next.pinHash; }
      if (isNew) state.account.profiles.push(next); else state.account.profiles = state.account.profiles.map(item => item.id === profile.id ? next : item);
      state.profileDraft = next;
      try { await saveAccount(true,{base:initialAccount}); }
      catch (failure) { if (isNew) state.account.profiles = state.account.profiles.filter(item => item.id !== next.id); throw failure; }
      if (isNew) state.profileEditorIsNew = false;
      if (form.elements.language) applyLocale();
      if (category === "playback" && form.elements.episodeAlerts) notifyNewEpisodes();
      if (refreshFamilyCatalog) try { await refreshCatalogForLanguage(); } catch { /* Existing filtered catalog remains available offline. */ }
      if (isNew && state.profileSettingsReturn === "profiles") {
        state.profileDraft = null; state.profileEditorIsNew = null; state.profileSettingsCategory = null; state.profileSettingsNotice = ""; state.profileSettingsReturn = null; state.route = "profiles"; render(); return;
      }
      state.profileSettingsCategory = "home";
      state.profileSettingsNotice = window.SEVENSettingsSync?.state().phase === "saved" ? "Settings saved." : "Saved on this device. Waiting to sync.";
      renderProfileSettings();
      scrollToTop();
    } catch (failure) { error.textContent = failure.message; window.SEVENSettingsUI?.toast(failure.message); }
  });
  document.querySelector("[data-profile-stats]")?.addEventListener("click", () => { state.route = "stats"; render(); });
  document.querySelector("[data-my-list]")?.addEventListener("click", () => { state.myListReturn = "profile-settings"; state.route = "my-list"; render(); });
  document.querySelector("[data-view-history]")?.addEventListener("click", () => { state.historyReturn = "profile-settings"; state.route = "history"; render(); });
  document.querySelector("[data-liked-titles]")?.addEventListener("click", () => { state.route = "liked"; render(); });
  document.querySelector("[data-hidden-titles]")?.addEventListener("click", () => { state.route = "hidden"; render(); });
  document.querySelector("[data-clear-history]")?.addEventListener("click", async () => { if (!await window.SEVENSettingsUI.confirm(`Remove viewing activity for ${profile.name || "this profile"}.`, {title:"Clear viewing history?",confirmLabel:"Clear history",danger:true})) return; const profileId = profile.id, prefix = `seven-progress-${profileId}-`; Object.keys(localStorage).filter(key => key.startsWith(prefix)).forEach(key => localStorage.removeItem(key)); forgetProfileProgress(profileId); await clearProfilePlaybackStats(profileId); if (state.session) { queueProgressDeleteProfile(profileId); await flushProgressOutbox(); } if (state.route === "profile-settings" && state.profileDraft?.id === profileId) renderProfileSettings(); });
  if (category === "security") {
    if(globalThis.window?.SEVENDevices?.isMain(profile)) document.querySelector(".profile-category-actions")?.insertAdjacentHTML("afterbegin", accountAction("▣", "Manage devices", "View signed-in devices and revoke access", "data-manage-devices", "Manage"));
    document.querySelector(".profile-category-actions")?.insertAdjacentHTML("afterbegin", accountAction("⌁", "Change account password", "Use your current password to set a new one", "data-change-password", "Change"));
  }
  document.querySelector("[data-change-password]")?.addEventListener("click", showChangePassword);
  document.querySelector("[data-signout]")?.addEventListener("click", async () => { if (await window.SEVENSettingsUI.confirm("You’ll be signed out of SEVEN on this device.", {title:"Sign out?",confirmLabel:"Sign out",confirmAfterSeconds:3})) signOut(); });
  globalThis.window?.SEVENDevices?.bind();
  document.querySelector("[data-remove-profile]")?.addEventListener("click", async () => { if (!await window.SEVENSettingsUI.confirm(`Delete ${profile.name || "this profile"} and its saved preferences.`, {title:"Delete profile?",confirmLabel:"Delete profile",danger:true})) return; const ownerId = accountWatchlistUserId(), wasActive = removeProfileFromState(profile.id); clearWatchlistCache(ownerId, profile.id); if (state.session) void flushProgressOutbox(); if (state.session && ownerId) void localAPI(`/api/account/watchlist?profile=${encodeURIComponent(profile.id)}&all=true`, { method:"DELETE", headers:authorizedHeaders() }).catch(() => {}); await saveAccount(); state.profileDraft = null; state.profileEditorIsNew = null; state.profileSettingsCategory = null; state.route = wasActive ? "profiles" : state.profileSettingsReturn || "account"; state.profileSettingsReturn = null; render(); });
  globalThis.window?.SEVENSettingsUI?.enhance();
}
function renderAccount() {
  app.innerHTML = accountHub(); bindCommon();
  document.querySelector("[data-account-back]").onclick = () => { state.route = state.accountReturn || "home"; state.accountReturn = null; render(); };
  document.querySelector("[data-toggle-account-nav]").onclick = () => { state.accountSidebarOpen = state.accountSidebarOpen === false; render(); };
  document.querySelectorAll("[data-account-tab]").forEach(button => button.onclick = () => { state.accountTab = button.dataset.accountTab; render(); });
  document.querySelectorAll("[data-select-profile]").forEach(button => button.onclick = () => { state.route="profiles"; scrollToTop(); render(); });
  document.querySelectorAll("[data-edit-profile]").forEach(button => button.onclick = () => showProfileEditor(button.dataset.editProfile));
  document.querySelector("[data-add-profile]")?.addEventListener("click", () => showProfileEditor());
  document.querySelector("[data-view-history]")?.addEventListener("click", () => { state.historyReturn = "account"; state.route = "history"; render(); });
  document.querySelector("[data-my-list]")?.addEventListener("click", () => { state.myListReturn = "account"; state.route = "my-list"; render(); });
  document.querySelector("[data-hidden-titles]")?.addEventListener("click", () => { state.route = "hidden"; scrollToTop(); render(); });
  document.querySelector("[data-profile-stats]")?.addEventListener("click", () => { state.route = "stats"; scrollToTop(); render(); });
  document.querySelector("[data-liked-titles]")?.addEventListener("click", () => { state.route = "liked"; scrollToTop(); render(); });
  document.querySelectorAll("[data-install-seven]").forEach(button => { if (!button.closest(".profile-settings-page")) button.addEventListener("click", showInstallSEVEN); });
  document.querySelectorAll("[data-pref]").forEach(field => field.onchange = async () => { if (field.dataset.pref === "startupSound") { try { localStorage.setItem(window.SplashSpec?.soundStorageKey || "seven.startup.sound", String(field.checked)); } catch { } return; } if (field.dataset.pref === "episodeAlerts" && field.checked && !await requestEpisodeAlerts()) field.checked = false; updateCurrentPreferences({ [field.dataset.pref]:field.type === "checkbox" ? field.checked : field.value }); await saveAccount(); if (field.dataset.pref === "episodeAlerts") notifyNewEpisodes(); if (["language", "maturity"].includes(field.dataset.pref)) { applyLocale(); try { await refreshCatalogForLanguage(); } catch { /* The saved setting is used by the next successful TMDB request. */ } } });
  document.querySelector("[data-clear-history]")?.addEventListener("click", async () => { if (!confirm(`Clear viewing history for ${currentProfile()?.name || "this profile"}?`)) return; const profileId = activeProfileId(), prefix = `seven-progress-${profileId}-`; Object.keys(localStorage).filter(key => key.startsWith(prefix)).forEach(key => localStorage.removeItem(key)); forgetProfileProgress(profileId); await clearProfilePlaybackStats(profileId); if (state.session) { queueProgressDeleteProfile(profileId); await flushProgressOutbox(); } showAccount(); });
  document.querySelector("[data-change-password]")?.addEventListener("click", showChangePassword);
  document.querySelector("[data-signout]")?.addEventListener("click", signOut);
}
function openAccount() {
  if (currentProfile()) { state.profileDraft = { ...currentProfile() }; state.profileEditorIsNew = false; state.profileSettingsCategory = null; state.profileSettingsReturn = state.route === "profile-settings" ? state.profileSettingsReturn || "home" : state.route || "home"; state.route = "profile-settings"; scrollToTop(); render(); return; }
  if (state.route !== "account") state.accountReturn = state.route;
  state.route = "account"; scrollToTop(); render();
}
function showAccount() { if (!hasParentAccess()) { showParentUnlock(); return; } openAccount(); }
function showInstallSEVEN() {
  document.querySelector(".modal")?.remove();
  const isInstalled = window.matchMedia?.("(display-mode: standalone)").matches || navigator.standalone === true;
  const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent);
  const body = isInstalled ? `<p>SEVEN is already installed on this device. Open it from your Home Screen for the full app experience.</p>` : isIOS ? `<p>Add SEVEN to your Home Screen so it opens full screen, without browser controls.</p><ol class="install-steps"><li>Tap the <b>Share</b> button in Safari.</li><li>Scroll down and choose <b>Add to Home Screen</b>.</li><li>Tap <b>Add</b> to finish.</li></ol>` : `<p>Install SEVEN for a cleaner, full-screen experience and faster loading.</p>${deferredInstallPrompt ? `<button class="primary" data-confirm-install>Install SEVEN</button>` : `<ol class="install-steps"><li>Open your browser menu.</li><li>Choose <b>Install app</b> or <b>Add to Home Screen</b>.</li></ol>`}`;
  app.insertAdjacentHTML("beforeend", `<div class="modal install-modal"><section class="auth-card install-card" role="dialog" aria-modal="true" aria-label="Install SEVEN"><button class="modal-close" type="button" data-close-install>×</button><span class="brand">SEVEN ON YOUR PHONE</span><h2>${isInstalled ? "You’re all set" : "Install SEVEN"}</h2>${body}</section></div>`);
  document.querySelector("[data-close-install]").onclick = () => document.querySelector(".install-modal")?.remove();
  document.querySelector("[data-confirm-install]")?.addEventListener("click", async () => { const prompt = deferredInstallPrompt; if (!prompt) return; prompt.prompt(); await prompt.userChoice; deferredInstallPrompt = null; document.querySelector(".install-modal")?.remove(); });
}
const PROGRESS_OUTBOX_KEY = "seven.progress.outbox.v1";
const PROGRESS_OUTBOX_LIMIT = 500;
const PROGRESS_OUTBOX_BACKOFF = [2000, 5000, 15000, 60000, 300000];
const progressOutbox = { items:null, timer:null, sending:false, paused401:false, lastError:null, lastSuccessAt:0 };
function progressOutboxUser() { return state.user?.id || state.session?.user?.id || null; }
function loadProgressOutbox() {
  if (progressOutbox.items) return progressOutbox.items;
  let rows = [];
  try { rows = JSON.parse(localStorage.getItem(PROGRESS_OUTBOX_KEY) || "[]"); } catch {}
  progressOutbox.items = (Array.isArray(rows) ? rows : []).filter(row => row && ["progress", "delete-key", "delete-profile"].includes(row.kind)).map(row => ({ ...row, attempts:Number(row.attempts) || 0, nextAt:Number(row.nextAt) || 0, at:Number(row.at) || Date.now() }));
  return progressOutbox.items;
}
function saveProgressOutbox() {
  const items = (progressOutbox.items || []).slice().sort((a, b) => (a.at || 0) - (b.at || 0));
  while (items.length > PROGRESS_OUTBOX_LIMIT) { items.shift(); console.warn("[SEVEN] progress outbox dropped its oldest entry"); }
  progressOutbox.items = items;
  try { localStorage.setItem(PROGRESS_OUTBOX_KEY, JSON.stringify(items)); } catch {}
}
function clearProgressOutbox() { clearTimeout(progressOutbox.timer); progressOutbox.timer = null; progressOutbox.items = []; progressOutbox.paused401 = false; try { localStorage.removeItem(PROGRESS_OUTBOX_KEY); } catch {} }
function scheduleProgressOutbox(delay = 1200) {
  clearTimeout(progressOutbox.timer);
  progressOutbox.timer = setTimeout(() => { progressOutbox.timer = null; void flushProgressOutbox(); }, Math.max(0, delay));
}
function enqueueProgressOutbox(entry) {
  const user = progressOutboxUser();
  if (!user || !state.session?.access_token) return false;
  const items = loadProgressOutbox(), at = Date.now();
  for (let i = items.length - 1; i >= 0; i -= 1) if (items[i].user && items[i].user !== user) items.splice(i, 1);
  const next = { ...entry, user, at, attempts:0, nextAt:0 };
  if (next.kind === "progress") {
    const existing = items.findIndex(item => item.kind === "progress" && item.contentKey === next.contentKey);
    const deletion = items.findIndex(item => item.kind === "delete-key" && item.contentKey === next.contentKey);
    if (deletion >= 0 && !next.manual) return false;
    if (existing >= 0) {
      const old = items[existing];
      if (old.manual && !next.manual) return false;
      if (old.payload?.is_watched === true && next.payload?.is_watched === false && !next.manual) {
        next.payload = { ...next.payload, is_watched:true };
        next.watched = true;
      }
      items.splice(existing, 1);
    }
    if (deletion >= 0) items.splice(deletion, 1);
  } else if (next.kind === "delete-key") {
    for (let i = items.length - 1; i >= 0; i -= 1) if ((items[i].kind === "progress" || items[i].kind === "delete-key") && items[i].contentKey === next.contentKey) items.splice(i, 1);
  } else if (next.kind === "delete-profile") {
    for (let i = items.length - 1; i >= 0; i -= 1) if (items[i].profileId === next.profileId || items[i].contentKey?.startsWith(`seven-progress-${next.profileId}-`)) items.splice(i, 1);
  } else return false;
  items.push(next);
  saveProgressOutbox();
  scheduleProgressOutbox(next.manual || next.kind !== "progress" ? 0 : 1200);
  return true;
}
function outboxBackoff(entry) {
  const index = Math.max(0, Math.min(PROGRESS_OUTBOX_BACKOFF.length - 1, (Number(entry.attempts) || 1) - 1));
  return PROGRESS_OUTBOX_BACKOFF[index];
}
async function sendProgressOutboxEntry(entry, keepalive) {
  const headers = { "Content-Type":"application/json", ...authorizedHeaders() };
  if (entry.kind === "progress") return localAPI("/api/account/progress", { method:"POST", headers, body:JSON.stringify(entry.payload), keepalive });
  if (entry.kind === "delete-key") return localAPI(`/api/account/progress?key=${encodeURIComponent(entry.contentKey)}`, { method:"DELETE", headers, keepalive });
  if (entry.kind === "delete-profile") return localAPI(`/api/account/progress?profile=${encodeURIComponent(entry.profileId)}`, { method:"DELETE", headers, keepalive });
  throw Error("Unknown progress outbox entry.");
}
async function flushProgressOutbox({ keepalive = false, timeout = 0 } = {}) {
  if (progressOutbox.sending || !progressOutboxUser() || !state.session?.access_token) return;
  const work = (async () => {
    progressOutbox.sending = true;
    try {
      while (true) {
        const user = progressOutboxUser();
        if (!user) break;
        const pending = loadProgressOutbox().filter(item => item.user === user).sort((a, b) => (a.at || 0) - (b.at || 0));
        if (!pending.length) break;
        const entry = pending[0];
        if (entry.nextAt && entry.nextAt > Date.now()) { scheduleProgressOutbox(entry.nextAt - Date.now()); break; }
        try {
          await sendProgressOutboxEntry(entry, keepalive);
          progressOutbox.items = progressOutbox.items.filter(item => item !== entry);
          progressOutbox.lastSuccessAt = Date.now();
          progressOutbox.lastError = null;
          progressOutbox.paused401 = false;
          saveProgressOutbox();
        } catch (error) {
          const status = Number(error?.status) || 0;
          if (status === 401) { progressOutbox.paused401 = true; progressOutbox.lastError = "Sign in to resume progress sync."; saveProgressOutbox(); break; }
          if (status && status < 500 && status !== 408 && status !== 429) {
            progressOutbox.items = progressOutbox.items.filter(item => item !== entry);
            progressOutbox.lastError = `Dropped progress sync entry (${status}).`;
            console.warn(`[SEVEN] dropped progress sync entry (${status})`);
            saveProgressOutbox();
            continue;
          }
          entry.attempts = (Number(entry.attempts) || 0) + 1;
          entry.nextAt = Date.now() + outboxBackoff(entry);
          progressOutbox.lastError = error?.message || "Progress sync is offline.";
          saveProgressOutbox();
          scheduleProgressOutbox(entry.nextAt - Date.now());
          break;
        }
        await new Promise(resolve => setTimeout(resolve, 250));
      }
    } finally {
      progressOutbox.sending = false;
      saveProgressOutbox();
    }
  })();
  if (timeout) await Promise.race([work, new Promise(resolve => setTimeout(resolve, timeout))]);
  else await work;
}
function resumeProgressOutbox() { progressOutbox.paused401 = false; scheduleProgressOutbox(0); }
function progressSyncState() { const items = loadProgressOutbox(); return { pending:items.length, lastError:progressOutbox.lastError, lastSuccessAt:progressOutbox.lastSuccessAt }; }
function queueProgressDeleteKey(key) { return enqueueProgressOutbox({ kind:"delete-key", contentKey:key }); }
function queueProgressDeleteProfile(profileId) { return enqueueProgressOutbox({ kind:"delete-profile", profileId }); }
function queueProgressSync(item, currentTime, duration, progress, immediate = false) {
  const contentKey = watchKey(item);
  if (!contentKey) return;
  globalThis.window?.SEVENUndo?.begin("progress:"+contentKey);
  if (!state.session) return;
  const isWatched = watchedAfterProgress(savedProgress(item), progress);
  const payload = { content_key:contentKey, content_type:item.type, tmdb_id:item.id, season:item.season || null, episode:item.episode || null, title:item.title || "Untitled", poster_path:item.posterPath || null, progress_seconds:currentTime, duration_seconds:duration, is_watched:isWatched, last_watched_at:new Date().toISOString() };
  upsertAccountProgress(payload);
  state.pendingProgress = payload;
  clearTimeout(state.progressTimer);
  state.progressTimer = null;
  enqueueProgressOutbox({ kind:"progress", contentKey, payload, watched:isWatched, manual:false });
  scheduleProgressOutbox(immediate ? 0 : 1200);
}
function bindCommon() {
  const privacyLinks=document.querySelector('.footer-links');
  if(privacyLinks&&!privacyLinks.querySelector('[data-privacy-settings]'))privacyLinks.insertAdjacentHTML('beforeend','<button type="button" data-privacy-settings>Privacy choices</button>');
  globalThis.window?.SEVENDevices?.bind();
  document.querySelectorAll("[data-home]").forEach(button => button.onclick = () => { state.route = "home"; render(); });
  document.querySelectorAll("[data-open]").forEach(button => button.onclick = () => { const [type, id] = button.dataset.open.split(":"); openItem(type, id, button); });
  document.querySelectorAll("[data-person]").forEach(button => button.onclick = () => openPerson(button.dataset.person));
  document.querySelectorAll("[data-continue]").forEach(button => button.onclick = () => { if(!activeProfileId()){state.route="profiles";render();return;}const [type, id, season, episode] = button.dataset.continue.split(":"), item = { type, id:Number(id), season:Number(season) || undefined, episode:Number(episode) || undefined }, saved = JSON.parse(localStorage.getItem(watchKey(item)) || "{}"); state.player = { ...item, title:saved.title, overview:"", posterPath:saved.posterPath, genreIds:saved.genreIds || [], startAt:savedStart(item) }; state.route = "player"; render(); scrollToTop(); });
  document.querySelectorAll("[data-explore]").forEach(button => button.onclick = () => { const view = state.explorable?.[button.dataset.explore]; if (!view) return; void openExplore(view); });
  const input = document.querySelector("#search"); let timer;
  if (input) {
    input.closest(".search")?.querySelector("span")?.addEventListener("click", () => input.focus());
    input.oninput = () => { clearTimeout(timer); timer = setTimeout(() => suggestSearch(input), 350); };
    input.onkeydown = event => { if (event.key === "Enter") { event.preventDefault(); searchRequest++; hideSearchSuggestions(input); search(input.value); } };
    input.onblur = () => setTimeout(() => hideSearchSuggestions(input), 160);
    input.onfocus = () => { if (input.value.trim().length < 2) return showRecentSearches(input); if (state.searchResults?.length) showSearchSuggestions(input, input.value.trim(), state.searchResults); };
  }
  document.querySelectorAll("[data-search-focus]").forEach(button => button.onclick = () => input?.focus());
  document.querySelectorAll("[data-for-you]").forEach(button => button.onclick = openForYou);
  document.querySelectorAll("[data-movies]").forEach(button => button.onclick = () => { state.mobileBrowseType = "movie"; openCatalog("movie"); });
  document.querySelectorAll("[data-shows]").forEach(button => button.onclick = () => { state.mobileBrowseType = "tv"; openCatalog("tv"); });
  document.querySelectorAll("[data-mobile-browse]").forEach(button => button.onclick = () => openCatalog(state.mobileBrowseType || "movie"));
  document.querySelectorAll("[data-toggle-watchlist]").forEach(button => button.onclick = event => { event.stopPropagation(); const item = state.watchlistTargets.get(button.dataset.toggleWatchlist); if (item) void toggleWatchlist(item); });
  document.querySelectorAll("[data-release-reminder]").forEach(button => button.onclick = event => { event.stopPropagation(); void toggleReleaseReminder(button); });
  document.querySelectorAll("[data-auth]").forEach(button => button.onclick = () => showAuth());
  document.querySelectorAll("[data-msearch]").forEach(button => button.onclick = openMobileSearch);
  document.querySelectorAll("[data-account]").forEach(button => button.onclick = showAccount);
  window.SEVENDiscoveryUI?.mount();
}
let lastMobileHeaderY = window.scrollY || 0;
function syncHeaderScroll() {
  const header = document.querySelector("header.main-header.app-header"), currentY = Math.max(0, window.scrollY || 0);
  if (!header) { lastMobileHeaderY = currentY; return; }
  header.classList.toggle("scrolled", currentY > 12);
  if (!window.matchMedia("(max-width: 650px)").matches) {
    header.classList.remove("scroll-hidden"); lastMobileHeaderY = currentY; return;
  }
  const delta = currentY - lastMobileHeaderY;
  if (currentY <= 48) header.classList.remove("scroll-hidden");
  else if (delta >= 6 && !header.contains(document.activeElement) && !document.querySelector(".msearch-page")) header.classList.add("scroll-hidden");
  else if (delta <= -6) header.classList.remove("scroll-hidden");
  if (Math.abs(delta) >= 6 || currentY <= 48) lastMobileHeaderY = currentY;
}
window.addEventListener("scroll", syncHeaderScroll, { passive: true });
window.addEventListener("click", () => { const providerList = document.querySelector("[data-provider-list]"); if (providerList && !providerList.hidden) providerList.hidden = true; });
function recordPlaybackEvent(data, snapshot = capturePlaybackEpoch()) {
  const epoch = playbackEpochState;
  if (!snapshot || !epoch || snapshot.epoch !== playbackEpoch || !epoch.contentKey) return;
  const duration = Number(data.duration) || 0, currentTime = Number(data.currentTime) || 0;
  if (!Number.isFinite(duration) || !Number.isFinite(currentTime) || duration < PLAYBACK_MIN_DURATION || currentTime < 0) return;
  if (Date.now() - epoch.startedAt < PLAYBACK_SETTLE_MS) return;
  const item = epoch.player || { type:epoch.type, id:epoch.id, season:epoch.season, episode:epoch.episode };
  const contentKey = epoch.contentKey;
  samplePlaybackWatchTime(currentTime);
  if (party.role !== "guest") {
    party.lastHostTime = currentTime;
    if (data.event === "play") party.hostPlaying = true;
    else if (data.event === "pause" || data.event === "ended") party.hostPlaying = false;
    party.hostEvent = String(data.event || party.hostEvent || "");
  } else {
    party.guestTime = currentTime;
    if (data.event === "play") party.guestPlaying = true;
    else if (data.event === "pause" || data.event === "ended") party.guestPlaying = false;
  }
  let durationValid = true;
  if (!epoch.baselineDuration) epoch.baselineDuration = duration;
  else if (!playbackDurationMatches(duration, epoch.baselineDuration)) {
    durationValid = false;
    if (!epoch.pendingDuration || !playbackDurationMatches(duration, epoch.pendingDuration)) {
      epoch.pendingDuration = duration;
      epoch.pendingCount = 1;
    } else epoch.pendingCount += 1;
    if (epoch.pendingCount >= 3) {
      epoch.baselineDuration = duration;
      epoch.pendingDuration = null;
      epoch.pendingCount = 0;
      durationValid = true;
    }
  } else {
    epoch.pendingDuration = null;
    epoch.pendingCount = 0;
  }
  if (durationValid) {
    const now = Date.now();
    if (!epoch.lastSample) {
      epoch.lastSample = { at:now, currentTime, duration };
      epoch.streak = 1;
    } else if (now - epoch.lastSample.at >= PLAYBACK_SAMPLE_GAP_MS) {
      epoch.streak = currentTime > epoch.lastSample.currentTime ? epoch.streak + 1 : 1;
      epoch.lastSample = { at:now, currentTime, duration };
    }
    if (currentTime / duration >= 0.5) epoch.endedEligible = true;
  } else {
    epoch.streak = 0;
  }
  const progress = Math.min(100, currentTime / duration * 100);
  const previousRecord = savedProgress(item), watched = Boolean(previousRecord.watched) || durationValid && epoch.streak >= 2 && progress >= 90;
  localStorage.setItem(contentKey, JSON.stringify({currentTime,duration,progress,watched,genreIds:item.genreIds || [],type:item.type,id:item.id,season:item.season || null,episode:item.episode || null,title:item.title,posterPath:item.posterPath || null,lastWatchedAt:new Date().toISOString()}));
  lastPlayerProgress = { key:contentKey, event:String(data.event || ""), currentTime, duration, at:Date.now() };
  queueProgressSync(item, currentTime, duration, progress);
  const pendingPrevious = state.pendingEpisodeCompletion;
  if (pendingPrevious && shouldConfirmPreviousEpisode(pendingPrevious, state.player, savedProgress(pendingPrevious), progress)) { markEpisodeWatched(pendingPrevious); state.pendingEpisodeCompletion = null; }
  else if (pendingPrevious && !isDirectNextEpisode(pendingPrevious, state.player)) state.pendingEpisodeCompletion = null;
  const bar = document.querySelector("#bar"), time = document.querySelector("#time");
  if (bar) bar.style.width = `${progress}%`;
  if (time) time.textContent = `${Math.floor(currentTime)}s of ${Math.floor(duration)}s`;
}
function handlePlaybackEnded(snapshot = capturePlaybackEpoch()) {
  if (!snapshot || snapshot.epoch !== playbackEpoch || !playbackEpochState) return false;
  if (!playbackEpochState.endedEligible) return false;
  const item = playbackEpochState.player || snapshot.player;
  if (!item) return false;
  markEpisodeWatched(item);
  syncPlayerEpisodeDisplay();
  return true;
}
function bindPlayerControlLift() { const frame = document.querySelector(".player-frame"); if (!frame) return; let idleTimer; const show = () => { clearTimeout(idleTimer); frame.classList.add("player-controls-active"); }; const deferHide = () => { clearTimeout(idleTimer); idleTimer = setTimeout(() => frame.classList.remove("player-controls-active"), 1800); }; frame.addEventListener("pointerenter", show); frame.addEventListener("pointermove", show); frame.addEventListener("pointerleave", deferHide); frame.addEventListener("focusin", show); frame.addEventListener("focusout", deferHide); }
function markEpisodeWatched(item) { const key=watchKey(item);if(!key)return;const saved = savedProgress(item), duration = Math.max(1, Number(saved.duration) || Number(lastPlayerProgress?.duration) || 0), record = { ...saved, currentTime:duration, duration, progress:100, watched:true, type:item.type, id:item.id, season:item.season || null, episode:item.episode || null, title:saved.title || item.title || "Untitled", posterPath:saved.posterPath || item.posterPath || null, genreIds:saved.genreIds || item.genreIds || [], lastWatchedAt:new Date().toISOString() }; localStorage.setItem(key, JSON.stringify(record)); lastPlayerProgress = { key, event:"ended", currentTime:duration, duration, at:Date.now() }; state.seriesNext = null; queueProgressSync(item, duration, duration, 100, true); }
let fullscreenOrientationLockActive = false;
let fullscreenOrientationLockPending = false;
function syncFullscreenOrientation() {
  const orientation = window.screen?.orientation;
  if (!orientation || !window.matchMedia?.("(pointer: coarse)").matches) return;
  const fullscreenElement = document.fullscreenElement || document.webkitFullscreenElement;
  if (!fullscreenElement) {
    if (fullscreenOrientationLockActive) orientation.unlock?.();
    fullscreenOrientationLockActive = false;
    return;
  }
  if (fullscreenOrientationLockActive || fullscreenOrientationLockPending || typeof orientation.lock !== "function") return;
  fullscreenOrientationLockPending = true;
  Promise.resolve(orientation.lock("landscape")).then(() => {
    if (document.fullscreenElement || document.webkitFullscreenElement) fullscreenOrientationLockActive = true;
    else orientation.unlock?.();
  }).catch(() => { /* Browsers without fullscreen orientation-lock support keep their native behavior. */ })
    .finally(() => { fullscreenOrientationLockPending = false; });
}
document.addEventListener("fullscreenchange", syncFullscreenOrientation);
document.addEventListener("webkitfullscreenchange", syncFullscreenOrientation);
window.addEventListener("message", async event => {
  let payload;
  try { payload = typeof event.data === "string" ? JSON.parse(event.data) : event.data; } catch { return; }
  if (state.route !== "player") return;
  const iframe = document.querySelector("iframe.player");
  const provider = selectedPlayerProvider();
  const receivedEpoch = capturePlaybackEpoch();
  if (payload?.type === "cinesrc:ended") {
    const security = window.SEVENPlayerSecurity;
    if (iframe?.contentWindow && event.source === iframe.contentWindow && event.origin === security?.originFor("cinesrc")) handlePlaybackEnded(receivedEpoch);
    return;
  }
  if (window.SEVENPlayerSecurity?.validPlayerResponse(payload)) {
    const security = window.SEVENPlayerSecurity;
    if (iframe?.contentWindow && event.source === iframe.contentWindow && event.origin === security.playerCommandFrame(provider)) handlePlayerResponse(payload, receivedEpoch);
    return;
  }
  const security = window.SEVENPlayerSecurity, playerEvent = { origin:event.origin, source:event.source, data:payload }, control = security?.normalizePlayerControlEvent(payload, provider);
  if (control && security?.isTrustedPlayerControlMessage(playerEvent, iframe, provider)) partyPlayerControl(control);
  const episodeChange = security?.normalizePlayerEpisodeChange(payload), trustedEpisodeChange = security?.isTrustedPlayerEpisodeChange(playerEvent, iframe, provider);
  const currentPlaybackKey = state.player && watchKey(state.player);
  const recentProgress = lastPlayerProgress?.key === currentPlaybackKey ? lastPlayerProgress : null;
  const adoptEpisodeChange = security?.shouldAdoptPlayerEpisodeChange(episodeChange, { autoplayNext: currentPreferences().autoplayNext === true, lastProgress: recentProgress, now: Date.now() });
  const normalized = security?.normalizePlayerEvent(payload);
  if (trustedEpisodeChange && episodeChange && adoptEpisodeChange) {
    if (normalized) { try { await syncNativePlayerEpisode(episodeChange); } catch { /* Progress still syncs if episode metadata lookup fails. */ } }
    else { void syncNativePlayerEpisode(episodeChange).catch(() => {}); return; }
  }
  if (!security?.isTrustedPlayerMessage(playerEvent, iframe, provider)) return;
  if (normalized) recordPlaybackEvent(normalized.data, receivedEpoch);
});
if ("serviceWorker" in navigator) {
  // A newly activated worker can take control a few seconds after launch.
  // Never reload on controllerchange: that restarted the startup ident over
  // the already-rendered Home/auth screen and could cut the first ident short.
  navigator.serviceWorker.register("service-worker.js?v=499", { updateViaCache:"none" }).then(registration => registration.update()).catch(() => { /* The app keeps working from the network when registration fails. */ });
}
window.addEventListener("beforeinstallprompt", event => { event.preventDefault(); deferredInstallPrompt = event; });
window.addEventListener("resize", () => {
  clearTimeout(coverflowResizeTimer);
  coverflowResizeTimer = setTimeout(() => {
    // Android resizes the viewport when its keyboard opens. The auth dialog is
    // mounted inside #app, so re-rendering home here would destroy the form.
    if (document.querySelector(".modal")) return;
    const viewportWidth = window.innerWidth;
    if (viewportWidth === coverflowViewportWidth) return;
    coverflowViewportWidth = viewportWidth;
    if (state.route === "home") render();
  }, 120);
}, { passive:true });
function keepFavouritesUI() {
  app.querySelectorAll("header nav, .app-mobile-nav").forEach(navigation => {
    if (!navigation.querySelector("[data-favourites]")) navigation.insertAdjacentHTML("beforeend", `<button class="nav-link" data-favourites><svg class="nav-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M20.8 4.8a5.5 5.5 0 0 0-7.8 0L12 5.9l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8L12 21l8.9-8.4a5.5 5.5 0 0 0-.1-7.8Z"/></svg><span>${t("Favourites")}</span></button>`);
    if (!navigation.querySelector("[data-watchlist]")) navigation.insertAdjacentHTML("beforeend", `<button class="nav-link" data-watchlist><svg class="nav-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3.75h12v17l-6-3.8-6 3.8z"/></svg><span>${t("Watchlist")}</span></button>`);
    const favourites = navigation.querySelector("[data-favourites]"), active = state.route === "my-list";
    favourites?.classList.toggle("active", active);
    if (active) favourites?.setAttribute("aria-current", "page"); else favourites?.removeAttribute("aria-current");
    const watchlist = navigation.querySelector("[data-watchlist]"), watchlistActive = state.route === "watchlist";
    watchlist?.classList.toggle("active", watchlistActive);
    if (watchlistActive) watchlist?.setAttribute("aria-current", "page"); else watchlist?.removeAttribute("aria-current");
  });
  app.querySelectorAll("[data-toggle-my-list]").forEach(button => { const label = button.classList.contains("saved") ? "In Favourites" : "Add to Favourites", text = button.querySelector("span"); if (text) text.textContent = label; else button.textContent = `♡ ${label}`; });
  const favouritePage = app.querySelector(".my-list-page:not(.settings-subpage)");
  if (favouritePage) {
    favouritePage.querySelector(".brand").textContent = "FAVOURITES";
    favouritePage.querySelector("h1").textContent = `${currentProfile()?.name || "Your"} Favourites`;
    favouritePage.querySelectorAll(".my-list-remove").forEach(button => { button.setAttribute("aria-label", button.getAttribute("aria-label").replace("My List", "Favourites")); });
  }
  app.querySelector(".new-episode-rail .rail-title span")?.replaceChildren("From Favourites");
  const favouriteRow = app.querySelector("[data-my-list]");
  if (favouriteRow) { favouriteRow.querySelector("b").textContent = "Favourites"; favouriteRow.querySelector("small").textContent = `Browse the titles saved by ${currentProfile()?.name || "this profile"}`; }
  const profileActivity = app.querySelector('.profile-settings-page.settings-screen[data-settings-category="security"] [data-settings-section="This device and data"] .profile-category-actions') || app.querySelector(".profile-detail-card .profile-category-actions");
  if (profileActivity && !profileActivity.querySelector("[data-watchlist]")) profileActivity.insertAdjacentHTML("beforeend", accountAction("▤", "Watchlist", `Saved for ${currentProfile()?.name || "this profile"}`, "data-watchlist"));
}
const favouritesObserver = new MutationObserver(keepFavouritesUI);
favouritesObserver.observe(app, { childList:true });
document.addEventListener("click", event => {
  const topLink = event.target?.closest?.(".footer-top");
  if (!topLink) return;
  event.preventDefault();
  animateScrollToTop();
}, true);
let activeTitleMenu = null;
function closeTitleMenus(restoreFocus = false) { if (!activeTitleMenu) return; const { trigger, menu, placeholder, layer } = activeTitleMenu; trigger?.setAttribute("aria-expanded", "false"); menu.hidden = true; if (placeholder?.parentNode) placeholder.parentNode.insertBefore(menu, placeholder.nextSibling); layer.remove(); activeTitleMenu = null; if (restoreFocus && trigger?.isConnected) trigger.focus(); }
function openTitleMenu(trigger) { const menu = trigger.parentElement?.querySelector(".title-more-menu"), placeholder = trigger.parentElement?.querySelector(".title-menu-placeholder"); if (!menu || !placeholder) return; closeTitleOverlays(); const layer = document.createElement("div"); layer.className = "title-portal-layer title-more-portal"; layer.innerHTML = '<div class="title-portal-scrim" data-title-menu-dismiss></div>'; document.body.append(layer); menu.hidden = false; layer.append(menu); trigger.setAttribute("aria-expanded", "true"); const mobile = matchMedia("(max-width: 650px)").matches, rect = trigger.getBoundingClientRect(); if (mobile) { menu.dataset.presentation = "sheet"; } else { menu.dataset.presentation = "popover"; const width = menu.offsetWidth, height = menu.offsetHeight, left = Math.max(12, Math.min(rect.right - width, innerWidth - width - 12)); menu.style.left = `${left}px`; if (rect.bottom + height + 8 <= innerHeight - 12) { menu.style.top = `${rect.bottom + 8}px`; menu.style.bottom = "auto"; menu.dataset.placement = "bottom"; } else { menu.style.top = "auto"; menu.style.bottom = `${Math.max(12, innerHeight - rect.top + 8)}px`; menu.dataset.placement = "top"; } } activeTitleMenu = { trigger, menu, placeholder, layer }; menu.querySelector("button:not(:disabled)")?.focus(); }
document.addEventListener("click", event => {
  const trigger = event.target?.closest?.("[data-title-more]");
  if (trigger) { if (trigger.getAttribute("aria-expanded") === "true") closeTitleMenus(); else openTitleMenu(trigger); return; }
  if (event.target?.closest?.(".title-more-menu button")) { closeTitleMenus(); return; }
  if (!event.target?.closest?.(".title-more-menu")) closeTitleMenus();
});
document.addEventListener("keydown", event => { if (!activeTitleMenu) return; if (event.key === "Escape") { event.preventDefault(); closeTitleMenus(true); return; } if (event.key !== "Tab") return; const buttons = [...activeTitleMenu.menu.querySelectorAll("button:not(:disabled)")]; if (!buttons.length) return; const first = buttons[0], last = buttons[buttons.length - 1]; if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); } else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); } });
app.addEventListener("click", event => {
  const watchlistButton = event.target.closest("[data-watchlist]");
  if (watchlistButton) { event.preventDefault(); openWatchlist(); return; }
  const button = event.target.closest("[data-favourites]");
  if (!button) return;
  event.preventDefault();
  state.myListReturn = state.route;
  state.route = "my-list";
  scrollToTop();
  render();
});
window.addEventListener("online", () => { if (document.querySelector(".offline-screen")) void retryConnection(); refreshSessionIfNeeded(); });
window.addEventListener("focus", refreshSessionIfNeeded);
window.addEventListener("visibilitychange", () => { if (!document.hidden) { tickScreenTime(); refreshSessionIfNeeded(); } });
window.addEventListener("pagehide", () => { void flushWatchTime(); });
setInterval(tickScreenTime, 60000);
const markStartupReady = () => {
  const ready = () => requestAnimationFrame(() => { state.startupReady = true; maybeFinishIntro(); });
  if (window.SEVENStylesReady) void window.SEVENStylesReady.then(ready, ready);
  else ready();
};
renderLaunchIntro();
void boot().then(async () => {
  nativeOAuthBooted = true;
  const callbackURL = queuedNativeOAuthCallback;
  queuedNativeOAuthCallback = "";
  if (callbackURL) await finishSocialOAuth(callbackURL);
  markStartupReady();
}, error => {
  state.error = error?.message || "Startup failed";
  renderOfflineScreen();
  markStartupReady();
});
