/* ===========================
   with メッセージ生成 PWA - Main App Logic
   =========================== */

// ===========================
// Constants
// ===========================
const GEMINI_API_URL = 'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent';

const TONE_LABELS = {
    'casual-polite': 'カジュアルだけど丁寧な',
    'casual': 'フランクでカジュアルな',
    'polite': '丁寧で礼儀正しい',
    'humor': 'ユーモアを交えた楽しい',
    'intellectual': '知的で落ち着いた'
};

// ===========================
// State
// ===========================
let currentImageBase64 = null;
let currentImageMimeType = null;
let lastProfileInfo = null;

// ===========================
// DOM References
// ===========================
const $ = (sel) => document.querySelector(sel);
const setupScreen = $('#setup-screen');
const mainScreen = $('#main-screen');
const apiKeyInput = $('#api-key-input');
const saveKeyBtn = $('#save-key-btn');
const toggleKeyBtn = $('#toggle-key-visibility');
const uploadArea = $('#upload-area');
const uploadPlaceholder = $('#upload-placeholder');
const previewImage = $('#preview-image');
const fileInput = $('#file-input');
const optionsArea = $('#options-area');
const toneSelect = $('#tone-select');
const generateBtn = $('#generate-btn');
const btnText = $('.btn-text');
const btnLoading = $('.btn-loading');
const resultArea = $('#result-area');
const messageOutput = $('#message-output');
const charCount = $('#char-count');
const copyBtn = $('#copy-btn');
const copyText = $('#copy-text');
const regenerateBtn = $('#regenerate-btn');
const copyToast = $('#copy-toast');
const profileArea = $('#profile-area');
const toggleProfileBtn = $('#toggle-profile');
const profileContent = $('#profile-content');
const profileData = $('#profile-data');
const settingsBtn = $('#settings-btn');
const settingsModal = $('#settings-modal');
const settingsApiKey = $('#settings-api-key');
const settingsToggleKey = $('#settings-toggle-key');
const msgLength = $('#msg-length');
const msgLengthValue = $('#msg-length-value');
const settingsSaveBtn = $('#settings-save-btn');
const settingsCancelBtn = $('#settings-cancel-btn');

// ===========================
// Initialization
// ===========================
async function init() {
    // Register service worker
    if ('serviceWorker' in navigator) {
        try {
            const reg = await navigator.serviceWorker.register('./sw.js');
            console.log('SW registered:', reg.scope);
        } catch (err) {
            console.error('SW registration failed:', err);
        }
    }

    // Check for saved API key
    const savedKey = localStorage.getItem('gemini_api_key');
    if (savedKey) {
        showMainScreen();
    } else {
        showSetupScreen();
    }

    // Check for shared image
    if (window.location.search.includes('shared=1')) {
        await loadSharedImage();
        // Clean URL
        history.replaceState(null, '', './index.html');
    }

    // Event listeners
    setupEventListeners();
}

function setupEventListeners() {
    // Setup screen
    saveKeyBtn.addEventListener('click', saveApiKey);
    toggleKeyBtn.addEventListener('click', () => togglePasswordVisibility(apiKeyInput));
    apiKeyInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') saveApiKey(); });

    // Upload
    uploadArea.addEventListener('click', () => fileInput.click());
    fileInput.addEventListener('change', handleFileSelect);

    // Drag and drop (for desktop testing)
    uploadArea.addEventListener('dragover', (e) => {
        e.preventDefault();
        uploadArea.classList.add('dragover');
    });
    uploadArea.addEventListener('dragleave', () => uploadArea.classList.remove('dragover'));
    uploadArea.addEventListener('drop', handleDrop);

    // Generate
    generateBtn.addEventListener('click', generateMessage);

    // Result actions
    copyBtn.addEventListener('click', copyMessage);
    regenerateBtn.addEventListener('click', generateMessage);

    // Profile toggle
    toggleProfileBtn.addEventListener('click', toggleProfile);

    // Settings
    settingsBtn.addEventListener('click', openSettings);
    settingsSaveBtn.addEventListener('click', saveSettings);
    settingsCancelBtn.addEventListener('click', closeSettings);
    settingsModal.querySelector('.modal-backdrop').addEventListener('click', closeSettings);
    settingsToggleKey.addEventListener('click', () => togglePasswordVisibility(settingsApiKey));
    msgLength.addEventListener('input', () => {
        msgLengthValue.textContent = `${msgLength.value}文字`;
    });
}

