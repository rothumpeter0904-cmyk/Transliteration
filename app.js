/**
 * INDSI — Main Application Controller
 * Bootstraps all modules and coordinates UI interactions.
 */

import { performOCR, applyImageFilters, detectBlurScore, warpPerspective } from './modules/ocr.js';
import { transliterate, detectScript, SCRIPTS } from './modules/transliterate.js';
import { speak, stopSpeaking } from './modules/tts.js';
import {
    getUserLocation,
    getClosestRegion,
    validateAndCorrectPlace,
    addPlaceNameEntry,
    removePlaceNameEntry,
    placeDictionary
} from './modules/location.js';
import {
    getHistory,
    saveScanRecord,
    deleteScanRecord,
    clearAllHistory,
    exportToCSV,
    exportToExcel,
    printPDFReport,
    downloadFile
} from './modules/history.js';
import { renderAnalytics } from './modules/analytics.js';

/* ─────────────────────────────────────────────────────────
   STATE
───────────────────────────────────────────────────────── */
const state = {
    cameraStream: null,
    currentImageDataURL: null,
    ocrResult: null,
    lastGPS: { lat: null, lng: null },
    customRules: JSON.parse(localStorage.getItem('indsi_custom_rules') || '[]'),
    isProcessingMode: false, // false = Edge, true = Cloud
    isOfflineMode: false,
    isTouristMode: false,
    perspectiveCorners: {
        tl: { x: 0.05, y: 0.05 },
        tr: { x: 0.95, y: 0.05 },
        bl: { x: 0.05, y: 0.95 },
        br: { x: 0.95, y: 0.95 }
    },
    perspectiveActive: false,
    activeDragCorner: null,
    batchQueue: [],
    activeTab: 'scanner'
};

/* ─────────────────────────────────────────────────────────
   DOM REFS
───────────────────────────────────────────────────────── */
const $ = id => document.getElementById(id);

const canvas            = $('processed-canvas');
const video             = $('camera-stream');
const dropZone          = $('image-drop-zone');
const fileInput         = $('file-input');
const perspOverlay      = $('perspective-ui-overlay');
const scanningLaser     = $('scanning-laser');

const detectedBox       = $('detected-text-box');
const transliteratedBox = $('transliterated-text-box');
const confidenceVal     = $('confidence-val');
const ocrTimeBadge      = $('ocr-time-badge');
const diagBlur          = $('diag-blur');
const diagLines         = $('diag-lines');
const diagRotation      = $('diag-rotation');

const geoCoordinates    = $('geo-coordinates');
const geoPlaceMatch     = $('geo-place-match');
const btnOpenMaps       = $('btn-open-maps');

const srcLangSelect     = $('src-lang-select');
const targetLangSelect  = $('target-lang-select');

const btnToggleCamera   = $('btn-toggle-camera');
const btnCapture        = $('btn-capture');
const btnCropToggle     = $('btn-crop-toggle');
const btnResetImage     = $('btn-reset-image');
const cameraSelect      = $('camera-select');

/* ─────────────────────────────────────────────────────────
   INIT
───────────────────────────────────────────────────────── */
window.addEventListener('DOMContentLoaded', () => {
    lucide.createIcons();
    initTheme();
    initTabs();
    initCamera();
    initDropZone();
    initSliders();
    initPerspectiveDrag();
    initGeoButtons();
    initResultActions();
    initBatchProcessing();
    initHistoryTab();
    initSettingsTab();
    initModals();
    initNetworkStatus();
    renderHistoryTable();
    renderPlaceDictUI();
    renderCustomRulesTable();
    renderAnalytics();
});

/* ─────────────────────────────────────────────────────────
   THEME
───────────────────────────────────────────────────────── */
function initTheme() {
    const saved = localStorage.getItem('indsi_theme') || 'dark';
    document.documentElement.setAttribute('data-theme', saved);
    updateThemeIcon(saved);

    $('theme-toggle').addEventListener('click', () => {
        const current = document.documentElement.getAttribute('data-theme');
        const next = current === 'dark' ? 'light' : 'dark';
        document.documentElement.setAttribute('data-theme', next);
        localStorage.setItem('indsi_theme', next);
        updateThemeIcon(next);
    });
}

function updateThemeIcon(theme) {
    const btn = $('theme-toggle');
    btn.innerHTML = theme === 'dark'
        ? '<i data-lucide="sun"></i>'
        : '<i data-lucide="moon"></i>';
    lucide.createIcons();
}

/* ─────────────────────────────────────────────────────────
   TABS
───────────────────────────────────────────────────────── */
function initTabs() {
    const navBtns = document.querySelectorAll('.nav-btn');
    navBtns.forEach(btn => {
        btn.addEventListener('click', () => {
            const tab = btn.dataset.tab;
            activateTab(tab);
        });
    });
}

function activateTab(tab) {
    state.activeTab = tab;

    // Nav buttons
    document.querySelectorAll('.nav-btn').forEach(b => b.classList.remove('active'));
    document.querySelector(`.nav-btn[data-tab="${tab}"]`)?.classList.add('active');

    // Panes
    document.querySelectorAll('.tab-pane').forEach(p => p.classList.remove('active'));
    const pane = $(`pane-${tab}`);
    if (pane) pane.classList.add('active');

    // Update page title
    const titles = {
        scanner: 'Scanner & Live AR',
        batch: 'Batch Processing',
        history: 'Scan History',
        analytics: 'Analytics',
        settings: 'Settings & API'
    };
    $('page-title').textContent = titles[tab] || '';

    // Render analytics when switching to that tab
    if (tab === 'analytics') renderAnalytics();
    if (tab === 'history') renderHistoryTable();
}

