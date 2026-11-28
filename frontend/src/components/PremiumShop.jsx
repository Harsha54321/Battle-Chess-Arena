import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Box, Check, Crown, CreditCard, Landmark, LoaderCircle, ShieldCheck, Smartphone, X } from "lucide-react";
import { cancelDemoPremium, demoCheckout, getPremiumPlans, getPremiumStatus } from "../services/api";
import "../styles/shop.css";

const METHODS = [
  { id: "card", label: "Card", Icon: CreditCard },
  { id: "upi", label: "UPI", Icon: Smartphone },
  { id: "netbanking", label: "Net banking", Icon: Landmark },
];

const PERKS = [
  "Every game in the 3D arena, not just two",
  "Walk-in, handshake and seated start for each match",
  "Cinematic and manual camera angles",
  "Real clock buttons you press after every move",
];

function getStoredPlayerId() {
  try {
    return JSON.parse(localStorage.getItem("battleChessUser") || "null")?.id || null;
  } catch {
    return null;
  }
}

function rememberPremium(premium) {
  try {
    const user = JSON.parse(localStorage.getItem("battleChessUser") || "null");
    if (!user) return;
    localStorage.setItem("battleChessUser", JSON.stringify({ ...user, is_premium: premium.is_premium, premium_until: premium.premium_until }));
  } catch {
    // Remembering the plan locally is only a convenience.
  }
}

