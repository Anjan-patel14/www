import { Component, useCallback, useEffect, useState, type ReactNode } from 'react';
import type { User } from 'firebase/auth';
import { fetchSession, loginAdminWithFirebase, logoutAdmin, setUnauthorizedHandler } from './api';
import { AdminGateScreen } from './components/AdminGateScreen';
import { AdminLayout } from './components/AdminLayout';
import {
  signInWithGoogleForAdmin,
  signOutFirebaseAdmin,
  subscribeFirebaseAuth,
} from './firebaseClient';
import type { AdminNavSection, DateRangeFilter, SessionState } from './types';
import { AnalyticsView } from './views/AnalyticsView';
import { BlogManagerView } from './views/BlogManagerView';
import { OverviewView } from './views/OverviewView';
import { PagesView } from './views/PagesView';
import { SettingsView } from './views/SettingsView';
import { ToolsView } from './views/ToolsView';

class AdminErrorBoundary extends Component<
  { children: ReactNode },
  { hasError: boolean; message: string }
> {
  constructor(props: { children: ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error) {
    return { hasError: true, message: error?.message || 'Unexpected admin workspace error.' };
  }

  render() {
    if (this.state.hasError) {
      return (
        <main className="min-h-screen bg-[#FAF9F6] text-[#1F2421] flex items-center justify-center px-4">
          <div className="max-w-lg w-full bg-white border border-[#E6E4DF] rounded-2xl p-6 space-y-3">
            <h1 className="text-lg font-semibold text-[#9A4212]">Workspace error encountered</h1>
            <p className="text-xs font-mono text-[#5C635F] break-all bg-[#FAF9F6] p-3 rounded-xl border border-[#E6E4DF]">
              {this.state.message}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="min-h-[38px] px-4 py-2 rounded-xl bg-[#2D6A4F] text-white text-xs font-semibold hover:bg-[#23533D]"
            >
              Reload dashboard
            </button>
          </div>
        </main>
      );
    }
    return this.props.children;
  }
}

function createDefaultRange(): DateRangeFilter {
  const to = new Date().toISOString().slice(0, 10);
  const fromDate = new Date(Date.now() - 29 * 86_400_000).toISOString().slice(0, 10);
  return { range: '30d', from: fromDate, to };
}

export function AdminApp() {
  const [session, setSession] = useState<SessionState | null>(null);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [bootLoading, setBootLoading] = useState(true);
  const [activeSection, setActiveSection] = useState<AdminNavSection>('overview');
  const [rangeFilter, setRangeFilter] = useState<DateRangeFilter>(createDefaultRange);
  const [loggingOut, setLoggingOut] = useState(false);

  const refreshSession = useCallback(async () => {
    try {
      const next = await fetchSession();
      setSession(next);
    } catch {
      setSession({
        authenticated: false,
        csrfToken: null,
        authConfigured: false,
        firebaseAuthConfigured: false,
        passwordAuthConfigured: false,
      });
    } finally {
      setBootLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshSession();
  }, [refreshSession]);

  useEffect(() => {
    return subscribeFirebaseAuth((user) => {
      setFirebaseUser(user);
    });
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(() => {
      setSession((prev) => ({
        authenticated: false,
        csrfToken: null,
        authConfigured: prev?.authConfigured ?? true,
        firebaseAuthConfigured: prev?.firebaseAuthConfigured ?? true,
        passwordAuthConfigured: prev?.passwordAuthConfigured ?? false,
      }));
      void refreshSession();
    });
    return () => setUnauthorizedHandler(null);
  }, [refreshSession]);

  const handleLogout = async () => {
    setLoggingOut(true);
    try {
      await Promise.allSettled([logoutAdmin(), signOutFirebaseAdmin()]);
    } finally {
      setLoggingOut(false);
      setActiveSection('overview');
      await refreshSession();
    }
  };

  const handleConnectFirebase = async () => {
    const { idToken } = await signInWithGoogleForAdmin();
    try {
      await loginAdminWithFirebase(idToken);
      await refreshSession();
    } catch (err) {
      await signOutFirebaseAdmin().catch(() => undefined);
      throw err;
    }
  };

  if (bootLoading) {
    return (
      <main className="min-h-screen bg-[#FAF9F6] text-[#5C635F] flex items-center justify-center">
        <p className="text-sm">Loading workspace...</p>
      </main>
    );
  }

  if (!session?.authenticated) {
    return (
      <AdminErrorBoundary>
        <AdminGateScreen
          authConfigured={Boolean(session?.authConfigured)}
          firebaseAuthConfigured={Boolean(session?.firebaseAuthConfigured)}
          passwordAuthConfigured={Boolean(session?.passwordAuthConfigured)}
          sessionSecretConfigured={session?.sessionSecretConfigured ?? true}
          onAuthenticated={(authenticatedSession) => {
            setSession(authenticatedSession);
            setActiveSection('overview');
          }}
        />
      </AdminErrorBoundary>
    );
  }

  return (
    <AdminErrorBoundary>
      <AdminLayout
        activeSection={activeSection}
        onSelectSection={setActiveSection}
        username={firebaseUser?.email || session.username || 'admin'}
        onLogout={() => void handleLogout()}
        loggingOut={loggingOut}
      >
        {activeSection === 'overview' && (
          <OverviewView
            rangeFilter={rangeFilter}
            onChangeRange={setRangeFilter}
            onNavigate={setActiveSection}
            firebaseUser={firebaseUser}
          />
        )}
        {activeSection === 'analytics' && (
          <AnalyticsView
            rangeFilter={rangeFilter}
            onChangeRange={setRangeFilter}
            firebaseUser={firebaseUser}
          />
        )}
        {activeSection === 'pages' && (
          <PagesView
            rangeFilter={rangeFilter}
            onChangeRange={setRangeFilter}
            firebaseUser={firebaseUser}
          />
        )}
        {activeSection === 'tools' && (
          <ToolsView
            rangeFilter={rangeFilter}
            onChangeRange={setRangeFilter}
            firebaseUser={firebaseUser}
          />
        )}
        {activeSection === 'blog' && (
          <BlogManagerView
            firebaseUser={firebaseUser}
            onConnectFirebase={handleConnectFirebase}
          />
        )}
        {activeSection === 'settings' && (
          <SettingsView
            firebaseUser={firebaseUser}
            onConnectFirebase={handleConnectFirebase}
            onLogout={() => void handleLogout()}
            loggingOut={loggingOut}
          />
        )}
      </AdminLayout>
    </AdminErrorBoundary>
  );
}
