import { PRODUCT } from '@lantern/core/product';
import { buttonClass, Logo, Notice } from '@lantern/ui';
import { redirect } from 'next/navigation';
import { isDemo } from '@/server/config';

const ERRORS: Record<string, string> = {
  state: 'The sign-in took too long or was started in another browser. Try again.', tenant: 'This account belongs to another organisation.',
  role: 'Your account has no Lantern role. Ask an administrator to assign one in Entra ID.', nonce: 'The sign-in could not be verified. Try again.', failed: 'Sign-in failed. Try again, and check the server log if it keeps happening.',
};
export const metadata = { title: 'Sign in' };
export default async function SignIn({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  if (isDemo()) redirect('/');
  const { error } = await searchParams;
  return (
    <main className="grid min-h-dvh place-items-center p-6">
      <div className="w-full max-w-sm">
        <Logo className="size-10" />
        <h1 className="mt-5 text-2xl font-semibold">Sign in to {PRODUCT.name}</h1>
        <p className="mt-2 mb-6 text-ink-2">Use your work account. Your administrator decides which tenants you can see.</p>
        {error && <div className="mb-4"><Notice tone="high">{ERRORS[error] ?? ERRORS.failed}</Notice></div>}
        {/* A plain link: this leaves the application. */}
        <a href={error ? '/api/auth/signin?switch=1' : '/api/auth/signin'} className={buttonClass('primary', 'h-10 w-full')}>{error ? 'Try again or use another account' : 'Continue with Microsoft'}</a>
      </div>
    </main>
  );
}
