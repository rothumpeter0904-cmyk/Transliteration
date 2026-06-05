/**
 * INDSI SVG Data Visualization & Analytics Engine
 */

import { getHistory } from './history.js';

// Color map for language visualization
const SCRIPT_COLORS = {
    hin: '#7c3aed',     // Violet
    tam: '#06b6d4',     // Cyan
    tel: '#10b981',     // Emerald Green
    kan: '#fbbf24',     // Gold Yellow
    mal: '#ec4899',     // Pink
    ben: '#f97316',     // Orange
    eng: '#3b82f6',     // Cobalt Blue
    ara: '#14b8a6',     // Teal
    rus: '#ef4444',     // Crimson Red
    jpn: '#a855f7',     // Lavender
    chi_sim: '#e11d48', // Rose
    other: '#64748b'    // Slate
};

const SCRIPT_NAMES = {
    hin: 'Devanagari',
    tam: 'Tamil',
    tel: 'Telugu',
    kan: 'Kannada',
    mal: 'Malayalam',
    ben: 'Bengali',
    eng: 'Latin',
    ara: 'Arabic',
    rus: 'Cyrillic',
    jpn: 'Japanese',
    chi_sim: 'Chinese',
    other: 'Other'
};

/**
 * Aggregates statistics from history and draws SVG graphs
 */
export function renderAnalytics() {
    const history = getHistory();

    // Elements
    const totalScansEl = document.getElementById('stat-total-scans');
    const avgConfEl = document.getElementById('stat-avg-confidence');
    const avgSpeedEl = document.getElementById('stat-avg-speed');
    const topLangEl = document.getElementById('stat-top-language');
    const svgLangDist = document.getElementById('svg-lang-dist');
    const svgPerfTrends = document.getElementById('svg-perf-trends');
    const legendLangDist = document.getElementById('legend-lang-dist');

    // 1. Calculate General Statistics
    const total = history.length;
    totalScansEl.textContent = total;

    if (total === 0) {
        avgConfEl.textContent = '0%';
        avgSpeedEl.textContent = '0 ms';
        topLangEl.textContent = 'None';
        
        // Reset SVG displays
        svgLangDist.innerHTML = '<text x="100" y="100" text-anchor="middle" fill="#64748b" font-size="12">No data yet</text>';
        svgPerfTrends.innerHTML = '<text x="250" y="100" text-anchor="middle" fill="#64748b" font-size="12">No data yet</text>';
        legendLangDist.innerHTML = '';
        return;
    }

    // Averages
    let totalConf = 0;
    let totalSpeed = 0;
    let validSpeedCount = 0;
    const scriptCounts = {};

    history.forEach(item => {
        totalConf += (item.confidence || 0);
        if (item.processingTime) {
            totalSpeed += item.processingTime;
            validSpeedCount++;
        }
        
        const script = item.srcLang || 'other';
        scriptCounts[script] = (scriptCounts[script] || 0) + 1;
    });

    const avgConf = Math.round(totalConf / total);
    const avgSpeed = validSpeedCount > 0 ? Math.round(totalSpeed / validSpeedCount) : 0;

    avgConfEl.textContent = `${avgConf}%`;
    avgSpeedEl.textContent = `${avgSpeed} ms`;

    // Top Script
    let topScript = 'None';
    let topCount = 0;
    for (const [script, count] of Object.entries(scriptCounts)) {
        if (count > topCount) {
            topCount = count;
            topScript = script;
        }
    }
    topLangEl.textContent = SCRIPT_NAMES[topScript] || topScript;

    // 2. Draw Donut Chart: Script Distribution
    drawDonutChart(svgLangDist, legendLangDist, scriptCounts, total);

    // 3. Draw Line/Area Graph: Processing Trends (last 10 scans)
    drawPerformanceTrends(svgPerfTrends, history.slice(0, 10).reverse());
}

/**
 * Renders an SVG donut chart representing script ratios
 */
