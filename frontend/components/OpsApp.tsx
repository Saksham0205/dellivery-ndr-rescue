'use client';
import { useCallback, useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { Console } from './console/Console';
import { SignIn } from './sign-in/SignIn';

/** Shows the console to a signed-in desk member, and the sign-in page to everyone else. */
export function OpsApp() {
  const [session, setSession] = useState<'checking' | 'in' | 'out'>('checking');
  const signedIn = useCallback(() => setSession('in'), []);
  const signedOut = useCallback(() => setSession('out'), []);

  useEffect(() => {
    api('GET', '/ops/brands').then(signedIn, signedOut);
  }, [signedIn, signedOut]);

  if (session === 'checking') return null;
  return session === 'in' ? <Console onSignedOut={signedOut} /> : <SignIn onSignedIn={signedIn} />;
}
