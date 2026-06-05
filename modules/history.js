/**
 * INDSI Local Database & Export Services
 */

const STORAGE_KEY = 'indsi_scan_history';

/**
 * Retrieves all saved scan records
 * @returns {Array} List of scan objects
 */
export function getHistory() {
    try {
        const stored = localStorage.getItem(STORAGE_KEY);
        return stored ? JSON.parse(stored) : [];
    } catch (e) {
        console.error("Error reading scan history:", e);
        return [];
    }
}

/**
 * Saves a new scan record to storage
 * @param {object} record - Record containing text, coordinates, confidence etc.
 * @returns {Array} The updated history list
 */
export function saveScanRecord(record) {
    const history = getHistory();
    const newRecord = {
        id: 'scan_' + Date.now() + '_' + Math.random().toString(36).substr(2, 5),
        timestamp: new Date().toISOString(),
        ...record
    };
    
    history.unshift(newRecord); // Add to beginning
    
    try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(history));
    } catch (e) {
        console.error("Error writing scan history:", e);
    }
    return history;
}

/**
 * Deletes a scan record by ID
 * @returns {Array} The updated history list
 */
export function deleteScanRecord(id) {
    let history = getHistory();
    history = history.filter(item => item.id !== id);
    try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(history));
    } catch (e) {
        console.error("Error deleting scan record:", e);
    }
    return history;
}

/**
 * Clears all scan history
 */
export function clearAllHistory() {
    try {
        localStorage.removeItem(STORAGE_KEY);
    } catch (e) {
        console.error("Error clearing scan history:", e);
    }
}

/**
 * Converts array of scan data into a downloadable CSV string
 */
export function exportToCSV(data) {
    if (!data || data.length === 0) return '';

    const headers = ['ID', 'Date/Time', 'Detected Script', 'Original Text', 'Transliterated Text', 'Confidence (%)', 'Latitude', 'Longitude', 'Matched Location'];
    const rows = data.map(item => [
        item.id,
        new Date(item.timestamp).toLocaleString(),
        item.srcLang || 'Unknown',
        // Wrap strings in quotes and escape internal quotes
        `"${(item.text || '').replace(/"/g, '""')}"`,
        `"${(item.transliterated || '').replace(/"/g, '""')}"`,
        item.confidence || 0,
        item.lat || '',
        item.lng || '',
        item.matchedPlace || 'None'
    ]);

    const csvContent = [headers.join(','), ...rows.map(e => e.join(','))].join('\n');
    return csvContent;
}

/**
 * Converts scan records to Microsoft Excel XML representation
 */
export function exportToExcel(data) {
    let xml = `<?xml version="1.0" encoding="utf-8"?>
<?mso-application progid="Excel.Sheet"?>
<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet"
          xmlns:o="urn:schemas-microsoft-com:office:office"
          xmlns:x="urn:schemas-microsoft-com:office:excel"
          xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet"
          xmlns:html="http://www.w3.org/TR/REC-html40">
  <DocumentProperties xmlns="urn:schemas-microsoft-com:office:office">
    <Author>INDSI Engine</Author>
    <Created>${new Date().toISOString()}</Created>
  </DocumentProperties>
  <Styles>
    <Style ss:ID="Header">
      <Font ss:Bold="1" ss:Color="#FFFFFF"/>
      <Interior ss:Color="#7C3AED" ss:Pattern="Solid"/>
    </Style>
    <Style ss:ID="Data">
      <Alignment ss:Vertical="Center"/>
    </Style>
  </Styles>
  <Worksheet ss:Name="Scans Database">
    <Table>
      <Column ss:Width="100"/>
      <Column ss:Width="130"/>
      <Column ss:Width="100"/>
      <Column ss:Width="150"/>
      <Column ss:Width="150"/>
      <Column ss:Width="80"/>
      <Column ss:Width="80"/>
      <Column ss:Width="80"/>
      <Column ss:Width="100"/>
      <Row ss:Height="25">
        <Cell ss:StyleID="Header"><Data ss:Type="String">ID</Data></Cell>
        <Cell ss:StyleID="Header"><Data ss:Type="String">Date/Time</Data></Cell>
        <Cell ss:StyleID="Header"><Data ss:Type="String">Detected Script</Data></Cell>
        <Cell ss:StyleID="Header"><Data ss:Type="String">Original Text</Data></Cell>
        <Cell ss:StyleID="Header"><Data ss:Type="String">Transliterated Text</Data></Cell>
        <Cell ss:StyleID="Header"><Data ss:Type="String">Confidence</Data></Cell>
        <Cell ss:StyleID="Header"><Data ss:Type="String">Latitude</Data></Cell>
        <Cell ss:StyleID="Header"><Data ss:Type="String">Longitude</Data></Cell>
        <Cell ss:StyleID="Header"><Data ss:Type="String">Place Match</Data></Cell>
      </Row>`;

    data.forEach(item => {
        xml += `
      <Row ss:Height="20">
        <Cell ss:StyleID="Data"><Data ss:Type="String">${item.id}</Data></Cell>
        <Cell ss:StyleID="Data"><Data ss:Type="String">${new Date(item.timestamp).toLocaleString()}</Data></Cell>
        <Cell ss:StyleID="Data"><Data ss:Type="String">${item.srcLang || ''}</Data></Cell>
        <Cell ss:StyleID="Data"><Data ss:Type="String">${(item.text || '').replace(/[<>&]/g, c => ({'<':'&lt;','>':'&gt;','&':'&amp;'}[c]))}</Data></Cell>
        <Cell ss:StyleID="Data"><Data ss:Type="String">${(item.transliterated || '').replace(/[<>&]/g, c => ({'<':'&lt;','>':'&gt;','&':'&amp;'}[c]))}</Data></Cell>
        <Cell ss:StyleID="Data"><Data ss:Type="Number">${item.confidence || 0}</Data></Cell>
        <Cell ss:StyleID="Data"><Data ss:Type="String">${item.lat || ''}</Data></Cell>
        <Cell ss:StyleID="Data"><Data ss:Type="String">${item.lng || ''}</Data></Cell>
        <Cell ss:StyleID="Data"><Data ss:Type="String">${item.matchedPlace || 'None'}</Data></Cell>
      </Row>`;
    });

    xml += `
    </Table>
  </Worksheet>
</Workbook>`;
    return xml;
}

