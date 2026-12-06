import { createContext, useContext, useState, useEffect } from 'react';
const Ctx = createContext(null); export const useApp = () => useContext(Ctx);
const load = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
export function AppProvider({ children }) {
  const [user, setUser] = useState(load('user', null)); const [cart, setCart] = useState(load('cart', []));
  useEffect(() => localStorage.setItem('cart', JSON.stringify(cart)), [cart]);
  const login = (token, u) => { localStorage.setItem('token', token); localStorage.setItem('user', JSON.stringify(u)); setUser(u); };
  const logout = () => { localStorage.removeItem('token'); localStorage.removeItem('user'); setUser(null); setCart([]); };
  const key = (i) => `${i.product_id}-${i.size_id || 0}-${i.options || ''}`;
  const addItem = (i) => setCart((c) => { const f = c.find((x) => key(x) === key(i)); return f ? c.map((x) => (x === f ? { ...x, qty: x.qty + i.qty } : x)) : [...c, i]; });
  const setQty = (i, q) => setCart((c) => (q < 1 ? c.filter((x) => key(x) !== key(i)) : c.map((x) => (key(x) === key(i) ? { ...x, qty: q } : x))));
  const subtotal = cart.reduce((s, i) => s + i.price * i.qty, 0);
  return <Ctx.Provider value={{ user, login, logout, cart, addItem, setQty, clearCart: () => setCart([]), subtotal, count: cart.reduce((s, i) => s + i.qty, 0) }}>{children}</Ctx.Provider>;
}
