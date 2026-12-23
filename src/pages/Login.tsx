import { useState, useEffect } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { AlertTriangle, ArrowLeft } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { StarIcon } from './admin/ui';
import { input, labelText, btnPrimary, btnSecondary, btnLink } from './admin/styles';

const Login = () => {
  const { loginWithGoogle, loginWithEmail, logout, user, isSiteAdmin, loading, authError, clearError } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const navigate = useNavigate();

  useEffect(() => {
    if (user && isSiteAdmin) {
      navigate('/admin');
    }
  }, [user, isSiteAdmin, navigate]);

  // Signed in, but not with the site admin account: the database rules would refuse
  // every save, so don't open the editor. (Only a UX check; the rules enforce it.)
  const signedInNotAdmin = !loading && !!user && !isSiteAdmin;

  const handleGoogle = async () => {
    clearError();
    setIsSubmitting(true);
    await loginWithGoogle();
    setIsSubmitting(false);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    clearError();
    setIsSubmitting(true);
    try {
      await loginWithEmail(email, password);
    } catch {
      // authError already holds the message
    }
    setIsSubmitting(false);
  };

  return (
    <div className="min-h-screen bg-night text-ink font-grotesk antialiased flex items-center justify-center px-5 py-10">
      <main className="w-full max-w-[400px]">
        <StarIcon className="w-8 h-8 text-ink mb-6" />
        <h1 className="text-[34px] font-medium leading-tight tracking-[-0.035em]">Site admin</h1>
        <p className="mt-2 text-[16px] text-soft">Sign in to edit the site.</p>

        {signedInNotAdmin && (
          <div role="alert" className="mt-6 rounded-lg border border-[#C9A452] bg-panel px-4 py-3 text-[15px] leading-snug text-[#E9D29A]">
            <p className="font-medium">Not an admin account</p>
            <p className="mt-1">You're signed in as {user?.email || 'an unknown account'}, which can't edit this site.{user?.email && !user?.emailVerified ? ' (This email address is not verified.)' : ''}</p>
            <button type="button" onClick={logout} className={`${btnLink} min-h-0 mt-1 text-[#E9D29A]`}>Sign out</button>
          </div>
        )}

        {authError && (
          <div role="alert" className="mt-6 flex items-start gap-3 rounded-lg border border-[#D07070] bg-panel px-4 py-3 text-[15px] leading-snug text-[#F0B4B4]">
            <AlertTriangle className="w-5 h-5 shrink-0 mt-px" aria-hidden="true" />
            <p>{authError}</p>
          </div>
        )}

        <button type="button" onClick={handleGoogle} disabled={isSubmitting} className={`${btnPrimary} w-full mt-8`}>
          Sign in with Google
        </button>

        <div className="flex items-center gap-3 my-6 text-[14px] text-muted">
          <div className="flex-1 h-px bg-line" /> or <div className="flex-1 h-px bg-line" />
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <label className="block space-y-1.5">
            <span className={labelText}>Email</span>
            <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} className={input}
              placeholder="you@example.com" autoComplete="email" required />
          </label>
          <label className="block space-y-1.5">
            <span className={labelText}>Password</span>
            <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} className={input}
              autoComplete="current-password" required />
          </label>
          <button type="submit" disabled={isSubmitting} className={`${btnSecondary} w-full`}>
            {isSubmitting ? 'Signing in…' : 'Sign in with email'}
          </button>
        </form>

        <Link to="/" onClick={clearError} className={`${btnLink} mt-8 text-soft`}>
          <ArrowLeft className="w-4 h-4" aria-hidden="true" /> Back to the site
        </Link>
      </main>
    </div>
  );
};

export default Login;
