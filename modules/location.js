/**
 * INDSI Geolocation & Place Name Autocorrect Engine
 */

// Default place dictionary database mapped to regional coordinates
export let placeDictionary = [
    { name: "Bengaluru", lat: 12.9716, lng: 77.5946, tags: ["bengaluru", "bangalore", "kempapura", "indiranagar", "koramangala", "mg road", "hebbal", "whitefield", "electronic city", "yeswanthpur", "jayanagar", "marathahalli"] },
    { name: "Chennai", lat: 13.0827, lng: 80.2707, tags: ["chennai", "madras", "adyar", "mylapore", "egmore", "t nagar", "velachery", "guindy", "tambaram", "chromepet", "anna nagar", "nanganallur"] },
    { name: "Mumbai", lat: 19.0760, lng: 72.8777, tags: ["mumbai", "bombay", "bandra", "colaba", "andheri", "dadar", "borivali", "kurla", "thane", "chembur", "juhu", "nariman point"] },
    { name: "Delhi", lat: 28.6139, lng: 77.2090, tags: ["delhi", "new delhi", "connaught place", "karol bagh", "chandni chowk", "saket", "dwarka", "rohin", "noida", "gurugram", "ghaziabad", "lajpat nagar"] },
    { name: "Kolkata", lat: 22.5726, lng: 88.3639, tags: ["kolkata", "calcutta", "howrah", "salt lake", "park street", "garia", "jadavpur", "dum dum", "behala", "shyambazar", "new town", "alipore"] }
];

/**
 * Calculates distance between two coordinates in kilometers using Haversine formula
 */
export function calculateDistance(lat1, lon1, lat2, lon2) {
    const R = 6371; // Radius of the Earth in km
    const dLat = (lat2 - lat1) * Math.PI / 180;
    const dLon = (lon2 - lon1) * Math.PI / 180;
    const a = 
        Math.sin(dLat / 2) * Math.sin(dLat / 2) +
        Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) * 
        Math.sin(dLon / 2) * Math.sin(dLon / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    return R * c;
}

/**
 * Compute Levenshtein distance between two strings to measure spelling difference
 */
export function levenshteinDistance(str1, str2) {
    const track = Array(str2.length + 1).fill(null).map(() => 
                  Array(str1.length + 1).fill(null));
    
    for (let i = 0; i <= str1.length; i += 1) {
        track[0][i] = i;
    }
    for (let j = 0; j <= str2.length; j += 1) {
        track[j][0] = j;
    }
    
    for (let j = 1; j <= str2.length; j += 1) {
        for (let i = 1; i <= str1.length; i += 1) {
            const indicator = str1[i - 1] === str2[j - 1] ? 0 : 1;
            track[j][i] = Math.min(
                track[j][i - 1] + 1, // deletion
                track[j - 1][i] + 1, // insertion
                track[j - 1][i - 1] + indicator // substitution
            );
        }
    }
    return track[str2.length][str1.length];
}

/**
 * Fetches current user coordinates via Geolocation API
 * @returns {Promise<{lat: number, lng: number}>}
 */
export function getUserLocation() {
    return new Promise((resolve, reject) => {
        if (!navigator.geolocation) {
            reject(new Error("Geolocation is not supported by your browser"));
            return;
        }

        navigator.geolocation.getCurrentPosition(
            (position) => {
                resolve({
                    lat: position.coords.latitude,
                    lng: position.coords.longitude
                });
            },
            (error) => {
                reject(error);
            },
            { enableHighAccuracy: true, timeout: 5000 }
        );
    });
}

/**
 * Identify closest city/region in database based on coordinate distances
 * @param {number} lat 
 * @param {number} lng 
 * @returns {object|null} The closest region object
 */
export function getClosestRegion(lat, lng) {
    let closest = null;
    let minDistance = Infinity;

    placeDictionary.forEach(place => {
        const dist = calculateDistance(lat, lng, place.lat, place.lng);
        if (dist < minDistance && dist < 100) { // Limit to 100km radius
            minDistance = dist;
            closest = place;
        }
    });

    return closest;
}

/**
 * Automatically validates and corrects spelling mistakes in OCR text using local place dictionary tags
 * @param {string} text - The input OCR text (often containing typos).
 * @param {number} lat - Current latitude (optional).
 * @param {number} lng - Current longitude (optional).
 * @returns {object} Object containing corrected text and matched place name.
 */
export function validateAndCorrectPlace(text, lat = null, lng = null) {
    if (!text || text.trim() === '') return { correctedText: text, matchedPlace: 'None' };

    let activeRegion = null;
    if (lat !== null && lng !== null) {
        activeRegion = getClosestRegion(lat, lng);
    }

    // Determine dictionary set to search
    // If we have GPS coordinates, we search tags of the closest region.
    // If not, we search all tags in the database.
    let candidateTags = [];
    if (activeRegion) {
        candidateTags = activeRegion.tags.map(t => ({ tag: t, region: activeRegion.name }));
    } else {
        placeDictionary.forEach(place => {
            place.tags.forEach(tag => {
                candidateTags.push({ tag: tag, region: place.name });
            });
        });
    }

    // Split text into lines/words and search for corrections
    let words = text.split(/[\s,./\-\u2013]+/);
    let correctedWords = [...words];
    let matchedPlace = 'None';
    let correctionMade = false;

    for (let w = 0; w < words.length; w++) {
        const word = words[w].toLowerCase().trim();
        if (word.length < 4) continue; // Skip short words to avoid false positive corrections

        let bestMatch = null;
        let minDistance = 3; // Maximum distance threshold (max 2 characters off)

        for (let i = 0; i < candidateTags.length; i++) {
            const cand = candidateTags[i];
            const distance = levenshteinDistance(word, cand.tag);
            
            if (distance < minDistance) {
                // Adjust threshold dynamically based on length
                const lengthThreshold = Math.ceil(cand.tag.length * 0.35); // 35% of length
                if (distance <= lengthThreshold) {
                    minDistance = distance;
                    bestMatch = cand;
                }
            }
        }

        if (bestMatch) {
            // Capitalize appropriately to match original word case
            const correctedVal = bestMatch.tag.charAt(0).toUpperCase() + bestMatch.tag.slice(1);
            correctedWords[w] = correctedVal;
            matchedPlace = bestMatch.region;
            correctionMade = true;
        }
    }

    const correctedText = correctionMade ? correctedWords.join(' ') : text;
    return { correctedText, matchedPlace };
}

/**
 * Adds a new location database dictionary coordinates entry
 */
export function addPlaceNameEntry(name, lat, lng) {
    if (!name || isNaN(lat) || isNaN(lng)) return false;
    
    // Check if exists
    const exists = placeDictionary.some(p => p.name.toLowerCase() === name.toLowerCase());
    if (exists) return false;

    placeDictionary.push({
        name: name,
        lat: parseFloat(lat),
        lng: parseFloat(lng),
        tags: [name.toLowerCase()]
    });
    return true;
}

/**
 * Removes a place name dictionary entry
 */
export function removePlaceNameEntry(name) {
    placeDictionary = placeDictionary.filter(p => p.name.toLowerCase() !== name.toLowerCase());
}
