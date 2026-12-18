import { ButtonLink } from '@/components/ui';

export default function NotFound() {
  return (
    <div className="mx-auto max-w-md py-20 text-center">
      <p className="eyebrow">404</p>
      <h1 className="mt-2 text-2xl font-semibold">Out of orbit</h1>
      <p className="mt-2 text-sm text-fg-muted">This page does not exist.</p>
      <div className="mt-6 flex justify-center gap-2">
        <ButtonLink href="/command">Command Centre</ButtonLink>
        <ButtonLink href="/" variant="ghost">
          Home
        </ButtonLink>
      </div>
    </div>
  );
}
