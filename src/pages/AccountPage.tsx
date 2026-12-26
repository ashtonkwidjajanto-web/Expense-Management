import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth, useCurrentUser } from '@/auth/AuthProvider';
import { updateOwnName } from '@/data/profiles';
import { errorMessage } from '@/lib/errors';
import { supabase } from '@/lib/supabase';
import { fieldErrors, passwordSchema } from '@/lib/validation';
import { Button } from '@/components/ui/Button';
import { Field, Input } from '@/components/ui/Field';
import { PageHeader, Panel, Section } from '@/components/ui/Page';
import { useToast } from '@/components/ui/Toast';

export function AccountPage() {
  const { profile } = useCurrentUser();
  const { refreshProfile, signOut } = useAuth();
  const navigate = useNavigate();
  const toast = useToast();

  const [name, setName] = useState(profile.full_name);
  const [savingName, setSavingName] = useState(false);
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [pwErrors, setPwErrors] = useState<Record<string, string>>({});
  const [savingPw, setSavingPw] = useState(false);

  async function saveName(e: FormEvent) {
    e.preventDefault();
    setSavingName(true);
    try {
      await updateOwnName(profile.id, name);
      await refreshProfile();
      toast.success('Name updated');
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setSavingName(false);
    }
  }

  async function savePassword(e: FormEvent) {
    e.preventDefault();
    const parsed = passwordSchema.safeParse({ password, confirm });
    if (!parsed.success) {
      setPwErrors(fieldErrors(parsed.error));
      return;
    }
    setPwErrors({});
    setSavingPw(true);
    const { error } = await supabase.auth.updateUser({ password });
    setSavingPw(false);
    if (error) {
      toast.error('Your password could not be changed. Try a different password.');
      return;
    }
    setPassword('');
    setConfirm('');
    toast.success('Password changed');
  }

  return (
    <>
      <PageHeader title="Account" />
      <div className="grid max-w-2xl gap-8">
        <Section title="Profile">
          <Panel className="p-4 sm:p-5">
            <form onSubmit={saveName} className="space-y-4">
              <Field label="Name" hint="Shown on your expense reports.">
                {(id, d) => <Input id={id} aria-describedby={d} value={name} maxLength={120} onChange={(e) => setName(e.target.value)} />}
              </Field>
              <dl className="grid grid-cols-2 gap-4 text-sm">
                <div>
                  <dt className="text-ink-faint">Email</dt>
                  <dd>{profile.email}</dd>
                </div>
                <div>
                  <dt className="text-ink-faint">Role</dt>
                  <dd>{profile.role === 'admin' ? 'Administrator' : 'Member'}</dd>
                </div>
              </dl>
              <Button type="submit" variant="primary" loading={savingName} disabled={name.trim() === profile.full_name}>
                Save name
              </Button>
            </form>
          </Panel>
        </Section>

        <Section title="Password">
          <Panel className="p-4 sm:p-5">
            <form onSubmit={savePassword} className="space-y-4" noValidate>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="New password" error={pwErrors.password} hint="At least 8 characters.">
                  {(id, d) => <Input id={id} aria-describedby={d} type="password" autoComplete="new-password" value={password} invalid={pwErrors.password} onChange={(e) => setPassword(e.target.value)} />}
                </Field>
                <Field label="Confirm new password" error={pwErrors.confirm}>
                  {(id, d) => <Input id={id} aria-describedby={d} type="password" autoComplete="new-password" value={confirm} invalid={pwErrors.confirm} onChange={(e) => setConfirm(e.target.value)} />}
                </Field>
              </div>
              <Button type="submit" variant="primary" loading={savingPw} disabled={!password}>
                Change password
              </Button>
            </form>
          </Panel>
        </Section>

        <Section title="Sign out">
          <Panel className="flex items-center justify-between gap-3 p-4 sm:p-5">
            <p className="text-sm text-ink-soft">Sign out of this device.</p>
            <Button
              onClick={async () => {
                await signOut();
                navigate('/login', { replace: true });
              }}
            >
              Sign out
            </Button>
          </Panel>
        </Section>
      </div>
    </>
  );
}