/* ─────────────────────────────────────────────────────────
   CAMERA
───────────────────────────────────────────────────────── */
function initCamera() {
    btnToggleCamera.addEventListener('click', toggleCamera);
    btnCapture.addEventListener('click', captureFrame);

    // Populate camera devices
    navigator.mediaDevices?.enumerateDevices().then(devices => {
        const cameras = devices.filter(d => d.kind === 'videoinput');
        if (cameras.length > 1) {
            cameraSelect.style.display = 'inline-block';
            cameras.forEach((cam, i) => {
                const opt = document.createElement('option');
                opt.value = cam.deviceId;
                opt.textContent = cam.label || `Camera ${i + 1}`;
                cameraSelect.appendChild(opt);
            });
            cameraSelect.addEventListener('change', () => {
                if (state.cameraStream) {
                    stopCamera();
                    startCamera(cameraSelect.value);
                }
            });
        }
    }).catch(() => {});
}

async function toggleCamera() {
    if (state.cameraStream) {
        stopCamera();
    } else {
        await startCamera(cameraSelect.value || null);
    }
}

async function startCamera(deviceId = null) {
    try {
        const constraints = {
            video: deviceId
                ? { deviceId: { exact: deviceId }, width: { ideal: 1280 }, height: { ideal: 720 } }
                : { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 720 } }
        };
        state.cameraStream = await navigator.mediaDevices.getUserMedia(constraints);
        video.srcObject = state.cameraStream;
        video.style.display = 'block';
        dropZone.style.display = 'none';
        canvas.style.display = 'none';

        video.onloadedmetadata = () => {
            canvas.width  = video.videoWidth  || 640;
            canvas.height = video.videoHeight || 360;
        };

        btnToggleCamera.innerHTML = '<i data-lucide="video-off"></i><span>Stop Camera</span>';
        btnCapture.disabled = false;
        lucide.createIcons();
        showToast('Camera started', 'success');
    } catch (err) {
        showToast('Camera access denied. Check browser permissions.', 'error');
        console.error('Camera error:', err);
    }
}

function stopCamera() {
    if (state.cameraStream) {
        state.cameraStream.getTracks().forEach(t => t.stop());
        state.cameraStream = null;
    }
    video.srcObject = null;
    video.style.display = 'none';
    btnToggleCamera.innerHTML = '<i data-lucide="video"></i><span>Start Camera</span>';
    btnCapture.disabled = true;
    lucide.createIcons();

    // Show drop zone if no image loaded
    if (!state.currentImageDataURL) {
        dropZone.style.display = 'flex';
        canvas.style.display = 'none';
    }
}

function captureFrame() {
    if (!state.cameraStream) return;

    canvas.width  = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(video, 0, 0);

    state.currentImageDataURL = canvas.toDataURL('image/jpeg', 0.92);
    canvas.style.display = 'block';
    video.style.display = 'none';

    stopCamera();
    btnResetImage.style.display = 'inline-flex';
    btnCropToggle.disabled = false;

    applyCurrentFilters();
    updateDiagnostics();
    runOCR();
}

/* ─────────────────────────────────────────────────────────
   DROP ZONE / FILE UPLOAD
───────────────────────────────────────────────────────── */
function initDropZone() {
    fileInput.addEventListener('change', e => {
        if (e.target.files[0]) loadImageFile(e.target.files[0]);
    });

    dropZone.addEventListener('dragover', e => {
        e.preventDefault();
        dropZone.classList.add('drag-over');
    });
    dropZone.addEventListener('dragleave', () => dropZone.classList.remove('drag-over'));
    dropZone.addEventListener('drop', e => {
        e.preventDefault();
        dropZone.classList.remove('drag-over');
        if (e.dataTransfer.files[0]) loadImageFile(e.dataTransfer.files[0]);
    });

    const resetBtn = $('btn-reset-image');
    resetBtn.addEventListener('click', resetImage);
}

function loadImageFile(file) {
    if (!file.type.startsWith('image/')) {
        showToast('Please upload a valid image file.', 'error');
        return;
    }

    const reader = new FileReader();
    reader.onload = e => {
        const img = new Image();
        img.onload = () => {
            canvas.width  = img.naturalWidth;
            canvas.height = img.naturalHeight;
            const ctx = canvas.getContext('2d');
            ctx.drawImage(img, 0, 0);
            state.currentImageDataURL = e.target.result;

            dropZone.style.display = 'none';
            canvas.style.display = 'block';
            btnResetImage.style.display = 'inline-flex';
            btnCropToggle.disabled = false;

            applyCurrentFilters();
            updateDiagnostics();
            runOCR();
        };
        img.src = e.target.result;
    };
    reader.readAsDataURL(file);
}

function resetImage() {
    state.currentImageDataURL = null;
    state.ocrResult = null;

    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    canvas.style.display = 'none';
    dropZone.style.display = 'flex';
    btnResetImage.style.display = 'none';
    btnCropToggle.disabled = true;

    // Disable perspective overlay
    disablePerspective();

    detectedBox.textContent = '';
    transliteratedBox.textContent = '';
    confidenceVal.textContent = '--% Conf.';
    ocrTimeBadge.textContent = '-- ms';

    showToast('Image cleared', 'info');
}

/* ─────────────────────────────────────────────────────────
   IMAGE SLIDERS & FILTERS
───────────────────────────────────────────────────────── */
function initSliders() {
    const sliders = [
        { id: 'slider-brightness', valId: 'val-brightness', suffix: '%' },
        { id: 'slider-contrast',   valId: 'val-contrast',   suffix: '%' },
        { id: 'slider-threshold',  valId: 'val-threshold',  suffix: '', special: 'threshold' }
    ];

    sliders.forEach(({ id, valId, suffix, special }) => {
        const slider = $(id);
        const valEl  = $(valId);
        slider.addEventListener('input', () => {
            if (special === 'threshold') {
                valEl.textContent = slider.value > 0 ? `Threshold: ${slider.value}` : 'OFF';
            } else {
                valEl.textContent = `${slider.value > 0 ? '+' : ''}${slider.value}${suffix}`;
            }
            if (state.currentImageDataURL) applyCurrentFilters();
        });
    });
}

