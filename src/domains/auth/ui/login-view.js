import { loginWithGoogle, loginWithEmail, sendPasswordReset } from '../services/firebase-auth.js';
import { isNoGoogleAccountError, isSignInCancelled } from '../services/native-google-signin.mjs';
import { t, applyTranslations, getLang } from '../../../utils/i18n.js';
import { isInAppBrowser, handleInAppBrowserEscape } from '../../../utils/browser-utils.js';
import { showErrorToast, showSuccessToast } from '../../../utils/toast.js';
import { authStyles } from './auth-style.js';
import { icons } from '../../../ui/icons.js';
import { getSafeReturnPath } from '../../../app/route-decision.mjs';
import { PRIVACY_POLICY_URL } from '../../itinerary/services/share-url.mjs';

export default class LoginView extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: 'open' });
  }

  connectedCallback() {
    this.render();
    this.setupListeners();
    this.updateTexts();

    // 🛡️ 인앱 브라우저 감지 시 경고 배너 표시
    if (isInAppBrowser()) {
      this._showInAppBrowserWarning();
    }

    this._i18nHandler = () => {
      this.updateTexts();
      // 언어 전환 시 인앱 경고 배너 텍스트도 업데이트
      if (isInAppBrowser()) {
        this._updateInAppBannerTexts();
      }
    };
    window.addEventListener('i18n-changed', this._i18nHandler);
  }

  disconnectedCallback() {
    window.removeEventListener('i18n-changed', this._i18nHandler);
  }

  updateTexts() {
    applyTranslations(this.shadowRoot);
  }

  /** 인앱 브라우저 경고 배너를 로그인 화면 상단에 삽입 */
  _showInAppBrowserWarning() {
    const banner = document.createElement('div');
    banner.id = 'inapp-browser-warning';
    // 이 배너 안에 .join-link 규칙이 함께 들어 있었다. 배너는 인앱
    // 브라우저일 때만 삽입되므로, 일반 브라우저로 들어온 사용자에게는
    // 회원가입 링크가 아무 스타일 없이 보였다. 규칙은 auth-style.js 로 옮겼다.
    banner.className = 'inapp-warning';
    banner.innerHTML = `
      <div id="inapp-title" class="inapp-title">
        ${t('inAppBrowserTitle')}
      </div>
      <div id="inapp-desc" class="inapp-desc">
        ${t('inAppBrowserDesc')}
      </div>
      <div class="inapp-how">
        <span data-i18n="inAppHowIOS">${t('inAppHowIOS')}</span><br>
        <span data-i18n="inAppHowAndroid">${t('inAppHowAndroid')}</span>
      </div>
    `;

    // Shadow DOM 내부 최상단에 삽입
    const headerSection = this.shadowRoot.querySelector('.header-section');
    if (headerSection) {
      headerSection.parentNode.insertBefore(banner, headerSection);
    }
  }

  /** 인앱 배너 텍스트를 현재 언어로 업데이트 */
  _updateInAppBannerTexts() {
    const banner = this.shadowRoot.getElementById('inapp-browser-warning');
    if (!banner) return;
    const titleEl = banner.querySelector('#inapp-title');
    const descEl = banner.querySelector('#inapp-desc');
    if (titleEl) titleEl.textContent = t('inAppBrowserTitle');
    if (descEl) descEl.textContent = t('inAppBrowserDesc');
  }

  render() {
    this.shadowRoot.innerHTML = `
      <style>${authStyles}</style>

      <div class="header-section"><h1 data-i18n="authLoginHeading">${t('authLoginHeading')}</h1><p class="subtitle" data-i18n="authLoginSubtitle">${t('authLoginSubtitle')}</p></div>
      
      <form class="auth-form" id="login-form" novalidate>
        <div class="input-group">
          <label for="email-input" class="auth-label" data-i18n="emailPlaceholder">${t('emailPlaceholder')}</label>
          <input type="email" id="email-input" class="auth-input" autocomplete="email" required />
        </div>
        <div class="input-group">
          <label for="password-input" class="auth-label" data-i18n="passwordPlaceholder">${t('passwordPlaceholder')}</label>
          <div class="password-wrapper">
            <input type="password" id="password-input" class="auth-input" autocomplete="current-password" required />
            <button type="button" id="toggle-password-btn" class="toggle-password" data-i18n-aria="togglePassword" aria-label="${t('togglePassword')}" aria-pressed="false">${icons.eye}</button>
          </div>
        </div>
        <div class="btn-group">
          <button id="email-login-btn" class="auth-btn login-btn" data-i18n="authEmailLoginBtn">${t('authEmailLoginBtn')}</button>
          
        </div>
        <div id="error-msg" role="alert"></div>
      </form>

      <div class="join-link">
        <a href="#" id="forgot-password" data-i18n="loginForgotPassword">${t('loginForgotPassword')}</a>
      </div>

      <div class="divider" data-i18n="loginSocialDivider">${t('loginSocialDivider')}</div>

      <div class="social-login-group">
        <button id="google-btn" class="social-btn google-btn">
          <svg width="20" height="20" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.9c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.13-10.36 7.13-17.65z"/><path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/><path fill="none" d="M0 0h48v48H0z"/></svg>
          <span data-i18n="loginBtn">${t('loginBtn')}</span>
        </button>
      </div>

      <div class="join-link">
        <span data-i18n="loginNoAccount">${t('loginNoAccount')}</span> <a href="#" id="go-to-join" data-i18n="loginGoToJoin">${t('loginGoToJoin')}</a>
      </div>
      <div class="legal-links">
        <a href="${PRIVACY_POLICY_URL}" target="_blank" rel="noopener noreferrer" data-i18n="authPrivacyLink">${t('authPrivacyLink')}</a>
        <span aria-hidden="true">·</span>
        <a href="/account-deletion-status" data-i18n="accountDeletionStatusLink">${t('accountDeletionStatusLink')}</a>
      </div>
    `;
  }

  setupListeners() {
    const googleBtn = this.shadowRoot.getElementById('google-btn');
    const emailLoginBtn = this.shadowRoot.getElementById('email-login-btn');
    const goToJoin = this.shadowRoot.getElementById('go-to-join');
    const emailInput = this.shadowRoot.getElementById('email-input');
    const passwordInput = this.shadowRoot.getElementById('password-input');
    const togglePasswordBtn = this.shadowRoot.getElementById('toggle-password-btn');
    const errorMsg = this.shadowRoot.getElementById('error-msg');
    const returnPath = () => getSafeReturnPath(new URLSearchParams(window.location.search).get('next'));

    const checkInApp = () => {
      if (isInAppBrowser()) {
        handleInAppBrowserEscape(t);
        return true;
      }
      return false;
    };

    googleBtn.addEventListener('click', async () => {
      if (checkInApp()) return;
      
      googleBtn.disabled = true;
      errorMsg.style.display = 'none';
      try {
        await loginWithGoogle();
      } catch (err) {
        if (isSignInCancelled(err)) return;
        errorMsg.textContent = t(isNoGoogleAccountError(err) ? 'googleAccountRequired' : 'loginFailed');
        errorMsg.style.display = 'block';
      } finally {
        googleBtn.disabled = false;
      }
    });

    togglePasswordBtn.addEventListener('click', () => {
      const type = passwordInput.getAttribute('type') === 'password' ? 'text' : 'password';
      passwordInput.setAttribute('type', type);
      togglePasswordBtn.innerHTML = type === 'password' ? icons.eye : icons.eyeOff;
      togglePasswordBtn.setAttribute('aria-pressed', String(type === 'text'));
    });

    if (goToJoin) {
      goToJoin.addEventListener('click', (e) => {
        e.preventDefault();
        const next = returnPath();
        window.navigate(next ? `/join?next=${encodeURIComponent(next)}` : '/join');
      });
    }


    let resetPending = false;
    this.shadowRoot.getElementById('forgot-password').addEventListener('click', async (e) => {
      e.preventDefault();
      if (resetPending) return;
      const email = emailInput.value.trim();
      const fail = (key) => { errorMsg.textContent = t(key); errorMsg.style.display = 'block'; };
      errorMsg.style.display = 'none';
      // type="email" 은 빈 값도 유효로 본다.
      if (!email || !emailInput.checkValidity()) {
        fail('resetEmailRequired');
        emailInput.focus();
        return;
      }
      resetPending = true;
      try {
        await sendPasswordReset(email, returnPath(), getLang());
      } catch (err) {
        // 없는 계정에도 보낸 것과 같은 답을 한다 — 가입 여부를 알려 주지 않는다.
        if (err.code !== 'auth/user-not-found') {
          console.error('Password reset email failed:', err.code);
          fail(err.code === 'auth/invalid-email' ? 'resetEmailRequired'
            : err.code === 'auth/too-many-requests' ? 'resetTooManyRequests' : 'resetSendFailed');
          return;
        }
      } finally {
        resetPending = false;
      }
      showSuccessToast(t('resetEmailSent').replace('{0}', email), { duration: 5000 });
    });

    this.shadowRoot.getElementById('login-form').addEventListener('submit', async (event) => {
      event.preventDefault();
      if (checkInApp()) return;

      const email = emailInput.value.trim();
      const password = passwordInput.value;

      if (!email || !password) {
        errorMsg.textContent = t('emailPasswordRequired');
        errorMsg.style.display = 'block';
        return;
      }

      emailLoginBtn.disabled = true;
      errorMsg.style.display = 'none';

      try {
        await loginWithEmail(email, password);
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
              errorMsg.textContent = t('loginFailedWith').replace('{0}', err.message);
              errorMsg.style.display = 'block';
          }
        }
      } finally {
        emailLoginBtn.disabled = false;
        passwordInput.value = '';
      }
    });
  }
}

customElements.define('login-view', LoginView);
