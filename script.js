document.addEventListener('DOMContentLoaded', () => {
    // DOM Elements
    const chatToggleBtn = document.getElementById('chat-toggle-btn');
    const chatWindow = document.getElementById('chat-window');
    const closeChatBtn = document.getElementById('close-chat-btn');
    const chatInput = document.getElementById('chat-input');
    const sendBtn = document.getElementById('send-btn');
    const voiceBtn = document.getElementById('voice-btn');
    const chatMessages = document.getElementById('chat-messages');
    const recordingStatus = document.getElementById('recording-status');
    const reservationForm = document.querySelector('.reservation-form');

    // Constants
    const N8N_WEBHOOK_URL = 'https://n8n.nexamentia.com/webhook/restaurant-chat';

    // State
    let isRecording = false;
    let mediaRecorder;
    let audioChunks = [];

    // --- Event Listeners ---

    // Toggle Chat
    chatToggleBtn.addEventListener('click', () => {
        chatWindow.classList.toggle('hidden');
        if (!chatWindow.classList.contains('hidden')) {
            chatInput.focus();
        }
    });

    closeChatBtn.addEventListener('click', () => {
        chatWindow.classList.add('hidden');
    });

    // Send Text Message
    sendBtn.addEventListener('click', sendMessage);
    chatInput.addEventListener('keypress', (e) => {
        if (e.key === 'Enter') sendMessage();
    });

    // Voice Recording (Hold to Record or Toggle)
    // Simple Toggle implementation for better UX on desktop
    voiceBtn.addEventListener('click', toggleRecording);

    // Reservation Form Output
    if (reservationForm) {
        reservationForm.addEventListener('submit', handleReservation);
    }


    // --- Functions ---

    function appendMessage(text, sender) {
        const messageDiv = document.createElement('div');
        messageDiv.classList.add('message', sender === 'user' ? 'user-message' : 'bot-message');

        const contentDiv = document.createElement('div');
        contentDiv.classList.add('message-content');
        contentDiv.textContent = text;

        const timeSpan = document.createElement('span');
        timeSpan.classList.add('timestamp');
        const now = new Date();
        timeSpan.textContent = `${now.getHours()}:${now.getMinutes().toString().padStart(2, '0')}`;

        messageDiv.appendChild(contentDiv);
        messageDiv.appendChild(timeSpan); // Append timestamp
        chatMessages.appendChild(messageDiv);

        // Scroll to bottom
        chatMessages.scrollTop = chatMessages.scrollHeight;
    }

    function showTypingIndicator() {
        const typingDiv = document.createElement('div');
        typingDiv.id = 'typing-indicator';
        typingDiv.classList.add('message', 'bot-message');
        typingDiv.innerHTML = '<div class="message-content">Escribiendo... <i class="fas fa-circle-notch fa-spin"></i></div>';
        chatMessages.appendChild(typingDiv);
        chatMessages.scrollTop = chatMessages.scrollHeight;
    }

    function removeTypingIndicator() {
        const typingDiv = document.getElementById('typing-indicator');
        if (typingDiv) typingDiv.remove();
    }

    async function sendMessage() {
        const text = chatInput.value.trim();
        if (!text) return;

        // 1. Display User Message
        appendMessage(text, 'user');
        chatInput.value = '';
        showTypingIndicator();

        try {
            // 2. Send to n8n
            const response = await fetch(N8N_WEBHOOK_URL, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({
                    type: 'chat',
                    message: text
                })
            });

            const data = await response.json();

            // 3. Display Bot Response
            removeTypingIndicator();
            if (data.response) {
                appendMessage(data.response, 'bot');
            } else {
                appendMessage("Lo siento, hubo un error al procesar tu mensaje.", 'bot');
            }

        } catch (error) {
            console.error('Error sending message:', error);
            removeTypingIndicator();
            appendMessage("Error de conexión. Por favor intenta de nuevo.", 'bot');
        }
    }

    async function toggleRecording() {
        if (!isRecording) {
            startRecording();
        } else {
            stopRecording();
        }
    }

    async function startRecording() {
        try {
            const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
            mediaRecorder = new MediaRecorder(stream);
            audioChunks = [];

            mediaRecorder.ondataavailable = (event) => {
                audioChunks.push(event.data);
            };

            mediaRecorder.onstop = sendVoiceMessage;

            mediaRecorder.start();
            isRecording = true;
            voiceBtn.classList.add('recording'); // Pulse effect
            recordingStatus.classList.remove('hidden'); // "Listening..." UI
            chatInput.placeholder = "Grabando...";
            chatInput.disabled = true;

        } catch (err) {
            console.error("Error accessing microphone:", err);
            alert("No se pudo acceder al micrófono. Por favor verifica los permisos.");
        }
    }

    function stopRecording() {
        if (mediaRecorder && isRecording) {
            mediaRecorder.stop();
            isRecording = false;
            voiceBtn.classList.remove('recording');
            recordingStatus.classList.add('hidden');
            chatInput.placeholder = "Escribe o habla...";
            chatInput.disabled = false;
        }
    }

    async function sendVoiceMessage() {
        showTypingIndicator();

        const audioBlob = new Blob(audioChunks, { type: 'audio/webm' }); // webm is standard for MediaRecorder
        const formData = new FormData();
        formData.append('data', audioBlob, 'voice_message.webm'); // 'data' matches binary property in n8n
        formData.append('type', 'voice');

        try {
            const response = await fetch(N8N_WEBHOOK_URL, {
                method: 'POST',
                body: formData // No Content-Type header needed, browser sets it for FormData
            });

            const data = await response.json();

            removeTypingIndicator();
            // Optionally, you could append a "Voice Message Sent" bubble for the user
            appendMessage("🎤 Mensaje de voz enviado", 'user');

            if (data.response) {
                appendMessage(data.response, 'bot');
            } else {
                appendMessage("No entendí el audio, ¿puedes repetirlo?", 'bot');
            }

        } catch (error) {
            console.error('Error sending voice:', error);
            removeTypingIndicator();
            appendMessage("Error al enviar el audio.", 'bot');
        }
    }

    async function handleReservation(e) {
        e.preventDefault();

        const formData = new FormData(reservationForm);
        const reservationData = {};

        // Manual extraction since inputs might not have name attributes yet
        const inputs = reservationForm.querySelectorAll('input');
        if (inputs.length >= 4) {
            reservationData.name = inputs[0].value;
            reservationData.email = inputs[1].value;
            reservationData.phone = inputs[2].value;
            reservationData.date = inputs[3].value;
        }

        const submitBtn = reservationForm.querySelector('button[type="submit"]');
        const originalBtnText = submitBtn.textContent;
        submitBtn.textContent = "Enviando...";
        submitBtn.disabled = true;

        try {
            const response = await fetch(N8N_WEBHOOK_URL, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({
                    type: 'reservation',
                    data: reservationData
                })
            });

            const data = await response.json();

            if (data.status === 'success' || response.ok) {
                alert("¡Solicitud recibida! Te contactaremos pronto para confirmar.");
                reservationForm.reset();
            } else {
                alert("Hubo un problema al enviar la reserva. Por favor intenta de nuevo.");
            }

        } catch (error) {
            console.error('Error sending reservation:', error);
            alert("Error de conexión. Verifica tu internet e inténtalo de nuevo.");
        } finally {
            submitBtn.textContent = originalBtnText;
            submitBtn.disabled = false;
        }
    }
});
