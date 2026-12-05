"use client";

import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { createAuthClient } from "better-auth/react";
import { ArrowUpRight, CheckCircle2, Bell, CalendarDays, CircleDollarSign, KeyRound, LayoutDashboard, LogOut, Menu, Pencil, Settings, ShoppingBasket, Soup, UserRound, Users, Wallet, X } from "lucide-react";
import PhoneApp, { disablePhonePush } from "./phone-app";
import { activePeriod, dhakaNow, kindLabels, minPasswordLength, money, profilePhotoBytes, quantity, slots, split, summarize, totalMeals, zero, type Counts, type Entry, type Language, type Mess, type Period, type Person } from "../lib/domain";
import { LanguageContext, translate, useText } from "./language";

const auth = createAuthClient();
const nav = [
  ["Home", LayoutDashboard], ["Add Deposit", Wallet], ["Add Meal", Soup], ["Add Cost", ShoppingBasket],
  ["Active Month Details", CalendarDays], ["All Month Details", CalendarDays], ["Start New Month", CalendarDays],
  ["Mess Members", Users], ["Change Manager", UserRound], ["Mess Settings", Settings], ["Delete Mess", Settings],
] as const;
const accountNav = [["Notifications", Bell], ["Profile", UserRound], ["My Messes", Users]] as const;
type Page = typeof nav[number][0] | typeof accountNav[number][0];
const pageHash = (page: Page) => "#" + page.toLowerCase().replaceAll(" ", "-");
const entryPages = { meal: "Add Meal", deposit: "Add Deposit", food: "Add Cost", shared: "Add Cost", individual: "Add Cost" } as const;
const isEntryKind = (value: unknown): value is Entry["kind"] =>
  typeof value === "string" && Object.hasOwn(entryPages, value);
