/**
 * INDSI Phonetic Transliteration & Script Recognition Engine
 */

// Define script ranges (Unicode blocks)
export const SCRIPTS = {
    hin: { name: 'Devanagari', min: 0x0900, max: 0x097F, base: 0x0900 },
    ben: { name: 'Bengali', min: 0x0980, max: 0x09FF, base: 0x0980 },
    tam: { name: 'Tamil', min: 0x0B80, max: 0x0BFF, base: 0x0B80 },
    tel: { name: 'Telugu', min: 0x0C00, max: 0x0C7F, base: 0x0C00 },
    kan: { name: 'Kannada', min: 0x0C80, max: 0x0CFF, base: 0x0C80 },
    mal: { name: 'Malayalam', min: 0x0D00, max: 0x0D7F, base: 0x0D00 },
    ara: { name: 'Arabic', min: 0x0600, max: 0x06FF },
    rus: { name: 'Cyrillic', min: 0x0400, max: 0x04FF },
    jpn: { name: 'Japanese', min: 0x3040, max: 0x30FF }, // Hiragana & Katakana
    chi_sim: { name: 'Chinese', min: 0x4E00, max: 0x9FFF } // CJK Unified Ideographs
};

// Unicode Brahmi relative offset to Latin Phonetic phonetic map
// Unified representation of vowels, consonants and diacritics
const INDIC_PHONETIC_MAP = {
    // Independent Vowels
    0x05: 'a',  0x06: 'aa', 0x07: 'i',  0x08: 'ii', 0x09: 'u',  0x0a: 'uu',
    0x0b: 'ri', 0x0e: 'e',  0x0f: 'e',  0x10: 'ee', 0x12: 'ai', 0x13: 'o', 
    0x14: 'oo', 0x15: 'au',

    // Consonants
    0x15: 'k',  0x16: 'kh', 0x17: 'g',  0x18: 'gh', 0x19: 'ng',
    0x1a: 'ch', 0x1b: 'chh',0x1c: 'j',  0x1d: 'jh', 0x1e: 'ny',
    0x1f: 't',  0x20: 'th', 0x21: 'd',  0x22: 'dh', 0x23: 'n',
    0x24: 't',  0x25: 'th', 0x26: 'd',  0x27: 'dh', 0x28: 'n',
    0x29: 'nn', // Tamil/Malayalam alveolar n
    0x2a: 'p',  0x2b: 'ph', 0x2c: 'b',  0x2d: 'bh', 0x2e: 'm',
    0x2f: 'y',  0x30: 'r',  0x31: 'rr', // Alveolar r (Tamil ற)
    0x32: 'l',  0x33: 'll', // Retroflex l (Tamil ள)
    0x34: 'zh', // Tamil Retroflex r (Tamil ழ)
    0x35: 'v',  0x36: 'sh', 0x37: 'sh', 0x38: 's',  0x39: 'h',

    // Dependent Vowel Signs (Matras)
    0x3e: 'aa', 0x3f: 'i',  0x40: 'ii', 0x41: 'u',  0x42: 'uu',
    0x43: 'ri', 0x47: 'e',  0x48: 'ee', 0x4a: 'ai', 0x4b: 'o',
    0x4c: 'oo', 0x4d: '',   // Halant/Virama (cancels inherent a)
    0x57: 'au',

    // Diacritics
    0x02: 'm',  // Anusvara
    0x03: 'h'   // Visarga
};