function applyCurrentFilters() {
    if (!state.currentImageDataURL) return;

    const img = new Image();
    img.onload = () => {
        const ctx = canvas.getContext('2d');
        canvas.width  = img.naturalWidth;
        canvas.height = img.naturalHeight;
        ctx.drawImage(img, 0, 0);

        const brightness = parseInt($('slider-brightness').value);
        const contrast   = parseInt($('slider-contrast').value);
        const threshold  = parseInt($('slider-threshold').value);

        applyImageFilters(canvas, brightness, contrast, threshold);
    };
    img.src = state.currentImageDataURL;
}

function updateDiagnostics() {
    if (!state.currentImageDataURL) return;

    const img = new Image();
    img.onload = () => {
        const tmpCanvas = document.createElement('canvas');
        tmpCanvas.width = img.naturalWidth;
        tmpCanvas.height = img.naturalHeight;
        const ctx = tmpCanvas.getContext('2d');
        ctx.drawImage(img, 0, 0);

        const blurScore = detectBlurScore(tmpCanvas);

        diagBlur.className = 'diag-badge';
        if (blurScore < 5) {
            diagBlur.innerHTML = '<i data-lucide="alert-triangle"></i><span>Blur: Very Blurry</span>';
            diagBlur.classList.add('warn');
        } else if (blurScore < 12) {
            diagBlur.innerHTML = '<i data-lucide="zap"></i><span>Blur: Moderate</span>';
            diagBlur.classList.add('caution');
        } else {
            diagBlur.innerHTML = '<i data-lucide="zap"></i><span>Blur: Sharp</span>';
            diagBlur.classList.add('ok');
        }

        diagLines.innerHTML = '<i data-lucide="rows"></i><span>Lines: Detected</span>';
        diagRotation.innerHTML = '<i data-lucide="orbit"></i><span>Skew: ~0°</span>';
        lucide.createIcons();
    };
    img.src = state.currentImageDataURL;
}

/* ─────────────────────────────────────────────────────────
   PERSPECTIVE WARP
───────────────────────────────────────────────────────── */
function initPerspectiveDrag() {
    btnCropToggle.addEventListener('click', togglePerspective);

    document.querySelectorAll('.quad-handle').forEach(handle => {
        handle.addEventListener('mousedown', e => {
            e.preventDefault();
            state.activeDragCorner = handle.dataset.corner;
        });
        handle.addEventListener('touchstart', e => {
            state.activeDragCorner = handle.dataset.corner;
        }, { passive: true });
    });

    const container = document.querySelector('.camera-viewport-container');

    const onMove = (clientX, clientY) => {
        if (!state.activeDragCorner || !state.perspectiveActive) return;
        const rect = container.getBoundingClientRect();
        const nx = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
        const ny = Math.max(0, Math.min(1, (clientY - rect.top) / rect.height));
        state.perspectiveCorners[state.activeDragCorner] = { x: nx, y: ny };
        updateHandlePositions();
    };

    document.addEventListener('mousemove', e => onMove(e.clientX, e.clientY));
    document.addEventListener('touchmove', e => {
        if (e.touches[0]) onMove(e.touches[0].clientX, e.touches[0].clientY);
    }, { passive: true });

    document.addEventListener('mouseup', () => { state.activeDragCorner = null; });
    document.addEventListener('touchend', () => { state.activeDragCorner = null; });
}

function togglePerspective() {
    if (state.perspectiveActive) {
        // Apply warp
        applyPerspectiveWarp();
        disablePerspective();
        runOCR();
    } else {
        state.perspectiveActive = true;
        perspOverlay.style.display = 'flex';
        updateHandlePositions();
        btnCropToggle.innerHTML = '<i data-lucide="check"></i><span>Apply Deskew</span>';
        lucide.createIcons();
        showToast('Drag corners to frame the sign, then click Apply.', 'info');
    }
}

function disablePerspective() {
    state.perspectiveActive = false;
    perspOverlay.style.display = 'none';
    btnCropToggle.innerHTML = '<i data-lucide="crop"></i><span>Perspective Deskew</span>';
    lucide.createIcons();
}

function updateHandlePositions() {
    const overlay = perspOverlay;
    const rect = overlay.getBoundingClientRect();
    Object.entries(state.perspectiveCorners).forEach(([key, pos]) => {
        const handle = $(`quad-${key}`);
        if (handle) {
            handle.style.left = `${pos.x * 100}%`;
            handle.style.top  = `${pos.y * 100}%`;
        }
    });
}

function applyPerspectiveWarp() {
    const destCanvas = document.createElement('canvas');
    warpPerspective(canvas, destCanvas, state.perspectiveCorners);
    const ctx = canvas.getContext('2d');
    canvas.width  = destCanvas.width;
    canvas.height = destCanvas.height;
    ctx.drawImage(destCanvas, 0, 0);
    state.currentImageDataURL = canvas.toDataURL('image/jpeg', 0.92);
    showToast('Perspective correction applied!', 'success');
}