type Payload = Record<string, unknown>;
type Save = (payload: Payload) => Promise<boolean>;
type ResetCode = { resetCode: string; expiresAt: number };
type WorkspaceState = { revision?: number; mess: Mess | null; member?: string; owner?: boolean; workspaceId: string | null; workspaces: { id: string; name: string }[] };
const number = (value: FormDataEntryValue | null) => Math.round(Number(String(value ?? "").replace(",", ".")) * 100);
const values = (form: FormData, prefix = "") => Object.fromEntries(slots.map(slot => [slot, number(String(form.get(prefix + slot) ?? "").replace(",", "."))])) as Counts;
const str = (form: FormData, key: string) => String(form.get(key) ?? "");
const labels = { breakfast: "Breakfast", lunch: "Lunch", dinner: "Dinner" };
const nameOf = (mess: Mess, id: string) => mess.people.find(person => person.id === id)?.name ?? "Member";
const formatDate = (date: string) => new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeZone: "Asia/Dhaka" }).format(new Date(date));
function Panel({ title, children }: { title: string; children: ReactNode }) {
  const t = useText();
  return <section className="panel"><h2>{t(title)}</h2>{children}</section>;
}
function Field({ label, children }: { label: string; children: ReactNode }) {
  const t = useText();
  return <label className="field"><span>{t(label)}</span>{children}</label>;
}
function DateField({ value, min, max }: { value?: string; min?: string; max?: string }) {
  return <Field label="Date"><input type="date" name="date" required defaultValue={value ?? dhakaNow().date} min={min} max={max} /></Field>;
}
const moneyAmount = "(?:1000000(?:[.,]0{1,2})?|[0-9]{1,6}(?:[.,][0-9]{0,2})?|[.,][0-9]{1,2})";
const signedMoneyAmount = "-?" + moneyAmount;
const positiveMoneyAmount = "(?!0*(?:[.,]0*)?$)" + moneyAmount;
function MoneyField({ name = "amount", label = "Amount (BDT)", signed = false, required = true }: { name?: string; label?: string; signed?: boolean; required?: boolean }) {
  return <Field label={label}><input name={name} type="text" inputMode="decimal" pattern={signed ? signedMoneyAmount : moneyAmount} placeholder="0.00" required={required} /></Field>;
}
function Notes({ label = "Note" }: { label?: string }) {
  const t = useText();
  return <Field label={label}><textarea name="note" rows={3} maxLength={500} placeholder={t("Optional")} /></Field>;
}
function MealFields({ counts = zero, prefix = "", increments, memberName }: { counts?: Counts; prefix?: string; increments?: Counts; memberName?: string }) {
  const t = useText();
  const [draft, setDraft] = useState(() => Object.fromEntries(slots.map(slot => [slot, quantity(counts[slot])])) as Record<keyof Counts, string>);
  const pattern = String.raw`(?:100(?:[.,]0{1,2})?|[0-9]{1,2}(?:[.,][0-9]{0,2})?|[.,][0-9]{1,2})`;
  const read = (slot: keyof Counts) => number(draft[slot].replace(",", "."));
  function adjust(slot: keyof Counts, step: number) {
    const current = read(slot);
    const next = Math.min(10000, Math.max(0, (Number.isFinite(current) ? current : 0) + step));
    setDraft(previous => ({ ...previous, [slot]: quantity(next) }));
  }
  return <>
    {memberName && <div className="meal-member-heading">
      <h3>{memberName}</h3>
      <output aria-label={t("Total")}>{t("Total")}: {quantity(slots.reduce((total, slot) => total + (read(slot) || 0), 0))}</output>
    </div>}
    <div className={increments ? "meal-fields meal-portion-fields" : "meal-fields"}>
    {slots.map(slot => {
      const label = t(labels[slot]);
      const step = increments?.[slot] ?? 0;
      return <div className="field" key={slot}>
        <span>{label}</span>
        <div className={increments ? "meal-stepper" : undefined}>
          {increments && <button type="button" className="secondary" aria-label={t("Decrease") + " " + label} disabled={!step || read(slot) <= 0} onClick={() => adjust(slot, -step)}>−</button>}
          <input aria-label={label} name={prefix + slot} type="text" inputMode="decimal" required pattern={pattern}
            {...(increments ? { value: draft[slot], onChange: (event: React.ChangeEvent<HTMLInputElement>) => {
              const value = event.target.value;
              setDraft(previous => ({ ...previous, [slot]: value }));
            } } : { defaultValue: quantity(counts[slot]) })} />
          {increments && <button type="button" className="secondary" aria-label={t("Increase") + " " + label} disabled={!step || read(slot) >= 10000} onClick={() => adjust(slot, step)}>+</button>}
        </div>
      </div>;
    })}
    </div>
  </>;
}
function MemberSelect({ people, name = "member" }: { people: Person[]; name?: string }) {
  const t = useText();
  return <Field label="Member"><select name={name} required defaultValue=""><option disabled value="">{t("Select a member")}</option>
    {people.map(person => <option key={person.id} value={person.id}>{person.name}</option>)}</select></Field>;
}
function Check({ name, children, value, checked }: { name: string; children: ReactNode; value?: string; checked?: boolean }) {
  return <label className="check"><input name={name} type="checkbox" value={value} defaultChecked={checked} />{children}</label>;
}
function Form({ children, label, action, save, danger, resetOnSuccess }: { children: ReactNode; label: string; action: (data: FormData) => Payload; save: Save; danger?: boolean; resetOnSuccess?: boolean }) {
  const t = useText();
  const [busy, setBusy] = useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    const form = event.currentTarget;
    try {
      const saved = await save(action(new FormData(form)));
      if (saved && resetOnSuccess) form.reset();
    } finally { setBusy(false); }
  }
  return <form onSubmit={submit}>{children}<button className={danger ? "danger" : "primary"} disabled={busy}>{t(busy ? "Saving…" : label)}</button></form>;
}
function Login({ onLogin, error, setError }: { onLogin: () => Promise<void>; error: string; setError: (error: string) => void }) {
  const [register, setRegister] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [resetDone, setResetDone] = useState(false);
  const [busy, setBusy] = useState(false);
  const accountForm = register ? "activate-account" : "sign-in";
  const emailField = register ? "activation-email" : "email";
  const passwordField = register ? "new-password" : "current-password";
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const credentials = { email: str(form, emailField).trim().toLowerCase(), password: str(form, passwordField) };
    setBusy(true);
    setError("");
    try {
      const result = register
        ? await auth.signUp.email({ ...credentials, name: str(form, "name") }, { headers: { "x-mess-invite": str(form, "code").trim() } })
        : await auth.signIn.email(credentials);
      if (result.error) setError(result.error.message ?? "Unable to sign in.");
      else await onLogin();
    } catch { setError("Unable to reach the account service."); }
    finally { setBusy(false); }
  }
  async function resetPassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const password = str(form, "password");
    if (password !== str(form, "confirm")) { setError("Passwords do not match."); return; }
    setBusy(true);
    setError("");
    try {
      const result = await auth.resetPassword({ token: str(form, "code").trim(), newPassword: password });
      if (result.error) setError("The reset could not be completed. Check your code or ask the owner for a new one.");
      else { setResetting(false); setResetDone(true); }
    } catch { setError("Unable to reach the account service."); }
    finally { setBusy(false); }
  }
  return <div className="login"><div className="login-intro"><Brand /><h1>Manage meals.<br />Settle expenses.</h1><p>Track your mess's meals, deposits, and shared expenses in one place.</p><Soup size={130} strokeWidth={1} aria-hidden /></div>
    <div className="login-form"><Panel title={resetting ? "Reset password" : register ? "Create an account" : "Sign in"}>
      {error && <p role="alert" className="notice error">{error}</p>}
      {resetDone && !resetting && <p role="status" className="notice">Password reset. Sign in with your new password.</p>}
      {resetting ? <form key="reset-password" id="reset-password" name="reset-password" onSubmit={resetPassword}>
        <Field label="Owner reset code"><input name="code" required autoComplete="off" /></Field>
        <Field label="New password"><input name="password" type="password" required minLength={minPasswordLength} maxLength={128} autoComplete="new-password" /></Field>
        <Field label="Confirm password"><input name="confirm" type="password" required minLength={minPasswordLength} maxLength={128} autoComplete="new-password" /></Field>
        <button className="primary" disabled={busy}>Reset password</button>
      </form> : <form key={accountForm} id={accountForm} name={accountForm} onSubmit={submit}>
        {register && <Field label="Name"><input name="name" required minLength={2} maxLength={90} autoComplete="name" /></Field>}
        <Field label="Email"><input id={emailField} name={emailField} required type="email" autoComplete="username" /></Field>
        <Field label="Password"><input id={passwordField} name={passwordField} required type="password" minLength={register ? minPasswordLength : undefined} autoComplete={passwordField} /></Field>
        {register && <details><summary>Invitation from the original AmarMess workspace</summary>
          <Field label="Legacy invitation code (optional)"><input name="code" autoComplete="off" /></Field>
        </details>}
        <button className="primary" disabled={busy}>{register ? "Create account" : "Sign in"}</button>
      </form>}
      {resetting ? <button className="text-button" onClick={() => { setResetting(false); setError(""); }}>Back to sign in</button>
        : <div className="actions"><button className="text-button" onClick={() => { setRegister(!register); setError(""); }}>{register ? "Back to sign in" : "Create an account"}</button>
          {!register && <button className="text-button" onClick={() => { setResetting(true); setError(""); setResetDone(false); }}>Use an owner reset code</button>}</div>}
    </Panel></div></div>;
}
function Brand({ onHome }: { onHome?: () => void }) {
  return <a className="brand" href={onHome ? "#home" : "/"} onClick={event => {
    if (!onHome || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    onHome();
  }}><span><Soup size={23} aria-hidden /></span> AmarMess</a>;
}
export default function Home() {
  const [page, setPage] = useState<Page>("Home");
  const [state, setState] = useState<WorkspaceState | null>(null);
  const [error, setError] = useState("");
  const [feedback, setFeedback] = useState("");
  const [ledgerKind, setLedgerKind] = useState<Entry["kind"]>("meal");
  const [costFormVersion, setCostFormVersion] = useState(0);
  const [entryConfirmation, setEntryConfirmation] = useState<Entry["kind"] | "updated" | "removed" | null>(null);
  const workspace = useRef<HTMLElement>(null);
  const [loading, setLoading] = useState(true);
  async function load(selected?: string) {
    try {
      const url = new URL(window.location.href);
      const fromPush = url.searchParams.get("workspace");
      const remembered = selected ?? fromPush ?? sessionStorage.getItem("amarmess-workspace");
      let response = await fetch("/api/ledger", { headers: remembered ? { "x-mess-id": remembered } : {} });
      if (response.status === 403 && remembered && !selected) response = await fetch("/api/ledger");
      if (response.status === 401) { setState(null); return false; }
      const data = await response.json();
      if (!response.ok) throw new Error(data.error);
      if (fromPush) {
        url.searchParams.delete("workspace");
        window.history.replaceState(null, "", url);
      }
      setState(data);
      return true;
    } catch (error) { setError(error instanceof Error ? error.message : "Could not load the ledger."); return false; }
    finally { setLoading(false); }
  }
  useEffect(() => { void load(); }, []);
  const workspaceId = state?.workspaceId;
  useEffect(() => {
    if (workspaceId) sessionStorage.setItem("amarmess-workspace", workspaceId);
    else if (workspaceId === null) sessionStorage.removeItem("amarmess-workspace");
  }, [workspaceId]);
  useEffect(() => {
    if (!workspaceId || !state?.member) return;
    const controller = new AbortController();
    let pending = false;
    async function refreshActivity() {
      if (pending || document.hidden) return;
      pending = true;
      try {
        const response = await fetch("/api/ledger", {
          headers: { "x-mess-id": workspaceId!, "x-ledger-revision": String(state?.revision ?? "") }, cache: "no-store", signal: controller.signal,
        });
        if (!response.ok || response.status === 204) return;
        const latest: WorkspaceState = await response.json();
        if (latest.workspaceId === workspaceId) {
          setState(previous => previous === state ? latest : previous);
        }
      } catch {
        // A temporary network failure can be retried on the next interval.
      } finally { pending = false; }
    }
    const timer = window.setInterval(refreshActivity, 10_000);
    document.addEventListener("visibilitychange", refreshActivity);
    return () => {
      controller.abort();
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refreshActivity);
    };
  }, [state, workspaceId]);
  const updates = state?.mess && state.member ? activityEntries(state.mess, state.member) : [];
  const readKey = workspaceId && state?.member ? "amarmess-notifications:" + workspaceId + ":" + state.member : "";
  const latestActivity = updates[0]?.createdAt ?? "";
  const [seen, setSeen] = useState<{ key: string; time: string }>({ key: "", time: "" });
  useEffect(() => {
    if (!readKey) return;
    const stored = localStorage.getItem(readKey) ?? "";
    const time = page === "Notifications" && latestActivity > stored ? latestActivity : stored;
    if (time !== stored) localStorage.setItem(readKey, time);
    setSeen({ key: readKey, time });
  }, [readKey, page, latestActivity]);
  const unread = page === "Notifications" || seen.key !== readKey ? 0 : updates.filter(row => row.createdAt > seen.time).length;
  const badge = unread > 0 && <span className="notification-badge" aria-label={unread + " unread notifications"}>{unread}</span>;
  async function postLedger(payload: Payload) {
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    if (workspaceId) headers["x-mess-id"] = workspaceId;
    if (state?.revision !== undefined) headers["x-ledger-revision"] = String(state.revision);
    const response = await fetch("/api/ledger", { method: "POST", headers, body: JSON.stringify(payload) });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error);
    return data;
  }
  async function generateReset(member: string): Promise<ResetCode> {
    return postLedger({ op: "memberReset", member });
  }
  const save: Save = async payload => {
    setError(""); setFeedback("");
    try {
      const data = await postLedger(payload);
      setState(previous => {
        if (!previous || previous.workspaceId !== workspaceId) return previous;
        if (data.workspaceId === workspaceId && previous.revision !== undefined && data.revision < previous.revision) return previous;
        if (data.periodId && previous.mess) {
          if (previous.revision === data.revision) return previous;
          const periods = previous.mess.periods.map(period => period.id === data.periodId
            ? { ...period, entries: data.entries ?? [...period.entries, data.appended] } : period);
          return { ...previous, revision: data.revision, mess: { ...previous.mess, periods } };
        }
        const workspaces = data.workspaces ?? previous.workspaces.map(item =>
          item.id === data.workspaceId ? { ...item, name: data.mess.name } : item);
        return { ...previous, ...data, workspaces };
      });
      if (isEntryKind(payload.op)) setEntryConfirmation(payload.op);
      else if (payload.op === "updateMeal" || payload.op === "updateDeposit" || payload.op === "updateExpense") setEntryConfirmation("updated");
      else if (payload.op === "removeEntry") setEntryConfirmation("removed");
      else setFeedback(data.invitation ? "Invitation code (share privately): " + data.invitation : "Changes saved.");
      return true;
    } catch (error) { setError(error instanceof Error ? error.message : "Could not save your changes."); return false; }
  };
  const [menuOpen, setMenuOpen] = useState(false);
  const drawer = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const narrow = window.matchMedia("(max-width: 940px)");
    const closeOnDesktop = () => { if (!narrow.matches) drawer.current?.close(); };
    narrow.addEventListener("change", closeOnDesktop);
    return () => narrow.removeEventListener("change", closeOnDesktop);
  }, []);
  useEffect(() => {
    function syncPage() {
      const match = [...nav, ...accountNav].find(([name]) => pageHash(name) === window.location.hash.split("?")[0]);
      setPage(match?.[0] ?? "Home");
      const category = new URLSearchParams(window.location.hash.split("?")[1]).get("category");
      setLedgerKind(isEntryKind(category) ? category : "meal");
      setEntryConfirmation(null);
    }
    syncPage();
    window.addEventListener("hashchange", syncPage);
    return () => window.removeEventListener("hashchange", syncPage);
  }, []);
  const go = (next: Page, category?: Entry["kind"]) => {
    const hash = pageHash(next) + (category ? "?category=" + category : "");
    if (window.location.hash !== hash) window.location.hash = hash;
    setLedgerKind(category ?? "meal");
    drawer.current?.close();
    setPage(next); setFeedback(""); setError(""); setEntryConfirmation(null);
  };
  async function logout() {
    await disablePhonePush().catch(console.error);
    const result = await auth.signOut();
    if (result.error) { setError(result.error.message ?? "Sign out failed."); return; }
    setState(null); go("Home");
  }
  if (loading) return <main className="loading"><Brand /><p>Loading workspace…</p></main>;
  if (!state) return <><Login onLogin={async () => { await load(); }} error={error} setError={setError} /><PhoneApp signedIn={false} settings={false} /></>;
  const mess = state.mess;
  const user = mess?.people.find(person => person.id === state.member);
  const language = user?.language ?? "en";
  const t = (text: string) => translate(language, text);
  const period = mess ? activePeriod(mess) : undefined;
  const manager = !!user && mess?.manager === user.id;
  const can = (permission: "deposit" | "meal" | "expense") => manager || !!user?.permissions.includes(permission);
  const shortcuts = [nav[0], nav[4], accountNav[0], accountNav[1]];
  const navigation = <><nav aria-label={t("Workspace")}>{nav.map(([item, Icon]) => <button key={item} onClick={() => go(item)} aria-current={page === item ? "page" : undefined}>
      <Icon size={19} />{t(item)}</button>)}</nav><nav className="account-nav" aria-label={t("Account")}>{accountNav.map(([item, Icon]) => <button key={item} onClick={() => go(item)} aria-current={page === item ? "page" : undefined}><span className="notification-icon"><Icon size={19} aria-hidden />{item === "Notifications" && badge}</span>{t(item)}</button>)}</nav><button className="logout" onClick={logout}><LogOut size={18} /> {t("Sign out")}</button></>;
  return <LanguageContext.Provider value={language}><div className="shell" lang={language}>
    <aside><div className="sidebar-header">
      {mess && <button type="button" className="mobile-menu secondary" aria-label={t("Open menu")} aria-haspopup="dialog" aria-expanded={menuOpen} aria-controls="workspace-drawer" onClick={() => {
        drawer.current?.showModal();
        setMenuOpen(true);
      }}><Menu size={23} aria-hidden /></button>}
      <Brand onHome={() => go("Home")} />
    </div>{mess && <div className="sidebar-links">{navigation}</div>}</aside>
    <dialog ref={drawer} id="workspace-drawer" className="workspace-drawer" aria-labelledby="drawer-title"
      onClose={() => setMenuOpen(false)} onClick={event => { if (event.target === event.currentTarget) event.currentTarget.close(); }}>
      <div className="drawer-content">
        <header><h2 id="drawer-title">{t("Menu")}</h2><button type="button" className="secondary" aria-label={t("Close menu")} autoFocus onClick={() => drawer.current?.close()}><X size={20} aria-hidden /></button></header>
        <div className="sidebar-links">{navigation}</div>
      </div>
    </dialog>
    <main className="workspace" ref={workspace}>
    <PhoneApp signedIn={!!user} settings={false} home={page === "Home"} />
      <header className="top">
        <div><p>{mess?.name ?? "Your workspace"}</p><h1>{mess ? t(page) : t("My Messes")}</h1></div>
        {user && <div className="top-account">
          {page === "Home" && <button type="button" className="desktop-notification" aria-label={t("Notifications") + (unread ? " (" + unread + ")" : "")} onClick={() => go("Notifications")}>
            <span className="notification-icon"><Bell size={23} aria-hidden />{badge}</span>
          </button>}
          <button type="button" className="identity profile-shortcut" aria-label={`${t("Profile")} · ${user.name}`} onClick={() => go("Profile")}>
            <MemberAvatar person={user} />
            <span>{user.name}<small>{t(manager ? "Manager" : "Member")}</small></span>
          </button>
        </div>}
      </header>
      {error && <div role="alert" className="notice error">{error}</div>}
      {feedback && <div role="status" className="notice">{t(feedback)}</div>}
      {(!mess || page === "My Messes") && <MessPicker workspaces={state.workspaces} selected={state.workspaceId}
        save={async payload => { const saved = await save(payload); if (saved) go("Home"); return saved; }}
        open={async id => { if (await load(id)) go("Home"); }} />}
      {!mess && <button className="secondary" onClick={logout}>Sign out</button>}
      {mess && user && <>
        {page === "Home" && <Overview mess={mess} period={period} user={user} go={go} />}
        {(page === "Active Month Details" || page === "All Month Details") && <Periods key={page + ledgerKind} initialKind={ledgerKind} mess={mess} manager={manager} archive={page === "All Month Details"} save={save} />}
        {page === "Start New Month" && <StartMonth period={period} manager={manager} save={save} onStarted={() => go("Active Month Details")} />}
        {page === "Change Manager" && <ChangeManager mess={mess} user={user} manager={manager} save={save} />}
        {page === "Delete Mess" && <DeleteMess mess={mess} manager={manager} save={save} />}
        {page === "Mess Members" && <Members key={workspaceId} mess={mess} period={period} user={user} manager={manager} owner={!!state.owner} save={save} generateReset={generateReset} />}
        {page === "Mess Settings" && <SettingsPage mess={mess} manager={manager} save={save} />}
        {page === "Profile" && <Profile user={user} save={save} />}
        {page === "Notifications" && <Activity mess={mess} user={user} updates={updates} />}
        {page === "Add Deposit" && <div className="deposit-entry"><Panel title="Record a deposit">{period && can("deposit")
          ? <Form save={save} label="Add deposit" resetOnSuccess action={f => ({ op: "deposit", date: str(f, "date"), member: str(f, "member"), amount: number(f.get("amount")), note: str(f, "note") })}>
            <DateField min={period.start} max={dhakaNow().date} /><MemberSelect people={mess.people} /><MoneyField signed /><Notes />
          </Form> : <p>{period ? "A manager or member with deposit permission can record deposits." : "Start an accounting period to record deposits."}</p>}</Panel></div>}
        {page === "Add Meal" && (period && can("meal") ? <Meals mess={mess} period={period} save={save} /> : <Panel title="Meals"><p>{period ? "Meal entry is available to the manager and members with meal permission." : "Start an accounting period to record meals."}</p></Panel>)}
        {page === "Add Cost" && (period && can("expense") ? <Expenses formVersion={costFormVersion} mess={mess} period={period} save={save} /> : <Panel title="Expenses"><p>{period ? "A manager or member with expense permission can record costs." : "Start an accounting period to record expenses."}</p></Panel>)}
      </>}
      {(entryConfirmation === "updated" || entryConfirmation === "removed") &&
        (page === "Active Month Details" || page === "All Month Details") &&
        <EntryConfirmation kind={entryConfirmation} onClose={() => setEntryConfirmation(null)} onHome={() => go("Home")} />}
      {isEntryKind(entryConfirmation) && page === entryPages[entryConfirmation] &&
        <EntryConfirmation kind={entryConfirmation} onClose={() => setEntryConfirmation(null)}
          onHome={() => go("Home")} onLedger={() => go("Active Month Details", entryConfirmation)}
          onAddMore={() => {
            if (page === "Add Cost") setCostFormVersion(version => version + 1);
            else workspace.current?.querySelector<HTMLInputElement>('input[type="date"]')?.focus();
          }} />}
    </main>
    {mess && user && <nav className="mobile-shortcuts" aria-label={t("Quick navigation")}>
      {shortcuts.map(([item, Icon]) => <button key={item} onClick={() => go(item)} aria-current={page === item ? "page" : undefined}>
        <span className="notification-icon"><Icon size={20} aria-hidden />{item === "Notifications" && badge}</span><span>{t(item === "Active Month Details" ? "Ledger" : item)}</span>
      </button>)}
    </nav>}
  </div></LanguageContext.Provider>;
}
function MemberAvatar({ person }: { person: Person }) {
  return <span className="avatar" aria-hidden>
    {person.photo ? <img src={person.photo} alt="" /> : person.name.slice(0, 1).toUpperCase()}
  </span>;
}
function MessPicker({ workspaces, selected, save, open }: {
  workspaces: WorkspaceState["workspaces"]; selected: string | null; save: Save; open: (id: string) => Promise<void>;
}) {
  const t = useText();
  const [switching, setSwitching] = useState(false);
  const [newMessId] = useState(() => crypto.randomUUID());
  return <div className="stack">
    {!!workspaces.length && <Panel title="Your messes">
      <ul className="compact">{workspaces.map(item => <li key={item.id}>
        <strong>{item.name}</strong>{" "}
        {item.id === selected ? <span>{t("Current mess")}</span> : <button className="secondary" disabled={switching} onClick={async () => {
          setSwitching(true);
          try { await open(item.id); } finally { setSwitching(false); }
        }}>{t("Open mess")}</button>}
      </li>)}</ul>
    </Panel>}
    <div className="columns">
      <Panel title="Create new mess">
        <Form save={save} label="Create new mess" action={form => ({ op: "setup", name: str(form, "name"), workspaceId: newMessId })}>
          <Field label="Mess name"><input name="name" required minLength={2} maxLength={90} /></Field>
        </Form>
      </Panel>
      <Panel title="Join mess">
        <Form save={save} label="Join mess" action={form => ({ op: "join", code: str(form, "code") })}>
          <Field label="Invitation code"><input name="code" required autoComplete="off" aria-describedby="join-instructions" /></Field>
          <p id="join-instructions">{t("Ask the mess manager for a code issued to your account email.")}</p>
        </Form>
      </Panel>
    </div>
  </div>;
}
function Overview({ mess, period, user, go }: { mess: Mess; period?: Period; user: Person; go: (page: Page) => void }) {
  const t = useText();
  if (!period) return <Panel title="Your ledger is ready"><p>Start an accounting period to track meals and expenses.</p><button className="primary" onClick={() => go("All Month Details")}>View accounting periods</button></Panel>;
  const { members, totals } = summarize(period, mess.people);
  const mine = members[user.id];
  const stats = [
    { name: "Your meals", value: quantity(mine.meals), Icon: Soup },
    { name: "Your deposits", value: money(mine.deposits), Icon: Wallet },
    { name: "Your expenses", value: money(mine.expense), Icon: ShoppingBasket },
    { name: "Your balance", value: money(mine.balance), Icon: CircleDollarSign },
  ];
  return <div className="stack">
    <div className="dashboard-grid">
      <section className="panel mess-summary">
        <header className="summary-header"><div><h2>{period.name}</h2><p>{mess.name} · {t("Started")} {formatDate(period.start)}</p></div><span>{t("Active")}</span></header>
        <div className="summary-body"><dl>{[
          { label: "Mess balance", value: money(totals.balance), Icon: Wallet },
          { label: "Opening balance", value: money(totals.opening), Icon: Wallet, hidden: !totals.opening },
          { label: "Total deposits", value: money(totals.deposits), Icon: CircleDollarSign },
          { label: "Total meals", value: quantity(totals.meals), Icon: Soup },
          { label: "Meal costs", value: money(totals.food), Icon: ShoppingBasket },
          { label: "Meal rate", value: totals.meals ? money(totals.rate) : t("Pending meals"), Icon: CircleDollarSign },
          { label: "Individual costs", value: money(totals.individual), Icon: UserRound },
          { label: "Shared costs", value: money(totals.shared), Icon: Users },
        ].filter(row => !row.hidden).map(({ label, value, Icon }) => <div key={label}><dt><Icon size={16} aria-hidden />{t(label)}</dt><dd>{value}</dd></div>)}</dl>
        <button className="secondary summary-link" onClick={() => go("Active Month Details")}>{t("View ledger")} <ArrowUpRight size={16} aria-hidden /></button></div>
      </section>
      <div className="stack">
        <section className="personal-summary"><h2>{t("My summary")}</h2>
          <div className="stats">{stats.map(({ name, value, Icon }) => <div className="stat" key={name}><Icon size={19} aria-hidden /><strong>{value}</strong><p>{t(name)}</p></div>)}</div>
        </section>
        <MealAnalyzer periods={mess.periods} />
      </div>
    </div>
    <section><h2>{t("All members")} · {mess.people.length}</h2><div className="member-grid member-balance-grid">{mess.people.map(person => {
      const row = members[person.id];
      const balanceClass = row.balance < 0 ? "negative" : row.balance > 0 ? "positive" : "";
      return <article className="panel member-balance-card" key={person.id}>
        <header className="member-balance-header">
          <div className="identity">
            <MemberAvatar person={person} />
            <div><h3 title={person.name}>{person.name}</h3><p className={balanceClass}>{t(row.balance < 0 ? "Owes" : row.balance > 0 ? "Receives" : "Settled")}</p></div>
          </div>
          <div className="member-balance"><span>{t("Balance")}</span><strong className={balanceClass}>{money(row.balance)}</strong></div>
        </header>
        <dl className="member-balance-details">
          <div><dt>{t("Meals")}</dt><dd>{quantity(row.meals)}</dd></div>
          <div><dt>{t("Deposits")}</dt><dd>{money(row.deposits)}</dd></div>
          <div><dt>{t("Opening balance")}</dt><dd>{money(row.opening)}</dd></div>
          <div><dt>{t("Meal cost")}</dt><dd>{money(row.food)}</dd></div>
          <div><dt>{t("Individual cost")}</dt><dd>{money(row.individual)}</dd></div>
          <div><dt>{t("Shared cost")}</dt><dd>{money(row.shared)}</dd></div>
          <div className="member-balance-total"><dt>{t("Total cost")}</dt><dd>{money(row.expense)}</dd></div>
        </dl>
      </article>;
    })}</div></section>
  </div>;
}
function MealAnalyzer({ periods }: { periods: Period[] }) {
  const t = useText();
  const [stacked, setStacked] = useState(false);
  const [range, setRange] = useState<7 | 30>(7);
  const today = new Date(dhakaNow().date).getTime();
  const days = Array.from({ length: range }, (_, index) => {
    const date = new Date(today - (range - 1 - index) * 86400000).toISOString().slice(0, 10);
    return { date, counts: { ...zero }, recorded: false };
  });
  const byDate = new Map(days.map(day => [day.date, day]));
  for (const period of periods) {
    for (const entry of period.entries) {
      const day = byDate.get(entry.date);
      if (!day || entry.kind !== "meal" || !entry.counts) continue;
      day.recorded = true;
      for (const counts of Object.values(entry.counts)) {
        for (const slot of slots) day.counts[slot] += counts[slot];
      }
    }
  }
  const recorded = days.filter(day => day.recorded).map(day => totalMeals(day.counts));
  const highest = Math.max(0, ...recorded);
  const maximum = Math.max(1, highest);
  const average = recorded.length ? recorded.reduce((sum, value) => sum + value, 0) / recorded.length : 0;
  const label = (date: string) => date.slice(8) + "/" + date.slice(5, 7);
  return <section className="panel meal-analyzer" aria-labelledby="meal-analyzer-title">
    <header>
      <div><h2 id="meal-analyzer-title">{t("Meal Analyzer")}</h2><p>{t(range === 7 ? "Last 7 days" : "Last 30 days")} · {label(days[0].date)}–{label(days[range - 1].date)}</p></div>
      <div className="tabs" role="group" aria-label={t("Meal report range")}>
        <button aria-pressed={range === 7} onClick={() => setRange(7)}>{t("7 days")}</button>
        <button aria-pressed={range === 30} onClick={() => setRange(30)}>{t("30 days")}</button>
      </div>
      <div className="tabs" role="group" aria-label={t("Meal chart view")}>
        <button aria-pressed={!stacked} onClick={() => setStacked(false)}>{t("Total")}</button>
        <button aria-pressed={stacked} onClick={() => setStacked(true)}>{t("By meal")}</button>
      </div>
    </header>
    {recorded.length ? <>
      <p className="meal-analyzer-metrics">
        {stacked ? slots.map(slot => <span key={slot}><i data-slot={slot} aria-hidden />{t(labels[slot])}</span>) : <>
          <span>{t("Highest")} <strong>{quantity(highest)}</strong></span>
          <span>{t("Lowest")} <strong>{quantity(Math.min(...recorded))}</strong></span>
          <span title={t("Average across days with records")}>{t("Average")} <strong>{quantity(average)}</strong></span>
        </>}
      </p>
      <ul className="meal-analyzer-chart" data-range={range} tabIndex={range === 30 ? 0 : undefined} aria-label={t(range === 7 ? "Last 7 days" : "Last 30 days")}>
        {days.map(day => {
          const total = totalMeals(day.counts);
          const breakdown = slots.map(slot => t(labels[slot]) + " " + quantity(day.counts[slot])).join(" · ");
          const summary = day.recorded ? t("Total") + " " + quantity(total) + " · " + breakdown : t("No entry");
          return <li key={day.date} title={summary} aria-label={formatDate(day.date) + " · " + summary}>
            <strong>{day.recorded ? quantity(total) : "–"}</strong>
            <div className="meal-analyzer-bar" aria-hidden>
              {stacked ? slots.map(slot => <span key={slot} data-slot={slot} style={{ height: `${day.counts[slot] / maximum * 100}%` }} />)
                : <span style={{ height: `${total / maximum * 100}%` }} />}
            </div>
            <time dateTime={day.date}>{label(day.date)}</time>
          </li>;
        })}
      </ul>
    </> : <p className="meal-analyzer-empty">{t(range === 7 ? "No meals recorded in the last 7 days." : "No meals recorded in the last 30 days.")}</p>}
  </section>;
}
function BazarDates({ mess, period, person, editable, save }: { mess: Mess; period?: Period; person: Person; editable: boolean; save: Save }) {
  const t = useText();
  const dates = mess.bazar.filter(row => row.member === person.id && row.period === period?.id).sort((a, b) => a.date.localeCompare(b.date));
  return <div>{dates.length ? <ul className="compact">{dates.map(row => <li key={row.date}>{formatDate(row.date)} {editable && <button className="text-button" onClick={() => save({ op: "bazar", member: person.id, date: row.date, remove: true })}>{t("Remove")}</button>}</li>)}</ul> : <p>{t("No bazar dates set.")}</p>}
    {editable && period && <Form save={save} label="Set bazar date" action={f => ({ op: "bazar", member: person.id, date: str(f, "date"), remove: false })}><DateField min={period.start} /></Form>}
  </div>;
}
function Balances({ mess, period }: { mess: Mess; period: Period }) {
  const { members } = summarize(period, mess.people);
  return <div className="table-wrap"><table><thead><tr>{["Member", "Meals", "Opening", "Deposits", "Meal costs", "Individual", "Shared", "Total costs", "Balance"].map(key => <th key={key}>{key}</th>)}</tr></thead>
    <tbody>{mess.people.map(person => { const row = members[person.id]; return <tr key={person.id}><th scope="row">{person.name}</th><td>{quantity(row.meals)}</td>
      {[row.opening, row.deposits, row.food, row.individual, row.shared, row.expense].map((item, index) => <td key={index}>{money(item)}</td>)}
      <td className={row.balance < 0 ? "negative" : "positive"}>{money(row.balance)}</td></tr>; })}</tbody></table></div>;
}
function closeWithMotion(dialog: HTMLDialogElement | null, afterClose?: () => void) {
  if (!dialog?.open) { afterClose?.(); return; }
  if (dialog.classList.contains("dialog-leaving")) return;
  function finish() {
    dialog!.close();
    dialog!.classList.remove("dialog-leaving");
    afterClose?.();
  }
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) { finish(); return; }
  dialog.classList.add("dialog-leaving");
  const exit = dialog.getAnimations().find(animation => animation instanceof CSSAnimation && animation.animationName === "dialog-out");
  if (exit) void exit.finished.then(finish, finish);
  else finish();
}

