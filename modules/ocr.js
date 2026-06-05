/**
 * INDSI OCR Engine & Image Processing Pipeline
 */

// Offline Mock Database for simulation when offline or CDN fails
const OFFLINE_OCR_SAMPLES = [
    { text: "சென்னை\nCHENNAI\nஆவடி - AVD", lang: "tam", confidence: 94 },
    { text: "महात्मा गांधी मार्ग\nM.G. ROAD\nनयी दिल्ली", lang: "hin", confidence: 91 },
    { text: "ಬೆಂಗಳೂರು\nBENGALURU\nಮೆಜೆಸ್ಟಿಕ್ - MAJESTIC", lang: "kan", confidence: 89 },
    { text: "హైదరాబాద్\nHYDERABAD\ncharminar", lang: "tel", confidence: 93 },
    { text: "തിരുവനന്തപുരം\nTRIVANDRUM", lang: "mal", confidence: 88 },
    { text: "কলকাতা\nKOLKATA\nহাওড়া - HOWRAH", lang: "ben", confidence: 92 },
    { text: "شارع القدس\nAL QUDS STREET", lang: "ara", confidence: 90 },
    { text: "УЛИЦА ЛЕНИНА\nLENIN STREET", lang: "rus", confidence: 95 },
    { text: "東京駅\nTOKYO STATION", lang: "jpn", confidence: 92 },
    { text: "南京路\nNANJING ROAD", lang: "chi_sim", confidence: 91 }
];

/**
 * Apply contrast, brightness, and binarization filters to raw canvas pixel data
 * @param {HTMLCanvasElement} canvas 
 * @param {number} brightness - (-50 to 100)
 * @param {number} contrast - (-50 to 100)
 * @param {number} threshold - (0 to 255, 0 means disabled)
 */
export function applyImageFilters(canvas, brightness, contrast, threshold) {
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const data = imgData.data;

    // Convert sliders to scale factors
    const bVal = brightness; // Shift value
    const cFactor = (259 * (contrast + 255)) / (255 * (259 - contrast));

    for (let i = 0; i < data.length; i += 4) {
        let r = data[i];
        let g = data[i+1];
        let b = data[i+2];

        // 1. Contrast Adjustment
        r = cFactor * (r - 128) + 128;
        g = cFactor * (g - 128) + 128;
        b = cFactor * (b - 128) + 128;

        // 2. Brightness Adjustment
        r += bVal;
        g += bVal;
        b += bVal;

        // 3. Thresholding (Binarization) if enabled
        if (threshold > 0) {
            // Grayscale formula
            const v = 0.2126 * r + 0.7152 * g + 0.0722 * b;
            const finalVal = v >= threshold ? 255 : 0;
            r = g = b = finalVal;
        }

        // Clamp values to [0, 255]
        data[i] = Math.max(0, Math.min(255, r));
        data[i+1] = Math.max(0, Math.min(255, g));
        data[i+2] = Math.max(0, Math.min(255, b));
    }

    ctx.putImageData(imgData, 0, 0);
}

/**
 * Evaluates image sharpness using spatial gradient variance (faster edge inspector)
 * @param {HTMLCanvasElement} canvas 
 * @returns {number} Score where > 15 is sharp, < 8 is very blurry
 */
