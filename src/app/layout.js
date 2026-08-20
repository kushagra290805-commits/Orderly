'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useState, useEffect, createContext, useContext } from 'react';
import './globals.css';

const AuthContext = createContext(null);

export function useAuth() {
  return useContext(AuthContext);
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const router = useRouter();

  useEffect(() => {
    async function fetchUser() {
      try {
        const res = await fetch('/api/auth/me');
        if (res.ok) {
          const data = await res.json();
          setUser(data.user);
        } else {
          setUser(null);
        }
      } catch {
        setUser(null);
      } finally {
        setLoading(false);
      }
    }
    fetchUser();
  }, []);

  async function logout() {
    await fetch('/api/auth/logout', { method: 'POST' });
    setUser(null);
    router.push('/login');
  }

  if (loading) {
    return (
      <div className="loading">
        <div className="spinner" />
      </div>
    );
  }

  return (
    <AuthContext.Provider value={{ user, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

const NAV_ITEMS = [
  { href: '/', label: 'Dashboard', icon: '📊' },
  { href: '/orders', label: 'Orders', icon: '📦' },
  { href: '/connect-email', label: 'Connect Email', icon: '✉️', primary: true },
  { href: '/upload-receipt', label: 'Upload Receipt', icon: '📷', primary: true },
  { href: '/analytics', label: 'Analytics', icon: '📈' },
  { href: '/add-order', label: 'Add Manually', icon: '✏️', secondary: true },
];

function Sidebar({ isOpen, onClose }) {
  const pathname = usePathname();

  return (
    <>
      {isOpen && <div className="sidebarOverlay" onClick={onClose} />}
      <aside className={`sidebar ${isOpen ? 'sidebarOpen' : ''}`}>
        <div className="sidebarHeader">
          <Link href="/" className="sidebarLogo">
            <span className="sidebarLogoIcon">🛒</span>
            <span className="sidebarLogoText">Orderly</span>
          </Link>
          <button className="sidebarClose" onClick={onClose}>✕</button>
        </div>

        <nav className="sidebarNav">
          {NAV_ITEMS.map((item) => {
            const isActive = pathname === item.href ||
              (item.href !== '/' && pathname.startsWith(item.href));

            if (item.secondary) {
              return (
                <div key={item.href} className="sidebarSecondary">
                  <div className="sidebarDivider" />
                  <Link
                    href={item.href}
                    className={`sidebarLink sidebarLinkSecondary ${isActive ? 'sidebarLinkActive' : ''}`}
                    onClick={onClose}
                  >
                    <span className="sidebarLinkIcon">{item.icon}</span>
                    <span>{item.label}</span>
                  </Link>
                </div>
              );
            }

            return (
              <Link
                key={item.href}
                href={item.href}
                className={`sidebarLink ${item.primary ? 'sidebarLinkPrimary' : ''} ${isActive ? 'sidebarLinkActive' : ''}`}
                onClick={onClose}
              >
                <span className="sidebarLinkIcon">{item.icon}</span>
                <span>{item.label}</span>
                {item.primary && <span className="sidebarLinkBadge">Auto</span>}
              </Link>
            );
          })}
        </nav>
      </aside>
    </>
  );
}

export default function RootLayout({ children }) {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const pathname = usePathname();
  const isAuthPage = pathname === '/login' || pathname === '/register';

  if (isAuthPage) {
    return (
      <html lang="en">
        <body>
          <div className="bg" aria-hidden="true" />
          {children}
        </body>
      </html>
    );
  }

  return (
    <html lang="en">
      <body>
        <div className="bg" aria-hidden="true" />
        <AuthProvider>
          <Sidebar isOpen={sidebarOpen} onClose={() => setSidebarOpen(false)} />
          <div className="mainContent">
            <header className="mainHeader">
              <button className="menuToggle" onClick={() => setSidebarOpen(true)}>
                ☰
              </button>
              <div className="mainHeaderTitle">
                <h1 className="mainHeaderBrand">
                  🛒 Orderly
                </h1>
              </div>
              <div className="mainHeaderActions">
                <UserMenu />
              </div>
            </header>
            <main className="mainBody">
              {children}
            </main>
          </div>
        </AuthProvider>
        <style jsx global>{`
          /* Layout styles */
          .mainContent {
            margin-left: var(--sidebar-width);
            min-height: 100vh;
            transition: margin-left var(--transition-normal);
          }

          .mainHeader {
            display: flex;
            align-items: center;
            justify-content: space-between;
            height: var(--header-height);
            padding: 0 var(--space-lg);
            background: var(--glass-bg-strong);
            border-bottom: 1px solid var(--glass-border);
            backdrop-filter: blur(var(--glass-blur)) saturate(150%);
            -webkit-backdrop-filter: blur(var(--glass-blur)) saturate(150%);
            position: sticky;
            top: 0;
            z-index: 50;
          }

          .mainHeaderTitle {
            position: absolute;
            left: 50%;
            transform: translateX(-50%);
          }

          .mainHeaderBrand {
            font-size: 1.125rem;
            font-weight: 700;
            color: var(--color-primary);
          }

          .mainHeaderActions {
            display: flex;
            align-items: center;
            gap: var(--space-sm);
          }

          .mainBody {
            padding: var(--space-lg);
            max-width: var(--max-width);
            margin: 0 auto;
          }

          .menuToggle {
            display: none;
            background: none;
            border: none;
            font-size: 1.5rem;
            cursor: pointer;
            padding: var(--space-sm);
            color: var(--color-text);
          }

          /* Sidebar styles */
          .sidebarOverlay {
            display: none;
            position: fixed;
            inset: 0;
            background: rgba(0, 0, 0, 0.5);
            z-index: 99;
          }

          .sidebar {
            position: fixed;
            left: 0;
            top: 0;
            bottom: 0;
            width: var(--sidebar-width);
            background: var(--glass-bg-strong);
            border-right: 1px solid var(--glass-border);
            backdrop-filter: blur(var(--glass-blur)) saturate(150%);
            -webkit-backdrop-filter: blur(var(--glass-blur)) saturate(150%);
            z-index: 100;
            display: flex;
            flex-direction: column;
            overflow-y: auto;
          }

          .sidebarHeader {
            display: flex;
            align-items: center;
            justify-content: space-between;
            padding: var(--space-lg);
            border-bottom: 1px solid var(--color-border-light);
          }

          .sidebarLogo {
            display: flex;
            align-items: center;
            gap: var(--space-sm);
            text-decoration: none;
            color: var(--color-text);
          }

          .sidebarLogo:hover {
            text-decoration: none;
          }

          .sidebarLogoIcon {
            font-size: 1.5rem;
          }

          .sidebarLogoText {
            font-size: 1.25rem;
            font-weight: 700;
            color: var(--color-primary);
          }

          .sidebarClose {
            display: none;
            background: none;
            border: none;
            font-size: 1.25rem;
            cursor: pointer;
            color: var(--color-text-muted);
            padding: var(--space-xs);
          }

          .sidebarNav {
            flex: 1;
            padding: var(--space-sm);
            display: flex;
            flex-direction: column;
          }

          .sidebarLink {
            display: flex;
            align-items: center;
            gap: var(--space-sm);
            padding: 10px var(--space-md);
            border-radius: var(--radius-md);
            color: var(--color-text-secondary);
            font-weight: 500;
            font-size: 0.9375rem;
            transition: all var(--transition-fast);
            text-decoration: none;
            position: relative;
          }

          .sidebarLink:hover {
            background: var(--color-surface-hover);
            color: var(--color-text);
            text-decoration: none;
          }

          .sidebarLinkActive {
            background: var(--color-primary-light);
            color: var(--color-primary);
            font-weight: 600;
          }

          .sidebarLinkPrimary {
            border: 1px solid var(--glass-border);
            background: linear-gradient(135deg, rgba(139, 92, 246, 0.28), rgba(99, 102, 241, 0.28));
            margin-top: var(--space-xs);
            color: #e9d5ff;
          }

          .sidebarLinkPrimary:hover {
            background: linear-gradient(135deg, rgba(139, 92, 246, 0.42), rgba(99, 102, 241, 0.42));
          }

          .sidebarLinkSecondary {
            font-size: 0.8125rem;
            color: var(--color-text-muted);
          }

          .sidebarLinkBadge {
            font-size: 0.6875rem;
            padding: 2px 6px;
            border-radius: var(--radius-full);
            background: linear-gradient(135deg, #8b5cf6, #6366f1);
            color: var(--color-text-inverse);
            font-weight: 700;
            margin-left: auto;
          }

          .sidebarLinkIcon {
            font-size: 1.125rem;
            width: 24px;
            text-align: center;
            flex-shrink: 0;
          }

          .sidebarDivider {
            height: 1px;
            background: var(--color-border-light);
            margin: var(--space-sm) var(--space-md);
          }

          .sidebarSecondary {
            margin-top: auto;
          }

          /* User menu */
          .userMenu {
            display: flex;
            align-items: center;
            gap: var(--space-sm);
          }

          .userName {
            font-size: 0.875rem;
            font-weight: 500;
            color: var(--color-text);
          }

          /* Responsive */
          @media (max-width: 768px) {
            .mainContent {
              margin-left: 0;
            }

            .menuToggle {
              display: block;
            }

            .mainHeaderTitle {
              display: none;
            }

            .sidebar {
              transform: translateX(-100%);
              transition: transform var(--transition-normal);
            }

            .sidebarOpen {
              transform: translateX(0);
            }

            .sidebarOverlay {
              display: block;
            }

            .sidebarClose {
              display: block;
            }
          }
        `}</style>
      </body>
    </html>
  );
}

function UserMenu() {
  const { user, logout } = useAuth();
  const [menuOpen, setMenuOpen] = useState(false);

  if (!user) {
    return (
      <Link href="/login" className="btn btnPrimary btnSm">Login</Link>
    );
  }

  return (
    <div className="userMenu">
      <span className="userName">{user.name}</span>
      <div style={{ position: 'relative' }}>
        <button
          className="btn btnGhost btnSm"
          onClick={() => setMenuOpen(!menuOpen)}
        >
          ▾
        </button>
        {menuOpen && (
          <div className="userDropdown">
            <button className="userDropdownItem" onClick={logout}>
              Logout
            </button>
          </div>
        )}
        <style jsx>{`
          .userDropdown {
            position: absolute;
            right: 0;
            top: 100%;
            background: var(--glass-bg-strong);
            border: 1px solid var(--glass-border);
            border-radius: var(--radius-md);
            box-shadow: var(--shadow-lg);
            backdrop-filter: blur(var(--glass-blur)) saturate(150%);
            -webkit-backdrop-filter: blur(var(--glass-blur)) saturate(150%);
            z-index: 200;
            min-width: 150px;
            margin-top: 4px;
            overflow: hidden;
            animation: fadeInUp 0.2s ease both;
          }
          .userDropdownItem {
            display: block;
            width: 100%;
            padding: 10px 16px;
            background: none;
            border: none;
            text-align: left;
            cursor: pointer;
            font-size: 0.875rem;
            color: var(--color-danger);
          }
          .userDropdownItem:hover {
            background: var(--color-danger-light);
          }
        `}</style>
      </div>
    </div>
  );
}
