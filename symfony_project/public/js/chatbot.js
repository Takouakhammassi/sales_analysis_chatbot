document.addEventListener('DOMContentLoaded', () => {
    const thread = document.getElementById('chat-thread');
    const empty = document.getElementById('chat-empty');
    const input = document.getElementById('user-input');
    const sendBtn = document.getElementById('send-message');
    const deleteConvBtn = document.getElementById('delete-conversation');
    const modal = document.getElementById('confirm-delete-modal');
    const cancelDelete = document.getElementById('cancel-delete');
    const confirmDelete = document.getElementById('confirm-delete');
    const toast = document.getElementById('toast');
    const newConvBtn = document.getElementById('new-conversation');
    const convList = document.getElementById('conv-list');
    const chatTitle = document.getElementById('chat-title');

    let activeConversationId = window.CHATBOT_CONFIG.activeConversationId;

    function showToast(text) {
        toast.textContent = text;
        toast.classList.add('show');
        setTimeout(() => toast.classList.remove('show'), 2500);
    }

    function formatTime(dateStr) {
        const d = dateStr ? new Date(dateStr.replace(' ', 'T')) : new Date();
        if (isNaN(d)) return '';
        return d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
    }

    function escapeHtml(str) {
        const div = document.createElement('div');
        div.textContent = str;
        return div.innerHTML;
    }

    function appendMessage({ id, sender, message, created_at, thinking = false }) {
        empty.style.display = 'none';

        const row = document.createElement('div');
        row.className = `msg-row ${sender === 'user' ? 'from-user' : 'from-bot'}`;
        if (id) row.dataset.messageId = id;

        const avatar = document.createElement('div');
        avatar.className = 'msg-avatar' + (sender === 'chatbot' ? ' bot-avatar' : '');
        avatar.textContent = sender === 'user' ? '🙂' : '🤖';
        if (thinking) avatar.classList.add('is-thinking');

        const col = document.createElement('div');

        const bubble = document.createElement('div');
        bubble.className = 'msg-bubble';
        bubble.innerHTML = escapeHtml(message);

        const time = document.createElement('span');
        time.className = 'msg-time';
        time.textContent = formatTime(created_at);

        col.appendChild(bubble);
        col.appendChild(time);

        if (sender === 'user' && id) {
            const del = document.createElement('button');
            del.className = 'msg-delete';
            del.textContent = 'Supprimer';
            del.addEventListener('click', () => deleteMessage(id, row));
            col.appendChild(del);
        }

        row.appendChild(avatar);
        row.appendChild(col);
        thread.appendChild(row);
        thread.scrollTop = thread.scrollHeight;

        return row;
    }

    async function loadHistory(conversationId) {
        if (!conversationId) return;
        try {
            const res = await fetch(`/chatbot/conversations/${conversationId}/messages`);
            const history = await res.json();
            thread.querySelectorAll('.msg-row').forEach(r => r.remove());
            if (history.length === 0) {
                empty.style.display = '';
            } else {
                history.forEach(msg => appendMessage(msg));
            }
        } catch (e) {
            showToast("Impossible de charger l'historique.");
        }
    }

    function setActiveInSidebar(conversationId) {
        convList.querySelectorAll('.conv-item').forEach(item => {
            item.classList.toggle('active', parseInt(item.dataset.convId, 10) === conversationId);
        });
    }

    function prependConversationToSidebar(id, title) {
        const emptyHint = convList.querySelector('.conv-empty-hint');
        if (emptyHint) emptyHint.remove();

        const a = document.createElement('a');
        a.href = `/chatbot/${id}`;
        a.className = 'conv-item active';
        a.dataset.convId = id;
        a.innerHTML = `<span class="conv-title"></span><button class="conv-delete" type="button" title="Supprimer">✕</button>`;
        a.querySelector('.conv-title').textContent = title;
        a.querySelector('.conv-delete').addEventListener('click', (e) => onDeleteConvClick(e, id));
        convList.insertBefore(a, convList.firstChild);
    }

    function updateConversationTitleInSidebar(id, title) {
        const item = convList.querySelector(`.conv-item[data-conv-id="${id}"] .conv-title`);
        if (item) item.textContent = title;
        chatTitle.textContent = title;
    }

    async function ensureConversation() {
        if (activeConversationId) return activeConversationId;

        const res = await fetch('/chatbot/conversations/new', { method: 'POST' });
        const data = await res.json();
        activeConversationId = data.id;

        window.history.pushState({}, '', `/chatbot/${activeConversationId}`);
        prependConversationToSidebar(activeConversationId, data.title);
        deleteConvBtn.style.display = '';

        return activeConversationId;
    }

    async function sendMessage() {
        const text = input.value.trim();
        if (!text) return;

        input.value = '';
        input.style.height = 'auto';

        const conversationId = await ensureConversation();

        appendMessage({ sender: 'user', message: text });
        const thinkingRow = appendMessage({ sender: 'chatbot', message: '…', thinking: true });

        try {
            const res = await fetch(`/chatbot/conversations/${conversationId}/messages`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ question: text }),
            });
            const data = await res.json();

            thinkingRow.remove();

            if (res.ok && data.response) {
                appendMessage({ id: data.id, sender: 'chatbot', message: data.response });
                if (data.conversation_title) {
                    updateConversationTitleInSidebar(conversationId, data.conversation_title);
                }
            } else {
                appendMessage({ sender: 'chatbot', message: data.error || "Une erreur est survenue." });
            }
        } catch (e) {
            thinkingRow.remove();
            appendMessage({ sender: 'chatbot', message: "Connexion à l'assistant impossible. Réessayez plus tard." });
        }
    }

    async function deleteMessage(id, row) {
        row.classList.add('deleting');
        try {
            const res = await fetch(`/chatbot/messages/${id}`, { method: 'DELETE' });
            if (res.ok) {
                row.remove();
            } else {
                row.classList.remove('deleting');
                showToast('Suppression impossible.');
            }
        } catch (e) {
            row.classList.remove('deleting');
            showToast('Suppression impossible.');
        }
    }

    async function onDeleteConvClick(e, id) {
        e.preventDefault();
        e.stopPropagation();
        try {
            const res = await fetch(`/chatbot/conversations/${id}`, { method: 'DELETE' });
            if (res.ok) {
                const item = convList.querySelector(`.conv-item[data-conv-id="${id}"]`);
                if (item) item.remove();
                if (id === activeConversationId) {
                    window.location.href = '/chatbot';
                } else if (convList.children.length === 0) {
                    convList.innerHTML = '<div class="conv-empty-hint">Aucune conversation pour l\'instant. Cliquez "Nouvelle conversation" ou écrivez directement un message.</div>';
                }
            } else {
                showToast('Suppression impossible.');
            }
        } catch (err) {
            showToast('Suppression impossible.');
        }
    }

    convList.querySelectorAll('[data-delete-conv]').forEach(btn => {
        const id = parseInt(btn.dataset.deleteConv, 10);
        btn.addEventListener('click', (e) => onDeleteConvClick(e, id));
    });

    newConvBtn.addEventListener('click', () => {
        if (!activeConversationId) {
            input.focus();
            return;
        }
        activeConversationId = null;
        thread.querySelectorAll('.msg-row').forEach(r => r.remove());
        empty.style.display = '';
        chatTitle.textContent = 'Nouvelle conversation';
        deleteConvBtn.style.display = 'none';
        convList.querySelectorAll('.conv-item').forEach(item => item.classList.remove('active'));
        window.history.pushState({}, '', '/chatbot');
        input.focus();
    });

    sendBtn.addEventListener('click', sendMessage);
    input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            sendMessage();
        }
    });
    input.addEventListener('input', () => {
        input.style.height = 'auto';
        input.style.height = Math.min(input.scrollHeight, 120) + 'px';
    });

    document.querySelectorAll('.suggestion-chip').forEach(chip => {
        chip.addEventListener('click', () => {
            input.value = chip.textContent;
            sendMessage();
        });
    });

    deleteConvBtn.addEventListener('click', () => modal.classList.add('open'));
    cancelDelete.addEventListener('click', () => modal.classList.remove('open'));

    confirmDelete.addEventListener('click', async () => {
        if (!activeConversationId) { modal.classList.remove('open'); return; }
        try {
            const res = await fetch(`/chatbot/conversations/${activeConversationId}`, { method: 'DELETE' });
            if (res.ok) {
                window.location.href = '/chatbot';
                return;
            }
            showToast('Suppression impossible.');
        } catch (e) {
            showToast('Suppression impossible.');
        }
        modal.classList.remove('open');
    });

    // Chargement initial
    if (activeConversationId) {
        loadHistory(activeConversationId);
    }
});
