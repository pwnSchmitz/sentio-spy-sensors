import { NavLink, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { alertsApi } from '../api/alerts';
import { useAuth } from '../auth/AuthContext';
import { useTheme } from '../theme/ThemeContext';
import Logo from './Logo';
import { BellIcon, DashboardIcon, MoonIcon, SunIcon, TerminalIcon } from './icons';

export default function Header() {
  const { user, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const navigate = useNavigate();

  const { data: alerts = [] } = useQuery({
    queryKey: ['alerts'],
    queryFn: alertsApi.list,
    refetchInterval: 10_000,
  });
  const activeAlerts = alerts.filter((a) => !a.acknowledged).length;

  return (
    <header className="header">
      <div className="brand">
        <Logo size={30} />
        <span className="brand-name">Sentio</span>
        <span className="brand-tag">IoT Monitor</span>
      </div>
      <nav className="nav">
        <NavLink to="/dashboard">
          <DashboardIcon size={15} /> Дашборд
        </NavLink>
        <NavLink to="/console">
          <TerminalIcon size={15} /> Консоль
        </NavLink>
        <NavLink to="/sensors">Датчики</NavLink>
        <NavLink to="/rules">Правила</NavLink>
        <NavLink to="/alerts">
          <BellIcon size={15} /> Оповещения
          {activeAlerts > 0 && <span className="nav-badge">{activeAlerts}</span>}
        </NavLink>
      </nav>
      <div className="user">
        <span className="muted small hint">Ctrl+K — поиск</span>
        <button
          className="icon-button theme-toggle"
          onClick={toggleTheme}
          title={theme === 'dark' ? 'Светлая тема' : 'Тёмная тема'}
        >
          {theme === 'dark' ? <SunIcon size={16} /> : <MoonIcon size={16} />}
        </button>
        <span>
          {user?.email} <span className="role">{user?.role}</span>
        </span>
        <button
          className="danger"
          onClick={() => {
            logout();
            navigate('/login');
          }}
        >
          Выйти
        </button>
      </div>
    </header>
  );
}
