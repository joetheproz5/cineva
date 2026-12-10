(() => {
  const params = new URLSearchParams(location.search);
  const code = params.get("code") || "";
  const error = params.has("error") || params.has("error_code") || params.has("error_description");
  let provider = "google";
  try {
    provider = sessionStorage.getItem("seven.oauth.provider") === "discord" ? "discord" : "google";
    sessionStorage.removeItem("seven.oauth.provider");
  } catch { }
  history.replaceState(history.state, "", location.pathname);

  const title = document.querySelector("#return-title");
  const message = document.querySelector("#return-message");
  const returnButton = document.querySelector("#return-app");
  const returnHint = document.querySelector("#return-hint");

  function showStandaloneHandoff(callback) {
    const appURL = new URL("tv.seven.app://oauth/callback");
    if (callback.error) appURL.searchParams.set("error", "oauth_failed");
    else if (callback.code) appURL.searchParams.set("code", callback.code);
    else appURL.searchParams.set("error", "oauth_failed");

    title.textContent = callback.error ? "Sign-in could not finish" : "Return to SEVEN";
    message.textContent = callback.error
      ? "Go back to SEVEN and try signing in again."
      : "Your account is ready. Return to SEVEN to finish signing in.";
    returnButton.href = appURL.href;
    returnButton.hidden = false;
    returnHint.hidden = false;
  }

  function showPopupHandoffComplete() {
    title.textContent = "Sign-in sent to SEVEN";
    message.textContent = "SEVEN received your sign-in. You can close this tab.";
    returnButton.hidden = true;
    returnHint.hidden = true;
  }

  returnButton.addEventListener("click", () => {
    returnButton.textContent = "Opening SEVEN…";
  }, { once:true });

  if (!code && !error) {
    location.replace(new URL("./", location.href).href);
    return;
  }

  const callback = { type:"seven-social-oauth-callback", provider, code, error };
  const handoffId = crypto.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  callback.handoffId = handoffId;

  if (window.opener && !window.opener.closed) {
    try {
      const timeout = setTimeout(() => showStandaloneHandoff(callback), 900);
      const onmessage = event => {
        if (event.origin !== location.origin || event.data?.type !== "seven-social-oauth-callback-received" || event.data.handoffId !== handoffId) return;
        clearTimeout(timeout);
        window.removeEventListener("message", onmessage);
        showPopupHandoffComplete();
        window.close();
      };
      window.addEventListener("message", onmessage);
      window.opener.postMessage(callback, location.origin);
      return;
    } catch { }
  }

  if ("BroadcastChannel" in window) {
    try {
      const channel = new BroadcastChannel("seven.social.oauth");
      const timeout = setTimeout(() => {
        channel.close();
        showStandaloneHandoff(callback);
      }, 900);
      channel.onmessage = event => {
        if (event.data?.type !== "seven-social-oauth-callback-received" || event.data.handoffId !== handoffId) return;
        clearTimeout(timeout);
        channel.close();
        showPopupHandoffComplete();
        window.close();
      };
      channel.postMessage({ ...callback, handoffId });
      return;
    } catch { }
  }

  showStandaloneHandoff(callback);
})();