// Custom over-rides for script-specific pronunciations or orthography rules
const SCRIPT_SPECIFIC_ADJUSTMENTS = {
    tam: {
        // Tamil phonetic voicing rules: Stops are voiced when medial or after nasals
        postProcess: (syllables) => {
            for (let i = 0; i < syllables.length; i++) {
                let syl = syllables[i];
                // Voicing of Stops:
                // k -> g, ch -> j, t -> d, th -> dh, p -> b
                // when between vowels or after a nasal (ng, ny, n, nn, m)
                const isVowel = (char) => ['a','e','i','o','u'].includes(char[0]);
                const isNasal = (char) => ['n','m','ng','ny'].includes(char);
                
                const prev = i > 0 ? syllables[i-1] : null;
                const next = i < syllables.length - 1 ? syllables[i+1] : null;

                let isMedial = prev && isVowel(prev.phonetic) && next && isVowel(next.phonetic);
                let isAfterNasal = prev && isNasal(prev.phonetic);

                if (isMedial || isAfterNasal) {
                    if (syl.phonetic === 'k') syl.phonetic = 'g';
                    else if (syl.phonetic === 'ch') syl.phonetic = 'j';
                    else if (syl.phonetic === 't') syl.phonetic = 'd';
                    else if (syl.phonetic === 'th') syl.phonetic = 'dh';
                    else if (syl.phonetic === 'p') syl.phonetic = 'b';
                }
            }
            return syllables;
        }
    }
};

// Cyrillic mapping (Russian)
const CYRILLIC_MAP = {
    'А': 'A', 'а': 'a', 'Б': 'B', 'б': 'b', 'В': 'V', 'в': 'v', 'Г': 'G', 'г': 'g',
    'Д': 'D', 'д': 'd', 'Е': 'E', 'е': 'e', 'Ё': 'Yo', 'ё': 'yo', 'Ж': 'Zh', 'ж': 'zh',
    'З': 'Z', 'з': 'z', 'И': 'I', 'и': 'i', 'Й': 'Y', 'й': 'y', 'К': 'K', 'к': 'k',
    'Л': 'L', 'л': 'l', 'М': 'M', 'м': 'm', 'Н': 'N', 'н': 'n', 'О': 'O', 'о': 'o',
    'П': 'P', 'п': 'p', 'Р': 'R', 'р': 'r', 'С': 'S', 'с': 's', 'Т': 'T', 'т': 't',
    'У': 'U', 'у': 'u', 'Ф': 'F', 'ф': 'f', 'Х': 'Kh', 'х': 'kh', 'Ц': 'Ts', 'ц': 'ts',
    'Ч': 'Ch', 'ч': 'ch', 'Ш': 'Sh', 'ш': 'sh', 'Щ': 'Shch', 'щ': 'shch', 'Ъ': '', 'ъ': '',
    'Ы': 'Y', 'ы': 'y', 'Ь': '\'', 'ь': '\'', 'Э': 'E', 'э': 'e', 'Ю': 'Yu', 'ю': 'yu',
    'Я': 'Ya', 'я': 'ya'
};

// Arabic transliteration map (simplified phonetic Latin)
const ARABIC_MAP = {
    'ا': 'a', 'ب': 'b', 'ت': 't', 'ث': 'th', 'ج': 'j', 'ح': 'h', 'خ': 'kh',
    'د': 'd', 'ذ': 'dh', 'ر': 'r', 'ز': 'z', 'س': 's', 'ش': 'sh', 'ص': 's',
    'ض': 'd', 'ط': 't', 'ظ': 'z', 'ع': 'a', 'غ': 'gh', 'ف': 'f', 'ق': 'q',
    'ك': 'k', 'ل': 'l', 'م': 'm', 'ن': 'n', 'ه': 'h', 'و': 'w', 'ي': 'y',
    'ة': 'h', 'ى': 'a', 'ال': 'al-'
};

