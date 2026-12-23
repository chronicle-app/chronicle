import { Alert, Skeleton } from '@mantine/core';
import type { UseQueryResult } from '@tanstack/react-query';
import type { ReactNode } from 'react';

/** What a query found, or that it's on its way, or why it failed. */
export function Asked<T>({
  query,
  children,
}: {
  query: UseQueryResult<T>;
  children: (data: T) => ReactNode;
}) {
  if (query.error) return <Alert title="That didn't work">{query.error.message}</Alert>;
  if (query.data === undefined) return <Skeleton height="var(--space-xl)" />;
  return children(query.data);
}
