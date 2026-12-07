import { useEffect, useState } from 'react'; import { Link } from 'react-router-dom';
import api, { money, errMsg, asset } from '../services/api'; import { useApp } from '../context/AppContext.jsx';

const TONE = { Coffee: ['#EBD9C4', '☕', 'Coffee'], Tea: ['#DCE6CF', '🍵', 'Tea'], 'Milk Tea': ['#F0DCCF', '🥛', 'Milk Tea'], Smoothies: ['#F6D9D4', '🥤', 'Smoothies'],
  'Fresh Juice': ['#F8E2B4', '🍊', 'Fresh Juice'], Bakery: ['#F3E1B5', '🥐', 'Bakery'], 'Food & Snacks': ['#E8DCCB', '🍔', 'Food & Snacks'], Desserts: ['#E9D3D3', '🍫', 'Desserts'] };
export const Art = ({ p, h = 'h-40' }) => { const [bg, emoji] = TONE[p.category] || ['#EADFD0', '🍽️'];
  return p.image_url ? <img src={asset(p.image_url)} alt={p.name} className={`${h} w-full object-cover`} /> : <div className={`${h} grid w-full place-items-center text-6xl`} style={{ background: bg }} role="img" aria-label={p.name}>{emoji}</div>; };
const soldOut = (p) => !!p.track_stock && p.stock_qty <= 0;

function ProductModal({ id, onClose, onAdded }) {
  const { addItem } = useApp(); const [p, setP] = useState(null); const [size, setSize] = useState(null); const [qty, setQty] = useState(1);
  const [o, setO] = useState({ sugar: '100%', ice: 'Normal', milk: 'Regular' });
  useEffect(() => { api.get('/products/' + id).then((r) => { setP(r.data); setSize(r.data.sizes[0]?.id || null); }); }, [id]);
  if (!p) return null;
  const delta = p.sizes.find((s) => s.id === size)?.price_delta || 0; const drink = p.sizes.length > 0; const out = soldOut(p);
  const add = () => { addItem({ product_id: p.id, name: p.name, size_id: size, size_name: p.sizes.find((s) => s.id === size)?.name, price: p.base_price + delta, qty, options: drink ? `Sugar ${o.sugar}, Ice ${o.ice}, ${o.milk} milk` : '' }); onAdded(p.name); onClose(); };
  const Sel = ({ k, label, opts }) => <label className="text-sm font-medium">{label}<select className="inp mt-1" value={o[k]} onChange={(e) => setO({ ...o, [k]: e.target.value })}>{opts.map((x) => <option key={x}>{x}</option>)}</select></label>;
  return (<div className="fixed inset-0 z-40 flex items-end justify-center bg-black/50 sm:items-center sm:p-4" onClick={onClose}>
    <div className="pop max-h-[92vh] w-full max-w-lg overflow-auto rounded-t-3xl bg-white sm:rounded-3xl" onClick={(e) => e.stopPropagation()}>
      <div className="relative"><Art p={p} h="h-52" /><button onClick={onClose} aria-label="Close" className="absolute right-3 top-3 grid h-9 w-9 place-items-center rounded-full bg-white/90 text-lg">✕</button></div>
      <div className="space-y-4 p-5"><div><h2 className="font-serif text-2xl">{p.name}</h2>{p.rating && <p className="text-sm text-coffee">★ {p.rating} ({p.review_count} reviews)</p>}<p className="mt-1 text-coffee">{p.description}</p></div>
        {drink && <div><p className="mb-2 text-sm font-medium">Size</p><div className="flex flex-wrap gap-2">{p.sizes.map((s) => <button key={s.id} onClick={() => setSize(s.id)} className={size === s.id ? 'btn' : 'btn-o'}>{s.name}{s.price_delta > 0 && ` +${money(s.price_delta)}`}</button>)}</div></div>}
        {drink && <div className="grid grid-cols-3 gap-2"><Sel k="sugar" label="Sugar" opts={['0%', '30%', '50%', '100%']} /><Sel k="ice" label="Ice" opts={['None', 'Less', 'Normal']} /><Sel k="milk" label="Milk" opts={['Regular', 'Oat', 'Soy', 'None']} /></div>}
        <div className="flex items-center justify-between gap-3"><div className="flex items-center gap-3 text-lg"><button className="btn-o !h-10 !w-10" onClick={() => setQty(Math.max(1, qty - 1))} aria-label="Decrease">−</button><b className="w-6 text-center">{qty}</b><button className="btn-o !h-10 !w-10" onClick={() => setQty(qty + 1)} aria-label="Increase">+</button></div>
          <button className="btn flex-1" disabled={out} onClick={add}>{out ? 'Sold out' : `Add to cart ${money((p.base_price + delta) * qty)}`}</button></div>
        {p.reviews.length > 0 && <div className="border-t border-beige pt-3 text-sm">{p.reviews.slice(0, 3).map((r, i) => <p key={i}>★{r.rating} <b>{r.name}</b>: {r.comment}</p>)}</div>}</div></div></div>);
}

function Card({ p, onOpen, onQuick }) { const out = soldOut(p);
  return (<div className="flex flex-col overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-beige/60">
    <button onClick={() => onOpen(p.id)} className="relative block text-left"><Art p={p} />{out && <span className="absolute left-3 top-3 rounded-lg bg-dark px-2 py-0.5 text-xs font-semibold text-cream">Sold out</span>}
      <div className="p-4 pb-2"><h3 className="text-lg font-semibold leading-snug">{p.name}</h3><p className="line-clamp-2 text-sm text-coffee">{p.description}</p></div></button>
    <div className="mt-auto flex items-center justify-between gap-2 px-4 pb-4"><span className="text-xl font-bold">{money(p.base_price)}</span>
      <button className="btn !px-4 !py-2" disabled={out} onClick={() => onQuick(p)}>{out ? 'Sold out' : '+ Add'}</button></div></div>); }