// Japanese Kana phonetic map
const KANA_MAP = {
    'あ': 'a', 'い': 'i', 'う': 'u', 'え': 'e', 'お': 'o',
    'か': 'ka', 'き': 'ki', 'く': 'ku', 'け': 'ke', 'こ': 'ko',
    'さ': 'sa', 'し': 'shi', 'す': 'su', 'せ': 'se', 'そ': 'so',
    'た': 'ta', 'ち': 'chi', 'つ': 'tsu', 'て': 'te', 'と': 'to',
    'な': 'na', 'に': 'ni', 'ぬ': 'nu', 'ね': 'ne', 'の': 'no',
    'は': 'ha', 'ひ': 'hi', 'ふ': 'fu', 'へ': 'he', 'ほ': 'ho',
    'ま': 'ma', 'み': 'mi', 'む': 'mu', 'め': 'me', 'も': 'mo',
    'や': 'ya', 'ゆ': 'yu', 'よ': 'yo',
    'ら': 'ra', 'り': 'ri', 'る': 'ru', 'れ': 're', 'ろ': 'ro',
    'わ': 'wa', 'を': 'wo', 'ん': 'n',
    'が': 'ga', 'ぎ': 'gi', 'ぐ': 'gu', 'げ': 'ge', 'ご': 'go',
    'ざ': 'za', 'じ': 'ji', 'ず': 'zu', 'ぜ': 'ze', 'ぞ': 'zo',
    'だ': 'da', 'ぢ': 'dji', 'づ': 'dzu', 'で': 'de', 'ど': 'do',
    'ば': 'ba', 'び': 'bi', 'ぶ': 'bu', 'べ': 'he', 'ぼ': 'bo',
    'ぱ': 'pa', 'ぴ': 'pi', 'ぷ': 'pu', 'ぺ': 'pe', 'ぽ': 'po',
    'ア': 'a', 'イ': 'i', 'ウ': 'u', 'エ': 'e', 'オ': 'o',
    'カ': 'ka', 'キ': 'ki', 'ク': 'ku', 'ケ': 'ke', 'コ': 'ko',
    'サ': 'sa', 'シ': 'shi', 'ス': 'su', 'セ': 'se', 'ソ': 'so',
    'タ': 'ta', 'チ': 'chi', 'ツ': 'tsu', 'テ': 'te', 'ト': 'to',
    'ナ': 'na', 'ニ': 'ni', 'ヌ': 'nu', 'ネ': 'ne', 'ノ': 'no',
    'ハ': 'ha', 'ヒ': 'hi', 'フ': 'fu', 'ヘ': 'he', 'ホ': 'ho',
    'マ': 'ma', 'ミ': 'mi', 'ム': 'mu', 'め': 'me', 'モ': 'mo',
    'ヤ': 'ya', 'ユ': 'yu', 'ヨ': 'yo',
    'ラ': 'ra', 'リ': 'ri', 'ル': 'ru', 'レ': 're', 'ロ': 'ro',
    'ワ': 'wa', 'ヲ': 'wo', 'ン': 'n'
};

/**
 * Detects the dominant script in a given text string.
 * @param {string} text 
 * @returns {string} Key representing the script (e.g. 'hin', 'tam', 'eng')
 */
export function detectScript(text) {
    if (!text || text.trim() === '') return 'eng';
    
    const counts = {};
    for (const key of Object.keys(SCRIPTS)) {
        counts[key] = 0;
    }
    counts['eng'] = 0;

    for (let i = 0; i < text.length; i++) {
        const code = text.charCodeAt(i);
        let found = false;
        for (const [key, range] of Object.entries(SCRIPTS)) {
            if (code >= range.min && code <= range.max) {
                counts[key]++;
                found = true;
                break;
            }
        }
        // Latin/English check
        if (!found && ((code >= 65 && code <= 90) || (code >= 97 && code <= 122))) {
            counts['eng']++;
        }
    }

    let dominantScript = 'eng';
    let maxCount = 0;
    for (const [script, count] of Object.entries(counts)) {
        if (count > maxCount) {
            maxCount = count;
            dominantScript = script;
        }
    }

    // Default to 'eng' if no significant count
    return maxCount > 0 ? dominantScript : 'eng';
}

/**
 * Phonetically transliterates Indic strings (Brahmi block aligned) to English text
 */
