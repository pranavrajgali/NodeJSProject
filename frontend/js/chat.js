// js/chat.js
// Frontend JavaScript for the Chat page
// Handles loading messages, sending messages, editing, and deleting

// ─── CONFIG & STATE ───────────────────────────────────────────────────────────
const API_BASE   = 'http://localhost:5000/api';
let currentUser  = null;   // Logged-in user object
let token        = null;   // JWT token
let editingId    = null;   // ID of message being edited
let deletingId   = null;   // ID of message being deleted
let allMessages  = [];     // Cache of loaded messages

// ─── INITIALIZE PAGE ──────────────────────────────────────────────────────────
window.addEventListener('load', () => {
  // Check if user is logged in
  token       = localStorage.getItem('token');
  const userStr = localStorage.getItem('user');

  if (!token || !userStr) {
    // Not logged in → redirect to login page
    window.location.href = '/index.html';
    return;
  }

  currentUser = JSON.parse(userStr);

  // Update UI with user info
  document.getElementById('sidebar-username').textContent = currentUser.username;
  document.getElementById('user-avatar').textContent = currentUser.username.charAt(0).toUpperCase();

  // Load all messages
  loadAllMessages();

  // Set up character counter for textarea
  setupCharCounter();

  // Auto-resize textarea
  setupTextareaResize();
});

// ─── HELPER: Make authenticated API requests ───────────────────────────────────
// All API calls need the Authorization header with JWT token
async function apiRequest(endpoint, options = {}) {
  const defaultHeaders = {
    'Content-Type': 'application/json',
    'Authorization': `Bearer ${token}`  // Attach JWT token
  };

  const response = await fetch(`${API_BASE}${endpoint}`, {
    ...options,
    headers: { ...defaultHeaders, ...options.headers }
  });

  // If token expired or invalid, redirect to login
  if (response.status === 401) {
    localStorage.clear();
    window.location.href = '/index.html';
    return null;
  }

  return response;
}

// ─── LOAD ALL MESSAGES ────────────────────────────────────────────────────────
async function loadAllMessages() {
  setActiveNav('btn-all-msgs');
  document.getElementById('chat-heading').textContent = 'Global Chat';
  showLoadingState();

  try {
    const response = await apiRequest('/messages');
    if (!response) return;

    const data = await response.json();

    if (!response.ok) {
      showNotification(data.message || 'Failed to load messages.', 'error');
      return;
    }

    allMessages = data.data;
    renderMessages(allMessages);
    updateMsgCount(data.count);

  } catch (error) {
    showNotification('Cannot connect to server.', 'error');
    console.error('Load messages error:', error);
    hideLoadingState();
  }
}

// ─── LOAD MY MESSAGES ─────────────────────────────────────────────────────────
async function loadMyMessages() {
  setActiveNav('btn-my-msgs');
  document.getElementById('chat-heading').textContent = 'My Messages';
  showLoadingState();

  try {
    const response = await apiRequest('/messages/my');
    if (!response) return;

    const data = await response.json();

    if (!response.ok) {
      showNotification(data.message || 'Failed to load your messages.', 'error');
      return;
    }

    allMessages = data.data;
    renderMessages(allMessages);
    updateMsgCount(data.count);

  } catch (error) {
    showNotification('Cannot connect to server.', 'error');
    hideLoadingState();
  }
}

// ─── REFRESH MESSAGES ─────────────────────────────────────────────────────────
function refreshMessages() {
  const heading = document.getElementById('chat-heading').textContent;
  if (heading === 'My Messages') {
    loadMyMessages();
  } else {
    loadAllMessages();
  }
}

// ─── RENDER MESSAGES ──────────────────────────────────────────────────────────
function renderMessages(messages) {
  const container = document.getElementById('messages-container');

  // Hide loading state
  hideLoadingState();

  if (messages.length === 0) {
    // Show empty state
    container.innerHTML = `
      <div class="empty-state">
        <div class="empty-icon">💭</div>
        <p>No messages yet. Be the first to say something!</p>
      </div>
    `;
    return;
  }

  // Build HTML for all messages
  const html = messages.map(msg => buildMessageHTML(msg)).join('');
  container.innerHTML = html;

  // Scroll to the bottom (latest messages)
  scrollToBottom();
}