export function detectBlurScore(canvas) {
    const ctx = canvas.getContext('2d');
    if (!ctx) return 10.0;

    // Scale down image to analyze speed-up
    const sampleWidth = Math.min(150, canvas.width);
    const sampleHeight = Math.min(150, canvas.height);
    
    const tempCanvas = document.createElement('canvas');
    tempCanvas.width = sampleWidth;
    tempCanvas.height = sampleHeight;
    const tempCtx = tempCanvas.getContext('2d');
    tempCtx.drawImage(canvas, 0, 0, sampleWidth, sampleHeight);

    const imgData = tempCtx.getImageData(0, 0, sampleWidth, sampleHeight);
    const data = imgData.data;

    let diffSum = 0;
    let count = 0;

    for (let y = 0; y < sampleHeight - 1; y += 2) {
        for (let x = 0; x < sampleWidth - 1; x += 2) {
            const idx = (y * sampleWidth + x) * 4;
            const nextXIdx = (y * sampleWidth + (x + 1)) * 4;
            const nextYIdx = ((y + 1) * sampleWidth + x) * 4;

            // Grayscale values
            const val = 0.299 * data[idx] + 0.587 * data[idx+1] + 0.114 * data[idx+2];
            const valX = 0.299 * data[nextXIdx] + 0.587 * data[nextXIdx+1] + 0.114 * data[nextXIdx+2];
            const valY = 0.299 * data[nextYIdx] + 0.587 * data[nextYIdx+1] + 0.114 * data[nextYIdx+2];

            // Local gradient intensities
            const dx = val - valX;
            const dy = val - valY;

            diffSum += Math.sqrt(dx*dx + dy*dy);
            count++;
        }
    }

    return count > 0 ? diffSum / count : 10.0;
}

/**
 * Warp a quadrilateral on srcCanvas to target dimensions on destCanvas
 * using reverse bilinear interpolation
 * @param {HTMLCanvasElement} srcCanvas 
 * @param {HTMLCanvasElement} destCanvas 
 * @param {object} corners - Object with tl, tr, bl, br coordinates (relative [0,1])
 */
export function warpPerspective(srcCanvas, destCanvas, corners) {
    const srcCtx = srcCanvas.getContext('2d');
    const destCtx = destCanvas.getContext('2d');
    if (!srcCtx || !destCtx) return;

    const sw = srcCanvas.width;
    const sh = srcCanvas.height;
    
    // Set target size
    const dw = destCanvas.width = 400;
    const dh = destCanvas.height = 200;

    const srcImgData = srcCtx.getImageData(0, 0, sw, sh);
    const srcData = srcImgData.data;

    const destImgData = destCtx.createImageData(dw, dh);
    const destData = destImgData.data;

    // Convert normalized quad coordinates back to actual pixel dimensions
    const pTL = { x: corners.tl.x * sw, y: corners.tl.y * sh };
    const pTR = { x: corners.tr.x * sw, y: corners.tr.y * sh };
    const pBL = { x: corners.bl.x * sw, y: corners.bl.y * sh };
    const pBR = { x: corners.br.x * sw, y: corners.br.y * sh };

    // Reverse map: loop through each pixel in destination, interpolate source location
    for (let dy = 0; dy < dh; dy++) {
        const v = dy / (dh - 1); // 0 to 1
        
        for (let dx = 0; dx < dw; dx++) {
            const u = dx / (dw - 1); // 0 to 1

            // Bilinear interpolation formula:
            // P(u,v) = (1-u)(1-v)P_tl + u(1-v)P_tr + (1-u)vP_bl + uvP_br
            const weightTL = (1 - u) * (1 - v);
            const weightTR = u * (1 - v);
            const weightBL = (1 - u) * v;
            const weightBR = u * v;

            const sx = Math.round(weightTL * pTL.x + weightTR * pTR.x + weightBL * pBL.x + weightBR * pBR.x);
            const sy = Math.round(weightTL * pTL.y + weightTR * pTR.y + weightBL * pBL.y + weightBR * pBR.y);

            // Copy color if within boundaries
            const destIdx = (dy * dw + dx) * 4;
            if (sx >= 0 && sx < sw && sy >= 0 && sy < sh) {
                const srcIdx = (sy * sw + sx) * 4;
                destData[destIdx] = srcData[srcIdx];
                destData[destIdx+1] = srcData[srcIdx+1];
                destData[destIdx+2] = srcData[srcIdx+2];
                destData[destIdx+3] = srcData[srcIdx+3];
            } else {
                // Out of boundaries: alpha transparent black
                destData[destIdx+3] = 0;
            }
        }
    }

    destCtx.putImageData(destImgData, 0, 0);
}

