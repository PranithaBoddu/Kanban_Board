import { getSocketId } from './socket';

const API_URL = (import.meta.env.VITE_API_URL || 'http://localhost:5000')
  .trim()
  .replace(/\/+$/, '');
const TOKEN_STORAGE_KEY = 'kanban_token';

export function getStoredToken() {
  return localStorage.getItem(TOKEN_STORAGE_KEY);
}

export function setStoredToken(token) {
  if (token) {
    localStorage.setItem(TOKEN_STORAGE_KEY, token);
  } else {
    localStorage.removeItem(TOKEN_STORAGE_KEY);
  }
}

/**
 * Sends a JSON HTTP request to the backend API and throws readable error messages.
 */
async function apiRequest(path, options = {}) {
  const token = getStoredToken();
  const headers = {
    'Content-Type': 'application/json',
    ...options.headers,
  };

  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const socketId = getSocketId();
  if (socketId) {
    headers['x-socket-id'] = socketId;
  }

  let response;
  try {
    response = await fetch(`${API_URL}${path}`, {
      ...options,
      headers,
    });
  } catch {
    throw new Error(
      'Unable to reach the server. If the free backend was sleeping, wait 30-60 seconds and try again.'
    );
  }

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    const fieldMessage = Array.isArray(data.errors) && data.errors.length > 0
      ? data.errors.map((err) => err.message).join('. ')
      : '';
    const message = fieldMessage || data.message || 'Request failed';
    const error = new Error(message);
    error.status = response.status;
    throw error;
  }

  return data;
}

export function checkApiHealth() {
  return apiRequest('/api/health');
}

export const authApi = {
  register(payload) {
    return apiRequest('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },
  login(payload) {
    return apiRequest('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },
  getMe() {
    return apiRequest('/api/auth/me');
  },
};

export const boardApi = {
  list() {
    return apiRequest('/api/boards');
  },
  create(payload) {
    return apiRequest('/api/boards', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },
  getById(boardId) {
    return apiRequest(`/api/boards/${boardId}`);
  },
  update(boardId, payload) {
    return apiRequest(`/api/boards/${boardId}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  },
  remove(boardId) {
    return apiRequest(`/api/boards/${boardId}`, {
      method: 'DELETE',
    });
  },
  addMember(boardId, email) {
    return apiRequest(`/api/boards/${boardId}/members`, {
      method: 'POST',
      body: JSON.stringify({ email }),
    });
  },
  removeMember(boardId, memberId) {
    return apiRequest(`/api/boards/${boardId}/members/${memberId}`, {
      method: 'DELETE',
    });
  },
};

export const listApi = {
  list(boardId) {
    return apiRequest(`/api/boards/${boardId}/lists`);
  },
  create(boardId, payload) {
    return apiRequest(`/api/boards/${boardId}/lists`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },
  update(boardId, listId, payload) {
    return apiRequest(`/api/boards/${boardId}/lists/${listId}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  },
  remove(boardId, listId) {
    return apiRequest(`/api/boards/${boardId}/lists/${listId}`, {
      method: 'DELETE',
    });
  },
};

export const cardApi = {
  list(boardId) {
    return apiRequest(`/api/boards/${boardId}/cards`);
  },
  create(boardId, payload) {
    return apiRequest(`/api/boards/${boardId}/cards`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },
  update(boardId, cardId, payload) {
    return apiRequest(`/api/boards/${boardId}/cards/${cardId}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  },
  move(boardId, cardId, payload) {
    return apiRequest(`/api/boards/${boardId}/cards/${cardId}/move`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  },
  remove(boardId, cardId) {
    return apiRequest(`/api/boards/${boardId}/cards/${cardId}`, {
      method: 'DELETE',
    });
  },
};

export const invitationApi = {
  listByBoard(boardId) {
    return apiRequest(`/api/boards/${boardId}/invitations`);
  },
  send(boardId, email) {
    return apiRequest(`/api/boards/${boardId}/invitations`, {
      method: 'POST',
      body: JSON.stringify({ email }),
    });
  },
  revoke(boardId, invitationId) {
    return apiRequest(`/api/boards/${boardId}/invitations/${invitationId}`, {
      method: 'DELETE',
    });
  },
  getByToken(token) {
    return apiRequest(`/api/invitations/${token}`);
  },
  accept(token) {
    return apiRequest(`/api/invitations/${token}/accept`, {
      method: 'POST',
    });
  },
};
