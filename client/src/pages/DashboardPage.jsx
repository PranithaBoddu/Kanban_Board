import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import { boardApi } from '../services/api';

export default function DashboardPage() {
  const { user } = useAuth();
  const [boards, setBoards] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [creating, setCreating] = useState(false);

  const currentUserId = user?.id || user?._id;

  useEffect(() => {
    let active = true;

    async function fetchBoards() {
      try {
        const data = await boardApi.list();
        if (active) {
          setBoards(data.boards);
        }
      } catch (err) {
        if (active) {
          setError(err.message);
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }

    fetchBoards();

    return () => {
      active = false;
    };
  }, []);

  async function handleCreateBoard(event) {
    event.preventDefault();
    if (!title.trim()) return;

    setError('');
    setCreating(true);

    try {
      const data = await boardApi.create({
        title: title.trim(),
        description: description.trim(),
      });
      setBoards((prev) => [data.board, ...prev]);
      setTitle('');
      setDescription('');
    } catch (err) {
      setError(err.message);
    } finally {
      setCreating(false);
    }
  }

  async function handleDeleteBoard(boardId, boardTitle) {
    if (!window.confirm(`Delete "${boardTitle}" and all of its lists and cards?`)) {
      return;
    }

    setError('');
    try {
      await boardApi.remove(boardId);
      setBoards((prev) => prev.filter((b) => b._id !== boardId));
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <main className="page-container">
      <section className="dashboard-header">
        <div>
          <h1>Your Boards</h1>
          <p className="muted-text">Create a board or open a shared workspace.</p>
        </div>
      </section>

      {error && <div className="alert-error">{error}</div>}

      <section className="create-board-panel">
        <h2>Create New Board</h2>
        <form onSubmit={handleCreateBoard} className="create-board-form">
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Board title (e.g., Sprint 4 Roadmap)"
            maxLength={100}
            required
          />
          <input
            type="text"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Optional short description"
            maxLength={500}
          />
          <button type="submit" className="btn btn-primary" disabled={creating}>
            {creating ? 'Creating...' : 'Create Board'}
          </button>
        </form>
      </section>

      {loading ? (
        <div className="page-loading">Loading boards...</div>
      ) : boards.length === 0 ? (
        <div className="empty-state">
          <p>You don&apos;t have any boards yet. Create your first board above!</p>
        </div>
      ) : (
        <section className="boards-grid">
          {boards.map((board) => {
            const ownerId = board.ownerId?._id || board.ownerId;
            const isOwner = ownerId === currentUserId;

            return (
              <article key={board._id} className="board-tile">
                <div className="board-tile-header">
                  <Link to={`/boards/${board._id}`} className="board-tile-title">
                    {board.title}
                  </Link>
                  <span className={`badge ${isOwner ? 'badge-owner' : 'badge-member'}`}>
                    {isOwner ? 'Owner' : 'Member'}
                  </span>
                </div>

                {board.description && (
                  <p className="board-tile-desc">{board.description}</p>
                )}

                <div className="board-tile-footer">
                  <span className="muted-text">
                    {board.members?.length || 1} member{(board.members?.length || 1) === 1 ? '' : 's'}
                  </span>
                  <div className="board-tile-actions">
                    <Link to={`/boards/${board._id}`} className="btn btn-secondary btn-sm">
                      Open
                    </Link>
                    {isOwner && (
                      <button
                        type="button"
                        className="btn btn-danger btn-sm"
                        onClick={() => handleDeleteBoard(board._id, board.title)}
                      >
                        Delete
                      </button>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </section>
      )}
    </main>
  );
}
