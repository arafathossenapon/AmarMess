"use client";
import { useEffect, useState } from "react";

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

export default function PhoneApp({ signedIn, settings }: { signedIn: boolean; settings: boolean }) {
  const [prompt, setPrompt] = useState<InstallPrompt>();
  const [android, setAndroid] = useState(false);
  const [ios, setIos] = useState(false);
  const [installed, setInstalled] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const [key, setKey] = useState<string>();
  const [subscribed, setSubscribed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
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
    return () => { active = false; };
  }, [signedIn]);

  async function togglePush() {
    setBusy(true);
    setMessage("");
    try {
      if (subscribed) {
        await disablePhonePush();
        setSubscribed(false);
      } else {
        if (await Notification.requestPermission() !== "granted") {
          setMessage("Allow notifications in your browser or phone settings to enable alerts.");
          return;
        }
        const registration = await navigator.serviceWorker.ready;
        const subscription = await registration.pushManager.getSubscription() ??
          await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
        try { await registerDevice(subscription); }
        catch (error) { await subscription.unsubscribe(); throw error; }
        setSubscribed(true);
        setMessage("Phone notifications enabled.");
      }
    } catch {
      setMessage("Could not update phone notifications. Try again.");
    } finally { setBusy(false); }
  }

  async function testPush() {
    setBusy(true);
    setMessage("");
    try {
      const registration = await navigator.serviceWorker.getRegistration();
      const subscription = await registration?.pushManager.getSubscription();
      if (!subscription) {
        setSubscribed(false);
        setMessage("Enable phone notifications again to reconnect this device.");
        return;
      }
      const response = await pushRequest({ endpoint: subscription.endpoint, test: true });
      if (response.status === 404 || response.status === 410) {
        await subscription.unsubscribe();
        setSubscribed(false);
        setMessage("Enable phone notifications again to reconnect this device.");
      } else if (response.ok) {
        setMessage("Test sent. Check your phone’s notification bar.");
      } else {
        setMessage("The push service rejected the test. Try again.");
      }
    } catch {
      setMessage("Could not send the test notification. Try again.");
    } finally { setBusy(false); }
  }

  const showInstall = !installed && !dismissed && (ios || android || prompt);
  const showPush = signedIn && (settings || installed || android) && key && (!ios || installed);
  if (!showInstall && !showPush) return null;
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
    {showPush && !subscribed && <p>Allow phone notifications to receive ledger updates when AmarMess is closed.</p>}
    {showPush && subscribed && settings && <button type="button" className="secondary" disabled={busy} onClick={testPush}>Send test notification</button>}
    {showPush && (!subscribed || settings) && <button className="secondary" type="button" disabled={busy}
      onClick={togglePush}>{subscribed ? "Turn off phone notifications" : "Enable phone notifications"}</button>}
    {message && <p role="status">{message}</p>}
  </section>;
}