function drawDonutChart(svg, legend, scriptCounts, total) {
    svg.innerHTML = '';
    legend.innerHTML = '';

    let cumulativePercent = 0;
    const r = 50;
    const cx = 100;
    const cy = 100;
    const circ = 2 * Math.PI * r;

    // Sort script ratios
    const sortedScripts = Object.entries(scriptCounts).sort((a, b) => b[1] - a[1]);

    sortedScripts.forEach(([script, count]) => {
        const percent = count / total;
        const color = SCRIPT_COLORS[script] || SCRIPT_COLORS.other;
        const name = SCRIPT_NAMES[script] || script;

        // Draw SVG circle segment
        const strokeDasharray = `${percent * circ} ${circ}`;
        const strokeDashoffset = `${-cumulativePercent * circ}`;

        const circle = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
        circle.setAttribute('cx', cx);
        circle.setAttribute('cy', cy);
        circle.setAttribute('r', r);
        circle.setAttribute('class', 'chart-pie-segment');
        circle.setAttribute('stroke', color);
        circle.setAttribute('stroke-dasharray', strokeDasharray);
        circle.setAttribute('stroke-dashoffset', strokeDashoffset);
        circle.setAttribute('transform', 'rotate(-90 100 100)');
        
        // Tooltip
        const title = document.createElementNS('http://www.w3.org/2000/svg', 'title');
        title.textContent = `${name}: ${count} scan(s) (${Math.round(percent * 100)}%)`;
        circle.appendChild(title);
        
        svg.appendChild(circle);

        // Draw Legend Element
        const legendItem = document.createElement('div');
        legendItem.className = 'legend-item';
        legendItem.innerHTML = `
            <span class="legend-color" style="background-color: ${color}"></span>
            <span>${name} (${Math.round(percent * 100)}%)</span>
        `;
        legend.appendChild(legendItem);

        cumulativePercent += percent;
    });

    // Inner cutout to make it a donut
    const centerCircle = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
    centerCircle.setAttribute('cx', cx);
    centerCircle.setAttribute('cy', cy);
    centerCircle.setAttribute('r', '32');
    centerCircle.setAttribute('fill', 'var(--bg-surface-solid)');
    svg.appendChild(centerCircle);

    // Centered percentage count text
    const textVal = document.createElementNS('http://www.w3.org/2000/svg', 'text');
    textVal.setAttribute('x', cx);
    textVal.setAttribute('y', cy + 4);
    textVal.setAttribute('text-anchor', 'middle');
    textVal.setAttribute('fill', 'var(--text-primary)');
    textVal.setAttribute('font-size', '11');
    textVal.setAttribute('font-weight', 'bold');
    textVal.textContent = `${total} Scans`;
    svg.appendChild(textVal);
}

/**
 * Draws an SVG Line & Area chart tracking the processing speeds and OCR confidence percentages
 */
