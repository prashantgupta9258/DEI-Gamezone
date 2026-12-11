import { useEffect, useState, type FormEvent } from 'react';
import { Eye, EyeOff, Lock, X } from 'lucide-react';
import {
  getAdminStatus,
  loginAdmin,
  setupAdminPassword,
  type AdminStatus,
} from '../lib/gameApi';

interface AdminLoginModalProps {
  open: boolean;
  onClose: () => void;
  onAuthenticated: (token: string) => void;
}

export function AdminLoginModal({ open, onClose, onAuthenticated }: AdminLoginModalProps) {
  const [status, setStatus] = useState<AdminStatus | null>(null);
  const [loading, setLoading] = useState(false);
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setPassword('');
    setConfirmPassword('');
    setShowPassword(false);
    setLoading(true);
    getAdminStatus(null)
      .then((res) => setStatus(res))
      .catch(() => setError('Could not connect to admin authentication service.'))
      .finally(() => setLoading(false));
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const isSetup = status?.mode === 'setup';

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    if (isSetup) {
      if (password.trim().length < 6) {
        setError('Password must be at least 6 characters.');
        return;
      }
      if (password !== confirmPassword) {
        setError('Passwords do not match.');
        return;
      }
      setSubmitting(true);
      try {
        const session = await setupAdminPassword(password.trim());
        setPassword('');
        setConfirmPassword('');
        onAuthenticated(session.token);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Setup failed.');
      } finally {
        setSubmitting(false);
      }
      return;
    }

    if (!password.trim()) {
      setError('Enter the admin dashboard password.');
      return;
    }

    setSubmitting(true);
    try {
      const session = await loginAdmin(password.trim());
      setPassword('');
      onAuthenticated(session.token);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Incorrect admin password.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="DEI Gamezone Admin Login"
      className="fixed inset-0 z-50 bg-black/85 flex items-center justify-center p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-md bg-[#0D0D10] border border-[#27272A] rounded-2xl overflow-hidden">
        <div className="flex items-center justify-between gap-4 px-6 py-4 border-b border-[#1F1F25]">
          <div>
            <h2 className="font-display text-lg font-semibold text-white">
              {isSetup ? 'Setup Admin Password' : 'DEI Gamezone Admin'}
            </h2>
            <p className="text-xs text-[#A1A1AA] mt-0.5">
              Single-admin data management console
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close login modal"
            className="w-9 h-9 rounded-lg bg-[#16161B] hover:bg-[#222228] border border-[#27272A] text-[#D4D4D8] hover:text-white flex items-center justify-center transition-colors cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6">
          {loading ? (
            <div className="py-10 flex flex-col items-center justify-center gap-3">
              <div className="w-7 h-7 rounded-full border-2 border-[#27272A] border-t-[#E11D48] animate-spin" />
              <p className="text-xs text-[#A1A1AA]">Connecting...</p>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              {error && (
                <div
                  role="alert"
                  className="text-xs text-[#FDA4AF] bg-[#4C0519]/50 border border-[#881337] rounded-lg px-4 py-3"
                >
                  {error}
                </div>
              )}

              {isSetup && (
                <p className="text-xs text-[#A1A1AA] leading-relaxed bg-[#141418] border border-[#222228] rounded-lg p-3.5">
                  Create your admin password below, or configure{' '}
                  <span className="font-mono text-[#E4E4E7]">ADMIN_DASHBOARD_PASSWORD</span> in
                  environment secrets.
                </p>
              )}

              <div>
                <label
                  htmlFor="admin-login-password"
                  className="block text-sm font-medium text-[#E4E4E7] mb-1.5"
                >
                  {isSetup ? 'Create Password' : 'Admin Password'}
                </label>
                <div className="relative">
                  <Lock
                    className="w-4 h-4 text-[#71717A] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                    aria-hidden="true"
                  />
                  <input
                    id="admin-login-password"
                    type={showPassword ? 'text' : 'password'}
                    required
                    autoFocus
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter admin password"
                    className="w-full pl-10 pr-10 py-2.5 text-sm text-white placeholder-[#71717A] bg-[#141418] border border-[#27272A] focus:border-[#E11D48] focus:outline-none rounded-lg transition-colors"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((s) => !s)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 text-[#71717A] hover:text-white cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              {isSetup && (
                <div>
                  <label
                    htmlFor="admin-login-confirm"
                    className="block text-sm font-medium text-[#E4E4E7] mb-1.5"
                  >
                    Confirm Password
                  </label>
                  <input
                    id="admin-login-confirm"
                    type={showPassword ? 'text' : 'password'}
                    required
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Re-enter admin password"
                    className="w-full px-3.5 py-2.5 text-sm text-white placeholder-[#71717A] bg-[#141418] border border-[#27272A] focus:border-[#E11D48] focus:outline-none rounded-lg transition-colors"
                  />
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full px-5 py-2.5 text-sm font-medium text-white bg-[#E11D48] hover:bg-[#F43F5E] rounded-lg transition-colors duration-150 cursor-pointer disabled:opacity-50 whitespace-nowrap"
              >
                {submitting
                  ? 'Verifying...'
                  : isSetup
                    ? 'Set Password & Enter Console'
                    : 'Open Admin Console'}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
