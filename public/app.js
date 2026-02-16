const state = {
  token: localStorage.getItem('token') || '',
  user: JSON.parse(localStorage.getItem('user') || 'null'),
  landmarkImageBase64: null,
  map: null,
  pin: null
};

const authStatus = document.getElementById('auth-status');
const customerPanel = document.getElementById('customer-panel');
const riderPanel = document.getElementById('rider-panel');
const adminPanel = document.getElementById('admin-panel');

const api = async (url, options = {}) => {
  const res = await fetch(url, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(state.token ? { Authorization: `Bearer ${state.token}` } : {}),
      ...(options.headers || {})
    }
  });
  const payload = await res.json();
  if (!res.ok) throw new Error(payload.message || 'Request failed');
  return payload;
};

const updatePanelsByRole = async () => {
  customerPanel.classList.add('hidden');
  riderPanel.classList.add('hidden');
  adminPanel.classList.add('hidden');

  if (!state.user) return;
  authStatus.textContent = `Logged in as ${state.user.name} (${state.user.role})`;

  if (state.user.role === 'customer') {
    customerPanel.classList.remove('hidden');
    initMap();
    await loadCustomerHistory();
  }
  if (state.user.role === 'rider') {
    riderPanel.classList.remove('hidden');
    await loadRiderFeed();
  }
  if (state.user.role === 'admin') {
    adminPanel.classList.remove('hidden');
    await loadAnalytics();
  }
};

const initMap = () => {
  if (state.map) return;

  const defaultCoords = [12.9716, 77.5946];
  state.map = L.map('map').setView(defaultCoords, 16);
  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19,
    attribution: '&copy; OpenStreetMap contributors'
  }).addTo(state.map);

  state.pin = L.marker(defaultCoords, { draggable: true }).addTo(state.map);
  const syncPin = () => {
    const { lat, lng } = state.pin.getLatLng();
    document.getElementById('lat').value = lat.toFixed(6);
    document.getElementById('lng').value = lng.toFixed(6);
  };

  state.pin.on('dragend', syncPin);
  state.map.on('click', (event) => {
    state.pin.setLatLng(event.latlng);
    syncPin();
  });
  syncPin();
};

const loadCustomerHistory = async () => {
  const items = await api('/api/locations/my');
  const container = document.getElementById('customer-history');
  container.innerHTML = items.length ? '' : '<p>No locations saved yet.</p>';

  items.forEach((item) => {
    const div = document.createElement('div');
    div.className = 'item';
    div.innerHTML = `
      <strong>${item.title}</strong> — <code>${item.status}</code><br>
      Confidence score: <strong>${item.confidence_score}</strong><br>
      Orientation: ${item.orientation}<br>
      Instructions: ${item.instructions || 'N/A'}<br>
      Coordinates: ${item.latitude}, ${item.longitude}
      ${item.landmark_image_base64 ? `<br><img class="preview" src="${item.landmark_image_base64}" alt="Landmark">` : ''}
    `;
    container.appendChild(div);
  });
};

const loadRiderFeed = async () => {
  const items = await api('/api/locations/rider-feed');
  const container = document.getElementById('rider-feed');
  container.innerHTML = items.length ? '' : '<p>No locations found.</p>';

  items.forEach((item) => {
    const div = document.createElement('div');
    div.className = 'item';
    div.innerHTML = `
      <strong>${item.title}</strong> by ${item.customer_name}<br>
      Status: <code>${item.status}</code> | Confidence: ${item.confidence_score}<br>
      Instructions: ${item.instructions || 'N/A'}<br>
      <button data-id="${item.id}" data-type="pickup">Verify Pickup</button>
      <button class="secondary" data-id="${item.id}" data-type="drop">Verify Drop</button>
      ${item.landmark_image_base64 ? `<br><img class="preview" src="${item.landmark_image_base64}" alt="Landmark">` : ''}
    `;
    container.appendChild(div);
  });

  container.querySelectorAll('button').forEach((btn) => {
    btn.addEventListener('click', async () => {
      try {
        await api(`/api/locations/${btn.dataset.id}/verify`, {
          method: 'POST',
          body: JSON.stringify({ type: btn.dataset.type, notes: 'Verified via rider app' })
        });
        await loadRiderFeed();
      } catch (error) {
        alert(error.message);
      }
    });
  });
};

const loadAnalytics = async () => {
  const stats = await api('/api/admin/analytics');
  document.getElementById('analytics').innerHTML = `
    <div class="item">Total locations: <strong>${stats.total_locations}</strong></div>
    <div class="item">Verified drops: <strong>${stats.verified_drop}</strong></div>
    <div class="item">Average confidence: <strong>${stats.avg_confidence}</strong></div>
    <div class="item">Completion rate: <strong>${stats.completion_rate}%</strong></div>
  `;
};

document.getElementById('register-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const form = new FormData(event.target);
  try {
    const result = await api('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify(Object.fromEntries(form.entries()))
    });
    state.token = result.token;
    state.user = result.user;
    localStorage.setItem('token', state.token);
    localStorage.setItem('user', JSON.stringify(state.user));
    await updatePanelsByRole();
  } catch (error) {
    authStatus.textContent = error.message;
  }
});

document.getElementById('login-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const form = new FormData(event.target);
  try {
    const result = await api('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(Object.fromEntries(form.entries()))
    });
    state.token = result.token;
    state.user = result.user;
    localStorage.setItem('token', state.token);
    localStorage.setItem('user', JSON.stringify(state.user));
    await updatePanelsByRole();
  } catch (error) {
    authStatus.textContent = error.message;
  }
});

document.getElementById('landmark').addEventListener('change', async (event) => {
  const file = event.target.files?.[0];
  if (!file) {
    state.landmarkImageBase64 = null;
    return;
  }
  const reader = new FileReader();
  reader.onload = () => {
    state.landmarkImageBase64 = reader.result;
  };
  reader.readAsDataURL(file);
});

document.getElementById('set-entry').addEventListener('click', () => {
  if (!state.pin) return;
  const { lat, lng } = state.pin.getLatLng();
  document.getElementById('entryLat').value = lat.toFixed(6);
  document.getElementById('entryLng').value = lng.toFixed(6);
  alert('Entry point captured from current marker location.');
});

document.getElementById('location-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const form = new FormData(event.target);
  const payload = Object.fromEntries(form.entries());
  payload.landmark_image_base64 = state.landmarkImageBase64;
  payload.latitude = Number(payload.latitude);
  payload.longitude = Number(payload.longitude);
  payload.entry_latitude = payload.entry_latitude ? Number(payload.entry_latitude) : null;
  payload.entry_longitude = payload.entry_longitude ? Number(payload.entry_longitude) : null;

  try {
    const response = await api('/api/locations', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
    alert(`Location saved. Confidence score: ${response.confidence_score}`);
    event.target.reset();
    state.landmarkImageBase64 = null;
    await loadCustomerHistory();
  } catch (error) {
    alert(error.message);
  }
});

updatePanelsByRole();
