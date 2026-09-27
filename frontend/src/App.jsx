import { useEffect, useState } from 'react';
import SideNav from './components/SideNav';
import ProfilePage from './components/ProfilePage';
import Home from './pages/Home';
import Cards from './pages/Cards';
import Login from './pages/Login';
import SignUp from './pages/SignUp';

function App() {
  const [page, setPage] = useState('home');
  const [isLoggedIn, setIsLoggedIn] = useState(false);
  const [darkMode, setDarkMode] = useState(() => {
    if (typeof window === 'undefined') return false;
    const stored = window.localStorage.getItem('groupites-theme');
    if (stored) return stored === 'dark';
    return window.matchMedia('(prefers-color-scheme: dark)').matches;
  });

  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
    window.localStorage.setItem('groupites-theme', darkMode ? 'dark' : 'light');
  }, [darkMode]);

  const handleLoginSuccess = () => {
    setIsLoggedIn(true);
    setPage('profile');
  };

  const handleLogout = () => {
    setIsLoggedIn(false);
  };

  const renderPage = () => {
    switch (page) {
      case 'cards':
        return <Cards />;
      case 'login':
        return <Login onLoginSuccess={handleLoginSuccess} />;
      case 'signup':
        return <SignUp onSignUpSuccess={() => setPage('login')} />;
      case 'profile':
        return <ProfilePage />;
      default:
        return <Home />;
    }
  };

  return (
    <div className="flex min-h-screen bg-gray-50 dark:bg-gray-950">
      <SideNav
        page={page}
        setPage={setPage}
        isLoggedIn={isLoggedIn}
        onLogout={handleLogout}
        darkMode={darkMode}
        setDarkMode={setDarkMode}
      />
      <main className="flex-1">{renderPage()}</main>
    </div>
  );
}

export default App;
