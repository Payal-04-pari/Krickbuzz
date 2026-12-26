import { useEffect, useState } from 'react';
import { AuthProvider } from './context/AuthContext';
import { Navbar, type PageRoute } from './components/Navbar';
import { HomePage } from './pages/HomePage';
import { MatchCentrePage } from './pages/MatchCentrePage';
import { AuthPage } from './pages/AuthPage';
import { AdminPage } from './pages/AdminPage';

function getRouteFromPath(): PageRoute {
  switch (window.location.pathname) {
    case '/home':
      return 'home';
    case '/login':
    case '/auth':
      return 'auth';
    case '/admin':
      return 'admin';
    default:
      return 'match';
  }
}

function routePath(route: PageRoute): string {
  return route === 'auth' ? '/login' : `/${route}`;
}

function Shell() {
  const [route, setRoute] = useState<PageRoute>(getRouteFromPath);
  const [matchId, setMatchId] = useState('demo');

  useEffect(() => {
    const handlePopState = () => setRoute(getRouteFromPath());
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  const navigate = (nextRoute: PageRoute) => {
    const nextPath = routePath(nextRoute);
    if (window.location.pathname !== nextPath) {
      window.history.pushState(null, '', nextPath);
    }
    setRoute(nextRoute);
  };

  return (
    <div className="app-shell">
      <Navbar route={route} onNavigate={navigate} />
      <main className="main-content">
        {route === 'home' && (
          <HomePage
            onOpenMatch={(id) => {
              setMatchId(id);
              navigate('match');
            }}
          />
        )}
        {route === 'match' && (
          <MatchCentrePage
            matchId={matchId}
            onGoLogin={() => navigate('auth')}
          />
        )}
        {route === 'auth' && <AuthPage onSuccess={() => navigate('match')} />}
        {route === 'admin' && <AdminPage />}
      </main>
      <footer className="footer">
        Krikbuzz Live · Frontend-only interactive cricket demo
      </footer>
    </div>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <Shell />
    </AuthProvider>
  );
}