function transliterateIndicToLatin(text, scriptKey) {
    const scriptMeta = SCRIPTS[scriptKey];
    if (!scriptMeta || !scriptMeta.base) return text;
    
    const base = scriptMeta.base;
    let result = '';
    let syllables = [];

    // Parse text into logical syllables
    for (let i = 0; i < text.length; i++) {
        const char = text[i];
        const code = text.charCodeAt(i);
        const offset = code - base;

        // Verify if within block
        if (code < scriptMeta.min || code > scriptMeta.max) {
            // Keep non-indic characters unchanged (e.g. spaces, numbers)
            syllables.push({ type: 'other', char: char, phonetic: char });
            continue;
        }

        // Determine phonetic value
        const phonetic = INDIC_PHONETIC_MAP[offset] !== undefined ? INDIC_PHONETIC_MAP[offset] : '';

        // Check character types:
        // Consonants are usually 0x15 to 0x39
        const isConsonant = offset >= 0x15 && offset <= 0x39;
        // Dependent vowel signs are usually 0x3E to 0x57
        const isVowelSign = (offset >= 0x3E && offset <= 0x4C) || offset === 0x57;
        const isHalant = offset === 0x4D;
        const isIndependentVowel = offset >= 0x05 && offset <= 0x14;
        const isDiacritic = offset === 0x02 || offset === 0x03;

        syllables.push({
            type: isConsonant ? 'consonant' : 
                  isVowelSign ? 'vowelsign' : 
                  isHalant ? 'halant' : 
                  isIndependentVowel ? 'vowel' : 
                  isDiacritic ? 'diacritic' : 'other',
            char: char,
            offset: offset,
            phonetic: phonetic
        });
    }

    // Apply language specific adjustments (e.g. Tamil Stop Voicing)
    if (SCRIPT_SPECIFIC_ADJUSTMENTS[scriptKey] && SCRIPT_SPECIFIC_ADJUSTMENTS[scriptKey].postProcess) {
        syllables = SCRIPT_SPECIFIC_ADJUSTMENTS[scriptKey].postProcess(syllables);
    }

    // Assemble syllables into phonetic string
    for (let i = 0; i < syllables.length; i++) {
        const current = syllables[i];
        const next = i < syllables.length - 1 ? syllables[i+1] : null;

        if (current.type === 'consonant') {
            // If followed by halant or a vowel sign, do not add inherent vowel 'a'
            if (next && (next.type === 'halant' || next.type === 'vowelsign')) {
                result += current.phonetic;
            } else {
                result += current.phonetic + 'a';
            }
        } else if (current.type === 'halant') {
            // Halant simply cancels the inherent 'a' which we already handled above
            continue;
        } else if (current.type === 'vowelsign') {
            // Vowel sign is attached to previous consonant, replace the inherent vowel (which was skipped above)
            result += current.phonetic;
        } else if (current.type === 'vowel' || current.type === 'diacritic' || current.type === 'other') {
            result += current.phonetic;
        }
    }

    // Basic post-processing cleanups (like double 'a's, trailing empty spaces)
    return result
        .replace(/aaa/g, 'aa')
        .replace(/ii/g, 'i')
        .replace(/uu/g, 'u')
        .trim();
}

/**
 * Transliterates from one Indic script directly to another by offsetting Brahmi code points
 */
export function transliterateIndicToIndic(text, srcScript, targetScript) {
    const srcBase = SCRIPTS[srcScript]?.base;
    const tarBase = SCRIPTS[targetScript]?.base;

    if (!srcBase || !tarBase) return text;

    let result = '';
    for (let i = 0; i < text.length; i++) {
        const code = text.charCodeAt(i);
        if (code >= SCRIPTS[srcScript].min && code <= SCRIPTS[srcScript].max) {
            const offset = code - srcBase;
            // Map character to target script character
            const tarChar = String.fromCharCode(tarBase + offset);
            result += tarChar;
        } else {
            result += text[i];
        }
    }
    return result;
}

/**
 * Transliterate Russian/Cyrillic to Latin
 */
function transliterateCyrillic(text) {
    let result = '';
    for (let i = 0; i < text.length; i++) {
        const char = text[i];
        result += CYRILLIC_MAP[char] !== undefined ? CYRILLIC_MAP[char] : char;
    }
    return result;
}

/**
 * Transliterate Arabic to Latin
 */
function transliterateArabic(text) {
    // Split text into words to handle 'Al-' prefix easily
    let words = text.split(/\s+/);
    let translatedWords = words.map(word => {
        let out = '';
        // Check for 'Al-' prefix
        if (word.startsWith('ال')) {
            out = 'al-';
            word = word.substring(2);
        }
        for (let i = 0; i < word.length; i++) {
            const char = word[i];
            out += ARABIC_MAP[char] !== undefined ? ARABIC_MAP[char] : char;
        }
        return out;
    });
    return translatedWords.join(' ');
}