// ─── BUILD A SINGLE MESSAGE HTML ──────────────────────────────────────────────
function buildMessageHTML(msg) {
  const isOwnMessage = msg.user_id === currentUser.id;
  const timeFormatted = formatTime(msg.created_at);
  const wasEdited = msg.updated_at !== msg.created_at;

  // Escape HTML to prevent XSS attacks
  const safeContent  = escapeHTML(msg.content);
  const safeUsername = escapeHTML(msg.username);

  return `
    <div class="message-item ${isOwnMessage ? 'own-message' : ''}" data-id="${msg.id}">
      <div class="message-meta">
        <div style="display:flex; align-items:center; gap:8px;">
          <span class="message-author">${safeUsername}</span>
          ${wasEdited ? '<span class="message-edited">(edited)</span>' : ''}
        </div>
        <div style="display:flex; align-items:center; gap:8px;">
          <span class="message-time">${timeFormatted}</span>
          ${isOwnMessage ? `
            <div class="message-actions">
              <button class="btn-msg-action" onclick="openEditModal(${msg.id}, '${escapeForAttr(msg.content)}')">Edit</button>
              <button class="btn-msg-action delete" onclick="openDeleteModal(${msg.id})">Delete</button>
            </div>
          ` : ''}
        </div>
      </div>
      <div class="message-content">${safeContent}</div>
    </div>
  `;
}

// ─── SEND A NEW MESSAGE ───────────────────────────────────────────────────────
async function sendMessage() {
  const textarea = document.getElementById('message-input');
  const content  = textarea.value.trim();

  if (!content) return;
  if (content.length > 1000) {
    showNotification('Message too long (max 1000 characters).', 'error');
    return;
  }

  // Disable send button during request
  const sendBtn = document.getElementById('btn-send');
  sendBtn.disabled = true;

  try {
    const response = await apiRequest('/messages', {
      method: 'POST',
      body: JSON.stringify({ content })
    });
    if (!response) return;

    const data = await response.json();

    if (!response.ok) {
      showNotification(data.message || 'Failed to send message.', 'error');
      return;
    }

    // Clear the input
    textarea.value = '';
    updateCharCounter(0);
    textarea.style.height = 'auto';

    // Add the new message to the list and re-render
    allMessages.push(data.data);
    if (data.ai_message) {
      allMessages.push(data.ai_message);
    }
    renderMessages(allMessages);
    updateMsgCount(allMessages.length);

  } catch (error) {
    showNotification('Cannot connect to server.', 'error');
    console.error('Send message error:', error);
  } finally {
    sendBtn.disabled = false;
    textarea.focus();
  }
}

// ─── EDIT MODAL FUNCTIONS ─────────────────────────────────────────────────────
function openEditModal(messageId, currentContent) {
  editingId = messageId;
  document.getElementById('edit-content').value = currentContent;
  document.getElementById('edit-error').classList.add('hidden');
  document.getElementById('edit-modal').classList.remove('hidden');
  // Focus the textarea
  setTimeout(() => document.getElementById('edit-content').focus(), 100);
}

function closeEditModal() {
  document.getElementById('edit-modal').classList.add('hidden');
  editingId = null;
}

async function saveEdit() {
  const newContent = document.getElementById('edit-content').value.trim();
  const errorEl    = document.getElementById('edit-error');

  if (!newContent) {
    errorEl.textContent = 'Message cannot be empty.';
    errorEl.classList.remove('hidden');
    return;
  }

  try {
    const response = await apiRequest(`/messages/${editingId}`, {
      method: 'PUT',
      body: JSON.stringify({ content: newContent })
    });
    if (!response) return;

    const data = await response.json();

    if (!response.ok) {
      errorEl.textContent = data.message || 'Update failed.';
      errorEl.classList.remove('hidden');
      return;
    }

    // Update the message in our local cache
    const index = allMessages.findIndex(m => m.id === editingId);
    if (index !== -1) {
      allMessages[index] = data.data;
    }

    closeEditModal();
    renderMessages(allMessages);
    showNotification('Message updated successfully!', 'success');

  } catch (error) {
    errorEl.textContent = 'Cannot connect to server.';
    errorEl.classList.remove('hidden');
  }
}

// ─── DELETE MODAL FUNCTIONS ───────────────────────────────────────────────────
function openDeleteModal(messageId) {
  deletingId = messageId;
  document.getElementById('delete-modal').classList.remove('hidden');
}

