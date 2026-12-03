import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import { useBoardSocket } from '../hooks/useBoardSocket';
import { useCardDragDrop } from '../hooks/useCardDragDrop';
import { applyOptimisticCardMove } from '../utils/reorderCards';
import { boardApi, cardApi, listApi } from '../services/api';
import Column from '../components/Column';
import CardModal from '../components/CardModal';
import BoardMembersModal from '../components/BoardMembersModal';

export default function BoardPage() {
  const { boardId } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();

  const [board, setBoard] = useState(null);
  const [lists, setLists] = useState([]);
  const [cards, setCards] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [newListTitle, setNewListTitle] = useState('');
  const [creatingList, setCreatingList] = useState(false);

  const [selectedCard, setSelectedCard] = useState(null);
  const [showMembers, setShowMembers] = useState(false);

  const currentUserId = user?.id || user?._id;
  const ownerId = board?.ownerId?._id || board?.ownerId;
  const isOwner = ownerId === currentUserId;

  const handleBoardDeletedRemotely = useCallback(() => {
    navigate('/boards', { replace: true });
  }, [navigate]);

  const { connected, onlineUsers } = useBoardSocket({
    boardId,
    setBoard,
    setLists,
    setCards,
    setSelectedCard,
    onBoardDeleted: handleBoardDeletedRemotely,
  });

  useEffect(() => {
    let active = true;

    async function fetchBoardData() {
      try {
        const [boardRes, listsRes, cardsRes] = await Promise.all([
          boardApi.getById(boardId),
          listApi.list(boardId),
          cardApi.list(boardId),
        ]);
        if (active) {
          setBoard(boardRes.board);
          setLists(listsRes.lists);
          setCards(cardsRes.cards);
          setError('');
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

    fetchBoardData();

    return () => {
      active = false;
    };
  }, [boardId]);

  async function handleCreateList(event) {
    event.preventDefault();
    if (!newListTitle.trim()) return;

    setError('');
    setCreatingList(true);
    try {
      const data = await listApi.create(boardId, { title: newListTitle.trim() });
      setLists((prev) => [...prev, data.list]);
      setNewListTitle('');
    } catch (err) {
      setError(err.message);
    } finally {
      setCreatingList(false);
    }
  }

  async function handleRenameList(listId, title) {
    setError('');
    try {
      const data = await listApi.update(boardId, listId, { title });
      setLists((prev) =>
        prev.map((l) => (l._id === listId ? data.list : l))
      );
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleMoveList(listId, position) {
    setError('');
    try {
      await listApi.update(boardId, listId, { position });
      const listsRes = await listApi.list(boardId);
      setLists(listsRes.lists);
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleDeleteList(listId, listTitle) {
    if (!window.confirm(`Delete column "${listTitle}" and all cards inside it?`)) {
      return;
    }

    setError('');
    try {
      await listApi.remove(boardId, listId);
      const [listsRes, cardsRes] = await Promise.all([
        listApi.list(boardId),
        cardApi.list(boardId),
      ]);
      setLists(listsRes.lists);
      setCards(cardsRes.cards);
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleCreateCard(listId, title) {
    setError('');
    try {
      const data = await cardApi.create(boardId, { listId, title });
      setCards((prev) => [...prev, data.card]);
    } catch (err) {
      setError(err.message);
      throw err;
    }
  }

  async function handleSaveCard(cardId, payload) {
    setError('');
    try {
      const data = await cardApi.update(boardId, cardId, payload);
      setCards((prev) =>
        prev.map((c) => (c._id === cardId ? data.card : c))
      );
    } catch (err) {
      setError(err.message);
      throw err;
    }
  }

  async function handleMoveCard(cardId, targetListId, targetPosition) {
    setError('');
    const previousCards = cards;
    setCards((prev) =>
      applyOptimisticCardMove(prev, cardId, targetListId, targetPosition)
    );

    try {
      await cardApi.move(boardId, cardId, { targetListId, targetPosition });
    } catch (err) {
      setCards(previousCards);
      setError(err.message);
    }
  }

  const dragDrop = useCardDragDrop({
    cards,
    onMoveCard: handleMoveCard,
  });

  async function handleDeleteCard(cardId) {
    if (!window.confirm('Delete this card?')) return;

    setError('');
    try {
      await cardApi.remove(boardId, cardId);
      setCards((prev) => prev.filter((c) => c._id !== cardId));
      setSelectedCard(null);
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleRemoveMember(memberId) {
    setError('');
    try {
      const data = await boardApi.removeMember(boardId, memberId);
      setBoard(data.board);
    } catch (err) {
      setError(err.message);
    }
  }

  if (loading) {
    return <div className="page-loading">Loading board...</div>;
  }

  if (!board) {
    return (
      <main className="page-container">
        <div className="alert-error">{error || 'Board not found'}</div>
        <Link to="/boards" className="btn btn-secondary">
          &larr; Back to Boards
        </Link>
      </main>
    );
  }

  return (
    <main className="board-page">
      <div className="board-toolbar">
        <div className="board-toolbar-left">
          <Link to="/boards" className="btn btn-secondary btn-sm">
            &larr; Boards
          </Link>
          <div>
            <h1 className="board-title">{board.title}</h1>
            {board.description && <p className="board-subtitle">{board.description}</p>}
          </div>
        </div>

        <div className="board-toolbar-right">
          <span className={`live-pill ${connected ? 'live-online' : 'live-offline'}`}>
            <span className="live-dot" />
            {connected ? 'Live' : 'Connecting'}
          </span>

          {onlineUsers.length > 0 && (
            <div className="presence-list" title="Active collaborators on this board">
              {onlineUsers.map((onlineUser) => (
                <span key={onlineUser.id} className="presence-pill" title={onlineUser.email}>
                  {onlineUser.name}
                </span>
              ))}
            </div>
          )}

          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => setShowMembers(true)}
          >
            Members ({board.members?.length || 1})
          </button>
        </div>
      </div>

      {error && <div className="alert-error board-error">{error}</div>}

      <div className="kanban-columns-scroll">
        {lists.map((list, idx) => {
          const listCards = cards
            .filter((card) => card.listId === list._id)
            .sort((a, b) => a.position - b.position);

          return (
            <Column
              key={list._id}
              list={list}
              cards={listCards}
              index={idx}
              totalLists={lists.length}
              dragDrop={dragDrop}
              onRenameList={handleRenameList}
              onMoveList={handleMoveList}
              onDeleteList={handleDeleteList}
              onCreateCard={handleCreateCard}
              onSelectCard={setSelectedCard}
            />
          );
        })}

        <form onSubmit={handleCreateList} className="add-list-card">
          <input
            type="text"
            value={newListTitle}
            onChange={(e) => setNewListTitle(e.target.value)}
            placeholder="+ Add another column"
            maxLength={100}
            required
          />
          <button type="submit" className="btn btn-primary btn-sm" disabled={creatingList}>
            {creatingList ? 'Adding...' : 'Add Column'}
          </button>
        </form>
      </div>

      {selectedCard && (
        <CardModal
          card={selectedCard}
          lists={lists}
          members={board.members || []}
          onClose={() => setSelectedCard(null)}
          onSave={handleSaveCard}
          onMove={handleMoveCard}
          onDelete={handleDeleteCard}
        />
      )}

      {showMembers && (
        <BoardMembersModal
          board={board}
          isOwner={isOwner}
          onClose={() => setShowMembers(false)}
          onRemoveMember={handleRemoveMember}
        />
      )}
    </main>
  );
}
