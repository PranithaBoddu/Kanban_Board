import { useEffect, useState } from 'react';
import { useSocket } from './useSocket';

/**
 * Joins a board's Socket.IO room, tracks active collaborators,
 * and applies incoming real-time updates to local board state.
 */
export function useBoardSocket({
  boardId,
  setBoard,
  setLists,
  setCards,
  setSelectedCard,
  onBoardDeleted,
}) {
  const { socket, connected } = useSocket();
  const [onlineUsers, setOnlineUsers] = useState([]);

  useEffect(() => {
    if (!socket || !boardId) return undefined;

    function joinRoom() {
      socket.emit('board:join', boardId, () => {});
    }

    function handlePresence(payload) {
      if (payload.boardId === boardId) {
        setOnlineUsers(payload.users || []);
      }
    }

    function handleBoardUpdated({ board }) {
      setBoard(board);
    }

    function handleBoardDeleted(payload) {
      if (payload.boardId === boardId) {
        onBoardDeleted?.();
      }
    }

    function handleListCreated({ list }) {
      setLists((prev) =>
        prev.some((l) => l._id === list._id) ? prev : [...prev, list]
      );
    }

    function handleListUpdated({ list }) {
      setLists((prev) => prev.map((l) => (l._id === list._id ? list : l)));
    }

    function handleListsReordered({ lists }) {
      setLists(lists);
    }

    function handleListDeleted({ listId, lists }) {
      setLists(lists);
      setCards((prev) => prev.filter((c) => c.listId !== listId));
      setSelectedCard((prev) => (prev && prev.listId === listId ? null : prev));
    }

    function handleCardCreated({ card }) {
      setCards((prev) =>
        prev.some((c) => c._id === card._id) ? prev : [...prev, card]
      );
    }

    function handleCardUpdated({ card }) {
      setCards((prev) => prev.map((c) => (c._id === card._id ? card : c)));
      setSelectedCard((prev) => (prev && prev._id === card._id ? card : prev));
    }

    function handleCardMoved({ cards }) {
      setCards(cards);
    }

    function handleCardDeleted({ cardId, cards }) {
      setCards(cards);
      setSelectedCard((prev) => (prev && prev._id === cardId ? null : prev));
    }

    if (socket.connected) {
      joinRoom();
    }

    socket.on('connect', joinRoom);
    socket.on('board:presence', handlePresence);
    socket.on('board:updated', handleBoardUpdated);
    socket.on('board:deleted', handleBoardDeleted);
    socket.on('list:created', handleListCreated);
    socket.on('list:updated', handleListUpdated);
    socket.on('lists:reordered', handleListsReordered);
    socket.on('list:deleted', handleListDeleted);
    socket.on('card:created', handleCardCreated);
    socket.on('card:updated', handleCardUpdated);
    socket.on('card:moved', handleCardMoved);
    socket.on('card:deleted', handleCardDeleted);

    return () => {
      socket.emit('board:leave', boardId, () => {});
      socket.off('connect', joinRoom);
      socket.off('board:presence', handlePresence);
      socket.off('board:updated', handleBoardUpdated);
      socket.off('board:deleted', handleBoardDeleted);
      socket.off('list:created', handleListCreated);
      socket.off('list:updated', handleListUpdated);
      socket.off('lists:reordered', handleListsReordered);
      socket.off('list:deleted', handleListDeleted);
      socket.off('card:created', handleCardCreated);
      socket.off('card:updated', handleCardUpdated);
      socket.off('card:moved', handleCardMoved);
      socket.off('card:deleted', handleCardDeleted);
      setOnlineUsers([]);
    };
  }, [socket, boardId, setBoard, setLists, setCards, setSelectedCard, onBoardDeleted]);

  return {
    connected,
    onlineUsers,
  };
}