function closeDeleteModal() {
  document.getElementById('delete-modal').classList.add('hidden');
  deletingId = null;
}

async function confirmDelete() {
  try {
    const response = await apiRequest(`/messages/${deletingId}`, {
      method: 'DELETE'
    });
    if (!response) return;

    const data = await response.json();

    if (!response.ok) {
      showNotification(data.message || 'Delete failed.', 'error');
      closeDeleteModal();
      return;
    }

    // Remove the message from our local cache
    allMessages = allMessages.filter(m => m.id !== deletingId);

    closeDeleteModal();
    renderMessages(allMessages);
    updateMsgCount(allMessages.length);
    showNotification('Message deleted successfully!', 'success');

  } catch (error) {
    showNotification('Cannot connect to server.', 'error');
    closeDeleteModal();
  }
}

// ─── LOGOUT ───────────────────────────────────────────────────────────────────
function handleLogout() {
  localStorage.removeItem('token');
  localStorage.removeItem('user');
  window.location.href = '/index.html';
}

// ─── UI HELPERS ───────────────────────────────────────────────────────────────
function showLoadingState() {
  const container = document.getElementById('messages-container');
  container.innerHTML = `
    <div class="loading-state">
      <div class="loading-spinner"></div>
      <p>Loading messages...</p>
    </div>
  `;
}

function hideLoadingState() {
  // Loading state is replaced by renderMessages, nothing needed
}

function scrollToBottom() {
  const container = document.getElementById('messages-container');
  container.scrollTop = container.scrollHeight;
}

function updateMsgCount(count) {
  document.getElementById('msg-count').textContent = `${count} message${count !== 1 ? 's' : ''}`;
}

function setActiveNav(btnId) {
  document.querySelectorAll('.nav-item').forEach(btn => btn.classList.remove('active'));
  document.getElementById(btnId).classList.add('active');
}

// Show notification bar at top of chat
function showNotification(message, type = 'error') {
  const el = document.getElementById('chat-notification');
  el.textContent = message;
  el.className = `chat-notification ${type}`;
  el.classList.remove('hidden');
  // Auto-hide after 3 seconds
  setTimeout(() => el.classList.add('hidden'), 3000);
}

// ─── CHARACTER COUNTER ────────────────────────────────────────────────────────
function setupCharCounter() {
  const textarea = document.getElementById('message-input');
  textarea.addEventListener('input', () => {
    updateCharCounter(textarea.value.length);
  });
}

function updateCharCounter(length) {
  const counter = document.getElementById('char-counter');
  counter.textContent = `${length}/1000`;
  if (length > 900) {
    counter.classList.add('warning');
  } else {
    counter.classList.remove('warning');
  }
}

// ─── AUTO-RESIZE TEXTAREA ─────────────────────────────────────────────────────
function setupTextareaResize() {
  const textarea = document.getElementById('message-input');
  textarea.addEventListener('input', () => {
    textarea.style.height = 'auto';
    textarea.style.height = Math.min(textarea.scrollHeight, 120) + 'px';
  });

  // Enter to send, Shift+Enter for new line
  textarea.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault(); // Prevent new line
      sendMessage();
    }
  });
}

// ─── UTILITY: Escape HTML to prevent XSS ─────────────────────────────────────
function escapeHTML(str) {
  const div = document.createElement('div');
  div.appendChild(document.createTextNode(str));
  return div.innerHTML;
}

// Escape for use inside HTML attribute (onclick)
function escapeForAttr(str) {
  return str.replace(/'/g, "\\'").replace(/"/g, '&quot;').replace(/\n/g, '\\n');
}

// ─── FORMAT TIMESTAMP ─────────────────────────────────────────────────────────
function formatTime(isoString) {
  const date = new Date(isoString);
  const now  = new Date();
  const diff = now - date; // milliseconds

  // Less than 1 minute ago
  if (diff < 60000) return 'just now';

  // Less than 1 hour ago
  if (diff < 3600000) {
    const mins = Math.floor(diff / 60000);
    return `${mins}m ago`;
  }

  // Less than 24 hours ago
  if (diff < 86400000) {
    return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  }

  // Older
  return date.toLocaleDateString([], { month: 'short', day: 'numeric' });
}

// Close modals when clicking outside
document.addEventListener('click', (e) => {
  if (e.target.id === 'edit-modal')   closeEditModal();
  if (e.target.id === 'delete-modal') closeDeleteModal();
});
