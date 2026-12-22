import React, { useEffect, useRef, useState } from 'react';
import {
  loginWithGoogle,
  loginWithEmail,
  sendPasswordReset,
  signUpWithEmail,
  verifyEmailCode,
  resetPassword,
} from '../services/firebase-auth.js';
import { isNoGoogleAccountError, isSignInCancelled } from '../services/native-google-signin.mjs';
import { t, getLang } from '../../../utils/i18n.js';
import { isInAppBrowser, handleInAppBrowserEscape } from '../../../utils/browser-utils.js';
import { showErrorToast, showSuccessToast, showToast } from '../../../utils/toast.js';
import { icons } from '../../../ui/icons.js';
import { getSafeReturnPath } from '../../../app/route-decision.mjs';
import { PRIVACY_POLICY_URL } from '../../itinerary/services/share-url.mjs';
import './auth-view.css';

function useLangRefresh() {
  const [, setTick] = useState(0);
  useEffect(() => {
    const onLang = () => setTick(v => v + 1);
    window.addEventListener('i18n-changed', onLang);
    return () => window.removeEventListener('i18n-changed', onLang);
  }, []);
}

function InAppWarning({ showHow = false }) {
  if (!isInAppBrowser()) return null;
  return (
    <div id="inapp-browser-warning" className="inapp-warning">
      <div id="inapp-title" className="inapp-title">{t('inAppBrowserTitle')}</div>
      <div id="inapp-desc" className="inapp-desc">{t('inAppBrowserDesc')}</div>
      {showHow && (
        <div className="inapp-how">
          <span>{t('inAppHowIOS')}</span>
          <br />
          <span>{t('inAppHowAndroid')}</span>
        </div>
      )}
    </div>
  );
}

