import { useEffect, useState, useCallback } from 'react';
import { LineChart, Line, BarChart, Bar, PieChart, Pie, Cell, XAxis, YAxis, Tooltip, Legend, ResponsiveContainer, CartesianGrid } from 'recharts';
import api, { money, errMsg, connectSocket, download, asset } from '../services/api'; import { useApp } from '../context/AppContext.jsx';

const today = () => new Date().toISOString().slice(0, 10);
const COLORS = ['#6F4E37', '#3E2723', '#D8C3A5', '#A47551', '#8D6E63', '#BCAAA4', '#5D4037'];
function useLoad(url, params) {
  const [d, setD] = useState(null); const [e, setE] = useState('');
  const reload = useCallback(() => api.get(url, { params }).then((r) => { setD(r.data); setE(''); }).catch((x) => setE(errMsg(x))), [url, JSON.stringify(params)]);
  useEffect(() => { reload(); }, [reload]); return [d, reload, e];
}
const Table = ({ cols, rows, empty = 'Nothing here yet.' }) => (<div className="card overflow-x-auto p-0"><table className="w-full text-left text-sm"><thead className="bg-beige/50"><tr>{cols.map((c) => <th key={c.h} className="px-3 py-2">{c.h}</th>)}</tr></thead>
  <tbody>{(rows || []).map((r, i) => <tr key={r.id ?? i} className="border-t border-cream">{cols.map((c) => <td key={c.h} className="px-3 py-2">{c.r(r)}</td>)}</tr>)}</tbody></table>{rows && !rows.length && <p className="p-4 text-coffee">{empty}</p>}</div>);
const Stat = ({ l, v, c }) => <div className="card border-l-4 !border-l-caramel"><p className="text-sm text-coffee">{l}</p><p className={`text-2xl font-bold ${c || ''}`}>{v}</p></div>;
const Msg = ({ m }) => m ? <p className={`rounded p-2 text-sm ${m.ok ? 'bg-green-100 text-green-900' : 'bg-red-100 text-red-900'}`}>{m.t}</p> : null;
const act = async (fn, setM, done) => { try { await fn(); setM({ ok: true, t: 'Saved' }); done && done(); } catch (e) { setM({ ok: false, t: errMsg(e) }); } };

function Overview() {
  const [d, , err] = useLoad('/dashboard'); if (err) return <p className="text-red-700">{err}</p>; if (!d) return <p>Loading…</p>; const t = d.totals;
  return (<div className="space-y-5"><div className="grid grid-cols-2 gap-3 lg:grid-cols-6"><Stat l="Revenue" v={money(t.revenue)} /><Stat l="Expenses" v={money(t.expenses)} /><Stat l="Net profit" v={money(t.profit)} c={t.profit < 0 ? 'text-red-700' : 'text-green-800'} />
    <Stat l="Orders" v={t.orders} /><Stat l="Products" v={t.products} /><Stat l="Customers" v={t.customers} /></div>
    {d.lowStock.length > 0 && <div className="card border-l-4 border-red-600"><b>⚠ Low stock:</b> {d.lowStock.map((i) => `${i.name} (${i.stock_qty}${i.unit})`).join(', ')}</div>}
    <div className="grid gap-4 lg:grid-cols-2">
      <div className="card"><h3 className="mb-2 font-medium">Daily revenue (30 days)</h3><ResponsiveContainer height={240}><LineChart data={d.daily}><CartesianGrid strokeDasharray="3 3" /><XAxis dataKey="d" tickFormatter={(x) => x.slice(5)} /><YAxis /><Tooltip /><Line dataKey="revenue" stroke="#6F4E37" strokeWidth={2} /></LineChart></ResponsiveContainer></div>
      <div className="card"><h3 className="mb-2 font-medium">Monthly revenue, expenses &amp; profit</h3><ResponsiveContainer height={240}><BarChart data={d.monthly}><CartesianGrid strokeDasharray="3 3" /><XAxis dataKey="month" /><YAxis /><Tooltip /><Legend /><Bar dataKey="revenue" fill="#6F4E37" /><Bar dataKey="expenses" fill="#D8C3A5" /><Bar dataKey="profit" fill="#3E2723" /></BarChart></ResponsiveContainer></div>
      <div className="card"><h3 className="mb-2 font-medium">Expenses by category</h3><ResponsiveContainer height={240}><PieChart><Pie data={d.expensesByCategory} dataKey="value" nameKey="name" outerRadius={85} label={(x) => x.name}>{d.expensesByCategory.map((_, i) => <Cell key={i} fill={COLORS[i % COLORS.length]} />)}</Pie><Tooltip /></PieChart></ResponsiveContainer></div>
      <div className="card"><h3 className="mb-2 font-medium">Best-selling products</h3><ResponsiveContainer height={240}><BarChart data={d.topProducts} layout="vertical"><XAxis type="number" /><YAxis type="category" dataKey="name" width={110} /><Tooltip /><Bar dataKey="sold" fill="#6F4E37" /></BarChart></ResponsiveContainer></div></div></div>);
}

