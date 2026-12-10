import {
  login,
  signup,
  logout,
  getUser,
  handleAuthCallback,
  requestPasswordRecovery,
  updateUser,
  acceptInvite,
  AuthError,
  MissingIdentityError,
} from '@netlify/identity';

const $ = (s) => document.querySelector(s);
let mode = 'signup';
let user = null;
let inviteToken = null;

const modal = $('#authModal');
const dashboard = $('#dashboard');
const authForm = $('#authForm');

function roleOf(u) {
  return u?.userMetadata?.role === 'driver' ? 'driver' : 'passenger';
}

function openAuth(next = 'signup', role = 'passenger') {
  mode = next;
  modal.hidden = false;
  document.body.style.overflow = 'hidden';
  authForm.hidden = false;
  $('#resetForm').hidden = true;
  $('#authForm [name=role]').value = role;
  setMode(next);
  toggleDriverFields();
  $('#authMessage').textContent = '';
}

function closeAuth() {
  modal.hidden = true;
  document.body.style.overflow = '';
}

function setMode(v) {
  mode = v;
  document.querySelectorAll('.tab').forEach((t) => t.classList.toggle('active', t.dataset.mode === v));
  $('#modalTitle').textContent = v === 'signup' ? 'Create your account' : 'Welcome back';
  $('#modalDesc').textContent = v === 'signup' ? 'One account for your campus journeys.' : 'Log in to continue your journey.';
  $('#authForm [name=name]').parentElement.hidden = v === 'login';
  $('#roleLabel').hidden = v === 'login';
  $('#driverFields').hidden = v === 'login' || $('#authForm [name=role]').value !== 'driver';
  $('#forgotBtn').hidden = v !== 'login';
  $('#submitAuth').innerHTML = v === 'signup' ? 'Create account <span>→</span>' : 'Log in <span>→</span>';
  $('#authForm [name=password]').autocomplete = v === 'signup' ? 'new-password' : 'current-password';
}

function toggleDriverFields() {
  $('#driverFields').hidden = mode === 'login' || $('#authForm [name=role]').value !== 'driver';
}

function message(t) {
  $('#authMessage').textContent = t;
}

function friendlyError(err, action) {
  if (err instanceof MissingIdentityError) {
    return 'Login is not available right now. Please try again later.';
  }
  if (err instanceof AuthError) {
    if (err.status === 401) {
      return action === 'login'
        ? 'Invalid email or password. If you just signed up, confirm your email first, then log in.'
        : 'Invalid email or password.';
    }
    if (err.status === 403) return 'Sign-ups are currently closed. Contact the site admin for an invite.';
    if (err.status === 422) return 'Please check your details — the email may already be registered or the password is too weak.';
    if (err.status === 429) return 'Too many attempts. Please wait a few minutes and try again.';
    return err.message || 'Something went wrong. Please try again.';
  }
  return err?.message || 'Something went wrong. Please try again.';
}