export default function Shop() {
  const { addItem, count, subtotal } = useApp();
  const [cats, setCats] = useState([]); const [prods, setProds] = useState([]); const [popular, setPopular] = useState([]);
  const [cat, setCat] = useState(''); const [q, setQ] = useState(''); const [open, setOpen] = useState(null); const [err, setErr] = useState(''); const [toast, setToast] = useState('');
  useEffect(() => { api.get('/categories').then((r) => setCats(r.data)).catch((e) => setErr(errMsg(e))); api.get('/products', { params: { popular: 1 } }).then((r) => setPopular(r.data)).catch(() => {}); }, []);
  useEffect(() => { const t = setTimeout(() => api.get('/products', { params: { search: q || undefined, category: cat || undefined } }).then((r) => { setProds(r.data); setErr(''); }).catch((e) => setErr(errMsg(e))), 250); return () => clearTimeout(t); }, [q, cat]);
  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(''), 2200); return () => clearTimeout(t); }, [toast]);
  const quick = async (p) => { try { const { data } = await api.get('/products/' + p.id); const s = data.sizes[0];
    addItem({ product_id: p.id, name: p.name, size_id: s?.id || null, size_name: s?.name, price: p.base_price + (s?.price_delta || 0), qty: 1, options: s ? 'Sugar 100%, Ice Normal, Regular milk' : '' }); setToast(`Added “${p.name}” to cart`); } catch (e) { setErr(errMsg(e)); } };
  return (<main className="pb-24">
    <section className="bg-dark text-cream"><div className="mx-auto grid max-w-6xl gap-10 px-4 py-14 md:grid-cols-[1.2fr_1fr] md:items-center">
      <div><h1 className="font-serif text-4xl leading-snug md:text-5xl">Fresh coffee, ready before you arrive</h1>
        <p className="mt-4 max-w-md text-lg text-beige">Choose your favorite drinks or pastries, order online, and pick them up or have them delivered.</p>
        <div className="mt-6 flex flex-wrap items-center gap-3"><a href="#menu" className="btn !bg-caramel !text-dark hover:!bg-beige">View menu</a><span className="rounded-lg border border-beige/40 px-3 py-1.5 text-sm text-beige">10% discount code: <b className="text-cream">WELCOME10</b></span></div></div>
      <ol className="space-y-3">{[['Choose your items', 'Click “+ Add” on the items you like'], ['Open your cart and check out', 'Choose pickup or delivery, then select a payment method'], ['Track your order', 'Check the status until it is marked “Ready”']].map(([t, d], i) =>
        <li key={t} className="flex gap-4 rounded-2xl bg-white/10 p-4"><span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-caramel font-bold text-dark">{i + 1}</span><div><p className="font-semibold">{t}</p><p className="text-sm text-beige">{d}</p></div></li>)}</ol></div></section>

    <div className="sticky top-[60px] z-20 border-b border-beige bg-cream/95 backdrop-blur"><div className="mx-auto flex max-w-6xl items-center gap-2 overflow-x-auto px-4 py-3">
      <button className={`shrink-0 ${cat === '' ? 'btn' : 'btn-o'}`} onClick={() => setCat('')}>🍽️ All</button>
      {cats.map((c) => <button key={c.id} className={`shrink-0 ${cat === c.id ? 'btn' : 'btn-o'}`} onClick={() => setCat(c.id)}>{(TONE[c.name] || [])[1]} {(TONE[c.name] || [])[2] || c.name}</button>)}</div></div>

    <div className="mx-auto max-w-6xl px-4">
      {!q && !cat && popular.length > 0 && <section className="pt-10"><h2 className="mb-4 font-serif text-2xl">Most Popular</h2><div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">{popular.map((p) => <Card key={p.id} p={p} onOpen={setOpen} onQuick={quick} />)}</div></section>}
      <section id="menu" className="pt-10"><div className="mb-4 flex flex-wrap items-center justify-between gap-3"><h2 className="font-serif text-2xl">Full menu</h2>
        <input className="inp max-w-xs" placeholder="🔍 Search drinks & food…" value={q} onChange={(e) => setQ(e.target.value)} /></div>
        {err && <p className="rounded-xl bg-red-100 p-3 text-red-900">Something went wrong: {err}. Please check that the backend is running.</p>}
        {!err && !prods.length && <p className="rounded-xl bg-white p-6 text-center text-coffee">No products found. Try another word or choose “All”.</p>}
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">{prods.map((p) => <Card key={p.id} p={p} onOpen={setOpen} onQuick={quick} />)}</div></section></div>

    {toast && <div role="status" className="pop fixed left-1/2 top-20 z-50 -translate-x-1/2 rounded-xl bg-dark px-4 py-2 text-cream shadow-lg">✓ {toast}</div>}
    {count > 0 && <div className="fixed inset-x-0 bottom-0 z-30 border-t border-beige bg-white/95 backdrop-blur"><div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3">
      <p><b>{count}</b> items in cart <span className="ml-2 text-lg font-bold">{money(subtotal)}</span></p><Link to="/cart" className="btn">View cart & check out</Link></div></div>}
    {open && <ProductModal id={open} onClose={() => setOpen(null)} onAdded={(n) => setToast(`Added “${n}” to cart`)} />}
  </main>);
}
