import '@chronicle.app/ui/theme.css';
import { MantineProvider } from '@mantine/core';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Link, Route, Routes } from 'react-router';
import { cssVariablesResolver, theme } from '@chronicle.app/ui/theme';
import { LinkContext, type LinkProps } from '@chronicle.app/ui';
import { KitchenSink } from './KitchenSink.js';
import { Shell } from './Shell.js';
import { ThingPage } from './ThingPage.js';
import { TimelinePage } from './TimelinePage.js';

const queries = new QueryClient({
  defaultOptions: {
    queries: { staleTime: Number.POSITIVE_INFINITY, retry: false, refetchOnWindowFocus: false },
  },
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
