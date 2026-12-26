import { Link } from 'react-router-dom';
import { EmptyState } from '@/components/ui/EmptyState';

export function NotFoundPage() {
  return (
    <EmptyState
      title="Page not found"
      description="The page you’re looking for doesn’t exist or you don’t have access to it."
      action={<Link to="/" className="link text-sm">Go to dashboard</Link>}
    />
  );
}