function EntryConfirmation({ kind, onClose, onHome, onLedger, onAddMore }: {
  kind: Entry["kind"] | "updated" | "removed"; onClose: () => void; onHome: () => void; onLedger?: () => void; onAddMore?: () => void;
}) {
  const t = useText();
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  const { title, note, view, more, Icon } = kind === "updated" || kind === "removed"
    ? { title: kind === "updated" ? "Entry updated successfully" : "Entry deleted successfully", note: "The month details reflect your change.", view: "Back to month details", more: "", Icon: CheckCircle2 }
    : kind === "meal"
    ? { title: "Meal added successfully", note: "View your meals in Active Month Details.", view: "View meals", more: "Add more meals", Icon: Soup }
    : kind === "deposit"
      ? { title: "Deposit added successfully", note: "View your deposit in Active Month Details.", view: "View deposits", more: "Add another deposit", Icon: Wallet }
      : { title: "Cost added successfully", note: "View your cost in Active Month Details.", view: "View costs", more: "Add another cost", Icon: ShoppingBasket };
  return <dialog ref={dialog} onCancel={event => { event.preventDefault(); closeWithMotion(event.currentTarget); }} className="meal-default-dialog entry-confirmation" aria-labelledby="entry-confirmation-title" aria-describedby="entry-confirmation-note" onClose={onClose}>
    <div className="entry-confirmation-mark"><Icon size={36} aria-hidden /></div>
    <h2 id="entry-confirmation-title">{t(title)}</h2>
    <p id="entry-confirmation-note">{t(note)}</p>
    <div className="actions">
      <button type="button" className="secondary" onClick={() => closeWithMotion(dialog.current, onLedger)}>{t(view)}</button>
      {onAddMore && <button type="button" className="secondary" onClick={() => closeWithMotion(dialog.current, onAddMore)}>{t(more)}</button>}
      <button type="button" className="primary" onClick={() => closeWithMotion(dialog.current, onHome)}>{t("Go to Home")}</button>
    </div>
  </dialog>;
}
function Meals({ mess, period, save }: { mess: Mess; period: Period; save: Save }) {
  const t = useText();
  const today = dhakaNow().date;
  const [day, setDay] = useState(today);
  const [who, setWho] = useState("all");
  const [settingsError, setSettingsError] = useState(false);
  const settings = useRef<HTMLDialogElement>(null);
  const selected = mess.people.filter(person => who === "all" || person.id === who);
  const currentCounts: Record<string, Counts> = Object.assign({}, ...period.entries.filter(row => row.kind === "meal" && row.date === day).map(row => row.counts));
  const initialCounts = Object.fromEntries(selected.map(person => [person.id, currentCounts[person.id] ?? mess.mealDefaults ?? zero]));

  return <div className="meal-entry"><Panel title="Record daily meals">
    <div className="actions"><button type="button" className="secondary" aria-haspopup="dialog" onClick={() => {
      setSettingsError(false);
      settings.current?.querySelector("form")?.reset();
      settings.current?.showModal();
    }}>{t("Default meal settings")}</button></div>
    <dialog ref={settings} onCancel={event => { event.preventDefault(); closeWithMotion(event.currentTarget); }} className="meal-default-dialog" aria-labelledby="meal-default-title">
      <h2 id="meal-default-title">{t("Default meal settings")}</h2>
      <p>{t("These amounts prefill unsaved meals for every member. You can adjust them before saving the day.")}</p>
      {settingsError && <p className="notice error" role="alert">Defaults could not be saved. Close this window to see the error.</p>}
      <Form label="Save defaults" action={f => ({ op: "mealDefaults", counts: values(f) })} save={async payload => {
        setSettingsError(false);
        const saved = await save(payload);
        if (saved) closeWithMotion(settings.current);
        else setSettingsError(true);
        return saved;
      }}>
        <MealFields counts={mess.mealDefaults} />
        <button type="button" className="secondary" onClick={() => closeWithMotion(settings.current)}>{t("Cancel")}</button>
      </Form>
    </dialog>
    <div className="meal-fields"><Field label="Date"><input type="date" value={day} min={period.start} max={today} onChange={event => setDay(event.target.value)} /></Field>
      <Field label="Members"><select value={who} onChange={event => setWho(event.target.value)}><option value="all">{t("All members")}</option>{mess.people.map(person => <option value={person.id} key={person.id}>{person.name}</option>)}</select></Field></div>
    <Form key={day + who + JSON.stringify(initialCounts)} save={save} label="Add meal" action={f => ({ op: "meal", date: day, counts: Object.fromEntries(selected.map(person => [person.id, values(f, person.id)])) })}>
      {selected.map(person => <div className="subrow" key={person.id}><MealFields memberName={person.name} prefix={person.id} counts={initialCounts[person.id]} increments={mess.mealDefaults ?? zero} /></div>)}
    </Form>
  </Panel></div>;
}
function Expenses({ mess, period, save, formVersion }: { formVersion: number; mess: Mess; period: Period; save: Save }) {
  const t = useText();
  const [type, setType] = useState<"food" | "shared" | "individual">("food");
  return <div className="expense-entry"><Panel title="Record an expense">
    <div className="tabs"><button aria-pressed={type === "food"} onClick={() => setType("food")}>{t("Meal Cost")}</button>
      <button aria-pressed={type !== "food"} onClick={() => setType("shared")}>{t("Other Cost")}</button></div>
    {type !== "food" && <Field label="Cost type"><select value={type} onChange={event => setType(event.target.value === "individual" ? "individual" : "shared")}>
      <option value="shared">{t("Shared")}</option><option value="individual">{t("Individual")}</option></select></Field>}
    <Form key={type + formVersion} save={save} label="Add cost" action={f => {
      const base = { op: type, date: str(f, "date"), note: str(f, "note") };
      if (type === "food") return { ...base, cost: number(f.get("amount")), shoppers: f.getAll("people"), credit: f.has("credit") };
      if (type === "shared") return { ...base, cost: number(f.get("amount")), members: f.getAll("people") };
      return { ...base, amounts: Object.fromEntries(f.getAll("people").map(id => [String(id), number(f.get(String(id)))])) };
    }}>
      <DateField min={period.start} max={dhakaNow().date} />
      {type === "shared" ? <SharedExpenseFields people={mess.people} /> : <>
        {type === "food" && <MoneyField />}
        <Notes label={type === "food" ? "Bazar list" : "Expense details"} />
        {type === "individual" ? <IndividualExpenseFields people={mess.people} /> : <>
          <ShopperPicker people={mess.people} />
          <Check name="credit">Credit the shoppers' deposits for this expense, split equally</Check>
        </>}
      </>}
    </Form>
  </Panel></div>;
}
function ShopperPicker({ people }: { people: Person[] }) {
  const [selected, setSelected] = useState<string[]>([]);
  const shoppers = people.filter(person => selected.includes(person.id));
  const available = people.filter(person => !selected.includes(person.id));
  return <fieldset className="shopper-picker">
    <legend>Shoppers</legend>
    {shoppers.length > 0 && <ul className="shopper-chips" aria-label="Selected shoppers">
      {shoppers.map(person => <li key={person.id}>
        <input type="hidden" name="people" value={person.id} />
        <span>{person.name}</span>
        <button type="button" aria-label={`Remove ${person.name}`} onClick={() => setSelected(ids => ids.filter(id => id !== person.id))}>
          <X size={16} aria-hidden />
        </button>
      </li>)}
    </ul>}
    <select aria-label="Add shopper" value="" disabled={available.length === 0}
      onChange={event => {
        const id = event.target.value;
        if (id) setSelected(ids => [...ids, id]);
      }}>
      <option value="" disabled>{available.length ? "Select a member" : "All members selected"}</option>
      {available.map(person => <option key={person.id} value={person.id}>{person.name}</option>)}
    </select>
  </fieldset>;
}
function IndividualExpenseFields({ people, initialAmounts }: { people: Person[]; initialAmounts?: Record<string, number> }) {
  const [excluded, setExcluded] = useState(() => initialAmounts ? people.filter(person => !(person.id in initialAmounts)).map(person => person.id) : []);
  return <fieldset className="individual-cost-members">
    <legend>Individual charges</legend>
    <p>Uncheck anyone you want to exclude, then enter the amounts.</p>
    {people.map(person => {
      const checked = !excluded.includes(person.id);
      return <div className="individual-cost-row" key={person.id}>
        <label><input type="checkbox" name="people" value={person.id} checked={checked}
          onChange={event => {
            const enabled = event.target.checked;
            setExcluded(ids => enabled ? ids.filter(id => id !== person.id) : [...ids, person.id]);
          }} /> <span>{person.name}</span></label>
        <input aria-label={`${person.name} amount (BDT)`} name={person.id}
          type="text" inputMode="decimal" pattern={positiveMoneyAmount}
          placeholder="0.00" defaultValue={initialAmounts?.[person.id] === undefined ? undefined : quantity(initialAmounts[person.id])} disabled={!checked} required={checked} />
      </div>;
    })}
  </fieldset>;
}
function SharedExpenseFields({ people, entry }: { people: Person[]; entry?: Entry }) {
  const [amount, setAmount] = useState(entry ? quantity(entry.cost ?? 0) : "");
  const [excluded, setExcluded] = useState(() => entry ? people.filter(person => !(person.id in (entry.amounts ?? {}))).map(person => person.id) : []);
  const selected = people.filter(person => !excluded.includes(person.id));
  const cents = number(amount);
  const validAmount = Number.isFinite(cents) && cents >= 1 && cents <= 100000000;
  const shares = validAmount ? split(cents, Object.fromEntries(selected.map(person => [person.id, 1]))) : {};
  const shareValues = [...new Set(Object.values(shares))].sort((a, b) => a - b);
  const shareText = shareValues.map(money).join("–");

  return <>
    <Field label="Amount (BDT)">
      <input name="amount" type="text" inputMode="decimal" pattern={positiveMoneyAmount} required
        value={amount} onChange={event => setAmount(event.target.value)} />
    </Field>
    <Field label="Expense details"><textarea name="note" rows={entry ? 2 : 3} maxLength={500} defaultValue={entry?.note} /></Field>
    <fieldset className="shared-split">
      <legend>Split equally among</legend>
      <div className="shared-split-summary" role="status">
        {selected.length === 0 ? <p>Select at least one member.</p>
          : !validAmount ? <p>Enter an amount to see each member's share.</p>
          : <><strong>{shareText} per member</strong>
            <p>{money(cents)} total · {selected.length} {selected.length === 1 ? "member" : "members"} selected</p></>}
      </div>
      {people.map(person => <label className="shared-split-row" key={person.id}>
        <input type="checkbox" name="people" value={person.id} checked={!excluded.includes(person.id)}
          onChange={event => {
            const checked = event.target.checked;
            setExcluded(current => checked ? current.filter(id => id !== person.id) : [...current, person.id]);
          }} />
        <span>{person.name}</span>
        <span className="shared-split-amount">{person.id in shares ? <><small>Share</small><strong>{money(shares[person.id])}</strong></> : "—"}</span>
      </label>)}
    </fieldset>
  </>;
}
function entryDetails(mess: Mess, row: Entry, pdf = false) {
  const currency = (amount: number) => pdf ? "BDT " + (amount / 100).toFixed(2) : money(amount);
  const details = [];
  if (row.note) details.push(row.note);
  if (row.cost !== undefined) details.push(currency(row.cost));
  if (row.shoppers?.length) details.push("Shoppers: " + row.shoppers.map(id => nameOf(mess, id)).join(", "));
  for (const [id, amount] of Object.entries(row.amounts ?? {})) details.push(nameOf(mess, id) + " · " + currency(amount));
  for (const [id, amount] of Object.entries(row.credits ?? {})) details.push(nameOf(mess, id) + " credited " + currency(amount));
  for (const [id, counts] of Object.entries(row.counts ?? {})) details.push(nameOf(mess, id) + " · " + slots.map(slot => labels[slot] + " " + quantity(counts[slot])).join(", ") + " · Total " + quantity(totalMeals(counts)));
  return details;
}
function Periods({ mess, manager, archive, save, initialKind }: { initialKind: Entry["kind"]; mess: Mess; manager: boolean; archive: boolean; save: Save }) {
  const t = useText();
  const active = activePeriod(mess);
  const [selection, setSelection] = useState("");
  const [kind, setKind] = useState<Entry["kind"]>(initialKind);
  const [limit, setLimit] = useState(20);
  const period = archive ? mess.periods.find(item => item.id === selection) : active;
  const records = period?.entries.filter(row => row.kind === kind).sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt)) ?? [];
  async function download() {
    if (!period) return;
    const { monthReport } = await import("../lib/month-report");
    const { default: pdfMake } = await import("pdfmake/build/pdfmake");
    const font = new URL("/fonts/NotoSansBengali.ttf", window.location.origin).href;
    pdfMake.addFonts({ Ledger: { normal: font } });
    const blob = await pdfMake.createPdf(monthReport(mess, period)).getBlob();
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "AmarMess-" + period.start + ".pdf";
    document.body.append(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
  }
  return <div className="stack">
    {archive && <Panel title="Month list">
      {mess.periods.length ? <ul className="compact">{[...mess.periods].reverse().map(item => <li className="month-row" key={item.id}>
        <div><strong>{item.name}</strong><p>{formatDate(item.start)} {item.end ? "– " + formatDate(item.end) : "· Active"}</p></div>
        <button className="secondary" aria-pressed={selection === item.id} onClick={() => { setSelection(item.id); setLimit(20); setKind("meal"); }}>View details</button>
      </li>)}</ul> : <p>No accounting months yet.</p>}
    </Panel>}
    {!archive && !period && <Panel title="Active month details"><p>Start an accounting month to view its ledger.</p></Panel>}
    {period && <section className="panel"><h2>{period.name}</h2>
      <div className="actions"><button className="secondary" onClick={download}>{t("Download PDF")}</button></div>
      {archive && manager && period.id === active?.id && <details><summary>Rename active period</summary><Form save={save} label="Rename" action={f => ({ op: "rename", name: str(f, "name") })}>
        <Field label="Period name"><input name="name" key={period.name} defaultValue={period.name} minLength={2} maxLength={90} required /></Field></Form></details>}
      {archive && <Balances mess={mess} period={period} />}
      <div className="tabs ledger-tabs" role="group" aria-label={t("Ledger categories")}>{(Object.keys(kindLabels) as Entry["kind"][]).map(key => <button key={key} aria-pressed={kind === key} onClick={() => { setKind(key); setLimit(20); }}>{t(kindLabels[key])}</button>)}</div>
      {records.length ? (kind === "meal"
        ? <DailyMealTable mess={mess} records={records} limit={limit} editable={manager && period.id === active?.id} save={save} />
        : <ul className="deposit-cards">{records.slice(0, limit).map(row => <LedgerCostCard key={row.id} row={row} mess={mess} editable={manager && period.id === active?.id} save={save} />)}</ul>)
        : <p>No {kindLabels[kind].toLowerCase()} recorded.</p>}
      {kind === "meal" && manager && period.id === active?.id && records.length > 0 && <details><summary>{t("Remove a meal entry")}</summary>
        <ul className="compact">{records.map(row => <li key={row.id}><span>{formatDate(row.date)} · {Object.keys(row.counts ?? {}).length} members </span>
          <button className="text-button" onClick={() => { if (window.confirm("Remove this meal entry?")) void save({ op: "removeEntry", entry: row.id }); }}>{t("Remove entry")}</button></li>)}</ul>
      </details>}
      {(kind === "meal" ? new Set(records.map(row => row.date)).size : records.length) > limit && <button className="secondary" onClick={() => setLimit(limit + 20)}>{t("Load more")}</button>}
    </section>}
  </div>;
}
function LedgerCostCard({ row, mess, editable, save }: { row: Entry; mess: Mess; editable: boolean; save: Save }) {
  const t = useText();
  const dialog = useRef<HTMLDialogElement>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [editVersion, setEditVersion] = useState(0);
  const amounts = Object.entries(row.amounts ?? {});
  const category = { deposit: "deposit", food: "meal cost", shared: "shared cost", individual: "individual cost", meal: "meal" }[row.kind];
  const totalCost = row.kind === "food" || row.kind === "shared";
  const [, month, day] = row.date.split("-");
  const monthLabel = new Intl.DateTimeFormat("en", { month: "short", timeZone: "UTC" }).format(new Date(row.date));

  async function change(payload: Payload) {
    if (busy) return false;
    setBusy(true);
    setFailed(false);
    try {
      const saved = await save(payload);
      if (saved) closeWithMotion(dialog.current);
      else setFailed(true);
      return saved;
    } finally { setBusy(false); }
  }

  return <li className={row.kind === "shared" ? "deposit-card shared-cost-card" : "deposit-card"}>
    <div className="deposit-date" aria-hidden><strong>{Number(day)}</strong><span>{monthLabel || month}</span></div>
    <div className="deposit-card-body">
      {row.kind === "shared" ? <div className="ledger-card-line shared-cost-heading">
        <strong>{row.note || "Shared cost"}</strong><strong className="ledger-card-amount">{money(row.cost ?? 0)}</strong>
      </div> : row.kind === "individual" ? <p className="ledger-card-item">{row.note || "Individual cost"}</p> : null}
      {row.kind === "food" && <>
        <div className="ledger-card-line meal-cost-heading">
          <p className="ledger-card-bazar">{row.note || "Meal cost"}</p>
          <strong className="ledger-card-amount">{money(row.cost ?? 0)}</strong>
        </div>
        {!!row.shoppers?.length && <p>Shoppers: {row.shoppers.map(id => nameOf(mess, id)).join(", ")}</p>}
      </>}
      {row.kind !== "shared" && amounts.map(([id, amount]) => <div className={row.kind === "individual" ? "ledger-card-line member-cost-line" : "ledger-card-line"} key={id}>
        <span>{nameOf(mess, id)}</span>
        {row.kind === "individual" && <span aria-hidden="true">—</span>}
        <strong className="ledger-card-amount">{money(amount)}</strong>
      </div>)}
      {Object.entries(row.credits ?? {}).map(([id, amount]) => <p key={id}>{nameOf(mess, id)} credited {money(amount)}</p>)}
      <time dateTime={row.date}>{formatDate(row.date)}</time>
      {row.kind === "deposit" && row.note && <p>{row.note}</p>}
    </div>
    {editable && <>
      <button type="button" className="deposit-action secondary" aria-label={"Edit " + category} title={"Edit " + category} aria-haspopup="dialog" onClick={() => {
        setFailed(false);
        setEditVersion(version => version + 1);
        dialog.current?.showModal();
        dialog.current?.querySelector("input")?.focus();
      }}><Pencil size={18} aria-hidden /></button>
      <dialog ref={dialog} onCancel={event => { event.preventDefault(); closeWithMotion(event.currentTarget); }} className={row.kind === "shared" ? "meal-default-dialog deposit-dialog shared-cost-edit" : "meal-default-dialog deposit-dialog"} aria-labelledby={`deposit-${row.id}`}>
        <div className="entry-dialog-heading">
          <h2 id={`deposit-${row.id}`}>Update {category} info</h2>
          <button type="button" className="danger" disabled={busy} onClick={() => {
            if (window.confirm("Permanently remove this " + category + "?")) void change({ op: "removeEntry", entry: row.id });
          }}>Remove entry</button>
        </div>
        <p>{row.kind === "shared" ? formatDate(row.date) : [...(row.shoppers ?? amounts.map(([id]) => id)).map(id => nameOf(mess, id)), formatDate(row.date)].join(" · ")}</p>
        {failed && <p className="notice error" role="alert">The change could not be saved. Close this window to see the error.</p>}
        <Form key={editVersion} label="Update" save={change} action={f => {
          const note = str(f, "note");
          const editedAmounts = Object.fromEntries(amounts.map(([id]) => [id, number(f.get(id))]));
          if (row.kind === "deposit") return { op: "updateDeposit", entry: row.id, amounts: editedAmounts, note };
          const people = f.getAll("people").map(String);
          if (row.kind === "shared") return { op: "updateExpense", entry: row.id, changes: { kind: "shared", cost: number(f.get("amount")), members: people, note } };
          if (row.kind === "individual") return { op: "updateExpense", entry: row.id, changes: { kind: "individual", amounts: Object.fromEntries(people.map(id => [id, number(f.get(id))])), note } };
          return { op: "updateExpense", entry: row.id, changes: totalCost
            ? { kind: row.kind, cost: number(f.get("cost")), note }
            : { kind: row.kind, amounts: editedAmounts, note } };
        }}>
          {row.kind === "shared" ? <SharedExpenseFields people={mess.people} entry={row} />
            : row.kind === "individual" ? <IndividualExpenseFields people={mess.people} initialAmounts={row.amounts ?? {}} />
            : totalCost ? <Field label="Amount (BDT)">
            <input name="cost" type="text" inputMode="decimal" pattern={positiveMoneyAmount} defaultValue={quantity(row.cost ?? 0)} required />
          </Field> : amounts.map(([id, amount]) => <Field key={id} label={amounts.length === 1 ? "Amount (BDT)" : `${nameOf(mess, id)} amount (BDT)`}>
            <input name={id} type="text" inputMode="decimal" pattern={row.kind === "deposit" ? signedMoneyAmount : positiveMoneyAmount} defaultValue={quantity(amount)} required />
          </Field>)}
          {row.kind !== "shared" && <Field label="Note"><textarea name="note" rows={3} maxLength={500} defaultValue={row.note} /></Field>}
          <button type="button" className="secondary" onClick={() => closeWithMotion(dialog.current)}>Cancel</button>
        </Form>
      </dialog>
    </>}
    {row.kind === "shared" && amounts.length > 0 && <ul className="shared-cost-members" aria-label={t("Members")}>
      {amounts.map(([id, amount]) => <li className="shared-cost-member" key={id}>
        <span>{nameOf(mess, id)}</span>
        <strong>{money(amount)}</strong>
      </li>)}
    </ul>}
  </li>;
}
function DailyMealTable({ mess, records, limit, editable, save }: { mess: Mess; records: Entry[]; limit: number; editable: boolean; save: Save }) {
  const t = useText();
  type MealCell = { entry: string; counts: Counts };
  const [editing, setEditing] = useState<(MealCell & { person: Person; day: string }) | null>(null);
  const [failed, setFailed] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (editing) dialog.current?.showModal();
  }, [editing]);

  const byDate = new Map<string, Record<string, MealCell>>();
  for (const row of records) {
    const meals = byDate.get(row.date) ?? {};
    for (const [member, counts] of Object.entries(row.counts ?? {})) {
      meals[member] = { entry: row.id, counts };
    }
    byDate.set(row.date, meals);
  }
  function cells(counts: Counts) {
    return <>{slots.map(slot => <div key={slot}>{t(labels[slot])} {quantity(counts[slot])}</div>)}<strong>{t("Total")} {quantity(totalMeals(counts))}</strong></>;
  }
  return <><div className="table-wrap"><table className="daily-meals"><thead><tr>
    <th scope="col">{t("Date")}</th><th scope="col">{t("Total meals")}</th>{mess.people.map(person => <th scope="col" key={person.id}>{person.name}</th>)}
  </tr></thead><tbody>{[...byDate].slice(0, limit).map(([day, rows]) => {
    const totals = { ...zero };
    for (const { counts } of Object.values(rows)) for (const slot of slots) totals[slot] += counts[slot];
    return <tr key={day}><th scope="row">{formatDate(day)}</th><td>{cells(totals)}</td>
      {mess.people.map(person => {
        const meal = rows[person.id];
        return <td key={person.id}>
          {cells(meal?.counts ?? zero)}
          {editable && meal && <button type="button" className="deposit-action secondary meal-edit-action"
            aria-label={`Edit meal for ${person.name} on ${formatDate(day)}`} aria-haspopup="dialog"
            onClick={() => { setFailed(false); setEditing({ ...meal, person, day }); }}>
            <Pencil size={18} aria-hidden />
          </button>}
        </td>;
      })}</tr>;
  })}</tbody></table></div>
    {editing && <dialog ref={dialog} onCancel={event => { event.preventDefault(); closeWithMotion(event.currentTarget); }} className="meal-default-dialog deposit-dialog" aria-labelledby="edit-meal-title" onClose={() => setEditing(null)}>
      <h2 id="edit-meal-title">{t("Edit meal")}</h2>
      <p>{editing.person.name} · {formatDate(editing.day)}</p>
      {failed && <p className="notice error" role="alert">The meal could not be saved. Close this window to see the error.</p>}
      <Form label="Update" action={form => ({ op: "updateMeal", entry: editing.entry, member: editing.person.id, counts: values(form) })}
        save={async payload => {
          setFailed(false);
          const saved = await save(payload);
          if (saved) closeWithMotion(dialog.current);
          else setFailed(true);
          return saved;
        }}>
        <MealFields counts={editing.counts} />
        <button type="button" className="secondary" onClick={() => closeWithMotion(dialog.current)}>{t("Cancel")}</button>
      </Form>
    </dialog>}
  </>;
}
function StartMonth({ period, manager, save, onStarted }: { period?: Period; manager: boolean; save: Save; onStarted: () => void }) {
  return <Panel title="Start new month">{manager ? <>
    {period && <p>This closes the active month. Check its totals before carrying balances forward.</p>}
    <Form save={async payload => {
      if (period && !window.confirm("Close the current accounting month?")) return false;
      const saved = await save(payload);
      if (saved) onStarted();
      return saved;
    }} label="Start new month" action={f => ({ op: "period", name: str(f, "name"), start: str(f, "date"), carry: f.has("carry") })}>
      <Field label="Month name"><input name="name" required minLength={2} maxLength={90} /></Field>
      <DateField max={dhakaNow().date} />{period && <Check name="carry">Carry forward member balances</Check>}
    </Form></> : <p>Only the manager can start a new accounting month.</p>}</Panel>;
}
function ChangeManager({ mess, user, manager, save }: { mess: Mess; user: Person; manager: boolean; save: Save }) {
  const candidates = mess.people.filter(person => person.id !== user.id);
  return <Panel title="Change mess manager">
    {!manager ? <p>Only the current manager can transfer access.</p> : candidates.length ? <Form
      save={async payload => window.confirm("Transfer manager access?") && await save(payload)}
      label="Transfer access" action={f => ({ op: "manager", member: str(f, "member") })}>
      <MemberSelect people={candidates} />
    </Form> : <p>Invite a member before transferring access.</p>}
  </Panel>;
}
function Members({ mess, period, user, manager, owner, save, generateReset }: {
  mess: Mess; period?: Period; user: Person; manager: boolean; owner: boolean; save: Save; generateReset: (member: string) => Promise<ResetCode>;
}) {
  const t = useText();
  const [adding, setAdding] = useState(false);
  const [resetCodes, setResetCodes] = useState<Record<string, ResetCode>>({});
  const [selectedMember, setSelectedMember] = useState<Person | null>(null);
  const [generating, setGenerating] = useState(false);
  const [resetError, setResetError] = useState("");
  const [now, setNow] = useState(Date.now);
  const resetDialog = useRef<HTMLDialogElement>(null);
  const hasActiveCode = Object.values(resetCodes).some(code => code.expiresAt > now);
  useEffect(() => {
    if (!hasActiveCode) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [hasActiveCode]);
  const selectedCode = selectedMember ? resetCodes[selectedMember.id] : undefined;
  const secondsLeft = selectedCode ? Math.max(0, Math.ceil((selectedCode.expiresAt - now) / 1000)) : 0;

  async function openReset(person: Person) {
    if (generating) return;
    const clickedAt = Date.now();
    setNow(clickedAt);
    setResetError("");
    setSelectedMember(person);
    resetDialog.current?.showModal();
    if (resetCodes[person.id]?.expiresAt > clickedAt) return;
    setGenerating(true);
    try {
      const code = await generateReset(person.id);
      setNow(Date.now());
      setResetCodes(previous => ({ ...previous, [person.id]: code }));
    } catch (error) {
      setResetError(error instanceof Error ? error.message : "Could not generate a reset code.");
    } finally { setGenerating(false); }
  }
  return <div className="stack">
    <dialog ref={resetDialog} onCancel={event => { event.preventDefault(); closeWithMotion(event.currentTarget); }} className="meal-default-dialog member-reset-dialog" aria-labelledby="member-reset-title" onClose={() => setSelectedMember(null)}>
      <h2 id="member-reset-title">{t("Password reset code")}</h2>
      {selectedMember && <p><strong>{selectedMember.name}</strong></p>}
      {generating ? <p role="status">{t("Generating reset code…")}</p>
        : resetError ? <p className="notice error" role="alert">{t(resetError)}</p>
        : secondsLeft > 0 && selectedCode ? <>
          <code>{selectedCode.resetCode}</code>
          <p>{t("Time remaining")} <span role="timer">{Math.floor(secondsLeft / 60)}:{String(secondsLeft % 60).padStart(2, "0")}</span></p>
          <p>{t("Share this one-time code privately with this member.")}</p>
        </> : <p>{t("This code has expired. Close this dialog to generate a new one.")}</p>}
      <div className="actions"><button type="button" className="secondary" onClick={() => closeWithMotion(resetDialog.current)}>{t("Close")}</button></div>
    </dialog>
    {manager && <div className="tabs"><button aria-pressed={!adding} onClick={() => setAdding(false)}>{t("All Members List")}</button>
      <button aria-pressed={adding} onClick={() => setAdding(true)}>{t("Add New Member")}</button></div>}
    {manager && adding ? <Panel title="Invite a member">
      <Form save={save} label="Generate invitation" action={f => ({ op: "member", name: str(f, "name"), email: str(f, "email"), phone: str(f, "phone") })}>
        <Field label="Name"><input name="name" required minLength={2} maxLength={90} /></Field>
        <Field label="Email"><input name="email" type="email" required /></Field>
        <Field label="Phone (optional)"><input name="phone" type="tel" maxLength={32} /></Field>
      </Form></Panel>
      : <div className="member-grid">{mess.people.map(person => <section className="panel" key={person.id}>
      <header className="member-directory-header identity"><MemberAvatar person={person} />
        <div><h2>{person.name}</h2><p className="member-role">{t(mess.manager === person.id ? "Manager" : "Member")}</p></div>
      </header>
      <p>{person.email}</p>{person.phone && <p>{person.phone}</p>}
      {mess.manager !== person.id && <><h3>{t("Permissions")}</h3>{manager ? <Form key={person.permissions.join(",")} save={save} label="Save permissions" action={f => ({ op: "permissions", member: person.id, permissions: f.getAll("permission") })}>
        {(["deposit", "meal", "expense"] as const).map(permission => <Check name="permission" key={permission} value={permission} checked={person.permissions.includes(permission)}>Record {permission}s</Check>)}
      </Form> : <p>{person.permissions.join(", ") || t("Standard member access")}</p>}</>}
      {owner && person.id !== user.id && <div className="member-reset-actions">
        <button type="button" className="secondary" aria-haspopup="dialog" disabled={generating} onClick={() => void openReset(person)}>
          <KeyRound size={16} aria-hidden />
          {t(resetCodes[person.id]?.expiresAt > now ? "View reset code" : "Generate password reset code")}
        </button>
      </div>}
      <h3>{t("Bazar dates")}</h3><BazarDates mess={mess} period={period} person={person} editable={manager || user.id === person.id} save={save} />
    </section>)}</div>}
  </div>;
}
function SettingsPage({ mess, manager, save }: { mess: Mess; manager: boolean; save: Save }) {
  if (!manager) return <Panel title="Mess settings"><p>Only the manager can edit mess settings.</p></Panel>;
  return <div className="columns">
    <Panel title="Mess preferences"><Form save={save} label="Save settings" action={f => ({ op: "settings", name: str(f, "name") })}>
      <Field label="Mess name"><input name="name" required minLength={2} maxLength={90} defaultValue={mess.name} /></Field>
    </Form></Panel>
    {mess.people.length === 1 && mess.periods.length <= 1 && mess.periods.every(period => !period.entries.length) && <Panel title="Import an existing ledger">
      <Form save={async payload => {
        const file = payload.file;
        let ledger: unknown = null;
        if (file instanceof File && file.size <= 110000) {
          try { ledger = JSON.parse(await file.text()); } catch {}
        }
        return save({ op: "import", ledger });
      }} label="Import ledger" action={f => ({ file: f.get("ledger") })}>
        <Field label="Ledger JSON"><input type="file" name="ledger" accept=".json,application/json" required /></Field>
      </Form>
    </Panel>}
  </div>;
}
function DeleteMess({ mess, manager, save }: { mess: Mess; manager: boolean; save: Save }) {
  return <Panel title="Delete mess">{manager ? <>
    <p>Permanently deletes the workspace and every accounting month.</p>
    <Form danger save={async payload => window.confirm("Permanently delete this mess and its ledger?") && await save(payload)} label="Delete mess" action={f => ({ op: "delete", name: str(f, "name") })}>
      <Field label="Type the mess name to confirm"><input name="name" required /></Field>
    </Form></> : <p>Only the manager can delete the mess.</p>}
  </Panel>;
}
async function prepareProfilePhoto(file: File) {
  if (!["image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size > 10 * 1024 * 1024) return null;
  const bitmap = await createImageBitmap(file);
  try {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 144;
    const context = canvas.getContext("2d", { alpha: false });
    if (!context) return null;
    const size = Math.min(bitmap.width, bitmap.height);
    context.fillStyle = "#fff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(bitmap, (bitmap.width - size) / 2, (bitmap.height - size) / 2, size, size, 0, 0, canvas.width, canvas.height);
    for (const quality of [0.82, 0.65, 0.45]) {
      const photo = canvas.toDataURL("image/jpeg", quality);
      const encoded = photo.split(",")[1];
      if (encoded && atob(encoded).length <= profilePhotoBytes) return photo;
    }
    return null;
  } finally {
    bitmap.close();
  }
}
function Profile({ user, save }: { user: Person; save: Save }) {
  const t = useText();
  const [status, setStatus] = useState("");
  const [photoError, setPhotoError] = useState("");
  const [photoBusy, setPhotoBusy] = useState(false);
  const [languageBusy, setLanguageBusy] = useState(false);
  async function changeLanguage(language: Language) {
    if (languageBusy || language === (user.language ?? "en")) return;
    setLanguageBusy(true);
    try { await save({ op: "profileLanguage", language }); }
    finally { setLanguageBusy(false); }
  }
  async function changePhoto(form?: HTMLFormElement) {
    if (photoBusy) return;
    setPhotoBusy(true);
    setPhotoError("");
    try {
      let photo: string | null = null;
      if (form) {
        const file = new FormData(form).get("photo");
        if (file instanceof File) photo = await prepareProfilePhoto(file);
        if (!photo) { setPhotoError("This image could not be processed."); return; }
      }
      if (await save({ op: "profilePhoto", photo })) form?.reset();
    } catch {
      setPhotoError("This image could not be processed.");
    } finally { setPhotoBusy(false); }
  }
  async function changePassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const element = event.currentTarget;
    const form = new FormData(element);
    try {
      const result = await auth.changePassword({ currentPassword: str(form, "current"), newPassword: str(form, "next"), revokeOtherSessions: true });
      setStatus(result.error ? result.error.message ?? "Password change failed." : "Password updated.");
      if (!result.error) element.reset();
    } catch { setStatus("Unable to reach the account service."); }
  }
  return <div className="stack">
    <Panel title="Profile photo">
      <div className="profile-photo"><MemberAvatar person={user} /><strong>{user.name}</strong></div>
      <form onSubmit={event => { event.preventDefault(); void changePhoto(event.currentTarget); }}>
        <Field label="Choose a photo"><input type="file" name="photo" accept="image/jpeg,image/png,image/webp" required aria-describedby="photo-guidance" /></Field>
        <p id="photo-guidance">{t("JPEG, PNG or WebP, up to 10 MB.")} {t("Visible to members of your mess.")}</p>
        {photoError && <p role="alert" className="error notice">{t(photoError)}</p>}
        <div className="actions">
          <button className="primary" disabled={photoBusy}>{t(photoBusy ? "Saving…" : "Upload photo")}</button>
          {user.photo && <button type="button" className="secondary" disabled={photoBusy} onClick={() => void changePhoto()}>{t("Remove photo")}</button>}
        </div>
      </form>
    </Panel>
    <PhoneApp signedIn settings />
    <Panel title="Language">
      <div className="tabs" role="group" aria-label={t("Language")}>
        <button type="button" lang="en" disabled={languageBusy} aria-pressed={(user.language ?? "en") === "en"} onClick={() => void changeLanguage("en")}>English</button>
        <button type="button" lang="bn" disabled={languageBusy} aria-pressed={user.language === "bn"} onClick={() => void changeLanguage("bn")}>বাংলা</button>
      </div>
    </Panel>
    <div className="columns"><Panel title="Account information"><p>{t("Email")} · {user.email}</p><Form save={save} label="Save profile" action={f => ({ op: "profile", name: str(f, "name"), phone: str(f, "phone") })}>
    <Field label="Name"><input name="name" defaultValue={user.name} required minLength={2} maxLength={90} /></Field>
    <Field label="Phone"><input name="phone" defaultValue={user.phone} type="tel" maxLength={32} /></Field>
  </Form></Panel><Panel title="Change password"><form onSubmit={changePassword}>
    <Field label="Current password"><input name="current" type="password" autoComplete="current-password" required /></Field>
    <Field label="New password"><input name="next" type="password" autoComplete="new-password" minLength={minPasswordLength} required /></Field>
    <button className="primary">{t("Update password")}</button>{status && <p role="status">{t(status)}</p>}
  </form></Panel></div></div>;
}
function activityEntries(mess: Mess, memberId: string) {
  return mess.periods.flatMap(period => period.entries)
    .filter(row => row.kind === "food" || memberId in (row.amounts ?? {}) || memberId in (row.counts ?? {}))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.date.localeCompare(a.date));
}
function Activity({ mess, user, updates }: { mess: Mess; user: Person; updates: Entry[] }) {
  const [limit, setLimit] = useState(12);
  return <section className="activity-feed" aria-label="Recent activity">
    {updates.length ? <ul>{updates.slice(0, limit).map(row => {
      const ownAmount = row.amounts?.[user.id] ?? 0;
      const ownCredit = row.credits?.[user.id] ?? 0;
      const Icon = row.kind === "meal" ? Soup : row.kind === "deposit" ? Wallet : ShoppingBasket;
      const message = {
        meal: () => quantity(totalMeals(row.counts?.[user.id] ?? zero)) + " meals recorded for you",
        deposit: () => money(Math.abs(ownAmount)) + (ownAmount < 0 ? " deducted from your deposits" : " added to your deposits"),
        food: () => money(row.cost ?? 0) + (row.shoppers?.includes(user.id) ? " spent on a bazar you shopped for" : " recorded as meal cost"),
        shared: () => money(ownAmount) + " charged to you for a shared expense",
        individual: () => money(ownAmount) + " charged to you for an individual expense",
      }[row.kind]();
      return <li key={row.id}><a className="activity-card" href={pageHash("Active Month Details") + "?category=" + row.kind}>
        <div className="activity-icon" data-kind={row.kind}><Icon size={22} aria-hidden /></div>
        <div><p className="activity-message">{message}</p>
          {row.note && <p>{row.note}</p>}
          {ownCredit > 0 && <p>{money(ownCredit)} credited to your deposits</p>}
          <footer><span>{kindLabels[row.kind]} · {nameOf(mess, row.actor)}</span><time dateTime={row.date}>{formatDate(row.date)}</time></footer>
        </div>
      </a></li>;
    })}</ul> : <p>No meal, deposit or expense updates to show.</p>}
    {updates.length > limit && <button className="secondary" onClick={() => setLimit(limit + 12)}>Load more</button>}
  </section>;
}