/* ─────────────────────────────────────────────────────────
   OCR PIPELINE
───────────────────────────────────────────────────────── */
async function runOCR() {
    if (!state.currentImageDataURL) return;

    // Show scanning laser animation
    scanningLaser.style.display = 'block';
    ocrTimeBadge.textContent = 'Scanning...';
    detectedBox.textContent = '…';
    transliteratedBox.textContent = '…';
    confidenceVal.textContent = '--% Conf.';

    const langCode = srcLangSelect.value === 'auto' ? 'auto' : srcLangSelect.value;
    const forceOffline = state.isOfflineMode;

    try {
        const result = await performOCR(canvas, langCode, forceOffline, onOCRProgress);
        state.ocrResult = result;
        onOCRComplete(result);
    } catch (err) {
        console.error('OCR failed:', err);
        showToast('OCR failed. Please try again.', 'error');
        ocrTimeBadge.textContent = 'Error';
    } finally {
        scanningLaser.style.display = 'none';
    }
}

function onOCRProgress({ status, progress }) {
    const pct = Math.round(progress * 100);
    ocrTimeBadge.textContent = `${status} ${pct}%`;
}

function onOCRComplete(result) {
    ocrTimeBadge.textContent = `${result.time} ms`;
    confidenceVal.textContent = `${result.confidence}% Conf.`;

    const rawText = result.text.trim();
    detectedBox.textContent = rawText;
    if (result.simulated) {
        detectedBox.setAttribute('data-simulated', 'true');
        showToast('Offline simulation used (Tesseract unavailable).', 'info');
    }

    // Detect and transliterate
    const srcScript = detectScript(rawText);
    const target = targetLangSelect.value;
    const transliterated = transliterate(rawText, target, state.customRules);
    transliteratedBox.textContent = transliterated;

    // Draw AR overlay boxes on canvas
    if (result.blocks && result.blocks.length > 0) {
        drawAROverlay(result.blocks, transliterated);
    }

    // GPS place correction
    if (state.lastGPS.lat !== null) {
        applyGPSCorrection(rawText);
    }

    // Tourist Mode: auto-speak
    if (state.isTouristMode && transliterated) {
        setTimeout(() => speak(rawText, transliterated, srcScript, 0.85), 300);
    }
}

/* ─────────────────────────────────────────────────────────
   AR OVERLAY
───────────────────────────────────────────────────────── */
function drawAROverlay(blocks, transliteratedText) {
    const ctx = canvas.getContext('2d');

    // Semi-transparent dark band at bottom
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    ctx.fillRect(0, canvas.height - 56, canvas.width, 56);

    ctx.font = `bold ${Math.max(18, canvas.width / 20)}px Outfit, sans-serif`;
    ctx.fillStyle = '#06b6d4';
    ctx.textAlign = 'center';
    ctx.fillText(transliteratedText.split('\n')[0], canvas.width / 2, canvas.height - 18);

    // Word-level bounding boxes
    blocks.forEach(block => {
        if (!block.bbox) return;
        const { x0, y0, x1, y1 } = block.bbox;
        ctx.strokeStyle = 'rgba(124, 58, 237, 0.85)';
        ctx.lineWidth = 2;
        ctx.strokeRect(x0, y0, x1 - x0, y1 - y0);

        // Small word label
        ctx.font = '11px Fira Code, monospace';
        ctx.fillStyle = '#7c3aed';
        ctx.textAlign = 'left';
        ctx.fillText(block.text, x0 + 2, y0 > 14 ? y0 - 3 : y0 + 14);
    });
}

/* ─────────────────────────────────────────────────────────
   GPS / GEOLOCATION
───────────────────────────────────────────────────────── */
function initGeoButtons() {
    $('btn-gps-trigger').addEventListener('click', fetchGPS);
    btnOpenMaps.addEventListener('click', openGoogleMaps);
}

async function fetchGPS() {
    geoCoordinates.textContent = 'Fetching…';
    try {
        const coords = await getUserLocation();
        state.lastGPS = coords;
        geoCoordinates.textContent = `${coords.lat.toFixed(5)}, ${coords.lng.toFixed(5)}`;

        const region = getClosestRegion(coords.lat, coords.lng);
        if (region) {
            geoPlaceMatch.textContent = region.name;
            btnOpenMaps.disabled = false;
            btnOpenMaps.dataset.lat = coords.lat;
            btnOpenMaps.dataset.lng = coords.lng;
            showToast(`GPS located near ${region.name}`, 'success');
        } else {
            geoPlaceMatch.textContent = 'No match within 100 km';
            btnOpenMaps.disabled = false;
            btnOpenMaps.dataset.lat = coords.lat;
            btnOpenMaps.dataset.lng = coords.lng;
        }

        if (state.ocrResult) {
            applyGPSCorrection(state.ocrResult.text);
        }
    } catch (err) {
        geoCoordinates.textContent = 'Permission denied';
        showToast('Location access denied.', 'error');
    }
}

function applyGPSCorrection(rawText) {
    const { correctedText, matchedPlace } = validateAndCorrectPlace(
        rawText,
        state.lastGPS.lat,
        state.lastGPS.lng
    );

    if (matchedPlace !== 'None') {
        geoPlaceMatch.textContent = matchedPlace;
        // Re-transliterate corrected text
        const target = targetLangSelect.value;
        const transliterated = transliterate(correctedText, target, state.customRules);
        transliteratedBox.textContent = transliterated;
        showToast(`GPS autocorrected place: ${matchedPlace}`, 'success');
    }
}

function openGoogleMaps() {
    const lat = btnOpenMaps.dataset.lat;
    const lng = btnOpenMaps.dataset.lng;
    if (lat && lng) {
        window.open(`https://www.google.com/maps?q=${lat},${lng}`, '_blank');
    }
}

