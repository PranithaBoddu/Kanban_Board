import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import { invitationApi } from '../services/api';

export default function InvitePage() {
  const { token } = useParams();
  const navigate = useNavigate();
  const { user, loading: authLoading, logout } = useAuth();

  const [invitation, setInvitation] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [accepting, setAccepting] = useState(false);

  useEffect(() => {
    let active = true;

    async function loadInvitation() {
      try {
        const data = await invitationApi.getByToken(token);
        if (active) {
          setInvitation(data.invitation);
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

    loadInvitation();

    return () => {
      active = false;
    };
  }, [token]);

  async function handleAccept() {
    setError('');
    setAccepting(true);

    try {
      const data = await invitationApi.accept(token);
      navigate(`/boards/${data.boardId}`, { replace: true });
    } catch (err) {
      setError(err.message);
      setAccepting(false);
    }
  }

  if (loading || authLoading) {
    return <div className="page-loading">Checking your board invitation...</div>;
  }

  if (!invitation) {
    return (
      <main className="auth-container">
        <div className="auth-card">
          <h1>Invitation Unavailable</h1>
          <div className="alert-error">{error || 'This invitation link is not valid.'}</div>
          <Link to="/boards" className="btn btn-secondary">
            Go to Boards
          </Link>
        </div>
      </main>
    );
  }

  const emailMatches =
    user && user.email.toLowerCase() === invitation.invitedEmail.toLowerCase();

  const encodedRedirect = encodeURIComponent(`/invite/${token}`);
  const encodedEmail = encodeURIComponent(invitation.invitedEmail);

  return (
    <main className="auth-container">
      <div className="auth-card">
        <h1>Board Invitation</h1>
        <p className="muted-text">
          <strong>{invitation.inviterName}</strong> invited{' '}
          <strong>{invitation.invitedEmail}</strong> to collaborate on{' '}
          <strong>&ldquo;{invitation.boardTitle}&rdquo;</strong>.
        </p>

        {error && <div className="alert-error">{error}</div>}

        {!user && (
          <div className="invite-actions-stack">
            <p className="muted-text">
              Log in or create an account using <strong>{invitation.invitedEmail}</strong> to accept this invitation.
            </p>
            <div className="invite-btn-row">
              <Link
                to={`/login?redirect=${encodedRedirect}&email=${encodedEmail}`}
                className="btn btn-primary"
              >
                Log in to Accept
              </Link>
              <Link
                to={`/register?redirect=${encodedRedirect}&email=${encodedEmail}`}
                className="btn btn-secondary"
              >
                Create Account
              </Link>
            </div>
          </div>
        )}

        {user && !emailMatches && (
          <div className="invite-actions-stack">
            <div className="alert-error">
              You are currently signed in as <strong>{user.email}</strong>, but this invitation was sent to{' '}
              <strong>{invitation.invitedEmail}</strong>.
            </div>
            <button type="button" className="btn btn-secondary" onClick={logout}>
              Log out and switch account
            </button>
          </div>
        )}

        {user && emailMatches && (
          <div className="invite-actions-stack">
            <p className="muted-text">
              Signed in as <strong>{user.email}</strong>.
            </p>
            <button
              type="button"
              className="btn btn-primary"
              onClick={handleAccept}
              disabled={accepting}
            >
              {accepting ? 'Joining board...' : 'Accept Invitation'}
            </button>
          </div>
        )}
      </div>
    </main>
  );
}