/**
 * Executes OCR. Falls back to offline simulator if offline or library failed.
 * @param {HTMLCanvasElement} canvas - Canvas containing the sign image.
 * @param {string} langCode - Language code target ('auto', 'hin', 'tam', etc.).
 * @param {boolean} forceOffline - If true, skips Tesseract API and triggers simulation immediately.
 * @param {function} onProgress - Callback for OCR progress updates.
 * @returns {Promise<{text: string, confidence: number, blocks: Array}>}
 */
export async function performOCR(canvas, langCode = 'auto', forceOffline = false, onProgress = () => {}) {
    const startTime = Date.now();
    
    // Check if network status is offline
    const isNetworkOffline = !navigator.onLine;

    if (forceOffline || isNetworkOffline || typeof Tesseract === 'undefined') {
        // Run Simulated OCR Pipeline
        return new Promise((resolve) => {
            onProgress({ status: 'initializing api', progress: 0.1 });
            
            setTimeout(() => {
                onProgress({ status: 'recognizing text', progress: 0.6 });
                
                setTimeout(() => {
                    // Match a representative mock sample based on selected language
                    let sample = OFFLINE_OCR_SAMPLES.find(s => s.lang === langCode);
                    
                    if (!sample) {
                        // General fallback
                        sample = OFFLINE_OCR_SAMPLES[Math.floor(Math.random() * OFFLINE_OCR_SAMPLES.length)];
                    }

                    // Mock word boxes for AR overlay positioning
                    const words = sample.text.split(/[\s\n]+/);
                    const mockBlocks = words.map((w, index) => ({
                        text: w,
                        confidence: sample.confidence,
                        bbox: {
                            x0: 50 + index * 40,
                            y0: 60 + (index % 2) * 45,
                            x1: 150 + index * 40,
                            y1: 100 + (index % 2) * 45
                        }
                    }));

                    resolve({
                        text: sample.text,
                        confidence: sample.confidence,
                        blocks: mockBlocks,
                        simulated: true,
                        time: Date.now() - startTime
                    });
                }, 800);
            }, 400);
        });
    }

    // ONLINE TESSERACT.JS EXECUTION
    try {
        onProgress({ status: 'initializing engine', progress: 0.0 });
        
        // Convert 'auto' or multi-lang mappings for Tesseract (e.g. Tamil+English)
        let modelLangs = 'eng'; // default fallback
        if (langCode === 'auto') {
            // Check if we can search multi languages together (Tesseract supports joining models with '+')
            modelLangs = 'hin+tam+tel+kan+mal+ben+eng';
        } else {
            modelLangs = langCode === 'eng' ? 'eng' : `${langCode}+eng`;
        }

        const worker = await Tesseract.createWorker('eng');
        
        // If not english, load extra models
        if (langCode !== 'eng') {
            onProgress({ status: 'loading language models', progress: 0.3 });
            // In full implementation, Tesseract loadLanguage handles the dynamic fetch
            // worker.loadLanguage(modelLangs)
        }

        onProgress({ status: 'processing page layout', progress: 0.5 });
        
        // Run OCR
        const result = await Tesseract.recognize(canvas, modelLangs, {
            logger: m => {
                if (m.status === 'recognizing text') {
                    onProgress({ status: 'extracting characters', progress: 0.5 + m.progress * 0.5 });
                }
            }
        });

        await worker.terminate();

        // Extract words details for AR boxes drawing
        const blocks = [];
        if (result.data && result.data.words) {
            result.data.words.forEach(w => {
                blocks.push({
                    text: w.text,
                    confidence: w.confidence,
                    bbox: w.bbox // {x0, y0, x1, y1}
                });
            });
        }

        return {
            text: result.data.text || 'No text detected',
            confidence: Math.round(result.data.confidence || 0),
            blocks: blocks,
            simulated: false,
            time: Date.now() - startTime
        };

    } catch (error) {
        console.error("Tesseract OCR crashed, switching to simulated fallback:", error);
        // Direct recursive fallback to offline mode
        return performOCR(canvas, langCode, true, onProgress);
    }
}