function Orders() {
  const [rows, reload] = useLoad('/orders'); const [m, setM] = useState(null);
  useEffect(() => { const s = connectSocket(); s.on('order:new', () => { setM({ ok: true, t: '🔔 New order received' }); reload(); }); s.on('order:update', reload); s.on('payment:submitted', (d) => { setM({ ok: true, t: `💸 Order #${d.id}: customer says the QR payment is done. Check your ABA app, then press Confirm payment.` }); reload(); }); return () => s.close(); }, [reload]);
  const NEXT = { Pending: 'Confirmed', Confirmed: 'Preparing', Preparing: 'Ready', Ready: 'Completed' };
  const set = (id, status) => act(() => api.patch(`/orders/${id}/status`, { status }), setM, reload);
  return (<div className="space-y-3"><Msg m={m} /><Table rows={rows} cols={[{ h: '#', r: (o) => o.id }, { h: 'Customer', r: (o) => o.customer_name }, { h: 'Items', r: (o) => o.items.map((i) => `${i.qty}× ${i.product_name}`).join(', ') },
    { h: 'Type', r: (o) => o.order_type }, { h: 'Payment', r: (o) => <span>{o.payment_method}<br /><b className={o.payment_status === 'paid' ? 'text-green-700' : o.payment_status === 'submitted' ? 'text-caramel' : 'text-red-700'}>{o.payment_status === 'submitted' ? 'customer says paid' : o.payment_status}</b></span> }, { h: 'Total', r: (o) => money(o.total) }, { h: 'Status', r: (o) => <b>{o.status}</b> },
    { h: '', r: (o) => <span className="flex flex-wrap gap-1">{o.payment_method === 'QR Payment' && o.payment_status !== 'paid' && o.status !== 'Cancelled' && <><button className="btn !bg-green-700" onClick={() => act(() => api.post(`/orders/${o.id}/confirm-payment`), setM, reload)}>Confirm payment</button>{o.payment_status === 'submitted' && <button className="btn-o" onClick={() => act(() => api.post(`/orders/${o.id}/reject-payment`), setM, reload)}>Not received</button>}</>}{NEXT[o.status] && <button className="btn" onClick={() => set(o.id, NEXT[o.status])}>{o.status === 'Pending' ? 'Accept' : '→ ' + NEXT[o.status]}</button>}{['Pending', 'Confirmed', 'Preparing', 'Ready'].includes(o.status) && <button className="btn-o" onClick={() => set(o.id, 'Cancelled')}>{o.status === 'Pending' ? 'Reject' : 'Cancel'}</button>}</span> }]} /></div>);
}

