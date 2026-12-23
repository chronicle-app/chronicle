import { Button, Menu, SegmentedControl, useMantineColorScheme } from '@mantine/core';
import { currentTheme, setTheme, THEMES } from '@chronicle.app/design/themes.js';
import { useState } from 'react';
import { NavLink, Outlet } from 'react-router';
import { LOOKS, setLook, useLook } from '@chronicle.app/ui/theme';
import { useStatus } from './data.js';

export function Shell() {
  const { data } = useStatus();
  return (
    <div className="shell">
      <nav className="shell-bar">
        <span className="shell-name">Chronicle</span>
        <NavLink to="/" end className="shell-link">
          Timeline
        </NavLink>
        <NavLink to="/kitchen-sink" className="shell-link">
          Kitchen sink
        </NavLink>
        <div className="shell-end">
          {data && (
            <span className="shell-store note">
              {data.store}, {data.actions.toLocaleString()} actions
            </span>
          )}
          <ThemeMenu />
        </div>
      </nav>
      <main className="shell-main">
        <Outlet />
      </main>
    </div>
  );
}

function ThemeMenu() {
  const { colorScheme, setColorScheme } = useMantineColorScheme();
  const look = useLook();
  const [theme, setCurrent] = useState(currentTheme);
  return (
    <Menu position="bottom-end" closeOnItemClick={false}>
      <Menu.Target>
        <Button>Theme</Button>
      </Menu.Target>
      <Menu.Dropdown>
        <SegmentedControl
          fullWidth
          value={colorScheme}
          onChange={to => setColorScheme(to as typeof colorScheme)}
          data={[
            { value: 'light', label: 'Light' },
            { value: 'dark', label: 'Dark' },
            { value: 'auto', label: 'Auto' },
          ]}
        />
        <Menu.Label>Theme</Menu.Label>
        {LOOKS.map(({ id, label }) => (
          <Menu.Item
            key={id}
            aria-current={id === look || undefined}
            rightSection={id === look && '✓'}
            onClick={() => setLook(id)}
          >
            {label}
          </Menu.Item>
        ))}
        {look === 'paper' && <Menu.Label>Paper's dark colour</Menu.Label>}
        {look === 'paper' &&
          THEMES.map(({ id, label }) => (
            <Menu.Item
              key={id}
              aria-current={id === theme || undefined}
              rightSection={id === theme && '✓'}
              onClick={() => {
                setTheme(id);
                setCurrent(id);
              }}
            >
              {label}
            </Menu.Item>
          ))}
      </Menu.Dropdown>
    </Menu>
  );
}