export function LoginView({ search = '' }) {
  useLangRefresh();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [googleBusy, setGoogleBusy] = useState(false);
  const resetPending = useRef(false);
  const emailRef = useRef(null);

  const returnPath = () => getSafeReturnPath(new URLSearchParams(search || window.location.search).get('next'));
  const checkInApp = () => {
    if (isInAppBrowser()) {
      handleInAppBrowserEscape(t);
      return true;
    }
    return false;
  };

  const handleGoogle = async () => {
    if (checkInApp()) return;
    setGoogleBusy(true);
    setError('');
    try {
      await loginWithGoogle();
    } catch (err) {
      if (isSignInCancelled(err)) return;
      setError(t(isNoGoogleAccountError(err) ? 'googleAccountRequired' : 'loginFailed'));
    } finally {
      setGoogleBusy(false);
    }
  };

  const handleForgotPassword = async (e) => {
    e.preventDefault();
    if (resetPending.current) return;
    const trimmed = email.trim();
    setError('');
    if (!trimmed || !emailRef.current?.checkValidity()) {
      setError(t('resetEmailRequired'));
      emailRef.current?.focus();
      return;
    }
    resetPending.current = true;
    try {
      await sendPasswordReset(trimmed, returnPath(), getLang());
    } catch (err) {
      if (err.code !== 'auth/user-not-found') {
        console.error('Password reset email failed:', err.code);
        setError(t(err.code === 'auth/invalid-email' ? 'resetEmailRequired'
          : err.code === 'auth/too-many-requests' ? 'resetTooManyRequests' : 'resetSendFailed'));
        return;
      }
    } finally {
      resetPending.current = false;
    }
    showSuccessToast(t('resetEmailSent').replace('{0}', trimmed), { duration: 5000 });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (checkInApp()) return;
    const trimmed = email.trim();
    if (!trimmed || !password) {
      setError(t('emailPasswordRequired'));
      return;
    }
    setSubmitting(true);
    setError('');
    try {
      await loginWithEmail(trimmed, password);
    } catch (err) {
      console.error(err);
      if (err.message === 'EMAIL_NOT_VERIFIED') {
        showErrorToast(t('loginEmailNotVerified'));
      } else {
        switch (err.code) {
          case 'auth/user-not-found':
            showErrorToast(t('loginUserNotFound'));
            break;
          case 'auth/wrong-password':
            showErrorToast(t('loginWrongPassword'));
            break;
          case 'auth/invalid-credential':
            showErrorToast(t('loginInvalidCredential'));
            break;
          case 'auth/too-many-requests':
            showErrorToast(t('loginTooManyAttempts'), { duration: 5000 });
            break;
          default:
            setError(t('loginFailedWith').replace('{0}', err.message));
        }
      }
    } finally {
      setSubmitting(false);
      setPassword('');
    }
  };

  return (
    <login-view class="auth-react-card">
      <InAppWarning showHow />
      <div className="header-section">
        <h1>{t('authLoginHeading')}</h1>
        <p className="subtitle">{t('authLoginSubtitle')}</p>
      </div>

      <form className="auth-form" id="login-form" noValidate onSubmit={handleSubmit}>
        <div className="input-group">
          <label htmlFor="email-input" className="auth-label">{t('emailPlaceholder')}</label>
          <input
            ref={emailRef}
            type="email"
            id="email-input"
            className="auth-input"
            autoComplete="email"
            required
            value={email}
            onChange={e => setEmail(e.target.value)}
          />
        </div>
        <div className="input-group">
          <label htmlFor="password-input" className="auth-label">{t('passwordPlaceholder')}</label>
          <div className="password-wrapper">
            <input
              type={showPassword ? 'text' : 'password'}
              id="password-input"
              className="auth-input"
              autoComplete="current-password"
              required
              value={password}
              onChange={e => setPassword(e.target.value)}
            />
            <button
              type="button"
              id="toggle-password-btn"
              className="toggle-password"
              aria-label={t('togglePassword')}
              aria-pressed={showPassword}
              onClick={() => setShowPassword(v => !v)}
              dangerouslySetInnerHTML={{ __html: showPassword ? icons.eyeOff : icons.eye }}
            />
          </div>
        </div>
        <div className="btn-group">
          <button type="submit" id="email-login-btn" className="auth-btn login-btn" disabled={submitting}>
            {t('authEmailLoginBtn')}
          </button>
        </div>
        <div id="error-msg" role="alert" style={{ display: error ? 'block' : 'none' }}>{error}</div>
      </form>

      <div className="join-link">
        <a href="#" id="forgot-password" onClick={handleForgotPassword}>{t('loginForgotPassword')}</a>
      </div>

      <div className="divider">{t('loginSocialDivider')}</div>

      <div className="social-login-group">
        <button type="button" id="google-btn" className="social-btn google-btn" disabled={googleBusy} onClick={handleGoogle}>
          <svg width="20" height="20" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48">
            <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
            <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.9c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.13-10.36 7.13-17.65z" />
            <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
            <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
            <path fill="none" d="M0 0h48v48H0z" />
          </svg>
          <span>{t('loginBtn')}</span>
        </button>
      </div>

      <div className="join-link">
        <span>{t('loginNoAccount')}</span>{' '}
        <a
          href="#"
          id="go-to-join"
          onClick={(e) => {
            e.preventDefault();
            const next = returnPath();
            window.navigate(next ? `/join?next=${encodeURIComponent(next)}` : '/join');
          }}
        >
          {t('loginGoToJoin')}
        </a>
      </div>
      <div className="legal-links">
        <a href={PRIVACY_POLICY_URL} target="_blank" rel="noopener noreferrer" data-i18n="authPrivacyLink">{t('authPrivacyLink')}</a>
        {' '}<span aria-hidden="true">·</span>{' '}
        <a href="/account-deletion-status">{t('accountDeletionStatusLink')}</a>
      </div>
    </login-view>
  );
}

