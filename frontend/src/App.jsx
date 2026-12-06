import { Routes, Route, Link, Navigate, NavLink } from 'react-router-dom';
import { useApp } from './context/AppContext.jsx';
import Shop from './pages/Shop.jsx'; import Cart from './pages/Cart.jsx'; import Account from './pages/Account.jsx'; import Admin from './pages/Admin.jsx';

const STAFF = ['staff', 'manager', 'admin'];
function Guard({ roles, children }) { const { user } = useApp(); return user && roles.includes(user.role) ? children : <Navigate to="/account" replace />; }
const link = ({ isActive }) => `rounded-lg px-3 py-1.5 font-medium transition ${isActive ? 'bg-white/15 text-white' : 'text-beige hover:text-white'}`;
export default function App() {
  const { user, count, logout } = useApp();
  return (<>
    <header className="sticky top-0 z-30 bg-dark shadow-md">
      <nav className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2 px-4 py-3">
        <Link to="/" className="flex items-center gap-2 font-serif text-xl text-cream"><img src="/logo-icon.png" alt="Coffee House logo" className="h-11 w-11 rounded-xl bg-white object-contain p-0.5" />Coffee House</Link>
        <div className="flex flex-wrap items-center gap-1 text-sm">
          <NavLink to="/" end className={link}>Menu</NavLink>
          <NavLink to="/cart" className={link}>Cart{count > 0 && <span className="ml-1.5 rounded-full bg-caramel px-2 py-0.5 text-xs font-bold text-dark">{count}</span>}</NavLink>
          {user && STAFF.includes(user.role) && <NavLink to="/admin" className={link}>Dashboard</NavLink>}
          {user ? <><NavLink to="/account" className={link}>👤 {user.name.split(' ')[0]}</NavLink><button onClick={logout} className="px-2 text-beige hover:text-white">Log out</button></>
            : <Link to="/account" className="btn !py-1.5 !text-sm">Log in</Link>}
        </div>
      </nav>
    </header>
    <Routes>
      <Route path="/" element={<Shop />} /><Route path="/cart" element={<Cart />} /><Route path="/account" element={<Account />} />
      {/* The UI guard is only a convenience: every management API route is also protected server-side. */}
      <Route path="/admin" element={<Guard roles={STAFF}><Admin /></Guard>} />
      <Route path="*" element={<Navigate to="/" />} />
    </Routes>
    <footer className="mt-16 bg-dark text-beige"><div className="mx-auto grid max-w-6xl gap-6 px-4 py-10 text-sm sm:grid-cols-3">
      <div><img src="/logo-icon.png" alt="" className="mb-2 h-16 w-16 rounded-xl bg-white object-contain p-1" /><p className="font-serif text-lg text-cream">Coffee House</p><p className="mt-1">Freshly roasted coffee, baked every morning.</p></div>
      <div><p className="font-semibold text-cream">Opening hours</p><p>Every day 7:00 – 21:00</p></div>
      <div><p className="font-semibold text-cream">Contact</p><p>12 Riverside Rd, Phnom Penh<br />+855 12 345 678</p></div></div></footer>
  </>);
}
