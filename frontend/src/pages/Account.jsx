import { useEffect, useState } from 'react'; import { useSearchParams } from 'react-router-dom'; import api, { money, errMsg, connectSocket } from '../services/api'; import { useApp } from '../context/AppContext.jsx';
const STEPS = ['Pending', 'Confirmed', 'Preparing', 'Ready', 'Completed'];
const KH = { Pending: 'Pending', Confirmed: 'Confirmed', Preparing: 'Preparing', Ready: 'Ready', Completed: 'Completed' };
function Auth() {
  const { login } = useApp(); const [mode, setMode] = useState('login'); const [f, setF] = useState({ name: '', email: '', password: '' }); const [err, setErr] = useState('');
  const go = async (e) => { e.preventDefault(); setErr(''); try { const r = await api.post('/auth/' + mode, f); login(r.data.token, r.data.user); } catch (x) { setErr(errMsg(x)); } };
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  return (<form onSubmit={go} className="card mx-auto mt-10 max-w-sm space-y-3"><h2 className="font-serif text-2xl">{mode === 'login' ? 'Welcome back' : 'Create account'}</h2>
    {mode === 'register' && <input className="inp" required placeholder="Full name" value={f.name} onChange={set('name')} />}
    <input className="inp" type="email" required placeholder="Email" value={f.email} onChange={set('email')} /><input className="inp" type="password" required minLength={mode === 'register' ? 8 : 1} placeholder="Password (min 8 characters)" value={f.password} onChange={set('password')} />
    {err && <p className="text-sm text-red-700">{err}</p>}<button className="btn w-full">{mode === 'login' ? 'Log in' : 'Register'}</button>
    <button type="button" className="text-sm text-coffee underline" onClick={() => setMode(mode === 'login' ? 'register' : 'login')}>{mode === 'login' ? 'New here? Register' : 'Have an account? Log in'}</button></form>);
}
export default function Account() {
  const { user } = useApp(); const [sp] = useSearchParams(); const [orders, setOrders] = useState([]); const [profile, setProfile] = useState(null); const [msg, setMsg] = useState(''); const [rv, setRv] = useState({});
  const load = () => api.get('/orders/mine').then((r) => setOrders(r.data));
  useEffect(() => { if (!user) return; load(); api.get('/auth/me').then((r) => setProfile(r.data));
    const s = connectSocket(); s.on('order:update', () => load()); s.on('payment:confirmed', (d) => { load(); setMsg(`✅ Payment successful for order #${d.id}. Thank you!`); }); s.on('payment:rejected', (d) => { load(); setMsg(`We could not find your payment for order #${d.id}. Please try again or contact the shop.`); }); return () => s.close(); }, [user]);
  if (!user) return <Auth />;
  const paid = async (id) => { try { await api.post(`/orders/${id}/payment-submitted`); setMsg('Thanks! The shop will confirm your payment shortly.'); load(); } catch (e) { setMsg(errMsg(e)); } };
  const cancel = async (id) => { try { await api.patch(`/orders/${id}/status`, { status: 'Cancelled' }); load(); } catch (e) { setMsg(errMsg(e)); } };
  const review = async (pid, oid) => { try { await api.post(`/products/${pid}/reviews`, { rating: +(rv[oid + '-' + pid]?.rating || 5), comment: rv[oid + '-' + pid]?.comment || undefined }); setMsg('Thanks for your review!'); } catch (e) { setMsg(errMsg(e)); } };
  const save = async () => { try { await api.put('/auth/me', { name: profile.name, phone: profile.phone || undefined, address: profile.address || undefined }); setMsg('Profile saved'); } catch (e) { setMsg(errMsg(e)); } };
  return (<main className="mx-auto max-w-4xl space-y-6 px-4 py-8">
    {sp.get('placed') && <p className="rounded bg-green-100 p-3 text-green-900">Order placed! {sp.get('pay') ? 'Please scan the QR code below to pay.' : 'The status below updates automatically.'}</p>}{msg && <p className="rounded bg-beige p-2 text-sm">{msg}</p>}
    {profile && <section className="card grid gap-3 sm:grid-cols-3"><input className="inp" value={profile.name} onChange={(e) => setProfile({ ...profile, name: e.target.value })} /><input className="inp" placeholder="Phone" value={profile.phone || ''} onChange={(e) => setProfile({ ...profile, phone: e.target.value })} /><input className="inp" placeholder="Address" value={profile.address || ''} onChange={(e) => setProfile({ ...profile, address: e.target.value })} /><button className="btn sm:col-span-3" onClick={save}>Save profile</button></section>}
    <h2 className="font-serif text-2xl">My orders</h2>{!orders.length && <p className="card text-center text-coffee">No orders yet.</p>}
    {orders.map((o) => <div key={o.id} className="card"><div className="flex justify-between"><b>Order #{o.id}</b><span>{money(o.total)} · {o.order_type}</span></div>
      {o.status === 'Cancelled' ? <p className="my-2 font-medium text-red-700">Cancelled</p> : <div className="my-3 flex gap-1">{STEPS.map((s, i) => <div key={s} className={`flex-1 rounded py-1 text-center text-xs ${i <= STEPS.indexOf(o.status) ? 'bg-coffee text-white' : 'bg-cream'}`}>{KH[s]}</div>)}</div>}
      <ul className="text-sm">{o.items.map((i, k) => <li key={k}>{i.qty}× {i.product_name} {i.size_name && `(${i.size_name})`}{o.status === 'Completed' && <span className="ml-2 text-xs"><select onChange={(e) => setRv({ ...rv, [o.id + '-' + i.product_id]: { ...rv[o.id + '-' + i.product_id], rating: e.target.value } })}>{[5, 4, 3, 2, 1].map((n) => <option key={n}>{n}</option>)}</select> <input placeholder="review" className="border-b" onChange={(e) => setRv({ ...rv, [o.id + '-' + i.product_id]: { ...rv[o.id + '-' + i.product_id], comment: e.target.value } })} /> <button className="underline" onClick={() => review(i.product_id, o.id)}>rate</button></span>}</li>)}</ul>
      {o.payment_method === 'QR Payment' && o.status !== 'Cancelled' && (o.payment_status === 'paid'
        ? <p className="mt-3 rounded-xl bg-green-100 p-3 font-medium text-green-900">✅ Payment successful. Thank you!</p>
        : <div className="mt-3 grid gap-4 rounded-xl bg-cream p-4 sm:grid-cols-[220px_1fr]"><img src="/aba-qr.png" alt="ABA KHQR code" className="w-full max-w-[220px] rounded-xl bg-white" />
          <div className="space-y-2"><p className="font-semibold">Scan with ABA Mobile or any Bakong banking app</p>
            <p>Pay <b className="text-2xl">{money(o.total)}</b> to <b>MENGHAK SAO</b></p>
            <p className="text-sm text-coffee">Type the exact amount when your app asks. After paying, press the button below.</p>
            {o.payment_status === 'submitted' ? <p className="rounded-lg bg-caramel/20 p-2 text-sm">⏳ Waiting for the shop to confirm your payment…</p> : <button className="btn" onClick={() => paid(o.id)}>I have paid</button>}</div></div>)}
      {o.status === 'Pending' && <button className="btn-o mt-2" onClick={() => cancel(o.id)}>Cancel order</button>}</div>)}
  </main>);
}