/* ─────────────────────────────────────────────────────────
   RESULT ACTIONS (TTS, Save, Edit)
───────────────────────────────────────────────────────── */
function initResultActions() {
    $('btn-tts-speak').addEventListener('click', () => {
        const original = detectedBox.textContent.trim();
        const transliterated = transliteratedBox.textContent.trim();
        const srcScript = detectScript(original);

        if (!original) { showToast('No text to speak.', 'info'); return; }
        speak(original, transliterated, srcScript, 0.9);
    });

    $('btn-save-scan').addEventListener('click', saveCurrentScan);
    $('btn-edit-feedback').addEventListener('click', openEditModal);

    // Re-transliterate when language selects change
    srcLangSelect.addEventListener('change', () => {
        if (state.ocrResult) runOCR();
    });
    targetLangSelect.addEventListener('change', () => {
        if (detectedBox.textContent.trim()) {
            const rawText = detectedBox.textContent.trim();
            const target = targetLangSelect.value;
            const transliterated = transliterate(rawText, target, state.customRules);
            transliteratedBox.textContent = transliterated;
        }
    });
}

function saveCurrentScan() {
    const text = detectedBox.textContent.trim();
    const transliterated = transliteratedBox.textContent.trim();

    if (!text) {
        showToast('Nothing to save. Scan an image first.', 'info');
        return;
    }

    const record = {
        text,
        transliterated,
        srcLang: detectScript(text),
        targetLang: targetLangSelect.value,
        confidence: state.ocrResult?.confidence || 0,
        processingTime: state.ocrResult?.time || 0,
        lat: state.lastGPS.lat,
        lng: state.lastGPS.lng,
        matchedPlace: geoPlaceMatch.textContent,
        simulated: state.ocrResult?.simulated || false
    };

    saveScanRecord(record);
    renderHistoryTable();
    renderAnalytics();
    showToast('Scan saved to history!', 'success');
}

/* ─────────────────────────────────────────────────────────
   BATCH PROCESSING
───────────────────────────────────────────────────────── */
function initBatchProcessing() {
    const batchFileInput = $('batch-file-input');
    const batchDropZone  = $('batch-drop-zone');

    batchFileInput.addEventListener('change', e => addBatchFiles(Array.from(e.target.files)));
    batchDropZone.addEventListener('dragover', e => { e.preventDefault(); batchDropZone.classList.add('drag-over'); });
    batchDropZone.addEventListener('dragleave', () => batchDropZone.classList.remove('drag-over'));
    batchDropZone.addEventListener('drop', e => {
        e.preventDefault();
        batchDropZone.classList.remove('drag-over');
        addBatchFiles(Array.from(e.dataTransfer.files).filter(f => f.type.startsWith('image/')));
    });

    $('btn-clear-batch').addEventListener('click', clearBatchQueue);
    $('btn-start-batch').addEventListener('click', startBatchProcessing);

    $('btn-batch-csv').addEventListener('click', () => {
        const results = state.batchQueue.filter(i => i.status === 'done');
        const csv = exportToCSV(results.map(i => ({
            id: `batch_${i.name}`,
            timestamp: new Date().toISOString(),
            text: i.detectedText || '',
            transliterated: i.transliterated || '',
            srcLang: i.srcLang || '',
            confidence: i.confidence || 0,
            lat: '', lng: '', matchedPlace: 'None'
        })));
        downloadFile(csv, 'batch_results.csv', 'text/csv');
    });

    $('btn-batch-excel').addEventListener('click', () => {
        const results = state.batchQueue.filter(i => i.status === 'done');
        const xml = exportToExcel(results.map(i => ({
            id: `batch_${i.name}`,
            timestamp: new Date().toISOString(),
            text: i.detectedText || '',
            transliterated: i.transliterated || '',
            srcLang: i.srcLang || '',
            confidence: i.confidence || 0,
            lat: '', lng: '', matchedPlace: 'None'
        })));
        downloadFile(xml, 'batch_results.xls', 'application/vnd.ms-excel');
    });

    $('btn-batch-pdf').addEventListener('click', () => {
        const results = state.batchQueue.filter(i => i.status === 'done');
        printPDFReport(results.map(i => ({
            id: `batch_${i.name}`,
            timestamp: new Date().toISOString(),
            text: i.detectedText || '',
            transliterated: i.transliterated || '',
            srcLang: i.srcLang || '',
            confidence: i.confidence || 0,
            lat: null, lng: null, matchedPlace: 'None'
        })));
    });
}

function addBatchFiles(files) {
    const validFiles = files.filter(f => f.type.startsWith('image/')).slice(0, 10 - state.batchQueue.length);
    validFiles.forEach(file => {
        state.batchQueue.push({
            file,
            name: file.name,
            size: (file.size / 1024).toFixed(1) + ' KB',
            status: 'queued',
            targetLang: targetLangSelect.value,
            detectedText: '',
            transliterated: '',
            confidence: 0,
            srcLang: ''
        });
    });

    if (state.batchQueue.length > 0) {
        $('batch-queue-section').style.display = 'block';
        $('batch-drop-zone').style.display = 'none';
    }
    renderBatchTable();
    $('batch-count-label').textContent = `${state.batchQueue.length} File${state.batchQueue.length !== 1 ? 's' : ''} Queued`;
}

function clearBatchQueue() {
    state.batchQueue = [];
    $('batch-queue-section').style.display = 'none';
    $('batch-drop-zone').style.display = 'flex';
    $('batch-export-section').style.display = 'none';
}

