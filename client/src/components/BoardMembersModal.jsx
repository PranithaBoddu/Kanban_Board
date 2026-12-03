import { useEffect, useState } from 'react';
import { invitationApi } from '../services/api';

export default function BoardMembersModal({
  board,
  isOwner,
  onClose,
  onRemoveMember,
}) {
  const [email, setEmail] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [successMessage, setSuccessMessage] = useState('');
  const [pendingInvitations, setPendingInvitations] = useState([]);

  const ownerId = board.ownerId?._id || board.ownerId;

  useEffect(() => {
    if (!isOwner) return undefined;

    let active = true;

    async function fetchPendingInvitations() {
      try {
        const data = await invitationApi.listByBoard(board._id);
        if (active) {
          setPendingInvitations(data.invitations || []);
        }
      } catch {
        // Non-blocking: modal still shows current members
      }
    }

    fetchPendingInvitations();

    return () => {
      active = false;
    };
  }, [board._id, isOwner]);

  async function handleInvite(event) {
    event.preventDefault();
    if (!email.trim()) return;

    setError('');
    setSuccessMessage('');
    setSubmitting(true);

    try {
      const data = await invitationApi.send(board._id, email.trim());
      setPendingInvitations((prev) => [data.invitation, ...prev]);
      setSuccessMessage(data.message || `Invitation email sent to ${email.trim()}`);
      setEmail('');
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleRevoke(invitationId) {
    setError('');
    setSuccessMessage('');
    try {
      await invitationApi.revoke(board._id, invitationId);
      setPendingInvitations((prev) => prev.filter((inv) => inv._id !== invitationId));
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2>Board Members</h2>
          <button type="button" className="icon-btn" onClick={onClose}>
            &times;
          </button>
        </div>

        {error && <div className="alert-error">{error}</div>}
        {successMessage && <div className="alert-success">{successMessage}</div>}

        {isOwner && (
          <form onSubmit={handleInvite} className="invite-form">
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="Enter email address to send invite link..."
              required
            />
            <button type="submit" className="btn btn-primary btn-sm" disabled={submitting}>
              {submitting ? 'Sending...' : 'Invite'}
            </button>
          </form>
        )}

        <ul className="members-list">
          {board.members?.map((member) => {
            const memberIsOwner = member._id === ownerId;

            return (
              <li key={member._id} className="member-row">
                <div>
                  <strong>{member.name}</strong>
                  <span className="muted-text"> ({member.email})</span>
                </div>
                <div className="member-row-actions">
                  {memberIsOwner ? (
                    <span className="badge badge-owner">Owner</span>
                  ) : (
                    isOwner && (
                      <button
                        type="button"
                        className="btn btn-danger btn-sm"
                        onClick={() => onRemoveMember(member._id)}
                      >
                        Remove
                      </button>
                    )
                  )}
                </div>
              </li>
            );
          })}
        </ul>

        {isOwner && pendingInvitations.length > 0 && (
          <div className="pending-invites-section">
            <h3 className="pending-invites-heading">Pending Invitations</h3>
            <ul className="members-list">
              {pendingInvitations.map((invite) => (
                <li key={invite._id} className="member-row">
                  <div>
                    <span>{invite.email}</span>
                    <span className="muted-text">
                      {' '}
                      (expires {new Date(invite.expiresAt).toLocaleDateString()})
                    </span>
                  </div>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => handleRevoke(invite._id)}
                  >
                    Cancel
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </div>
  );
}
