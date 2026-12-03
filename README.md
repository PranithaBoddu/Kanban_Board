# Real-Time Collaborative Kanban Board (KanbanFlow)

A full-stack collaborative Kanban board built with **React.js**, **Node.js**, **Express.js**, **MongoDB**, and **Socket.IO**. Users can create boards, invite collaborators via expiring email links, organize columns and cards with drag-and-drop, and see updates across connected browsers in real time.

---

## Features

- **Authentication & Security**
  - User registration and login with `bcrypt` password hashing and JWT authentication.
  - Request payload and URL parameter validation with `zod`.
  - Centralized Express error handling and environment variable protection.
- **Board Management & Authorization**
  - Create, view, rename, and delete boards (owner-only updates, deletes, and member management).
  - Board-level access control ensuring only the owner and invited members can view or edit a board's lists and cards.
- **Email Invitations (Nodemailer)**
  - Board owners can send invitation emails containing a unique, 24-hour expiring join link (`/invite/:token`).
  - Tokens are stored as SHA-256 hashes in MongoDB, duplicate active invitations are prevented, and acceptance verifies that the logged-in user's email matches the invited email.
- **Kanban Columns, Cards & Drag-and-Drop**
  - Create, rename, reorder, and delete columns (`List`) and task cards (`Card`) with priority, due dates, descriptions, and assignees.
  - Drag-and-drop cards within a column or across columns with optimistic UI updates and clean server-side position re-indexing.
- **Real-Time Collaboration (Socket.IO)**
  - Authenticated Socket.IO connections with board-room authorization (`board:<boardId>`).
  - Live synchronization for board, list, and card changes plus active collaborator presence indicators.

---

## Tech Stack

- **Frontend:** React, Vite, React Router, Socket.IO Client
- **Backend:** Node.js, Express, MongoDB, Mongoose, Socket.IO, Zod, bcrypt, JSON Web Tokens, Nodemailer
- **Testing:** Node.js test runner (`node --test`), Supertest, MongoDB Memory Server

---

## Project Structure

```text
kanban-board/
├── client/                     # React + Vite frontend
│   ├── src/
│   │   ├── components/         # Column, CardItem, CardModal, BoardMembersModal, Navbar, ProtectedRoute
│   │   ├── context/            # AuthContext, SocketContext
│   │   ├── hooks/              # useAuth, useSocket, useBoardSocket, useCardDragDrop
│   │   ├── pages/              # LoginPage, RegisterPage, DashboardPage, BoardPage, InvitePage
│   │   ├── services/           # REST API client (api.js) and Socket.IO client (socket.js)
│   │   └── utils/              # Card reordering logic (reorderCards.js)
│   ├── tests/                  # Frontend unit tests
│   └── .env.example
├── server/                     # Node.js + Express + Socket.IO backend
│   ├── config/                 # Environment validation (env.js) & MongoDB connection (db.js)
│   ├── controllers/            # authController, boardController, listController, cardController, invitationController
│   ├── middleware/             # authMiddleware, boardAuthMiddleware, validateMiddleware, errorMiddleware
│   ├── models/                 # User, Board, List, Card, Invitation
│   ├── routes/                 # Express routers
│   ├── services/               # Nodemailer email service (emailService.js)
│   ├── sockets/                # Socket.IO auth, board rooms, and presence (socketHandler.js)
│   ├── tests/                  # Backend API & Socket.IO integration tests
│   └── .env.example
└── .gitignore
```

---

## Getting Started Locally

### 1. Prerequisites
- **Node.js** (v20+ recommended) and **npm**
- **MongoDB** (local instance or MongoDB Atlas cluster)
- **SMTP credentials** (e.g., Gmail App Password or Mailtrap) for sending board invitation emails

### 2. Backend Setup (`server/`)
```bash
cd server
npm install
```

Create `server/.env` based on `server/.env.example`:
```env
PORT=5000
NODE_ENV=development
CLIENT_URL=http://localhost:5173
MONGO_URI=your-mongodb-connection-string
JWT_SECRET=your-secret-at-least-32-characters-long
JWT_EXPIRES_IN=7d

SMTP_HOST=smtp.gmail.com
SMTP_PORT=587
SMTP_SECURE=false
SMTP_USER=your-email@gmail.com
SMTP_PASS=your-app-password
SMTP_FROM="KanbanFlow <your-email@gmail.com>"
```

Start the backend server:
```bash
npm run dev
```

### 3. Frontend Setup (`client/`)
Open a new terminal:
```bash
cd client
npm install
```

Create `client/.env` based on `client/.env.example`:
```env
VITE_API_URL=http://localhost:5000
```

Start the frontend dev server:
```bash
npm run dev
```

Then open `http://localhost:5173` in your browser.

---

## Running Tests

### Backend API & Socket.IO Integration Tests
Uses `mongodb-memory-server` so tests run cleanly without modifying your database:
```bash
cd server
npm test
```

### Frontend Unit Tests & Build
```bash
cd client
npm test
npm run build
```
