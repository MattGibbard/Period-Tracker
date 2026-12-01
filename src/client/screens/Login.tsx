import { useState } from 'preact/hooks';
import { IconDrop } from '../icons';
import { signIn } from '../store';

const MESSAGES = {
  wrong: 'That passphrase didn’t match. Try again.',
  locked: 'Too many tries. Wait 15 minutes and try again.',
  'not-configured': 'Bloom has no passphrase yet. Add BLOOM_PASSPHRASE in Cloudflare first.',
  offline: 'You’re offline. Connect to sign in.',
} as const;

export function Login({ notConfigured }: { notConfigured: boolean }) {
  const [pass, setPass] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>(notConfigured ? MESSAGES['not-configured'] : '');

  const submit = async (ev: Event) => {
    ev.preventDefault();
    if (!pass) return;
    setBusy(true);
    setError('');
    const r = await signIn(pass);
    setBusy(false);
    if (r !== 'ok') setError(MESSAGES[r]);
  };

  return (
    <form class="login" onSubmit={submit}>
      <div class="logo" style={{ color: '#FFFFFF' }}><IconDrop size={36} /></div>
      <div>
        <h1 class="h1">Welcome to Bloom</h1>
        <p class="muted" style={{ marginTop: '6px', fontSize: '15px', lineHeight: 1.45 }}>Enter your passphrase. You’ll stay signed in on this device.</p>
      </div>
      <section class="card">
        <label for="pass" class="label">Passphrase</label>
        <input id="pass" class="field" type="password" autocomplete="current-password" value={pass} autofocus
          onInput={ev => setPass((ev.target as HTMLInputElement).value)} />
        {error && <p class="error" role="alert" style={{ marginTop: '10px' }}>{error}</p>}
      </section>
      <button class="btn-primary" type="submit" disabled={busy || !pass}>{busy ? 'Checking…' : 'Unlock'}</button>
    </form>
  );
}
