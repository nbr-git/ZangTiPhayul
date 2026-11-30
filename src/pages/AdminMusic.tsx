import { Link } from 'react-router-dom';
import { RequireView } from '../components/Layout';
import { MusicLibrary } from '../components/AdminMusic';

export default function AdminMusicPage() {
  return <RequireView views={['admin']}><Inner /></RequireView>;
}

function Inner() {
  return (
    <div className="page admin-music" data-testid="admin-music-page">
      <div className="section-head"><h1 className="page-title">Music</h1><Link to="/music">Open Valley Radio</Link></div>
      <p className="muted">Link the admin Google Drive, then upload tracks. They stream in Valley Radio for every visitor, with no ads. Only admins can see this section.</p>
      <div className="admin-radio-grid"><MusicLibrary /></div>
    </div>
  );
}
