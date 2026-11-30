import { useEffect } from 'react';
import PayPage from './pages/Pay';
import { BrowserRouter, Route, Routes, useLocation } from 'react-router-dom';
import Layout from './components/Layout';
import Landing from './pages/Landing';
import { FeedPage } from './pages/UserHome';
import Explore from './pages/Explore';
import { Login, Signup, Forgot, ResetPassword } from './pages/Auth';
import Stays, { StayDetail } from './pages/Stays';
import TaxiPage from './pages/Taxi';
import Adventures from './pages/Adventures';
import Events from './pages/Events';
import Shop from './pages/Shop';
import Inbox, { Chat } from './pages/Inbox';
import History from './pages/History';
import Settings from './pages/Settings';
import BusinessHome, { BusinessEdit, BusinessNew, BusinessOrders } from './pages/Business';
import WeatherPage, { SnowVillage } from './pages/Weather';
import MusicPage from './pages/Music';
import AdminConsole, { AdminModerate, AdminOrders } from './pages/Admin';
import AdminMusicPage from './pages/AdminMusic';
import Snowfall from './components/Snowfall';
import { Empty } from './components/ui';

function ScrollTop() {
  const { pathname } = useLocation();
  useEffect(() => { window.scrollTo(0, 0); }, [pathname]);
  return null;
}

export default function App() {
  return (
    <BrowserRouter>
      <ScrollTop />
      <Snowfall />
      <Routes>
        <Route element={<Layout />}>
          <Route index element={<Landing />} />
          <Route path="feed" element={<FeedPage />} />
          <Route path="explore" element={<Explore />} />
          <Route path="login" element={<Login />} />
          <Route path="signup" element={<Signup />} />
          <Route path="forgot" element={<Forgot />} />
          <Route path="reset" element={<ResetPassword />} />
          <Route path="stays" element={<Stays />} />
          <Route path="stays/:id" element={<StayDetail />} />
          <Route path="taxi" element={<TaxiPage />} />
          <Route path="adventures" element={<Adventures />} />
          <Route path="events" element={<Events />} />
          <Route path="shop" element={<Shop />} />
          <Route path="weather" element={<WeatherPage />} />
          <Route path="weather/:village" element={<SnowVillage />} />
          <Route path="music" element={<MusicPage />} />
          <Route path="pay/:id" element={<PayPage />} />
          <Route path="inbox" element={<Inbox />} />
          <Route path="inbox/:id" element={<Chat />} />
          <Route path="history" element={<History />} />
          <Route path="settings" element={<Settings />} />
          <Route path="business" element={<BusinessHome />} />
          <Route path="business/new" element={<BusinessNew />} />
          <Route path="business/new/:kind" element={<BusinessNew />} />
          <Route path="business/edit/:kind/:id" element={<BusinessEdit />} />
          <Route path="business/orders" element={<BusinessOrders />} />
          <Route path="admin" element={<AdminConsole />} />
          <Route path="admin/orders" element={<AdminOrders />} />
          <Route path="admin/music" element={<AdminMusicPage />} />
          <Route path="admin/moderate" element={<AdminModerate />} />
          <Route path="*" element={<div className="page"><Empty title="Lost on the trail">That page doesn't exist.</Empty></div>} />
        </Route>
      </Routes>
    </BrowserRouter>
  );
}
