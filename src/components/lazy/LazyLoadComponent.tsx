import { Suspense, type ComponentType } from 'react';
import { Skeleton } from '../ui/skeleton';

export function LazyLoadComponent<P extends object>({ component: Component, ...props }: { component: ComponentType<P> } & P) {
  return (
    <Suspense fallback={<Skeleton className="w-full h-screen" />}>
      <Component {...(props as unknown as P)} />
    </Suspense>
  );
}