async function api(path, options = {}) {
  const r = await fetch('/api/' + path, {
    ...options,
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw Error(data.error || 'Something went wrong. Please try again.');
  return data;
}

function showDashboard(u) {
  user = u;
  closeAuth();
  document.querySelector('main').hidden = true;
  $('.nav').hidden = true;
  dashboard.hidden = false;
  const meta = u.userMetadata || {};
  $('#welcome').textContent = 'Welcome, ' + (u.name || meta.full_name || u.email?.split('@')[0] || 'there');
  const role = roleOf(u);
  $('#roleText').textContent = role === 'driver' ? 'Your driver dashboard' : 'Your passenger dashboard';
  $('#passengerPanel').hidden = role !== 'passenger';
  $('#driverPanel').hidden = role !== 'driver';
  if (role === 'driver') {
    $('#driverProfile').textContent =
      [meta.phone, meta.vehicle, meta.vehicleDetails].filter(Boolean).join(' · ') || 'Your driver profile is active.';
  }
  loadRides();
}

function showHome() {
  dashboard.hidden = true;
  document.querySelector('main').hidden = false;
  $('.nav').hidden = false;
  user = null;
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

async function loadRides() {
  try {
    const d = await api('rides');
    const role = roleOf(user);
    const target = role === 'driver' ? $('#driverRides') : $('#myRides');
    target.innerHTML = '';
    if (!d.rides.length) {
      target.innerHTML = '<div class="empty">No ride requests yet. New requests will appear here.</div>';
      return;
    }
    d.rides.forEach((ride) => {
      const el = document.createElement('div');
      el.className = 'ride-item';
      el.innerHTML = `<strong>${escapeHtml(ride.pickup)} → ${escapeHtml(ride.destination)}</strong><p>${escapeHtml(ride.note || 'No extra note')}</p><span class="status">${escapeHtml(ride.status || 'Requested')}</span>`;
      if (role === 'driver' && ride.status === 'Requested') {
        const b = document.createElement('button');
        b.className = 'btn btn-gold';
        b.textContent = 'Accept request';
        b.onclick = async () => {
          try {
            await api('rides', { method: 'PATCH', body: JSON.stringify({ id: ride.id, status: 'Accepted' }) });
            loadRides();
          } catch (e) {
            alert(e.message);
          }
        };
        el.append(b);
      }
      target.append(el);
    });
  } catch (e) {
    console.error(e);
  }
}

function openReset(invite) {
  inviteToken = invite || null;
  modal.hidden = false;
  document.body.style.overflow = 'hidden';
  authForm.hidden = true;
  $('#resetForm').hidden = false;
  $('#modalTitle').textContent = 'Set a new password';
  $('#modalDesc').textContent = 'Choose a new password to finish.';
  message('');
}

// Navigation wiring
$('#navLogin').onclick = () => openAuth('login');
$('#navStart').onclick = $('#startHero').onclick = () => openAuth('signup');
$('#driverJoin').onclick = () => openAuth('signup', 'driver');
$('#closeModal').onclick = closeAuth;
modal.onclick = (e) => {
  if (e.target === modal) closeAuth();
};
$('#menu').onclick = () => document.querySelector('.nav nav').classList.toggle('open');
document.querySelectorAll('.tab').forEach((t) => (t.onclick = () => setMode(t.dataset.mode)));
$('#authForm [name=role]').onchange = toggleDriverFields;

$('#forgotBtn').onclick = async () => {
  const email = $('#authForm [name=email]').value.trim();
  if (!email) {
    message('Enter your email above, then click Forgot password again.');
    return;
  }
  try {
    await requestPasswordRecovery(email);
    message('If an account exists for that email, a password reset link is on its way. Check your inbox.');
  } catch (err) {
    message(
      err instanceof AuthError && err.status === 429
        ? 'A reset email was already sent recently. Check your inbox, or wait a few minutes before trying again.'
        : friendlyError(err, 'recovery'),
    );
  }
};

authForm.onsubmit = async (e) => {
  e.preventDefault();
  const f = new FormData(e.currentTarget);
  const email = String(f.get('email')).trim();
  const password = String(f.get('password'));
  $('#submitAuth').disabled = true;
  message(mode === 'signup' ? 'Creating your account…' : 'Logging in…');
  try {
    if (mode === 'signup') {
      await signup(email, password, {
        full_name: String(f.get('name') || '').trim(),
        role: f.get('role'),
        phone: String(f.get('phone') || '').trim(),
        vehicle: String(f.get('vehicle') || '').trim(),
        vehicleDetails: String(f.get('vehicleDetails') || '').trim(),
      });
      const me = await getUser();
      if (me) {
        showDashboard(me);
      } else {
        message('Account created. Check your email to confirm your account, then log in.');
        setMode('login');
      }
    } else {
      const me = await login(email, password);
      showDashboard(me);
    }
  } catch (err) {
    message(friendlyError(err, mode));
  } finally {
    $('#submitAuth').disabled = false;
  }
};

$('#resetForm').onsubmit = async (e) => {
  e.preventDefault();
  const password = String(new FormData(e.currentTarget).get('newPassword'));
  try {
    const me = inviteToken ? await acceptInvite(inviteToken, password) : await updateUser({ password });
    showDashboard(me);
  } catch (err) {
    message(friendlyError(err, 'login'));
  }
};

$('#rideForm').onsubmit = async (e) => {
  e.preventDefault();
  const f = new FormData(e.currentTarget);
  try {
    await api('rides', {
      method: 'POST',
      body: JSON.stringify({ pickup: f.get('pickup'), destination: f.get('destination'), note: f.get('note') }),
    });
    e.currentTarget.reset();
    loadRides();
  } catch (err) {
    alert(err.message);
  }
};

$('#logout').onclick = async () => {
  try {
    await logout();
  } catch (e) {
    console.error(e);
  } finally {
    showHome();
  }
};

// Restore session and process email confirmation / recovery / invite callbacks.
(async () => {
  try {
    const result = await handleAuthCallback();
    if (result?.type === 'confirmation' || result?.type === 'oauth' || result?.type === 'email_change') {
      if (result.user) {
        showDashboard(result.user);
        return;
      }
    }
    if (result?.type === 'recovery') {
      openReset(null);
      return;
    }
    if (result?.type === 'invite') {
      openReset(result.token);
      return;
    }
  } catch (e) {
    console.error(e);
  }
  try {
    const u = await getUser();
    if (u) showDashboard(u);
  } catch (e) {
    // Not logged in — stay on the home page.
  }
})();