function drawPerformanceTrends(svg, lastScans) {
    svg.innerHTML = '';

    const width = 500;
    const height = 200;
    const padding = { top: 20, right: 40, bottom: 30, left: 50 };

    const chartWidth = width - padding.left - padding.right;
    const chartHeight = height - padding.top - padding.bottom;

    const dataCount = lastScans.length;
    if (dataCount < 2) {
        // Not enough items to connect line points, display placeholder text
        svg.innerHTML = `<text x="${width/2}" y="${height/2}" text-anchor="middle" fill="#64748b" font-size="12">Need at least 2 scans to plot trends</text>`;
        return;
    }

    // Calculate boundaries
    // Confidence is always 0 - 100
    // Processing Time can range, we determine max from data
    const maxTime = Math.max(...lastScans.map(s => s.processingTime || 0), 1000);

    // Draw Grid Lines & Axes
    for (let i = 0; i <= 4; i++) {
        const ratio = i / 4;
        const y = padding.top + chartHeight * (1 - ratio);
        
        // Grid Line
        const grid = document.createElementNS('http://www.w3.org/2000/svg', 'line');
        grid.setAttribute('x1', padding.left);
        grid.setAttribute('y1', y);
        grid.setAttribute('x2', width - padding.right);
        grid.setAttribute('y2', y);
        grid.setAttribute('class', 'chart-grid-line');
        svg.appendChild(grid);

        // Left axis labels (Confidence %)
        const labelLeft = document.createElementNS('http://www.w3.org/2000/svg', 'text');
        labelLeft.setAttribute('x', padding.left - 10);
        labelLeft.setAttribute('y', y + 4);
        labelLeft.setAttribute('text-anchor', 'end');
        labelLeft.setAttribute('class', 'chart-axis-text');
        labelLeft.textContent = `${Math.round(ratio * 100)}%`;
        svg.appendChild(labelLeft);

        // Right axis labels (Speed ms)
        const labelRight = document.createElementNS('http://www.w3.org/2000/svg', 'text');
        labelRight.setAttribute('x', width - padding.right + 10);
        labelRight.setAttribute('y', y + 4);
        labelRight.setAttribute('text-anchor', 'start');
        labelRight.setAttribute('class', 'chart-axis-text');
        labelRight.textContent = `${Math.round(ratio * maxTime)}ms`;
        svg.appendChild(labelRight);
    }

    // Draw bottom X Axis scan numbering labels
    lastScans.forEach((scan, index) => {
        const x = padding.left + (index / (dataCount - 1)) * chartWidth;
        const text = document.createElementNS('http://www.w3.org/2000/svg', 'text');
        text.setAttribute('x', x);
        text.setAttribute('y', height - padding.bottom + 18);
        text.setAttribute('text-anchor', 'middle');
        text.setAttribute('class', 'chart-axis-text');
        text.textContent = `#${index + 1}`;
        svg.appendChild(text);
    });

    // Generate path points
    let confPoints = [];
    let speedPoints = [];

    lastScans.forEach((scan, index) => {
        const x = padding.left + (index / (dataCount - 1)) * chartWidth;
        
        // Confidence Y coordinate (0-100%)
        const cy = padding.top + chartHeight * (1 - (scan.confidence || 0) / 100);
        confPoints.push({ x, y: cy, val: scan.confidence });

        // Speed Y coordinate
        const sy = padding.top + chartHeight * (1 - (scan.processingTime || 0) / maxTime);
        speedPoints.push({ x, y: sy, val: scan.processingTime });
    });

    // 1. Draw Confidence Area & Line (Emerald Green)
    drawAreaAndLine(svg, confPoints, '#10b981', 'rgba(16, 185, 129, 0.1)', height - padding.bottom);
    
    // 2. Draw Processing Time Area & Line (Cyan)
    drawAreaAndLine(svg, speedPoints, '#06b6d4', 'rgba(6, 182, 212, 0.1)', height - padding.bottom);

    // Draw Axes Lines
    const xAxis = document.createElementNS('http://www.w3.org/2000/svg', 'line');
    xAxis.setAttribute('x1', padding.left);
    xAxis.setAttribute('y1', height - padding.bottom);
    xAxis.setAttribute('x2', width - padding.right);
    xAxis.setAttribute('y2', height - padding.bottom);
    xAxis.setAttribute('class', 'chart-axis-line');
    svg.appendChild(xAxis);
}

/**
 * Helper to draw line graphs with filled area beneath
 */
function drawAreaAndLine(svg, points, strokeColor, fillColor, bottomY) {
    if (points.length === 0) return;

    // Construct SVG paths
    let linePathD = `M ${points[0].x} ${points[0].y}`;
    let areaPathD = `M ${points[0].x} ${bottomY} L ${points[0].x} ${points[0].y}`;

    for (let i = 1; i < points.length; i++) {
        linePathD += ` L ${points[i].x} ${points[i].y}`;
        areaPathD += ` L ${points[i].x} ${points[i].y}`;
    }

    areaPathD += ` L ${points[points.length - 1].x} ${bottomY} Z`;

    // 1. Draw Area Fill
    const area = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    area.setAttribute('d', areaPathD);
    area.setAttribute('fill', fillColor);
    svg.appendChild(area);

    // 2. Draw Line Path
    const line = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    line.setAttribute('d', linePathD);
    line.setAttribute('class', 'chart-line-path');
    line.setAttribute('stroke', strokeColor);
    svg.appendChild(line);

    // 3. Draw Point Dots
    points.forEach(pt => {
        const dot = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
        dot.setAttribute('cx', pt.x);
        dot.setAttribute('cy', pt.y);
        dot.setAttribute('r', '4');
        dot.setAttribute('fill', '#ffffff');
        dot.setAttribute('stroke', strokeColor);
        dot.setAttribute('stroke-width', '2');
        
        const title = document.createElementNS('http://www.w3.org/2000/svg', 'title');
        title.textContent = `Value: ${pt.val}`;
        dot.appendChild(title);

        svg.appendChild(dot);
    });
}