export function JoinView({ search = '' }) {
  useLangRefresh();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const strength = !password
    ? null
    : password.length < 6
      ? { level: 'weak', text: t('pwWeak') }
      : password.length >= 8 && /[A-Za-z]/.test(password) && /[0-9]/.test(password)
        ? { level: 'strong', text: t('pwStrong') }
        : { level: 'medium', text: t('pwFair') };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (isInAppBrowser()) {
      handleInAppBrowserEscape(t);
      return;
    }
    const returnTo = getSafeReturnPath(new URLSearchParams(search || window.location.search).get('next'));
    const trimmed = email.trim();
    if (!trimmed || !password) {
      setError(t('emailPasswordRequired'));
      return;
    }
    if (password.length < 6) {
      setError(t('pwTooShort'));
      return;
    }
    setSubmitting(true);
    setError('');
    try {
      await signUpWithEmail(trimmed, password, returnTo);
      showToast(t('joinVerificationSent'), { tone: 'success' });
      setEmail('');
      setPassword('');
    } catch (err) {
      console.error(err);
      setError(err.code === 'auth/email-already-in-use' ? t('joinEmailInUse') : t('joinFailedWith').replace('{0}', err.message));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <join-view class="auth-react-card">
      <InAppWarning />
      <div className="header-section">
        <h1>{t('joinTitle')}</h1>
        <p className="subtitle">{t('joinSubtitle')}</p>
      </div>

      <form className="auth-form" id="join-form" noValidate onSubmit={handleSubmit}>
        <div className="input-group">
          <label htmlFor="email-input" className="auth-label">{t('emailPlaceholder')}</label>
          <input
            type="email"
            id="email-input"
            className="auth-input"
            autoComplete="email"
            required
            value={email}
            onChange={e => setEmail(e.target.value)}
          />
        </div>

        <div className="input-group">
          <label htmlFor="password-input" className="auth-label">{t('passwordPlaceholder')}</label>
          <div className="password-wrapper">
            <input
              type={showPassword ? 'text' : 'password'}
              id="password-input"
              className="auth-input"
              autoComplete="new-password"
              required
              value={password}
              onChange={e => setPassword(e.target.value)}
            />
            <button
              type="button"
              id="toggle-password-btn"
              className="toggle-password"
              aria-label={t('togglePassword')}
              aria-pressed={showPassword}
              onClick={() => setShowPassword(v => !v)}
              dangerouslySetInnerHTML={{ __html: showPassword ? icons.eyeOff : icons.eye }}
            />
          </div>
          <div id="password-strength" className="strength-indicator" data-strength={strength?.level || undefined}>
            {strength?.text || ''}
          </div>
        </div>

        <div id="error-msg" role="alert" style={{ display: error ? 'block' : 'none' }}>{error}</div>

        <button type="submit" id="email-signup-btn" className="auth-btn" disabled={submitting}>
          {t('joinWithEmail')}
        </button>
      </form>

      <div className="login-link">
        <a href={PRIVACY_POLICY_URL} target="_blank" rel="noopener noreferrer">{t('authPrivacyLink')}</a>
      </div>

      <div className="login-link">
        <span>{t('joinHaveAccount')}</span>{' '}
        <a
          href="#"
          id="go-to-login"
          onClick={(e) => {
            e.preventDefault();
            const next = getSafeReturnPath(new URLSearchParams(search || window.location.search).get('next'));
            window.navigate(next ? `/login?next=${encodeURIComponent(next)}` : '/login');
          }}
        >
          {t('joinGoToLogin')}
        </a>
      </div>
      <div className="legal-links">
        <a href={PRIVACY_POLICY_URL} target="_blank" rel="noopener noreferrer" data-i18n="authPrivacyLink">{t('authPrivacyLink')}</a>
      </div>
    </join-view>
  );
}