const rupees = (value) => `₹${Number(value).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
const formatDate = (iso) => new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });

function luhnValid(digits) {
  let sum = 0;
  for (let index = 0; index < digits.length; index += 1) {
    let digit = Number(digits[digits.length - 1 - index]);
    if (index % 2 === 1) {
      digit *= 2;
      if (digit > 9) digit -= 9;
    }
    sum += digit;
  }
  return sum % 10 === 0;
}

function validateCard({ number, expiry, cvv, name }) {
  const digits = number.replace(/\s/g, "");
  if (digits.length < 13 || digits.length > 19 || !luhnValid(digits)) return "Enter a valid card number.";
  const match = /^(\d{2})\/(\d{2})$/.exec(expiry);
  if (!match || Number(match[1]) < 1 || Number(match[1]) > 12) return "Enter the expiry as MM/YY.";
  const now = new Date();
  const expiresAt = new Date(2000 + Number(match[2]), Number(match[1]), 1);
  if (expiresAt <= now) return "This card has expired.";
  if (!/^\d{3,4}$/.test(cvv)) return "Enter the 3 or 4 digit security code.";
  if (!name.trim()) return "Enter the name on the card.";
  return "";
}

function CheckoutModal({ plan, testValues, playerId, onClose, onPaid }) {
  const [method, setMethod] = useState("card");
  const [card, setCard] = useState({ number: "", expiry: "", cvv: "", name: "" });
  const [upi, setUpi] = useState("");
  const [bank, setBank] = useState("");
  const [error, setError] = useState("");
  const [stage, setStage] = useState("form");
  const [receipt, setReceipt] = useState(null);
  const processing = stage === "processing";

  useEffect(() => {
    const onKey = (event) => { if (event.key === "Escape" && !processing) onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [processing, onClose]);

  function formError() {
    if (method === "card") return validateCard(card);
    if (method === "upi") return /^[a-z0-9._-]{2,64}@[a-z][a-z0-9]{1,31}$/i.test(upi.trim()) ? "" : "Enter a valid UPI ID, for example name@bank.";
    return bank ? "" : "Choose a bank.";
  }

  async function pay(event) {
    event.preventDefault();
    const problem = formError();
    if (problem) {
      setError(problem);
      return;
    }
    setError("");
    setStage("processing");
    // Only the last four card digits ever leave the browser, and nothing is really charged.
    const details = method === "card" ? { card_last4: card.number.replace(/\s/g, "").slice(-4) } : method === "upi" ? { upi_id: upi.trim() } : { bank };
    try {
      const [response] = await Promise.all([
        demoCheckout(playerId, { plan: plan.id, method, ...details }),
        new Promise((resolve) => { window.setTimeout(resolve, 1600); }),
      ]);
      setReceipt(response.receipt);
      setStage("success");
      onPaid(response);
    } catch (requestError) {
      setError(requestError.response?.data?.error || "The demo payment could not be completed. Please try again.");
      setStage("form");
    }
  }

  const fill = (setter) => (event) => setter(event.target.value);
  const formatNumber = (value) => value.replace(/\D/g, "").slice(0, 19).replace(/(.{4})/g, "$1 ").trim();
  const formatExpiry = (value) => {
    const digits = value.replace(/\D/g, "").slice(0, 4);
    return digits.length > 2 ? `${digits.slice(0, 2)}/${digits.slice(2)}` : digits;
  };

  return (
    <div className="checkout-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !processing) onClose(); }}>
      <section className="checkout-modal" role="dialog" aria-modal="true" aria-labelledby="checkout-title">
        <header className="checkout-head">
          <div><p className="app-eyebrow">DEMO CHECKOUT</p><h2 id="checkout-title">{plan.name}</h2></div>
          {!processing && <button type="button" className="checkout-close" onClick={onClose} aria-label="Close checkout"><X size={18} /></button>}
        </header>
        <p className="checkout-demo-banner"><ShieldCheck size={15} /> Test mode: no real money is charged and no real card details are stored.</p>

        {stage === "success" && receipt ? (
          <div className="checkout-success" role="status">
            <div className="checkout-success-icon"><Check size={30} /></div>
            <h3>Premium unlocked</h3>
            <p>The 3D arena is now yours for every game.</p>
            <dl className="receipt">
              <div><dt>Receipt</dt><dd>{receipt.reference}</dd></div>
              <div><dt>Plan</dt><dd>{receipt.plan_name}</dd></div>
              <div><dt>Paid with</dt><dd>{receipt.method_label}</dd></div>
              <div><dt>Amount</dt><dd>{rupees(receipt.amount_inr)} (demo)</dd></div>
              <div><dt>Active until</dt><dd>{formatDate(receipt.premium_until)}</dd></div>
            </dl>
            <div className="checkout-actions">
              <Link to="/play-vs-ai" className="gold-action"><Box size={15} /> Play in 3D now</Link>
              <button type="button" className="small-action" onClick={onClose}>Back to shop</button>
            </div>
          </div>
        ) : (
          <form onSubmit={pay} noValidate>
            <div className="checkout-total"><span>Total</span><strong>{rupees(plan.price_inr)}</strong></div>
            <div className="checkout-methods" role="tablist" aria-label="Payment method">
              {METHODS.map(({ id, label, Icon }) => (
                <button key={id} type="button" role="tab" aria-selected={method === id} className={method === id ? "is-active" : ""} disabled={processing} onClick={() => { setMethod(id); setError(""); }}><Icon size={15} /> {label}</button>
              ))}
            </div>

            {method === "card" && <div className="checkout-fields">
              <label>Card number<input inputMode="numeric" autoComplete="off" placeholder="4242 4242 4242 4242" value={card.number} onChange={(event) => setCard({ ...card, number: formatNumber(event.target.value) })} disabled={processing} /></label>
              <div className="checkout-row">
                <label>Expiry<input inputMode="numeric" autoComplete="off" placeholder="MM/YY" value={card.expiry} onChange={(event) => setCard({ ...card, expiry: formatExpiry(event.target.value) })} disabled={processing} /></label>
                <label>CVV<input inputMode="numeric" autoComplete="off" type="password" placeholder="•••" maxLength={4} value={card.cvv} onChange={(event) => setCard({ ...card, cvv: event.target.value.replace(/\D/g, "") })} disabled={processing} /></label>
              </div>
              <label>Name on card<input autoComplete="off" placeholder="Your name" value={card.name} onChange={fill((value) => setCard({ ...card, name: value }))} disabled={processing} /></label>
              <p className="checkout-hint">Test card <code>{testValues?.card_success || "4242 4242 4242 4242"}</code> succeeds. A card ending <code>{testValues?.card_declined_last4 || "0002"}</code> (for example 4000 0000 0000 0002) is declined. Use any future expiry and any CVV.</p>
            </div>}

            {method === "upi" && <div className="checkout-fields">
              <label>UPI ID<input autoComplete="off" placeholder="name@bank" value={upi} onChange={fill(setUpi)} disabled={processing} /></label>
              <p className="checkout-hint">Any valid-looking ID succeeds. An ID starting with <code>{testValues?.upi_declined_prefix || "fail@"}</code> is declined.</p>
            </div>}

            {method === "netbanking" && <div className="checkout-fields">
              <label>Bank<select value={bank} onChange={fill(setBank)} disabled={processing}><option value="">Choose your bank</option>{(testValues?.banks || ["HDFC", "SBI", "ICICI", "AXIS"]).map((name) => <option key={name} value={name}>{name}</option>)}</select></label>
              <p className="checkout-hint">Demo banks only. No bank login is shown or needed.</p>
            </div>}

            {error && <p className="checkout-error" role="alert">{error}</p>}
            <button type="submit" className="checkout-pay" disabled={processing}>
              {processing ? <><LoaderCircle size={16} className="checkout-spinner" /> Processing demo payment…</> : <>Pay {rupees(plan.price_inr)} (demo)</>}
            </button>
          </form>
        )}
      </section>
    </div>
  );
}

function PremiumShop() {
  const playerId = getStoredPlayerId();
  const [catalog, setCatalog] = useState(null);
  const [status, setStatus] = useState(null);
  const [error, setError] = useState("");
  const [checkoutPlan, setCheckoutPlan] = useState(null);
  const [cancelling, setCancelling] = useState(false);
  const opener = useRef(null);

  useEffect(() => {
    let current = true;
    if (!playerId) return undefined;
    Promise.all([getPremiumPlans(), getPremiumStatus(playerId)])
      .then(([plans, state]) => {
        if (!current) return;
        setCatalog(plans);
        setStatus(state);
      })
      .catch((requestError) => {
        if (current) setError(requestError.response?.data?.error || "Premium plans could not be loaded.");
      });
    return () => { current = false; };
  }, [playerId]);

  function handlePaid(response) {
    rememberPremium(response.premium);
    setStatus((currentStatus) => ({
      ...(currentStatus || {}),
      premium: response.premium,
      three_d: response.three_d,
      payments: [response.receipt, ...((currentStatus?.payments) || [])].slice(0, 5),
    }));
  }

  async function handleCancel() {
    if (!window.confirm("End the demo Premium plan now? You can buy it again any time.")) return;
    setCancelling(true);
    try {
      const response = await cancelDemoPremium(playerId);
      rememberPremium(response.premium);
      setStatus((currentStatus) => ({ ...currentStatus, premium: response.premium, three_d: response.three_d }));
      setError("");
    } catch (requestError) {
      setError(requestError.response?.data?.error || "The plan could not be ended.");
    } finally {
      setCancelling(false);
    }
  }

  if (!playerId) return <div className="app-panel"><p className="app-description" role="alert">Sign in to see Premium plans.</p></div>;

  const premium = status?.premium;
  const threeD = status?.three_d;
  const demoOn = catalog?.demo_payments !== false;

  return (
    <section className="premium-shop" aria-labelledby="premium-heading">
      <div className="premium-hero app-panel">
        <div className="premium-hero-copy">
          <p className="app-eyebrow"><Crown size={13} /> BATTLE CHESS PREMIUM</p>
          <h2 id="premium-heading">Play every game at a real 3D table</h2>
          <ul className="premium-perks">{PERKS.map((perk) => <li key={perk}><Check size={14} /> {perk}</li>)}</ul>
        </div>
        <div className="premium-status">
          {premium?.is_premium ? (
            <>
              <span className="premium-badge"><Crown size={13} /> PREMIUM ACTIVE</span>
              <strong>{catalog?.plans?.find((plan) => plan.id === premium.premium_plan)?.name || "Premium"}</strong>
              <p>Active until {formatDate(premium.premium_until)}</p>
              {demoOn && <button type="button" className="small-action" onClick={handleCancel} disabled={cancelling}>{cancelling ? "Ending…" : "End demo plan"}</button>}
            </>
          ) : (
            <>
              <span className="premium-badge premium-badge-free">FREE PLAN</span>
              <strong>{threeD ? `${threeD.free_remaining} of ${threeD.free_limit}` : "…"}</strong>
              <p>free 3D games left. After that, matches use the normal 2D board.</p>
            </>
          )}
        </div>
      </div>

      {error && <p className="settings-error" role="alert">{error}</p>}
      {demoOn && <p className="premium-demo-note"><ShieldCheck size={14} /> Payments are in demo mode while testing. Nothing is charged.</p>}

      <div className="plan-grid">
        {(catalog?.plans || []).map((plan) => (
          <article className={`app-panel plan-card ${plan.badge ? "plan-card-featured" : ""}`} key={plan.id}>
            {plan.badge && <span className="plan-ribbon">{plan.badge}</span>}
            <h3>{plan.name}</h3>
            <p className="plan-tagline">{plan.tagline}</p>
            <div className="plan-price">{rupees(plan.price_inr)}<small>{plan.id === "lifetime" ? " once" : plan.id === "yearly" ? " / year" : " / month"}</small></div>
            <button type="button" className="gold-action plan-buy" disabled={!demoOn} onClick={(event) => { opener.current = event.currentTarget; setCheckoutPlan(plan); }}>
              <Crown size={15} /> {premium?.is_premium ? "Extend with this plan" : "Get Premium"}
            </button>
          </article>
        ))}
        {!catalog && !error && <p className="app-description" role="status">Loading plans…</p>}
      </div>

      {status?.payments?.length > 0 && (
        <div className="app-panel payment-history">
          <p className="app-eyebrow">RECENT DEMO PAYMENTS</p>
          {status.payments.map((payment) => (
            <div className="payment-row" key={payment.reference}>
              <div><strong>{payment.plan_name}</strong><span>{payment.method_label} · {formatDate(payment.created_at)}</span></div>
              <em>{rupees(payment.amount_inr)}</em>
              <code>{payment.reference}</code>
            </div>
          ))}
        </div>
      )}

      {checkoutPlan && (
        <CheckoutModal
          plan={checkoutPlan}
          testValues={catalog?.demo_test_values}
          playerId={playerId}
          onPaid={handlePaid}
          onClose={() => { setCheckoutPlan(null); opener.current?.focus?.(); }}
        />
      )}
    </section>
  );
}

export default PremiumShop;
