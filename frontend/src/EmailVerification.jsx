import { useEffect, useState } from 'react';
import API_BASE_URL from './api';

const API_URL = `${API_BASE_URL}/auth/verify-email`;

function EmailVerification({ token, onComplete }) {
  const [status, setStatus] = useState('checking');
  const [message, setMessage] = useState('Verifying your email address...');

  useEffect(() => {
    let active = true;

    const verify = async () => {
      try {
        const response = await fetch(API_URL, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ token })
        });
        const data = await response.json();

        if (!response.ok) {
          throw new Error(data.message || 'This verification link is invalid or expired.');
        }

        if (active) {
          setStatus('success');
          setMessage(data.message);
        }
      } catch (error) {
        if (active) {
          setStatus('error');
          setMessage(error.message || 'Could not verify this email address.');
        }
      }
    };

    void verify();

    return () => {
      active = false;
    };
  }, [token]);

  return (
    <main
      className="app-session-error"
      role={status === 'error' ? 'alert' : 'status'}
    >
      <p>{message}</p>
      {status !== 'checking' && (
        <button
          type="button"
          onClick={() => onComplete(status === 'success')}
        >
          {status === 'success' ? 'Continue to sign in' : 'Back to sign in'}
        </button>
      )}
    </main>
  );
}

export default EmailVerification;
