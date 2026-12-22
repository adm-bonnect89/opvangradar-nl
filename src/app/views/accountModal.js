/**
 * OpvangRadar NL — Account & Beheerder Modal
 *
 * - Zero `innerHTML`, zero inline event handlers, zero secrets in frontend code.
 * - Communiceert met `/.netlify/functions/auth` (Netlify Functions of `npm run serve:api`).
 */

import { clearChildren as clearElement, el } from '../security.js';

const TOKEN_KEY = 'or_auth_token';

function readToken(storage = globalThis.sessionStorage) {
  try {
    return storage ? storage.getItem(TOKEN_KEY) : null;
  } catch {
    return null;
  }
}

function writeToken(token, storage = globalThis.sessionStorage) {
  try {
    if (!storage) return;
    if (token) {
      storage.setItem(TOKEN_KEY, token);
    } else {
      storage.removeItem(TOKEN_KEY);
    }
  } catch {
    // Ignore storage errors gracefully
  }
}

/**
 * Fetches current authenticated user if a session token exists.
 *
 * @param {typeof fetch} [fetchImpl]
 */
export async function fetchCurrentUser(fetchImpl = globalThis.fetch) {
  const token = readToken();
  if (!token || typeof fetchImpl !== 'function') return null;
  try {
    const res = await fetchImpl('./.netlify/functions/auth?action=me', {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) {
      if (res.status === 401) writeToken(null);
      return null;
    }
    const data = await res.json();
    return data && data.user ? data.user : null;
  } catch {
    return null;
  }
}

/**
 * Opens the accessible Login / Admin Account Management modal.
 *
 * @param {{
 *   doc?: Document,
 *   fetchImpl?: typeof fetch,
 *   initialUser?: { id: string, name: string, email: string, role: string } | null,
 *   onAuthChange?: (user: { id: string, name: string, email: string, role: string } | null) => void,
 * }} [options]
 * @returns {() => void} cleanup function
 */
export function openAccountModal(options = {}) {
  const doc = options.doc || globalThis.document;
  const fetchImpl = options.fetchImpl || globalThis.fetch;
  if (!doc || !doc.body) return () => {};

  const previousFocus = doc.activeElement;
  let currentUser = options.initialUser || null;
  let usersList = [];
  let statusMessage = '';
  let statusTone = 'info';

  const bodyContainer = el('div', { className: 'modal-body' });
  const titleEl = el('h2', { id: 'account-modal-title', className: 'modal-title' }, ['Inloggen']);

  const closeBtn = el(
    'button',
    {
      type: 'button',
      className: 'modal-close',
      ariaLabel: 'Sluit venster',
    },
    ['Sluiten ✕']
  );

  const backdrop = el(
    'div',
    {
      className: 'modal-backdrop',
      role: 'dialog',
      ariaModal: 'true',
      ariaLabelledby: 'account-modal-title',
    },
    [
      el('div', { className: 'modal-panel' }, [
        el('div', { className: 'modal-head' }, [
          el('div', {}, [
            el('div', { className: 'meta-row' }, [
              el('span', { className: 'status-badge status-government_info' }, ['Account & Toegang']),
            ]),
            titleEl,
          ]),
          closeBtn,
        ]),
        bodyContainer,
      ]),
    ]
  );

  function cleanup() {
    doc.removeEventListener('keydown', onKeyDown);
    if (backdrop.parentNode) backdrop.parentNode.removeChild(backdrop);
    if (previousFocus && typeof previousFocus.focus === 'function') {
      previousFocus.focus();
    }
  }

  function onKeyDown(e) {
    if (e.key === 'Escape') {
      e.preventDefault();
      cleanup();
    }
  }

  closeBtn.addEventListener('click', cleanup);
  backdrop.addEventListener('click', (e) => {
    if (e.target === backdrop) cleanup();
  });
  doc.addEventListener('keydown', onKeyDown);

  async function loadUsersIfAdmin() {
    const token = readToken();
    if (!currentUser || currentUser.role !== 'admin' || !token || typeof fetchImpl !== 'function') return;
    try {
      const res = await fetchImpl('./.netlify/functions/auth?action=users', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const data = await res.json();
        usersList = Array.isArray(data.users) ? data.users : [];
      }
    } catch {
      // Ignore quietly
    }
  }

  function renderStatusBanner() {
    if (!statusMessage) return null;
    const cls = statusTone === 'error' ? 'auth-status auth-status-error' : 'auth-status auth-status-ok';
    return el('p', { className: cls, role: 'status' }, [statusMessage]);
  }

  function renderBody() {
    clearElement(bodyContainer);
    const banner = renderStatusBanner();
    if (banner) bodyContainer.appendChild(banner);

    if (!currentUser) {
      titleEl.textContent = 'Inloggen bij OpvangRadar NL';
      const emailInput = el('input', {
        type: 'email',
        className: 'auth-input',
        placeholder: 'naam@organisatie.nl',
        required: 'true',
        autocomplete: 'username',
      });
      const passInput = el('input', {
        type: 'password',
        className: 'auth-input',
        placeholder: 'Wachtwoord',
        required: 'true',
        autocomplete: 'current-password',
      });
      const submitBtn = el('button', { type: 'submit', className: 'btn-primary' }, ['Inloggen']);

      const form = el('form', { className: 'auth-form' }, [
        el('p', { className: 'quiet' }, [
          'Log in met het account dat je van de beheerder hebt ontvangen.',
        ]),
        el('label', { className: 'auth-field' }, [
          el('span', {}, ['E-mailadres']),
          emailInput,
        ]),
        el('label', { className: 'auth-field' }, [
          el('span', {}, ['Wachtwoord']),
          passInput,
        ]),
        el('div', { className: 'auth-actions' }, [submitBtn]),
      ]);

      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        statusMessage = '';
        submitBtn.disabled = true;
        try {
          const res = await fetchImpl('./.netlify/functions/auth', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              action: 'login',
              email: emailInput.value,
              password: passInput.value,
            }),
          });
          if (res.status === 404) {
            statusTone = 'error';
            statusMessage =
              'De account-backend (/.netlify/functions/auth) is nog niet actief op deze statische hosting. Start lokaal `npm run serve:api` of koppel Netlify Functions.';
            renderBody();
            return;
          }
          const data = await res.json();
          if (!res.ok) {
            statusTone = 'error';
            statusMessage = data.error || 'Inloggen mislukt.';
            renderBody();
            return;
          }
          writeToken(data.token);
          currentUser = data.user;
          statusTone = 'ok';
          statusMessage = `Welkom terug, ${currentUser.name}.`;
          if (typeof options.onAuthChange === 'function') options.onAuthChange(currentUser);
          await loadUsersIfAdmin();
          renderBody();
        } catch {
          statusTone = 'error';
          statusMessage =
            'Kan geen verbinding maken met de account-backend (/.netlify/functions/auth). Start lokaal `npm run serve:api` of gebruik Netlify.';
          renderBody();
        } finally {
          submitBtn.disabled = false;
        }
      });

      bodyContainer.appendChild(form);
      return;
    }

    titleEl.textContent = currentUser.role === 'admin' ? 'Beheerderspaneel' : 'Mijn account';
    const roleLabel = currentUser.role === 'admin' ? 'Beheerder' : 'Gebruiker';

    const logoutBtn = el('button', { type: 'button', className: 'btn-secondary' }, ['Uitloggen']);
    logoutBtn.addEventListener('click', () => {
      writeToken(null);
      currentUser = null;
      usersList = [];
      statusTone = 'ok';
      statusMessage = 'Je bent uitgelogd.';
      if (typeof options.onAuthChange === 'function') options.onAuthChange(null);
      renderBody();
    });

    bodyContainer.appendChild(
      el('div', { className: 'modal-section' }, [
        el('h3', {}, ['Ingelogd profiel']),
        el('p', {}, [`${currentUser.name} (${currentUser.email}) — Rol: ${roleLabel}`]),
        logoutBtn,
      ])
    );

    const curPassInput = el('input', {
      type: 'password',
      className: 'auth-input',
      placeholder: 'Huidig wachtwoord',
      required: 'true',
      autocomplete: 'current-password',
    });
    const nextPassInput = el('input', {
      type: 'password',
      className: 'auth-input',
      placeholder: 'Nieuw wachtwoord (min. 8 tekens)',
      required: 'true',
      autocomplete: 'new-password',
    });
    const pwBtn = el('button', { type: 'submit', className: 'btn-secondary' }, ['Wachtwoord opslaan']);
    const pwForm = el('form', { className: 'auth-form' }, [
      el('h3', {}, ['Wachtwoord wijzigen']),
      el('label', { className: 'auth-field' }, [el('span', {}, ['Huidig wachtwoord']), curPassInput]),
      el('label', { className: 'auth-field' }, [el('span', {}, ['Nieuw wachtwoord']), nextPassInput]),
      el('div', { className: 'auth-actions' }, [pwBtn]),
    ]);
    pwForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const token = readToken();
      if (!token) return;
      pwBtn.disabled = true;
      try {
        const res = await fetchImpl('./.netlify/functions/auth', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            action: 'change_password',
            currentPassword: curPassInput.value,
            newPassword: nextPassInput.value,
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          statusTone = 'error';
          statusMessage = data.error || 'Wachtwoord wijzigen mislukt.';
          renderBody();
          return;
        }
        statusTone = 'ok';
        statusMessage = 'Wachtwoord succesvol gewijzigd.';
        renderBody();
      } catch {
        statusTone = 'error';
        statusMessage = 'Fout bij verbinden met de backend.';
        renderBody();
      } finally {
        pwBtn.disabled = false;
      }
    });
    bodyContainer.appendChild(pwForm);

    if (currentUser.role === 'admin') {
      const nameInput = el('input', { type: 'text', className: 'auth-input', placeholder: 'Volledige naam', required: 'true' });
      const newEmailInput = el('input', { type: 'email', className: 'auth-input', placeholder: 'collega@organisatie.nl', required: 'true' });
      const roleSelect = el('select', { className: 'auth-input' }, [
        el('option', { value: 'user' }, ['Gebruiker']),
        el('option', { value: 'admin' }, ['Beheerder']),
      ]);
      const newPassInput = el('input', {
        type: 'password',
        className: 'auth-input',
        placeholder: 'Minimaal 8 tekens',
        required: 'true',
      });
      const createBtn = el('button', { type: 'submit', className: 'btn-primary' }, ['Account aanmaken']);

      const createForm = el('form', { className: 'auth-form' }, [
        el('h3', {}, ['Nieuw account aanmaken']),
        el('label', { className: 'auth-field' }, [el('span', {}, ['Naam']), nameInput]),
        el('label', { className: 'auth-field' }, [el('span', {}, ['E-mailadres']), newEmailInput]),
        el('label', { className: 'auth-field' }, [el('span', {}, ['Rol']), roleSelect]),
        el('label', { className: 'auth-field' }, [el('span', {}, ['Tijdelijk wachtwoord']), newPassInput]),
        el('div', { className: 'auth-actions' }, [createBtn]),
      ]);

      createForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const token = readToken();
        if (!token) return;
        createBtn.disabled = true;
        try {
          const res = await fetchImpl('./.netlify/functions/auth', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify({
              action: 'create_user',
              name: nameInput.value,
              email: newEmailInput.value,
              role: roleSelect.value,
              password: newPassInput.value,
            }),
          });
          const data = await res.json();
          if (!res.ok) {
            statusTone = 'error';
            statusMessage = data.error || 'Account aanmaken mislukt.';
            renderBody();
            return;
          }
          statusTone = 'ok';
          statusMessage = `Account aangemaakt voor ${data.user.name} (${data.user.email}).`;
          await loadUsersIfAdmin();
          renderBody();
        } catch {
          statusTone = 'error';
          statusMessage = 'Fout bij verbinden met de backend.';
          renderBody();
        } finally {
          createBtn.disabled = false;
        }
      });

      bodyContainer.appendChild(createForm);

      if (usersList.length > 0) {
        bodyContainer.appendChild(
          el('div', { className: 'modal-section' }, [
            el('h3', {}, [`Accounts (${usersList.length})`]),
            el(
              'ul',
              { className: 'auth-user-list' },
              usersList.map((u) => {
                const rowChildren = [
                  el('span', {}, [`${u.name} — ${u.email} (${u.role === 'admin' ? 'Beheerder' : 'Gebruiker'}) `]),
                ];
                if (u.id !== currentUser.id) {
                  const delBtn = el('button', { type: 'button', className: 'btn-danger-subtle' }, ['Verwijder']);
                  delBtn.addEventListener('click', async () => {
                    const token = readToken();
                    if (!token) return;
                    const res = await fetchImpl('./.netlify/functions/auth', {
                      method: 'POST',
                      headers: {
                        'Content-Type': 'application/json',
                        Authorization: `Bearer ${token}`,
                      },
                      body: JSON.stringify({ action: 'delete_user', id: u.id }),
                    });
                    if (res.ok) {
                      statusTone = 'ok';
                      statusMessage = `Account ${u.email} verwijderd.`;
                      await loadUsersIfAdmin();
                      renderBody();
                    }
                  });
                  rowChildren.push(delBtn);
                }
                return el('li', {}, rowChildren);
              })
            ),
          ])
        );
      }
    }
  }

  renderBody();
  doc.body.appendChild(backdrop);
  loadUsersIfAdmin().then(() => {
    if (currentUser && currentUser.role === 'admin') renderBody();
  });
  closeBtn.focus();
  return cleanup;
}