async function startBatchProcessing() {
    const btn = $('btn-start-batch');
    btn.disabled = true;
    btn.innerHTML = '<i data-lucide="loader-2" class="spin"></i><span>Processing…</span>';
    lucide.createIcons();

    for (let i = 0; i < state.batchQueue.length; i++) {
        const item = state.batchQueue[i];
        if (item.status !== 'queued') continue;

        item.status = 'processing';
        renderBatchTable();

        try {
            const imageData = await readFileAsImageCanvas(item.file);
            const result = await performOCR(imageData, 'auto', state.isOfflineMode, () => {});
            const srcScript = detectScript(result.text);
            const transliterated = transliterate(result.text, item.targetLang, state.customRules);

            item.status = 'done';
            item.detectedText = result.text.trim();
            item.transliterated = transliterated;
            item.confidence = result.confidence;
            item.srcLang = srcScript;
            item.time = result.time;
        } catch (err) {
            item.status = 'error';
        }
        renderBatchTable();
    }

    btn.disabled = false;
    btn.innerHTML = '<i data-lucide="play"></i><span>Start Processing</span>';
    lucide.createIcons();
    $('batch-export-section').style.display = 'flex';
    showToast('Batch processing complete!', 'success');
}

function readFileAsImageCanvas(file) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = e => {
            const img = new Image();
            img.onload = () => {
                const c = document.createElement('canvas');
                c.width = img.naturalWidth;
                c.height = img.naturalHeight;
                c.getContext('2d').drawImage(img, 0, 0);
                resolve(c);
            };
            img.onerror = reject;
            img.src = e.target.result;
        };
        reader.onerror = reject;
        reader.readAsDataURL(file);
    });
}

function renderBatchTable() {
    const tbody = $('batch-queue-body');
    tbody.innerHTML = state.batchQueue.map((item, idx) => {
        const statusClass = { queued: 'tag-default', processing: 'tag-info', done: 'tag-success', error: 'tag-danger' }[item.status] || '';
        const statusLabel = { queued: 'Queued', processing: 'Processing…', done: 'Done', error: 'Error' }[item.status] || item.status;

        return `<tr>
            <td>
                <div class="file-info-cell">
                    <i data-lucide="file-image" class="file-icon"></i>
                    <div>
                        <span class="file-name">${item.name}</span>
                        <span class="file-size">${item.size}</span>
                    </div>
                </div>
            </td>
            <td>
                <select class="custom-select-sm" onchange="window.__batchChangeLang(${idx}, this.value)">
                    <option value="eng_phonetic" ${item.targetLang === 'eng_phonetic' ? 'selected' : ''}>English Phonetic</option>
                    <option value="hin" ${item.targetLang === 'hin' ? 'selected' : ''}>Hindi</option>
                    <option value="tam" ${item.targetLang === 'tam' ? 'selected' : ''}>Tamil</option>
                    <option value="tel" ${item.targetLang === 'tel' ? 'selected' : ''}>Telugu</option>
                    <option value="kan" ${item.targetLang === 'kan' ? 'selected' : ''}>Kannada</option>
                </select>
            </td>
            <td>${item.status === 'done' ? `<span class="confidence-bar-cell"><div class="mini-bar"><div style="width:${item.confidence}%"></div></div>${item.confidence}%</span>` : '—'}</td>
            <td><span class="tag ${statusClass}">${statusLabel}</span></td>
            <td class="result-cell">${item.transliterated || '—'}</td>
        </tr>`;
    }).join('');
    lucide.createIcons();
}

// Expose globally for inline handler
window.__batchChangeLang = (idx, lang) => {
    state.batchQueue[idx].targetLang = lang;
};

/* ─────────────────────────────────────────────────────────
   HISTORY TAB
───────────────────────────────────────────────────────── */
function initHistoryTab() {
    $('search-history').addEventListener('input', renderHistoryTable);
    $('filter-lang').addEventListener('change', renderHistoryTable);
    $('btn-export-all-history').addEventListener('click', () => {
        const history = getHistory();
        if (!history.length) { showToast('No history to export.', 'info'); return; }
        downloadFile(exportToCSV(history), 'indsi_history.csv', 'text/csv');
        showToast('History exported as CSV!', 'success');
    });
}

function renderHistoryTable() {
    const history = getHistory();
    const searchTerm = $('search-history')?.value?.toLowerCase() || '';
    const langFilter = $('filter-lang')?.value || 'all';

    const filtered = history.filter(item => {
        const matchLang = langFilter === 'all' || item.srcLang === langFilter;
        const matchSearch = !searchTerm
            || (item.text || '').toLowerCase().includes(searchTerm)
            || (item.transliterated || '').toLowerCase().includes(searchTerm)
            || (item.matchedPlace || '').toLowerCase().includes(searchTerm);
        return matchLang && matchSearch;
    });

    const tbody = $('history-table-body');
    if (!filtered.length) {
        tbody.innerHTML = `<tr class="empty-state-row"><td colspan="7">
            <div class="empty-state">
                <i data-lucide="database-backup"></i>
                <p>${history.length === 0 ? 'No scans yet. Go to Scanner tab to scan your first sign!' : 'No results match your filters.'}</p>
            </div>
        </td></tr>`;
        lucide.createIcons();
        return;
    }

    tbody.innerHTML = filtered.map(item => `
        <tr>
            <td>${new Date(item.timestamp).toLocaleString()}</td>
            <td>${item.lat && item.lng ? `${parseFloat(item.lat).toFixed(4)}, ${parseFloat(item.lng).toFixed(4)}` : '<span class="muted-text">—</span>'}</td>
            <td><span class="script-badge">${(item.srcLang || 'N/A').toUpperCase()}</span></td>
            <td class="indic-text">${escapeHtml(item.text || '')}</td>
            <td><strong>${escapeHtml(item.transliterated || '')}</strong></td>
            <td>
                <div class="confidence-cell">
                    <div class="mini-bar"><div style="width:${item.confidence}%"></div></div>
                    <span>${item.confidence}%</span>
                </div>
            </td>
            <td>
                <div class="row-actions">
                    <button class="icon-btn-sm" title="Speak" onclick="window.__historySpeak('${item.id}')"><i data-lucide="volume-2"></i></button>
                    <button class="icon-btn-sm danger" title="Delete" onclick="window.__historyDelete('${item.id}')"><i data-lucide="trash-2"></i></button>
                </div>
            </td>
        </tr>
    `).join('');
    lucide.createIcons();
}

