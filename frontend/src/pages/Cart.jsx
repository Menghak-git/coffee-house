import { useState } from 'react'; import { Link, useNavigate } from 'react-router-dom'; import api, { money, errMsg } from '../services/api'; import { useApp } from '../context/AppContext.jsx';
const Opt = ({ on, onClick, icon, title, sub }) => (<button type="button" onClick={onClick} className={`flex flex-1 items-center gap-3 rounded-xl border-2 p-3 text-left transition ${on ? 'border-coffee bg-coffee/10' : 'border-beige bg-white hover:border-coffee/60'}`}>
  <span className="text-2xl">{icon}</span><span><b className="block leading-tight">{title}</b><small className="text-coffee">{sub}</small></span></button>);
const Step = ({ n, t, children }) => (<div><h3 className="mb-2 flex items-center gap-2 font-semibold"><span className="grid h-7 w-7 place-items-center rounded-full bg-coffee text-sm text-white">{n}</span>{t}</h3>{children}</div>);
const FEE = 1.5;
export default function Cart() {
  const { cart, setQty, subtotal, clearCart, user } = useApp(); const nav = useNavigate();
  const [f, setF] = useState({ order_type: 'pickup', delivery_address: '', payment_method: 'Cash', promo_code: '', note: '' }); const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  if (!cart.length) return <main className="mx-auto max-w-md px-4 py-20 text-center"><p className="text-6xl">🛒</p><h1 className="mt-3 font-serif text-2xl">Your cart is empty</h1><p className="text-coffee">Pick a drink or pastry from the menu to get started.</p><Link to="/" className="btn mt-5">Go to menu</Link></main>;
  const fee = f.order_type === 'delivery' ? FEE : 0; const needAddr = f.order_type === 'delivery' && f.delivery_address.trim().length < 5;
  const submit = async () => {
    if (!user) return nav('/account'); setErr(''); setBusy(true);
    try {
      const r = await api.post('/orders', { ...f, promo_code: f.promo_code || undefined, delivery_address: f.order_type === 'delivery' ? f.delivery_address : undefined, note: f.note || undefined,
        items: cart.map((i) => ({ product_id: i.product_id, size_id: i.size_id || null, qty: i.qty, options: i.options || undefined })) });
      clearCart(); nav(f.payment_method === 'QR Payment' ? `/account?placed=1&pay=${r.data.id}` : '/account?placed=1');
    } catch (e) { setErr(errMsg(e)); } finally { setBusy(false); }
  };
  return (<main className="mx-auto grid max-w-5xl gap-6 px-4 py-8 lg:grid-cols-[1.1fr_1fr]">
    <section className="card h-fit"><h1 className="mb-3 font-serif text-2xl">Your cart</h1>
      {cart.map((i, k) => <div key={k} className="flex items-center justify-between gap-3 border-t border-cream py-3"><div className="min-w-0"><b>{i.name}</b> {i.size_name && <span className="text-coffee">({i.size_name})</span>}<p className="truncate text-xs text-coffee">{i.options}</p></div>
        <div className="flex shrink-0 items-center gap-2"><button className="btn-o !h-9 !w-9" onClick={() => setQty(i, i.qty - 1)} aria-label="Decrease">−</button><b className="w-5 text-center">{i.qty}</b><button className="btn-o !h-9 !w-9" onClick={() => setQty(i, i.qty + 1)} aria-label="Increase">+</button><span className="w-16 text-right font-semibold">{money(i.price * i.qty)}</span></div></div>)}
      <dl className="mt-3 space-y-1 border-t-2 border-beige pt-3 text-sm"><div className="flex justify-between"><dt>Subtotal</dt><dd>{money(subtotal)}</dd></div>
        {fee > 0 && <div className="flex justify-between"><dt>Delivery fee</dt><dd>{money(fee)}</dd></div>}
        <div className="flex justify-between text-lg font-bold"><dt>Total</dt><dd>{money(subtotal + fee)}</dd></div>
        <p className="text-xs text-coffee">Promo codes are applied when you confirm the order.</p></dl></section>
    <section className="card space-y-5"><h2 className="font-serif text-2xl">Checkout</h2>
      {!user && <div className="rounded-xl bg-caramel/20 p-3"><p className="font-medium">Please log in before ordering</p><Link to="/account" className="btn mt-2 !py-1.5">Log in / Register</Link></div>}
      <Step n="1" t="How do you want it?"><div className="flex gap-2"><Opt on={f.order_type === 'pickup'} onClick={() => setF({ ...f, order_type: 'pickup' })} icon="🏪" title="Pickup" sub="Free" /><Opt on={f.order_type === 'delivery'} onClick={() => setF({ ...f, order_type: 'delivery' })} icon="🛵" title="Delivery" sub={`+${money(FEE)}`} /></div>
        {f.order_type === 'delivery' && <input className="inp mt-2" placeholder="Delivery address (house no., street, area)" value={f.delivery_address} onChange={(e) => setF({ ...f, delivery_address: e.target.value })} />}</Step>
      <Step n="2" t="Payment method"><div className="grid gap-2 sm:grid-cols-3">{[['Cash', '💵', 'Cash'], ['QR Payment', '📱', 'QR (ABA / KHQR)'], ['Card', '💳', 'Card']].map(([v, ic, t]) => <Opt key={v} on={f.payment_method === v} onClick={() => setF({ ...f, payment_method: v })} icon={ic} title={t} sub="" />)}</div></Step>
      <Step n="3" t="Promo code and note (optional)"><div className="space-y-2"><input className="inp" placeholder="Promo code, e.g. WELCOME10" value={f.promo_code} onChange={(e) => setF({ ...f, promo_code: e.target.value.toUpperCase() })} /><input className="inp" placeholder="Note for the barista" value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} /></div></Step>
      {err && <p className="rounded-xl bg-red-100 p-3 text-sm text-red-900">{err}</p>}
      <button className="btn w-full !py-3 text-lg" disabled={busy || !user || needAddr} onClick={submit}>{busy ? 'Placing order…' : `Confirm order ${money(subtotal + fee)}`}</button>
      {needAddr && <p className="-mt-3 text-center text-sm text-coffee">Please enter a delivery address first.</p>}</section></main>);
}
