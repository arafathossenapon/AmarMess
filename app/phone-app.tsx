"use client";
import { useEffect, useRef, useState } from "react";

interface InstallPrompt extends Event {
  prompt(): Promise<{ outcome: "accepted" | "dismissed" }>;
}

function pushRequest(payload: object) {
  return fetch("/api/push", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
}

async function registerDevice(subscription: PushSubscription, remove = false) {
  const response = await pushRequest(remove ? { endpoint: subscription.endpoint, remove } : subscription);
  if (!response.ok) throw new Error("Could not update phone notifications.");
}

export async function disablePhonePush() {
  if (!("serviceWorker" in navigator)) return;
  const registration = await navigator.serviceWorker.getRegistration();
  const subscription = await registration?.pushManager?.getSubscription();
  if (!subscription) return;
  const removed = await Promise.allSettled([subscription.unsubscribe(), registerDevice(subscription, true)]);
  if (removed[1].status === "rejected" && (removed[0].status === "rejected" || !removed[0].value)) {
    throw new Error("Could not turn off notifications for this device.");
  }
}

export default function PhoneApp({ signedIn, settings, home = false }: { signedIn: boolean; settings: boolean; home?: boolean }) {
  const [prompt, setPrompt] = useState<InstallPrompt>();
  const [android, setAndroid] = useState(false);
  const [ios, setIos] = useState(false);
  const [installed, setInstalled] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const [key, setKey] = useState<string>();
  const [subscribed, setSubscribed] = useState(false);
  const [permission, setPermission] = useState<NotificationPermission>();
  const [offerHidden, setOfferHidden] = useState(true);
  const offerShown = useRef(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    setOfferHidden(localStorage.getItem("amarmess-phone-push-offer") === "1");
    setAndroid(/Android/i.test(navigator.userAgent));
    setIos(/iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1));
    setInstalled(matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true);
    setDismissed(localStorage.getItem("amarmess-install-dismissed") === "1");
    const install = (event: Event) => { event.preventDefault(); setPrompt(event as InstallPrompt); };
    const complete = () => { setInstalled(true); setPrompt(undefined); };
    window.addEventListener("beforeinstallprompt", install);
    window.addEventListener("appinstalled", complete);
    if ("serviceWorker" in navigator) void navigator.serviceWorker.register("/sw.js").catch(console.error);
    return () => {
      window.removeEventListener("beforeinstallprompt", install);
      window.removeEventListener("appinstalled", complete);
    };
  }, []);

  useEffect(() => {
    if (!signedIn || !("PushManager" in window) || !("serviceWorker" in navigator)) return;
    let active = true;
    const updatePermission = () => setPermission(Notification.permission);
    updatePermission();
    window.addEventListener("focus", updatePermission);
    document.addEventListener("visibilitychange", updatePermission);
    void Promise.all([
      fetch("/api/push").then(response => response.json()),
      navigator.serviceWorker.getRegistration().then(registration => registration?.pushManager.getSubscription()),
    ]).then(async ([config, subscription]) => {
      const registered = subscription && Notification.permission === "granted" &&
        (await pushRequest({ endpoint: subscription.endpoint, check: true })).ok;
      if (!active) return;
      setKey(config.key ?? undefined);
      setSubscribed(!!registered);
    }).catch(() => {});
    return () => {
      active = false;
      window.removeEventListener("focus", updatePermission);
      document.removeEventListener("visibilitychange", updatePermission);
    };
  }, [signedIn]);

  async function togglePush() {
    setBusy(true);
    setMessage("");
    try {
      if (subscribed && Notification.permission === "granted") {
        await disablePhonePush();
        setSubscribed(false);
      } else {
        const nextPermission = Notification.permission === "default" ? await Notification.requestPermission() : Notification.permission;
        setPermission(nextPermission);
        if (nextPermission !== "granted") {
          setMessage("You can enable notifications later from Profile.");
          return;
        }
        await navigator.serviceWorker.register("/sw.js");
        const registration = await navigator.serviceWorker.ready;
        const subscription = await registration.pushManager.getSubscription() ??
          await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
        await registerDevice(subscription);
        setSubscribed(true);
        setMessage("Phone notifications enabled.");
      }
    } catch {
      setMessage("Could not update phone notifications. Try again.");
    } finally { setBusy(false); }
  }

  const showInstall = !settings && (!signedIn || home) && !installed && !dismissed && (ios || android || prompt);
  const pushSupported = !!permission && (!ios || installed);
  const showOffer = home && signedIn && (installed || android) && pushSupported &&
    !!key && permission === "default" && !subscribed && !offerHidden;
  useEffect(() => {
    if (showOffer) {
      offerShown.current = true;
      localStorage.setItem("amarmess-phone-push-offer", "1");
    }
    if (!home && offerShown.current) setOfferHidden(true);
  }, [home, showOffer]);

  if (settings) {
    const blocked = permission === "denied";
    const enabled = permission === "granted" && subscribed;
    return <section className="panel phone-notification-profile" aria-label="Phone notifications">
      <div className="phone-notification-row">
        <h2>Phone notifications</h2>
        {blocked || !key || !pushSupported
          ? <span className="phone-notification-badge">{blocked ? "Blocked" : "Unavailable"}</span>
          : <div className="tabs"><button type="button" aria-pressed={enabled} disabled={busy}
              onClick={togglePush}>{busy ? "Updating…" : enabled ? "On" : "Off · Enable"}</button></div>}
      </div>
      {blocked && <p>{android
        ? "Open AmarMess in Chrome, then tap Site info → Permissions → Notifications → Allow. Reopen AmarMess and tap Enable. If Chrome notifications are off, turn them on in Android Settings."
        : "Allow AmarMess notifications in your phone or browser settings, then return here to enable them."}</p>}
      {ios && !installed && <p>Add AmarMess to your Home Screen and open it there to enable notifications.</p>}
      {message && !blocked && <p role="status">{message}</p>}
    </section>;
  }
  if (!showInstall && !showOffer) return null;
  return <section className="phone-app" aria-label="AmarMess on your phone">
    {showInstall && <>
      <div><strong>Install AmarMess</strong>
        {ios && <p>Open Share and tap Add to Home Screen.</p>}
        {android && !prompt && <p>Open your browser menu and choose Install app or Add to Home screen.</p>}
      </div>
      {prompt && <button type="button" onClick={async () => {
        try { if ((await prompt.prompt()).outcome === "accepted") setInstalled(true); }
        catch { setMessage("Use your browser menu to add AmarMess to the Home Screen."); }
        finally { setPrompt(undefined); }
      }}>Install</button>}
      <button type="button" className="secondary" onClick={() => {
        localStorage.setItem("amarmess-install-dismissed", "1");
        setDismissed(true);
      }}>Dismiss</button>
    </>}
    {showOffer && <>
      <p>Get ledger updates on your phone.</p>
      <button type="button" className="secondary" disabled={busy} onClick={async () => {
        await togglePush();
        setOfferHidden(true);
      }}>Enable notifications</button>
      <button type="button" className="secondary" onClick={() => setOfferHidden(true)}>Not now</button>
    </>}
    {message && <p role="status">{message}</p>}
  </section>;
}