window.__historyDelete = id => {
    deleteScanRecord(id);
    renderHistoryTable();
    renderAnalytics();
    showToast('Record deleted.', 'info');
};

window.__historySpeak = id => {
    const item = getHistory().find(h => h.id === id);
    if (item) speak(item.text, item.transliterated, item.srcLang || 'eng', 0.9);
};

/* ─────────────────────────────────────────────────────────
   SETTINGS TAB
───────────────────────────────────────────────────────── */
function initSettingsTab() {
    // Processing mode toggle
    $('settings-processing-mode').addEventListener('change', e => {
        state.isProcessingMode = e.target.checked;
        $('processing-mode-status').textContent = state.isProcessingMode ? 'Cloud API Processing' : 'Edge Device Processing';
        $('status-engine').querySelector('.label').textContent = state.isProcessingMode ? 'Cloud API' : 'Edge Model';
        showToast(`Switched to ${state.isProcessingMode ? 'Cloud' : 'Edge'} processing.`, 'info');
    });

    // Offline mode toggle
    $('settings-offline-mode').addEventListener('change', e => {
        state.isOfflineMode = e.target.checked;
        $('offline-mode-status').textContent = state.isOfflineMode
            ? 'Offline (Local dictionary only)'
            : 'Online (Enabled Tesseract CDN)';
        showToast(`Offline mode ${state.isOfflineMode ? 'enabled' : 'disabled'}.`, 'info');
    });

    // Tourist mode toggle
    $('settings-tourist-mode').addEventListener('change', e => {
        state.isTouristMode = e.target.checked;
        $('tourist-mode-status').textContent = state.isTouristMode ? 'On (Auto-speak enabled)' : 'Off';
        if (state.isTouristMode) {
            targetLangSelect.value = 'eng_phonetic';
            showToast('Tourist Mode: Auto-speak phonetics enabled.', 'success');
        }
    });

    // Custom rules
    $('btn-add-rule').addEventListener('click', addCustomRule);

    // Place dictionary
    $('btn-add-dict-place').addEventListener('click', addDictPlace);

    // API key regenerate (mockup)
    $('btn-regenerate-key').addEventListener('click', () => {
        const chars = 'abcdef0123456789';
        const newKey = 'is_live_prod_' + Array.from({length: 24}, () => chars[Math.floor(Math.random() * chars.length)]).join('');
        $('dev-api-key').value = newKey;
        showToast('API key regenerated!', 'success');
    });

    // Code tabs
    document.querySelectorAll('.code-tab').forEach(tab => {
        tab.addEventListener('click', () => {
            document.querySelectorAll('.code-tab').forEach(t => t.classList.remove('active'));
            tab.classList.add('active');
            const lang = tab.dataset.lang;
            const snippet = $('code-snippet-display');
            if (lang === 'curl') {
                snippet.textContent = `curl -X POST "https://api.indsi.org/v1/transliterate" \\
  -H "Authorization: Bearer is_live_prod_..." \\
  -H "Content-Type: application/json" \\
  -d '{
    "image": "data:image/jpeg;base64,...",
    "target_script": "eng_phonetic",
    "use_gps": true,
    "enhance_image": true
  }'`;
            } else if (lang === 'js') {
                snippet.textContent = `const response = await fetch("https://api.indsi.org/v1/transliterate", {
  method: "POST",
  headers: {
    "Authorization": "Bearer is_live_prod_...",
    "Content-Type": "application/json"
  },
  body: JSON.stringify({
    image: imageBase64,
    target_script: "eng_phonetic",
    use_gps: true
  })
});
const { transliterated, confidence } = await response.json();`;
            }
        });
    });

    // Auth modal
    $('auth-btn').addEventListener('click', () => openModal('modal-auth'));
    $('btn-close-auth-modal').addEventListener('click', () => closeModal('modal-auth'));
    document.querySelectorAll('.auth-tab-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            document.querySelectorAll('.auth-tab-btn').forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            $('btn-auth-submit').querySelector('span').textContent =
                btn.dataset.authMode === 'login' ? 'Sign In' : 'Create Account';
        });
    });
    $('auth-form').addEventListener('submit', e => {
        e.preventDefault();
        closeModal('modal-auth');
        showToast('Authentication is simulated in this demo.', 'info');
    });
}

function addCustomRule() {
    const source = $('rule-source').value.trim();
    const target = $('rule-target').value.trim();
    const script = $('rule-script').value;

    if (!source || !target) {
        showToast('Please fill in both source and target fields.', 'error');
        return;
    }

    state.customRules.push({ original: source, replacement: target, script });
    localStorage.setItem('indsi_custom_rules', JSON.stringify(state.customRules));

    $('rule-source').value = '';
    $('rule-target').value = '';
    renderCustomRulesTable();
    showToast('Custom rule added!', 'success');
}

function renderCustomRulesTable() {
    const tbody = $('custom-rules-body');
    if (!state.customRules.length) {
        tbody.innerHTML = '<tr><td colspan="4" class="empty-cell">No custom rules defined.</td></tr>';
        return;
    }

    tbody.innerHTML = state.customRules.map((rule, idx) => `
        <tr>
            <td class="indic-text">${escapeHtml(rule.original)}</td>
            <td>${escapeHtml(rule.replacement)}</td>
            <td><span class="tag tag-default">${rule.script.toUpperCase()}</span></td>
            <td>
                <button class="icon-btn-sm danger" onclick="window.__deleteRule(${idx})" title="Remove rule">
                    <i data-lucide="trash-2"></i>
                </button>
            </td>
        </tr>
    `).join('');
    lucide.createIcons();
}

