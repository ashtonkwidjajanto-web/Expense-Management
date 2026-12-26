import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '@/auth/AuthProvider';
import { supabase } from '@/lib/supabase';
import { fieldErrors, passwordSchema } from '@/lib/validation';
import { Button } from '@/components/ui/Button';
import { Field, Input } from '@/components/ui/Field';
import { ErrorState } from '@/components/ui/EmptyState';
import { FullPageSpinner } from '@/components/ui/Spinner';
import { useToast } from '@/components/ui/Toast';
import { AuthCard } from './AuthCard';

/** Used for both password-reset links and invitation links. */
export function ResetPasswordPage() {
  const { session, loading } = useAuth();
  const navigate = useNavigate();
  const toast = useToast();
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [waited, setWaited] = useState(false);

  // Give the auth client a moment to read the token from the link.
  useEffect(() => {
    const t = setTimeout(() => setWaited(true), 1500);
    return () => clearTimeout(t);
  }, []);

  if (loading || (!session && !waited)) return <FullPageSpinner />;

  if (!session) {
    return (
      <AuthCard title="This link has expired">
        <p className="text-sm text-ink-soft">Request a new password reset link, or ask your administrator to resend your invitation.</p>
        <Link to="/forgot-password" className="link mt-4 inline-block text-sm">
          Request a new link
        </Link>
      </AuthCard>
    );
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setFormError(null);
    const parsed = passwordSchema.safeParse({ password, confirm });
    if (!parsed.success) {
      setErrors(fieldErrors(parsed.error));
      return;
    }
    setErrors({});
    setSubmitting(true);
    const { error } = await supabase.auth.updateUser({ password });
    setSubmitting(false);
    if (error) {
      setFormError(error.message.includes('different') ? 'Choose a password you haven’t used before.' : 'Your password could not be saved. Try again.');
      return;
    }
    toast.success('Password saved');
    navigate('/', { replace: true });
  }

  return (
    <AuthCard title="Set your password" subtitle={session.user.email ?? undefined}>
      <form onSubmit={onSubmit} className="space-y-4" noValidate>
        {formError && <ErrorState message={formError} />}
        <Field label="New password" error={errors.password} hint="At least 8 characters.">
          {(id, d) => (
            <Input id={id} aria-describedby={d} type="password" autoComplete="new-password" value={password} invalid={errors.password} onChange={(e) => setPassword(e.target.value)} />
          )}
        </Field>
        <Field label="Confirm password" error={errors.confirm}>
          {(id, d) => (
            <Input id={id} aria-describedby={d} type="password" autoComplete="new-password" value={confirm} invalid={errors.confirm} onChange={(e) => setConfirm(e.target.value)} />
          )}
        </Field>
        <Button type="submit" variant="primary" className="w-full" loading={submitting}>
          Save password
        </Button>
      </form>
    </AuthCard>
  );
}
