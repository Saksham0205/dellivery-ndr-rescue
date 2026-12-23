'use client';
import { type FormEvent, useState } from 'react';
import { api, formValues } from '@/lib/api';
import { useAction } from '@/lib/useAction';
import { Icon } from '../Icon';
import { Story } from './Story';

export function SignIn({ onSignedIn }: { onSignedIn: () => void }) {
  const [showPassword, setShowPassword] = useState(false);
  const { busy, error, run } = useAction();
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const values = formValues(event.currentTarget);
    void run(async () => {
      await api('POST', '/login', values);
      onSignedIn();
    });
  };
  return (
    <section className="login">
      <form id="login-form" onSubmit={submit}>
        <span className="mark"><Icon name="parcel" /></span>
        <h1>Sign in to NDR Rescue</h1>
        <p>Use your desk&apos;s shared login.</p>
        <label>User name <input name="user" autoComplete="username" autoCapitalize="none" required /></label>
        <label htmlFor="password">Password</label>
        <span className="password">
          <input id="password" name="password" type={showPassword ? 'text' : 'password'} autoComplete="current-password" required />
          <button type="button" id="show-password" className="quiet" aria-label={showPassword ? 'Hide password' : 'Show password'} onClick={() => setShowPassword(!showPassword)}>
            {showPassword ? 'Hide' : 'Show'}
          </button>
        </span>
        <p className="error" role="alert">{error}</p>
        <button className="primary" disabled={busy}>Sign in</button>
      </form>
      <Story />
    </section>
  );
}
