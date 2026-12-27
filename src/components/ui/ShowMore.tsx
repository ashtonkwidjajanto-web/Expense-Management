import { Button } from './Button';

export function ShowMore({ shown, hidden, onClick }: { shown: number; hidden: number; onClick: () => void }) {
  if (hidden === 0) return null;
  return (
    <div className="mt-3 flex items-center justify-center gap-3 text-sm text-ink-soft">
      Showing {shown.toLocaleString()} of {(shown + hidden).toLocaleString()}
      <Button size="sm" onClick={onClick}>Show more</Button>
    </div>
  );
}
