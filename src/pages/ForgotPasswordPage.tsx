import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '@/lib/supabase';
import { Button } from '@/components/ui/Button';
import { Field, Input } from '@/components/ui/Field';
import { AuthCard } from './AuthCard';

export function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    // Always show the same message so the form doesn't reveal which emails exist.
    await supabase.auth.resetPasswordForEmail(email.trim(), {
      redirectTo: `${window.location.origin}/reset-password`,
    });
    setSubmitting(false);
    setSent(true);
  }

  return (
    <AuthCard title="Reset your password">
      {sent ? (
        <div className="space-y-4 text-sm text-ink-soft">
          <p>If an account exists for {email}, a reset link is on its way. The link expires after one hour.</p>
          <Link to="/login" className="link">
            Back to sign in
          </Link>
        </div>
      ) : (
        <form onSubmit={onSubmit} className="space-y-4">
          <Field label="Email">
            {(id) => (
              <Input id={id} type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
            )}
          </Field>
          <Button type="submit" variant="primary" className="w-full" loading={submitting} disabled={!email}>
            Send reset link
          </Button>
          <p className="text-center text-sm">
            <Link to="/login" className="link">
              Back to sign in
            </Link>
          </p>
        </form>
      )}
    </AuthCard>
  );
}
