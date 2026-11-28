import { useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import { LogOut, RefreshCw } from 'lucide-react';
import { fetchSettings } from '../api';
import { firebaseProjectInfo, testConnection } from '../firebaseClient';
import type { SettingsResponse } from '../types';

interface SettingsViewProps {
  firebaseUser: User | null;
  onConnectFirebase: () => Promise<void>;
  onLogout: () => void;
  loggingOut: boolean;
}

function StatusLabel({ ok, yesLabel, noLabel }: { ok: boolean; yesLabel: string; noLabel: string }) {
  return (
    <span className={`text-xs font-semibold ${ok ? 'text-[#2D6A4F]' : 'text-[#9A4212]'}`}>
      {ok ? yesLabel : noLabel}
    </span>
  );
}

export function SettingsView({
  firebaseUser,
  onConnectFirebase,
  onLogout,
  loggingOut,
}: SettingsViewProps) {
  const [data, setData] = useState<SettingsResponse | null>(null);
  const [clientHealth, setClientHealth] = useState<{ reachable: boolean; detail: string } | null>(null);
  const [loading, setLoading] = useState(true);
  const [connecting, setConnecting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const [settingsRes, fsHealth] = await Promise.all([fetchSettings(), testConnection()]);
      setData(settingsRes);
      setClientHealth(fsHealth);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load settings.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, [firebaseUser?.uid]);

  const handleConnect = async () => {
    setConnecting(true);
    setError(null);
    try {
      await onConnectFirebase();
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to connect Google Firebase account.');
    } finally {
      setConnecting(false);
    }
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#1F2421]">Settings</h1>
          <p className="mt-1 text-sm text-[#5C635F]">
            Server-side security, Firebase Firestore, analytics, and SSG deploy hook readiness. Secret values are never displayed.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void load()}
          disabled={loading}
          className="min-h-[38px] px-3.5 py-1.5 rounded-xl border border-[#E6E4DF] bg-white text-xs font-medium text-[#1F2421] hover:bg-[#FAF9F6] inline-flex items-center gap-1.5 self-start sm:self-auto"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
          <span>Refresh status</span>
        </button>
      </div>

      {error && (
        <div role="alert" className="rounded-xl bg-[#FDF2EA] border border-[#D96B27]/30 px-4 py-3 text-sm text-[#9A4212]">
          {error}
        </div>
      )}

      {loading && !data ? (
        <p className="text-sm text-[#5C635F]">Checking server status...</p>
      ) : (
        data && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <section className="bg-white border border-[#E6E4DF] rounded-2xl p-6 space-y-4">
              <h2 className="text-base font-semibold text-[#1F2421]">Admin account &amp; session</h2>
              <dl className="divide-y divide-[#E6E4DF] text-sm">
                <div className="py-3 flex items-center justify-between gap-4">
                  <dt className="text-[#5C635F]">Signed-in account</dt>
                  <dd className="font-mono text-xs font-semibold text-[#1F2421]">
                    {firebaseUser?.email || data.account.username}
                  </dd>
                </div>
                <div className="py-3 flex items-center justify-between gap-4">
                  <dt className="text-[#5C635F]">Fixed blog author</dt>
                  <dd className="font-medium text-[#1F2421]">{data.account.authorIdentity}</dd>
                </div>
                <div className="py-3 flex items-center justify-between gap-4">
                  <dt className="text-[#5C635F]">Authentication source</dt>
                  <dd className="text-xs text-[#1F2421] text-right">{data.account.credentialsSource}</dd>
                </div>
                <div className="py-3 flex items-center justify-between gap-4">
                  <dt className="text-[#5C635F]">Firebase Auth (browser SDK)</dt>
                  <dd className="flex items-center gap-2">
                    <StatusLabel
                      ok={Boolean(firebaseUser)}
                      yesLabel={`Connected (${firebaseUser?.email || 'verified'})`}
                      noLabel="Not connected"
                    />
                    {!firebaseUser && (
                      <button
                        type="button"
                        disabled={connecting}
                        onClick={() => void handleConnect()}
                        className="px-2.5 py-1 rounded-lg bg-[#2D6A4F] text-white text-[11px] font-semibold hover:bg-[#23533D]"
                      >
                        {connecting ? 'Connecting...' : 'Connect'}
                      </button>
                    )}
                  </dd>
                </div>
                <div className="py-3 flex items-center justify-between gap-4">
                  <dt className="text-[#5C635F]">Session expires</dt>
                  <dd className="font-mono text-xs text-[#1F2421]">
                    {new Date(data.session.expiresAt).toLocaleString()}
                  </dd>
                </div>
                <div className="py-3 flex items-center justify-between gap-4">
                  <dt className="text-[#5C635F]">Cookie protection</dt>
                  <dd className="font-mono text-xs text-[#2D6A4F]">{data.session.cookieFlags}</dd>
                </div>
                <div className="py-3 flex items-center justify-between gap-4">
                  <dt className="text-[#5C635F]">Session store</dt>
                  <dd className="font-mono text-xs text-[#1F2421]">{data.session.sessionStoreBackend}</dd>
                </div>
                <div className="py-3 flex items-center justify-between gap-4">
                  <dt className="text-[#5C635F]">Rate limiter backend</dt>
                  <dd className="font-mono text-xs text-[#1F2421]">{data.session.rateLimiterBackend}</dd>
                </div>
              </dl>

              <div className="pt-2">
                <button
                  type="button"
                  onClick={onLogout}
                  disabled={loggingOut}
                  className="min-h-[42px] px-4 py-2 rounded-xl border border-[#D96B27]/35 bg-[#FDF2EA] text-[#9A4212] text-sm font-semibold hover:bg-[#FBE6D6] inline-flex items-center gap-2 transition-colors"
                >
                  <LogOut className="w-4 h-4" aria-hidden="true" />
                  <span>{loggingOut ? 'Signing out...' : 'Sign out and revoke session'}</span>
                </button>
              </div>
            </section>

            <section className="bg-white border border-[#E6E4DF] rounded-2xl p-6 space-y-4">
              <h2 className="text-base font-semibold text-[#1F2421]">Infrastructure &amp; publishing</h2>
              <dl className="divide-y divide-[#E6E4DF] text-sm">
                <div className="py-3 flex items-center justify-between gap-4">
                  <dt className="text-[#5C635F]">Secret admin route</dt>
                  <dd>
                    <StatusLabel
                      ok={data.integrations.adminPathConfigured}
                      yesLabel="Configured (server-side)"
                      noLabel="Missing ADMIN_PATH_TOKEN"
                    />
                  </dd>
                </div>
                <div className="py-3 flex items-center justify-between gap-4">
                  <dt className="text-[#5C635F]">Session signing key</dt>
                  <dd>
                    <StatusLabel
                      ok={data.integrations.sessionSecretConfigured}
                      yesLabel="Configured (SESSION_SECRET)"
                      noLabel="Dev fallback only — set SESSION_SECRET"
                    />
                  </dd>
                </div>
                <div className="py-3 flex items-start justify-between gap-4">
                  <div className="min-w-0">
                    <dt className="text-[#5C635F]">Database (Firebase Firestore)</dt>
                    <p className="text-xs text-[#5C635F] mt-0.5 break-all">
                      Project:{' '}
                      <span className="font-mono text-[#1F2421]">
                        {data.integrations.firebaseProjectId || firebaseProjectInfo.projectId}
                      </span>{' '}
                      · DB:{' '}
                      <span className="font-mono text-[#1F2421]">
                        {data.integrations.firebaseDatabaseId || firebaseProjectInfo.firestoreDatabaseId}
                      </span>
                    </p>
                    <p className="text-xs text-[#5C635F] mt-0.5">
                      {clientHealth?.detail || data.integrations.databaseDetail}
                    </p>
                  </div>
                  <dd className="shrink-0">
                    <StatusLabel
                      ok={data.integrations.databaseConnected && (clientHealth?.reachable ?? true)}
                      yesLabel="Connected"
                      noLabel="Not connected"
                    />
                  </dd>
                </div>
                <div className="py-3 flex items-center justify-between gap-4">
                  <dt className="text-[#5C635F]">Upstash Redis (analytics &amp; rate limit)</dt>
                  <dd>
                    <StatusLabel
                      ok={data.integrations.redisConfigured}
                      yesLabel="Configured"
                      noLabel="Not configured"
                    />
                  </dd>
                </div>
                <div className="py-3 flex items-center justify-between gap-4">
                  <dt className="text-[#5C635F]">Vercel Deploy Hook (SSG rebuilds)</dt>
                  <dd>
                    <StatusLabel
                      ok={data.integrations.deployHookConfigured}
                      yesLabel="Configured"
                      noLabel="Not configured"
                    />
                  </dd>
                </div>
                <div className="py-3 flex items-center justify-between gap-4">
                  <dt className="text-[#5C635F]">Public analytics beacon</dt>
                  <dd>
                    <StatusLabel
                      ok={data.integrations.analyticsClientFlagEnabled}
                      yesLabel="Enabled (VITE_ANALYTICS_ENABLED=true)"
                      noLabel="Disabled (update Privacy Policy before enabling)"
                    />
                  </dd>
                </div>
              </dl>
            </section>
          </div>
        )
      )}
    </div>
  );
}