// ===========================
// Screen Management
// ===========================
function showSetupScreen() {
    setupScreen.classList.remove('hidden');
    mainScreen.classList.add('hidden');
}

function showMainScreen() {
    setupScreen.classList.add('hidden');
    mainScreen.classList.remove('hidden');
}

// ===========================
// API Key Management
// ===========================
function saveApiKey() {
    const key = apiKeyInput.value.trim();
    if (!key) {
        shakeElement(apiKeyInput);
        return;
    }
    localStorage.setItem('gemini_api_key', key);
    showMainScreen();
}

function togglePasswordVisibility(inputEl) {
    inputEl.type = inputEl.type === 'password' ? 'text' : 'password';
}

// ===========================
// Image Handling
// ===========================
function handleFileSelect(e) {
    const file = e.target.files[0];
    if (file) loadImage(file);
}

function handleDrop(e) {
    e.preventDefault();
    uploadArea.classList.remove('dragover');
    const file = e.dataTransfer.files[0];
    if (file && file.type.startsWith('image/')) {
        loadImage(file);
    }
}

function loadImage(file) {
    currentImageMimeType = file.type;
    const reader = new FileReader();
    reader.onload = (e) => {
        const dataUrl = e.target.result;
        currentImageBase64 = dataUrl.split(',')[1];
        previewImage.src = dataUrl;
        previewImage.classList.remove('hidden');
        uploadPlaceholder.classList.add('hidden');
        optionsArea.classList.remove('hidden');
        // Reset result
        resultArea.classList.add('hidden');
        profileArea.classList.add('hidden');
    };
    reader.readAsDataURL(file);
}

async function loadSharedImage() {
    try {
        const cache = await caches.open('shared-images');
        const response = await cache.match('/shared-image');
        if (response) {
            const blob = await response.blob();
            const file = new File([blob], 'shared-screenshot.png', { type: blob.type || 'image/png' });
            loadImage(file);
            // Clean up cache
            await cache.delete('/shared-image');
        }
    } catch (err) {
        console.error('Failed to load shared image:', err);
    }
}