function Purchases() {   // buy coffee beans & other materials -> adds stock AND records expense
  const [ings, rIng] = useLoad('/inventory/ingredients'); const [sups, rSup] = useLoad('/inventory/suppliers'); const [rows, rPur] = useLoad('/inventory/purchases'); const [m, setM] = useState(null);
  const [h, setH] = useState({ supplier_id: '', purchase_date: today(), note: '' }); const [lines, setLines] = useState([{ ingredient_id: '', qty: '', unit_cost: '', expiry_date: '' }]); const [ns, setNs] = useState(''); const [ni, setNi] = useState({ name: '', unit: 'g', min_qty: 0, expense_category: 'Coffee ingredients' });
  const total = lines.reduce((s, l) => s + (+l.qty || 0) * (+l.unit_cost || 0), 0); const L = (i, k) => (e) => setLines(lines.map((l, j) => (j === i ? { ...l, [k]: e.target.value } : l)));
  const submit = () => act(() => api.post('/inventory/purchases', { supplier_id: h.supplier_id ? +h.supplier_id : null, purchase_date: h.purchase_date, note: h.note || undefined,
    items: lines.map((l) => ({ ingredient_id: +l.ingredient_id, qty: +l.qty, unit_cost: +l.unit_cost, expiry_date: l.expiry_date || null })) }), setM, () => { setLines([{ ingredient_id: '', qty: '', unit_cost: '', expiry_date: '' }]); rPur(); rIng(); });
  return (<div className="space-y-4"><Msg m={m} />
    <div className="card space-y-3"><h3 className="font-serif text-xl">Record a purchase (coffee beans, milk, cups…)</h3>
      <div className="grid gap-2 sm:grid-cols-3"><select className="inp" value={h.supplier_id} onChange={(e) => setH({ ...h, supplier_id: e.target.value })}><option value="">Supplier (optional)</option>{sups?.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>
        <input type="date" className="inp" value={h.purchase_date} onChange={(e) => setH({ ...h, purchase_date: e.target.value })} /><input className="inp" placeholder="Note / invoice no." value={h.note} onChange={(e) => setH({ ...h, note: e.target.value })} /></div>
      {lines.map((l, i) => <div key={i} className="grid gap-2 sm:grid-cols-[2fr_1fr_1fr_1fr_auto]"><select className="inp" value={l.ingredient_id} onChange={L(i, 'ingredient_id')}><option value="">Material…</option>{ings?.map((x) => <option key={x.id} value={x.id}>{x.name} ({x.unit}) — stock {x.stock_qty}</option>)}</select>
        <input className="inp" type="number" min="0" step="any" placeholder="Qty" value={l.qty} onChange={L(i, 'qty')} /><input className="inp" type="number" min="0" step="any" placeholder="Unit cost" value={l.unit_cost} onChange={L(i, 'unit_cost')} /><input className="inp" type="date" title="Expiry" value={l.expiry_date} onChange={L(i, 'expiry_date')} />
        <button className="btn-o" onClick={() => setLines(lines.filter((_, j) => j !== i))} disabled={lines.length === 1}>✕</button></div>)}
      <div className="flex items-center justify-between"><button className="btn-o" onClick={() => setLines([...lines, { ingredient_id: '', qty: '', unit_cost: '', expiry_date: '' }])}>+ Add line</button><span>Total <b>{money(total)}</b> will be recorded as an expense <button className="btn ml-2" onClick={submit} disabled={!lines.every((l) => l.ingredient_id && +l.qty > 0 && +l.unit_cost > 0)}>Save purchase</button></span></div></div>
    <div className="grid gap-3 sm:grid-cols-2"><div className="card flex gap-2"><input className="inp" placeholder="New supplier name" value={ns} onChange={(e) => setNs(e.target.value)} /><button className="btn" disabled={ns.length < 2} onClick={() => act(() => api.post('/inventory/suppliers', { name: ns }), setM, () => { setNs(''); rSup(); })}>Add supplier</button></div>
      <div className="card flex flex-wrap gap-2"><input className="inp !w-36" placeholder="New material" value={ni.name} onChange={(e) => setNi({ ...ni, name: e.target.value })} /><input className="inp !w-16" value={ni.unit} onChange={(e) => setNi({ ...ni, unit: e.target.value })} /><input className="inp !w-20" type="number" placeholder="min" onChange={(e) => setNi({ ...ni, min_qty: +e.target.value })} />
        <select className="inp !w-40" value={ni.expense_category} onChange={(e) => setNi({ ...ni, expense_category: e.target.value })}>{['Coffee ingredients', 'Food ingredients', 'Packaging', 'Other expenses'].map((c) => <option key={c}>{c}</option>)}</select><button className="btn" disabled={ni.name.length < 2} onClick={() => act(() => api.post('/inventory/ingredients', ni), setM, rIng)}>Add material</button></div></div>
    <Table rows={rows} cols={[{ h: 'Date', r: (p) => p.purchase_date }, { h: 'Supplier', r: (p) => p.supplier || '—' }, { h: 'Items', r: (p) => p.items }, { h: 'Total', r: (p) => money(p.total) }, { h: 'Note', r: (p) => p.note }]} /></div>);
}

function Stock() {
  const [rows, reload] = useLoad('/inventory/ingredients'); const [hist, rH] = useLoad('/inventory/stock-history'); const [prods, rP] = useLoad('/inventory/products'); const [phist, rPH] = useLoad('/inventory/product-stock-history');
  const [m, setM] = useState(null); const { user } = useApp(); const mgr = user.role !== 'staff';
  const adj = (i, type) => { const v = prompt(`${type === 'waste' ? 'Quantity wasted/expired' : 'Correction (+/−)'} for ${i.name} (${i.unit})`); if (v && !isNaN(+v) && +v !== 0) act(() => api.post(`/inventory/ingredients/${i.id}/adjust`, { type, qty_change: +v, note: type }), setM, () => { reload(); rH(); }); };
  const refreshP = () => { rP(); rPH(); rH(); reload(); };
  const pAdj = (p, type) => {
    const label = { restock: 'Quantity to add (pcs)', adjustment: 'Correction (+/−)', waste: 'Quantity wasted/expired (pcs)' }[type]; const v = prompt(`${p.name}: ${label}`);
    if (!v || !Number.isInteger(+v) || +v === 0) return;
    const useRecipe = type === 'restock' && confirm('Also deduct ingredients using the recipe?\nOK = deduct (you made it in-house)   Cancel = do not deduct (bought ready-made)');
    act(() => api.post(`/inventory/products/${p.id}/stock`, { type, qty_change: +v, use_recipe: useRecipe, note: type }), setM, refreshP);
  };
  const track = (p) => { const min = p.track_stock ? p.min_stock : +(prompt('Minimum stock level (low-stock alert)', p.min_stock || 5) || 0); act(() => api.put(`/inventory/products/${p.id}/tracking`, { track_stock: !p.track_stock, min_stock: min }), setM, rP); };
  return (<div className="space-y-4"><Msg m={m} />
    <h3 className="font-serif text-xl">Product stock</h3>
    <Table rows={prods} cols={[{ h: 'Product', r: (p) => <>{p.name} <span className="text-xs text-coffee">{p.category}</span></> },
      { h: 'In stock', r: (p) => p.track_stock ? <span className={p.low_stock ? 'font-bold text-red-700' : ''}>{p.stock_qty} pcs{p.stock_qty <= 0 ? ' · sold out' : p.low_stock ? ' ⚠' : ''}</span> : <span className="text-coffee">made from recipe</span> },
      { h: 'Min', r: (p) => (p.track_stock ? p.min_stock : '—') },
      { h: '', r: (p) => mgr && <span className="flex flex-wrap gap-1">{p.track_stock ? <><button className="btn" onClick={() => pAdj(p, 'restock')}>+ Add stock</button><button className="btn-o" onClick={() => pAdj(p, 'adjustment')}>Adjust</button><button className="btn-o" onClick={() => pAdj(p, 'waste')}>Waste</button></> : null}<button className="btn-o" onClick={() => track(p)}>{p.track_stock ? 'Stop tracking' : 'Track stock'}</button></span> }]} />
    <h3 className="font-serif text-xl">Ingredient stock</h3>
    <Table rows={rows} cols={[{ h: 'Material', r: (i) => i.name }, { h: 'In stock', r: (i) => <span className={i.low_stock ? 'font-bold text-red-700' : ''}>{i.stock_qty} {i.unit}{i.low_stock ? ' ⚠' : ''}</span> }, { h: 'Min', r: (i) => i.min_qty }, { h: 'Last cost', r: (i) => money(i.unit_cost) }, { h: 'Expiry', r: (i) => <span className={i.expired ? 'text-red-700' : ''}>{i.expiry_date || '—'}{i.expired ? ' (expired)' : ''}</span> },
      { h: '', r: (i) => mgr && <span className="flex gap-1"><button className="btn-o" onClick={() => adj(i, 'adjustment')}>Adjust</button><button className="btn-o" onClick={() => adj(i, 'waste')}>Waste</button></span> }]} />
    {mgr && <><h3 className="font-serif text-xl">Product stock history</h3><Table rows={phist} cols={[{ h: 'When', r: (t) => t.created_at }, { h: 'Product', r: (t) => t.product }, { h: 'Type', r: (t) => t.type }, { h: 'Change', r: (t) => `${t.qty_change > 0 ? '+' : ''}${t.qty_change} pcs` }, { h: 'Ref', r: (t) => (t.ref_type ? `${t.ref_type} #${t.ref_id}` : t.note) }]} />
      <h3 className="font-serif text-xl">Ingredient stock history</h3><Table rows={hist} cols={[{ h: 'When', r: (t) => t.created_at }, { h: 'Material', r: (t) => t.ingredient }, { h: 'Type', r: (t) => t.type }, { h: 'Change', r: (t) => `${t.qty_change > 0 ? '+' : ''}${t.qty_change} ${t.unit}` }, { h: 'Ref', r: (t) => (t.ref_type ? `${t.ref_type} #${t.ref_id}` : t.note) }]} /></>}</div>);
}

function Finance() {
  const { user } = useApp(); const [f, setF] = useState({ from: today().slice(0, 8) + '01', to: today() }); const [s, rS] = useLoad('/finance/summary', f); const [inc, rI] = useLoad('/finance/income', f); const [exp, rE] = useLoad('/finance/expenses', f); const [cats] = useLoad('/finance/categories'); const [m, setM] = useState(null);
  const [n, setN] = useState({ kind: 'expenses', date: today(), category: 'Rent', amount: '', description: '' }); const reload = () => { rS(); rI(); rE(); };
  const add = () => act(() => api.post('/finance/' + n.kind, { [n.kind === 'income' ? 'income_date' : 'expense_date']: n.date, category: n.category, amount: +n.amount, description: n.description || undefined }), setM, () => { setN({ ...n, amount: '', description: '' }); reload(); });
  const del = (k, id) => confirm('Delete this record?') && act(() => api.delete(`/finance/${k}/${id}`), setM, reload);
  const rowCols = (k) => [{ h: 'Date', r: (r) => r.income_date || r.expense_date }, { h: 'Category', r: (r) => r.category }, { h: 'Amount', r: (r) => money(r.amount) }, { h: 'Description', r: (r) => r.description },
    { h: '', r: (r) => user.role === 'admin' && !r.order_id && !r.purchase_id && <button className="text-red-700" onClick={() => del(k, r.id)}>delete</button> }];
  return (<div className="space-y-4"><Msg m={m} />
    <div className="card flex flex-wrap items-end gap-2"><label className="text-xs">From<input type="date" className="inp" value={f.from} onChange={(e) => setF({ ...f, from: e.target.value })} /></label><label className="text-xs">To<input type="date" className="inp" value={f.to} onChange={(e) => setF({ ...f, to: e.target.value })} /></label>
      <button className="btn-o" onClick={() => download(`/finance/report?period=month&date=${f.to}&format=xlsx`, 'report-month.xlsx')}>Monthly Excel</button><button className="btn-o" onClick={() => download(`/finance/report?period=month&date=${f.to}&format=pdf`, 'report-month.pdf')}>Monthly PDF</button>
      <button className="btn-o" onClick={() => download(`/finance/report?period=year&date=${f.to}&format=xlsx`, 'report-year.xlsx')}>Yearly Excel</button><button className="btn-o" onClick={() => download(`/finance/report?period=year&date=${f.to}&format=pdf`, 'report-year.pdf')}>Yearly PDF</button></div>
    {s && <div className="grid grid-cols-3 gap-3"><Stat l="Revenue" v={money(s.revenue)} /><Stat l="Expenses" v={money(s.expenses)} /><Stat l="Net profit" v={money(s.profit)} c={s.profit < 0 ? 'text-red-700' : 'text-green-800'} /></div>}
    <div className="card flex flex-wrap gap-2"><select className="inp !w-32" value={n.kind} onChange={(e) => setN({ ...n, kind: e.target.value, category: cats?.[e.target.value === 'income' ? 'income' : 'expense'][0] })}><option value="expenses">Expense</option><option value="income">Income</option></select>
      <input type="date" className="inp !w-40" value={n.date} onChange={(e) => setN({ ...n, date: e.target.value })} /><select className="inp !w-48" value={n.category} onChange={(e) => setN({ ...n, category: e.target.value })}>{cats?.[n.kind === 'income' ? 'income' : 'expense'].map((c) => <option key={c}>{c}</option>)}</select>
      <input className="inp !w-28" type="number" min="0" step="0.01" placeholder="Amount" value={n.amount} onChange={(e) => setN({ ...n, amount: e.target.value })} /><input className="inp !w-56" placeholder="Description" value={n.description} onChange={(e) => setN({ ...n, description: e.target.value })} /><button className="btn" disabled={!(+n.amount > 0)} onClick={add}>Add record</button></div>
    <div className="grid gap-4 lg:grid-cols-2"><div><h3 className="mb-2 font-serif text-xl">Income</h3><Table rows={inc} cols={rowCols('income')} /></div><div><h3 className="mb-2 font-serif text-xl">Expenses</h3><Table rows={exp} cols={rowCols('expenses')} /></div></div></div>);
}

function Products() {
  const [rows, reload] = useLoad('/products/admin/all'); const [cats] = useLoad('/categories'); const [ings] = useLoad('/inventory/ingredients'); const [m, setM] = useState(null);
  const [f, setF] = useState({ name: '', category_id: '', base_price: '', description: '' }); const [img, setImg] = useState(null); const [rec, setRec] = useState(null); const [ed, setEd] = useState(null); const [eImg, setEImg] = useState(null);
  const add = () => { const fd = new FormData(); Object.entries(f).forEach(([k, v]) => fd.append(k, v)); if (img) fd.append('image', img); act(() => api.post('/products', fd), setM, () => { setF({ name: '', category_id: '', base_price: '', description: '' }); setImg(null); reload(); }); };
  const save = () => { const fd = new FormData(); ['name', 'category_id', 'base_price'].forEach((k) => fd.append(k, ed[k])); fd.append('description', ed.description || ''); fd.append('is_active', ed.is_active ? 1 : 0); fd.append('is_popular', ed.is_popular ? 1 : 0); if (eImg) fd.append('image', eImg);
    act(() => api.put('/products/' + ed.id, fd), setM, () => { setEd(null); setEImg(null); reload(); }); };
  const del = (id) => confirm('Delete product?') && act(() => api.delete('/products/' + id), setM, reload);
  const openRec = async (p) => setRec({ p, items: (await api.get(`/products/${p.id}/recipe`)).data });
  const E = (k) => (e) => setEd({ ...ed, [k]: e.target.value }); const C = (k) => (e) => setEd({ ...ed, [k]: e.target.checked ? 1 : 0 });
  return (<div className="space-y-4"><Msg m={m} />
    <div className="card space-y-2"><h3 className="font-medium">Add a new product</h3><div className="grid gap-2 sm:grid-cols-5"><input className="inp" placeholder="Name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /><select className="inp" value={f.category_id} onChange={(e) => setF({ ...f, category_id: e.target.value })}><option value="">Category</option>{cats?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
      <input className="inp" type="number" step="0.01" placeholder="Price" value={f.base_price} onChange={(e) => setF({ ...f, base_price: e.target.value })} /><input type="file" accept="image/*" className="text-xs" onChange={(e) => setImg(e.target.files[0])} /><button className="btn" disabled={!f.name || !f.category_id || !(+f.base_price > 0)} onClick={add}>Add product</button></div></div>
    {ed && <div className="card space-y-3 !ring-2 !ring-caramel"><h3 className="font-medium">Edit product: {ed.name}</h3>
      <div className="grid gap-3 sm:grid-cols-[160px_1fr]"><div>{eImg ? <img src={URL.createObjectURL(eImg)} alt="" className="h-32 w-40 rounded-xl object-cover" /> : ed.image_url ? <img src={asset(ed.image_url)} alt="" className="h-32 w-40 rounded-xl object-cover" /> : <div className="grid h-32 w-40 place-items-center rounded-xl bg-beige text-sm text-coffee">No image yet</div>}
        <label className="btn-o mt-2 cursor-pointer !text-xs">Choose new image<input type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={(e) => setEImg(e.target.files[0] || null)} /></label></div>
        <div className="grid gap-2 sm:grid-cols-3"><label className="text-sm">Name<input className="inp" value={ed.name} onChange={E('name')} /></label>
          <label className="text-sm">Category<select className="inp" value={ed.category_id} onChange={E('category_id')}>{cats?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
          <label className="text-sm">Price ($)<input className="inp" type="number" step="0.01" value={ed.base_price} onChange={E('base_price')} /></label>
          <label className="text-sm sm:col-span-3">Description<input className="inp" value={ed.description || ''} onChange={E('description')} /></label>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={!!ed.is_active} onChange={C('is_active')} />Available for sale</label>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={!!ed.is_popular} onChange={C('is_popular')} />Popular (show at top)</label></div></div>
      <div className="flex gap-2"><button className="btn" disabled={!ed.name || !(+ed.base_price > 0)} onClick={save}>Save</button><button className="btn-o" onClick={() => { setEd(null); setEImg(null); }}>Cancel</button></div></div>}
    <Table rows={rows} cols={[{ h: 'Product', r: (p) => <span className="flex items-center gap-2">{p.image_url ? <img src={asset(p.image_url)} alt="" className="h-10 w-10 rounded-lg object-cover" /> : <span className="grid h-10 w-10 place-items-center rounded-lg bg-beige">🍽️</span>}{p.name}</span> }, { h: 'Category', r: (p) => p.category }, { h: 'Price', r: (p) => money(p.base_price) }, { h: 'Active', r: (p) => (p.is_active ? 'Yes' : 'No') },
      { h: '', r: (p) => <span className="flex flex-wrap gap-2"><button className="btn" onClick={() => { setEd({ ...p }); setEImg(null); window.scrollTo({ top: 0, behavior: 'smooth' }); }}>Edit</button><button className="btn-o" onClick={() => openRec(p)}>Recipe</button><button className="text-red-700" onClick={() => del(p.id)}>delete</button></span> }]} />
    {rec && <div className="card space-y-2"><h3 className="font-medium">Recipe for {rec.p.name} (per unit, deducted when order completes)</h3>
      {rec.items.map((r, i) => <div key={i} className="flex items-center gap-2 text-sm">{r.name} <input type="number" className="inp !w-24" value={r.qty_per_unit} onChange={(e) => setRec({ ...rec, items: rec.items.map((x, j) => (j === i ? { ...x, qty_per_unit: +e.target.value } : x)) })} />{r.unit}<button onClick={() => setRec({ ...rec, items: rec.items.filter((_, j) => j !== i) })}>✕</button></div>)}
      <select className="inp !w-56" value="" onChange={(e) => { const g = ings.find((x) => x.id === +e.target.value); if (g && !rec.items.find((x) => x.ingredient_id === g.id)) setRec({ ...rec, items: [...rec.items, { ingredient_id: g.id, name: g.name, unit: g.unit, qty_per_unit: 1 }] }); }}><option value="">+ add ingredient</option>{ings?.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}</select>
      <button className="btn" onClick={() => act(() => api.put(`/products/${rec.p.id}/recipe`, { items: rec.items.filter((x) => x.qty_per_unit > 0).map((x) => ({ ingredient_id: x.ingredient_id, qty_per_unit: x.qty_per_unit })) }), setM, () => setRec(null))}>Save recipe</button></div>}</div>);
}

function Staff() {
  const [rows, reload] = useLoad('/admin/employees'); const [m, setM] = useState(null); const [f, setF] = useState({ name: '', position: 'Barista', salary: '' });
  return (<div className="space-y-4"><Msg m={m} /><div className="card flex flex-wrap gap-2"><input className="inp !w-48" placeholder="Name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /><select className="inp !w-40" value={f.position} onChange={(e) => setF({ ...f, position: e.target.value })}>{['Manager', 'Cashier', 'Barista', 'Chef', 'Waiter', 'Delivery Staff'].map((p) => <option key={p}>{p}</option>)}</select>
    <input className="inp !w-28" type="number" placeholder="Salary" value={f.salary} onChange={(e) => setF({ ...f, salary: e.target.value })} /><button className="btn" disabled={f.name.length < 2 || f.salary === ''} onClick={() => act(() => api.post('/admin/employees', { ...f, salary: +f.salary }), setM, reload)}>Add employee</button></div>
    <Table rows={rows} cols={[{ h: 'Name', r: (e) => e.name }, { h: 'Position', r: (e) => e.position }, { h: 'Salary', r: (e) => money(e.salary) }, { h: 'Present / Absent (month)', r: (e) => `${e.days_present_month} / ${e.days_absent_month}` },
      { h: '', r: (e) => <span className="flex gap-1"><button className="btn-o" onClick={() => act(() => api.post(`/admin/employees/${e.id}/attendance`, { work_date: today(), status: 'present' }), setM, reload)}>Present today</button><button className="btn-o" onClick={() => confirm(`Pay ${money(e.salary)} to ${e.name}?`) && act(() => api.post(`/admin/employees/${e.id}/pay-salary`, { pay_date: today() }), setM)}>Pay salary</button></span> }]} /></div>);
}

function Users() {
  const [rows, reload] = useLoad('/admin/users'); const [logs] = useLoad('/admin/audit-logs'); const [m, setM] = useState(null); const [f, setF] = useState({ name: '', email: '', password: '', role: 'staff' }); const { user } = useApp();
  return (<div className="space-y-4"><Msg m={m} /><div className="card flex flex-wrap gap-2"><input className="inp !w-40" placeholder="Name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /><input className="inp !w-52" placeholder="Email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /><input className="inp !w-40" type="password" placeholder="Password (8+)" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} />
    <select className="inp !w-32" value={f.role} onChange={(e) => setF({ ...f, role: e.target.value })}>{['admin', 'manager', 'staff', 'customer'].map((r) => <option key={r}>{r}</option>)}</select><button className="btn" onClick={() => act(() => api.post('/admin/users', f), setM, reload)}>Create account</button></div>
    <Table rows={rows} cols={[{ h: 'Name', r: (u) => u.name }, { h: 'Email', r: (u) => u.email }, { h: 'Role', r: (u) => <select className="inp !w-28" disabled={u.id === user.id} value={u.role} onChange={(e) => act(() => api.patch('/admin/users/' + u.id, { role: e.target.value }), setM, reload)}>{['admin', 'manager', 'staff', 'customer'].map((r) => <option key={r}>{r}</option>)}</select> },
      { h: 'Active', r: (u) => <button disabled={u.id === user.id} className="btn-o" onClick={() => act(() => api.patch('/admin/users/' + u.id, { active: !u.active }), setM, reload)}>{u.active ? 'Disable' : 'Enable'}</button> }]} />
    <h3 className="font-serif text-xl">Audit log</h3><Table rows={logs} cols={[{ h: 'When', r: (l) => l.created_at }, { h: 'User', r: (l) => l.user_name }, { h: 'Action', r: (l) => `${l.action} ${l.entity || ''} ${l.entity_id || ''}` }, { h: 'Details', r: (l) => <code className="text-xs">{l.details}</code> }]} /></div>);
}

const META = { Orders: ['🧾', 'Orders', 'Customer orders', 'Accept, prepare and complete customer orders. Completing an order deducts stock and records the income.'],
  Overview: ['📊', 'Overview', 'Income & profit', 'Revenue, expenses, profit and charts in one place.'],
  Purchases: ['🛒', 'Buy materials', 'Coffee beans & more', 'Record purchases of coffee beans, milk, cups… Stock goes up and the expense is recorded automatically.'],
  Stock: ['📦', 'Stock', 'Products & ingredients', 'What is left of each product and ingredient. Red ⚠ means running low.'],
  Finance: ['💰', 'Finance', 'Income & expenses', 'Add income or expenses (rent, electricity…) and download Excel/PDF reports.'],
  Products: ['☕', 'Products', 'Menu & recipes', 'Add, edit or remove menu items and set recipes (ingredients per cup).'],
  Employees: ['👥', 'Employees', 'Staff & salary', 'Staff list, attendance and salary payments (recorded as expenses automatically).'],
  'Users & Audit': ['🔐', 'Users', 'Accounts & audit log', 'Create accounts, set roles and review activity history.'] };
export default function Admin() {
  const { user } = useApp(); const mgr = user.role !== 'staff';
  const tabs = [['Orders', Orders], ...(mgr ? [['Overview', Overview], ['Purchases', Purchases]] : []), ['Stock', Stock], ...(mgr ? [['Finance', Finance], ['Products', Products], ['Employees', Staff]] : []), ...(user.role === 'admin' ? [['Users & Audit', Users]] : [])];
  const [t, setT] = useState(mgr ? 'Overview' : 'Orders'); const View = tabs.find((x) => x[0] === t)[1]; const [ic, kh, , hint] = META[t];
  return (<main className="mx-auto flex max-w-7xl flex-col gap-6 px-4 py-6 lg:flex-row">
    <nav className="flex gap-2 overflow-x-auto pb-1 lg:sticky lg:top-20 lg:h-fit lg:w-56 lg:shrink-0 lg:flex-col lg:overflow-visible">
      {tabs.map(([n]) => { const [i, k, e] = META[n]; return <button key={n} onClick={() => setT(n)} className={`flex shrink-0 items-center gap-3 rounded-xl px-4 py-2.5 text-left transition ${t === n ? 'bg-dark text-cream shadow' : 'bg-white text-dark ring-1 ring-beige hover:bg-beige/40'}`}>
        <span className="text-xl">{i}</span><span className="leading-tight"><b className="block">{k}</b><small className={t === n ? 'text-beige' : 'text-coffee'}>{e}</small></span></button>; })}</nav>
    <section className="min-w-0 flex-1 space-y-4"><header className="rounded-2xl bg-white p-4 ring-1 ring-beige/50"><h1 className="font-serif text-2xl">{ic} {kh}</h1><p className="text-coffee">{hint}</p></header><View key={t} /></section></main>);
}