window.__deleteRule = idx => {
    state.customRules.splice(idx, 1);
    localStorage.setItem('indsi_custom_rules', JSON.stringify(state.customRules));
    renderCustomRulesTable();
    showToast('Rule removed.', 'info');
};

function addDictPlace() {
    const name = $('dict-place-name').value.trim();
    const lat  = parseFloat($('dict-lat').value);
    const lng  = parseFloat($('dict-lng').value);

    if (!name || isNaN(lat) || isNaN(lng)) {
        showToast('Please fill in all place dictionary fields.', 'error');
        return;
    }

    const success = addPlaceNameEntry(name, lat, lng);
    if (!success) {
        showToast(`Place "${name}" already exists in dictionary.`, 'error');
        return;
    }

    $('dict-place-name').value = '';
    $('dict-lat').value = '';
    $('dict-lng').value = '';
    renderPlaceDictUI();
    showToast(`"${name}" added to place dictionary!`, 'success');
}

function renderPlaceDictUI() {
    const container = $('dict-places-list-container');
    container.innerHTML = placeDictionary.map(place => `
        <div class="dict-place-chip">
            <i data-lucide="map-pin"></i>
            <span class="place-name">${place.name}</span>
            <span class="place-coords">${place.lat.toFixed(2)}, ${place.lng.toFixed(2)}</span>
            <button class="chip-remove" onclick="window.__removeDictPlace('${place.name}')" title="Remove">×</button>
        </div>
    `).join('');
    lucide.createIcons();
}

window.__removeDictPlace = name => {
    removePlaceNameEntry(name);
    renderPlaceDictUI();
    showToast(`"${name}" removed from dictionary.`, 'info');
};

/* ─────────────────────────────────────────────────────────
   EDIT / CORRECTION MODAL
───────────────────────────────────────────────────────── */
function initModals() {
    $('btn-close-edit-modal').addEventListener('click', () => closeModal('modal-edit-text'));
    $('btn-cancel-edit').addEventListener('click', () => closeModal('modal-edit-text'));
    $('btn-submit-correction').addEventListener('click', applyCorrection);

    // Close modals on backdrop click
    document.querySelectorAll('.modal').forEach(modal => {
        modal.addEventListener('click', e => {
            if (e.target === modal) closeModal(modal.id);
        });
    });
}

function openEditModal() {
    $('modal-input-detected').value = detectedBox.textContent;
    $('modal-input-transliterated').value = transliteratedBox.textContent;
    openModal('modal-edit-text');
}

function applyCorrection() {
    const correctedDetected = $('modal-input-detected').value.trim();
    const correctedTranslit = $('modal-input-transliterated').value.trim();
    const reason = $('modal-input-correction-type').value;
    const addToRules = $('modal-add-to-local-rules').checked;

    detectedBox.textContent = correctedDetected;
    transliteratedBox.textContent = correctedTranslit;

    if (addToRules && correctedDetected && correctedTranslit) {
        const srcScript = detectScript(correctedDetected);
        state.customRules.push({
            original: correctedDetected,
            replacement: correctedTranslit,
            script: srcScript
        });
        localStorage.setItem('indsi_custom_rules', JSON.stringify(state.customRules));
        renderCustomRulesTable();
    }

    closeModal('modal-edit-text');
    showToast(`Correction applied${addToRules ? ' & added to rules' : ''}.`, 'success');
}

function openModal(id) {
    const modal = $(id);
    if (modal) {
        modal.classList.add('active');
        document.body.style.overflow = 'hidden';
    }
}

function closeModal(id) {
    const modal = $(id);
    if (modal) {
        modal.classList.remove('active');
        document.body.style.overflow = '';
    }
}

/* ─────────────────────────────────────────────────────────
   NETWORK STATUS
───────────────────────────────────────────────────────── */
function initNetworkStatus() {
    const statusEl = $('status-network');

    function updateNetworkStatus() {
        if (navigator.onLine) {
            statusEl.className = 'status-indicator online';
            statusEl.innerHTML = '<span class="dot"></span><span class="label">Online</span>';
        } else {
            statusEl.className = 'status-indicator offline';
            statusEl.innerHTML = '<span class="dot"></span><span class="label">Offline</span>';
        }
    }

    window.addEventListener('online', updateNetworkStatus);
    window.addEventListener('offline', updateNetworkStatus);
    updateNetworkStatus();
}

/* ─────────────────────────────────────────────────────────
   TOAST NOTIFICATION SYSTEM
───────────────────────────────────────────────────────── */
let toastContainer = null;

function showToast(message, type = 'info') {
    if (!toastContainer) {
        toastContainer = document.createElement('div');
        toastContainer.id = 'toast-container';
        document.body.appendChild(toastContainer);
    }

    const toast = document.createElement('div');
    toast.className = `toast toast-${type}`;

    const icons = { success: 'check-circle', error: 'x-circle', info: 'info', warning: 'alert-triangle' };
    toast.innerHTML = `
        <i data-lucide="${icons[type] || 'info'}"></i>
        <span>${message}</span>
    `;

    toastContainer.appendChild(toast);
    lucide.createIcons();

    // Animate in
    requestAnimationFrame(() => {
        toast.classList.add('visible');
    });

    // Auto-dismiss after 3.5 seconds
    setTimeout(() => {
        toast.classList.remove('visible');
        setTimeout(() => toast.remove(), 400);
    }, 3500);
}

/* ─────────────────────────────────────────────────────────
   UTILITIES
───────────────────────────────────────────────────────── */
function escapeHtml(str) {
    return str
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}