// ===========================
// Gemini API
// ===========================
async function generateMessage() {
    if (!currentImageBase64) return;

    const apiKey = localStorage.getItem('gemini_api_key');
    if (!apiKey) {
        showSetupScreen();
        return;
    }

    setLoading(true);

    const tone = TONE_LABELS[toneSelect.value] || 'カジュアルで丁寧な';
    const maxLength = localStorage.getItem('msg_length') || 100;

    const prompt = buildPrompt(tone, maxLength);

    try {
        const response = await fetch(`${GEMINI_API_URL}?key=${apiKey}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                contents: [{
                    parts: [
                        {
                            inlineData: {
                                mimeType: currentImageMimeType || 'image/png',
                                data: currentImageBase64
                            }
                        },
                        { text: prompt }
                    ]
                }],
                generationConfig: {
                    temperature: 0.9,
                    topP: 0.95,
                    maxOutputTokens: 1024
                }
            })
        });

        if (!response.ok) {
            const errData = await response.json().catch(() => ({}));
            throw new Error(errData.error?.message || `API Error: ${response.status}`);
        }

        const data = await response.json();
        const text = data.candidates?.[0]?.content?.parts?.[0]?.text;

        if (!text) throw new Error('メッセージの生成に失敗しました');

        // Parse response
        const parsed = parseResponse(text);
        displayResult(parsed);

    } catch (err) {
        console.error('API Error:', err);
        showError(err.message);
    } finally {
        setLoading(false);
    }
}

function buildPrompt(tone, maxLength) {
    return `あなたはマッチングアプリ「with」の初回メッセージ作成アシスタントです。

このスクリーンショットはマッチングアプリ「with」のプロフィール画面です。

【タスク】
1. まずプロフィール情報を読み取ってください
2. 次に、読み取った情報を元に初回メッセージを作成してください

【メッセージ作成ルール】
- ${tone}トーンで書くこと
- 相手の趣味・興味・写真の特徴に具体的に触れること
- 自然な質問を1つ含めること
- ${maxLength}文字前後にすること
- コピペ感のない自然な文面にすること
- 絵文字は1〜2個まで
- 「いいねありがとうございます」は使わないこと
- 挨拶は「はじめまして！」から始めること

【出力フォーマット】
以下のフォーマットで出力してください：

===PROFILE===
名前: (読み取れた名前)
年齢: (読み取れた年齢)
居住地: (読み取れた場所)
職業: (読み取れた職業)
趣味・興味: (読み取れた趣味をカンマ区切りで)
写真の特徴: (写真から読み取れる特徴)
自己紹介の要点: (自己紹介の主なポイント)
===END_PROFILE===

===MESSAGE===
(ここに生成したメッセージ)
===END_MESSAGE===`;
}

function parseResponse(text) {
    const result = { profile: '', message: '' };

    // Extract profile
    const profileMatch = text.match(/===PROFILE===([\s\S]*?)===END_PROFILE===/);
    if (profileMatch) {
        result.profile = profileMatch[1].trim();
    }

    // Extract message
    const messageMatch = text.match(/===MESSAGE===([\s\S]*?)===END_MESSAGE===/);
    if (messageMatch) {
        result.message = messageMatch[1].trim();
    } else {
        // Fallback: if format not followed, use the whole text
        result.message = text.replace(/===.*?===/g, '').trim();
    }

    return result;
}

// ===========================
// UI Updates
// ===========================
function displayResult(parsed) {
    // Show message
    messageOutput.textContent = parsed.message;
    charCount.textContent = `${parsed.message.length}文字`;
    resultArea.classList.remove('hidden');

    // Show profile info
    if (parsed.profile) {
        lastProfileInfo = parsed.profile;
        profileData.textContent = parsed.profile;
        profileArea.classList.remove('hidden');
    }

    // Auto-copy to clipboard
    autoCopy(parsed.message);

    // Scroll to result
    resultArea.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

async function autoCopy(text) {
    try {
        await navigator.clipboard.writeText(text);
        showToast();
    } catch (err) {
        // Clipboard API may fail without user gesture on some browsers
        console.log('Auto-copy failed, manual copy available');
    }
}

async function copyMessage() {
    const text = messageOutput.textContent;
    try {
        await navigator.clipboard.writeText(text);
        copyText.textContent = '✅ コピーしました！';
        showToast();
        setTimeout(() => { copyText.textContent = '📋 コピーする'; }, 2000);
    } catch (err) {
        // Fallback: select text
        const range = document.createRange();
        range.selectNodeContents(messageOutput);
        const sel = window.getSelection();
        sel.removeAllRanges();
        sel.addRange(range);
        alert('テキストを選択しました。長押しでコピーしてください。');
    }
}

function showToast() {
    copyToast.classList.remove('hidden');
    copyToast.classList.add('show');
    setTimeout(() => {
        copyToast.classList.remove('show');
        setTimeout(() => copyToast.classList.add('hidden'), 400);
    }, 3000);
}

function setLoading(loading) {
    generateBtn.disabled = loading;
    btnText.classList.toggle('hidden', loading);
    btnLoading.classList.toggle('hidden', !loading);
}

function showError(message) {
    messageOutput.textContent = `❌ エラー: ${message}`;
    charCount.textContent = '';
    resultArea.classList.remove('hidden');
}

function shakeElement(el) {
    el.style.animation = 'none';
    el.offsetHeight; // trigger reflow
    el.style.animation = 'shake 0.4s ease';
    setTimeout(() => { el.style.animation = ''; }, 400);
}

// ===========================
// Profile Toggle
// ===========================
function toggleProfile() {
    profileContent.classList.toggle('hidden');
    toggleProfileBtn.querySelector('.chevron').classList.toggle('open');
}

// ===========================
// Settings
// ===========================
function openSettings() {
    settingsApiKey.value = localStorage.getItem('gemini_api_key') || '';
    msgLength.value = localStorage.getItem('msg_length') || 100;
    msgLengthValue.textContent = `${msgLength.value}文字`;
    settingsModal.classList.remove('hidden');
}

function closeSettings() {
    settingsModal.classList.add('hidden');
}

function saveSettings() {
    const key = settingsApiKey.value.trim();
    if (key) {
        localStorage.setItem('gemini_api_key', key);
    }
    localStorage.setItem('msg_length', msgLength.value);
    closeSettings();
}

// ===========================
// Start
// ===========================
document.addEventListener('DOMContentLoaded', init);
