import { MantineProvider } from '@mantine/core';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Link, Route, Routes } from 'react-router';
import { cssVariablesResolver, theme } from '../theme/theme.ts';
import { LinkContext, type LinkProps } from '../ui/index.ts';
import { KitchenSink } from './KitchenSink.tsx';
import { Shell } from './Shell.tsx';
import { ThingPage } from './ThingPage.tsx';
import { TimelinePage } from './TimelinePage.tsx';

const queries = new QueryClient({
  defaultOptions: { queries: { staleTime: Infinity, retry: false, refetchOnWindowFocus: false } },
});
const ThingLink = ({ id, ...rest }: LinkProps) => (
  <Link to={`/things/${encodeURIComponent(id)}`} {...rest} />
);

createRoot(document.getElementById('root')!).render(
  <MantineProvider
    theme={theme}
    cssVariablesResolver={cssVariablesResolver}
    defaultColorScheme="auto"
  >
    <QueryClientProvider client={queries}>
      <LinkContext value={ThingLink}>
        <BrowserRouter>
          <Routes>
            <Route element={<Shell />}>
              <Route index element={<TimelinePage />} />
              <Route path="things/:id" element={<ThingPage />} />
              <Route path="kitchen-sink" element={<KitchenSink />} />
              <Route path="*" element={<p className="page">There's no page at this address.</p>} />
            </Route>
          </Routes>
        </BrowserRouter>
      </LinkContext>
    </QueryClientProvider>
  </MantineProvider>
);