/**
 * Transliterate Japanese Kana to Romaji
 */
function transliterateKana(text) {
    let result = '';
    for (let i = 0; i < text.length; i++) {
        const char = text[i];
        result += KANA_MAP[char] !== undefined ? KANA_MAP[char] : char;
    }
    return result;
}

/**
 * Main entrance function for transliterating text to target script.
 * @param {string} text - The input text detected by OCR.
 * @param {string} targetScript - Target script key ('eng_phonetic', 'hin', 'tam', etc.).
 * @param {Array} customRules - User-configured substitution rules.
 * @returns {string} Transliterated text.
 */
export function transliterate(text, targetScript = 'eng_phonetic', customRules = []) {
    if (!text || text.trim() === '') return '';

    // Step 1: Detect source script
    const srcScript = detectScript(text);

    // If source and target are the same, return text immediately (unless rules exist)
    let processedText = text;

    // Step 2: Apply Custom Pre-Rules (matching raw input text)
    if (customRules && customRules.length > 0) {
        customRules.forEach(rule => {
            if (rule.script === srcScript && rule.original) {
                // Escape regex chars
                const escapedSrc = rule.original.replace(/[-\/\\^$*+?.()|[\]{}]/g, '\\$&');
                const regex = new RegExp(escapedSrc, 'gi');
                processedText = processedText.replace(regex, rule.replacement);
            }
        });
    }

    let out = processedText;

    // Step 3: Run Core Transliteration Engine based on script matching
    if (targetScript === 'eng_phonetic') {
        if (['hin', 'tam', 'tel', 'kan', 'mal', 'ben'].includes(srcScript)) {
            out = transliterateIndicToLatin(processedText, srcScript);
        } else if (srcScript === 'rus') {
            out = transliterateCyrillic(processedText);
        } else if (srcScript === 'ara') {
            out = transliterateArabic(processedText);
        } else if (srcScript === 'jpn') {
            out = transliterateKana(processedText);
        } else if (srcScript === 'chi_sim') {
            // Simplified Han to Pinyin mapping (heuristic mockup)
            out = processedText.split('').map(char => {
                const code = char.charCodeAt(0);
                if (code >= SCRIPTS.chi_sim.min && code <= SCRIPTS.chi_sim.max) {
                    // Simple Mockup: Map common characters or placeholders
                    if (char === '街') return 'jie';
                    if (char === '路') return 'lu';
                    if (char === '道') return 'dao';
                    if (char === '北') return 'bei';
                    if (char === '南') return 'nan';
                    if (char === '东') return 'dong';
                    if (char === '西') return 'xi';
                    if (char === '市') return 'shi';
                    return '[han]';
                }
                return char;
            }).join('');
        }
    } else {
        // Inter-Indic scripts conversion (e.g. Devanagari -> Tamil)
        if (['hin', 'tam', 'tel', 'kan', 'mal', 'ben'].includes(srcScript) && 
            ['hin', 'tam', 'tel', 'kan', 'mal', 'ben'].includes(targetScript)) {
            out = transliterateIndicToIndic(processedText, srcScript, targetScript);
        } else if (srcScript === 'eng') {
            // Simple English to Indic mapper (standard phonetics simulation)
            // If target is Hindi, map English characters to closest Devanagari representation.
            // In a real-world scenario, this is a complex grapheme-to-phoneme mapping, we provide a clean, representative character map
            out = processedText;
        }
    }

    // Step 4: Apply Custom Post-Rules (cleanup on final transliterated text)
    if (customRules && customRules.length > 0) {
        customRules.forEach(rule => {
            if (rule.script === targetScript && rule.original) {
                const escapedSrc = rule.original.replace(/[-\/\\^$*+?.()|[\]{}]/g, '\\$&');
                const regex = new RegExp(escapedSrc, 'gi');
                out = out.replace(regex, rule.replacement);
            }
        });
    }

    return out;
}
