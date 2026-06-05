/**
 * INDSI Text-To-Speech (TTS) & Pronunciation Helper
 */

let voices = [];

// Fetch browser-supported voices
function loadVoices() {
    return new Promise((resolve) => {
        let synth = window.speechSynthesis;
        let id;
        
        const check = () => {
            voices = synth.getVoices();
            if (voices.length > 0) {
                clearInterval(id);
                resolve(voices);
            }
        };

        id = setInterval(check, 50);
        check();
    });
}

// Initial voice loader trigger
loadVoices().then(v => {
    // console.log("INDSI TTS voices loaded:", v.length);
});

// Map target languages to standard ISO locale code tags
const LOCALE_MAP = {
    hin: ['hi-IN', 'hi'],
    tam: ['ta-IN', 'ta'],
    tel: ['te-IN', 'te'],
    kan: ['kn-IN', 'kn'],
    mal: ['ml-IN', 'ml'],
    ben: ['bn-IN', 'bn'],
    ara: ['ar-SA', 'ar'],
    rus: ['ru-RU', 'ru'],
    jpn: ['ja-JP', 'ja'],
    chi_sim: ['zh-CN', 'zh'],
    eng: ['en-US', 'en-GB', 'en']
};

/**
 * Finds the best installed system voice matching a language key
 * @param {string} langKey - Language key (e.g. 'hin', 'tam', 'eng')
 * @returns {SpeechSynthesisVoice|null}
 */
export function getBestVoice(langKey) {
    if (!voices || voices.length === 0) {
        voices = window.speechSynthesis.getVoices();
    }

    const locales = LOCALE_MAP[langKey] || ['en-US'];
    
    for (const locale of locales) {
        // Exact match check
        const match = voices.find(v => v.lang.toLowerCase() === locale.toLowerCase());
        if (match) return match;
    }

    // Fuzzy check (starts with language prefix like 'hi', 'ta')
    for (const locale of locales) {
        const langPrefix = locale.split('-')[0].toLowerCase();
        const fuzzyMatch = voices.find(v => v.lang.toLowerCase().startsWith(langPrefix));
        if (fuzzyMatch) return fuzzyMatch;
    }

    return null;
}

/**
 * Speaks text using the Web Speech Synthesis API.
 * Handles fallbacks if the primary language is not supported.
 * @param {string} originalText - The original text to read.
 * @param {string} transliteratedText - The English phonetic text to read as fallback.
 * @param {string} langKey - Language key (e.g. 'hin', 'tam', 'eng')
 * @param {number} rate - Speech speed rate (0.5 to 2.0)
 */
export async function speak(originalText, transliteratedText, langKey, rate = 0.9) {
    const synth = window.speechSynthesis;
    
    if (synth.speaking) {
        synth.cancel(); // Stop current speech
    }

    await loadVoices(); // Ensure fresh voices are loaded

    let voice = getBestVoice(langKey);
    let textToSpeak = originalText;
    let speakLocale = voice ? voice.lang : 'en-US';

    // Fallback scenario: If no voice exists for the target language (e.g., Tamil on some Windows platforms)
    // We read the English phonetic transliteration using a standard English voice.
    if (!voice && langKey !== 'eng' && transliteratedText) {
        voice = getBestVoice('eng');
        textToSpeak = transliteratedText; // Read phonetic spelling
        speakLocale = 'en-US';
        console.warn(`TTS: No native voice found for '${langKey}'. Falling back to English phonetics pronunciation.`);
    }

    const utterance = new SpeechSynthesisUtterance(textToSpeak);
    if (voice) {
        utterance.voice = voice;
    }
    utterance.lang = speakLocale;
    utterance.rate = rate;
    utterance.pitch = 1.0;

    synth.speak(utterance);
}

/**
 * Stop any running TTS speech immediately
 */
export function stopSpeaking() {
    window.speechSynthesis.cancel();
}