/**
 * Formats data and triggers the browser Print dialog with a custom report page (converts to PDF)
 */
export function printPDFReport(data) {
    const printWindow = window.open('', '_blank');
    const rowsHTML = data.map((item, idx) => `
        <tr>
            <td>${idx + 1}</td>
            <td>
                <strong>${new Date(item.timestamp).toLocaleDateString()}</strong><br/>
                <small>${new Date(item.timestamp).toLocaleTimeString()}</small>
            </td>
            <td><span class="script-badge">${item.srcLang.toUpperCase()}</span></td>
            <td class="indic-font">${item.text}</td>
            <td><strong>${item.transliterated}</strong></td>
            <td><div class="bar-container"><div class="bar" style="width: ${item.confidence}%"></div></div> ${item.confidence}%</td>
            <td>
                ${item.lat && item.lng ? `${parseFloat(item.lat).toFixed(4)}, ${parseFloat(item.lng).toFixed(4)}` : '<span class="muted">None</span>'}<br/>
                <small class="accent">${item.matchedPlace || ''}</small>
            </td>
        </tr>
    `).join('');

    printWindow.document.write(`
        <!DOCTYPE html>
        <html>
        <head>
            <title>INDSI Street Sign Report</title>
            <style>
                body { font-family: 'Helvetica Neue', Helvetica, Arial, sans-serif; color: #333; padding: 40px; line-height: 1.4; }
                .header { display: flex; justify-content: space-between; border-bottom: 2px solid #7c3aed; padding-bottom: 20px; margin-bottom: 30px; }
                .logo { font-size: 24px; font-weight: bold; color: #7c3aed; }
                .meta { text-align: right; font-size: 13px; color: #666; }
                h1 { font-size: 22px; margin: 0 0 10px 0; color: #111; }
                table { width: 100%; border-collapse: collapse; margin-top: 20px; }
                th { background-color: #f3f4f6; color: #4b5563; font-weight: bold; text-align: left; padding: 12px; font-size: 12px; text-transform: uppercase; border-bottom: 2px solid #e5e7eb; }
                td { padding: 12px; font-size: 13px; border-bottom: 1px solid #e5e7eb; vertical-align: top; }
                .script-badge { background-color: #ede9fe; color: #7c3aed; font-weight: bold; padding: 2px 6px; border-radius: 4px; font-size: 11px; }
                .indic-font { font-family: inherit; font-size: 15px; }
                .muted { color: #999; }
                .accent { color: #06b6d4; font-weight: bold; }
                .bar-container { display: inline-block; width: 60px; height: 8px; background-color: #e5e7eb; border-radius: 4px; overflow: hidden; margin-right: 8px; }
                .bar { height: 100%; background-color: #10b981; }
                @media print {
                    body { padding: 0; }
                    button { display: none; }
                }
            </style>
        </head>
        <body>
            <div class="header">
                <div>
                    <div class="logo">INDSI Transliteration Report</div>
                    <div>Report of Processed Signboards & Analytics</div>
                </div>
                <div class="meta">
                    <strong>Generated:</strong> ${new Date().toLocaleString()}<br/>
                    <strong>Total Scans:</strong> ${data.length}
                </div>
            </div>
            <table>
                <thead>
                    <tr>
                        <th>#</th>
                        <th>Timestamp</th>
                        <th>Script</th>
                        <th>Original Text</th>
                        <th>Transliteration</th>
                        <th>Confidence</th>
                        <th>GPS Location</th>
                    </tr>
                </thead>
                <tbody>
                    ${rowsHTML}
                </tbody>
            </table>
            <script>
                window.onload = function() {
                    setTimeout(() => {
                        window.print();
                        window.close();
                    }, 500);
                }
            </script>
        </body>
        </html>
    `);
    printWindow.document.close();
}

/**
 * File Downloader Helper
 */
export function downloadFile(content, fileName, contentType) {
    const a = document.createElement("a");
    const file = new Blob([content], { type: contentType });
    a.href = URL.createObjectURL(file);
    a.download = fileName;
    a.click();
    URL.revokeObjectURL(a.href);
}