export function VerifyView({ search = '' }) {
  useLangRefresh();
  const params = new URLSearchParams(search || window.location.search);
  const oobCode = params.get('oobCode');
  const mode = params.get('mode');

  const [status, setStatus] = useState(() => (!oobCode ? 'bad' : mode === 'resetPassword' ? 'reset' : 'pending'));
  const [errorText, setErrorText] = useState(() => (!oobCode ? 'verifyBadAccess' : ''));
  const [rawError, setRawError] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [resetBusy, setResetBusy] = useState(false);

  useEffect(() => {
    if (!oobCode) {
      setStatus('bad');
      setErrorText('verifyBadAccess');
      setRawError('');
      return undefined;
    }
    if (mode === 'resetPassword') {
      setStatus('reset');
      setErrorText('');
      setRawError('');
      return undefined;
    }
    let cancelled = false;
    setStatus('pending');
    setErrorText('');
    setRawError('');
    void verifyEmailCode(oobCode)
      .then(() => {
        if (!cancelled) setStatus('verified');
      })
      .catch((err) => {
        if (cancelled) return;
        console.error('Email verification error:', err);
        setStatus('failed');
        if (err.code === 'auth/invalid-action-code') {
          setErrorText('verifyCodeInvalid');
          setRawError('');
        } else {
          setErrorText('');
          setRawError(err.message || '');
        }
      });
    return () => { cancelled = true; };
  }, [oobCode, mode]);

  const handleReset = async () => {
    setErrorText('');
    setRawError('');
    if (newPassword.length < 6) {
      setErrorText('pwTooShort');
      return;
    }
    setResetBusy(true);
    try {
      await resetPassword(oobCode, newPassword);
      setStatus('resetDone');
    } catch (err) {
      console.error('Password reset error:', err.code);
      setErrorText(err.code === 'auth/weak-password' ? 'pwTooShort'
        : err.code === 'auth/expired-action-code' || err.code === 'auth/invalid-action-code' ? 'resetLinkExpired'
          : 'resetPasswordFailed');
    } finally {
      setResetBusy(false);
      setNewPassword('');
    }
  };

  const goLogin = () => {
    const query = new URLSearchParams(search || window.location.search);
    let next = getSafeReturnPath(query.get('next'));
    if (!next && query.get('continueUrl')) {
      try {
        const continuation = new URL(query.get('continueUrl'), window.location.origin);
        next = getSafeReturnPath(continuation.searchParams.get('next'));
      } catch {
        // Ignore malformed continueUrl
      }
    }
    window.navigate(next ? `/login?next=${encodeURIComponent(next)}` : '/login');
  };

  const titleKey = status === 'bad' ? 'verifyBadRequestTitle'
    : status === 'reset' ? 'resetPasswordTitle'
      : status === 'resetDone' ? 'resetPasswordDoneTitle'
        : status === 'verified' ? 'verifyDoneTitle'
          : status === 'failed' ? 'verifyFailedTitle'
            : 'verifyPendingTitle';

  const descKey = status === 'bad' ? 'verifyBadRequestDesc'
    : status === 'reset' ? 'resetPasswordDesc'
      : status === 'resetDone' ? 'resetPasswordDoneDesc'
        : status === 'verified' ? 'verifyDoneDesc'
          : status === 'failed' ? 'verifyFailedDesc'
            : 'verifyPendingDesc';

  const iconTone = (status === 'verified' || status === 'resetDone') ? 'ok'
    : (status === 'bad' || status === 'failed') ? 'danger' : undefined;
  const iconMarkup = iconTone === 'ok' ? icons.check : iconTone === 'danger' ? icons.warn : '';
  const shownError = errorText ? t(errorText) : rawError;
  const showGoLogin = status !== 'pending' && status !== 'reset';

  return (
    <verify-view class="auth-react-card">
      <div
        id="status-icon"
        className="status-icon"
        data-tone={iconTone}
        dangerouslySetInnerHTML={{ __html: iconMarkup }}
      />

      <div className="header-section">
        <h1 id="title-text">{t(titleKey)}</h1>
        <p id="subtitle-text" className="subtitle">{t(descKey)}</p>
      </div>

      {status === 'pending' && <div id="loading-spinner" className="spinner" />}

      {status === 'reset' && (
        <div id="reset-form" className="auth-form auth-reset-form">
          <input
            type="password"
            id="new-password-input"
            className="auth-input"
            placeholder={t('newPasswordPlaceholder')}
            autoComplete="new-password"
            value={newPassword}
            onChange={e => setNewPassword(e.target.value)}
          />
          <button type="button" id="reset-btn" className="auth-btn" disabled={resetBusy} onClick={handleReset}>
            {t('resetPasswordBtn')}
          </button>
        </div>
      )}

      <div id="error-msg" role="alert" style={{ display: shownError ? 'block' : 'none' }}>{shownError}</div>

      {showGoLogin && (
        <button type="button" id="go-login-btn" className="auth-btn" onClick={goLogin}>
          {t('verifyGoLoginBtn')}
        </button>
      )}
    </verify-view>
  );
}
